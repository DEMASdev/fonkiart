// The Welcome Gift, offered until it is taken (Andy, 2026-12-10: "15% welcome gift should keep showing until someone
// clicks disregard and even there there should be somewhere showing Get15%OFF somewhere visible until the email is
// given"). This file is the rule only; the window is src/components/WelcomeModal.jsx and the small tab is
// src/components/GiftTab.jsx.
//
// What this browser keeps about it, for good (keep, never one tab only), under GIFT_KEY:
//   ""          never invited yet;
//   "invited"   the window has opened here at least once;
//   "declined"  "No, thank you" was chosen in the window: it no longer opens by itself;
//   "claimed"   an email was given and its code sent: neither the window nor the tab ever shows again here.
// The x is not a "No": the window comes back on the next visit and in a new tab, once each, never twice in one.
// The tab shows to whoever was invited or declined and has not given an email, on every page but the cart, its
// checkout, a payment page or a page opened from an email, and never while a window is open.
// The code itself is made on the server, one per email, for that person alone (api/_lib/storeOps.js leadCoupon).
import { keep, keepTab } from "./keep.js";

export const GIFT_KEY = "fonkiart-welcome-gift";
export const SEEN_KEY = "fonkiart-welcome-seen"; // this tab: the window has had its turn this visit
export const GIFT_CHANGED = "fonkiart-welcome-gift"; // the window event when it changes here
const STATES = ["invited", "declined", "claimed"];

// No tab here: the cart and its checkout, the way back from paying by card, an invoice (it takes the card), and the
// pages opened from an email (a conversation, Unsubscribe, the Giveaway's confirmation).
export const NO_TAB_ON = ["cart", "card-return", "invoice", "conversation", "unsubscribe", "giveaway-confirm"];

// Where this browser stands. An email already given here (the window or the cart's 5-minute box, both send the
// welcome code: src/lib/cartMemory.js rememberedEmail) counts as claimed, and is kept so from then on.
export function giftStatus(email = "", store = keep) {
  const was = store.get(GIFT_KEY);
  if (was === "claimed") return "claimed";
  if (email) { store.set(GIFT_KEY, "claimed"); return "claimed"; }
  return STATES.includes(was) ? was : "";
}

// Does the window open by itself on this visit? Not once claimed or declined, not twice in one tab.
export const windowDue = (status, seenHere) => !seenHere && status !== "claimed" && status !== "declined";

// Is the tab shown? To someone invited or who declined, while the window is closed, nothing covers the page, and the
// page is one the tab belongs on.
export function tabShows({ status, open = false, page = "", cartOpen = false, covered = false } = {}) {
  if (status !== "invited" && status !== "declined") return false;
  return !open && !cartOpen && !covered && !NO_TAB_ON.includes(page);
}

const told = () => { if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") window.dispatchEvent(new Event(GIFT_CHANGED)); };
const set = (store, value) => { store.set(GIFT_KEY, value); told(); return value; };

// The window opened by itself: its turn this visit is taken, and this browser counts as invited.
export function invited(store = keep, tab = keepTab) {
  tab.set(SEEN_KEY, "1");
  const now = giftStatus("", store);
  return now ? now : set(store, "invited");
}
// "No, thank you": the window stops opening by itself; the tab stays until an email is given.
export const declined = (store = keep) => (giftStatus("", store) === "claimed" ? "claimed" : set(store, "declined"));
// The email was given and the code sent: for good.
export const claimed = (store = keep) => set(store, "claimed");

// fn() whenever it changes, here or in another tab; returns the way to stop.
export function onGift(fn) {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return () => {};
  const other = (e) => { if (e.key === null || e.key === GIFT_KEY) fn(); };
  window.addEventListener(GIFT_CHANGED, fn);
  window.addEventListener("storage", other);
  return () => { window.removeEventListener(GIFT_CHANGED, fn); window.removeEventListener("storage", other); };
}
