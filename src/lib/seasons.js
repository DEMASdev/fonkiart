// The shop dressed for the season (the owner, 2026-12-09: "Also i want to add seasonal feelings.... Put aome Xmas snow
// and gifts falling / New year,St Patrick, easter, etc etc / V1 for now will be official"). Something light falls
// across the shop for each holiday, by the buyer's own calendar: soft snow and a few gifts at Christmas, gold for the
// New Year, hearts for Valentine's. This file is the rule only (which season, when, where); the drawing is
// src/lib/seasonSky.js, loaded only when a season is showing; the layer on the page is
// src/components/SeasonalLayer.jsx; Aliana's switches are Admin -> Settings -> Seasons (src/admin/SeasonsSettings.jsx),
// kept by the server (api/_lib/seasons.js). With nothing saved there, every season is on.

// Each season, in the year's order from December. when: its dates in plain words, as Admin shows them.
export const SEASONS = [
  { key: "christmas", name: "Christmas", when: "December 1 to 26", what: "Soft snow, with a few pink and gold gifts" },
  { key: "newyear", name: "New Year", when: "December 27 to January 2", what: "Fine gold sparkles and confetti" },
  { key: "valentines", name: "Valentine's Day", when: "February 1 to 14", what: "Small pink hearts" },
  { key: "stpatricks", name: "St Patrick's Day", when: "March 10 to 17", what: "Small gold shamrocks" },
  { key: "easter", name: "Easter", when: "The 10 days up to Easter Sunday", what: "Small eggs in pink, gold and soft lilac", moves: true },
  { key: "mothers", name: "Mother's Day", when: "The 7 days up to the second Sunday of May", what: "Soft pink petals", moves: true },
  { key: "july4", name: "Fourth of July", when: "July 1 to 4", what: "Small stars in white, gold and soft red" },
  { key: "halloween", name: "Halloween", when: "October 24 to 31", what: "A few tiny bats and amber leaves" },
  { key: "thanksgiving", name: "Thanksgiving", when: "The 7 days up to the fourth Thursday of November", what: "Amber and gold leaves", moves: true },
];
export const SEASON_KEYS = SEASONS.map((s) => s.key);

// Where it falls: the gallery's rooms. Everywhere else it never shows: the cart and its checkout, the payment and
// the invoice, an account, the Collectors Room, Admin. A window open over a shown page hides it too: the piece's
// window (its picture whole and pure) and the cart drawer.
export const SHOWN_ON = ["home", "catalog", "artprints", "collections", "new", "about", "contact"];
export const STAYS_HIDDEN = [
  "cart", "checkout", "card-return", "invoice", "conversation", "unsubscribe",
  "buyer-dashboard", "collectors", "collectors-room", "admin",
  "piece-window", "cart-drawer",
];

// How many fall: about 35 on a phone (under 768 wide), 70 on a computer; the larger gift-type pieces are at most
// 15% of them.
export const GIFT_SHARE = 0.15;
export const particleCount = (width) => (width < 768 ? 35 : 70);
export const giftCount = (total) => Math.floor(total * GIFT_SHARE);

// ── the calendar ─────────────────────────────────────────────────────
// A day as a whole number (days since 1970-01-01), from a year, month (1-12) and day. Counted in UTC so a clock
// change never moves a day.
export const dayNo = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 864e5);
const dayOf = (n) => { const t = new Date(n * 864e5); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
const weekday = (n) => (((n + 4) % 7) + 7) % 7; // 0 Sunday … 6 Saturday (1970-01-01 was a Thursday)
// The nth weekday of a month (wd: 0 Sunday … 6 Saturday), as a day number.
export function nthWeekday(y, m, wd, n) {
  const first = dayNo(y, m, 1);
  return first + ((wd - weekday(first) + 7) % 7) + 7 * (n - 1);
}
// Easter Sunday of a year (the Gregorian rule, Meeus/Jones/Butcher), as a day number.
export function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return dayNo(y, Math.floor(n / 31), (n % 31) + 1);
}
export const mothersDay = (y) => nthWeekday(y, 5, 0, 2); // the second Sunday of May
export const thanksgiving = (y) => nthWeekday(y, 11, 4, 4); // the fourth Thursday of November

