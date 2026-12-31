const SEARCH_URL = "https://rlpsmobile.abc.tn.gov/LicenseSearch/licensesearchindex";
const LOAD_URL = "https://rlpsmobile.abc.tn.gov/LicenseSearch/LoadTable/";
const USER_AGENT =
  "Mozilla/5.0 (compatible; MonthlyLeads/1.0; +https://github.com/pineapple-wizard/monthly-leads)";

const KEEP_SUBTYPES = new Set([
  "Restaurant",
  "Limited Service",
  "Hotel-Motel",
  "Club",
  "Wine Only",
  "Special Legislation",
  "Caterer",
]);

const HOTEL_KEYWORDS = [
  "HOTEL",
  "INN",
  "SUITES",
  "RESORT",
  "MARRIOTT",
  "HILTON",
  "HYATT",
  "IHG",
  "HAMPTON",
  "HOLIDAY INN",
];

export type TabcRawRow = {
  licenseNumber?: string | null;
  licenseType?: string | null;
  licenseSubType?: string | null;
  dba?: string | null;
  businessName?: string | null;
  address?: string | null;
  county?: string | null;
  state?: string | null;
  city?: string | null;
  issueDate?: string | null;
  exipirationDate?: string | null;
  licenseStatus?: string | null;
};

export type TabcLicense = {
  licenseNumber: string;
  licenseSubType: string;
  tradeName: string;
  businessName: string;
  address: string;
  city: string;
  county: string;
  issueDate: string;
  licenseStatus: string;
  hotel: boolean;
  caterer: boolean;
  ownershipChange: string;
  addressKey: string;
};

export type TabcCompact = {
  licenseNumber: string;
  licenseSubType: string;
  tradeName: string;
  businessName: string;
  address: string;
  city: string;
  county: string;
  issueDate: string;
};

export async function fetchTabcRows(): Promise<TabcRawRow[]> {
  return loadTableOnce();
}

async function loadTableOnce(retried = false): Promise<TabcRawRow[]> {
  const jar = new CookieJar();
  const token = await fetchToken(jar);
  const response = await fetch(LOAD_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "XSRF-TOKEN": token,
      Cookie: jar.header(),
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
    body: JSON.stringify({
      draw: 1,
      columns: [
        {
          data: "licenseNumber",
          name: "co",
          searchable: true,
          orderable: true,
          search: { value: "", regex: false },
        },
      ],
      order: [{ column: 0, dir: "asc" }],
      start: 0,
      length: -1,
      search: { value: "", regex: false },
      AdditionalValues: [
        "Additional Parameters 1",
        "Additional Parameters 2",
        "",
        "Liquor by the Drink",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "Active",
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  jar.absorb(response);
  const body = await response.text();
  if (!response.ok || body.trimStart().startsWith("<")) {
    if (!retried) return loadTableOnce(true);
    throw new Error(`TABC LoadTable failed (${response.status}): ${body.slice(0, 300)}`);
  }
  let parsed: { data?: TabcRawRow[] };
  try {
    parsed = JSON.parse(body) as { data?: TabcRawRow[] };
  } catch {
    if (!retried) return loadTableOnce(true);
    throw new Error("TABC LoadTable returned non-JSON");
  }
  if (!Array.isArray(parsed.data)) {
    throw new Error("TABC LoadTable response missing data array");
  }
  return parsed.data;
}

async function fetchToken(jar: CookieJar): Promise<string> {
  const response = await fetch(SEARCH_URL, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    signal: AbortSignal.timeout(60_000),
  });
  jar.absorb(response);
  const html = await response.text();
  if (!response.ok) {
    throw new Error(`TABC search page failed (${response.status})`);
  }
  const match = /name="__RequestVerificationToken"[^>]*value="([^"]+)"/i.exec(html)
    ?? /value="([^"]+)"[^>]*name="__RequestVerificationToken"/i.exec(html);
  if (!match?.[1]) {
    throw new Error("TABC search page missing __RequestVerificationToken");
  }
  return match[1];
}

export function dedupeTabcRows(rows: TabcRawRow[]): TabcRawRow[] {
  const best = new Map<string, TabcRawRow>();
  for (const row of rows) {
    const number = text(row.licenseNumber);
    if (!number) continue;
    const existing = best.get(number);
    if (!existing) {
      best.set(number, row);
      continue;
    }
    const existingDba = text(existing.dba);
    const nextDba = text(row.dba);
    if (!existingDba && nextDba) best.set(number, row);
  }
  return [...best.values()];
}

