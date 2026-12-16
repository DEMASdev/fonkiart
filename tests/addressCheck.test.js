// Every address box suggests and checks (Andy, 2026-12-16: "Addresses found or input should be rechecked and suggested a
// better match as the person types, inputs etc anywhere").
//  1. The server (api/_lib/addressLookup.js, the store's "address" op): only the address text goes on, never a name,
//     an email, a phone or the visitor's IP address; a service that does not answer in time, or fails, is an empty
//     list; the same question is answered from memory; one visitor gets 60 lookups a minute.
//  2. The rules (src/lib/addressMatch.js): what OpenStreetMap and the Census send, on our fields (the state's two
//     letters, the five-number ZIP, the country as the shop writes it); the list ranked; a filled address judged.
//  3. The street box (src/components/AddressBox.jsx), drawn: typing shows real addresses, one tap fills every box; an
//     address filled in from elsewhere is checked, "Did you mean" offers the better one and never takes it by itself,
//     "Keep mine" keeps it; whatever fails, nothing shows.
//  4. Every address box on the site is this one.
// Nothing reaches the network: fetch and the server are stand-ins that record what they were asked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, draw, settle, load, read, addressBox } from "./parts/screen.js";

const lookup = () => load("api/_lib/addressLookup.js");
const rules = () => load("src/lib/addressMatch.js");

// ── stand-ins ─────────────────────────────────────────────────────────────────────────
const PHOTON_SILVER = { features: [
  { properties: { type: "house", housenumber: "4600", street: "Silver Hill Road", city: "Suitland", state: "Maryland", postcode: "20746", country: "United States", countrycode: "US", osm_key: "building", name: "Census Bureau" } },
  { properties: { type: "house", housenumber: "4600", street: "Silver Hill Road", city: "Suitland", state: "Maryland", postcode: "20746", country: "United States", countrycode: "US" } },
  { properties: { type: "street", name: "Silver Hill Road", city: null, district: "Hillcrest Heights", state: "Maryland", postcode: "20746", country: "United States", countrycode: "US", osm_key: "highway" } },
  { properties: { type: "city", name: "Silver Spring", state: "Maryland", country: "United States", countrycode: "US", osm_key: "place" } },
] };
const CENSUS_SILVER = { result: { addressMatches: [{ matchedAddress: "4600 SILVER HILL RD, WASHINGTON, DC, 20233", addressComponents: { city: "WASHINGTON", state: "DC", zip: "20233" } }] } };
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
function fakeFetch(answer) {
  const asked = [];
  const fetchImpl = async (url, init) => { asked.push({ url: String(url), init }); return typeof answer === "function" ? answer(String(url)) : reply(answer); };
  return { asked, fetchImpl };
}
const from = (ip) => ({ headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });

// ── 1. the server ─────────────────────────────────────────────────────────────────────
test("the server sends only the address text: never a name, an email, a phone, or who is asking", async () => {
  const L = await lookup(); L.forgetLookups();
  const { asked, fetchImpl } = fakeFetch(PHOTON_SILVER);
  const r = await L.opAddress({ mode: "type", street: "4600 Silver Hil", city: "", name: "Jane Smith", email: "jane@example.com", phone: "+1 305 555 0101", first: "Jane" },
    from("203.0.113.9"), { fetchImpl });
  assert.equal(asked.length, 1);
  const { url, init } = asked[0];
  assert.match(url, /^https:\/\/photon\.komoot\.io\/api\/\?/);
  assert.equal(new URL(url).searchParams.get("q"), "4600 Silver Hil");
  for (const secret of ["Jane", "jane", "example.com", "555", "0101", "203.0.113.9"]) assert.ok(!url.includes(secret), `the lookup carries no "${secret}"`);
  assert.equal(init.method, "GET");
  assert.equal(init.body, undefined, "nothing else is sent");
  assert.deepEqual(Object.keys(init.headers).sort(), ["Accept", "User-Agent"], "no visitor's address, no cookie, no key");
  assert.deepEqual(r.found[0], { street: "4600 Silver Hill Road", city: "Suitland", state: "MD", zip: "20746", country: "USA" });
  assert.equal(r.found.length, 2, "the house once (two copies were sent) and the whole street, never the town");
});

