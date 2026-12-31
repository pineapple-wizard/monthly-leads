import assert from "node:assert/strict";
import test from "node:test";
import { dedupeTabcRows, processTabcLicenses, type TabcRawRow } from "./tennessee-tabc.ts";

test("dedupe prefers the row with a DBA", () => {
  const rows: TabcRawRow[] = [
    { licenseNumber: "LBDRST-DAV-1", dba: null, businessName: "LLC", address: "1 Main", city: "Nashville", licenseSubType: "Restaurant", issueDate: "2026-12-10T00:00:00" },
    { licenseNumber: "LBDRST-DAV-1", dba: "Main Street Bar", businessName: "LLC", address: "1 Main", city: "Nashville", licenseSubType: "Restaurant", issueDate: "2026-12-10T00:00:00" },
  ];
  const deduped = dedupeTabcRows(rows);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0]?.dba, "Main Street Bar");
});

test("processTabcLicenses keeps issues in the month and folds caterers", () => {
  const rows: TabcRawRow[] = [
    {
      licenseNumber: "LBDRST-DAV-1",
      dba: "River Bar",
      businessName: "River LLC",
      address: "900   RIVER BLUFF DR",
      city: "MADISON",
      county: "DAVIDSON",
      licenseSubType: "Restaurant",
      issueDate: "2026-12-10T12:00:00",
      licenseStatus: "Active",
    },
    {
      licenseNumber: "LBDCAT-DAV-2",
      dba: "River Catering",
      businessName: "River LLC",
      address: "900 RIVER BLUFF DR",
      city: "MADISON",
      county: "DAVIDSON",
      licenseSubType: "Caterer",
      issueDate: "2026-12-10T12:00:00",
      licenseStatus: "Active",
    },
    {
      licenseNumber: "LBDRST-DAV-3",
      dba: "Old Place",
      businessName: "Old LLC",
      address: "1 Main",
      city: "Nashville",
      licenseSubType: "Restaurant",
      issueDate: "2020-01-01T00:00:00",
      licenseStatus: "Active",
    },
  ];
  const { licenses } = processTabcLicenses(rows, { from: "2026-12-01", through: "2026-12-31" }, {
    "900 RIVER BLUFF DR|MADISON": "Previous Owner LLC",
  });
  assert.equal(licenses.length, 1);
  assert.equal(licenses[0]?.tradeName, "River Bar");
  assert.equal(licenses[0]?.address, "900 RIVER BLUFF DR");
  assert.equal(licenses[0]?.caterer, true);
  assert.match(licenses[0]?.ownershipChange ?? "", /Likely \(previous: Previous Owner LLC\)/);
});

test("standalone caterer is listed when no primary shares the address", () => {
  const rows: TabcRawRow[] = [
    {
      licenseNumber: "LBDCAT-DAV-9",
      dba: "Only Caterer",
      businessName: "Cater LLC",
      address: "50 Side St",
      city: "Nashville",
      licenseSubType: "Caterer",
      issueDate: "2026-12-10T00:00:00",
      licenseStatus: "Active",
    },
  ];
  const { licenses } = processTabcLicenses(rows, { from: "2026-12-01", through: "2026-12-31" }, {});
  assert.equal(licenses.length, 1);
  assert.equal(licenses[0]?.licenseSubType, "Caterer");
  assert.equal(licenses[0]?.caterer, true);
  assert.equal(licenses[0]?.ownershipChange, "New");
});
