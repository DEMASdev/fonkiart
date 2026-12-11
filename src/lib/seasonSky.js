// The season falling across the shop: drawn on ONE canvas that never takes a tap (src/components/SeasonalLayer.jsx
// decides when, src/lib/seasons.js which season). Loaded on its own, only when a season is showing, so a visit with
// none never downloads it. No library: each little thing is painted once into a small picture of its own, and every
// frame only moves those pictures, so the whole sky costs well under a millisecond a frame.
// The same engine draws the welcome in the ticker (celebrate, below; src/components/WelcomeSplash.jsx): a handful of
// pink and gold balloons rising across the screen and small gold stars twinkling round the words, for 4 seconds, then
// nothing. One painter, one loop, one way of drawing.
// The shop's own colours only: pink, gold, white and ink, with soft lilac for Easter, a soft red for the Fourth and
// amber for the autumn leaves. Never green (St Patrick's is gold: a pot of gold), never sand, cream, beige or ivory.
import { GIFT_SHARE, giftCount, particleCount } from "./seasons.js";

export const COLOURS = {
  pink: "#df88b7", blush: "#f3c6dd", gold: "#b8923f", brightGold: "#d4a847", white: "#ffffff", ink: "#1c1a18",
  lilac: "#c9b3e0", softRed: "#d46a6a", amber: "#c27a2c",
};
const C = COLOURS;
// The larger pieces (a gift box, a bat): at most GIFT_SHARE of everything that falls.
export const GIFT_KINDS = ["gift", "bat"];

// What falls for each season: [kind, colours, share]. The first line takes whatever the others leave; a gift-type
// line always takes giftCount(total), never more.
const RECIPES = {
  christmas: [["snow", [C.white, C.blush, C.white, C.blush], 1], ["gift", [C.pink, C.gold], GIFT_SHARE]],
  newyear: [["confetti", [C.pink, C.gold, C.ink, C.white], 1], ["sparkle", [C.gold, C.brightGold], 0.5]],
  valentines: [["glint", [C.pink, C.blush], 1], ["heart", [C.pink, C.blush, C.pink], 0.55]],
  stpatricks: [["glint", [C.gold, C.brightGold], 1], ["shamrock", [C.gold, C.brightGold], 0.55]],
  easter: [["glint", [C.lilac, C.blush, C.white], 1], ["egg", [C.pink, C.gold, C.lilac], 0.55]],
  mothers: [["glint", [C.pink, C.blush], 1], ["petal", [C.pink, C.blush], 0.7]],
  july4: [["glint", [C.white, C.gold], 1], ["star", [C.white, C.gold, C.softRed], 0.65]],
  halloween: [["glint", [C.amber, C.gold], 1], ["leaf", [C.amber], 0.55], ["bat", [C.ink], GIFT_SHARE]],
  thanksgiving: [["glint", [C.gold, C.amber], 1], ["leaf", [C.amber, C.gold], 0.7]],
};

// How many of each kind fall for a season: [{ kind, colours, count }], adding up to total.
export function plan(season, total) {
  const lines = RECIPES[season];
  if (!lines) return [];
  const out = lines.map(([kind, colours, share], i) => ({ kind, colours, count: i === 0 ? 0 : GIFT_KINDS.includes(kind) ? giftCount(total) : Math.round(total * share) }));
  out[0].count = Math.max(0, total - out.slice(1).reduce((n, l) => n + l.count, 0));
  return out;
}