test("checking a US address asks the Census first, then OpenStreetMap only when the Census finds nothing; elsewhere only OpenStreetMap", async () => {
  const L = await lookup(); L.forgetLookups();
  const us = fakeFetch((url) => reply(url.includes("census.gov") ? CENSUS_SILVER : PHOTON_SILVER));
  const r = await L.opAddress({ mode: "check", street: "4600 Silver Hill Road", city: "Washington", state: "DC", zip: "20234", country: "USA" }, from("1.1.1.1"), { fetchImpl: us.fetchImpl });
  assert.equal(us.asked.length, 1);
  const census = new URL(us.asked[0].url);
  assert.equal(census.origin + census.pathname, "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
  assert.equal(census.searchParams.get("address"), "4600 Silver Hill Road, Washington, DC 20234");
  assert.deepEqual(r, { found: [{ street: "4600 Silver Hill Rd", city: "Washington", state: "DC", zip: "20233", country: "USA" }], from: "census" });

  const none = fakeFetch((url) => reply(url.includes("census.gov") ? { result: { addressMatches: [] } } : PHOTON_SILVER));
  const r2 = await L.opAddress({ mode: "check", street: "4600 Silver Hill Rd", city: "Suitland", state: "MD", zip: "", country: "" }, from("1.1.1.2"), { fetchImpl: none.fetchImpl });
  assert.deepEqual(none.asked.map((a) => new URL(a.url).host), ["geocoding.geo.census.gov", "photon.komoot.io"]);
  assert.equal(r2.from, "osm");

  const cr = fakeFetch({ features: [{ properties: { type: "street", name: "Calle 25", city: "San José", state: "San Jose Province", postcode: "10104", country: "Costa Rica", countrycode: "CR", osm_key: "highway" } }] });
  const r3 = await L.opAddress({ mode: "check", street: "Calle 25 #120", city: "San Jose", country: "Costa Rica" }, from("1.1.1.3"), { fetchImpl: cr.fetchImpl });
  assert.deepEqual(cr.asked.map((a) => new URL(a.url).host), ["photon.komoot.io"], "the Census is only for the US");
  assert.equal(new URL(cr.asked[0].url).searchParams.get("countrycode"), "CR");
  assert.equal(r3.found[0].country, "Costa Rica");
});

test("a service that never answers, fails or refuses: an empty list within the wait, never an error", async () => {
  const L = await lookup(); L.forgetLookups();
  assert.equal(L.LOOKUP_WAIT_MS, 3000, "3 seconds in all");
  const never = { fetchImpl: () => new Promise(() => {}) };
  const t0 = Date.now();
  assert.deepEqual(await L.opAddress({ street: "82100 Overseas", country: "USA" }, from("2.2.2.1"), { ...never, waitMs: 60 }), { found: [] });
  assert.ok(Date.now() - t0 < 1000, "it gave up at the wait");
  const broken = { fetchImpl: async () => { throw new Error("offline"); } };
  assert.deepEqual(await L.opAddress({ street: "82100 Overseas", country: "USA" }, from("2.2.2.2"), broken), { found: [] });
  const refused = fakeFetch(() => reply({ message: "slow down" }, 429));
  assert.deepEqual(await L.opAddress({ street: "82100 Overseas", country: "USA" }, from("2.2.2.3"), { fetchImpl: refused.fetchImpl }), { found: [] });
  const garbage = fakeFetch({ nothing: true });
  assert.deepEqual(await L.opAddress({ mode: "check", street: "82100 Overseas Hwy", city: "IslaMorada", country: "USA" }, from("2.2.2.4"), { fetchImpl: garbage.fetchImpl }), { found: [] });
  // A wait that ran out is not remembered: the next ask may well get an answer.
  const ok = fakeFetch(PHOTON_SILVER);
  L.forgetLookups();
  await L.opAddress({ street: "4600 Silver Hil" }, from("2.2.2.5"), { ...never, waitMs: 20 });
  assert.equal((await L.opAddress({ street: "4600 Silver Hil" }, from("2.2.2.5"), { fetchImpl: ok.fetchImpl })).found.length, 2);
  // Too short to look up: nothing is asked.
  const quiet = fakeFetch(PHOTON_SILVER);
  assert.deepEqual(await L.opAddress({ street: "46 " }, from("2.2.2.6"), { fetchImpl: quiet.fetchImpl }), { found: [] });
  assert.equal(quiet.asked.length, 0);
});

test("the same question within 30 minutes is answered from memory; after that it is asked again", async () => {
  const L = await lookup(); L.forgetLookups();
  const { asked, fetchImpl } = fakeFetch((url) => reply(url.includes("census.gov") ? CENSUS_SILVER : PHOTON_SILVER));
  const now = 1_000_000;
  const q = { mode: "type", street: "4600 Silver Hil", country: "" };
  const a = await L.opAddress(q, from("3.3.3.3"), { fetchImpl, now });
  const b = await L.opAddress({ ...q, street: " 4600  silver hil " }, from("4.4.4.4"), { fetchImpl, now: now + 60_000 });
  assert.equal(asked.length, 1, "asked once");
  assert.deepEqual(b, a);
  await L.opAddress({ ...q, mode: "check" }, from("3.3.3.3"), { fetchImpl, now });
  assert.equal(asked.length, 2, "a check is its own question");
  await L.opAddress(q, from("3.3.3.3"), { fetchImpl, now: now + L.CACHE_MS + 1 });
  assert.equal(asked.length, 3, "remembered for 30 minutes only");
});

test("one visitor gets 60 lookups a minute (typing needs far fewer); others are not held up; a minute later, again", async () => {
  const L = await lookup(); L.forgetLookups();
  assert.deepEqual(L.PER_IP, { limit: 60, windowMs: 60_000 });
  const { asked, fetchImpl } = fakeFetch(PHOTON_SILVER);
  const now = 5_000_000;
  for (let i = 0; i < 60; i++) assert.equal((await L.opAddress({ street: `${4600 + i} Silver Hil` }, from("5.5.5.5"), { fetchImpl, now: now + i })).found.length >= 0, true);
  assert.equal(asked.length, 60);
  assert.deepEqual(await L.opAddress({ street: "9999 Silver Hil" }, from("5.5.5.5"), { fetchImpl, now: now + 100 }), { found: [] });
  assert.equal(asked.length, 60, "the 61st in the minute is not sent on");
  await L.opAddress({ street: "9999 Silver Hil" }, { headers: { "x-real-ip": "6.6.6.6" } }, { fetchImpl, now: now + 100 });
  assert.equal(asked.length, 61, "another visitor is served");
  await L.opAddress({ street: "9998 Silver Hil" }, from("5.5.5.5"), { fetchImpl, now: now + 60_001 });
  assert.equal(asked.length, 62, "a minute later the first is served again");
});

test("the op is on the store's own router (no new function in api/), and it never throws", async () => {
  const ops = await load("api/_lib/storeOps.js");
  assert.equal(typeof ops.STORE_OPS.address, "function");
  assert.ok(!ops.GET_OPS.has("address"), "asked by POST, like the others");
  const code = read("api/_lib/storeOps.js");
  assert.match(code, /"address": \(db, req\) => opAddress\(req\.body \|\| \{\}, req\)/);
  assert.match(read("src/lib/addressFind.js"), /\/api\/store\?op=address/);
});

test("the browser's ask sends the five address parts only, and gives an empty list on any failure", async () => {
  const { findAddresses } = await load("src/lib/addressFind.js");
  const keep = globalThis.fetch;
  const sent = [];
  try {
    globalThis.fetch = async (url, init) => { sent.push({ url, init }); return reply({ found: [{ street: "4600 Silver Hill Rd", city: "Washington", state: "DC", zip: "20233", country: "USA" }, { nope: 1 }], from: "census" }); };
    const r = await findAddresses({ street: "4600 Silver Hill Road", city: "Washington", state: "DC", zip: "20234", country: "USA", name: "Jane", email: "jane@example.com", phone: "555" }, "check");
    assert.equal(sent[0].url, "/api/store?op=address");
    assert.deepEqual(JSON.parse(sent[0].init.body), { mode: "check", street: "4600 Silver Hill Road", city: "Washington", state: "DC", zip: "20234", country: "USA" });
    assert.deepEqual(r, { found: [{ street: "4600 Silver Hill Rd", city: "Washington", state: "DC", zip: "20233", country: "USA" }], from: "census" });
    globalThis.fetch = async () => { throw new Error("offline"); };
    assert.deepEqual(await findAddresses({ street: "1 Offline Way" }, "type"), { found: [], from: "" });
    globalThis.fetch = async () => reply({ error: "Something went wrong" }, 500);
    assert.deepEqual(await findAddresses({ street: "2 Broken Way" }, "type"), { found: [], from: "" });
  } finally { globalThis.fetch = keep; }
});

// ── 2. the rules ──────────────────────────────────────────────────────────────────────
test("what OpenStreetMap sends, on our fields: the state's two letters, the five-number ZIP, the country as the shop writes it", async () => {
  const R = await rules();
  assert.deepEqual(R.fromPhoton({ properties: { type: "house", housenumber: "82100", street: "Overseas Highway", city: "Islamorada", state: "Florida", postcode: "33036-3610", country: "United States", countrycode: "US" } }),
    { street: "82100 Overseas Highway", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" });
  assert.deepEqual(R.fromPhoton({ properties: { type: "street", name: "Calle 25", district: "Catedral", state: "San Jose Province", postcode: "10104", country: "Costa Rica", countrycode: "CR", osm_key: "highway" } }),
    { street: "Calle 25", city: "Catedral", state: "San Jose Province", zip: "10104", country: "Costa Rica" });
  assert.equal(R.fromPhoton({ properties: { type: "city", name: "Miami", countrycode: "US", osm_key: "place" } }), null, "a town is not an address");
  assert.equal(R.fromPhoton({ properties: { type: "house", name: "Census Bureau", housenumber: "4600", street: "Silver Hill Road", countrycode: "US", state: "Maryland" } }).street, "4600 Silver Hill Road", "a building's name is not its street");
});

test("what the Census sends, written as a person writes it", async () => {
  const R = await rules();
  assert.deepEqual(R.fromCensus({ matchedAddress: "82100 OVERSEAS HWY, ISLAMORADA, FL, 33036" }), { street: "82100 Overseas Hwy", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" });
  assert.equal(R.fromCensus({ matchedAddress: "350 W 5TH AVE NW, NEW YORK, NY, 10118" }).street, "350 W 5th Ave NW");
  assert.equal(R.fromCensus({ matchedAddress: "nonsense" }), null);
});

test("the list while typing: the house typed first, each place once, the number typed kept on a whole street, the country asked for first", async () => {
  const R = await rules();
  const found = [
    { street: "Overseas Highway", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" },
    { street: "82100 Overseas Highway", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" },
    { street: "82100 Overseas Highway", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" },
    { street: "99 Overseas Highway", city: "Marathon", state: "FL", zip: "33050", country: "USA" },
  ];
  assert.deepEqual(R.rankMatches("82100 Overs", found, { country: "USA" }).map((m) => m.street), ["82100 Overseas Highway"],
    "another house is dropped; the whole street, given the number typed, is the same place");
  const cr = [
    { street: "Calle 25", city: "Miami", state: "FL", zip: "33130", country: "USA" },
    { street: "Calle 25", city: "San José", state: "San Jose Province", zip: "10104", country: "Costa Rica" },
  ];
  assert.equal(R.rankMatches("Calle 25", cr, { country: "Costa Rica" })[0].country, "Costa Rica");
  assert.ok(R.rankMatches("4600 Silver", Array(9).fill(0).map((_, i) => ({ street: "4600 Silver Hill Road", city: `Town ${i}`, country: "USA" }))).length <= R.MAX_SHOWN, "a short list");
});

test("a filled address judged: a wrong ZIP or a misspelled street gets the better one; an exact one is found; a stranger gets nothing", async () => {
  const R = await rules();
  const census = [{ street: "4600 Silver Hill Rd", city: "Washington", state: "DC", zip: "20233", country: "USA" }];
  const zip = R.verdictOf({ street: "4600 Silver Hill Road", city: "Washington", state: "DC", zip: "20234", country: "USA" }, census, { trusted: true });
  assert.deepEqual([zip.kind, zip.changed], ["better", ["zip"]]);
  const spelt = R.verdictOf({ street: "4600 Silvr Hil Rd", city: "Washington", state: "DC", zip: "20233", country: "" }, census, { trusted: true });
  assert.deepEqual([spelt.kind, spelt.changed], ["better", ["street"]]);
  assert.deepEqual(R.verdictOf({ street: "4600 Silver Hill Road Apt 2", city: "washington", state: "District of Columbia", zip: "20233-0001", country: "United States" }, census, { trusted: true }), { kind: "found" },
    "Road and Rd, the state's name and its code, a ZIP+4, the apartment: the same address");
  assert.equal(R.verdictOf({ street: "12 Palm Ave", city: "Miami", state: "FL", zip: "33101" }, census), null, "another house: nothing to say");
  assert.equal(R.verdictOf({ street: "4601 Silver Hill Rd", city: "Washington", state: "DC", zip: "20233" }, census), null, "another number: nothing to say");
  assert.equal(R.verdictOf({ street: "4600 Silver Hill Rd", city: "Washington" }, []), null, "nothing found: nothing to say");
  assert.equal(R.checkable({ street: "4600 Silv", city: "" }), false, "still being typed");
  assert.equal(R.checkable({ street: "Calle 25 #120", city: "San José" }), true);
});

test("one tap keeps the person's own apartment and ZIP+4; only the address is ever sent", async () => {
  const R = await rules();
  const m = { street: "82100 Overseas Hwy", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" };
  assert.deepEqual(R.fillFrom(m, { street: "82100 Overseas Highway, Apt 4B", city: "Islamorda", zip: "33036-1234" }),
    { street: "82100 Overseas Hwy Apt 4B", city: "IslaMorada", state: "FL", zip: "33036-1234", country: "USA" });
  assert.deepEqual(R.unitOf("12 Palm Ave Suite 300"), { base: "12 Palm Ave", unit: "Suite 300" });
  assert.deepEqual(R.unitOf("12 Palm Ave #5"), { base: "12 Palm Ave", unit: "#5" });
  assert.deepEqual(R.unitOf("Apt 5"), { base: "Apt 5", unit: "" });
  assert.deepEqual(R.addressOnly({ street: " 1  Main St ", name: "Jane", email: "j@x.com", phone: "5" }), { street: "1 Main St", city: "", state: "", zip: "", country: "" });
  assert.equal(R.queryText({ street: "1 Main St Apt 2", city: "Miami", state: "FL", zip: "33101", country: "USA" }), "1 Main St, Miami, FL 33101");
});

// ── 3. the street box, drawn ──────────────────────────────────────────────────────────
// A form as the site's have it: the five parts in its own state, the street box inside.
async function form(start, answer) {
  const asked = [];
  const find = { findAddresses: async (parts, mode) => { asked.push({ parts: { ...parts }, mode }); return typeof answer === "function" ? answer(parts, mode) : answer; } };
  const AddressBox = (await addressBox(find)).default;
  const box = { parts: { street: "", city: "", state: "", zip: "", country: "", ...start }, set: null };
  function Form() {
    const [parts, setParts] = React.useState(box.parts);
    box.parts = parts; box.set = setParts;
    return { type: "div", props: { children: [{ type: AddressBox, props: { parts, placeholder: "123 Main St", onStreet: (v) => setParts((p) => ({ ...p, street: v })), onPick: (p) => setParts((x) => ({ ...x, ...p })) } }] } };
  }
  const screen = draw(Form);
  const input = () => screen.find((n) => n.type === "input")[0];
  const options = () => screen.find((n) => n.props.role === "option");
  const status = () => screen.find((n) => n.props.role === "status").map((n) => screen.text(n));
  return { screen, box, asked, input, options, status };
}
const SUGGESTED = { found: [
  { street: "4600 Silver Hill Road", city: "Suitland", state: "MD", zip: "20746", country: "USA" },
  { street: "4600 Silver Creek Drive", city: "Sherwood", state: "AR", zip: "72120", country: "USA" },
], from: "osm" };

test("typing the street: after 4 letters and a pause, real addresses open under the box; one tap fills every box", async (t) => {
  const R = await rules();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await form({ country: "" }, SUGGESTED);
  f.input().props.onFocus({});
  f.screen.type(f.input(), "460");
  t.mock.timers.tick(R.TYPE_WAIT_MS + 50); await settle();
  assert.equal(f.asked.length, 0, "3 letters: nothing asked");
  f.screen.type(f.input(), "4600 Silver Hil");
  t.mock.timers.tick(R.TYPE_WAIT_MS - 50); await settle();
  assert.equal(f.asked.length, 0, "it waits for the pause");
  t.mock.timers.tick(60); await settle();
  assert.deepEqual(f.asked, [{ parts: { street: "4600 Silver Hil", city: "", state: "", zip: "", country: "" }, mode: "type" }]);
  assert.deepEqual(f.options().map((o) => f.screen.text(o)), ["4600 Silver Hill Road Suitland, MD 20746", "4600 Silver Creek Drive Sherwood, AR 72120"]);
  assert.equal(f.input().props["aria-expanded"], true);
  assert.match(f.screen.text(), /© OpenStreetMap contributors/, "the map's makers are credited");
  f.options()[0].props.onClick();
  await settle();
  assert.deepEqual(f.box.parts, { street: "4600 Silver Hill Road", city: "Suitland", state: "MD", zip: "20746", country: "USA" });
  assert.equal(f.options().length, 0, "the list closes");
  t.mock.timers.reset();
});

test("the keys: arrows move through the list, Enter fills, Escape closes", async (t) => {
  const R = await rules();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await form({}, SUGGESTED);
  f.input().props.onFocus({});
  f.screen.type(f.input(), "4600 Silver");
  t.mock.timers.tick(R.TYPE_WAIT_MS); await settle();
  const key = (k) => { const e = { key: k, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {} }; f.input().props.onKeyDown(e); return e; };
  assert.equal(key("ArrowDown").prevented, true);
  key("ArrowDown");
  assert.equal(f.options()[1].props["aria-selected"], true);
  assert.equal(f.input().props["aria-activedescendant"], f.options()[1].props.id);
  assert.equal(key("Enter").prevented, true, "Enter picks, and does not send the form");
  assert.equal(f.box.parts.street, "4600 Silver Creek Drive");
  f.screen.type(f.input(), "4600 Silver H");
  t.mock.timers.tick(R.TYPE_WAIT_MS); await settle();
  assert.equal(f.options().length, 2);
  key("Escape");
  assert.equal(f.options().length, 0);
  t.mock.timers.reset();
});

const CHECKED = { found: [{ street: "4600 Silver Hill Rd", city: "Washington", state: "DC", zip: "20233", country: "USA" }], from: "census" };

test("an address filled in from elsewhere (a paste, a picture, a saved card) is checked; a better match is offered, never taken by itself", async (t) => {
  const R = await rules();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const typed = { street: "4600 Silver Hill Road Apt 2", city: "Washington", state: "DC", zip: "20234", country: "USA" };
  const f = await form(typed, CHECKED);
  t.mock.timers.tick(R.CHECK_WAIT_MS); await settle();
  assert.deepEqual(f.asked, [{ parts: typed, mode: "check" }]);
  assert.deepEqual(f.status(), ["Did you mean: 4600 Silver Hill Rd Apt 2, Washington, DC 20233?Use thisKeep mine"], "exactly what Use this fills in, the apartment kept; then its two buttons");
  assert.ok(f.screen.has("Use this") && f.screen.has("Keep mine"));
  const strong = f.screen.find((n) => n.type === "strong").map((n) => f.screen.text(n));
  assert.deepEqual(strong, ["20233"], "the part that differs stands out");
  assert.deepEqual(f.box.parts, typed, "nothing in the boxes changed by itself");
  f.screen.press("Use this");
  await settle();
  assert.deepEqual(f.box.parts, { street: "4600 Silver Hill Rd Apt 2", city: "Washington", state: "DC", zip: "20233", country: "USA" }, "the apartment stays");
  assert.deepEqual(f.status(), ["✓ Address found"]);
  t.mock.timers.tick(R.CHECK_WAIT_MS); await settle();
  assert.equal(f.asked.length, 1, "the address just chosen is not asked about again");
  t.mock.timers.reset();
});

test("Keep mine keeps it, and the same address is not asked about again; a new paste is checked again", async (t) => {
  const R = await rules();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const typed = { street: "4600 Silver Hill Road", city: "Washington", state: "DC", zip: "20234", country: "USA" };
  const f = await form(typed, CHECKED);
  t.mock.timers.tick(R.CHECK_WAIT_MS); await settle();
  f.screen.press("Keep mine");
  assert.deepEqual(f.status(), []);
  assert.deepEqual(f.box.parts, typed);
  f.box.set((p) => ({ ...p, city: "Washington " })); // a redraw, the same address
  f.box.set((p) => ({ ...p, city: "Washington" }));
  t.mock.timers.tick(R.CHECK_WAIT_MS); await settle();
  assert.equal(f.asked.length, 1, "kept as it is: not asked again");
  f.box.set({ street: "4600 Silvr Hill Road", city: "Washington", state: "DC", zip: "20233", country: "" }); // a new paste
  t.mock.timers.tick(R.CHECK_WAIT_MS); await settle();
  assert.equal(f.asked.length, 2);
  assert.match(f.status()[0], /^Did you mean: 4600 Silver Hill Rd/);
  t.mock.timers.reset();
});

test("an address that checks out shows a calm ✓ Address found; typing waits until the box is left", async (t) => {
  const R = await rules();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await form({ city: "Washington", state: "DC", zip: "20233", country: "USA" }, (parts, mode) => (mode === "check" ? CHECKED : { found: [] }));
  f.input().props.onFocus({});
  f.screen.type(f.input(), "4600 Silver Hill Road");
  t.mock.timers.tick(R.CHECK_WAIT_MS + R.TYPE_WAIT_MS); await settle();
  assert.deepEqual(f.asked.map((a) => a.mode), ["type"], "while typing: suggestions only");
  f.input().props.onBlur({});
  t.mock.timers.tick(R.CHECK_WAIT_MS); await settle();
  assert.deepEqual(f.asked.map((a) => a.mode), ["type", "check"]);
  assert.deepEqual(f.status(), ["✓ Address found"]);
  t.mock.timers.reset();
});

test("whatever fails, nothing shows, and typing goes on", async (t) => {
  const R = await rules();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const answer of [() => Promise.reject(new Error("offline")), { found: [] }, {}, null]) {
    const f = await form({ city: "Washington", state: "DC", zip: "20234" }, answer);
    f.input().props.onFocus({});
    f.screen.type(f.input(), "4600 Silver Hill Road");
    t.mock.timers.tick(R.TYPE_WAIT_MS); await settle();
    assert.equal(f.options().length, 0);
    f.input().props.onBlur({});
    t.mock.timers.tick(R.CHECK_WAIT_MS); await settle();
    assert.deepEqual(f.status(), []);
    assert.equal(f.screen.find((n) => n.props.role === "listbox").length, 0);
    assert.equal(f.box.parts.street, "4600 Silver Hill Road", "what was typed is kept");
  }
  t.mock.timers.reset();
});

// ── 4. everywhere ─────────────────────────────────────────────────────────────────────
test("every address box on the site is the one street box", () => {
  const boxes = {
    "src/admin/ClientsTab.jsx": 1,       // New Client and Edit Client
    "src/admin/OrdersTab.jsx": 3,        // New Order's new client, Send Invoice's new client, a saved client missing an address
    "src/admin/ShipAddressDialog.jsx": 1,
    "src/admin/ShipsFrom.jsx": 1,
    "src/components/CheckoutModal.jsx": 1,
    "src/pages/InvoicePage.jsx": 1,
  };
  for (const [file, n] of Object.entries(boxes)) {
    const code = read(file);
    assert.equal((code.match(/<AddressBox\b/g) || []).length, n, `${file}: ${n} street box(es)`);
    assert.doesNotMatch(code, /<input[^>]*123 Main St/, `${file}: no plain street input left`);
  }
  assert.doesNotMatch(read("src/components/AddressBox.jsx"), /<datalist/, "an elegant list, not the browser's own");
});
