// What Admin -> Artworks says about "Tell collectors" (src/admin/TellCollectors.jsx, api/_lib/newArtEmail.js).
// Offered on a piece that is new (marked New, or added in the last NEW_DAYS days), for sale, with a picture,
// and Aliana's own (the email says so): telling collectors about an old piece as new would not be true.
// The server imports this file too, so the counts Admin shows and the list it sends to are one rule.
export const NEW_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
// The shop's own day, wherever Admin is opened (as the emails say it, api/_lib/emails.js trackDay).
export const day = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
export const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;

export function isNewPiece(item, now = Date.now()) {
  if (!item || item.isSold || !item.image || item.isChildren || !/^\d{1,20}$/.test(String(item.id ?? ""))) return false;
  const added = Date.parse(item.created_at || "");
  return !!item.isNew || (Number.isFinite(added) && now - added <= NEW_DAYS * DAY);
}

// What a piece's row says once it went: "✓ Sent to 12 people on Dec 2, 2026."
export function sentWords(note) {
  if (!note?.at) return `Sending began${note?.started ? ` on ${day(note.started)}` : ""} and didn't finish. To be safe, it won't send again.`;
  return `✓ Sent to ${people(note.sent ?? 0)} on ${day(note.at)}.${note.failed ? ` ${note.failed} didn't go through.` : ""}`;
}

// ── who it goes to: Aliana picks, each time (Andy, 2026-12-09: "Aliana should be able to select A or B
// or All or etc etc !!") ─────────────────────────────────────────────
// Each group is one the shop's own records can really show, and one whose people agreed to hear from the
// shop or bought from it (the reasons, group by group: api/_lib/newArtEmail.js). Not here, on purpose:
// welcome-gift sign-ups, carts left, checkouts not finished, messages and leads typed in by hand.
// The server sends Admin one number per person (never an email): which groups they are in (bit), whether
// they like the piece's kind of art (LIKES), and whether they said no to the shop's emails (UNSUB).
export const GROUPS = [
  { key: "bought", bit: 1, label: "Bought before", how: "Paid for a piece" },
  { key: "room", bit: 2, label: "Collectors Room members", how: "Signed in to the Room, or were given its password" },
  { key: "asked", bit: 4, label: "Asked into the Collectors Room", how: "The Request Access form" },
  { key: "club", bit: 8, label: "Collectors Club", how: "Joined on the home page" },
  { key: "firstlook", bit: 16, label: "First look: everyone on the list", how: "Asked on a sold piece" },
  { key: "firstlook-same", bit: 32, label: "First look: asked on a piece of this kind", how: "Asked on a sold piece of the same category", same: true },
];
// Likes this piece's kind of art: bought one, asked for a first look on one, or has one in a saved cart.
export const LIKES = 64;
// Said no: pressed Unsubscribe on a coupon or new-art email. Never sent to; counted so Admin sees it work.
export const UNSUB = 128;
// Before Aliana has sent any: the people who joined a collectors list (Privacy: "so that you hear about new
// artwork first"). After: what she picked last time.
export const FIRST_CHOICE = { groups: ["asked", "club", "firstlook"], likes: false };

// A choice as the server keeps it: known groups only, in GROUPS order, and likes yes or no.
export function cleanChoice(choice) {
  const picked = Array.isArray(choice?.groups) ? choice.groups.map(String) : [];
  return { groups: GROUPS.map(g => g.key).filter(k => picked.includes(k)), likes: choice?.likes === true };
}

const bitsOf = (groups) => GROUPS.filter(g => groups.includes(g.key)).reduce((m, g) => m | g.bit, 0);
// Is this person in what was picked? (Unsubscribed or not: see tally.)
export function fits(mask, choice) {
  const c = cleanChoice(choice);
  return (mask & bitsOf(c.groups)) !== 0 && (!c.likes || (mask & LIKES) !== 0);
}

// The numbers Admin shows: per group (who would get it from that group alone), to (everyone picked, each
// once however many groups they are in), skipped (picked, but said no).
export function tally(masks, choice) {
  const c = cleanChoice(choice);
  const per = Object.fromEntries(GROUPS.map(g => [g.key, 0]));
  let to = 0, skipped = 0;
  for (const m of masks || []) {
    const liked = !c.likes || (m & LIKES) !== 0;
    if (liked && !(m & UNSUB)) for (const g of GROUPS) if (m & g.bit) per[g.key] += 1;
    if (!fits(m, c)) continue;
    if (m & UNSUB) skipped += 1; else to += 1;
  }
  return { per, to, skipped };
}
