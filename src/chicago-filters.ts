export type ApplicationType =
  | "ISSUE"
  | "RENEW"
  | "C_LOC"
  | "C_CAPA"
  | "C_EXPA"
  | "C_SBA"
  | string;

export type LicenseStatus = "AAI" | "AAC" | "REV" | "REA" | string;

export type ChicagoLicenseRow = {
  id: string;
  licenseId: string;
  licenseNumber: string;
  accountNumber: string;
  siteNumber: string;
  legalName: string;
  doingBusinessAsName: string;
  address: string;
  zipCode: string;
  ward: string;
  communityAreaName: string;
  neighborhood: string;
  licenseCode: string;
  licenseDescription: string;
  businessActivity: string;
  applicationType: string;
  applicationCreatedDate: string;
  paymentDate: string;
  conditionalApproval: string;
  licenseApprovedForIssuance: string;
  dateIssued: string;
  licenseStartDate: string;
  expirationDate: string;
  licenseStatus: string;
  latitude: string;
  longitude: string;
};

export type AddonFlags = {
  liquorOnPremises: boolean;
  outdoorPatio: boolean;
  lateHour: boolean;
  musicAndDance: boolean;
  publicPlaceOfAmusement: boolean;
  caterersLiquor: boolean;
  foodLicense: boolean;
};

export type ChicagoVenue = {
  key: string;
  ids: string[];
  accountNumber: string;
  siteNumber: string;
  tradeName: string;
  legalName: string;
  primaryLicense: string;
  applicationType: string;
  applicationTypeLabel: string;
  status: string;
  statusLabel: string;
  issued: string;
  appCreated: string;
  paymentDate: string;
  conditionalApproval: string;
  address: string;
  zipCode: string;
  ward: string;
  communityAreaName: string;
  owners: string[];
  flags: AddonFlags;
  ownershipChange: string;
  recordId: string;
  alsoNewApplication: boolean;
  previouslyPendingOn: string | null;
  lateArrival: boolean;
  businessDate: string;
};

export type ChicagoInspection = {
  inspectionId: string;
  tradeName: string;
  facilityType: string;
  inspectionType: string;
  result: string;
  address: string;
  zip: string;
  licenseNumber: string;
  inspectionDate: string;
  owners: string[];
  lateArrival: boolean;
};

const PRIMARY_PRIORITY = [
  "Tavern",
  "Consumption on Premises - Incidental Activity",
  "Public Place of Amusement",
  "Retail Food Establishment",
  "Hotel",
  "Bed-and-Breakfast",
  "Regulated Business License",
  "Caterer's Liquor License",
] as const;

const ADDON_DESCRIPTIONS = new Set([
  "Outdoor Patio",
  "Late Hour",
  "Music and Dance",
  "Caterer's Liquor License",
]);

const EXCLUDE_DESCRIPTIONS = [
  "Package Goods",
  "Tobacco",
  "Limited Business License",
  "Wholesale Food Establishment",
  "Mobile Food",
  "Peddler",
  "Special Event",
  "Shared Kitchen",
  "Filling Station",
  "Motor Vehicle Services",
  "Children's Services Facility",
];

const DBA_EXCLUSIONS = [
  "7-ELEVEN",
  "SPEEDWAY",
  "MOBIL",
  "SHELL",
  "BP ",
  "CITGO",
  "MARATHON",
  " GAS",
  "GAS ",
  "FUEL",
  "FOOD MART",
  "MINI MART",
  "CONVENIENCE",
  "DOLLAR",
  "WALGREENS",
  "CVS",
  "ALDI",
  "JEWEL",
  "MARIANO",
  "TARGET",
  "WALMART",
  "LIQUOR",
  "GROCERY",
  "PHARMACY",
  "CHURCH",
  "PARISH",
  "SCHOOL",
  "ACADEMY",
  "DAYCARE",
];

