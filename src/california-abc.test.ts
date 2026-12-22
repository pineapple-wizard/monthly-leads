import assert from "node:assert/strict";
import test from "node:test";
import { licenseTypeCode, parseAbcPage, reportUrl, splitOwner } from "./california-abc.ts";

const HEADER = [
  "License Number",
  "Status",
  "Type| Dup",
  "Expir. Date",
  "Primary Owner and Premises Addr.",
  "Mailing Addr.",
  "Action",
  "Conditions",
  "Escrow",
  "District Code",
  "Geo Code",
  "Prem Street",
  "City",
  "County",
  "Zip Code",
  "Mailing Street",
  "Mailing City",
  "Mailing Zip Code",
  "Mailing State",
];

function page(rows: string[][], header = HEADER): string {
  const th = header.map((label) => `<th>${label.replace("|", "|<br>")}</th>`).join("");
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("");
  return `<html><body><table id="license_report" class="x"><tr>${th}</tr>${body}</table></body></html>`;
}

test("california parser finds columns by header and splits DBA owners", () => {
  const html = page([
    [
      "682998",
      "PEND",
      "47<br>0",
      "",
      "DBA: UOVO<br>PASTA UOVO LLC<br>445 N. CANON DR, #100,<br>BEVERLY HILLS, CA 90210",
      "<br>",
      "PER/PRM",
      "",
      "ACME ESCROW &amp; TITLE",
      "LA",
      "1900",
      "445 N. CANON DR, #100",
      "BEVERLY HILLS",
      "19",
      "90210",
      "1 MAIN ST",
      "LOS ANGELES",
      "90012",
      "CA",
    ],
    ["700001", "PEND", "2<br>0", "", "SMITH WINERY INC<br>1 VINE RD", "", "ORI", "", "", "", "", "1 VINE RD", "NAPA", "28", "94558", "", "", "", ""],
  ]);
  const { rows, noReport } = parseAbcPage(html, "A", "2026-12-21");
  assert.equal(noReport, false);
  assert.equal(rows.length, 2);
  const first = rows[0]!;
  assert.equal(first.licenseNumber, "682998");
  assert.equal(first.licenseType, "47");
  assert.equal(first.tradeName, "UOVO");
  assert.equal(first.owner, "PASTA UOVO LLC");
  assert.equal(first.action, "PER/PRM");
  assert.equal(first.escrow, "ACME ESCROW & TITLE");
  assert.equal(first.countyCode, "19");
  assert.equal(first.mailingAddress, "1 MAIN ST, LOS ANGELES, CA 90012");
  assert.equal(first.reportDate, "2026-12-21");
  const second = rows[1]!;
  assert.equal(second.licenseType, "02");
  assert.equal(second.tradeName, "SMITH WINERY INC");
  assert.equal(second.owner, "SMITH WINERY INC");
});

test("california parser reads report C status and transfer columns regardless of order", () => {
  const header = ["Transfer-From/To", "License Number", "Status Changed From/To", "Type| Dup", "Primary Owner and Premises Addr.", "County"];
  const html = page([["47-618594/ 47-665982", "618594", "ACTIVE<br>SUREND", "47<br>0", "JOE BAR LLC", "38"]], header);
  const [row] = parseAbcPage(html, "C", "2026-12-21").rows;
  assert.equal(row?.statusFrom, "ACTIVE");
  assert.equal(row?.statusTo, "SUREND");
  assert.equal(row?.transfer, "47-618594/ 47-665982");
  assert.equal(row?.countyCode, "38");
});

test("california parser treats the no-report sentence as zero rows", () => {
  const html = "<p>There were no new applications taken on the selected report date.</p>";
  assert.deepEqual(parseAbcPage(html, "A", "2026-12-20"), { rows: [], noReport: true });
});

test("california parser errors when the page has neither table nor sentence", () => {
  assert.throws(() => parseAbcPage("<html>Just a moment...</html>", "A", "2026-12-21"), /no license table/);
});

test("california helpers", () => {
  assert.equal(licenseTypeCode("2 | 0"), "02");
  assert.equal(licenseTypeCode("47 | 1"), "47");
  assert.deepEqual(splitOwner("DBA: UOVO | PASTA UOVO LLC | 445 N. CANON DR"), {
    tradeName: "UOVO",
    owner: "PASTA UOVO LLC",
  });
  assert.equal(
    reportUrl("B", "2026-12-21"),
    "https://www.abc.ca.gov/licensing/licensing-reports/issued-licenses/?RPTTYPE=1&RPTDATE=12/21/2026",
  );
});
