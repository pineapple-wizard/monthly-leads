import assert from "node:assert/strict";
import test from "node:test";
import {
  epochToChicagoDay,
  filterBeerVenues,
  monthBeerPermits,
  parseBeerRow,
  type BeerPermit,
} from "./tennessee-beer.ts";

function permit(overrides: Partial<BeerPermit> = {}): BeerPermit {
  return {
    permitNumber: "T26-1",
    status: "TEMPORARY",
    permitSubType: "ONSALES",
    permitSubtypeDescription: "On Sales",
    dateEntered: "2026-12-01",
    dateIssued: "",
    businessName: "Broadway Bar",
    businessOwner: "Owner LLC",
    address: "100 Broadway",
    city: "Nashville",
    state: "TN",
    zip: "37201",
    councilDist: "19",
    parcel: "P-1",
    hotel: false,
    ownershipChange: "New location",
    addressKey: "100 BROADWAY|NASHVILLE",
    parcelKey: "P-1",
    ...overrides,
  };
}

test("filterBeerVenues drops offsales and convenience names", () => {
  const kept = filterBeerVenues([
    permit(),
    permit({ permitNumber: "T26-2", permitSubType: "OFFSALES", businessName: "Corner Market" }),
    permit({ permitNumber: "T26-3", businessName: "MAPCO Express" }),
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0]?.permitNumber, "T26-1");
});

test("beer month filter uses Date_Entered and Date_Issued, not the previous snapshot", () => {
  const current = [
    permit({ dateEntered: "2026-12-04" }),
    permit({
      permitNumber: "T26-2",
      status: "ISSUED",
      dateEntered: "2026-11-20",
      dateIssued: "2026-12-10",
    }),
    permit({
      permitNumber: "T26-3",
      status: "ISSUED",
      dateEntered: "2026-11-02",
      dateIssued: "2026-11-15",
    }),
  ];
  const result = monthBeerPermits(current, "2026-12-01", "2026-12-31", {});
  assert.deepEqual(
    result.pending.map((row) => row.permitNumber),
    ["T26-1"],
  );
  assert.deepEqual(
    result.issued.map((row) => row.permitNumber),
    ["T26-2"],
  );
  assert.equal(result.compact.length, 3);
});

test("parseBeerRow and epoch conversion work", () => {
  const row = parseBeerRow({
    Permit__: "T26-5",
    Status: "Temporary",
    Permit_Sub_Type: "ONSALES",
    Permit_Subtype_Description: "On Sales",
    Date_Entered: Date.parse("2026-12-10T06:00:00Z"),
    Business_Name: "Hotel Nashville",
    Address: "1   Union St",
    City: "Nashville",
    ZIP: "37219",
  });
  assert.ok(row);
  assert.equal(row?.address, "1 Union St");
  assert.equal(row?.hotel, true);
  assert.equal(epochToChicagoDay(Date.parse("2026-12-10T06:00:00Z")), "2026-12-10");
});
