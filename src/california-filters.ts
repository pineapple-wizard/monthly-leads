import { type AbcRow, licenseLink, type ReportLetter } from "./california-abc.ts";

export const MAIN_TYPE_ORDER = [
  "48", "47", "70", "75", "90", "41", "40", "42", "61", "57", "99", "59", "80", "67", "64", "69", "71", "72",
] as const;

const MAIN_TYPE_LABELS: Record<string, string> = {
  "41": "Restaurant (beer & wine)",
  "47": "Restaurant (full bar)",
  "48": "Bar / nightclub",
  "40": "Bar / tavern",
  "42": "Bar / tavern",
  "61": "Bar / tavern",
  "70": "Hotel",
  "75": "Brewpub",
  "57": "Club / special venue",
  "59": "Seasonal venue",
  "64": "Theater / entertainment",
  "69": "Theater / entertainment",
  "71": "Theater / entertainment",
  "72": "Theater / entertainment",
  "67": "Inn",
  "80": "Inn",
  "90": "Music venue / nightclub",
  "99": "Special venue",
};

const ADDON_LABELS: Record<string, string> = {
  "66": "Minibar",
  "68": "Portable bar",
  "58": "Caterer",
};

const ADDON_ORDER = ["66", "68", "58"];

const LONE_ADDON_LABELS: Record<string, string> = {
  "66": "Hotel minibar",
  "68": "Portable bar",
};

const HOTEL_WORDS = [
  "HOTEL", "INN", "SUITES", "RESORT", "HOSPITALITY", "MARRIOTT", "HILTON", "HYATT", "IHG", "HOLIDAY INN", "HAMPTON",
];

const CLOSING_STATUSES = ["SUREND", "CANCEL", "REV"];

export const COUNTIES = [
  "Alameda", "Alpine", "Amador", "Butte", "Calaveras", "Colusa", "Contra Costa", "Del Norte", "El Dorado", "Fresno",
  "Glenn", "Humboldt", "Imperial", "Inyo", "Kern", "Kings", "Lake", "Lassen", "Los Angeles", "Madera",
  "Marin", "Mariposa", "Mendocino", "Merced", "Modoc", "Mono", "Monterey", "Napa", "Nevada", "Orange",
  "Placer", "Plumas", "Riverside", "Sacramento", "San Benito", "San Bernardino", "San Diego", "San Francisco",
  "San Joaquin", "San Luis Obispo", "San Mateo", "Santa Barbara", "Santa Clara", "Santa Cruz", "Shasta", "Sierra",
  "Siskiyou", "Solano", "Sonoma", "Stanislaus", "Sutter", "Tehama", "Trinity", "Tulare", "Tuolumne", "Ventura",
  "Yolo", "Yuba",
] as const;

const PRIORITY_COUNTIES = ["Los Angeles", "Orange", "San Diego", "San Francisco", "Santa Clara"];

export type ActionKind = "new" | "ownership" | "relocation" | "ownership_relocation" | "unknown";

export type CaliforniaVenue = {
  key: string;
  letter: ReportLetter;
  licenseNumber: string;
  reportDate: string;
  licenseType: string;
  licenseTypeLabel: string;
  tradeName: string;
  owner: string;
  status: string;
  action: string;
  actionKind: ActionKind;
  actionLabel: string;
  address: string;
  county: string;
  mailingAddress: string;
  escrow: string;
  hotel: boolean;
  addOns: string[];
  statusFrom: string;
  statusTo: string;
  transfer: string;
  link: string;
};

export function countyName(code: string): string {
  const index = Number(code) - 1;
  return COUNTIES[index] ?? (code ? `County ${code}` : "");
}

export function classifyAction(action: string): { kind: ActionKind; label: string } {
  const code = action.toUpperCase();
  const ownership = /PER|STK|DPR|FID/.test(code);
  const relocation = /PRM|PREM/.test(code);
  if (code.includes("DBL") || (ownership && relocation)) {
    return { kind: "ownership_relocation", label: "Ownership change + new location" };
  }
  if (ownership) return { kind: "ownership", label: "Ownership change" };
  if (/ORI|DOR|ICO/.test(code)) return { kind: "new", label: "New venue" };
  if (relocation) return { kind: "relocation", label: "Relocation" };
  return { kind: "unknown", label: code || "—" };
}

