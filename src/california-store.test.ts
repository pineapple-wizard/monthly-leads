import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { AbcPage, AbcRow, ReportLetter } from "./california-abc.ts";
import { buildNextCaliforniaStore, catchUpDates } from "./california-store.ts";
import { commitCaliforniaStore, fetchCaliforniaReport } from "./california.ts";

test("catch-up dates: first run, after a weekend, capped at 7, rerun", () => {
  assert.deepEqual(catchUpDates(null, "2026-12-21"), ["2026-12-21"]);
  assert.deepEqual(catchUpDates("2026-12-18", "2026-12-21"), ["2026-12-19", "2026-12-20", "2026-12-21"]);
  assert.deepEqual(catchUpDates("2026-12-01", "2026-12-21"), [
    "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21",
  ]);
  assert.deepEqual(catchUpDates("2026-12-21", "2026-12-21"), ["2026-12-21"]);
  assert.deepEqual(catchUpDates("2026-12-31", "2027-01-01"), ["2027-01-01"]);
});

test("store prunes entries older than 18 months and never moves lastReportDate backwards", () => {
  const next = buildNextCaliforniaStore(
    {
      reported: [
        { key: "A|1", firstSeen: "2025-01-01" },
        { key: "A|2", firstSeen: "2026-01-01" },
      ],
      lastReportDate: "2026-12-20",
      updatedAt: null,
    },
    { asOf: "2026-12-22", keys: ["A|2", "B|2"], lastReportDate: "2026-12-19" },
  );
  assert.deepEqual(
    next.reported.map((entry) => entry.key),
    ["A|2", "B|2"],
  );
  assert.equal(next.lastReportDate, "2026-12-20");
  assert.equal(next.updatedAt, "2026-12-22");
});

function abcRow(letter: ReportLetter, licenseNumber: string, reportDate: string): AbcRow {
  return {
    letter,
    reportDate,
    licenseNumber,
    status: "PEND",
    licenseType: "47",
    tradeName: `VENUE ${licenseNumber}`,
    owner: "OWNER",
    action: "ORI",
    escrow: "",
    premStreet: "",
    city: "",
    countyCode: "19",
    zip: "",
    mailingAddress: "",
    statusFrom: "ACTIVE",
    statusTo: "SUREND",
    transfer: "",
  };
}

test("report skips keys already sent for the same letter and keeps failed days for retry", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ca-store-"));
  const storePath = path.join(dir, "store.json");
  await writeFile(
    storePath,
    JSON.stringify({ reported: [{ key: "A|100", firstSeen: "2026-12-10" }], lastReportDate: "2026-12-18", updatedAt: null }),
  );
  const fetchPage = async (letter: ReportLetter, date: string): Promise<AbcPage> => {
    if (letter === "C" && date === "2026-12-21") throw new Error("California ABC returned 403");
    if (date !== "2026-12-19") return { rows: [], noReport: true };
    return { rows: [abcRow(letter, "100", date), abcRow(letter, "101", date)], noReport: false };
  };
  const report = await fetchCaliforniaReport(new Date("2026-12-22T17:00:00Z"), { storePath, fetchPage });
  assert.deepEqual(report.dates, ["2026-12-19", "2026-12-20", "2026-12-21"]);
  assert.deepEqual(
    report.newVenues.rows.map((row) => row.key),
    ["A|101"],
  );
  assert.deepEqual(
    report.issued.rows.map((row) => row.key).sort(),
    ["B|100", "B|101"],
  );
  assert.match(report.closings.error ?? "", /2026-12-21: California ABC returned 403/);
  assert.equal(report.lastGoodDate, "2026-12-20");

  await commitCaliforniaStore(report, storePath);
  const saved = JSON.parse(await readFile(storePath, "utf8"));
  assert.equal(saved.lastReportDate, "2026-12-20");
  assert.deepEqual(
    saved.reported.map((entry: { key: string }) => entry.key).sort(),
    ["A|100", "A|101", "B|100", "B|101", "C|100", "C|101"],
  );
});
