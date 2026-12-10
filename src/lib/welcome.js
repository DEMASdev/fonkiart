// The welcome in the ticker (the owner, 2026-12-09: "In the ticker when someone logs in or is logged in and opens the
// website it should splash Person Name and Last name Welcome Back ( Stars ) ballons etc"). This file is the rule only:
// who is welcomed, in which words, and when. The line itself is src/components/WelcomeSplash.jsx; its balloons and
// stars are drawn by the seasons' own engine, src/lib/seasonSky.js (celebrate), loaded only when a welcome plays.
//
// Where a name comes from, as the shop keeps it: ONE field, never a first and a last kept apart.
//  - A buyer (My Account) or a collector (the Collectors Room) signed in with Supabase: user_metadata.name, the
//    "Full Name" typed when the account was made (src/components/BuyerAuthModal.jsx). Required then, but one free
//    field: a last name is optional, and an account made another way may have no name at all.
//  - A collector signed in with a Collectors Room password: the Clients table's name (api/_lib/storeOps.js
//    opLegacyLogin), also one field and also possibly empty.
// The email is never read here, so it can never be shown, whole or in part.

export const WELCOME_MS = 4000;   // the whole welcome, in and out: then the ticker moves on from where it stopped
export const LEAVE_MS = 500;      // its last half second: the words give the strip back
export const SETTLE_MS = 1600;    // the page is drawn and still for this long first (and the shop's own first-visit
                                  // window, due 1.5 s after the shop opens, is already up: the welcome waits for it)
export const ENOUGH_MS = 2000;    // cut short by a window before this, it plays again once the window closes
export const NEW_FOR_MS = 30 * 60 * 1000; // an account made in the last 30 minutes: "Welcome", not "Welcome back"

// Never during a payment: the cart and its checkout, the way back from paying by card, an invoice (it takes the card).
// Windows are watched by the line itself: a piece's window, the cart drawer, a sign-in, any dialog.
export const NOT_ON = ["cart", "card-return", "invoice"];

// A name as stored, trimmed (and its inner spaces single). All lowercase: each word capitalised ("maria lopez" ->
// "Maria Lopez"); any capital in it and it is kept exactly as typed. Something with an @ in it is an email typed as a
// name: never shown.
export function welcomeName(raw) {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!name || name.includes("@")) return "";
  if (name !== name.toLowerCase()) return name;
  return name.replace(/(^|[\s-])(\p{L})/gu, (all, before, letter) => before + letter.toUpperCase());
}

// Who is welcomed, or null: { key, name, go, isNew }. key: theirs alone, from their account's id (never the email) ·
// go: where a tap on the line takes them (their own room) · isNew: the account was just made. The Admin (admin: true,
// signed in to Admin in this browser or with the shop's own account) is never welcomed.
export function whoIsWelcomed({ user = null, client = null, admin = false, now = Date.now() } = {}) {
  if (admin) return null;
  if (user?.id) {
    const made = Date.parse(user.created_at || "");
    return {
      key: `u-${user.id}`,
      name: welcomeName(user.user_metadata?.name),
      go: user.user_metadata?.role === "buyer" ? "buyer-dashboard" : "collectors-room",
      isNew: made > 0 && now >= made && now - made < NEW_FOR_MS,
    };
  }
  if (client && client.id != null && String(client.id) !== "") {
    return { key: `c-${client.id}`, name: welcomeName(client.name), go: "collectors", isNew: false };
  }
  return null;
}

// "Welcome back, Maria Lopez" · "Welcome back, Maria" · "Welcome back" · just made: "Welcome, Maria Lopez".
export const welcomeWords = ({ name = "", isNew = false } = {}) => `${isNew ? "Welcome" : "Welcome back"}${name ? `, ${name}` : ""}`;

// Where the tap goes, as a screen reader hears it.
export const welcomeGoes = (go) => (go === "buyer-dashboard" ? "open My Account" : "open your Collectors Room");

// Kept for this tab only (sessionStorage): welcomed once a visit, each person.
export const welcomeKey = (who) => `fonkiart-welcomed-${who.key}`;

// May the welcome play now? page: the page shown · cartOpen: the cart drawer · covered: a window is open over the shop
// (a piece's window, a sign-in, the first-visit window, any dialog) or the menu is · away: the tab is behind another.
export const mayWelcome = ({ page, cartOpen = false, covered = false, away = false } = {}) =>
  !NOT_ON.includes(page) && !cartOpen && !covered && !away;
