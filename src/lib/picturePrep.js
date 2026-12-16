// "From a picture" (Admin -> Orders and Clients; Andy, 2026-12-16): how a screenshot or a photo is made ready before it
// is read: large enough, and dark letters on a light page. Pure (no screen, no network): the reader
// (src/lib/readPicture.js) draws the picture on a canvas and hands its pixels here. Tested in tests/pictureIntake.test.js.
//
//   prepPlan({ width, height }) -> { scale, width, height }: a small screenshot grows, a very large photo shrinks, and
//     anything already a good size is left exactly as it is (measured 2026-12-16: even a 1% resize softens the letters
//     enough to lose the accent in "Tomás").
//   lightness(rgba)             -> 0..255, the picture's average lightness (sampled).
//   darkToLight(rgba)           -> a mostly dark picture (a phone in dark mode: white letters on black) turned into black
//                                  letters on white, in grey; a light one is left as it is. Says which.

// A screenshot narrower than SMALL (a computer's 1x capture, a cropped message) grows toward AIM, at most GROW times;
// a photo whose longer side passes MOST shrinks to it. Measured 2026-12-16: a 900-wide photo of a card read "Escazú"
// as it was and "Escazu" grown to 1600, so only a really small picture grows.
const SMALL = 800, AIM = 1600, GROW = 3, MOST = 3200;
export function prepPlan({ width, height }) {
  const w = Math.max(1, Number(width) || 1), h = Math.max(1, Number(height) || 1);
  let scale = 1;
  if (w < SMALL) scale = Math.min(GROW, AIM / w);
  if (Math.max(w, h) * scale > MOST) scale = MOST / Math.max(w, h);
  if (Math.abs(scale - 1) < 0.1) scale = 1;
  return { scale, width: Math.round(w * scale), height: Math.round(h * scale) };
}

const grey = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
// The average lightness, from up to ~40,000 pixels spread across the picture.
export function lightness(rgba) {
  const n = Math.floor(rgba.length / 4);
  if (!n) return 255;
  const step = Math.max(1, Math.floor(n / 40000));
  let sum = 0, count = 0;
  for (let i = 0; i < n; i += step) { const p = i * 4; sum += grey(rgba[p], rgba[p + 1], rgba[p + 2]); count += 1; }
  return sum / count;
}
// Below this average the page is the dark part, and the letters the light part.
export const DARK = 110;
export function darkToLight(rgba) {
  if (lightness(rgba) >= DARK) return { inverted: false };
  for (let p = 0; p < rgba.length; p += 4) {
    rgba[p] = rgba[p + 1] = rgba[p + 2] = 255 - grey(rgba[p], rgba[p + 1], rgba[p + 2]);
    rgba[p + 3] = 255;
  }
  return { inverted: true };
}
