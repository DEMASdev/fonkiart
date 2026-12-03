// Admin -> Privacy ("Find a person"), the words around what the server found (api/_lib/erasePerson.js).
// Kept here, away from the screen, so tests/erasePerson.test.js can read them.

// What happens to a place when the person is erased.
export const ACT_WORDS = {
  delete: "Will be erased",
  blank: "Kept, without name and contact",
  keep: "Kept on purpose",
};

// What the server answered, in plain text: what Admin pastes into the reply to the person who asked
// "what do you keep about me?" (the Privacy page: "We'll show you what we keep about you").
export function personText(found, today = new Date()) {
  const lines = [`What Fonkiart keeps about ${found.email} (${today.toISOString().slice(0, 10)}):`, ""];
  const withItems = (found.places || []).filter(p => p.count);
  if (!withItems.length) lines.push("Nothing.");
  for (const p of withItems) {
    lines.push(`${p.title} (${p.count}):`);
    for (const item of p.items) lines.push(`- ${item.line}`);
    lines.push("");
  }
  return lines.join("\n").trim();
}

// The places that hold something, and those checked and empty.
export const placesWithSomething = (found) => (found?.places || []).filter(p => p.count || p.error);
export const placesEmpty = (found) => (found?.places || []).filter(p => p.count === 0);
export const nothingKept = (found) => placesWithSomething(found).length === 0;
// Something the erase would change (a place to erase or to clear).
export const somethingToErase = (found) => (found?.places || []).some(p => p.act !== "keep" && (p.count || p.error));

// The erase panel's two lists: what goes now, and what stays and why.
export function erasePlan(found) {
  const goes = [], stays = [];
  for (const p of found?.places || []) {
    if (!p.count) continue;
    if (p.act === "delete") goes.push(`${p.title}: ${p.count}`);
    if (p.act === "blank") {
      goes.push(`${p.title}: their name, email, phone, street and city on ${p.count === 1 ? "it" : `all ${p.count}`}`);
      stays.push(`${p.title} (${p.count}): the piece, amount, date, how it was paid, state, ZIP, country and tracking. US tax law asks the shop to keep the record of a sale.`);
    }
    if (p.act === "keep") stays.push(`${p.title}: so the shop never emails them a coupon again. It holds a fingerprint of the email, not the email.`);
  }
  return { goes, stays };
}

// What the shop's code can't reach: done by hand, each in its own place. In order, the one most
// likely to hold something first.
export const OUTSIDE = [
  ["Gmail, the shop's inbox", "In Gmail, search their email. Tick the box to select them all, then Delete. Open Trash and press Empty Trash now (otherwise Gmail keeps them 30 more days). The sale itself stays in Admin → Orders."],
  ["Brevo, which sends the shop's emails", "In Brevo, open Contacts and search their email. If they are there: the ⋯ menu, then Delete permanently."],
  ["Stripe, if they paid or started paying by card", "Nothing to delete: Stripe keeps card payments by law. If they ask for Stripe's copy too: in Stripe, Payments, search their email, and ask Stripe Support to redact those payments."],
  ["Nothing to do", "Vercel's logs are gone within an hour, the email forwarder's (ImprovMX) within 7 days, and any database backup within 7 days."],
  ["Tell them", "Reply to their email: what was erased, and that a sale's record stays for taxes."],
];