// ── each little thing, painted once (size s in CSS pixels, centred) ──
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
// The heart's curve, tip down, about 34 wide by 29 tall, its middle at 0,0.
const HEART = Array.from({ length: 48 }, (_, i) => {
  const t = (i / 48) * Math.PI * 2;
  return [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) - 2.5];
});
function heartPath(g, k, dx = 0, dy = 0, turn = 0) {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  g.beginPath();
  HEART.forEach(([x, y], i) => { const X = dx + (x * cos - y * sin) * k, Y = dy + (x * sin + y * cos) * k; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); });
  g.closePath();
}
const soft = (g, colour, blur = 1.5) => { g.shadowColor = colour; g.shadowBlur = blur; };
const PAINT = {
  // Snow that reads on the white walls (the owner, 2026-12-10: "no snow no gifts"): white and blush, each with a
  // soft halo, gold round the white and pink round the blush. The larger ones are six-armed crystals, the small
  // ones soft round flakes.
  snow(g, s, c = C.white) {
    soft(g, c === C.white ? C.gold : C.pink, s * 0.4);
    if (s >= 8) {
      const r = s / 2, b = r * 0.36;
      g.strokeStyle = c; g.lineCap = "round"; g.lineWidth = Math.max(1.1, s * 0.1);
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a), mx = ca * r * 0.55, my = sa * r * 0.55;
        g.moveTo(0, 0); g.lineTo(ca * r, sa * r);
        for (const side of [-1, 1]) { const t = a + side * 0.75; g.moveTo(mx, my); g.lineTo(mx + Math.cos(t) * b, my + Math.sin(t) * b); }
      }
      g.stroke();
      return;
    }
    g.fillStyle = c; g.beginPath(); g.arc(0, 0, s * 0.42, 0, Math.PI * 2); g.fill();
  },
  glint(g, s, c) {
    soft(g, c === C.white ? "rgba(28,26,24,.3)" : c, s * 0.5);
    g.fillStyle = c; g.beginPath(); g.arc(0, 0, s * 0.32, 0, Math.PI * 2); g.fill();
  },
  // A little wrapped box: pink or gold, a white ribbon both ways and a bow on top.
  gift(g, s, c) {
    const w = s * 0.8, h = s * 0.66, top = -h / 2 + s * 0.1;
    soft(g, "rgba(28,26,24,.25)", s * 0.12);
    g.fillStyle = c; g.beginPath(); if (g.roundRect) g.roundRect(-w / 2, top, w, h, s * 0.08); else g.rect(-w / 2, top, w, h); g.fill();
    g.shadowBlur = 0;
    g.fillStyle = "rgba(255,255,255,.92)";
    g.fillRect(-s * 0.07, top, s * 0.14, h); g.fillRect(-w / 2, top + h * 0.36, w, s * 0.12);
    g.strokeStyle = "rgba(255,255,255,.92)"; g.lineWidth = s * 0.08;
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(side * s * 0.13, top - s * 0.07, s * 0.13, s * 0.08, side * 0.5, 0, Math.PI * 2); g.stroke(); }
  },
  // A four-point gold sparkle.
  sparkle(g, s, c) {
    soft(g, c, s * 0.3);
    const r = s / 2, n = r * 0.2;
    g.fillStyle = c; g.beginPath();
    g.moveTo(0, -r); g.lineTo(n, -n); g.lineTo(r, 0); g.lineTo(n, n); g.lineTo(0, r); g.lineTo(-n, n); g.lineTo(-r, 0); g.lineTo(-n, -n); g.closePath(); g.fill();
  },
  confetti(g, s, c) {
    if (c === C.white) soft(g, "rgba(28,26,24,.3)", 1.2);
    g.fillStyle = c; g.fillRect(-s * 0.18, -s * 0.42, s * 0.36, s * 0.84);
  },
  heart(g, s, c) { soft(g, "rgba(28,26,24,.18)", s * 0.12); g.fillStyle = c; heartPath(g, s / 34); g.fill(); },
  // Three gold heart leaves round a little stem: St Patrick's as a pot of gold.
  shamrock(g, s, c) {
    soft(g, "rgba(28,26,24,.2)", s * 0.1);
    g.fillStyle = c;
    const k = s / 66;
    for (const turn of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
      heartPath(g, k, Math.sin(turn) * 16 * k * 1.15, -Math.cos(turn) * 16 * k * 1.15, turn);
      g.fill();
    }
    g.strokeStyle = c; g.lineWidth = Math.max(1, s * 0.07); g.lineCap = "round";
    g.beginPath(); g.moveTo(0, s * 0.05); g.quadraticCurveTo(s * 0.06, s * 0.3, s * 0.2, s * 0.44); g.stroke();
  },
  // An egg, a little narrower at the top, with a white band.
  egg(g, s, c) {
    const rx = s * 0.34, up = s * 0.5, down = s * 0.4;
    const path = () => { g.beginPath(); g.ellipse(0, 0, rx, up, 0, Math.PI, Math.PI * 2); g.ellipse(0, 0, rx, down, 0, 0, Math.PI); g.closePath(); };
    soft(g, "rgba(28,26,24,.2)", s * 0.1);
    g.fillStyle = c; path(); g.fill();
    g.shadowBlur = 0; g.save(); path(); g.clip();
    g.fillStyle = "rgba(255,255,255,.85)"; g.fillRect(-rx, -s * 0.06, rx * 2, s * 0.1);
    g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(-rx, s * 0.1, rx * 2, s * 0.04);
    g.restore();
  },
  petal(g, s, c) {
    const grad = g.createLinearGradient(0, -s / 2, 0, s / 2);
    grad.addColorStop(0, c); grad.addColorStop(1, C.blush);
    soft(g, "rgba(28,26,24,.15)", s * 0.1);
    g.fillStyle = grad; g.beginPath();
    g.moveTo(0, -s / 2); g.bezierCurveTo(s * 0.42, -s * 0.22, s * 0.3, s * 0.4, 0, s / 2); g.bezierCurveTo(-s * 0.3, s * 0.4, -s * 0.42, -s * 0.22, 0, -s / 2);
    g.fill();
  },
  star(g, s, c) {
    soft(g, c === C.white ? "rgba(28,26,24,.35)" : "rgba(28,26,24,.18)", s * 0.12);
    const r = s / 2, n = r * 0.45;
    g.fillStyle = c; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? n : r; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
    g.closePath(); g.fill();
  },
  // A pointed autumn leaf with its vein.
  leaf(g, s, c) {
    soft(g, "rgba(28,26,24,.18)", s * 0.1);
    g.fillStyle = c; g.beginPath();
    g.moveTo(0, -s / 2); g.quadraticCurveTo(s * 0.4, -s * 0.05, 0, s * 0.4); g.quadraticCurveTo(-s * 0.4, -s * 0.05, 0, -s / 2); g.fill();
    g.shadowBlur = 0; g.strokeStyle = "rgba(28,26,24,.35)"; g.lineWidth = Math.max(0.6, s * 0.045);
    g.beginPath(); g.moveTo(0, -s * 0.42); g.lineTo(0, s * 0.5); g.stroke();
  },
  // A tiny ink bat, wings open.
  bat(g, s, c) {
    g.fillStyle = c; g.beginPath();
    for (const side of [1, -1]) {
      g.moveTo(0, -s * 0.06);
      g.quadraticCurveTo(side * s * 0.22, -s * 0.3, side * s * 0.5, -s * 0.12);
      g.quadraticCurveTo(side * s * 0.42, -s * 0.03, side * s * 0.38, s * 0.06);
      g.quadraticCurveTo(side * s * 0.31, -s * 0.01, side * s * 0.25, s * 0.08);
      g.quadraticCurveTo(side * s * 0.17, 0, side * s * 0.07, s * 0.12);
      g.lineTo(0, s * 0.1); g.closePath();
    }
    g.fill();
    g.beginPath(); g.ellipse(0, 0, s * 0.07, s * 0.12, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(-s * 0.06, -s * 0.08); g.lineTo(-s * 0.04, -s * 0.18); g.lineTo(-s * 0.01, -s * 0.1); g.lineTo(s * 0.01, -s * 0.1); g.lineTo(s * 0.04, -s * 0.18); g.lineTo(s * 0.06, -s * 0.08); g.fill();
  },
  // The welcome's balloon, pink or gold: a soft white shine, a little knot and a fine ink string below it.
  balloon(g, s, c) {
    const rx = s * 0.34, ry = s * 0.42, cy = -s * 0.22, foot = cy + ry;
    g.strokeStyle = "rgba(28,26,24,.38)"; g.lineWidth = Math.max(0.8, s * 0.026); g.lineCap = "round";
    g.beginPath(); g.moveTo(0, foot + s * 0.05);
    g.bezierCurveTo(s * 0.1, foot + s * 0.24, -s * 0.09, foot + s * 0.44, s * 0.03, foot + s * 0.68); g.stroke();
    soft(g, "rgba(28,26,24,.22)", s * 0.12);
    g.fillStyle = c;
    g.beginPath(); g.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(0, foot - s * 0.02); g.lineTo(-s * 0.055, foot + s * 0.06); g.lineTo(s * 0.055, foot + s * 0.06); g.closePath(); g.fill();
    g.shadowBlur = 0;
    const shine = g.createRadialGradient(-rx * 0.38, cy - ry * 0.42, 0, -rx * 0.38, cy - ry * 0.42, rx * 0.75);
    shine.addColorStop(0, "rgba(255,255,255,.72)"); shine.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = shine; g.beginPath(); g.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
  },
  // A small gold star twinkling beside the welcome: four points and a white glow, so it reads on the pink strip too.
  twinkle(g, s, c) {
    soft(g, "rgba(255,255,255,.95)", s * 0.45);
    const r = s / 2, n = r * 0.22;
    g.fillStyle = c; g.beginPath();
    g.moveTo(0, -r); g.lineTo(n, -n); g.lineTo(r, 0); g.lineTo(n, n); g.lineTo(0, r); g.lineTo(-n, n); g.lineTo(-r, 0); g.lineTo(-n, -n); g.closePath(); g.fill();
    g.shadowBlur = 0; g.fillStyle = "rgba(255,255,255,.9)";
    g.beginPath(); g.arc(0, 0, s * 0.07, 0, Math.PI * 2); g.fill();
  },
};
// How each kind falls: size (CSS px), speed (px a second), sway, spin, and how it turns.
const MOTION = {
  snow: { size: [5, 14], fall: [16, 40], sway: [8, 26], spin: 0.35, alpha: [0.85, 1] },
  glint: { size: [2.4, 4.6], fall: [14, 34], sway: [6, 18], alpha: [0.45, 0.85] },
  gift: { size: [22, 30], fall: [28, 44], sway: [10, 22], spin: 0.45, alpha: [0.92, 1] },
  sparkle: { size: [5, 9], fall: [18, 36], sway: [6, 16], spin: 0.8, twinkle: true, alpha: [0.6, 0.95] },
  confetti: { size: [6, 9], fall: [34, 58], sway: [12, 30], spin: 1.6, flip: true, alpha: [0.6, 0.9] },
  heart: { size: [8, 13], fall: [20, 38], sway: [10, 26], spin: 0.4, alpha: [0.6, 0.85] },
  shamrock: { size: [11, 15], fall: [22, 38], sway: [10, 24], spin: 0.6, alpha: [0.7, 0.9] },
  egg: { size: [9, 13], fall: [22, 38], sway: [8, 20], spin: 0.5, alpha: [0.72, 0.9] },
  petal: { size: [8, 13], fall: [18, 34], sway: [14, 34], spin: 1.0, flip: true, alpha: [0.6, 0.88] },
  star: { size: [7, 11], fall: [20, 38], sway: [8, 20], spin: 0.7, alpha: [0.7, 0.92] },
  leaf: { size: [10, 15], fall: [24, 42], sway: [16, 38], spin: 1.2, flip: true, alpha: [0.7, 0.9] },
  bat: { size: [12, 16], fall: [-6, 10], drift: [24, 48], sway: [10, 26], flap: true, alpha: [0.75, 0.9] },
};

