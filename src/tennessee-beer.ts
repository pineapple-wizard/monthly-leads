const BEER_LAYER =
  "https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Beer_Permit_Locations_Feature_Layer_view/FeatureServer/0";
const USER_AGENT =
  "Mozilla/5.0 (compatible; MonthlyLeads/1.0; +https://github.com/pineapple-wizard/monthly-leads)";
const PAGE_SIZE = 1000;

const KEEP_SUBTYPES = new Set(["ONSALES", "ONOFFSALES"]);
const NAME_EXCLUSIONS = [
  "MAPCO",
  "MARKET",
  "MART",
  "DOLLAR GENERAL",
  "KROGER",
  "PUBLIX",
  "WALGREENS",
  "CVS",
  "TOBACCO",
  "VAPE",
  "LIQUOR",
  "WINE & SPIRITS",
  "SHELL",
  "EXXON",
  "MARATHON",
  "CIRCLE K",
  "7-ELEVEN",
];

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

export type BeerPermit = {
  permitNumber: string;
  status: string;
  permitSubType: string;
  permitSubtypeDescription: string;
  dateEntered: string;
  dateIssued: string;
  businessName: string;
  businessOwner: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  councilDist: string;
  parcel: string;
  hotel: boolean;
  ownershipChange: string;
  addressKey: string;
  parcelKey: string;
};

export type BeerCompact = {
  permitNumber: string;
  status: string;
  permitSubType: string;
  permitSubtypeDescription: string;
  dateEntered: string;
  dateIssued: string;
  businessName: string;
  businessOwner: string;
  address: string;
  city: string;
  zip: string;
  councilDist: string;
  parcel: string;
};

export async function fetchBeerPermits(): Promise<BeerPermit[]> {
  const rows: BeerPermit[] = [];
  let offset = 0;
  for (;;) {
    const url = new URL(`${BEER_LAYER}/query`);
    url.searchParams.set("where", "1=1");
    url.searchParams.set("outFields", "*");
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("orderByFields", "ObjectId");
    url.searchParams.set("resultOffset", String(offset));
    url.searchParams.set("resultRecordCount", String(PAGE_SIZE));
    url.searchParams.set("f", "json");
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(60_000),
    });
    const body = await response.text();
    if (!response.ok) {
      throw new Error(`Nashville beer layer failed (${response.status}): ${body.slice(0, 300)}`);
    }
    const parsed = JSON.parse(body) as {
      error?: { message?: string };
      features?: Array<{ attributes?: Record<string, unknown> }>;
    };
    if (parsed.error) {
      throw new Error(`Nashville beer layer error: ${parsed.error.message ?? "unknown"}`);
    }
    const features = parsed.features ?? [];
    for (const feature of features) {
      const row = parseBeerRow(feature.attributes ?? {});
      if (row) rows.push(row);
    }
    if (features.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
}

export function filterBeerVenues(rows: BeerPermit[]): BeerPermit[] {
  return rows.filter((row) => {
    if (!KEEP_SUBTYPES.has(row.permitSubType.toUpperCase())) return false;
    return !isExcludedName(row.businessName);
  });
}

export function diffBeerPermits(
  current: BeerPermit[],
  previous: BeerCompact[],
  history: Record<string, string>,
): { pending: BeerPermit[]; issued: BeerPermit[]; compact: BeerCompact[] } {
  const prevByPermit = new Map(previous.map((row) => [row.permitNumber, row]));
  const firstRun = previous.length === 0;
  const pending: BeerPermit[] = [];
  const issued: BeerPermit[] = [];

  for (const row of current) {
    const prior = prevByPermit.get(row.permitNumber);
    const ownershipChange = ownershipFlag(row, current, previous, history);
    const withOwnership = { ...row, ownershipChange, hotel: isHotel(row.businessName) };

    if (firstRun) continue;

    if (!prior && withOwnership.status === "TEMPORARY") {
      pending.push(withOwnership);
      continue;
    }
    if (
      (!prior && withOwnership.status === "ISSUED") ||
      (prior && prior.status === "TEMPORARY" && withOwnership.status === "ISSUED")
    ) {
      issued.push(withOwnership);
    }
  }

  return {
    pending,
    issued,
    compact: current.map(toCompact),
  };
}

