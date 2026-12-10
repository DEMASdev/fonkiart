// Shipping labels from Admin (Andy, 2026-12-08: "also i want the site to be able to create labels automatically for
// UPS , USPS , Fedex , and know the prices beforehand !"; 2026-12-10, through Shippo). What both sides share: Admin's
// "Ship this piece" panel (src/admin/ShipPanel.jsx) and the server (api/_lib/shipping.js).
// The shop pays the postage and says nothing about it to the buyer (Andy, 2026-12-02): nothing here is ever on the
// buyer's checkout, and what a label cost is seen in Admin only.

// The three carriers, by the same keys as the shop's tracking (src/lib/tracking.js CARRIERS).
export const SHIP_CARRIERS = { usps: "USPS", ups: "UPS", fedex: "FedEx" };
// Shippo's name for a carrier ("USPS", "UPS", "FedEx") -> our key, or null for any other carrier.
export function carrierKey(provider) {
  const k = String(provider ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return Object.hasOwn(SHIP_CARRIERS, k) ? k : null;
}

// Parcel presets for art, in inches and pounds: a starting point that Admin tunes on each label.
export const PRESETS = [
  { key: "mini", name: "Mini", length: 10, width: 8, height: 4, weight: 2 },
  { key: "small", name: "Small framed", length: 16, width: 13, height: 4, weight: 6 },
  { key: "medium", name: "Medium", length: 24, width: 20, height: 5, weight: 12 },
  { key: "large", name: "Large", length: 36, width: 30, height: 6, weight: 25 },
  { key: "tube", name: "Print tube", length: 26, width: 4, height: 4, weight: 2 },
];
export const presetSize = (key) => {
  const p = PRESETS.find((x) => x.key === key);
  return p ? { length: p.length, width: p.width, height: p.height, weight: p.weight } : null;
};

// A print is a piece in a print category (the shop's own rule: api/_lib/artworks.js isPrint).
export const isPrintArt = (art) => /\bprints?\b/i.test(String(art?.category || ""));

// "Use the highest standards when shipping art" (Andy, 2026-12-02): an original goes insured for its price and is
// signed for at the door; a print goes with neither. Either can be switched on or off on each label. A piece the
// shop can't find is treated as an original, the careful way.
export function shipDefaults(art) {
  const print = isPrintArt(art);
  return { kind: print ? "print" : "original", insurance: !print, signature: !print, preset: print ? "tube" : "medium" };
}

// Shippo's own insurance covers up to $10,000 a parcel.
export const MAX_INSURED = 10000;
// What the parcel is insured for: the piece's price, as the order says it was paid. 0 when the order has none.
export function insuredFor(order) {
  const n = Number(order?.amount);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(Math.min(n, MAX_INSURED) * 100) / 100;
}

// Sizes: inches (each side) and pounds, more than 0 and no more than the carriers take.
export const PARCEL_MAX = { length: 108, width: 108, height: 108, weight: 150 };
const SIDE_WORDS = { length: "length", width: "width", height: "height", weight: "weight" };
// { parcel } or { problem }: the parcel typed, tidied to two decimals.
export function parcelOf(p) {
  if (!p || typeof p !== "object") return { problem: "Add the parcel's size and weight." };
  const parcel = {};
  for (const k of Object.keys(PARCEL_MAX)) {
    const raw = p[k];
    const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
    if (!Number.isFinite(n) || n <= 0) return { problem: `Add the parcel's ${SIDE_WORDS[k]}.` };
    if (n > PARCEL_MAX[k]) return { problem: `The ${SIDE_WORDS[k]} is more than the carriers take (${PARCEL_MAX[k]} ${k === "weight" ? "lb" : "in"}).` };
    parcel[k] = Math.round(n * 100) / 100;
  }
  return { parcel };
}

// The shop's Ships-from address (Admin -> Settings -> Ships from). Never filled in for her: until it is saved, no
// prices are asked for.
export const FROM_FIELDS = [
  ["name", "Name"],
  ["street", "Street"],
  ["city", "City"],
  ["state", "State"],
  ["zip", "ZIP"],
  ["phone", "Phone"],
  ["email", "Email"],
];
const FROM_MAX = { name: 100, street: 200, city: 100, state: 30, zip: 10, phone: 30, email: 200 };
// { from } (trimmed, the state in capitals) or { problem }: what to tell her.
export function shipsFromOf(v) {
  if (!v || typeof v !== "object") return { problem: "Add the shop's Ships-from address." };
  const from = {};
  for (const [k, label] of FROM_FIELDS) {
    const s = typeof v[k] === "string" ? v[k].trim() : "";
    const word = k === "zip" ? "ZIP" : label.toLowerCase();
    if (!s) return { problem: `Add the ${word}.` };
    if (s.length > FROM_MAX[k]) return { problem: `The ${word} is too long.` };
    from[k] = s;
  }
  from.state = from.state.toUpperCase();
  if (!/^[A-Z]{2}$/.test(from.state)) return { problem: "Write the state as its two letters, like FL." };
  if (!/^\d{5}(-\d{4})?$/.test(from.zip)) return { problem: "Check the ZIP: five numbers, like 33036." };
  const digits = from.phone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15 || /[^\d\s()+.-]/.test(from.phone)) return { problem: "Check the phone number: the carriers call it if a parcel needs you." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from.email)) return { problem: "Check the email address." };
  return { from };
}

// The collector's country, as typed on the order, when it is the United States: "US". Labels here are for US
// addresses; anything else is null (the panel says so).
export function usCountry(text) {
  const s = String(text ?? "").trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  return /^(us|usa|united states|united states of america|estados unidos)$/.test(s) ? "US" : null;
}

// Words for the panel.
export const money = (n) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const wholeMoney = (n) => `$${Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const daysWords = (d) => (Number.isInteger(d) && d > 0 ? `${d} ${d === 1 ? "day" : "days"}` : "Days vary");
