// The address boxes' one question to the shop's server (src/components/AddressBox.jsx -> /api/store?op=address,
// api/_lib/addressLookup.js): only the five address parts are sent, never a name, an email or a phone. Whatever goes
// wrong (offline, slow, refused), the answer is an empty list, so the boxes simply show nothing and typing and saving
// go on as before. The same question asked again in this visit is answered from memory.
//   findAddresses(parts, "type" | "check", { signal }) -> { found: [...], from }
const URL_ADDRESS = "/api/store?op=address";
const WAIT_MS = 4000;
const NONE = Object.freeze({ found: [], from: "" });
const kept = new Map();
const PARTS = ["street", "city", "state", "zip", "country"];
const clip = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const place = (m) => m && typeof m === "object" && typeof m.street === "string" && m.street.trim();

export async function findAddresses(parts, mode = "type", { signal } = {}) {
  const body = { mode: mode === "check" ? "check" : "type" };
  for (const k of PARTS) body[k] = clip(parts?.[k], k === "street" ? 300 : 100);
  const key = JSON.stringify(body);
  if (kept.has(key)) return kept.get(key);
  if (typeof fetch !== "function") return NONE;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  const quit = () => stop.abort();
  signal?.addEventListener?.("abort", quit, { once: true });
  try {
    const res = await fetch(URL_ADDRESS, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: stop.signal });
    if (!res.ok) return NONE;
    const r = await res.json();
    const answer = { found: (Array.isArray(r?.found) ? r.found : []).filter(place).slice(0, 5), from: r?.from === "census" ? "census" : r?.from ? "osm" : "" };
    if (kept.size > 200) kept.delete(kept.keys().next().value);
    kept.set(key, answer);
    return answer;
  } catch {
    return NONE;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", quit);
  }
}
