// The size of a coupon code in an email (the welcome coupon, the ones sent from Admin -> Orders and
// Leads: api/_lib/emails.js codeBox).
// The code is on ONE line (Andy, 2026-11-01: "make it fit in 1 line plz"), in Arial bold at 31px with
// 1px between letters. Arial, not Georgia: Georgia's numbers are the old kind, some small and some
// hanging below the line, so a code was hard to read and to type. Each code gets the biggest size up to
// 31px at which it fits a 375px phone, worked out from Arial bold's own letter widths; only codes of
// many wide letters (W) come out smaller. In Georgia bold, wider, about 3 codes in 10 did (and before
// 2026-11-22 they pushed the whole email past the screen's edge).
export const CODE_PX = 31;
const SMALLEST_PX = 20;
// The code's room on a 375px phone, in px: it starts to push the email sideways a little past 274
// (measured), and 2px are kept to spare for the phone's own drawing of the letters.
const ROOM_PX = 272;
// Arial bold's width of each letter, in em, read from the font file (its hmtx table); the numbers as wide
// as Roboto bold's, the widest of the faces a phone may use instead. Anything else counts as wide as W.
const EM = {
  A: 0.7222, B: 0.7222, C: 0.7222, D: 0.7222, E: 0.667, F: 0.6108, G: 0.7778, H: 0.7222, I: 0.2778,
  J: 0.5562, K: 0.7222, L: 0.6108, M: 0.876, N: 0.7222, O: 0.7778, P: 0.667, Q: 0.7778, R: 0.7222,
  S: 0.667, T: 0.6108, U: 0.7222, V: 0.667, W: 0.9438, X: 0.667, Y: 0.667, Z: 0.6108,
  0: 0.576, 1: 0.576, 2: 0.576, 3: 0.576, 4: 0.576, 5: 0.576, 6: 0.576, 7: 0.576, 8: 0.576,
  9: 0.576, "-": 0.4,
};
const WIDEST = EM.W;

// The code's size in px. Anything but letters, digits and dashes (a template's placeholder, like
// Supabase's "{{ .Token }}", filled later with a short code) keeps 31px.
export function codePx(code) {
  const s = String(code ?? "");
  if (!/^[A-Za-z0-9-]+$/.test(s)) return CODE_PX;
  const em = [...s.toUpperCase()].reduce((sum, ch) => sum + (EM[ch] ?? WIDEST), 0);
  return Math.max(SMALLEST_PX, Math.min(CODE_PX, Math.floor((ROOM_PX - s.length) / em)));
}
