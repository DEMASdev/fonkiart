// The runway's clock and hands (src/components/HeroRunway.jsx draws the line; src/lib/heroRunway.js holds the rules).
// Given the band (box) and the line of copies (line), it moves the line by its transform once a frame, and nothing else:
// no React draw, no layout read while it runs (the line is measured once, and again only when the band changes size).
//   - Its pace eases softly to rest under the mouse, a finger, or the keyboard on a card, and back up when let go.
//   - The keyboard on a card glides that card to the band's middle (the short way round) and holds it there. Only the
//     keyboard: the focus a click or a tap leaves on a print does neither.
//   - A finger or the mouse can drag the line, and throw it; it settles back to its own pace. A drag opens nothing.
//   - It runs only while the band is on the screen and the tab is in front.
// env: the browser's own (requestAnimationFrame, the observers, document); a test hands in its own.
import { runwaySpeed, wrap, copiesAfter, nearestCard, focusPlace, nearestTurn, easeTo, isDrag, flingPace, EASE_S, FLING_S } from "./heroRunway.js";

const GLIDE_S = 0.22;    // how softly Tab's glide settles
const PRIME = 4;         // pictures asked for ahead of the one in the middle

// side: copies drawn before the real line. n: cards in a line. onCopies(k): the band needs k copies after the real line.
// Returns stop().
export function runwayLoop(box, line, { n, side = 2, onCopies } = {}, env = globalThis) {
  const doc = env.document;
  const raf = (fn) => env.requestAnimationFrame(fn);
  const s = { m: 0, v: 0, L: 0, bandW: 0, centres: [], speed: 0, hover: false, focus: -1, glide: null, flung: false,
    press: null, drag: false, dragged: false, seen: true, shown: !doc?.hidden, centre: -1, raf: 0, last: 0, groups: [], started: false };

  const place = () => {
    line.style.transform = `translate3d(${(-(side * s.L + s.m)).toFixed(2)}px,0,0)`;
    const c = nearestCard(s.centres, s.L, s.m, s.bandW);
    if (c === s.centre) return;
    s.groups[s.centre]?.forEach((el) => el.removeAttribute("data-centre"));
    s.groups[c]?.forEach((el) => el.setAttribute("data-centre", ""));
    s.centre = c;
    // The next pictures along are asked for before they arrive, so a print never comes in empty.
    for (let k = 0; k < PRIME && n; k++) {
      s.groups[(c + k) % n]?.forEach((el) => { const img = el.querySelector("img"); if (img && img.loading === "lazy") img.loading = "eager"; });
    }
  };
  const measure = () => {
    const real = line.querySelector(".hero-line[data-real]");
    if (!real) return;
    const r0 = real.getBoundingClientRect();
    const cards = [...real.children];
    s.L = r0.width;
    s.bandW = box.clientWidth;
    s.centres = cards.map((el) => { const r = el.getBoundingClientRect(); return r.left - r0.left + r.width / 2; });
    s.speed = runwaySpeed(s.bandW, cards[0] ? cards[0].offsetWidth : 0);
    s.groups = Array.from({ length: n }, () => []);
    for (const el of line.querySelectorAll(".hero-card")) s.groups[Number(el.dataset.i)]?.push(el);
    if (!s.started && s.L > 0) { s.started = true; s.m = -0.04 * s.bandW; }   // the first print clear of the soft edge
    s.centre = -1;
    onCopies?.(copiesAfter(s.bandW, s.L));
    place();
  };
  const resting = () => s.hover || s.focus >= 0;
  const running = () => s.seen && s.shown && s.L > 0 && (s.drag || s.glide !== null || !resting() || Math.abs(s.v) > 0);
  const frame = (t) => {
    s.raf = 0;
    const dt = s.last ? Math.min(0.05, (t - s.last) / 1000) : 0;
    s.last = t;
    if (!s.drag) {
      if (s.glide !== null) {
        s.m += (s.glide - s.m) * (1 - Math.exp(-dt / GLIDE_S));
        s.v = 0;
        if (Math.abs(s.glide - s.m) < 0.25) { s.m = s.glide; s.glide = null; }
      } else {
        const target = resting() ? 0 : s.speed;
        s.v = easeTo(s.v, target, dt, s.flung ? FLING_S : EASE_S);
        if (s.flung && Math.abs(s.v - target) < 4) s.flung = false;
        s.m += s.v * dt;
        if (resting() && Math.abs(s.v) < 0.5) s.v = 0;
        if (s.focus < 0) s.m = wrap(s.m, s.L);
      }
    }
    place();
    if (running()) s.raf = raf(frame); else s.last = 0;
  };
  const kick = () => { if (!s.raf && running()) { s.last = 0; s.raf = raf(frame); } };

  const onEnter = (e) => { if (e.pointerType === "mouse") { s.hover = true; kick(); } };
  const onLeave = (e) => { if (e.pointerType === "mouse") { s.hover = false; kick(); } };
  // Only the keyboard holds the line. A press focuses the print it lands on, and a piece's window, closing, hands
  // the focus back to its print: from the mouse or a finger, that must neither glide the print away from under
  // the press (the click would land on its neighbour) nor hold the line still once the window is closed.
  const byKeyboard = (el) => { try { return typeof el?.matches !== "function" || el.matches(":focus-visible"); } catch { return true; } };
  const onFocusIn = (e) => {
    if (s.press || !byKeyboard(e.target)) return;
    const i = Number(e.target?.closest?.(".hero-card")?.dataset.i);
    if (!(i >= 0) || !(s.L > 0)) return;
    s.focus = i;
    const to = focusPlace(s.centres[i], s.bandW);
    s.m = nearestTurn(s.m, to, s.L);   // the same picture on the screen, the line being drawn again either side
    s.glide = to;
    kick();
  };
  const onFocusOut = (e) => { if (!box.contains(e.relatedTarget)) { s.focus = -1; s.glide = null; kick(); } };
  const onDown = (e) => {
    if (e.button !== 0) return;
    s.dragged = false;
    s.press = { id: e.pointerId, x: e.clientX, y: e.clientY, m: s.m, track: [[e.clientX, e.timeStamp]] };
    if (e.pointerType !== "mouse") { s.hover = true; kick(); }   // a finger on the line rests it, as the mouse does
  };
  const onMove = (e) => {
    const p = s.press;
    if (!p || e.pointerId !== p.id) return;
    const dx = e.clientX - p.x;
    if (!s.drag) {
      if (!isDrag(dx, e.clientY - p.y)) return;
      s.drag = true; s.glide = null; s.v = 0;
      try { box.setPointerCapture?.(e.pointerId); } catch { /* the press already ended */ }
      box.classList?.add("is-dragging");
      kick();
    }
    s.m = wrap(p.m - dx, s.L);
    p.track.push([e.clientX, e.timeStamp]);
    while (p.track.length > 2 && e.timeStamp - p.track[0][1] > 120) p.track.shift();
    place();
  };
  const onUp = (e, thrown = true) => {
    const p = s.press;
    if (!p || e.pointerId !== p.id) return;
    s.press = null;
    if (e.pointerType !== "mouse") s.hover = false;
    if (s.drag) {
      const [x0, t0] = p.track[0];
      const ms = e.timeStamp - t0;
      s.v = thrown && ms > 0 ? flingPace(((e.clientX - x0) / ms) * 1000) : 0;
      s.flung = true; s.drag = false; s.dragged = true;
      box.classList?.remove("is-dragging");
    }
    kick();
  };
  const onCancel = (e) => onUp(e, false);
  // A drag is never a tap: the click that follows it opens nothing.
  const onClick = (e) => { if (s.dragged) { s.dragged = false; e.stopPropagation(); e.preventDefault(); } };
  const onSeen = (entries) => { for (const en of entries) s.seen = en.isIntersecting; kick(); };
  const onShown = () => { s.shown = !doc.hidden; kick(); };
  const onScroll = () => { if (box.scrollLeft) box.scrollLeft = 0; };

  const on = [["pointerenter", onEnter], ["pointerleave", onLeave], ["focusin", onFocusIn], ["focusout", onFocusOut],
    ["pointerdown", onDown], ["pointermove", onMove], ["pointerup", onUp], ["pointercancel", onCancel], ["scroll", onScroll]];
  for (const [type, fn] of on) box.addEventListener(type, fn);
  box.addEventListener("click", onClick, true);
  doc?.addEventListener("visibilitychange", onShown);
  const seen = typeof env.IntersectionObserver === "function" ? new env.IntersectionObserver(onSeen) : null;
  seen?.observe(box);
  const sized = typeof env.ResizeObserver === "function" ? new env.ResizeObserver(() => { measure(); kick(); }) : null;
  sized?.observe(box);
  measure();
  kick();
  return () => {
    if (s.raf) env.cancelAnimationFrame?.(s.raf);
    s.raf = 0;
    seen?.disconnect(); sized?.disconnect();
    for (const [type, fn] of on) box.removeEventListener(type, fn);
    box.removeEventListener("click", onClick, true);
    doc?.removeEventListener("visibilitychange", onShown);
  };
}