export function parseBeerRow(attrs: Record<string, unknown>): BeerPermit | null {
  const permitNumber = text(attrs.Permit__ ?? attrs.Permit_Number ?? attrs.permit__);
  if (!permitNumber) return null;
  const address = collapseSpaces(text(attrs.Address));
  const city = collapseSpaces(text(attrs.City));
  const businessName = collapseSpaces(text(attrs.Business_Name)) || "Unnamed";
  const parcel = text(attrs.Parcel);
  return {
    permitNumber,
    status: text(attrs.Status).toUpperCase(),
    permitSubType: text(attrs.Permit_Sub_Type ?? attrs.Permit_Subtype).toUpperCase(),
    permitSubtypeDescription: text(attrs.Permit_Subtype_Description || attrs.Permit_Sub_Type) || "—",
    dateEntered: epochToChicagoDay(attrs.Date_Entered),
    dateIssued: epochToChicagoDay(attrs.Date_Issued),
    businessName,
    businessOwner: collapseSpaces(text(attrs.Business_Owner)),
    address,
    city,
    state: text(attrs.State) || "TN",
    zip: text(attrs.ZIP ?? attrs.Zip),
    councilDist: text(attrs.Council_Dist),
    parcel,
    hotel: isHotel(businessName),
    ownershipChange: "New location",
    addressKey: `${normalizeKey(address)}|${normalizeKey(city)}`,
    parcelKey: parcel ? normalizeKey(parcel) : "",
  };
}

function ownershipFlag(
  row: BeerPermit,
  current: BeerPermit[],
  previous: BeerCompact[],
  history: Record<string, string>,
): string {
  const keys = [row.parcelKey, row.addressKey].filter(Boolean);
  for (const key of keys) {
    const fromHistory = history[key];
    if (fromHistory && normalizeName(fromHistory) !== normalizeName(row.businessOwner || row.businessName)) {
      return `Likely (previous: ${fromHistory})`;
    }
  }

  const pool: Array<{ businessName: string; businessOwner: string; addressKey: string; parcelKey?: string; permitNumber: string }> = [
    ...current,
    ...previous.map((item) => ({
      businessName: item.businessName,
      businessOwner: item.businessOwner,
      addressKey: `${normalizeKey(item.address)}|${normalizeKey(item.city)}`,
      parcelKey: item.parcel ? normalizeKey(item.parcel) : "",
      permitNumber: item.permitNumber,
    })),
  ];

  for (const other of pool) {
    if (other.permitNumber === row.permitNumber) continue;
    const sameParcel = row.parcelKey && other.parcelKey === row.parcelKey;
    const sameAddress = other.addressKey === row.addressKey;
    if (!sameParcel && !sameAddress) continue;
    const otherName = other.businessOwner || other.businessName;
    const thisName = row.businessOwner || row.businessName;
    if (normalizeName(otherName) && normalizeName(otherName) !== normalizeName(thisName)) {
      return `Likely (previous: ${otherName})`;
    }
  }
  return "New location";
}

function toCompact(row: BeerPermit): BeerCompact {
  return {
    permitNumber: row.permitNumber,
    status: row.status,
    permitSubType: row.permitSubType,
    permitSubtypeDescription: row.permitSubtypeDescription,
    dateEntered: row.dateEntered,
    dateIssued: row.dateIssued,
    businessName: row.businessName,
    businessOwner: row.businessOwner,
    address: row.address,
    city: row.city,
    zip: row.zip,
    councilDist: row.councilDist,
    parcel: row.parcel,
  };
}

function isExcludedName(name: string): boolean {
  const upper = ` ${name.toUpperCase()} `;
  return NAME_EXCLUSIONS.some((keyword) => upper.includes(` ${keyword} `) || upper.includes(keyword));
}

function isHotel(name: string): boolean {
  return HOTEL_KEYWORDS.some((keyword) => hasWordBoundary(name, keyword));
}

function hasWordBoundary(haystack: string, phrase: string): boolean {
  const pattern = new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(phrase)}(?:[^A-Za-z0-9]|$)`, "i");
  return pattern.test(haystack);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function epochToChicagoDay(value: unknown): string {
  if (value == null || value === "") return "";
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value));
    return match?.[1] ?? "";
  }
  const date = new Date(number);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) return "";
  return `${year}-${month}-${day}`;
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