const HOTEL_KEYWORDS = [
  "HOTEL",
  "INN",
  "SUITES",
  "MOTEL",
  "HOSTEL",
  "LODGE",
  "RESORT",
  "MARRIOTT",
  "HILTON",
  "HYATT",
  "IHG",
  "HOLIDAY INN",
  "HAMPTON",
  "COURTYARD",
  "RESIDENCE INN",
  "SHERATON",
  "WESTIN",
  "KIMPTON",
  "AC HOTEL",
  "MOXY",
  "ALOFT",
  "CITIZENM",
  "HOMEWOOD",
  "EMBASSY SUITES",
  "LA QUINTA",
  "BED AND BREAKFAST",
  "B&B",
];

const RESTAURANT_ACTIVITY = ["PREPARED ONSITE", "PREPARATION OF FOOD", "DINING AREA", "CONSUMPTION OF LIQUOR"];
const RETAIL_ONLY_ACTIVITY = [
  "RETAIL SALES OF PERISHABLE FOODS",
  "RETAIL SALES OF GENERAL MERCHANDISE",
  "RETAIL SALES OF PACKAGED LIQUOR",
];

export function applicationTypeLabel(code: string): string {
  switch (code) {
    case "ISSUE":
      return "New license";
    case "RENEW":
      return "Renewal";
    case "C_LOC":
      return "Change of location (moved)";
    case "C_CAPA":
      return "Change of capacity";
    case "C_EXPA":
      return "Premises expansion (liquor only)";
    case "C_SBA":
      return "Business activity added or expired";
    default:
      return code || "Unknown";
  }
}

export function licenseStatusLabel(code: string): string {
  switch (code) {
    case "AAI":
      return "Issued";
    case "AAC":
      return "Cancelled during term";
    case "REV":
      return "Revoked";
    case "REA":
      return "Revocation appealed";
    default:
      return code ? `${code} (undocumented status)` : "Unknown";
  }
}

export function conditionalApprovalLabel(value: string): string {
  const upper = value.trim().toUpperCase();
  if (upper === "Y" || upper === "YES") return "Conditional (liquor)";
  if (upper === "N" || upper === "NO") return "No";
  return value || "No";
}

export function parseLicenseRow(row: Record<string, unknown>): ChicagoLicenseRow {
  return {
    id: text(row.id),
    licenseId: text(row.license_id),
    licenseNumber: text(row.license_number),
    accountNumber: text(row.account_number),
    siteNumber: text(row.site_number),
    legalName: text(row.legal_name),
    doingBusinessAsName: text(row.doing_business_as_name),
    address: text(row.address),
    zipCode: text(row.zip_code),
    ward: text(row.ward),
    communityAreaName: text(row.community_area_name),
    neighborhood: text(row.neighborhood),
    licenseCode: text(row.license_code),
    licenseDescription: text(row.license_description),
    businessActivity: text(row.business_activity),
    applicationType: text(row.application_type),
    applicationCreatedDate: day(row.application_created_date),
    paymentDate: day(row.payment_date),
    conditionalApproval: text(row.conditional_approval),
    licenseApprovedForIssuance: day(row.license_approved_for_issuance),
    dateIssued: day(row.date_issued),
    licenseStartDate: day(row.license_start_date),
    expirationDate: day(row.expiration_date),
    licenseStatus: text(row.license_status),
    latitude: text(row.latitude),
    longitude: text(row.longitude),
  };
}

export function venueKey(row: Pick<ChicagoLicenseRow, "accountNumber" | "siteNumber">): string {
  return `${row.accountNumber}|${row.siteNumber}`;
}

export function isExcludedDescription(description: string): boolean {
  const upper = description.toUpperCase();
  if (description === "Regulated Business License") return false;
  return EXCLUDE_DESCRIPTIONS.some((item) => upper.includes(item.toUpperCase()));
}

export function isDbaExcluded(name: string): boolean {
  const upper = ` ${name.toUpperCase()} `;
  return DBA_EXCLUSIONS.some((keyword) => upper.includes(keyword));
}

