// Every address box suggests the right address (Andy, 2026-12-16: "Addresses found or input should be rechecked and
// suggested a better match as the person types, inputs etc anywhere"). The pure half, shared by the screen
// (src/components/AddressBox.jsx) and the server (api/_lib/addressLookup.js): no screen, no network.
//   - fromPhoton / fromCensus: a place found by OpenStreetMap's Photon or by the US Census Geocoder, on our fields:
//     { street, city, state, zip, country }. A US state as its two letters, a US ZIP as its five numbers, the US
//     written as the shop writes it (USA); anywhere else the country's English name.
//   - rankMatches: the places found for what is being typed, best first, each written once.
//   - verdictOf: what an address already filled in (a paste, a picture, Telegram, a saved card) gets:
//     { kind: "found" } when it checks out, { kind: "better", match } when a better one exists, null when nothing
//     can be said (then nothing is shown).
//   - fillFrom: the boxes as one tap leaves them. The person's own apartment or suite stays, and so does a ZIP+4.
//   - zipNote: what to say at the ZIP box of a US address whose ZIP is not five numbers (tests/usZip.test.js).
// Tests: tests/addressCheck.test.js.
import { isUsCountry, stateCode } from "./usStates.js";
import { US_COUNTRY, isUsState } from "./shipAddress.js";

// Suggestions start after this many letters, and this long after the last key.
export const MIN_CHARS = 4;
export const TYPE_WAIT_MS = 300;
// An address filled in some other way is checked once it has been still this long.
export const CHECK_WAIT_MS = 700;
// The most suggestions shown under a box.
export const MAX_SHOWN = 5;
export const PARTS = ["street", "city", "state", "zip", "country"];

