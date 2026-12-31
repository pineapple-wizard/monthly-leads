import { type AbcPage, fetchAbcReport, type ReportLetter } from "./california-abc.ts";
import { type CaliforniaVenue, groupCalifornia } from "./california-filters.ts";

export type CaliforniaSection = {
  dates: string[];
  rows: CaliforniaVenue[];
  noReport: boolean;
  error: string | null;
};

export type CaliforniaReport = {
  rangeLabel: string;
  dates: string[];
  newVenues: CaliforniaSection;
  ownershipChanges: CaliforniaSection;
  issued: CaliforniaSection;
  closings: CaliforniaSection;
};

export type FetchPage = (letter: ReportLetter, isoDate: string) => Promise<AbcPage>;

type LetterResult = {
  rows: CaliforniaVenue[];
  noReport: boolean;
  error: string | null;
};

export async function fetchCaliforniaReport(
  dates: string[],
  rangeLabel: string,
  options: { fetchPage?: FetchPage } = {},
): Promise<CaliforniaReport> {
  const fetchPage = options.fetchPage ?? ((letter, isoDate) => fetchAbcReport(letter, isoDate));

  const results = {} as Record<ReportLetter, LetterResult>;
  for (const letter of ["A", "B", "C"] as const) {
    results[letter] = await fetchLetter(letter, dates, fetchPage);
  }

  const a = results.A;
  const section = (result: LetterResult, rows: CaliforniaVenue[]): CaliforniaSection => ({
    dates,
    rows,
    noReport: result.noReport,
    error: result.error,
  });

  return {
    rangeLabel,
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
  };
}

export function californiaErrors(report: CaliforniaReport): string[] {
  return [report.newVenues, report.issued, report.closings]
    .map((section) => section.error)
    .filter((error): error is string => Boolean(error));
}

async function fetchLetter(
  letter: ReportLetter,
  dates: string[],
  fetchPage: FetchPage,
): Promise<LetterResult> {
  const rows = [];
  const errors: string[] = [];
  let allNoReport = true;
  for (const date of dates) {
    try {
      const page = await fetchPage(letter, date);
      rows.push(...page.rows);
      if (!page.noReport) allNoReport = false;
    } catch (error) {
      errors.push(`${date}: ${message(error)}`);
    }
  }
  return {
    rows: groupCalifornia(rows),
    noReport: errors.length === 0 && allNoReport,
    error: errors.length ? errors.join("; ") : null,
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