// One painted picture per kind, colour and size (sizes kept to half pixels, so only a handful are ever made).
function sprites(dpr) {
  const made = new Map();
  return (kind, colour, size) => {
    const key = `${kind}|${colour}|${size}`;
    if (made.has(key)) return made.get(key);
    const pad = Math.ceil(size * 0.5) + 2, css = size + pad * 2;
    const el = document.createElement("canvas");
    el.width = el.height = Math.ceil(css * dpr);
    const g = el.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, (css * dpr) / 2, (css * dpr) / 2);
    PAINT[kind](g, size, colour);
    const sprite = { el, css };
    made.set(key, sprite);
    return sprite;
  };
}

// Where a picture is drawn: its middle at x,y (CSS px), turned, flipped or squashed (sx, sy), at alpha.
function put(g, look, x, y, turn, sx, sy, alpha, dpr) {
  g.globalAlpha = Math.max(0, alpha);
  const cos = Math.cos(turn) * dpr, sin = Math.sin(turn) * dpr;
  g.setTransform(cos * sx, sin * sx, -sin * sy, cos * sy, x * dpr, y * dpr);
  g.drawImage(look.el, -look.css / 2, -look.css / 2, look.css, look.css);
}

// The one loop both skies run on: the canvas kept the window's size, a frame each time the screen is drawn, resting
// while the tab is hidden. draw(now, dt, W, H) paints one frame on a clean canvas (dt in seconds, at most 1/20) and
// returns false once it has nothing left to draw. Gives { stop, W, H }: stop() ends it and lets go of everything.
function run(canvas, g, dpr, draw) {
  let W = 0, H = 0;
  const fit = () => {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  };
  fit();
  let raf = 0, last = 0, done = false;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    const more = draw(now, dt, W, H);
    g.globalAlpha = 1;
    if (more === false) stop();
  };
  const go = () => { if (!raf && !done && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const pause = () => { cancelAnimationFrame(raf); raf = 0; };
  const seen = () => (document.hidden ? pause() : go());
  let wait = 0;
  const resized = () => { clearTimeout(wait); wait = setTimeout(fit, 120); };
  document.addEventListener("visibilitychange", seen);
  window.addEventListener("resize", resized);
  function stop() {
    done = true; pause(); clearTimeout(wait);
    document.removeEventListener("visibilitychange", seen);
    window.removeEventListener("resize", resized);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
  }
  go();
  return { stop, W, H };
}

// Starts the sky on a canvas for a season. Returns stop(): it ends the drawing and lets go of everything.
export function startSky(canvas, season, { width = window.innerWidth } = {}) {
  const g = canvas.getContext("2d");
  if (!g || !RECIPES[season]) return () => {};
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sprite = sprites(dpr);
  let all = [], born = 0;
  const sky = run(canvas, g, dpr, (now, dt, W, H) => {
    born ||= now;
    const fade = Math.min(1, (now - born) / 1400); // it arrives gently
    for (const p of all) {
      p.t += dt;
      p.y += p.fall * dt;
      p.x += p.drift * dt;
      const reach = p.size * 2 + p.sway;
      if (p.y - reach > H) { p.y = -reach - rand(0, 60); p.x = rand(0, W); } // fell out: back in at the top
      else if (p.x < -reach || p.x > W + reach) { p.x = p.drift > 0 ? -reach : W + reach; p.y = rand(H * 0.05, H * 0.6); } // flew out: back in at the far side
      const x = p.x + Math.sin(p.t * p.swayRate * Math.PI + p.phase) * p.sway;
      p.turn += p.spin * dt;
      let sx = 1, sy = 1;
      if (p.flipRate) sx = Math.cos(p.t * p.flipRate);
      if (p.flap) sy = 0.55 + 0.45 * Math.abs(Math.sin(p.t * 7));
      let a = p.alpha * fade;
      if (p.twinkle) a *= 0.65 + 0.35 * Math.sin(p.t * 3 + p.phase);
      put(g, p.look, x, p.y, p.turn, sx, sy, a, dpr);
    }
  });
  const { W, H } = sky;
  const one = (kind, colours) => {
    const m = MOTION[kind];
    const size = Math.round(rand(...m.size) * 2) / 2;
    const depth = (size - m.size[0]) / (m.size[1] - m.size[0] || 1); // the larger, the nearer: a touch faster and clearer
    return {
      kind, look: sprite(kind, pick(colours), size), size,
      x: rand(0, W), y: rand(-H * 0.1, H), // the first sky is already spread over the screen
      fall: rand(...m.fall) * (0.85 + depth * 0.3), drift: m.drift ? rand(...m.drift) * (Math.random() < 0.5 ? -1 : 1) : 0,
      sway: rand(...m.sway), swayRate: rand(0.25, 0.7), phase: rand(0, Math.PI * 2),
      turn: rand(0, Math.PI * 2), spin: m.spin ? rand(-m.spin, m.spin) : 0, flipRate: m.flip ? rand(1.2, 3.2) : 0,
      alpha: rand(...m.alpha), twinkle: !!m.twinkle, flap: !!m.flap, t: rand(0, 10),
    };
  };
  const total = particleCount(width);
  all = plan(season, total).flatMap(({ kind, colours, count }) => Array.from({ length: count }, () => one(kind, colours)));
  return sky.stop;
}

// ── the welcome in the ticker (src/components/WelcomeSplash.jsx) ──────────
// A handful of balloons, pink and gold, rise from below the screen, across it and past the ticker at the top, and are
// gone; small gold stars twinkle round the words in the strip. All of it inside ms (4 seconds), never opaque, never a tap.
export const WELCOME_KINDS = { balloon: [C.pink, C.gold], twinkle: [C.gold, C.brightGold] };
export const balloonCount = (width) => (width < 768 ? 6 : 10);
export const starCount = (width) => (width < 768 ? 8 : 14);
const BALLOON_ALPHA = 0.82; // never opaque: the art shows through
const STAR_ALPHA = 1;

// What the welcome draws, before it draws it: [{ kind, colour, size, x, y, ... }]. W, H: the screen · line: the words'
// box ({ left, right, top, bottom }) · band: the strip's box · ms: how long it has · width: the screen, for how many.
export function welcomeSky({ W, H, line, band, ms = 4000, width = W }) {
  const secs = ms / 1000;
  const phone = width < 768;
  const out = [];
  const n = balloonCount(width);
  for (let i = 0; i < n; i++) {
    const size = Math.round(rand(...(phone ? [30, 38] : [36, 48])) * 2) / 2;
    const wait = rand(0, Math.min(0.9, secs * 0.25));
    const start = H + size * 1.1 + rand(0, H * 0.12);   // just under the screen, its string too
    const end = -size * 1.3;                            // past the top, string and all
    const gone = rand(secs * 0.66, secs * 0.92);        // out of sight by then, inside the welcome
    out.push({
      kind: "balloon", colour: WELCOME_KINDS.balloon[i % 2], size,
      x: ((i + 0.5) / n) * W + rand(-0.3, 0.3) * (W / n), y: start, end, wait, rise: (start - end) / (gone - wait),
      sway: rand(8, 20), swayRate: rand(1.1, 2), phase: rand(0, Math.PI * 2), alpha: BALLOON_ALPHA,
    });
  }
  // The stars: beside the words in the strip, left and right, and a few just under it; never on the words.
  const b = band || { top: 0, bottom: 38, left: 0, right: W };
  const l = line || { left: W / 2 - 120, right: W / 2 + 120, top: b.top, bottom: b.bottom };
  const zones = [
    { x: [Math.max(b.left + 8, l.left - 92), l.left - 12], y: [b.top + 8, b.bottom - 8] },
    { x: [l.right + 12, Math.min(b.right - 8, l.right + 92)], y: [b.top + 8, b.bottom - 8] },
    { x: [Math.max(b.left + 8, l.left - 40), Math.min(b.right - 8, l.right + 40)], y: [b.bottom + 6, b.bottom + 24] },
  ].filter((z) => z.x[1] - z.x[0] >= 6);
  const stars = zones.length ? starCount(width) : 0;
  for (let i = 0; i < stars; i++) {
    const z = zones[i % zones.length];
    out.push({
      kind: "twinkle", colour: WELCOME_KINDS.twinkle[i % 2], size: Math.round(rand(11, 16) * 2) / 2,
      x: rand(...z.x), y: rand(...z.y), wait: rand(0, 0.6), rate: rand(3.2, 5.5), phase: rand(0, Math.PI * 2),
      spin: rand(-0.6, 0.6), alpha: STAR_ALPHA,
    });
  }
  return out;
}

// Plays the welcome once on a canvas (the same loop and pictures as the seasons). Returns stop(); it also stops by
// itself, the canvas clean, once ms have passed.
export function celebrate(canvas, { line, band, ms = 4000, width = window.innerWidth } = {}) {
  const g = canvas.getContext("2d");
  if (!g) return () => {};
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sprite = sprites(dpr);
  const secs = ms / 1000;
  let all = [], born = 0;
  const show = run(canvas, g, dpr, (now) => {
    born ||= now;
    const t = (now - born) / 1000;
    if (t >= secs) return false;
    const close = Math.min(1, (secs - t) / 0.6); // the stars go out over the last 0.6 s
    for (const p of all) {
      const u = t - p.wait;
      if (u < 0) continue;
      if (p.kind === "balloon") {
        const y = p.y - p.rise * u;
        if (y < p.end) continue;
        const swing = Math.sin(u * p.swayRate + p.phase);
        put(g, p.look, p.x + swing * p.sway, y, swing * 0.12, 1, 1, p.alpha * Math.min(1, u / 0.25), dpr);
      } else {
        const pulse = 0.55 + 0.45 * Math.sin(u * p.rate + p.phase);
        const a = p.alpha * Math.min(1, u / 0.3) * close * (0.3 + 0.7 * Math.abs(pulse));
        put(g, p.look, p.x, p.y, u * p.spin, 0.7 + 0.3 * pulse, 0.7 + 0.3 * pulse, a, dpr);
      }
    }
    return true;
  });
  all = welcomeSky({ W: show.W, H: show.H, line, band, ms, width }).map((p) => ({ ...p, look: sprite(p.kind, p.colour, p.size) }));
  return show.stop;
}
