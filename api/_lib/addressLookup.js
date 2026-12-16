// Address suggestions and checks for every address box on the site (src/components/AddressBox.jsx; Andy, 2026-12-16:
// "Addresses found or input should be rechecked and suggested a better match as the person types, inputs etc
// anywhere"). The store's "address" op (api/_lib/storeOps.js), so the browser asks fonkiart.com only and no
// collector's IP address ever reaches another company. Both services are free and need no key or sign-up:
//   - while typing: Photon, OpenStreetMap's search (photon.komoot.io), worldwide;
//   - an address already filled in, in the US: the US Census Geocoder (geocoding.geo.census.gov, onelineaddress);
//     when it finds nothing, or outside the US, Photon again.
// Only the five address parts are read from the request and only the address text is sent on: never a name, an
// email or a phone. Each lookup gets 3 seconds in all; the same question within 30 minutes is answered from memory;
// one visitor gets 60 lookups a minute (typing asks at most about three a second, and only after a pause). Whatever
// fails, the answer is simply an empty list: typing and saving never wait on it and never break.
// Tests: tests/addressCheck.test.js (fetch is a stand-in there).
import { addressOnly, countryCode, fromCensus, fromPhoton, MIN_CHARS, queryText, rankMatches, unitOf } from "../../src/lib/addressMatch.js";
import { isUsCountry } from "../../src/lib/usStates.js";

export const LOOKUP_WAIT_MS = 3000;
export const PER_IP = { limit: 60, windowMs: 60_000 };
// For the whole server: kind to the free services ("please be fair"), whoever is asking.
export const ALL_PER_MINUTE = 240;
export const CACHE_MS = 30 * 60_000;
export const CACHE_MAX = 400;
const PHOTON = "https://photon.komoot.io/api/";
const CENSUS = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
// The shop, IslaMorada: OpenStreetMap leans toward it when no country is written (most collectors are in the US).
const NEAR = { lat: "25.0", lon: "-80.6", zoom: "5" };
const HEADERS = { Accept: "application/json", "User-Agent": "fonkiart.com address check" };

const cache = new Map();   // question -> { at, found }
const seen = new Map();    // visitor -> { start, n }
let all = { start: 0, n: 0 };
// For the tests: a fresh memory.
export function forgetLookups() { cache.clear(); seen.clear(); all = { start: 0, n: 0 }; }

// Who is asking, as Vercel tells it (the visitor's IP address, kept only in this server's memory for a minute).
export function visitorOf(req) {
  const h = req?.headers || {};
  const raw = h["x-real-ip"] || String(h["x-forwarded-for"] || "").split(",")[0] || req?.socket?.remoteAddress || "";
  return String(raw).trim() || "unknown";
}
function allowed(who, now) {
  const mine = seen.get(who);
  if (!mine || now - mine.start >= PER_IP.windowMs) seen.set(who, { start: now, n: 1 });
  else if (mine.n >= PER_IP.limit) return false;
  else mine.n += 1;
  if (seen.size > 5000) for (const [k, v] of seen) if (now - v.start >= PER_IP.windowMs) seen.delete(k);
  if (now - all.start >= 60_000) all = { start: now, n: 0 };
  if (all.n >= ALL_PER_MINUTE) return false;
  all.n += 1;
  return true;
}
function remembered(key, now) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (now - hit.at > CACHE_MS) { cache.delete(key); return null; }
  return hit.found;
}
function remember(key, found, now) {
  cache.set(key, { at: now, found });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

async function getJson(fetchImpl, url, signal) {
  const res = await fetchImpl(url, { method: "GET", headers: HEADERS, signal });
  if (!res || !res.ok) throw new Error(`lookup ${res?.status ?? "failed"}`);
  return res.json();
}
function photonUrl(text, country) {
  const u = new URL(PHOTON);
  u.searchParams.set("q", text);
  u.searchParams.set("limit", "10");
  u.searchParams.set("lang", "en");
  u.searchParams.append("layer", "house");
  u.searchParams.append("layer", "street");
  const code = String(country || "").trim() ? countryCode(country) : "";
  if (code) u.searchParams.set("countrycode", code);
  else for (const [k, v] of Object.entries(NEAR)) u.searchParams.set(k, v);
  return u.toString();
}
async function photon(fetchImpl, parts, signal) {
  const body = await getJson(fetchImpl, photonUrl(queryText(parts), parts.country), signal);
  const places = (Array.isArray(body?.features) ? body.features : []).map(fromPhoton).filter(Boolean);
  return rankMatches(parts.street, places, { country: parts.country });
}
async function census(fetchImpl, parts, signal) {
  const u = new URL(CENSUS);
  u.searchParams.set("address", queryText(parts, { withCountry: false }));
  u.searchParams.set("benchmark", "Public_AR_Current");
  u.searchParams.set("format", "json");
  const body = await getJson(fetchImpl, u.toString(), signal);
  const matches = Array.isArray(body?.result?.addressMatches) ? body.result.addressMatches : [];
  return matches.map(fromCensus).filter(Boolean).slice(0, 3);
}

// The op. body: { mode: "type" | "check", street, city, state, zip, country }.
// Answers { found: [{ street, city, state, zip, country }], from } (from: "census" or "osm"; empty when nothing).
export async function opAddress(body, req, { fetchImpl = globalThis.fetch, now = Date.now(), waitMs = LOOKUP_WAIT_MS } = {}) {
  const parts = addressOnly(body);
  const mode = body?.mode === "check" ? "check" : "type";
  if (unitOf(parts.street).base.length < MIN_CHARS || typeof fetchImpl !== "function") return { found: [] };
  const key = `${mode}|${queryText(parts).toLowerCase()}|${isUsCountry(parts.country) ? "us" : countryCode(parts.country) || parts.country.toLowerCase()}`;
  const known = remembered(key, now);
  if (known) return known;
  if (!allowed(visitorOf(req), now)) return { found: [] };
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), waitMs);
  // A service that never answers: the wait ends at waitMs however the stand-in or the network behaves.
  const late = new Promise((resolve) => stop.signal.addEventListener("abort", () => resolve(null), { once: true }));
  const within = (p) => Promise.race([p.catch(() => null), late]);
  try {
    let answer = { found: [] };
    if (mode === "check" && isUsCountry(parts.country)) {
      const us = await within(census(fetchImpl, parts, stop.signal));
      if (us?.length) answer = { found: us, from: "census" };
    }
    if (!answer.found.length && !stop.signal.aborted) {
      const osm = await within(photon(fetchImpl, parts, stop.signal));
      if (osm?.length) answer = { found: osm, from: "osm" };
    }
    // A wait that ran out is not remembered: the next ask may well get an answer.
    if (!stop.signal.aborted) remember(key, answer, now);
    return answer;
  } catch (e) {
    console.warn("store address:", e?.message || e);
    return { found: [] };
  } finally {
    clearTimeout(timer);
  }
}
