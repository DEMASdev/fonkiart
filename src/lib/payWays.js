// The ways to pay, as the Cart's checkout (step 2) and the invoice page show them, one row each
// (src/components/PayRows.jsx). First the shop's own: Zelle, Venmo, Cash App, PayPal (Venmo, Cash App
// and PayPal only with the shop's own name for each in Settings, below: shopName). Then Stripe's, each
// paid in Stripe's form right on fonkiart.com (src/components/CardCheckout.jsx): a card (and Link,
// Stripe's saved-card checkout, inside the same form), Klarna, a bank transfer (ACH). Andy,
// 2026-11-21: "also paying options look what strip offers .. klarma , Secure Link
// (https://link.com/) , bank transfer / ACH".
// A Stripe row shows only when the server can open that way right now: op "card-setup" says so in
// its `ways` (api/_lib/stripe.js), never a key. A row that opened a form without its way would
// promise the buyer something untrue. A server that says nothing about it (one from before `ways`)
// opens cards and Klarna (waysToPay in api/_lib/stripe.js) and never a bank transfer, so that is
// what shows then. tests/payWays.test.js holds these rules.

// The ways paid in Stripe's form; the server is told which one the buyer chose (`way`).
export const STRIPE_WAYS = ["card", "klarna", "bank"];
export const isStripe = (way) => STRIPE_WAYS.includes(way);
// What a server that says nothing about its ways opens: cards and Klarna, never a bank transfer.
export const WAYS_BEFORE = ["card", "klarna"];

// Stripe's rows, from the server's `ways` ("card", "link", "klarna", "bank"). The card row says
// "Card or Link" only when the server opens Link too. Klarna's row names no plan: Klarna picks
// pay-in-4 or monthly by the amount, and on a large one may offer no pay-in-4 at all.
export function stripeRows(ways) {
  const can = Array.isArray(ways) ? ways : WAYS_BEFORE;
  return [
    can.includes("card") && { id: "card", label: can.includes("link") ? "Card or Link" : "Card", sub: "Stripe · Secure" },
    can.includes("klarna") && { id: "klarna", label: "Klarna", sub: "Pay over time" },
    can.includes("bank") && { id: "bank", label: "Bank transfer (ACH)", sub: "Clears in about 4 business days" },
  ].filter(Boolean);
}

// Every row, in order. zelle, venmo, cashApp, paypal, card: whether each is offered here (the
// invoice page: what the shop ticked on it, Venmo, Cash App and PayPal only with a name in
// Settings, src/lib/invoiceView.js; the Cart's checkout: the card ways always, Zelle, Venmo, Cash
// App and PayPal only with their contact or name in Settings, cartWays below). ways: the server's.
// PayPal is never offered unless asked for: a page from before it passes no paypal, so none shows.
// Its line says what the collector gains: a Goods and services payment carries PayPal's Purchase
// Protection, and the collector pays no fee for it (the shop does, Admin -> Settings -> PayPal).
export function payRows({ zelle = true, venmo = true, cashApp = true, paypal = false, card = true, ways } = {}) {
  return [
    zelle && { id: "zelle", label: "Zelle", sub: "Instant · Free" },
    venmo && { id: "venmo", label: "Venmo", sub: "Instant · Free" },
    cashApp && { id: "cashapp", label: "Cash App", sub: "Instant · Free" },
    paypal && { id: "paypal", label: "PayPal", sub: "Instant · Purchase Protection" },
    ...(card ? stripeRows(ways) : []),
  ].filter(Boolean);
}

