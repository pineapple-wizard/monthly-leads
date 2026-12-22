import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type CaliforniaReportedEntry = {
  key: string;
  firstSeen: string;
};

export type CaliforniaStore = {
  reported: CaliforniaReportedEntry[];
  lastReportDate: string | null;
  updatedAt: string | null;
};

export const CALIFORNIA_STORE_PATH = "data/california-reported.json";
export const MAX_CATCH_UP_DAYS = 7;

export async function loadCaliforniaStore(filePath = CALIFORNIA_STORE_PATH): Promise<CaliforniaStore> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as Partial<CaliforniaStore>;
    return {
      reported: Array.isArray(parsed.reported) ? parsed.reported : [],
      lastReportDate: typeof parsed.lastReportDate === "string" ? parsed.lastReportDate : null,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { reported: [], lastReportDate: null, updatedAt: null };
    }
    throw error;
  }
}

export async function saveCaliforniaStore(store: CaliforniaStore, filePath = CALIFORNIA_STORE_PATH): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(store, null, 2)}\n`);
}

/** Dates after lastReportDate through yesterday, keeping the newest `cap` days. */
export function catchUpDates(lastReportDate: string | null, yesterday: string, cap = MAX_CATCH_UP_DAYS): string[] {
  if (!lastReportDate || lastReportDate >= yesterday) return [yesterday];
  const dates: string[] = [];
  for (let day = addDays(lastReportDate, 1); day <= yesterday; day = addDays(day, 1)) {
    dates.push(day);
  }
  return dates.slice(-cap);
}

export function reportedKeys(store: CaliforniaStore): Set<string> {
  return new Set(store.reported.map((entry) => entry.key));
}

export function buildNextCaliforniaStore(
  store: CaliforniaStore,
  args: { asOf: string; keys: string[]; lastReportDate: string | null },
  keepMonths = 18,
): CaliforniaStore {
  const cutoff = addMonths(args.asOf, -keepMonths);
  const reported = store.reported.filter((entry) => entry.firstSeen >= cutoff);
  const seen = new Set(reported.map((entry) => entry.key));
  for (const key of args.keys) {
    if (!key || seen.has(key)) continue;
    reported.push({ key, firstSeen: args.asOf });
    seen.add(key);
  }
  const lastReportDate =
    args.lastReportDate && (!store.lastReportDate || args.lastReportDate > store.lastReportDate)
      ? args.lastReportDate
      : store.lastReportDate;
  return { reported, lastReportDate, updatedAt: args.asOf };
}

export function addDays(isoDay: string, days: number): string {
  const [year, month, day] = isoDay.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addMonths(isoDay: string, months: number): string {
  const [year, month, day] = isoDay.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}
