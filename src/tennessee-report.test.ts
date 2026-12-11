import assert from "node:assert/strict";
import test from "node:test";
import { renderTennesseeHtml, renderTennesseeText } from "./tennessee-report.ts";
import type { TennesseeReport } from "./tennessee.ts";

const empty: TennesseeReport = {
  yesterday: "2026-12-10",
  liquor: { rows: [], error: null },
  beerPending: { rows: [], error: null },
  beerIssued: { rows: [], error: null },
  nextStore: { tabcSnapshot: [], beerSnapshot: [], addressHistory: {}, updatedAt: null },
};

test("tennessee text keeps empty subsection headings", () => {
  const text = renderTennesseeText(empty);
  assert.match(text, /Tennessee liquor & beer permits/);
  assert.match(text, /December 10, 2026/);
  assert.match(text, /Statewide liquor-by-the-drink licenses issued · 2026-12-10 · 0 licenses/);
  assert.match(text, /Nashville beer permit applications \(pending\) · since previous run · 0 applications/);
  assert.match(text, /No new records\./);
});

test("tennessee html shows source failures", () => {
  const html = renderTennesseeHtml({
    ...empty,
    liquor: { rows: [], error: "timeout" },
  });
  assert.match(html, /Source unavailable today: timeout/);
});
