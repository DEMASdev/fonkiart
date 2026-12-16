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
// Made smarter (Andy, 2026-12-16: "the picture reading should be smarter!!"), measured on 28 made-up pictures and kept
// only where the score rose (tests/fixtures/picture-reading/):
//   isPhoto(rgba, width, height) -> true for a photo (paper, a box, a table), false for a screenshot, which is mostly one
//                                  exact background colour and is read exactly as before.
//   evenLight(rgba, width, height) -> each pixel set against the paper around it: a shadow, the light falling across a
//                                  note, a strip of tape or a busy table go white, and the ink stays dark.
//   wordsRead(blocks)           -> { text, doubts } from what the reader saw, line by line: the lines it was nearly
//                                  blind on (a barcode, the weave of a basket) left out, and the words it was least
//                                  sure of, so the form can say which boxes to check first.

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

// The handwriting reader (src/lib/aiReader.js): a photo is made at most AI_EDGE px on its long side before it goes to
// Claude, Anthropic's AI (1568 px is the size Anthropic recommends; larger costs more and reads no better), and never
// grown. Its cost in tokens is Anthropic's own count for a picture: one token for each 28 x 28 px square.
export const AI_EDGE = 1568;
export function aiPlan({ width, height }) {
  const w = Math.max(1, Number(width) || 1), h = Math.max(1, Number(height) || 1);
  const scale = Math.min(1, AI_EDGE / Math.max(w, h));
  const out = { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
  return { ...out, tokens: Math.ceil(out.width / 28) * Math.ceil(out.height / 28) };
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

// A screenshot is mostly one exact background (measured: 55% to 98% of it); a photo never is (6% to 33%, the highest a
// made-up scene with a flat painted table). Colours are compared in steps of 8, from up to ~40,000 pixels.
export const FLAT = 0.45;
export function flatShare(rgba, width, height) {
  const w = Math.max(1, width | 0), h = Math.max(1, height | 0);
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 40000)));
  const count = new Map();
  let n = 0, most = 0;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      const k = ((rgba[i] >> 3) << 10) | ((rgba[i + 1] >> 3) << 5) | (rgba[i + 2] >> 3);
      const c = (count.get(k) || 0) + 1;
      count.set(k, c); if (c > most) most = c; n += 1;
    }
  }
  return n ? most / n : 1;
}
export const isPhoto = (rgba, width, height) => flatShare(rgba, width, height) < FLAT;

// The paper around each pixel is the brightest thing near it (a window about 3% of the picture across, wider than any
// pen stroke), smoothed. Ink at a fifth of the paper's light or less is black; at 55% or more it is white.
const INK = 0.2, PAPER = 0.55;
export function evenLight(rgba, width, height) {
  const w = width | 0, h = height | 0;
  if (w < 2 || h < 2) return rgba;
  const B = Math.max(8, Math.round(Math.min(w, h) / 90));
  const bw = Math.ceil(w / B), bh = Math.ceil(h / B);
  const lum = new Uint8ClampedArray(w * h);
  const most = new Float32Array(bw * bh);
  for (let y = 0; y < h; y++) {
    const by = ((y / B) | 0) * bw;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = grey(rgba[i], rgba[i + 1], rgba[i + 2]);
      lum[y * w + x] = l;
      const b = by + ((x / B) | 0);
      if (l > most[b]) most[b] = l;
    }
  }
  const around = (src, pick) => {
    const out = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        let a = 0, c = 0;
        for (let j = -1; j <= 1; j++) {
          for (let k = -1; k <= 1; k++) {
            const yy = y + j, xx = x + k;
            if (yy < 0 || yy >= bh || xx < 0 || xx >= bw) continue;
            const v = src[yy * bw + xx];
            if (pick === "max") { if (v > a) a = v; } else { a += v; c += 1; }
          }
        }
        out[y * bw + x] = pick === "max" ? a : a / c;
      }
    }
    return out;
  };
  const paper = around(around(most, "max"), "mean");
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, y / B - 0.5)), y0 = fy | 0, y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, x / B - 0.5)), x0 = fx | 0, x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
      const g = (paper[y0 * bw + x0] * (1 - tx) + paper[y0 * bw + x1] * tx) * (1 - ty) + (paper[y1 * bw + x0] * (1 - tx) + paper[y1 * bw + x1] * tx) * ty;
      const r = lum[y * w + x] / Math.max(g, 1);
      const v = 255 * Math.min(1, Math.max(0, (r - INK) / (PAPER - INK)));
      const i = (y * w + x) * 4;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = v; rgba[i + 3] = 255;
    }
  }
  return rgba;
}

// What the reader saw (tesseract.js "blocks": blocks -> paragraphs -> lines -> words, each with a confidence 0-100),
// as text, one line each, a blank line between paragraphs. A line it was nearly blind on (under BLIND: the stripes of
// a barcode, the weave of a basket, a smudge read as "NNUU") is left out; a word under DOUBT is kept and named.
export const BLIND = 30, DOUBT = 70;
export function wordsRead(blocks) {
  const out = [], doubts = [];
  for (const block of blocks || []) {
    for (const para of block?.paragraphs || []) {
      const kept = [];
      for (const line of para?.lines || []) {
        const text = String(line?.text || "").replace(/\s+$/, "");
        if (!text.trim() || Number(line?.confidence) < BLIND) continue;
        kept.push(text);
        for (const w of line?.words || []) {
          const t = String(w?.text || "").trim();
          if (t && /[\p{L}\d]/u.test(t) && Number(w?.confidence) < DOUBT) doubts.push(t);
        }
      }
      if (kept.length) out.push(kept.join("\n"));
    }
  }
  return { text: out.join("\n\n"), doubts };
}
