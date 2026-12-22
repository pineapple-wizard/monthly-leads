const BASE = "https://www.abc.ca.gov/licensing/licensing-reports";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const RETRY_WAIT_MS = 30_000;

export type ReportLetter = "A" | "B" | "C";

const REPORT_URLS: Record<ReportLetter, { path: string; type: number }> = {
  A: { path: "new-applications", type: 2 },
  B: { path: "issued-licenses", type: 1 },
  C: { path: "status-changes", type: 3 },
};

export type AbcRow = {
  letter: ReportLetter;
  reportDate: string;
  licenseNumber: string;
  status: string;
  licenseType: string;
  tradeName: string;
  owner: string;
  action: string;
  escrow: string;
  premStreet: string;
  city: string;
  countyCode: string;
  zip: string;
  mailingAddress: string;
  statusFrom: string;
  statusTo: string;
  transfer: string;
};

export type AbcPage = {
  rows: AbcRow[];
  noReport: boolean;
};

export function reportUrl(letter: ReportLetter, isoDate: string): string {
  const { path, type } = REPORT_URLS[letter];
  return `${BASE}/${path}/?RPTTYPE=${type}&RPTDATE=${abcDate(isoDate)}`;
}

export function licenseLink(licenseNumber: string): string {
  return `https://www.abc.ca.gov/licensing/license-lookup/single-license/?RPTTYPE=12&LICENSE=${encodeURIComponent(licenseNumber)}`;
}

export async function fetchAbcReport(
  letter: ReportLetter,
  isoDate: string,
  waitMs = RETRY_WAIT_MS,
): Promise<AbcPage> {
  const html = await fetchWithRetry(reportUrl(letter, isoDate), waitMs);
  return parseAbcPage(html, letter, isoDate);
}

async function fetchWithRetry(url: string, waitMs: number): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let status = 0;
    let body = "";
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
        signal: AbortSignal.timeout(60_000),
      });
      status = response.status;
      body = await response.text();
      if (response.ok) return body;
    } catch (error) {
      if (attempt === 1) throw error;
      await sleep(waitMs);
      continue;
    }
    const retryable = status === 403 || status >= 500;
    if (!retryable || attempt === 1) {
      throw new Error(`California ABC returned ${status}`);
    }
    await sleep(waitMs);
  }
  throw new Error("California ABC request failed");
}

export function parseAbcPage(html: string, letter: ReportLetter, isoDate: string): AbcPage {
  const table = extractTable(html);
  if (!table) {
    if (/There were no\b[^<]{0,160}selected report date/i.test(html)) {
      return { rows: [], noReport: true };
    }
    throw new Error("California ABC page had no license table");
  }
  const rows = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => cells(match[1] ?? ""));
  const header = rows[0] ?? [];
  const index = (name: string): number => header.findIndex((cell) => normalizeHeader(cell) === normalizeHeader(name));
  const column = (cellsOfRow: string[], name: string): string => {
    const position = index(name);
    return position === -1 ? "" : (cellsOfRow[position] ?? "");
  };
  if (index("License Number") === -1) {
    throw new Error("California ABC table is missing the License Number column");
  }

  const parsed: AbcRow[] = [];
  for (const row of rows.slice(1)) {
    const licenseNumber = column(row, "License Number");
    if (!licenseNumber) continue;
    const { tradeName, owner } = splitOwner(column(row, "Primary Owner and Premises Addr."));
    const statusChange = splitLines(column(row, "Status Changed From/To"));
    parsed.push({
      letter,
      reportDate: isoDate,
      licenseNumber,
      status: column(row, "Status"),
      licenseType: licenseTypeCode(column(row, "Type| Dup")),
      tradeName,
      owner,
      action: column(row, "Action").toUpperCase(),
      escrow: column(row, "Escrow"),
      premStreet: column(row, "Prem Street"),
      city: column(row, "City"),
      countyCode: column(row, "County").padStart(2, "0"),
      zip: column(row, "Zip Code"),
      mailingAddress: mailing(row, column),
      statusFrom: (statusChange[0] ?? "").toUpperCase(),
      statusTo: (statusChange[1] ?? "").toUpperCase(),
      transfer: column(row, "Transfer-From/To"),
    });
  }
  return { rows: parsed, noReport: false };
}

export function licenseTypeCode(value: string): string {
  const code = (value.split("|")[0] ?? "").trim();
  return /^\d+$/.test(code) ? code.padStart(2, "0") : code;
}

export function splitOwner(value: string): { tradeName: string; owner: string } {
  const lines = splitLines(value);
  const first = lines[0] ?? "";
  const dba = /^DBA:\s*(.*)$/i.exec(first);
  if (dba) {
    return { tradeName: dba[1]?.trim() || lines[1] || "", owner: lines[1] ?? "" };
  }
  return { tradeName: first, owner: first };
}

function mailing(row: string[], column: (row: string[], name: string) => string): string {
  const street = column(row, "Mailing Street");
  const city = column(row, "Mailing City");
  const state = column(row, "Mailing State");
  const zip = column(row, "Mailing Zip Code");
  const tail = [state, zip].filter(Boolean).join(" ");
  return [street, city, tail].filter(Boolean).join(", ");
}

function extractTable(html: string): string | null {
  const start = html.search(/<table[^>]*id="license_report"/i);
  if (start === -1) return null;
  const end = html.indexOf("</table>", start);
  return end === -1 ? html.slice(start) : html.slice(start, end);
}

function cells(rowHtml: string): string[] {
  return [...rowHtml.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((match) => cellText(match[1] ?? ""));
}

function cellText(value: string): string {
  const withBreaks = value.replace(/<br\s*\/?>/gi, " | ");
  const plain = decodeEntities(withBreaks.replace(/<[^>]+>/g, ""));
  return plain
    .split("|")
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" | ");
}

function splitLines(value: string): string[] {
  return value
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
}

function normalizeHeader(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
}

function abcDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${month}/${day}/${year}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
