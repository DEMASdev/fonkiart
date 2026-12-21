// The welcome window dressed for the season (Andy, 2026-12-21: "when entering the site and the welcome pop up comes
// out the background should be the site blurred white ... not a gray background , and should have automatically the
// festive / in this case time xmas"). This file is the rule only: which season the window wears, the greeting it
// says, and which pieces it shows first. The window is src/components/WelcomeModal.jsx, wired in App.jsx; behind it
// the shop stays in view, frosted white (src/index.css, .welcome-frost), and the season's own falling layer
// (src/components/SeasonalLayer.jsx) drifts over that frost and under the card while it is open.
// Pure, but for welcomeSeason, which may ask the shop's server once (the same one read the falling layer makes).
import { seasonFor, readPreview, loadSeasons, ALL_ON } from "./seasons.js";

// One line each, in the gallery's voice: no emoji; the stylesheet sets it in capitals.
export const GREETINGS = Object.freeze({
  christmas: "Merry Christmas",
  newyear: "Happy New Year",
  valentines: "Happy Valentine's Day",
  stpatricks: "Happy St Patrick's Day",
  easter: "Happy Easter",
  mothers: "Happy Mother's Day",
  july4: "Happy Fourth of July",
  halloween: "Happy Halloween",
  thanksgiving: "Happy Thanksgiving",
});
export const greetingFor = (key) => (typeof key === "string" && Object.hasOwn(GREETINGS, key) ? GREETINGS[key] : null);

// The words that make a collection the season's own, matched at the start of a word in its name, any case:
// "Christmas ornaments", "Holiday Minis" and "Navidad" at Christmas.
export const SEASON_WORDS = Object.freeze({
  christmas: ["christmas", "xmas", "holiday", "noel", "navidad"],
  newyear: ["new year"],
  valentines: ["valentine"],
  stpatricks: ["patrick", "shamrock"],
  easter: ["easter"],
  mothers: ["mother"],
  july4: ["july", "independence"],
  halloween: ["halloween"],
  thanksgiving: ["thanksgiving"],
});
const wordsOf = (key) => {
  const words = typeof key === "string" && Object.hasOwn(SEASON_WORDS, key) ? SEASON_WORDS[key] : null;
  return words ? new RegExp(`\\b(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")).join("|")})`, "i") : null;
};
export const isSeasonsOwn = (key, collection) => !!wordsOf(key)?.test(String(collection ?? ""));

// The shop's pieces with the season's own collection first, each group in the order it came in (the window then
// still puts the pieces for sale before the sold ones). No season, or nothing of its own: the same list, untouched.
export function seasonFirst(items, key) {
  const list = Array.isArray(items) ? items : [];
  const own = list.filter((a) => isSeasonsOwn(key, a?.category));
  return own.length ? [...own, ...list.filter((a) => !own.includes(a))] : list;
}

// The season the window wears now, or null. The same rule as what falls over the shop: a ?season= preview (Admin's
// Preview) shows its own; otherwise today's season, by Aliana's switches (Admin -> Settings -> Seasons), and when they
// cannot be read, none, so an Off is never overridden. On a day with no season nothing is asked of the server.
export async function welcomeSeason({ date = new Date(), search = typeof location === "undefined" ? "" : location.search, load = loadSeasons } = {}) {
  const preview = readPreview(search);
  if (preview) return preview;
  if (!seasonFor(date, ALL_ON)) return null;
  const settings = await load();
  return settings ? seasonFor(date, settings) : null;
}