// The shop's own name for Venmo, Cash App or PayPal, as typed in Admin -> Settings, trimmed: "" when none is
// set. Settings says "Leave blank to hide Venmo (Cash App) as a payment option on checkout and
// invoices", so a way with no name is not offered, and no name is ever made up for it: a made-up
// one would tell a buyer to send money to whoever owns that name.
export const shopName = (name) => (typeof name === "string" ? name.trim() : "");
// Whether the shop's PayPal is saved (Admin -> Settings -> PayPal; settings.paypalHandle, handed in by App.jsx from
// the server's note). One rule for every place that offers PayPal: the Cart's checkout (cartWays, below) and Admin ->
// Orders -> Send Invoice, whose PayPal tick shows only then. An invoice page shows PayPal only with it too
// (src/lib/invoiceView.js), so a tick without it would promise the collector a way to pay that never appears.
export const hasPayPal = (settings) => !!shopName(settings?.paypalHandle);
// The shop's own ways, by row id, each with Aliana's "Offer at checkout" switch (Admin -> Settings),
// kept by the server (api/_lib/payOn.js), and handed to the shop as the ways switched off.
export const OWN_WAYS = ["zelle", "venmo", "cashapp", "paypal"];
// The shop's PayPal as the collectors send to it (Admin -> Settings -> PayPal, kept by the server in the same note
// as the switches, api/_lib/payOn.js), or null when what was typed is neither: an email, kept as typed (trimmed); or
// a paypal.me name, kept as "@name", the way PayPal's own app finds it under Send. A paypal.me name is 1 to 20
// letters and numbers, and may come as a link: "paypal.me/name", "www.paypal.com/paypalme/name". "" stays
// "": PayPal hidden. The server and Settings use this one, so what Settings accepts is what the server keeps.
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;
export function payPalOf(value) {
  if (typeof value !== "string") return null;
  const typed = value.trim();
  if (!typed) return "";
  if (typed.length > 254) return null;
  if (EMAIL.test(typed)) return typed;
  const name = typed.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/^(?:paypal\.me|paypal\.com\/paypalme)\//i, "").replace(/^@/, "").replace(/\/+$/, "");
  return /^[A-Za-z0-9]{1,20}$/.test(name) ? `@${name}` : null;
}
export const PAYPAL_ASK = "Please enter the PayPal email, or the paypal.me name (e.g. paypal.me/yourname).";
// The ways switched off, known ids only. Nothing saved, not read yet, or not readable: none, so a way
// with no switch saved is ON, and what showed before the switches keeps showing until she turns it off.
export const payOffOf = (off) => (Array.isArray(off) ? OWN_WAYS.filter((w) => off.includes(w)) : []);
// Which of the shop's own ways the Cart's checkout offers, as payRows' flags (Andy, 2026-12-02: "if we
// have active the payment method and the information for it is entered in the admin it should show"):
// each only switched ON (settings.payOff, src/lib/payOff.js) AND filled in: Zelle with its email or
// phone in Settings, Venmo and Cash App with the shop's name for each, PayPal with the shop's PayPal
// (settings.paypalHandle: handed in by App.jsx from the server's note, never a Settings column).
export const cartWays = (settings) => {
  const off = payOffOf(settings?.payOff);
  return {
    zelle: !off.includes("zelle") && !!shopName(settings?.zelleContact),
    venmo: !off.includes("venmo") && !!shopName(settings?.venmoHandle),
    cashApp: !off.includes("cashapp") && !!shopName(settings?.cashAppHandle),
    paypal: !off.includes("paypal") && hasPayPal(settings),
  };
};
// The shop's own ways the Cart's checkout offers, by name, in its order ("Zelle", "Venmo", "Cash App",
// "PayPal"): cartWays' rule, so every line that names them says exactly what the checkout shows. The Cart's
// "Tap Checkout to pay by card again, or with ..." (src/pages/CartPage.jsx) and the server's "You can still
// order it with ..." (api/_lib/cartCheckout.js shopWaysNow) both read it.
export const ownWayNames = (settings) => payRows({ ...cartWays(settings), card: false }).map((r) => r.label);
// Those names as a buyer reads them: "Zelle, Venmo, Cash App or PayPal", "Zelle or PayPal", "Zelle"; "" for none.
export const orWords = (names = []) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0] || "");

// The server's `ways` from its card-setup answer, or null when it says nothing (an older server)
// or could not be reached: then the rows are an older server's (WAYS_BEFORE).
export const serverWays = (answer) => Array.isArray(answer?.ways) ? answer.ways.filter(w => typeof w === "string") : null;
