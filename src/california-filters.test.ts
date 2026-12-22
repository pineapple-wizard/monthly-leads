import assert from "node:assert/strict";
import test from "node:test";
import type { AbcRow } from "./california-abc.ts";
import { classifyAction, countyName, groupCalifornia, isClosing, isHotel } from "./california-filters.ts";

function row(overrides: Partial<AbcRow>): AbcRow {
  return {
    letter: "A",
    reportDate: "2026-12-21",
    licenseNumber: "1",
    status: "PEND",
    licenseType: "47",
    tradeName: "CAFE",
    owner: "CAFE LLC",
    action: "ORI",
    escrow: "",
    premStreet: "1 MAIN ST",
    city: "LOS ANGELES",
    countyCode: "19",
    zip: "90012",
    mailingAddress: "",
    statusFrom: "",
    statusTo: "",
    transfer: "",
    ...overrides,
  };
}

test("add-ons fold into the main row and the main type follows the order", () => {
  const venues = groupCalifornia([
    row({ licenseNumber: "10", licenseType: "41" }),
    row({ licenseNumber: "10", licenseType: "47" }),
    row({ licenseNumber: "10", licenseType: "58" }),
    row({ licenseNumber: "10", licenseType: "66" }),
    row({ licenseNumber: "10", licenseType: "47" }),
  ]);
  assert.equal(venues.length, 1);
  const venue = venues[0]!;
  assert.equal(venue.licenseType, "47");
  assert.equal(venue.licenseTypeLabel, "Restaurant (full bar)");
  assert.deepEqual(venue.addOns, ["Minibar", "Caterer"]);
  assert.equal(venue.hotel, true);
  assert.equal(venue.address, "1 MAIN ST, LOS ANGELES, CA 90012");
  assert.equal(venue.county, "Los Angeles");
  assert.equal(venue.link, "https://www.abc.ca.gov/licensing/license-lookup/single-license/?RPTTYPE=12&LICENSE=10");
});

test("lone 66 is kept, lone 58 and excluded types are dropped", () => {
  const venues = groupCalifornia([
    row({ licenseNumber: "20", licenseType: "66" }),
    row({ licenseNumber: "21", licenseType: "58" }),
    row({ licenseNumber: "22", licenseType: "20" }),
    row({ licenseNumber: "23", licenseType: "02" }),
    row({ licenseNumber: "24", licenseType: "77" }),
  ]);
  assert.deepEqual(
    venues.map((venue) => [venue.licenseNumber, venue.licenseType, venue.licenseTypeLabel]),
    [["20", "66", "Hotel minibar"]],
  );
});

test("48 beats 47 when both are present", () => {
  const [venue] = groupCalifornia([
    row({ licenseNumber: "30", licenseType: "47" }),
    row({ licenseNumber: "30", licenseType: "48" }),
  ]);
  assert.equal(venue?.licenseType, "48");
});

test("hotel tag uses word boundaries", () => {
  assert.equal(isHotel(new Set(["47"]), "THE GRAND HOTEL", "X LLC"), true);
  assert.equal(isHotel(new Set(["47"]), "HOLIDAY INN EXPRESS", "X"), true);
  assert.equal(isHotel(new Set(["47"]), "LINNEA'S CAFE", "INNOVATIVE FOODS"), false);
  assert.equal(isHotel(new Set(["70"]), "CAFE", "X"), true);
});

test("action codes map to labels", () => {
  assert.equal(classifyAction("ORI").kind, "new");
  assert.equal(classifyAction("DOR").kind, "new");
  assert.equal(classifyAction("ICO").kind, "new");
  assert.equal(classifyAction("PER").kind, "ownership");
  assert.equal(classifyAction("STK").kind, "ownership");
  assert.equal(classifyAction("DPR").kind, "ownership");
  assert.equal(classifyAction("FID").kind, "ownership");
  assert.equal(classifyAction("PRM").kind, "relocation");
  assert.equal(classifyAction("PREM").label, "Relocation");
  assert.equal(classifyAction("PER/PRM").label, "Ownership change + new location");
  assert.equal(classifyAction("DBL").kind, "ownership_relocation");
  assert.deepEqual(classifyAction("XYZ"), { kind: "unknown", label: "XYZ" });
});

test("closings keep ACTIVE to SUREND/CANCEL/REV main types only", () => {
  assert.equal(isClosing({ statusFrom: "ACTIVE", statusTo: "SUREND" }), true);
  assert.equal(isClosing({ statusFrom: "ACTIVE", statusTo: "REV" }), true);
  assert.equal(isClosing({ statusFrom: "PEND", statusTo: "ACTIVE" }), false);
  const venues = groupCalifornia([
    row({ letter: "C", licenseNumber: "40", statusFrom: "ACTIVE", statusTo: "CANCEL" }),
    row({ letter: "C", licenseNumber: "41", statusFrom: "PEND", statusTo: "ACTIVE" }),
    row({ letter: "C", licenseNumber: "42", licenseType: "66", statusFrom: "ACTIVE", statusTo: "SUREND" }),
    row({ letter: "C", licenseNumber: "43", licenseType: "21", statusFrom: "ACTIVE", statusTo: "SUREND" }),
  ]);
  assert.deepEqual(
    venues.map((venue) => venue.licenseNumber),
    ["40"],
  );
});

test("county mapping and sort put priority counties first, then type order", () => {
  assert.equal(countyName("01"), "Alameda");
  assert.equal(countyName("43"), "Santa Clara");
  assert.equal(countyName("58"), "Yuba");
  const venues = groupCalifornia([
    row({ licenseNumber: "1", countyCode: "01", licenseType: "48" }),
    row({ licenseNumber: "2", countyCode: "43", licenseType: "48" }),
    row({ licenseNumber: "3", countyCode: "19", licenseType: "41" }),
    row({ licenseNumber: "4", countyCode: "19", licenseType: "48" }),
    row({ licenseNumber: "5", countyCode: "30", licenseType: "47" }),
    row({ licenseNumber: "6", countyCode: "34", licenseType: "47" }),
  ]);
  assert.deepEqual(
    venues.map((venue) => venue.licenseNumber),
    ["4", "3", "5", "2", "1", "6"],
  );
});