const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const clean = (v) => str(v).replace(/\s+/g, " ").trim();
// "  São José,  " -> "sao jose"
export const fold = (s) => str(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim();

// Only the address: the five parts, trimmed, nothing else (never a name, an email or a phone).
export function addressOnly(parts) {
  const out = {};
  for (const k of PARTS) out[k] = clean(parts?.[k]).slice(0, k === "street" ? 300 : 100);
  return out;
}

// The countries a collector is most likely to write, for OpenStreetMap's country filter. Anything else is searched
// by its name instead.
const COUNTRY_CODES = {
  "costa rica": "CR", canada: "CA", mexico: "MX", "united kingdom": "GB", uk: "GB", england: "GB", scotland: "GB",
  "great britain": "GB", spain: "ES", espana: "ES", france: "FR", germany: "DE", italy: "IT", italia: "IT",
  portugal: "PT", netherlands: "NL", holland: "NL", belgium: "BE", switzerland: "CH", austria: "AT", ireland: "IE",
  brazil: "BR", brasil: "BR", argentina: "AR", colombia: "CO", panama: "PA", nicaragua: "NI", guatemala: "GT",
  honduras: "HN", "el salvador": "SV", belize: "BZ", "dominican republic": "DO", "republica dominicana": "DO",
  "puerto rico": "PR", jamaica: "JM", bahamas: "BS", "the bahamas": "BS", chile: "CL", peru: "PE", ecuador: "EC",
  venezuela: "VE", uruguay: "UY", paraguay: "PY", bolivia: "BO", australia: "AU", "new zealand": "NZ", japan: "JP",
  sweden: "SE", norway: "NO", denmark: "DK", finland: "FI", poland: "PL", greece: "GR", israel: "IL",
};
// "Costa Rica" -> "CR"; the US (or nothing written) -> "US"; one we don't know -> "".
export function countryCode(country) {
  const f = fold(country);
  if (isUsCountry(country)) return "US";
  if (/^[a-z]{2}$/.test(f)) return f.toUpperCase();
  return COUNTRY_CODES[f] || "";
}

// The place's name as the shop writes it: "IslaMorada" (the shop's own spelling).
const placeName = (city) => (/^islamorada$/i.test(clean(city)) ? "IslaMorada" : clean(city));

// The Census writes in capitals: "4600 SILVER HILL RD NW" -> "4600 Silver Hill Rd NW", "5TH" -> "5th".
const DIRECTIONS = new Set(["N", "S", "E", "W", "NE", "NW", "SE", "SW"]);
export function titleWords(s) {
  return clean(s).split(" ").map((w) => {
    const u = w.toUpperCase();
    if (DIRECTIONS.has(u)) return u;
    if (/^\d+(ST|ND|RD|TH)$/.test(u)) return u.toLowerCase();
    if (/\d/.test(u)) return u;
    return u.charAt(0) + u.slice(1).toLowerCase();
  }).join(" ");
}

// The apartment, suite or unit at the end of a street line, kept apart: "12 Palm Ave Apt 4B" -> { base: "12 Palm
// Ave", unit: "Apt 4B" }. The places found never carry one, so it is put back after a pick.
const UNIT = /(?:\s*,\s*|\s+)((?:apt|apartment|apto|unit|suite|ste|room|rm|floor|fl|lot|trlr|trailer|bldg|building|dept|depto|dpto|space|spc)\.?\s*#?\s*[a-z0-9][a-z0-9-]*|#\s*[a-z0-9][a-z0-9-]*)\s*$/i;
export function unitOf(street) {
  const s = clean(street);
  const m = s.match(UNIT);
  if (!m || m.index === 0) return { base: s, unit: "" };
  return { base: s.slice(0, m.index).replace(/[,\s]+$/, ""), unit: m[1].replace(/\s+/g, " ") };
}
// The house number at the start: "4600 Silver Hill Rd" -> "4600", "12-B Calle 5" -> "12-B".
export const numberOf = (street) => (clean(street).match(/^(\d+[a-z]?(?:-\d+[a-z]?)?)\b/i) || [])[1] || "";

// A street as the post office writes it, to compare two ways of writing one: "4600 Silver Hill Road" and
// "4600 SILVER HILL RD" are the same street.
const ABBR = {
  street: "st", st: "st", avenue: "ave", av: "ave", ave: "ave", road: "rd", drive: "dr", lane: "ln", boulevard: "blvd",
  court: "ct", place: "pl", terrace: "ter", circle: "cir", parkway: "pkwy", highway: "hwy", trail: "trl", square: "sq",
  point: "pt", causeway: "cswy", expressway: "expy", freeway: "fwy", alley: "aly", crescent: "cres", plaza: "plz",
  harbor: "hbr", route: "rte", mount: "mt", center: "ctr", heights: "hts", crossing: "xing", cove: "cv", creek: "crk",
  gardens: "gdns", grove: "grv", landing: "lndg", ridge: "rdg", shore: "shr", shores: "shrs", springs: "spgs",
  station: "sta", view: "vw", village: "vlg", north: "n", south: "s", east: "e", west: "w", northeast: "ne",
  northwest: "nw", southeast: "se", southwest: "sw", first: "1st", second: "2nd", third: "3rd", fourth: "4th",
  fifth: "5th", sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th",
};
export const streetKey = (street) => fold(unitOf(street).base).split(" ").filter(Boolean).map((w) => ABBR[w] || w).join(" ");
// The street's name alone, without its number: "4600 silver hill rd" -> "silver hill rd".
const nameKey = (street) => streetKey(street).replace(/^\d+[a-z]?(?:-\d+[a-z]?)?\s*/, "");

// How alike two words are, 0 to 1, by the pairs of letters they share (Dice): "silvr hill" ~ "silver hill".
export function alike(a, b) {
  const pairs = (s) => { const t = fold(s).replace(/ /g, ""); const out = []; for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2)); return out; };
  const x = pairs(a), y = pairs(b);
  if (!x.length || !y.length) return fold(a) === fold(b) && !!fold(a) ? 1 : 0;
  const pool = [...y];
  let both = 0;
  for (const p of x) { const at = pool.indexOf(p); if (at >= 0) { both += 1; pool.splice(at, 1); } }
  return (2 * both) / (x.length + y.length);
}

const zip5 = (zip) => (str(zip).match(/\d{5}/) || [])[0] || "";
// "San Jose Province" and "San José" are one province; "Florida" and "FL" one state.
const regionKey = (state, us) => (us ? stateCode(state) || fold(state) : fold(state).replace(/\b(province|provincia|state|estado|department|departamento|region|county)\b/g, "").replace(/\s+/g, " ").trim());
const sameCountry = (a, b) => (isUsCountry(a) && isUsCountry(b)) || (!!fold(a) && fold(a) === fold(b)) || (!!countryCode(a) && countryCode(a) === countryCode(b));

// ── what the services send, on our fields ─────────────────────────────────────────────
// One Photon place (a GeoJSON feature). A street with no number keeps its name alone. Null when it is no street.
export function fromPhoton(feature) {
  const p = feature?.properties || {};
  const streetName = clean(p.street || (p.type === "street" || p.osm_key === "highway" ? p.name : ""));
  if (!streetName) return null;
  const number = clean(p.housenumber);
  const code = clean(p.countrycode).toUpperCase();
  const us = code === "US";
  const city = placeName(p.city || p.district || p.locality || "");
  const state = us ? stateCode(p.state) || clean(p.state) : clean(p.state);
  return {
    street: number ? `${number} ${streetName}` : streetName,
    city,
    state,
    zip: us ? zip5(p.postcode) : clean(p.postcode),
    country: us ? US_COUNTRY : clean(p.country),
  };
}
// One Census match ({ matchedAddress: "4600 SILVER HILL RD, WASHINGTON, DC, 20233", addressComponents }).
export function fromCensus(m) {
  const line = clean(m?.matchedAddress);
  const c = m?.addressComponents || {};
  const bits = line.split(",").map(clean);
  if (bits.length < 4 || !numberOf(bits[0])) return null;
  return {
    street: titleWords(bits[0]),
    city: placeName(titleWords(c.city || bits[1])),
    state: clean(c.state || bits[2]).toUpperCase(),
    zip: zip5(c.zip || bits[3]),
    country: US_COUNTRY,
  };
}