export function isHotelRecord(row: ChicagoLicenseRow): boolean {
  const activity = row.businessActivity.toUpperCase();
  if (
    activity.includes("HOTEL - 7 OR MORE") ||
    (activity.includes("BED") && activity.includes("BREAKFAST"))
  ) {
    return true;
  }
  if (activity.includes("SINGLE ROOM OCCUPANCY") || activity.includes("809")) {
    if (!process.env.INCLUDE_VACATION_RENTALS) return false;
  }
  if (row.licenseDescription === "Hotel" || row.licenseDescription === "Bed-and-Breakfast") return true;
  if (row.licenseDescription === "Regulated Business License" && activity.includes("HOTEL - 7 OR MORE")) {
    return true;
  }
  const haystack = `${row.doingBusinessAsName} ${row.legalName} ${row.businessActivity}`;
  return HOTEL_KEYWORDS.some((keyword) => hasWordBoundary(haystack, keyword));
}

export function passesRestaurantTest(
  row: ChicagoLicenseRow,
  siblings: ChicagoLicenseRow[],
): boolean {
  if (row.licenseDescription !== "Retail Food Establishment") return true;
  const activity = row.businessActivity.toUpperCase();
  if (RESTAURANT_ACTIVITY.some((needle) => activity.includes(needle))) return true;
  if (
    siblings.some(
      (item) =>
        item.licenseDescription === "Tavern" ||
        item.licenseDescription === "Consumption on Premises - Incidental Activity",
    )
  ) {
    return true;
  }
  const onlyRetail =
    RETAIL_ONLY_ACTIVITY.some((needle) => activity.includes(needle)) &&
    !RESTAURANT_ACTIVITY.some((needle) => activity.includes(needle));
  return !onlyRetail;
}

export function keepLicenseRow(row: ChicagoLicenseRow, siblings: ChicagoLicenseRow[]): boolean {
  if (!row.id) return false;
  if (isExcludedDescription(row.licenseDescription) && !isHotelRecord(row)) return false;
  if (row.licenseDescription === "Regulated Business License" && !isHotelRecord(row)) return false;
  if (isDbaExcluded(row.doingBusinessAsName) || isDbaExcluded(row.legalName)) return false;
  if (row.licenseDescription === "Retail Food Establishment" && !passesRestaurantTest(row, siblings)) {
    return false;
  }
  if (row.licenseDescription === "Caterer's Liquor License") {
    const hasOnPremise = siblings.some((item) =>
      ["Tavern", "Consumption on Premises - Incidental Activity", "Public Place of Amusement"].includes(
        item.licenseDescription,
      ),
    );
    if (!hasOnPremise && !isHotelRecord(row) && !hasWordBoundary(`${row.doingBusinessAsName} ${row.legalName}`, "VENUE")) {
      return false;
    }
  }
  return (
    PRIMARY_PRIORITY.includes(row.licenseDescription as (typeof PRIMARY_PRIORITY)[number]) ||
    ADDON_DESCRIPTIONS.has(row.licenseDescription) ||
    isHotelRecord(row)
  );
}

export function groupLicenses(
  rows: ChicagoLicenseRow[],
  options: {
    businessDateField: "dateIssued" | "applicationCreatedDate";
    yesterday: string;
    showLateArrivals: boolean;
  },
): ChicagoVenue[] {
  const byVenue = new Map<string, ChicagoLicenseRow[]>();
  for (const row of rows) {
    const key = venueKey(row);
    const list = byVenue.get(key) ?? [];
    list.push(row);
    byVenue.set(key, list);
  }

  const venues: ChicagoVenue[] = [];
  for (const [key, group] of byVenue) {
    const kept = group.filter((row) => keepLicenseRow(row, group));
    if (kept.length === 0) continue;
    const primary = pickPrimary(kept);
    if (!primary) continue;
    const businessDate = primary[options.businessDateField];
    if (!businessDate) continue;
    const lateArrival = businessDate < options.yesterday;
    if (lateArrival && !options.showLateArrivals) continue;
    if (businessDate > options.yesterday) continue;

    venues.push({
      key,
      ids: kept.map((row) => row.id).filter(Boolean),
      accountNumber: primary.accountNumber,
      siteNumber: primary.siteNumber,
      tradeName: titleCase(primary.doingBusinessAsName || primary.legalName || "Unnamed"),
      legalName: titleCase(primary.legalName || "Unknown"),
      primaryLicense: primaryLabel(primary),
      applicationType: primary.applicationType,
      applicationTypeLabel: applicationTypeLabel(primary.applicationType),
      status: primary.licenseStatus,
      statusLabel: licenseStatusLabel(primary.licenseStatus),
      issued: primary.dateIssued,
      appCreated: primary.applicationCreatedDate,
      paymentDate: primary.paymentDate,
      conditionalApproval: conditionalApprovalLabel(primary.conditionalApproval),
      address: titleCase(primary.address),
      zipCode: primary.zipCode,
      ward: primary.ward ? `W${primary.ward}` : "",
      communityAreaName: titleCase(primary.communityAreaName),
      owners: [],
      flags: addonFlags(kept, primary),
      ownershipChange: "No / new site",
      recordId: primary.id,
      alsoNewApplication: false,
      previouslyPendingOn: null,
      lateArrival,
      businessDate,
    });
  }
  return venues;
}

