// The Home page's window as a slow gallery turn (Andy, 2026-12-10: "also i would like those 3 pictures flipping
// throught what's available ... the ones in the home page , some nice elegant slides"). Pure: which pieces hang in
// the window, and which three are on the wall after a number of turns. No clock and no Math.random here; the page
// keeps the time and the pause (src/pages/HomePage.jsx), tests/homeSlides.test.js holds the rules.
//   - The pieces: every piece for sale with a picture (the shop's own rule, src/lib/byCollection.js), in this
//     visit's order (src/lib/heroSlides.js). None for sale: the sold art, three, still, as the window has always
//     done (Andy, 2026-12-02: "we need the art to be shown either way !"). A Collectors-only piece never hangs here,
//     as everywhere else in the open shop.
//   - The turning: one frame at a time, the left, then the right, then the middle, each taking the next piece that
//     is not on the wall and letting its own go to the back of the line. So no piece hangs twice at once, every
//     piece for sale comes round, and each frame keeps its piece for three turns. Three or fewer for sale: they all
//     hang and nothing turns, since there is nothing to turn to.
import { heroSlides, HERO_COUNT } from "./heroSlides.js";
import { forSale } from "./byCollection.js";

// The frames in the order they turn: 0 the left, 2 the right, 1 the middle (src/index.css, .hero-panel:nth-child).
export const HERO_TURN_ORDER = [0, 2, 1];
// One frame turns every STEP; its new piece comes in over FADE (the same 1.6s as the sheet's .hero-panel img.is-in).
export const HERO_STEP_MS = 3500;

// { pieces: the window's pieces in this visit's order, turns: whether there is anything to turn to, forSale }.
export function heroShow(items, seed) {
  const shown = (Array.isArray(items) ? items : []).filter((item) => item && item.image && !item.isCollectorsOnly);
  const open = shown.filter(forSale);
  if (open.length === 0) return { pieces: heroSlides(shown, seed), turns: false, forSale: false };
  return { pieces: heroSlides(open, seed, open.length), turns: open.length > HERO_COUNT, forSale: true };
}

const turnOf = (step) => Math.max(0, Math.floor(Number(step) || 0));

// The pieces on the wall after `step` turns, by frame (0 left, 1 middle, 2 right). The k-th frame to turn holds the
// newest piece whose place in the line is k apart by threes: after s turns the wall holds the line's s-th, (s+1)-th
// and (s+2)-th pieces (round the line), three different pieces whenever there are four or more.
export function heroFrames(pieces, step = 0) {
  const list = Array.isArray(pieces) ? pieces : [];
  const n = list.length;
  if (n <= HERO_COUNT) return list.slice(0, HERO_COUNT);
  const s = turnOf(step);
  const out = [];
  HERO_TURN_ORDER.forEach((frame, k) => { out[frame] = list[(s + (((k - s) % 3) + 3) % 3) % n]; });
  return out;
}

// The turn after `step` turns: the frame that turns, the piece that comes in and the piece it lets go.
// null when nothing turns.
export function heroTurn(pieces, step = 0) {
  const list = Array.isArray(pieces) ? pieces : [];
  const n = list.length;
  if (n <= HERO_COUNT) return null;
  const s = turnOf(step);
  return { frame: HERO_TURN_ORDER[s % 3], coming: list[(s + HERO_COUNT) % n], going: list[s % n] };
}
