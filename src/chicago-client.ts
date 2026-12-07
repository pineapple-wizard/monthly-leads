const BASE = "https://data.cityofchicago.org";
const PAGE_SIZE = 5000;
const REQUIRED_LICENSE_FIELDS = [
  "id",
  "license_id",
  "license_number",
  "account_number",
  "site_number",
  "legal_name",
  "doing_business_as_name",
  "address",
  "zip_code",
  "ward",
  "community_area_name",
  "neighborhood",
  "license_code",
  "license_description",
  "business_activity",
  "application_type",
  "application_created_date",
  "payment_date",
  "conditional_approval",
  "license_approved_for_issuance",
  "date_issued",
  "license_start_date",
  "expiration_date",
  "license_status",
  "latitude",
  "longitude",
  "location",
] as const;

export const LICENSE_SELECT = REQUIRED_LICENSE_FIELDS.join(",");

export const TARGET_WHERE = [
  "(",
  "license_description in(",
  "'Tavern',",
  "'Consumption on Premises - Incidental Activity',",
  "'Retail Food Establishment',",
  "'Public Place of Amusement',",
  "'Caterer''s Liquor License',",
  "'Outdoor Patio',",
  "'Late Hour',",
  "'Music and Dance',",
  "'Hotel',",
  "'Bed-and-Breakfast'",
  ")",
  " OR upper(business_activity) like '%HOTEL - 7 OR MORE%'",
  " OR upper(business_activity) like '%BED%BREAKFAST%'",
  ")",
].join("");

export type SocrataRow = Record<string, unknown>;

export async function assertLicenseSchema(appToken: string): Promise<void> {
  const response = await fetch(`${BASE}/api/views/r5kz-chrr.json`, {
    headers: { "X-App-Token": appToken },
    signal: AbortSignal.timeout(60_000),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Chicago schema check failed (${response.status}): ${body.slice(0, 500)}`);
  }
  const data = JSON.parse(body) as { columns?: Array<{ fieldName?: string }> };
  const names = new Set((data.columns ?? []).map((column) => column.fieldName).filter(Boolean));
  const missing = REQUIRED_LICENSE_FIELDS.filter((field) => !names.has(field));
  if (missing.length > 0) {
    throw new Error(`Chicago Business Licenses schema is missing fields: ${missing.join(", ")}`);
  }
}

export async function sodaGet(
  datasetId: string,
  params: Record<string, string>,
  appToken: string,
): Promise<SocrataRow[]> {
  try {
    return await soda21GetAll(datasetId, params, appToken);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/429|5\d\d|retryable/i.test(message)) throw error;
    return soda3Query(datasetId, params, appToken);
  }
}

async function soda21GetAll(
  datasetId: string,
  params: Record<string, string>,
  appToken: string,
): Promise<SocrataRow[]> {
  const rows: SocrataRow[] = [];
  let offset = 0;
  for (;;) {
    const page = await requestWithRetry(async () => {
      const query = new URLSearchParams({
        ...params,
        $limit: String(PAGE_SIZE),
        $offset: String(offset),
      });
      const url = `${BASE}/resource/${datasetId}.json?${query.toString()}`;
      const response = await fetch(url, {
        headers: { "X-App-Token": appToken, Accept: "application/json" },
        signal: AbortSignal.timeout(60_000),
      });
      const body = await response.text();
      if (response.status === 429 || response.status >= 500) {
        const retryAfter = response.headers.get("Retry-After");
        throw Object.assign(new Error(`retryable: SODA 2.1 ${response.status}: ${body.slice(0, 300)}`), {
          retryAfter,
        });
      }
      if (!response.ok) {
        throw new Error(`SODA 2.1 ${datasetId} returned ${response.status}: ${body.slice(0, 500)}`);
      }
      const parsed = JSON.parse(body) as unknown;
      if (!Array.isArray(parsed)) {
        throw new Error(`SODA 2.1 ${datasetId} returned a non-list response`);
      }
      return parsed.filter((row): row is SocrataRow => Boolean(row) && typeof row === "object");
    });
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
}

async function soda3Query(
  datasetId: string,
  params: Record<string, string>,
  appToken: string,
): Promise<SocrataRow[]> {
  const select = params.$select ?? "*";
  const where = params.$where ? ` WHERE ${params.$where}` : "";
  const order = params.$order ? ` ORDER BY ${params.$order}` : "";
  const query = `SELECT ${select}${where}${order}`;
  const rows: SocrataRow[] = [];
  let pageNumber = 1;
  for (;;) {
    const page = await requestWithRetry(async () => {
      const response = await fetch(`${BASE}/api/v3/views/${datasetId}/query.json`, {
        method: "POST",
        headers: {
          "X-App-Token": appToken,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          query,
          page: { pageNumber, pageSize: PAGE_SIZE },
          includeSynthetic: false,
        }),
        signal: AbortSignal.timeout(60_000),
      });
      const body = await response.text();
      if (response.status === 429 || response.status >= 500) {
        const retryAfter = response.headers.get("Retry-After");
        throw Object.assign(new Error(`retryable: SODA 3 ${response.status}: ${body.slice(0, 300)}`), {
          retryAfter,
        });
      }
      if (!response.ok) {
        throw new Error(`SODA 3 ${datasetId} returned ${response.status}: ${body.slice(0, 500)}`);
      }
      const parsed = JSON.parse(body) as unknown;
      if (!Array.isArray(parsed)) {
        throw new Error(`SODA 3 ${datasetId} returned a non-list response`);
      }
      return parsed.filter((row): row is SocrataRow => Boolean(row) && typeof row === "object");
    });
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    pageNumber += 1;
  }
  return rows;
}

async function requestWithRetry<T>(worker: () => Promise<T>): Promise<T> {
  const waits = [2_000, 8_000, 20_000];
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < waits.length; attempt += 1) {
    try {
      return await worker();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const retryable = lastError.message.startsWith("retryable:");
      if (!retryable || attempt === waits.length - 1) {
        throw new Error(lastError.message.replace(/^retryable:\s*/, ""));
      }
      const retryAfter = Number((error as { retryAfter?: string }).retryAfter);
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : waits[attempt];
      await sleep(waitMs);
    }
  }
  throw lastError ?? new Error("Chicago request failed");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
