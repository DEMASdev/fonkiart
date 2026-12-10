// "Get first look at Aliana's next piece" on a sold piece (Andy, 2026-12-02, "120bm build it", to: next to
// "Sold Out", one elegant line plus an email box; those people get the new-art email, with an Unsubscribe
// link in every one). The words, and two small things the card and the piece's window share
// (src/components/FirstLook.jsx). The server keeps them as Leads with source "first-look"
// (api/_lib/storeOps.js "first-look", api/_lib/newArtEmail.js DOORS).
// The card's one pink line: "Sold" and the first look joined (the owner, 2026-12-09), so the caption stays
// short and the collection's plaque sits in the shade under the art. One line on a 375px phone at 16px.
export const FIRST_LOOK_LINE = "Sold · First look at Aliana's next piece";
// In the piece's window, under "This piece has found its home": the sold piece turns into an invitation
// (Andy, 2026-12-09: "things should work, sale, be beautiful attractive").
export const FIRST_LOOK_INVITE = "Be the first to see Aliana's next original.";
export const FIRST_LOOK_CONSENT = "An email when a new piece is ready. Unsubscribe anytime.";
export const FIRST_LOOK_THANKS = "Thank you. You're on the list: Aliana's next original will reach you first.";
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // as the server's own check (storeOps.js emailField)

// The card's small link opens the piece's window (the card's own tap), and asks it to bring the box into
// view: a wish that lasts a few seconds, taken once.
const WISH_MS = 4000;
let wished = 0;
export const askFirstLook = (now = Date.now()) => { wished = now; };
export function tookFirstLook(now = Date.now()) {
  const yes = wished > 0 && now - wished <= WISH_MS;
  wished = 0;
  return yes;
}

// Signed up on this visit: every other sold piece says so too, instead of asking again.
let joined = false;
export const joinedFirstLook = () => joined;
export const markJoinedFirstLook = () => { joined = true; };
