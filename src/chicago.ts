import {
  LICENSE_SELECT,
  TARGET_WHERE,
  assertLicenseSchema,
  sodaGet,
  type SocrataRow,
} from "./chicago-client.ts";
import {
  groupLicenses,
  ownershipChangeLabel,
  parseLicenseRow,
  titleCase,
  type ChicagoInspection,
  type ChicagoVenue,
} from "./chicago-filters.ts";
import type { MonthWindow } from "./period.ts";

export type ChicagoWindow = {
  from: string;
  through: string;
  before: string;
  rangeLabel: string;
};

export type ChicagoSection<T> = {
  rows: T[];
  error: string | null;
};

export type ChicagoReport = {
  window: ChicagoWindow;
  issued: ChicagoSection<ChicagoVenue>;
  applications: ChicagoSection<ChicagoVenue>;
  inspections: ChicagoSection<ChicagoInspection>;
};

// v2: scrape https://webapps1.chicago.gov/bacplicenseapplications/liquor and /liqppa
// and merge pending liquor/PPA notices into the email. Fail soft if the pages change.

export function chicagoWindow(window: MonthWindow): ChicagoWindow {
  return {
    from: window.from,
    through: window.through,
    before: window.before,
    rangeLabel: window.rangeLabel,
  };
}

export async function fetchChicagoReport(window: MonthWindow, appToken: string): Promise<ChicagoReport> {
  const chicago = chicagoWindow(window);
  await assertLicenseSchema(appToken);

  const [issuedRaw, appsRaw, inspectionRaw] = await Promise.all([
    safeSource(() => fetchIssued(chicago, appToken)),
    safeSource(() => fetchApplications(chicago, appToken)),
    safeSource(() => fetchInspections(chicago, appToken)),
  ]);

  const issuedRows = issuedRaw.rows.map(parseLicenseRow);
  const appRows = appsRaw.rows.map(parseLicenseRow);

  const issuedVenues = groupLicenses(issuedRows, {
    businessDateField: "dateIssued",
    from: chicago.from,
    through: chicago.through,
  });

  let applicationVenues = groupLicenses(appRows, {
    businessDateField: "applicationCreatedDate",
    from: chicago.from,
    through: chicago.through,
  });

  const issuedKeys = new Set(issuedVenues.map((venue) => venue.key));
  applicationVenues = applicationVenues.filter((venue) => {
    if (!issuedKeys.has(venue.key)) return true;
    const issued = issuedVenues.find((item) => item.key === venue.key);
    if (issued) issued.alsoNewApplication = true;
    return false;
  });

  const accountNumbers = unique([
    ...issuedVenues.map((venue) => venue.accountNumber),
    ...applicationVenues.map((venue) => venue.accountNumber),
  ].filter(Boolean));

  const ownersByAccount = await safeMap(
    () => fetchOwners(accountNumbers, appToken),
    new Map<string, string[]>(),
  );

  for (const venue of [...issuedVenues, ...applicationVenues]) {
    venue.owners = ownersByAccount.get(venue.accountNumber) ?? [];
  }

  const issuedWithOwners = await attachOwnershipChanges(issuedVenues, appToken, chicago.through);
  applicationVenues = await attachOwnershipChanges(applicationVenues, appToken, chicago.through);

  const inspections: ChicagoInspection[] = inspectionRaw.rows
    .map(parseInspection)
    .filter((row) => row.inspectionId)
    .filter((row) => row.inspectionDate >= chicago.from && row.inspectionDate <= chicago.through)
    .map((row) => ({
      ...row,
      lateArrival: false,
      owners: [] as string[],
    }));

  for (const inspection of inspections) {
    if (!inspection.licenseNumber || inspection.licenseNumber === "0") continue;
    try {
      const matches = await sodaGet(
        "r5kz-chrr",
        {
          $select: "account_number",
          $where: `license_number='${escapeSoql(inspection.licenseNumber)}'`,
          $order: "date_issued DESC",
          $limit: "1",
        },
        appToken,
      );
      const account = text(matches[0]?.account_number);
      if (!account) continue;
      const owners =
        ownersByAccount.get(account) ?? (await fetchOwners([account], appToken)).get(account) ?? [];
      inspection.owners = owners;
    } catch {
      // Owner lookup for inspections is best-effort.
    }
  }

  return {
    window: chicago,
    issued: { rows: issuedWithOwners, error: issuedRaw.error },
    applications: { rows: applicationVenues, error: appsRaw.error },
    inspections: { rows: inspections, error: inspectionRaw.error },
  };
}

async function fetchIssued(window: ChicagoWindow, appToken: string): Promise<SocrataRow[]> {
  return sodaGet(
    "r5kz-chrr",
    {
      $select: LICENSE_SELECT,
      $where: [
        "application_type in('ISSUE','C_LOC')",
        `date_issued >= '${window.from}T00:00:00'`,
        `date_issued < '${window.before}T00:00:00'`,
        TARGET_WHERE,
      ].join(" AND "),
      $order: "date_issued DESC,id",
    },
    appToken,
  );
}

