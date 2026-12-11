import assert from "node:assert/strict";
import test from "node:test";
import {
  diffBeerPermits,
  epochToChicagoDay,
  filterBeerVenues,
  parseBeerRow,
  type BeerCompact,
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

test("first beer snapshot emits no email rows", () => {
  const current = [permit(), permit({ permitNumber: "T26-2", status: "ISSUED", dateIssued: "2026-12-10" })];
  const result = diffBeerPermits(current, [], {});
  assert.equal(result.pending.length, 0);
  assert.equal(result.issued.length, 0);
  assert.equal(result.compact.length, 2);
});

test("beer diff finds new pending and status flips to issued", () => {
  const previous: BeerCompact[] = [
    {
      permitNumber: "T26-1",
      status: "TEMPORARY",
      permitSubType: "ONSALES",
      permitSubtypeDescription: "On Sales",
      dateEntered: "2026-11-01",
      dateIssued: "",
      businessName: "Broadway Bar",
      businessOwner: "Owner LLC",
      address: "100 Broadway",
      city: "Nashville",
      zip: "37201",
      councilDist: "19",
      parcel: "P-1",
    },
  ];
  const current = [
    permit({ status: "ISSUED", dateIssued: "2026-12-10" }),
    permit({
      permitNumber: "T26-9",
      status: "TEMPORARY",
      businessName: "New Spot",
      businessOwner: "New Owner",
      address: "200 Main",
      addressKey: "200 MAIN|NASHVILLE",
      parcel: "P-9",
      parcelKey: "P-9",
    }),
  ];
  const result = diffBeerPermits(current, previous, {});
  assert.equal(result.issued.length, 1);
  assert.equal(result.issued[0]?.permitNumber, "T26-1");
  assert.equal(result.pending.length, 1);
  assert.equal(result.pending[0]?.permitNumber, "T26-9");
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
