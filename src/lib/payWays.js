// The ways to pay, as the Cart's checkout (step 2) and the invoice page show them, one row each
// (src/components/PayRows.jsx). First the shop's own: Zelle, Venmo, Cash App (Venmo and Cash App
// only with the shop's own name for each in Settings, below: shopName). Then Stripe's, each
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

// Every row, in order. zelle, venmo, cashApp, card: whether each is offered here (the invoice
// page: what the shop ticked on it, Venmo and Cash App only with a name in Settings,
// src/lib/invoiceView.js; the Cart's checkout: the card ways always, Zelle, Venmo and Cash App
// only with their contact or name in Settings, cartWays below). ways: the server's.
export function payRows({ zelle = true, venmo = true, cashApp = true, card = true, ways } = {}) {
  return [
    zelle && { id: "zelle", label: "Zelle", sub: "Instant · Free" },
    venmo && { id: "venmo", label: "Venmo", sub: "Instant · Free" },
    cashApp && { id: "cashapp", label: "Cash App", sub: "Instant · Free" },
    ...(card ? stripeRows(ways) : []),
  ].filter(Boolean);
}

// The shop's own name for Venmo or Cash App, as typed in Admin -> Settings, trimmed: "" when none is
// set. Settings says "Leave blank to hide Venmo (Cash App) as a payment option on checkout and
// invoices", so a way with no name is not offered, and no name is ever made up for it: a made-up
// one would tell a buyer to send money to whoever owns that name.
export const shopName = (name) => (typeof name === "string" ? name.trim() : "");
// The shop's own ways, by row id, each with Aliana's "Offer at checkout" switch (Admin -> Settings),
// kept by the server (api/_lib/payOn.js), and handed to the shop as the ways switched off.
export const OWN_WAYS = ["zelle", "venmo", "cashapp"];
// The ways switched off, known ids only. Nothing saved, not read yet, or not readable: none, so a way
// with no switch saved is ON, and what showed before the switches keeps showing until she turns it off.
export const payOffOf = (off) => (Array.isArray(off) ? OWN_WAYS.filter((w) => off.includes(w)) : []);
// Which of the shop's own ways the Cart's checkout offers, as payRows' flags (Andy, 2026-12-02: "if we
// have active the payment method and the information for it is entered in the admin it should show"):
// each only switched ON (settings.payOff, src/lib/payOff.js) AND filled in: Zelle with its email or
// phone in Settings, Venmo and Cash App with the shop's name for each.
export const cartWays = (settings) => {
  const off = payOffOf(settings?.payOff);
  return {
    zelle: !off.includes("zelle") && !!shopName(settings?.zelleContact),
    venmo: !off.includes("venmo") && !!shopName(settings?.venmoHandle),
    cashApp: !off.includes("cashapp") && !!shopName(settings?.cashAppHandle),
  };
};

// The server's `ways` from its card-setup answer, or null when it says nothing (an older server)
// or could not be reached: then the rows are an older server's (WAYS_BEFORE).
export const serverWays = (answer) => Array.isArray(answer?.ways) ? answer.ways.filter(w => typeof w === "string") : null;
