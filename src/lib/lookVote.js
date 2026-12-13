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

// The result, once voting has closed and the winner is drawn (api/_lib/lookVoteResult.js; Admin -> Settings -> Vote &
// Giveaway, "Send the result"): one email to the winner, one to each voter who asked to hear which look wins.
// The winning look: the most confirmed votes, and its share of them, rounded. level: every look with that many, so a
// tie has no single look to announce (look: null). null when there are no votes.
export function winningLook(votes) {
  const n = (l) => Math.max(0, Math.floor(Number(votes?.[l]) || 0));
  const total = VOTE_LOOKS.reduce((s, l) => s + n(l), 0);
  if (!total) return null;
  const top = Math.max(...VOTE_LOOKS.map(n));
  const level = VOTE_LOOKS.filter((l) => n(l) === top);
  return { look: level.length === 1 ? level[0] : null, level, share: Math.round((top / total) * 100), votes: top, total };
}

// The winner, as the result email names them: their first name and the first letter of their last, nothing more
// ("maria gonzalez" -> "Maria G."). One word: that word alone. "" when nothing usable was given.
export function publicName(name) {
  const words = String(name ?? "").normalize("NFC").replace(/[^\p{L}\p{M}'’.-]+/gu, " ").split(" ")
    .map((w) => w.replace(/^[.'’-]+|[.'’-]+$/g, "")).filter((w) => /\p{L}/u.test(w));
  if (!words.length) return "";
  const up = (s) => s.toLocaleUpperCase("en-US");
  const first = [...words[0]].slice(0, 24).join("");
  const name1 = up(first.charAt(0)) + first.slice(1);
  return words.length > 1 ? `${name1} ${up([...words[words.length - 1]][0])}.` : name1;
}

export const RESULT_WAITS_CLOSE = `The result goes once voting closes, ${CLOSES_WORDS}, and the winner is drawn.`;
export const RESULT_WAITS_DRAW = "Draw the winner first: the result goes after the draw.";
