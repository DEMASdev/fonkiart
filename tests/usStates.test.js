// The state picker's matching (src/lib/usStates.js; Andy, 2026-12-14: "the state doesn't have a drop down neither
// auto finishes when i enter the first letters of the state, like Mic... michiga or FL / florida or i can just click
// select it from the drop down"). Run: node --test tests/usStates.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { US_STATES, isUsCountry, stateName, stateCode, matchStates } from "../src/lib/usStates.js";

const first = (q) => matchStates(q)[0]?.code;
const codes = (q) => matchStates(q).map((s) => s.code);

test("the list: the 50 states, DC and the territories, each a 2-letter code once", () => {
  assert.equal(US_STATES.length, 56);
  const all = US_STATES.map(([code]) => code);
  assert.equal(new Set(all).size, 56);
  assert.ok(all.every((c) => /^[A-Z]{2}$/.test(c)));
  for (const c of ["FL", "MI", "CA", "NY", "TX", "DC", "PR", "GU", "VI", "AS", "MP"]) assert.ok(all.includes(c), c);
  assert.equal(matchStates("").length, 56, "nothing typed: the whole list");
});

test("typing: the first letters of the name, the code, or a short form, best match first", () => {
  assert.equal(first("Mic"), "MI", "Mic -> Michigan");
  assert.equal(first("michiga"), "MI");
  assert.equal(first("MI"), "MI", "a code first");
  assert.equal(first("FL"), "FL");
  assert.equal(first("fl"), "FL");
  assert.equal(first("flo"), "FL");
  assert.equal(first("Florida"), "FL");
  assert.equal(first("fla"), "FL", "the usual short form");
  assert.equal(first("calif"), "CA");
  assert.equal(first("new y"), "NY");
  assert.equal(first("Washington DC"), "DC");
  assert.equal(first("d.c."), "DC");
  assert.equal(first("washington"), "WA", "the state, before the city");
  assert.equal(first("puerto"), "PR");
  assert.equal(first("  méxico new "), undefined, "no match: nothing offered");
  assert.deepEqual(codes("carolina").sort(), ["NC", "SC"], "a later word of the name");
  assert.deepEqual(codes("new").slice(0, 4).sort(), ["NH", "NJ", "NM", "NY"]);
  assert.ok(codes("m").length > 5 && codes("m").includes("MI") && codes("m").includes("MA"));
});

test("a code only when certain; names back from codes", () => {
  assert.equal(stateCode("Florida"), "FL");
  assert.equal(stateCode("fla"), "FL");
  assert.equal(stateCode("fl"), "FL");
  assert.equal(stateCode("Michigan"), "MI");
  assert.equal(stateCode("MI"), "MI");
  assert.equal(stateCode("Mic"), null, "a beginning is a suggestion, never stored");
  assert.equal(stateCode("San José"), null);
  assert.equal(stateCode(""), null);
  assert.equal(stateName("FL"), "Florida");
  assert.equal(stateName("mi"), "Michigan");
  assert.equal(stateName("ZZ"), "");
});

test("which countries count as the US (blank too, for an address with no country yet)", () => {
  for (const c of ["", "  ", null, undefined, "USA", "US", "U.S.", "U.S.A.", "United States", "United States of America", "usa", "america"]) assert.equal(isUsCountry(c), true, String(c));
  for (const c of ["Costa Rica", "Canada", "Mexico", "UK", "Puerto"]) assert.equal(isUsCountry(c), false, c);
});
