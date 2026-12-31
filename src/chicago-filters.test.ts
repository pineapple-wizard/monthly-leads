import assert from "node:assert/strict";
import test from "node:test";
import { chicagoWindow, inspectionWhere } from "./chicago.ts";
import {
  applicationTypeLabel,
  groupLicenses,
  isDbaExcluded,
  keepLicenseRow,
  licenseStatusLabel,
  ownershipChangeLabel,
  parseLicenseRow,
  passesRestaurantTest,
  type ChicagoLicenseRow,
} from "./chicago-filters.ts";

function row(overrides: Partial<ChicagoLicenseRow> = {}): ChicagoLicenseRow {
  return {
    id: "1-20261210",
    licenseId: "1",
    licenseNumber: "100",
    accountNumber: "500",
    siteNumber: "1",
    legalName: "Example LLC",
    doingBusinessAsName: "Example Tavern",
    address: "123 Main St",
    zipCode: "60601",
    ward: "42",
    communityAreaName: "LOOP",
    neighborhood: "",
    licenseCode: "1470",
    licenseDescription: "Tavern",
    businessActivity: "",
    applicationType: "ISSUE",
    applicationCreatedDate: "2026-12-10",
    paymentDate: "2026-12-10",
    conditionalApproval: "N",
    licenseApprovedForIssuance: "2026-12-10",
    dateIssued: "2026-12-10",
    licenseStartDate: "2026-12-10",
    expirationDate: "2027-12-09",
    licenseStatus: "AAI",
    latitude: "41.88",
    longitude: "-87.62",
    ...overrides,
  };
}

test("application and status labels match the City codes", () => {
  assert.equal(applicationTypeLabel("ISSUE"), "New license");
  assert.equal(applicationTypeLabel("C_LOC"), "Change of location (moved)");
  assert.equal(licenseStatusLabel("AAI"), "Issued");
  assert.equal(licenseStatusLabel("INQ"), "INQ (undocumented status)");
});

test("retail food keeps dining activity and drops packaged-only stores", () => {
  const restaurant = row({
    licenseDescription: "Retail Food Establishment",
    businessActivity: "Preparation of Food | Dining Area",
  });
  const store = row({
    id: "2",
    licenseDescription: "Retail Food Establishment",
    businessActivity: "Retail Sales of Perishable Foods | Retail Sales of Packaged Liquor",
  });
  assert.equal(passesRestaurantTest(restaurant, [restaurant]), true);
  assert.equal(passesRestaurantTest(store, [store]), false);
  assert.equal(keepLicenseRow(store, [store]), false);
});

test("dba exclusions drop convenience and liquor stores", () => {
  assert.equal(isDbaExcluded("7-Eleven #123"), true);
  assert.equal(isDbaExcluded("Shell Food Mart"), true);
  assert.equal(isDbaExcluded("River North Bistro"), false);
});

test("grouping collapses add-ons onto one venue and keeps the month", () => {
  const tavern = row({ id: "a", licenseDescription: "Tavern", dateIssued: "2026-12-10" });
  const patio = row({
    id: "b",
    licenseDescription: "Outdoor Patio",
    licenseCode: "1477",
    dateIssued: "2026-12-10",
  });
  const earlier = row({
    id: "c",
    accountNumber: "501",
    doingBusinessAsName: "December Bar",
    dateIssued: "2026-12-08",
  });
  const outside = row({
    id: "d",
    accountNumber: "502",
    doingBusinessAsName: "November Bar",
    dateIssued: "2026-11-30",
  });
  const venues = groupLicenses([tavern, patio, earlier, outside], {
    businessDateField: "dateIssued",
    from: "2026-12-01",
    through: "2026-12-31",
  });
  assert.equal(venues.length, 2);
  const main = venues.find((venue) => venue.accountNumber === "500");
  assert.ok(main);
  assert.equal(main?.flags.outdoorPatio, true);
  assert.equal(main?.primaryLicense.includes("Tavern"), true);
  assert.equal(venues.some((venue) => venue.accountNumber === "501"), true);
  assert.equal(venues.some((venue) => venue.accountNumber === "502"), false);
});

test("ownership change uses a prior venue with a recent expiration", () => {
  assert.equal(
    ownershipChangeLabel(
      [{ legalName: "Old Co", doingBusinessAsName: "Old Bar", expirationDate: "2026-01-01" }],
      "2026-12-10",
    ),
    "Yes (prior: Old Bar)",
  );
  assert.equal(
    ownershipChangeLabel(
      [{ legalName: "Old Co", doingBusinessAsName: "Old Bar", expirationDate: "2020-01-01" }],
      "2026-12-10",
    ),
    "No / new site",
  );
});

test("parseLicenseRow reads floating timestamps as calendar days", () => {
  const parsed = parseLicenseRow({
    id: "x",
    date_issued: "2026-12-10T00:00:00.000",
    application_created_date: "2026-12-09T00:00:00.000",
    license_description: "Tavern",
  });
  assert.equal(parsed.dateIssued, "2026-12-10");
  assert.equal(parsed.applicationCreatedDate, "2026-12-09");
});

test("inspection where keeps facility OR group intact", () => {
  const where = inspectionWhere(
    chicagoWindow({
      from: "2026-12-01",
      through: "2026-12-31",
      before: "2027-01-01",
      rangeLabel: "December 1–December 31, 2026",
      monthLabel: "December 2026",
    }),
  );
  assert.match(where, /inspection_date >= '2026-12-01T00:00:00'/);
  assert.match(where, /inspection_date < '2027-01-01T00:00:00'/);
  assert.match(
    where,
    /\(upper\(facility_type\) like '%RESTAURANT%' OR upper\(facility_type\) like '%TAVERN%'/,
  );
  assert.doesNotMatch(where, /AND \( AND/);
  assert.doesNotMatch(where, /AND  OR/);
});