export function pickPrimary(rows: ChicagoLicenseRow[]): ChicagoLicenseRow | null {
  const ranked = [...rows].sort((left, right) => primaryRank(left) - primaryRank(right));
  return ranked[0] ?? null;
}

function primaryRank(row: ChicagoLicenseRow): number {
  if (isHotelRecord(row) && row.licenseDescription === "Regulated Business License") {
    return PRIMARY_PRIORITY.indexOf("Regulated Business License");
  }
  const index = PRIMARY_PRIORITY.indexOf(row.licenseDescription as (typeof PRIMARY_PRIORITY)[number]);
  return index === -1 ? 99 : index;
}

function primaryLabel(row: ChicagoLicenseRow): string {
  if (isHotelRecord(row) && row.licenseDescription === "Regulated Business License") {
    return `Hotel / Regulated Business License (${row.licenseCode || "4404"})`;
  }
  return `${row.licenseDescription}${row.licenseCode ? ` (${row.licenseCode})` : ""}`;
}

export function addonFlags(rows: ChicagoLicenseRow[], primary: ChicagoLicenseRow): AddonFlags {
  const descriptions = new Set(rows.map((row) => row.licenseDescription));
  const hasIncidental = descriptions.has("Consumption on Premises - Incidental Activity");
  const hasTavern = descriptions.has("Tavern");
  return {
    liquorOnPremises:
      hasTavern ||
      (hasIncidental && primary.licenseDescription !== "Consumption on Premises - Incidental Activity"),
    outdoorPatio: descriptions.has("Outdoor Patio"),
    lateHour: descriptions.has("Late Hour"),
    musicAndDance: descriptions.has("Music and Dance"),
    publicPlaceOfAmusement:
      descriptions.has("Public Place of Amusement") &&
      primary.licenseDescription !== "Public Place of Amusement",
    caterersLiquor:
      descriptions.has("Caterer's Liquor License") &&
      primary.licenseDescription !== "Caterer's Liquor License",
    foodLicense:
      descriptions.has("Retail Food Establishment") &&
      primary.licenseDescription !== "Retail Food Establishment",
  };
}

export function ownershipChangeLabel(
  priors: Array<{ legalName: string; doingBusinessAsName: string; expirationDate: string }>,
  yesterday: string,
): string {
  const cutoff = addMonths(yesterday, -24);
  const hit = priors.find((prior) => !prior.expirationDate || prior.expirationDate >= cutoff);
  if (!hit) return "No / new site";
  const name = hit.doingBusinessAsName || hit.legalName || "prior venue";
  return `Yes (prior: ${titleCase(name)})`;
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word === "ppa" || word === "dba") return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function hasWordBoundary(haystack: string, phrase: string): boolean {
  const pattern = new RegExp(`(?:^|[^A-Z0-9])${escapeRegExp(phrase)}(?:[^A-Z0-9]|$)`, "i");
  return pattern.test(haystack);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function text(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function day(value: unknown): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text(value));
  return match?.[1] ?? "";
}

function addMonths(isoDay: string, months: number): string {
  const [year, month, day] = isoDay.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}
