import assert from "node:assert/strict";
import test from "node:test";
import type { CaliforniaVenue } from "./california-filters.ts";
import { renderCaliforniaHtml, renderCaliforniaText } from "./california-report.ts";
import type { CaliforniaReport, CaliforniaSection } from "./california.ts";

function section(overrides: Partial<CaliforniaSection> = {}): CaliforniaSection {
  return { dates: ["2026-12-21"], rows: [], noReport: false, error: null, ...overrides };
}

function report(overrides: Partial<CaliforniaReport> = {}): CaliforniaReport {
  return {
    today: "2026-12-22",
    yesterday: "2026-12-21",
    dates: ["2026-12-21"],
    newVenues: section(),
    ownershipChanges: section(),
    issued: section(),
    closings: section(),
    lastGoodDate: "2026-12-21",
    ...overrides,
  };
}

const venue: CaliforniaVenue = {
  key: "B|682998",
  letter: "B",
  licenseNumber: "682998",
  reportDate: "2026-12-21",
  licenseType: "47",
  licenseTypeLabel: "Restaurant (full bar)",
  tradeName: "UOVO",
  owner: "PASTA UOVO LLC",
  status: "ACTIVE",
  action: "ORI",
  actionKind: "new",
  actionLabel: "New venue",
  address: "445 N. CANON DR, BEVERLY HILLS, CA 90210",
  county: "Los Angeles",
  mailingAddress: "",
  escrow: "",
  hotel: false,
  addOns: ["Caterer"],
  statusFrom: "",
  statusTo: "",
  transfer: "",
  link: "https://www.abc.ca.gov/licensing/license-lookup/single-license/?RPTTYPE=12&LICENSE=682998",
};

test("california text keeps zero-count headings", () => {
  const text = renderCaliforniaText(report());
  assert.match(text, /══+\nCalifornia liquor licenses\nDecember 21, 2026/);
  assert.match(text, /New applications · new venues · taken 2026-12-21 · 0 applications/);
  assert.match(text, /New applications · ownership changes · taken 2026-12-21 · 0 applications/);
  assert.match(text, /Issued licenses · issued 2026-12-21 · 0 licenses/);
  assert.match(text, /Closing or surrendered licenses · 2026-12-21 · 0/);
  assert.match(text, /No new records\./);
});

test("california shows the weekend label and a catch-up range", () => {
  const dates = ["2026-12-19", "2026-12-20"];
  const weekend = section({ dates, noReport: true });
  const text = renderCaliforniaText(
    report({ dates, newVenues: weekend, ownershipChanges: weekend, issued: weekend, closings: weekend }),
  );
  assert.match(text, /December 19, 2026 to December 20, 2026/);
  assert.match(text, /taken 2026-12-19 to 2026-12-20 · 0 applications/);
  assert.match(text, /No report: weekend\/holiday/);
  assert.doesNotMatch(text, /No new records/);
});

test("california source failure only affects its subsection", () => {
  const failed = section({ error: "California ABC returned 403" });
  const html = renderCaliforniaHtml(report({ issued: failed, newVenues: section({ rows: [] }) }));
  assert.match(html, /Issued licenses · issued 2026-12-21 · unavailable/);
  assert.match(html, /Source unavailable today: California ABC returned 403/);
  assert.match(html, /New applications · new venues · taken 2026-12-21 · 0 applications/);
});

test("california rows render with dashes, phone and link", () => {
  const text = renderCaliforniaText(report({ issued: section({ rows: [venue] }) }));
  assert.match(text, /Issued licenses · issued 2026-12-21 · 1 licenses/);
  assert.match(text, /License type: 47 – Restaurant \(full bar\)/);
  assert.match(text, /Phone: —/);
  assert.match(text, /Add-ons: Caterer/);
  const html = renderCaliforniaHtml(report({ issued: section({ rows: [venue] }) }));
  assert.match(html, /<th[^>]*>Phone<\/th>/);
  assert.match(html, /<a href="https:\/\/www\.abc\.ca\.gov\/licensing\/license-lookup\/single-license\/\?RPTTYPE=12&amp;LICENSE=682998">View<\/a>/);
});