// Each season's window for one year: { key, start, end, day } as day numbers (day: the holiday itself). The New
// Year of year y starts on December 27 of the year before.
export function windowsOf(y) {
  const fixed = (key, m1, d1, m2, d2, m, d, y1 = y) => ({ key, start: dayNo(y1, m1, d1), end: dayNo(y, m2, d2), day: dayNo(y, m, d) });
  const upTo = (key, day, days) => ({ key, start: day - (days - 1), end: day, day });
  return [
    fixed("christmas", 12, 1, 12, 26, 12, 25),
    fixed("newyear", 12, 27, 1, 2, 1, 1, y - 1),
    fixed("valentines", 2, 1, 2, 14, 2, 14),
    fixed("stpatricks", 3, 10, 3, 17, 3, 17),
    upTo("easter", easterSunday(y), 10),
    upTo("mothers", mothersDay(y), 7),
    fixed("july4", 7, 1, 7, 4, 7, 4),
    fixed("halloween", 10, 24, 10, 31, 10, 31),
    upTo("thanksgiving", thanksgiving(y), 7),
  ];
}
// The buyer's own date, as a day number.
export const today = (date = new Date()) => dayNo(date.getFullYear(), date.getMonth() + 1, date.getDate());

// Aliana's switches, cleaned: { on: the master switch, off: the seasons she switched off }. Nothing saved: all on.
export function cleanSeasons(saved) {
  const s = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  const off = Array.isArray(s.off) ? SEASON_KEYS.filter((k) => s.off.includes(k)) : [];
  return { on: s.on !== false, off };
}
export const ALL_ON = Object.freeze({ on: true, off: Object.freeze([]) });

// The season the shop wears on a date, or null. Only the seasons switched on count; when two of them overlap
// (St Patrick's and an early Easter), the nearer holiday wins, and on a tie the one still to come.
export function seasonFor(date = new Date(), settings = ALL_ON) {
  const s = cleanSeasons(settings);
  if (!s.on) return null;
  const n = today(date), y = date.getFullYear();
  const hits = [y - 1, y, y + 1].flatMap(windowsOf).filter((w) => w.start <= n && n <= w.end && !s.off.includes(w.key));
  hits.sort((a, b) => Math.abs(a.day - n) - Math.abs(b.day - n) || (b.day >= n) - (a.day >= n));
  return hits[0]?.key ?? null;
}

// A season's next window from a date, the one it is in now included: { start, end } as { y, m, d }.
export function nextWindow(key, date = new Date()) {
  const n = today(date), y = date.getFullYear();
  const w = [y - 1, y, y + 1, y + 2].flatMap(windowsOf).filter((x) => x.key === key && x.end >= n).sort((a, b) => a.start - b.start)[0];
  return w ? { start: dayOf(w.start), end: dayOf(w.end) } : null;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// "March 19 to 28, 2027" · "April 30 to May 6, 2027".
export function windowWords({ start, end }) {
  const from = `${MONTHS[start.m - 1]} ${start.d}`;
  const to = start.m === end.m ? `${end.d}` : `${MONTHS[end.m - 1]} ${end.d}`;
  return `${from} to ${to}, ${end.y}`;
}

// ?season=<key> previews any season, for this visit only (Admin's "Preview" opens the shop with it): what falls, and
// the welcome window's greeting (src/lib/welcomeSeason.js), nothing else. An unknown word is no preview.
export function readPreview(search = "") {
  try {
    const want = (new URLSearchParams(search).get("season") || "").trim().toLowerCase();
    return SEASON_KEYS.includes(want) ? want : null;
  } catch { return null; }
}

// What falls on this screen now, or null. page: the page shown · open: the windows open over it ("piece-window",
// "cart-drawer") · calm: a caller may still pass it, it no longer stops anything: the season falls for every buyer, Reduce Motion included
// (the owner, 2026-12-10: "bypass the reduce motion just leave it active" · "many many people are going to have the same issue just leave it on") ·
// settings: Aliana's switches (null while unknown or unreadable: nothing falls, so an Off is never overridden) ·
// preview: a season asked for by ?season=, shown whatever the date and the switches.
export function whatFalls({ page, open = [], settings = null, preview = null, date = new Date() } = {}) {
  if (!SHOWN_ON.includes(page) || STAYS_HIDDEN.includes(page)) return null;
  if (open.some((w) => STAYS_HIDDEN.includes(w))) return null;
  if (preview && SEASON_KEYS.includes(preview)) return preview;
  if (!settings) return null;
  return seasonFor(date, settings);
}

// The shop's read of the switches: asked once per visit and shared, and only when a season's dates are here. null
// when it can't be had (nothing falls); asked again the next time.
const SEASONS_URL = "/api/store?op=seasons";
let asked = null, known = null;
export const knownSeasons = () => known;
export function loadSeasons(get = (url, how) => fetch(url, how)) {
  if (known) return Promise.resolve(known);
  asked ||= Promise.resolve()
    .then(() => get(SEASONS_URL, { method: "GET", signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6000) : undefined }))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`seasons ${r.status}`))))
    .then((b) => { known = cleanSeasons(b?.seasons); return known; })
    .catch((e) => { console.warn("Seasons:", e?.message || e); asked = null; return null; });
  return asked;
}
// Admin saved a switch: the shop in this same tab follows it at once.
export function keepSeasons(settings) { known = cleanSeasons(settings); asked = null; }