export function isHotel(types: Set<string>, tradeName: string, owner: string): boolean {
  if (types.has("70") || types.has("66")) return true;
  const text = `${tradeName} ${owner}`.toUpperCase();
  return HOTEL_WORDS.some((word) => new RegExp(`(^|[^A-Z0-9])${word}($|[^A-Z0-9])`).test(text));
}

export function isClosing(row: Pick<AbcRow, "statusFrom" | "statusTo">): boolean {
  return row.statusFrom.startsWith("ACTIVE") && CLOSING_STATUSES.some((status) => row.statusTo.startsWith(status));
}

/** Merges the rows of one report into one venue per license number and drops non-venue types. */
export function groupCalifornia(rows: AbcRow[]): CaliforniaVenue[] {
  const groups = new Map<string, AbcRow[]>();
  for (const row of rows) {
    const key = `${row.letter}|${row.licenseNumber}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }

  const venues: CaliforniaVenue[] = [];
  for (const [key, group] of groups) {
    const types = new Set(group.map((row) => row.licenseType));
    const mainType = MAIN_TYPE_ORDER.find((type) => types.has(type));
    const letter = group[0]!.letter;

    let licenseType: string;
    let licenseTypeLabel: string;
    let addOns: string[];
    let source: AbcRow;
    if (mainType) {
      licenseType = mainType;
      licenseTypeLabel = MAIN_TYPE_LABELS[mainType]!;
      addOns = ADDON_ORDER.filter((type) => types.has(type))
        .map((type) => ADDON_LABELS[type]!);
      source = group.find((row) => row.licenseType === mainType)!;
    } else {
      if (letter === "C") continue;
      const lone = ["66", "68"].find((type) => types.has(type));
      if (!lone) continue;
      licenseType = lone;
      licenseTypeLabel = LONE_ADDON_LABELS[lone]!;
      addOns = [];
      source = group.find((row) => row.licenseType === lone)!;
    }

    if (letter === "C" && !isClosing(source)) continue;

    const action = classifyAction(source.action);
    venues.push({
      key,
      letter,
      licenseNumber: source.licenseNumber,
      reportDate: source.reportDate,
      licenseType,
      licenseTypeLabel,
      tradeName: source.tradeName,
      owner: source.owner,
      status: source.status,
      action: source.action,
      actionKind: action.kind,
      actionLabel: action.label,
      address: premisesAddress(source),
      county: countyName(source.countyCode),
      mailingAddress: source.mailingAddress,
      escrow: source.escrow,
      hotel: isHotel(types, source.tradeName, source.owner),
      addOns,
      statusFrom: source.statusFrom,
      statusTo: source.statusTo,
      transfer: source.transfer,
      link: licenseLink(source.licenseNumber),
    });
  }
  return sortVenues(venues);
}

export function sortVenues(venues: CaliforniaVenue[]): CaliforniaVenue[] {
  return [...venues].sort(
    (left, right) =>
      countyRank(left.county) - countyRank(right.county) ||
      left.county.localeCompare(right.county) ||
      typeRank(left.licenseType) - typeRank(right.licenseType) ||
      left.tradeName.localeCompare(right.tradeName),
  );
}

function countyRank(county: string): number {
  const index = PRIORITY_COUNTIES.indexOf(county);
  return index === -1 ? PRIORITY_COUNTIES.length : index;
}

function typeRank(type: string): number {
  const index = (MAIN_TYPE_ORDER as readonly string[]).indexOf(type);
  return index === -1 ? MAIN_TYPE_ORDER.length : index;
}

function premisesAddress(row: AbcRow): string {
  const tail = ["CA", row.zip].filter(Boolean).join(" ");
  return [row.premStreet, row.city, tail].filter(Boolean).join(", ");
}