// One line, as a person reads it: "4600 Silver Hill Rd, Washington, DC 20233", with the country only when it is not
// the US ("Calle 25, San José, San Jose Province 10104, Costa Rica").
export function addressLine(parts) {
  const a = addressOnly(parts);
  const region = [a.state, a.zip].filter(Boolean).join(" ");
  return [a.street, a.city, region, isUsCountry(a.country) ? "" : a.country].filter(Boolean).join(", ");
}
// The place under the street in the list: "Washington, DC 20233", "San José, San Jose Province 10104 · Costa Rica".
export function placeLine(parts) {
  const a = addressOnly(parts);
  const where = [a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [where, isUsCountry(a.country) ? "" : a.country].filter(Boolean).join(" · ");
}
// The text sent to look an address up: only the address.
export function queryText(parts, { withCountry = true } = {}) {
  const a = addressOnly(parts);
  const street = unitOf(a.street).base;
  const region = [a.state, a.zip].filter(Boolean).join(" ");
  return [street, a.city, region, withCountry && !isUsCountry(a.country) ? a.country : ""].filter(Boolean).join(", ");
}
// The address as one key (what was checked, what was kept as it is).
export const addressKey = (parts) => PARTS.map((k) => fold(parts?.[k])).join("|");

// ── the list while typing ─────────────────────────────────────────────────────────────
// The places found for what was typed, best first, each written once, at most MAX_SHOWN. A street found without its
// number takes the number typed ("82100 Overseas Hwy" typed, "Overseas Highway, IslaMorada" found).
export function rankMatches(typed, found, { country = "" } = {}) {
  const street = clean(typeof typed === "string" ? typed : typed?.street);
  const number = numberOf(street);
  const wantUs = isUsCountry(country);
  const seen = new Set();
  const out = [];
  (Array.isArray(found) ? found : []).forEach((m, at) => {
    if (!m || !clean(m.street)) return;
    const has = numberOf(m.street);
    if (number && has && has.toLowerCase() !== number.toLowerCase()) return; // another house
    const place = { ...addressOnly(m), street: !has && number ? `${number} ${clean(m.street)}` : clean(m.street) };
    const key = addressKey(place);
    if (seen.has(key)) return;
    seen.add(key);
    let score = at;
    if (number && !has) score += 20;                       // a whole street: after the houses
    if (clean(country) && !wantUs && !sameCountry(country, place.country)) score += 40;
    if (wantUs && clean(country) && !isUsCountry(place.country)) score += 40;
    score -= alike(nameKey(street), nameKey(place.street)) * 10;
    out.push({ place, score });
  });
  return out.sort((a, b) => a.score - b.score).slice(0, MAX_SHOWN).map((x) => x.place);
}

// ── an address already filled in ──────────────────────────────────────────────────────
// Worth checking: a street with a number and a name, and a city or a ZIP to place it. Anything less is still being
// written, and is left alone.
export function checkable(parts) {
  const a = addressOnly(parts);
  const base = unitOf(a.street).base;
  return /\d/.test(base) && /\p{L}{3}/u.test(base) && !!(a.city || a.zip);
}

// Each part of a found address that differs from what is in the boxes (and is not simply missing from the match).
export function changedParts(typed, match) {
  const a = addressOnly(typed), m = addressOnly(match);
  const us = isUsCountry(m.country) && isUsCountry(a.country);
  const out = [];
  if (m.street && streetKey(a.street) !== streetKey(m.street)) out.push("street");
  if (m.city && fold(a.city) !== fold(m.city)) out.push("city");
  if (m.state && regionKey(a.state, us) !== regionKey(m.state, us)) out.push("state");
  if (m.zip && (us ? zip5(a.zip) !== zip5(m.zip) : fold(a.zip) !== fold(m.zip))) out.push("zip");
  if (m.country && !sameCountry(a.country, m.country)) out.push("country");
  return out;
}

// Is a found address plausibly the one in the boxes, only written better? The same house number, a street of nearly
// the same name, and, when the city differs, the same ZIP or a city of nearly the same name.
function sameHouse(typed, match, { trusted = false } = {}) {
  const a = addressOnly(typed), m = addressOnly(match);
  const n1 = numberOf(unitOf(a.street).base), n2 = numberOf(m.street);
  if (!n1 || !n2 || n1.toLowerCase() !== n2.toLowerCase()) return false;
  if (alike(nameKey(a.street), nameKey(m.street)) < (trusted ? 0.5 : 0.75)) return false;
  if (a.city && m.city && fold(a.city) !== fold(m.city)) {
    const zipAgrees = zip5(a.zip) && zip5(a.zip) === zip5(m.zip);
    if (!zipAgrees && alike(a.city, m.city) < 0.6 && !trusted) return false;
  }
  if (clean(a.country) && clean(m.country) && !sameCountry(a.country, m.country)) return false;
  return true;
}

// What an address already in the boxes gets. found: the places a check returned (the Census's for a US address,
// else OpenStreetMap's), best first. trusted: the Census matched the whole address itself.
export function verdictOf(typed, found, { trusted = false } = {}) {
  const list = (Array.isArray(found) ? found : []).filter((m) => m && clean(m.street));
  for (const m of list) {
    if (!sameHouse(typed, m, { trusted })) continue;
    const changed = changedParts(typed, m);
    return changed.length ? { kind: "better", match: addressOnly(m), changed } : { kind: "found" };
  }
  return null;
}

// The boxes as "Use this" or a tap on a suggestion leaves them: the place found, with the person's own apartment or
// suite added back, and their ZIP+4 kept when its first five agree.
export function fillFrom(match, typed = {}) {
  const m = addressOnly(match), a = addressOnly(typed);
  const { unit } = unitOf(a.street);
  const street = unit && !unitOf(m.street).unit ? `${m.street} ${unit}` : m.street;
  const zip = zip5(a.zip) && zip5(a.zip) === zip5(m.zip) && a.zip.length > 5 ? a.zip : m.zip;
  return { street, city: m.city || a.city, state: m.state || a.state, zip: zip || a.zip, country: m.country || a.country };
}

// The pieces of the one-line address, for a screen that marks the ones that changed: [{ k, text, sep }], sep being
// what goes before it (", " or " "). The country only when it is not the US.
export function lineBits(parts) {
  const a = addressOnly(parts);
  const out = [];
  const add = (k, text, sep) => { if (text) out.push({ k, text, sep: out.length ? sep : "" }); };
  add("street", a.street, ", ");
  add("city", a.city, ", ");
  add("state", a.state, ", ");
  add("zip", a.zip, a.state ? " " : ", ");
  if (!isUsCountry(a.country)) add("country", a.country, ", ");
  return out;
}

// ── a US ZIP ──────────────────────────────────────────────────────────────────────────
// A US ZIP is five numbers, or a ZIP+4 ("33036", "33036-1234"). On 2026-12-16 a US address with the ZIP "0201" was
// saved as it was. A US address: its country written as the US, or, with no country written, a US state or none (the
// shop is in the US, and so are most collectors). Anywhere else the postal code is the country's own and is left as it
// is: Costa Rica's five numbers, the UK's letters. An empty ZIP says nothing (it is not always known).
export const ZIP_NOTE = "A US ZIP has 5 digits, e.g. 33036";
const US_ZIP = /^\d{5}(?:[-\s]?\d{4})?$/;
// Where an address is, as far as what is written says: true, the US (its country, or with no country its state); false,
// elsewhere ("United Kingdom", "London", "San José"); null, nothing written yet to tell.
export function usAddress(parts) {
  const country = clean(parts?.country), state = clean(parts?.state);
  if (country) return isUsCountry(country);
  if (state) return isUsState(state);
  return null;
}
export function zipNote(parts) {
  const zip = clean(parts?.zip);
  if (!zip) return "";
  return usAddress(parts) !== false && !US_ZIP.test(zip) ? ZIP_NOTE : "";
}
// The keyboard a ZIP box asks a phone for (2026-12-16: a collector in London typing "SW1A 1AA" was given a number pad).
// Numbers only for a US address. Anywhere else, and while nothing yet says where, the full keyboard: a postcode may have
// letters, and in the shop's checkout the country comes after the ZIP.
export const zipKeys = (parts) => (usAddress(parts) === true ? "numeric" : "text");
// The State box's grey example at the checkout (2026-12-17: a collector in London was shown "FL"). A US state only for a
// US address; anywhere else, and while nothing yet says where (the checkout asks the country after the state), none.
export const stateExample = (parts) => (usAddress(parts) === true ? "FL" : "");
// The grey example in a buyer's Phone box: a US number, until her address says she is abroad.
export const phoneExample = (parts) => (usAddress(parts) === false ? "" : "+1 305 000 0000");
