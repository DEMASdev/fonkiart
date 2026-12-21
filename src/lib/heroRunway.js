// The Home page's runway (Andy, 2026-12-21: "we need to make that area more fun maybe the art sliding , something
// nice elegant fashion styles"). The window's pieces glide across the band in one slow, unbroken line, the way a fashion
// house shows its lookbook reel. It replaced the window's one-frame-at-a-time turning (12-10); what he ruled then stays:
// the pieces are the window's own (src/lib/heroShow.js), it rests under the mouse, a finger or the keyboard (12-08,
// "stops when mouse over it"), a piece opens its own window, and the shop's one Animations switch stops it.
// Pure: no clock, no screen. The card (src/components/HeroRunway.jsx) keeps the time and measures the line.
//   - The line: the window's pieces, at most RUNWAY_MAX, in this visit's order. Four or more for sale: it glides.
//     Fewer, nothing for sale, or Animations off: the three still pieces, as the window has always hung.
//   - Seamless: the line is drawn again before and after itself, and the band moves along it by `m`, wrapped by
//     exactly one line's measured width, so the loop's last step and its first look the same.
import { HERO_COUNT } from "./heroSlides.js";

export const RUNWAY_MAX = 10;              // pieces in the line, at most
export const RUNWAY_MIN = HERO_COUNT + 1;  // fewer than this: the still window
export const RUNWAY_CROSS_S = 32;          // seconds for a card to cross the band, from arriving to gone
export const RUNWAY_MIN_PX_S = 18;         // never slower than this (a phone's narrow band)
export const DRAG_PX = 6;                  // a finger or a mouse that moves less than this has tapped
export const EASE_S = 0.45;                // how softly the line slows to rest and comes back up to speed
export const FLING_S = 0.9;                // how long a thrown line takes to settle back to its own pace
export const MAX_FLING_PX_S = 1600;

// { pieces, glides }: the line, and whether it moves. show = heroShow(items, seed).
export function heroRunway(show, motion = true) {
  const pieces = (Array.isArray(show?.pieces) ? show.pieces : []).slice(0, RUNWAY_MAX);
  return { pieces, glides: !!motion && !!show?.turns && pieces.length >= RUNWAY_MIN };
}

// The line's pace in px a second: a card arrives at the right edge and is gone at the left in RUNWAY_CROSS_S.
export function runwaySpeed(bandW, cardW) {
  const w = Math.max(0, Number(bandW) || 0) + Math.max(0, Number(cardW) || 0);
  return Math.max(RUNWAY_MIN_PX_S, w / RUNWAY_CROSS_S);
}

// Where along the line, wrapped into [0, L).
export function wrap(m, L) {
  if (!(L > 0)) return 0;
  const r = m % L;
  return r < 0 ? r + L : r;
}

// How many copies of the line follow the real one, so the band is always full, wherever in [-L, 2L) it stands.
export function copiesAfter(bandW, L) {
  if (!(L > 0)) return 1;
  return 1 + Math.max(1, Math.ceil((Number(bandW) || 0) / L));
}

// The card nearest the band's middle: centres = each card's middle along the line (px from the line's start),
// m = where the band stands. The band's middle sits at m + bandW / 2 along the line, round the loop.
export function nearestCard(centres, L, m, bandW) {
  if (!Array.isArray(centres) || !centres.length || !(L > 0)) return -1;
  const at = wrap(m + bandW / 2, L);
  let best = -1, gap = Infinity;
  centres.forEach((c, i) => {
    const d = Math.abs(wrap(c - at + L / 2, L) - L / 2);
    if (d < gap) { gap = d; best = i; }
  });
  return best;
}

// The keyboard on a card: where the band must stand to hold that card in its middle (m may go below 0: the copy
// drawn before the line is there for it).
export const focusPlace = (centre, bandW) => centre - bandW / 2;

// m, m - L or m + L (the same picture on the screen, the line being drawn again either side): the one nearest `to`,
// so the band glides the short way to a card.
export function nearestTurn(m, to, L) {
  if (!(L > 0)) return m;
  return [m - L, m, m + L].reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
}

// A pace easing toward `target` over dt seconds, softly (no jolt when it rests or wakes).
export function easeTo(v, target, dt, tau = EASE_S) {
  if (!(dt > 0)) return v;
  return v + (target - v) * (1 - Math.exp(-dt / tau));
}

// A press that moved: a drag (the line follows it), never a tap. Sideways more than DRAG_PX, and more sideways than up.
export const isDrag = (dx, dy) => Math.abs(dx) > DRAG_PX && Math.abs(dx) > Math.abs(dy);

// A throw's pace, in the line's own direction (m grows as the line moves left), held to a sane top.
export const flingPace = (pxPerS) => Math.max(-MAX_FLING_PX_S, Math.min(MAX_FLING_PX_S, -(Number(pxPerS) || 0)));
