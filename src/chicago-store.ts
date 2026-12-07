import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type ReportedEntry = {
  key: string;
  firstSeen: string;
  kind: "id" | "venue" | "inspection";
};

export type ChicagoStore = {
  reportedIds: ReportedEntry[];
  reportedVenues: ReportedEntry[];
  reportedInspections: ReportedEntry[];
  updatedAt: string | null;
};

const DEFAULT_STORE: ChicagoStore = {
  reportedIds: [],
  reportedVenues: [],
  reportedInspections: [],
  updatedAt: null,
};

export const DEFAULT_STORE_PATH = "data/chicago-reported.json";

export async function loadChicagoStore(filePath = DEFAULT_STORE_PATH): Promise<ChicagoStore> {
  try {
    const text = await readFile(filePath, "utf8");
    const parsed = JSON.parse(text) as Partial<ChicagoStore>;
    return {
      reportedIds: Array.isArray(parsed.reportedIds) ? parsed.reportedIds : [],
      reportedVenues: Array.isArray(parsed.reportedVenues) ? parsed.reportedVenues : [],
      reportedInspections: Array.isArray(parsed.reportedInspections) ? parsed.reportedInspections : [],
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(DEFAULT_STORE);
    throw error;
  }
}

export function pruneChicagoStore(store: ChicagoStore, asOf: string, keepMonths = 18): ChicagoStore {
  const cutoff = addMonths(asOf, -keepMonths);
  return {
    reportedIds: store.reportedIds.filter((entry) => entry.firstSeen >= cutoff),
    reportedVenues: store.reportedVenues.filter((entry) => entry.firstSeen >= cutoff),
    reportedInspections: store.reportedInspections.filter((entry) => entry.firstSeen >= cutoff),
    updatedAt: store.updatedAt,
  };
}

export function knownKeys(store: ChicagoStore): {
  ids: Set<string>;
  venues: Set<string>;
  inspections: Set<string>;
} {
  return {
    ids: new Set(store.reportedIds.map((entry) => entry.key)),
    venues: new Set(store.reportedVenues.map((entry) => entry.key)),
    inspections: new Set(store.reportedInspections.map((entry) => entry.key)),
  };
}

export function rememberReported(
  store: ChicagoStore,
  asOf: string,
  args: {
    ids: string[];
    venues: string[];
    inspections: string[];
  },
): ChicagoStore {
  const next = pruneChicagoStore(store, asOf);
  const ids = new Set(next.reportedIds.map((entry) => entry.key));
  const venues = new Set(next.reportedVenues.map((entry) => entry.key));
  const inspections = new Set(next.reportedInspections.map((entry) => entry.key));

  for (const key of args.ids) {
    if (!key || ids.has(key)) continue;
    next.reportedIds.push({ key, firstSeen: asOf, kind: "id" });
    ids.add(key);
  }
  for (const key of args.venues) {
    if (!key || venues.has(key)) continue;
    next.reportedVenues.push({ key, firstSeen: asOf, kind: "venue" });
    venues.add(key);
  }
  for (const key of args.inspections) {
    if (!key || inspections.has(key)) continue;
    next.reportedInspections.push({ key, firstSeen: asOf, kind: "inspection" });
    inspections.add(key);
  }
  next.updatedAt = asOf;
  return next;
}

export async function saveChicagoStore(store: ChicagoStore, filePath = DEFAULT_STORE_PATH): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(store, null, 2)}\n`);
}

function addMonths(isoDay: string, months: number): string {
  const [year, month, day] = isoDay.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}
