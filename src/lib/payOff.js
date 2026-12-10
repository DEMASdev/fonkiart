import { payOffOf } from "./payWays.js";

// The shop's read of Aliana's "Offer at checkout" switches (Admin -> Settings: Zelle, Venmo, Cash App), kept by
// the server (api/_lib/payOn.js): which of the shop's own ways are switched off. Asked once a visit and shared.
// null until it is known, or when it can't be had: then none is off, as before the switches, and the server still
// refuses an order for a way that is off. App.jsx hands it to the shop as settings.payOff (src/lib/payWays.js
// cartWays), so the checkout and the footer's Accepted Payments always agree. Admin saves a switch: this same tab
// follows at once (keepPayOff).
const PAY_URL = "/api/store?op=pay-ways";
let asked = null, known = null;
const listeners = new Set();
export const knownPayOff = () => known;
export function loadPayOff(get = (url, how) => fetch(url, how)) {
  if (known) return Promise.resolve(known);
  asked ||= Promise.resolve()
    .then(() => get(PAY_URL, { method: "GET", signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6000) : undefined }))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`pay-ways ${r.status}`))))
    .then((b) => { known = payOffOf(b?.off); return known; })
    .catch((e) => { console.warn("Pay ways:", e?.message || e); asked = null; return null; });
  return asked;
}
export function keepPayOff(off) { known = payOffOf(off); asked = null; listeners.forEach((f) => f(known)); }
export function onPayOff(f) { listeners.add(f); return () => { listeners.delete(f); }; }