async function fetchApplications(window: ChicagoWindow, appToken: string): Promise<SocrataRow[]> {
  return sodaGet(
    "r5kz-chrr",
    {
      $select: LICENSE_SELECT,
      $where: [
        "application_type in('ISSUE','C_LOC')",
        `application_created_date >= '${window.from}T00:00:00'`,
        `application_created_date < '${window.before}T00:00:00'`,
        TARGET_WHERE,
      ].join(" AND "),
      $order: "application_created_date DESC,id",
    },
    appToken,
  );
}

export function inspectionWhere(window: ChicagoWindow): string {
  return [
    `inspection_date >= '${window.from}T00:00:00'`,
    `inspection_date < '${window.before}T00:00:00'`,
    "upper(inspection_type) in('LICENSE','LICENSE RE-INSPECTION','CONSULTATION')",
    [
      "(",
      "upper(facility_type) like '%RESTAURANT%'",
      " OR upper(facility_type) like '%TAVERN%'",
      " OR upper(facility_type) like '%BAR%'",
      " OR upper(facility_type) like '%HOTEL%'",
      " OR upper(facility_type) like '%BANQUET%'",
      ")",
    ].join(""),
  ].join(" AND ");
}

async function fetchInspections(window: ChicagoWindow, appToken: string): Promise<SocrataRow[]> {
  return sodaGet(
    "4ijn-s7e5",
    {
      $select:
        "inspection_id,dba_name,aka_name,license_,facility_type,risk,address,zip,inspection_date,inspection_type,results",
      $where: inspectionWhere(window),
      $order: "inspection_date DESC,inspection_id",
    },
    appToken,
  );
}

async function fetchOwners(accountNumbers: string[], appToken: string): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (accountNumbers.length === 0) return map;
  const chunks: string[][] = [];
  for (let index = 0; index < accountNumbers.length; index += 50) {
    chunks.push(accountNumbers.slice(index, index + 50));
  }
  for (const chunk of chunks) {
    const rows = await sodaGet(
      "ezma-pppn",
      {
        $where: `account_number in(${chunk.join(",")})`,
        $order: "account_number,owner_last_name",
      },
      appToken,
    );
    for (const row of rows) {
      const account = text(row.account_number);
      if (!account) continue;
      const label = ownerLabel(row);
      if (!label) continue;
      const list = map.get(account) ?? [];
      if (list.length >= 3 || list.includes(label)) continue;
      list.push(label);
      map.set(account, list);
    }
  }
  return map;
}

async function attachOwnershipChanges(
  venues: ChicagoVenue[],
  appToken: string,
  yesterday: string,
): Promise<ChicagoVenue[]> {
  const next: ChicagoVenue[] = [];
  for (const venue of venues) {
    if (venue.applicationType !== "ISSUE") {
      next.push(venue);
      continue;
    }
    try {
      const address = venue.address.replace(/'/g, "''");
      let priors = await sodaGet(
        "r5kz-chrr",
        {
          $select:
            "account_number,legal_name,doing_business_as_name,license_description,expiration_date,license_status,date_issued",
          $where: [
            `upper(address)=upper('${address}')`,
            `account_number != ${venue.accountNumber || 0}`,
            TARGET_WHERE,
          ].join(" AND "),
          $order: "date_issued DESC",
        },
        appToken,
      );
      const parsed = priors.map((row) => ({
        legalName: text(row.legal_name),
        doingBusinessAsName: text(row.doing_business_as_name),
        expirationDate: day(row.expiration_date),
      }));
      next.push({ ...venue, ownershipChange: ownershipChangeLabel(parsed, yesterday) });
    } catch {
      next.push(venue);
    }
  }
  return next;
}

function parseInspection(row: SocrataRow): ChicagoInspection {
  return {
    inspectionId: text(row.inspection_id),
    tradeName: titleCase(text(row.dba_name) || text(row.aka_name) || "Unnamed"),
    facilityType: titleCase(text(row.facility_type)),
    inspectionType: titleCase(text(row.inspection_type)),
    result: titleCase(text(row.results)),
    address: titleCase(text(row.address)),
    zip: text(row.zip),
    licenseNumber: text(row.license_),
    inspectionDate: day(row.inspection_date),
    owners: [],
    lateArrival: false,
  };
}

async function safeSource(worker: () => Promise<SocrataRow[]>): Promise<{ rows: SocrataRow[]; error: string | null }> {
  try {
    return { rows: await worker(), error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { rows: [], error: message };
  }
}

async function safeMap<T>(worker: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await worker();
  } catch {
    return fallback;
  }
}

function ownerLabel(row: SocrataRow): string {
  const entity = text(row.owner_name);
  if (entity) return titleCase(entity);
  const first = text(row.owner_first_name);
  const last = text(row.owner_last_name);
  const title = text(row.owner_title);
  const name = [first, last].filter(Boolean).join(" ");
  if (!name) return "";
  return title ? `${titleCase(name)} (${titleCase(title)})` : titleCase(name);
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function text(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function day(value: unknown): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text(value));
  return match?.[1] ?? "";
}

function escapeSoql(value: string): string {
  return value.replace(/'/g, "''");
}