export function processTabcLicenses(
  rows: TabcRawRow[],
  range: { from: string; through: string },
  addressHistory: Record<string, string>,
): { licenses: TabcLicense[]; compact: TabcCompact[] } {
  const deduped = dedupeTabcRows(rows).map(normalizeTabcRow);
  const compact = deduped.map((row) => ({
    licenseNumber: row.licenseNumber,
    licenseSubType: row.licenseSubType,
    tradeName: row.tradeName,
    businessName: row.businessName,
    address: row.address,
    city: row.city,
    county: row.county,
    issueDate: row.issueDate,
  }));

  const candidates = deduped.filter((row) => KEEP_SUBTYPES.has(row.licenseSubType));
  const byAddress = new Map<string, typeof candidates>();
  for (const row of candidates) {
    const list = byAddress.get(row.addressKey) ?? [];
    list.push(row);
    byAddress.set(row.addressKey, list);
  }

  const licenses: TabcLicense[] = [];
  for (const [addressKey, group] of byAddress) {
    const primaries = group.filter((row) => row.licenseSubType !== "Caterer");
    const caterers = group.filter((row) => row.licenseSubType === "Caterer");
    const hasPrimary = primaries.length > 0;

    const emit = (row: (typeof candidates)[number], caterer: boolean): void => {
      if (row.issueDate < range.from || row.issueDate > range.through) return;
      if (row.licenseSubType === "Airline Boat Train") return;
      const previous = addressHistory[addressKey];
      const ownershipChange =
        previous && normalizeName(previous) !== normalizeName(row.businessName || row.tradeName)
          ? `Likely (previous: ${previous})`
          : "New";
      licenses.push({
        ...row,
        hotel: isHotel(row),
        caterer,
        ownershipChange,
      });
    };

    if (hasPrimary) {
      for (const row of primaries) emit(row, caterers.length > 0);
    } else {
      for (const row of caterers) emit(row, true);
    }
  }

  return { licenses, compact };
}

function normalizeTabcRow(row: TabcRawRow) {
  const address = collapseSpaces(text(row.address));
  const city = collapseSpaces(text(row.city));
  const tradeName = collapseSpaces(text(row.dba) || text(row.businessName) || "Unnamed");
  const businessName = collapseSpaces(text(row.businessName) || tradeName);
  return {
    licenseNumber: text(row.licenseNumber),
    licenseSubType: text(row.licenseSubType) || "Unknown",
    tradeName,
    businessName,
    address,
    city,
    county: collapseSpaces(text(row.county)),
    issueDate: day(row.issueDate),
    licenseStatus: text(row.licenseStatus) || "Active",
    addressKey: `${normalizeKey(address)}|${normalizeKey(city)}`,
  };
}

function isHotel(row: { licenseSubType: string; tradeName: string; businessName: string }): boolean {
  if (row.licenseSubType === "Hotel-Motel") return true;
  const haystack = `${row.tradeName} ${row.businessName}`;
  return HOTEL_KEYWORDS.some((keyword) => hasWordBoundary(haystack, keyword));
}

function hasWordBoundary(haystack: string, phrase: string): boolean {
  const pattern = new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(phrase)}(?:[^A-Za-z0-9]|$)`, "i");
  return pattern.test(haystack);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collapseSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeKey(value: string): string {
  return collapseSpaces(value).toUpperCase();
}

function normalizeName(value: string): string {
  return normalizeKey(value).replace(/[^A-Z0-9]+/g, " ").trim();
}

function text(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function day(value: unknown): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text(value));
  return match?.[1] ?? "";
}

class CookieJar {
  private cookies = new Map<string, string>();

  absorb(response: Response): void {
    const headers = response.headers as Headers & { getSetCookie?: () => string[] };
    const list =
      typeof headers.getSetCookie === "function"
        ? headers.getSetCookie()
        : String(response.headers.get("set-cookie") ?? "")
            .split(/,(?=[^;]+?=)/)
            .filter(Boolean);
    for (const entry of list) {
      const pair = entry.split(";", 1)[0];
      const separator = pair.indexOf("=");
      if (separator <= 0) continue;
      this.cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
    }
  }

  header(): string {
    return [...this.cookies.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
  }
}
