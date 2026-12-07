import assert from "node:assert/strict";
import test from "node:test";
import { knownKeys, pruneChicagoStore, rememberReported, type ChicagoStore } from "./chicago-store.ts";

test("rememberReported records new ids venues and inspections once", () => {
  const store: ChicagoStore = {
    reportedIds: [],
    reportedVenues: [],
    reportedInspections: [],
    updatedAt: null,
  };
  const next = rememberReported(store, "2026-12-10", {
    ids: ["a", "a", "b"],
    venues: ["500|1"],
    inspections: ["99"],
  });
  assert.equal(next.reportedIds.length, 2);
  assert.equal(next.reportedVenues.length, 1);
  assert.equal(next.reportedInspections.length, 1);
  assert.equal(next.updatedAt, "2026-12-10");
  const known = knownKeys(next);
  assert.equal(known.ids.has("a"), true);
  assert.equal(known.venues.has("500|1"), true);
});

test("pruneChicagoStore drops entries older than 18 months", () => {
  const store: ChicagoStore = {
    reportedIds: [
      { key: "old", firstSeen: "2024-01-01", kind: "id" },
      { key: "new", firstSeen: "2026-11-01", kind: "id" },
    ],
    reportedVenues: [],
    reportedInspections: [],
    updatedAt: "2026-11-01",
  };
  const pruned = pruneChicagoStore(store, "2026-12-10", 18);
  assert.deepEqual(
    pruned.reportedIds.map((entry) => entry.key),
    ["new"],
  );
});
