import { type AbcPage, fetchAbcReport, type ReportLetter } from "./california-abc.ts";
import { type CaliforniaVenue, groupCalifornia } from "./california-filters.ts";
import {
  addDays,
  buildNextCaliforniaStore,
  CALIFORNIA_STORE_PATH,
  catchUpDates,
  loadCaliforniaStore,
  reportedKeys,
  saveCaliforniaStore,
} from "./california-store.ts";

export type CaliforniaSection = {
  dates: string[];
  rows: CaliforniaVenue[];
  noReport: boolean;
  error: string | null;
};

export type CaliforniaReport = {
  today: string;
  yesterday: string;
  dates: string[];
  newVenues: CaliforniaSection;
  ownershipChanges: CaliforniaSection;
  issued: CaliforniaSection;
  closings: CaliforniaSection;
  /** Newest date through which every report loaded; null if the first date failed. */
  lastGoodDate: string | null;
};

export type FetchPage = (letter: ReportLetter, isoDate: string) => Promise<AbcPage>;

type LetterResult = {
  rows: CaliforniaVenue[];
  noReport: boolean;
  error: string | null;
  failedDates: Set<string>;
};

export async function fetchCaliforniaReport(
  now: Date,
  options: { storePath?: string; fetchPage?: FetchPage } = {},
): Promise<CaliforniaReport> {
  const fetchPage = options.fetchPage ?? ((letter, isoDate) => fetchAbcReport(letter, isoDate));
  const store = await loadCaliforniaStore(options.storePath ?? CALIFORNIA_STORE_PATH);
  const today = losAngelesDay(now);
  const yesterday = addDays(today, -1);
  const dates = catchUpDates(store.lastReportDate, yesterday);
  const known = reportedKeys(store);

  const results = {} as Record<ReportLetter, LetterResult>;
  for (const letter of ["A", "B", "C"] as const) {
    results[letter] = await fetchLetter(letter, dates, known, fetchPage);
  }

  const a = results.A;
  const section = (result: LetterResult, rows: CaliforniaVenue[]): CaliforniaSection => ({
    dates,
    rows,
    noReport: result.noReport,
    error: result.error,
  });

  let lastGoodDate: string | null = null;
  for (const date of dates) {
    if ([results.A, results.B, results.C].some((result) => result.failedDates.has(date))) break;
    lastGoodDate = date;
  }

  return {
    today,
    yesterday,
    dates,
    newVenues: section(
      a,
      a.rows.filter((row) => row.actionKind === "new" || row.actionKind === "relocation" || row.actionKind === "unknown"),
    ),
    ownershipChanges: section(
      a,
      a.rows.filter((row) => row.actionKind === "ownership" || row.actionKind === "ownership_relocation"),
    ),
    issued: section(results.B, results.B.rows),
    closings: section(results.C, results.C.rows),
    lastGoodDate,
  };
}

export async function commitCaliforniaStore(
  report: CaliforniaReport,
  storePath = CALIFORNIA_STORE_PATH,
): Promise<void> {
  const store = await loadCaliforniaStore(storePath);
  const keys = [report.newVenues, report.ownershipChanges, report.issued, report.closings].flatMap((section) =>
    section.rows.map((row) => row.key),
  );
  const next = buildNextCaliforniaStore(store, {
    asOf: report.today,
    keys,
    lastReportDate: report.lastGoodDate,
  });
  await saveCaliforniaStore(next, storePath);
}

export function californiaErrors(report: CaliforniaReport): string[] {
  return [report.newVenues, report.issued, report.closings]
    .map((section) => section.error)
    .filter((error): error is string => Boolean(error));
}

async function fetchLetter(
  letter: ReportLetter,
  dates: string[],
  known: Set<string>,
  fetchPage: FetchPage,
): Promise<LetterResult> {
  const rows = [];
  const errors: string[] = [];
  const failedDates = new Set<string>();
  let allNoReport = true;
  for (const date of dates) {
    try {
      const page = await fetchPage(letter, date);
      rows.push(...page.rows);
      if (!page.noReport) allNoReport = false;
    } catch (error) {
      failedDates.add(date);
      errors.push(dates.length > 1 ? `${date}: ${message(error)}` : message(error));
    }
  }
  return {
    rows: groupCalifornia(rows).filter((row) => !known.has(row.key)),
    noReport: errors.length === 0 && allNoReport,
    error: errors.length ? errors.join("; ") : null,
    failedDates,
  };
}

export function losAngelesDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
