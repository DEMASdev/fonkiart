import { payOffOf, payPalOf } from "./payWays.js";

// The shop's read of Aliana's "Offer at checkout" switches (Admin -> Settings: Zelle, Venmo, Cash App, PayPal), kept
// by the server (api/_lib/payOn.js): which of the shop's own ways are switched off, and the shop's PayPal (the email
// or @name the collectors send to, kept in the same note: "" when none). Asked once a visit and shared. null until it
// is known, or when it can't be had: then none is off, as before the switches, no PayPal is offered (it is never
// offered without the shop's own PayPal), and the server still refuses an order for a way that is off. App.jsx hands
// them to the shop as settings.payOff and settings.paypalHandle (src/lib/payWays.js cartWays), so the checkout and
// the footer's Accepted Payments always agree. Admin saves a switch or the PayPal: this same tab follows at once
// (keepPayOff, keepPayPal).
const PAY_URL = "/api/store?op=pay-ways";
let asked = null, known = null, paypal = "";
const listeners = new Set();
const tell = () => listeners.forEach((f) => f(known, paypal));
export const knownPayOff = () => known;
export const knownPayPal = () => paypal;
export function loadPayOff(get = (url, how) => fetch(url, how)) {
  if (known) return Promise.resolve(known);
  asked ||= Promise.resolve()
    .then(() => get(PAY_URL, { method: "GET", signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6000) : undefined }))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`pay-ways ${r.status}`))))
    .then((b) => { known = payOffOf(b?.off); paypal = payPalOf(b?.paypal) || ""; return known; })
    .catch((e) => { console.warn("Pay ways:", e?.message || e); asked = null; return null; });
  return asked;
}
export function keepPayOff(off) { known = payOffOf(off); asked = null; tell(); }
export function keepPayPal(name) { paypal = payPalOf(name) || ""; tell(); }
export function onPayOff(f) { listeners.add(f); return () => { listeners.delete(f); }; }
