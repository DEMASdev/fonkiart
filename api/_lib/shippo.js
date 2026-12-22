// The ONE door to Shippo, the service that prices and buys the shop's USPS, UPS and FedEx labels (Andy, 2026-12-10).
// Only this file talks to Shippo, so the shipping code (shipping.js) is handed this or a stand-in, and no test ever
// reaches Shippo. The key is the server's own (Vercel -> fonkiart -> SHIPPO_API_KEY): it is sent to Shippo and
// nowhere else, and never written into an answer, an error or the log.
const API = "https://api.goshippo.com";
const WAIT_MS = 25000;

// sure: true when Shippo answered and said no (nothing was made), false when there was no clear answer (no reply in
// time, or a fault on Shippo's side), so a label may or may not have been bought.
export class ShippoError extends Error {
  constructor(message, { status = 0, sure = true } = {}) {
    super(message);
    this.status = status;
    this.sure = sure;
  }
}

export const shippoKey = () => String(process.env.SHIPPO_API_KEY || "").trim();

// Shippo's own words for a refusal: its messages, or the fields it named, tidied and short.
export function shippoWords(body) {
  const said = [];
  for (const m of [].concat(body?.messages ?? [])) if (m && typeof m.text === "string") said.push(m.text);
  if (typeof body?.detail === "string") said.push(body.detail);
  if (!said.length && body && typeof body === "object") {
    for (const [k, v] of Object.entries(body)) if (Array.isArray(v) && typeof v[0] === "string") said.push(`${k}: ${v[0]}`);
  }
  return said.join(" ").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
}

async function post(path, body, { key = shippoKey(), fetchImpl = globalThis.fetch } = {}) {
  let r;
  try {
    r = await fetchImpl(`${API}${path}`, {
      method: "POST",
      headers: { Authorization: `ShippoToken ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(WAIT_MS) : undefined,
    });
  } catch (e) {
    throw new ShippoError(e?.name === "TimeoutError" ? "Shippo didn't answer in time." : "Shippo couldn't be reached.", { sure: false });
  }
  const json = await r.json().catch(() => null);
  if (!r.ok) {
    const words = r.status === 401 || r.status === 403 ? "Shippo refused the shop's key. Check SHIPPO_API_KEY in Vercel." : shippoWords(json) || `Shippo answered ${r.status}.`;
    throw new ShippoError(words, { status: r.status, sure: r.status < 500 });
  }
  if (!json || typeof json !== "object") throw new ShippoError("Shippo's answer couldn't be read.", { status: r.status, sure: false });
  return json;
}

// GET, for reading what Shippo has (a label's tracking). Same key, same wait, same words as post.
async function get(path, { key = shippoKey(), fetchImpl = globalThis.fetch } = {}) {
  let r;
  try {
    r = await fetchImpl(`${API}${path}`, {
      headers: { Authorization: `ShippoToken ${key}`, Accept: "application/json" },
      signal: typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(WAIT_MS) : undefined,
    });
  } catch (e) {
    throw new ShippoError(e?.name === "TimeoutError" ? "Shippo didn't answer in time." : "Shippo couldn't be reached.", { sure: false });
  }
  const json = await r.json().catch(() => null);
  if (!r.ok) {
    const words = r.status === 401 || r.status === 403 ? "Shippo refused the shop's key. Check SHIPPO_API_KEY in Vercel." : shippoWords(json) || `Shippo answered ${r.status}.`;
    throw new ShippoError(words, { status: r.status });
  }
  if (!json || typeof json !== "object") throw new ShippoError("Shippo's answer couldn't be read.", { status: r.status, sure: false });
  return json;
}

// The label's own PDF, from the https link Shippo gave for it when it was bought (the label_url). That link is the
// label's own, so the shop's key is NOT sent with it: the key goes to api.goshippo.com only. Answers the PDF's bytes,
// or throws (no reply in time, not found, not a PDF, too big); the caller keeps Shippo's link either way.
const LABEL_WAIT_MS = 8000;
const PDF_MAX = 8 * 1024 * 1024;
async function labelPdf(url, { waitMs = LABEL_WAIT_MS, fetchImpl = globalThis.fetch } = {}) {
  if (!/^https:\/\/[^\s/]+\//i.test(String(url ?? ""))) throw new ShippoError("The label's link isn't an https link.");
  let r;
  try {
    r = await fetchImpl(String(url), { headers: { Accept: "application/pdf" }, signal: typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(waitMs) : undefined });
  } catch (e) {
    throw new ShippoError(e?.name === "TimeoutError" ? "Shippo's label didn't come in time." : "Shippo's label couldn't be reached.", { sure: false });
  }
  if (!r.ok) throw new ShippoError(`Shippo's label answered ${r.status}.`, { status: r.status });
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > PDF_MAX) throw new ShippoError("Shippo's label is too big to keep.");
  if (bytes.length < 5 || String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw new ShippoError("Shippo's label isn't a PDF.");
  return bytes;
}

// connected(): is there a key. createShipment(): the prices for a parcel (POST /shipments, async false).
// createTransaction(): buys the label for one of those prices (POST /transactions). labelPdf(): the bought label's PDF,
// for the shop's own copy (shipping.js keepCopy). track(): where a label's parcel is (GET /tracks/<carrier>/<number>;
// tracking_status.status is PRE_TRANSIT, TRANSIT, DELIVERED, RETURNED, FAILURE or UNKNOWN), for shipTrack.js.
export const shippo = {
  connected: () => !!shippoKey(),
  createShipment: (body, how) => post("/shipments/", body, how),
  createTransaction: (body, how) => post("/transactions/", body, how),
  labelPdf,
  track: (carrier, number, how) => get(`/tracks/${encodeURIComponent(String(carrier))}/${encodeURIComponent(String(number))}`, how),
};
