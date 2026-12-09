// The Admin Add / Edit form's words and checks (src/admin/ItemForm.jsx). Pure: no screen, no network.
// Andy, 2026-12-08: "Make it more user friendly more intuitive" and "Dig deeper! Make it enjoyable easy
// seamless and intuitive! The whole process, maybe a bit more compact, and when adding categories nice
// msgs and showing it's added". What he met that night, on his phone: a new category that needed its own
// Add press before Save (one save stored the menu's "＋ New Category…" itself as the category), a refused
// category still in the menu as if saved, and failures that never said why.

// The Category menu's "＋ New category…" while it is picked. Never a category: never saved as one.
export const NEW_CAT = "__new__";

// A category name as typed, tidied: no spaces at the ends, one space between words.
export const categoryName = (typed) => String(typed ?? "").replace(/\s+/g, " ").trim();

// The shop's own category of that name in any letter case ("minis" finds "Minis"), else null.
export function findCategory(list, typed) {
  const want = categoryName(typed).toLocaleLowerCase();
  if (!want) return null;
  return (list || []).find((c) => categoryName(c).toLocaleLowerCase() === want) ?? null;
}

// Every field of a piece, in the order the form shows it, by the name the form gives it.
export const FIELDS = [
  ["images", "Photos"], ["title", "Title"], ["category", "Category"], ["price", "Price"], ["salePrice", "Sale price"],
  ["medium", "Medium"], ["dimensions", "Size"], ["description", "Description"],
  ["isNew", "New"], ["isSold", "Sold"], ["isChildren", "Children Benefit"], ["isCollectorsOnly", "Collectors only"],
  ["isEarlyAccess", "Early access"], ["stripeLink", "Stripe link"],
];
// Two values the same for the form ("950" typed is 950 saved; an unticked box is no box).
export const norm = (v) => (Array.isArray(v) ? JSON.stringify(v) : v == null || v === false ? "" : String(v));

// What she changed and has not saved, by name, in the form's order: ["Title", "Price"].
export function changedFields(base, edits) {
  const keys = Object.keys(edits || {}).filter((k) => norm(edits[k]) !== norm(base?.[k]));
  const named = FIELDS.filter(([k]) => keys.includes(k)).map(([, name]) => name);
  return [...named, ...keys.filter((k) => !FIELDS.some(([f]) => f === k))];
}
// "1 change not saved yet", "2 changes not saved yet".
export const unsavedWords = (n) => `${n} ${n === 1 ? "change" : "changes"} not saved yet`;
// "a photo", "a photo and a title", "A, B and C".
export const listWords = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

// What a new piece still needs before it can be added: "a photo", "a title".
export function stillNeeded(piece) {
  const need = [];
  if (!piece?.images?.length) need.push("a photo");
  if (!categoryName(piece?.title)) need.push("a title");
  return need;
}

const NO_NET = /failed to fetch|load failed|network ?error|networkerror|internet|offline|ERR_INTERNET|timed? ?out/i;
// Why something didn't save, in plain words, and what to do next. err: what was thrown (or the error a
// save answered with). online: the browser's own idea of it (navigator.onLine). press: the button to press.
// signedOut is set by src/lib/adminDb.js when the shop refused the sign-in and the Admin page has put a
// password box on the screen; the server's own "Admin login required" without it means no box: another tab.
export function whyNot(err, { online = true, press = "it" } = {}) {
  const said = String(err?.message || (typeof err === "string" ? err : "") || "").trim();
  if (err?.signedOut) return { kind: "signed-out", why: "your Admin sign-in has ended", next: `Sign in again in the box on the screen, then press ${press}.` };
  if (/admin (login|sign-in) (required|ended)/i.test(said)) {
    return { kind: "signed-out", why: "your Admin sign-in has ended", next: `Sign in to Admin again in another tab, then come back and press ${press}.` };
  }
  if (online === false || NO_NET.test(said) || (err?.name === "TypeError" && /fetch/i.test(said))) {
    return { kind: "offline", why: "there's no internet connection right now", next: `Check the Wi-Fi or mobile data, then press ${press}.` };
  }
  return { kind: "other", why: said ? `the shop answered “${said.replace(/[.\s]+$/, "")}”` : "the shop didn't answer", next: `Please press ${press} again.` };
}

// The words when a save didn't work: what happened, why, what to do next, and that nothing typed is lost.
// why: the reason already worked out (a new category that couldn't be added), else from err.
export function notSavedWords(err, { isNew, online, why: given } = {}) {
  const press = isNew ? "Add to gallery" : "Save changes";
  const { why, next } = given ? { why: given, next: whyNot(err, { online, press }).next } : whyNot(err, { online, press });
  return `⚠ ${isNew ? "That wasn't added to the gallery" : "That wasn't saved"}: ${why}. ${next} Everything you typed is still here.`;
}

// Where a piece is now, for the words after it is saved: "in Minis", "in the Private Collectors Room".
export const whereItIs = (piece) => (piece?.isCollectorsOnly ? "in the Private Collectors Room"
  : categoryName(piece?.category) && piece.category !== NEW_CAT ? `in ${categoryName(piece.category)}` : "in the shop");
// "✓ Saved. “Wild hibiscus flower” is in Minis." / "✓ Added to the gallery. “…” is in Minis."
export function savedWords(piece, isNew) {
  const name = `“${categoryName(piece?.title) || "Untitled"}”`;
  return `${isNew ? "✓ Added to the gallery." : "✓ Saved."} ${name} is ${whereItIs(piece)}.`;
}
// The shop's own page for a piece (App.jsx opens ?artwork=<id> on its window). None for a Collectors-only
// piece: the public shop doesn't show it.
export const shopLink = (piece) => (piece?.id == null || piece.isCollectorsOnly ? null : `/?artwork=${encodeURIComponent(piece.id)}`);

// The main button's words: what it will do, or what it just did.
export function mainWords({ isNew, saving, done, dirty }) {
  if (saving) return isNew ? "Adding…" : "Saving…";
  if (done && !dirty) return isNew ? "✓ Added" : "✓ Saved";
  return isNew ? "Add to gallery" : "Save changes";
}

// The switches, in the order the form shows them, each with what it does in the shop when it is ticked.
export const SWITCHES = [
  ["isNew", "New", "New: shows with the New Collections."],
  ["isSold", "Sold", "Sold: shows a Sold Out badge, and stays in the shop until it is deleted."],
  ["isChildren", "❤️ Children Benefit", "Children Benefit: shows the heart badge in the shop."],
  ["isCollectorsOnly", "🔑 Collectors only", "Collectors only: hidden from the public shop, shown in the Private Collectors Room."],
  ["isEarlyAccess", "Early access", "Early access: collectors see it before the public does."],
];
