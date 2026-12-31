import { licenseMonth, monthWindow } from "./period.ts";

export const LICENSE_TYPES = ["MB", "BG", "BE", "N", "NB", "NE", "BP"] as const;

const LICENSE_LABELS: Record<string, string> = {
  MB: "Mixed Beverage Permit",
  BG: "Wine and Malt Beverage Retailer's Permit",
  BE: "Retail Dealer's On-Premise License",
  N: "Private Club Registration Permit",
  NB: "Private Club Malt Beverage and Wine Permit",
  NE: "Private Club Exemption Certificate",
  BP: "Brewpub License",
};

const PAGE_SIZE = 1000;
const PENDING_URL = "https://data.texas.gov/api/v3/views/mxm5-tdpj/query.json";
const ISSUED_URL = "https://data.texas.gov/api/v3/views/7hf9-qc9f/query.json";

export type PermitWindow = {
  from: string;
  through: string;
  before: string;
  rangeLabel: string;
  monthLabel: string;
};

export type PendingApplication = {
  applicationId: string;
  tradeName: string;
  licenseType: string;
  licenseTypeLabel: string;
  applicationStatus: string;
  submissionDate: string;
  owner: string;
  address: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
};

export type IssuedLicense = {
  licenseId: string;
  tradeName: string;
  licenseType: string;
  licenseTypeLabel: string;
  originalIssueDate: string;
  primaryStatus: string;
  owner: string;
  address: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  foodAndBeverage: boolean;
  lateHours: boolean;
};

export type PermitList<T> = {
  rows: T[];
  truncated: boolean;
  count: number;
  error: string | null;
};

export function permitWindow(now = new Date(), monthKey?: string): PermitWindow {
  return monthWindow(licenseMonth(now, monthKey));
}

export function pendingQuery(window: PermitWindow): string {
  return [
    "SELECT application_id, license_type, applicationstatus, primary_license_id, subordinate_license_id, submission_date, trade_name, owner, address, address_2, city, state, zip",
    `WHERE submission_date >= '${window.from}' AND submission_date < '${window.before}'`,
    `  AND license_type IN (${licenseList()})`,
    "  AND subordinate_license_id IS NULL",
    "ORDER BY submission_date DESC, trade_name ASC",
  ].join("\n");
}

export function issuedQuery(window: PermitWindow): string {
  return [
    "SELECT license_id, trade_name, license_type, primary_status, original_issue_date, owner, address, address_2, city, state, zip, phone, county, subordinates, fb, lh",
    `WHERE original_issue_date >= '${window.from}' AND original_issue_date < '${window.before}'`,
    `  AND license_type IN (${licenseList()})`,
    "ORDER BY original_issue_date DESC, trade_name ASC",
  ].join("\n");
}

export function readPending(data: unknown): PermitList<PendingApplication> {
  const rows = readRows(data)
    .filter((row) => !text(row.subordinate_license_id))
    .map((row) => ({
      applicationId: cleanId(row.application_id),
      tradeName: text(row.trade_name),
      licenseType: text(row.license_type),
      licenseTypeLabel: licenseLabel(text(row.license_type)),
      applicationStatus: text(row.applicationstatus),
      submissionDate: cleanDate(row.submission_date),
      owner: text(row.owner),
      address: text(row.address),
      address2: text(row.address_2),
      city: text(row.city),
      state: text(row.state),
      zip: text(row.zip),
    }));
  return list(rows);
}

export function readIssued(data: unknown): PermitList<IssuedLicense> {
  const rows = readRows(data).map((row) => ({
    licenseId: cleanId(row.license_id),
    tradeName: text(row.trade_name),
    licenseType: text(row.license_type),
    licenseTypeLabel: licenseLabel(text(row.license_type)),
    originalIssueDate: cleanDate(row.original_issue_date),
    primaryStatus: text(row.primary_status),
    owner: text(row.owner),
    address: text(row.address),
    address2: text(row.address_2),
    city: text(row.city),
    state: text(row.state),
    zip: text(row.zip),
    phone: text(row.phone),
    foodAndBeverage: flag(row.fb),
    lateHours: flag(row.lh),
  }));
  return list(rows);
}

export async function fetchPermits(
  window: PermitWindow,
  keyId: string,
  keySecret: string,
): Promise<{ pending: PermitList<PendingApplication>; issued: PermitList<IssuedLicense> }> {
  const [pending, issued] = await Promise.all([
    fetchList(PENDING_URL, pendingQuery(window), keyId, keySecret, readPending),
    fetchList(ISSUED_URL, issuedQuery(window), keyId, keySecret, readIssued),
  ]);
  return { pending, issued };
}

export function licenseLabel(code: string): string {
  const name = LICENSE_LABELS[code];
  return name ? `${name} (${code})` : code;
}

function licenseList(): string {
  return LICENSE_TYPES.map((type) => `'${type}'`).join(",");
}

async function fetchList<T>(
  url: string,
  query: string,
  keyId: string,
  keySecret: string,
  read: (data: unknown) => PermitList<T>,
): Promise<PermitList<T>> {
  try {
    const rows: Record<string, unknown>[] = [];
    for (let pageNumber = 1; ; pageNumber += 1) {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query,
          page: { pageNumber, pageSize: PAGE_SIZE },
          includeSystem: false,
          includeSynthetic: false,
        }),
        signal: AbortSignal.timeout(60_000),
      });
      const body = await response.text();
      if (!response.ok) {
        return empty(`Texas Open Data request failed (${response.status}): ${body.slice(0, 500)}`);
      }
      const page = readRows(JSON.parse(body) as unknown);
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
    return read(rows);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return empty(message);
  }
}

function list<T>(rows: T[]): PermitList<T> {
  return {
    rows,
    truncated: false,
    count: rows.length,
    error: null,
  };
}

function empty<T>(error: string): PermitList<T> {
  return { rows: [], truncated: false, count: 0, error };
}

function readRows(data: unknown): Record<string, unknown>[] {
  if (!Array.isArray(data)) {
    throw new Error("Texas Open Data returned a response that was not a list.");
  }
  return data.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object");
}

export function cleanId(value: unknown): string {
  return text(value).replace(/\.0$/, "");
}

function cleanDate(value: unknown): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text(value));
  return match?.[1] ?? "";
}

function flag(value: unknown): boolean {
  return text(value) === "1";
}

function text(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

