import assert from "node:assert/strict";
import test from "node:test";
import { renderChicagoHtml, renderChicagoText } from "./chicago-report.ts";
import type { ChicagoReport } from "./chicago.ts";
import type { ChicagoVenue } from "./chicago-filters.ts";

function emptySection<T>(): { rows: T[]; lateArrivals: T[]; error: string | null } {
  return { rows: [], lateArrivals: [], error: null };
}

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
    window: { yesterday: "2026-12-10", lookbackStart: "2026-12-04", before: "2026-12-11" },
    issued: { rows: [venue()], lateArrivals: [], error: null },
    applications: emptySection(),
    inspections: emptySection<ChicagoReport["inspections"]["rows"][number]>(),
    store: { reportedIds: [], reportedVenues: [], reportedInspections: [], updatedAt: null },
    pendingStoreUpdate: { ids: [], venues: [], inspections: [] },
  };
  const text = renderChicagoText(report);
  assert.match(text, /CHICAGO business licenses — 2026-12-10/);
  assert.match(text, /1\) Issued licenses/);
  assert.match(text, /Example Tavern/);
  assert.match(text, /2\) New applications/);
  assert.match(text, /No new Chicago application records/);
  assert.match(text, /3\) Pre-opening health inspections/);
});

test("chicago html surfaces source failures without dropping the section", () => {
  const report: ChicagoReport = {
    window: { yesterday: "2026-12-10", lookbackStart: "2026-12-04", before: "2026-12-11" },
    issued: { rows: [], lateArrivals: [], error: "timeout" },
    applications: emptySection(),
    inspections: emptySection<ChicagoReport["inspections"]["rows"][number]>(),
    store: { reportedIds: [], reportedVenues: [], reportedInspections: [], updatedAt: null },
    pendingStoreUpdate: { ids: [], venues: [], inspections: [] },
  };
  const html = renderChicagoHtml(report);
  assert.match(html, /Business Licenses unavailable/);
  assert.match(html, /timeout/);
});
