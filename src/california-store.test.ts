import assert from "node:assert/strict";
import test from "node:test";
import type { AbcPage, AbcRow, ReportLetter } from "./california-abc.ts";
import { fetchCaliforniaReport } from "./california.ts";
import { monthDays, periodFromKey } from "./period.ts";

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

test("california fetches every day of the month and keeps licenses already seen earlier", async () => {
  const dates = monthDays(periodFromKey("2026-10"));
  assert.equal(dates.length, 31);
  const fetched: string[] = [];
  const fetchPage = async (letter: ReportLetter, date: string): Promise<AbcPage> => {
    fetched.push(`${letter}:${date}`);
    if (letter === "C" && date === "2026-10-31") throw new Error("California ABC returned 403");
    if (date !== "2026-10-19") return { rows: [], noReport: true };
    return { rows: [abcRow(letter, "100", date), abcRow(letter, "101", date)], noReport: false };
  };
  const report = await fetchCaliforniaReport(dates, "October 1–October 31, 2026", { fetchPage });
  assert.equal(fetched.length, 93);
  assert.equal(report.dates[0], "2026-10-01");
  assert.equal(report.dates.at(-1), "2026-10-31");
  assert.deepEqual(
    report.newVenues.rows.map((row) => row.key).sort(),
    ["A|100", "A|101"],
  );
  assert.deepEqual(
    report.issued.rows.map((row) => row.key).sort(),
    ["B|100", "B|101"],
  );
  assert.match(report.closings.error ?? "", /2026-10-31: California ABC returned 403/);
  assert.equal(report.rangeLabel, "October 1–October 31, 2026");
});
