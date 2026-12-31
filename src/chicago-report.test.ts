import assert from "node:assert/strict";
import test from "node:test";
import { renderChicagoHtml, renderChicagoText } from "./chicago-report.ts";
import type { ChicagoReport } from "./chicago.ts";
import type { ChicagoVenue } from "./chicago-filters.ts";

function emptySection<T>(): { rows: T[]; error: string | null } {
  return { rows: [], error: null };
}

const window = {
  from: "2026-12-01",
  through: "2026-12-31",
  before: "2027-01-01",
  rangeLabel: "December 1–December 31, 2026",
};

function venue(overrides: Partial<ChicagoVenue> = {}): ChicagoVenue {
  return {
    key: "500|1",
    ids: ["1-20261210"],
    accountNumber: "500",
    siteNumber: "1",
    tradeName: "Example Tavern",
    legalName: "Example Llc",
    primaryLicense: "Tavern (1470)",
    applicationType: "ISSUE",
    applicationTypeLabel: "New license",
    status: "AAI",
    statusLabel: "Issued",
    issued: "2026-12-10",
    appCreated: "2026-12-01",
    paymentDate: "2026-12-01",
    conditionalApproval: "No",
    address: "123 Main St",
    zipCode: "60601",
    ward: "W42",
    communityAreaName: "Loop",
    owners: ["Jane Doe (President)"],
    flags: {
      liquorOnPremises: true,
      outdoorPatio: false,
      lateHour: false,
      musicAndDance: false,
      publicPlaceOfAmusement: false,
      caterersLiquor: false,
      foodLicense: false,
    },
    ownershipChange: "No / new site",
    recordId: "1-20261210",
    alsoNewApplication: false,
    previouslyPendingOn: null,
    lateArrival: false,
    businessDate: "2026-12-10",
    ...overrides,
  };
}

test("chicago text keeps empty section headers", () => {
  const report: ChicagoReport = {
    window,
    issued: { rows: [venue()], error: null },
    applications: emptySection(),
    inspections: emptySection<ChicagoReport["inspections"]["rows"][number]>(),
  };
  const text = renderChicagoText(report);
  assert.match(text, /CHICAGO business licenses — December 1–December 31, 2026/);
  assert.match(text, /1\) Issued licenses/);
  assert.match(text, /Example Tavern/);
  assert.match(text, /2\) New applications/);
  assert.match(text, /No new Chicago application records/);
  assert.match(text, /3\) Pre-opening health inspections/);
});

test("chicago html surfaces source failures without dropping the section", () => {
  const report: ChicagoReport = {
    window,
    issued: { rows: [], error: "timeout" },
    applications: emptySection(),
    inspections: emptySection<ChicagoReport["inspections"]["rows"][number]>(),
  };
  const html = renderChicagoHtml(report);
  assert.match(html, /Business Licenses unavailable/);
  assert.doesNotMatch(html, /Late arrivals/);
  assert.match(html, /timeout/);
});
