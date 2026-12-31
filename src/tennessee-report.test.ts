import assert from "node:assert/strict";
import test from "node:test";
import { renderTennesseeHtml, renderTennesseeText } from "./tennessee-report.ts";
import type { TennesseeReport } from "./tennessee.ts";

const empty: TennesseeReport = {
  from: "2026-12-01",
  through: "2026-12-31",
  rangeLabel: "December 1–December 31, 2026",
  liquor: { rows: [], error: null },
  beerPending: { rows: [], error: null },
  beerIssued: { rows: [], error: null },
  nextStore: { tabcSnapshot: [], beerSnapshot: [], addressHistory: {}, updatedAt: null },
};

test("tennessee text keeps empty subsection headings", () => {
  const text = renderTennesseeText(empty);
  assert.match(text, /Tennessee liquor & beer permits/);
  assert.match(text, /December 1–December 31, 2026/);
  assert.match(text, /Statewide liquor-by-the-drink licenses issued · December 1–December 31, 2026 · 0 licenses/);
  assert.match(text, /Nashville beer permit applications \(pending\) · December 1–December 31, 2026 · 0 applications/);
  assert.match(text, /No new records\./);
});

test("tennessee html shows source failures", () => {
  const html = renderTennesseeHtml({
    ...empty,
    liquor: { rows: [], error: "timeout" },
  });
  assert.match(html, /Source unavailable today: timeout/);
});
