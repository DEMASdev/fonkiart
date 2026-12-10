// The vote for the shop's look, and the Giveaway it opens (Andy, 2026-12-09: "... for a free mini baby florecita ! /
// Voting is through May 15 / Then whichever version wins stays..."; "And Giveaway yes!"; 2026-12-10: the look icon,
// "then it's when it asks you if you want to participate"). The buyer's word is always "Giveaway", never another
// (tests/lookvote.test.js reads every word the shop shows). Shared by the shop (src/components/GiveawayForm.jsx,
// src/pages/GiveawayPage.jsx) and the server (api/_lib/lookVote.js), so both read one close and one set of words.
export const VOTE_LOOKS = ["v1", "v2", "v3"];

// Voting closes May 15, 2027 at 11:59 pm Eastern (EDT, four hours behind UTC in May): open while it is before
// midnight that night. The server decides; the page only says so.
export const VOTE_CLOSES_AT = Date.parse("2027-05-16T04:00:00Z");
export const CLOSES_WORDS = "May 15, 2027, 11:59 pm ET";
export const voteOpen = (now = Date.now()) => Number(now instanceof Date ? now.getTime() : now) < VOTE_CLOSES_AT;

// The prize, in Andy's own words.
export const PRIZE = "a mini baby florecita, an original by Aliana Fonseca";
export const INVITE_WORDS = `Three looks, one gallery. Vote for your favourite and enter our Giveaway to win ${PRIZE}.`;
export const CHECK_EMAIL = "Check your email to confirm your entry.";
export const CLOSED_WORDS = "Voting has closed. Thank you for choosing a look: the winning look is coming to the gallery.";

export const lookName = (look) => String(look || "").toUpperCase();

// The link in the confirmation email: fonkiart.com/?giveaway=<token>. The server makes it (api/_lib/lookVote.js);
// App.jsx opens its page while it is in the address bar, and takes it out when the visitor leaves that page.
const PARAM = "giveaway";
const TOKEN = /^[0-9a-f]{64}\.[A-Za-z0-9_-]{43}$/;
export const giveawayLink = (site, token) => `${site}/?${PARAM}=${token}`;
export function readGiveaway(search) {
  const token = new URLSearchParams(search).get(PARAM);
  return token && TOKEN.test(token) ? token : null;
}
export function withoutGiveaway(search) {
  const q = new URLSearchParams(search);
  q.delete(PARAM);
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}
