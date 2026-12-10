import { useEffect, useRef, useState } from "react";
import SocialIcons from "./SocialIcons";

// No line about what shipping costs (Andy, 2026-12-02: the shop pays shipping "but we don't say anything about it
// for now"), and "Ships Worldwide" stays ("keep worlwide !"). tests/shippingWords.test.js holds it.
//
// The owner, 2026-12-09: "I taped the ticker ... shop the collection and did nothing... Should send user to the collection".
// Each phrase is a button to the place it names, by the shop's own navigation (as the bottom bar's Shop and New go),
// and lands at the top of that page. A phrase with no place in GOES stays plain words.
// Then: "if in phone tap sends user to the link on phone tap hold the user can scroll it back and forth". On a phone:
// a tap follows the phrase; a press and hold stops the strip and a sideways drag scrubs it, round the loop with no
// seam; a drag or a hold never follows a link; let go and it moves on after RESUME, from where it was left. An
// up-and-down swipe still scrolls the page (touch-action:pan-y in src/index.css). The mouse is as he ruled on 12-08:
// the strip stops under it and a click follows the phrase. tests/marqueeStrip.test.js holds all of it.
const GOES = {
  "Ships Worldwide": "care",                    // Care & Delivery: how the art travels, worldwide
  "Original Art & Fine Art Prints": "catalog",  // the shop
  "New Works Added Weekly": "new",              // New Collections
  "Shop the Collection": "catalog",             // the full collection, Original Art
  "Secure Checkout": "cart",                    // the Cart, where checkout starts
};
const SLOP = 8;       // px a finger may move and still be a tap
const HOLD = 500;     // ms: pressed longer than this is a hold, not a tap
const RESUME = 1500;  // ms the strip waits, after a drag or a hold, before it moves on

// The strip's one animation (src/index.css: the track slides by half its width, its two copies, every loop).
const runOf = (track) => track?.getAnimations?.()[0];
const loopMs = (run) => run.effect.getComputedTiming().duration;
const round = (t, d) => ((t % d) + d) % d;

export default function MarqueeStrip({ settings, setPage, onCart }) {
  const msgs = ["Ships Worldwide", "Original Art & Fine Art Prints", "New Works Added Weekly", "Shop the Collection", "Secure Checkout"];
  const items = [...msgs, ...msgs];
  // Andy, 2026-12-08: the strip stops while the mouse is over it (CSS :hover), while it has keyboard focus (CSS :focus-within)
  // and, on a phone, while a finger is on it (held, below). No Pause button.
  const [held, setHeld] = useState(false);
  const track = useRef(null);
  const finger = useRef(null);     // the finger on the strip: where and when it went down, and where the loop was then
  const swallow = useRef(false);   // the click that follows a drag or a hold does not follow the link
  const resume = useRef(0);
  useEffect(() => () => clearTimeout(resume.current), []);

  // A tap or a click lets go of the phrase (else the strip would stay stopped, as it does for the keyboard's focus).
  const go = (to, e) => {
    if (to === "cart") onCart(); else setPage(to);
    window.scrollTo(0, 0);
    if (e?.currentTarget && !e.currentTarget.matches(":focus-visible")) e.currentTarget.blur();
  };

  const down = (e) => {
    if (e.pointerType === "mouse" || finger.current) return;
    clearTimeout(resume.current);
    swallow.current = false;
    const run = runOf(track.current);
    finger.current = { id: e.pointerId, x: e.clientX, at: e.timeStamp, run, from: run ? round(Number(run.currentTime) || 0, loopMs(run)) : 0, moved: false };
    setHeld(true);
  };
  const move = (e) => {
    const f = finger.current;
    if (!f || e.pointerId !== f.id) return;
    const dx = e.clientX - f.x;
    if (!f.moved && Math.abs(dx) <= SLOP) return;
    f.moved = true;
    if (!f.run) return;
    const d = loopMs(f.run), half = track.current.offsetWidth / 2;
    f.run.currentTime = round(f.from - (dx / half) * d, d);
  };
  const up = (e) => {
    const f = finger.current;
    if (!f || e.pointerId !== f.id) return;
    finger.current = null;
    const tap = !f.moved && e.timeStamp - f.at < HOLD;
    if (e.type === "pointercancel" ? !f.moved : tap) { setHeld(false); return; }   // a tap, or the page took the swipe
    swallow.current = e.type === "pointerup";
    resume.current = setTimeout(() => setHeld(false), RESUME);
  };
  const click = (e) => {
    if (swallow.current && e.detail !== 0) { e.preventDefault(); e.stopPropagation(); }
    swallow.current = false;
  };
  // A phrase reached by the keyboard is brought into view (the strip stops while it has focus, wherever it was).
  const show = (e) => {
    const b = e.target, run = runOf(track.current);
    if (!run || !b.matches?.(".marquee-link:focus-visible")) return;
    const w = e.currentTarget.getBoundingClientRect(), r = b.getBoundingClientRect();
    const icons = e.currentTarget.querySelector(".marquee-social");
    const right = icons?.offsetWidth ? icons.getBoundingClientRect().left : w.right;
    if (r.left >= w.left && r.right <= right) return;
    const half = track.current.offsetWidth / 2, at = b.offsetLeft - track.current.offsetLeft - 24;
    run.currentTime = (Math.min(Math.max(at, 0), half - 1) / half) * loopMs(run);
  };

  return (
    <div className={held ? "marquee-wrap is-held" : "marquee-wrap"}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={click}
      onContextMenu={(e) => { if (finger.current) e.preventDefault(); }}
      onFocus={show} onScroll={(e) => { e.currentTarget.scrollLeft = 0; }}>
      <div className="marquee-track" ref={track}>
        {items.map((m, i) => GOES[m] ? (
          <button key={i} type="button" className="marquee-item marquee-link" aria-hidden={i >= msgs.length ? "true" : undefined} tabIndex={i >= msgs.length ? -1 : undefined} onClick={(e) => go(GOES[m], e)}>
            {m}<span className="marquee-sep" aria-hidden="true"> ✦ </span>
          </button>
        ) : (
          <span key={i} className="marquee-item" aria-hidden={i >= msgs.length ? "true" : undefined}>
            {m}<span className="marquee-sep" aria-hidden="true"> ✦ </span>
          </span>
        ))}
      </div>
      <SocialIcons settings={settings} className="marquee-social" iconClassName="marquee-social-icon" size={20} />
    </div>
  );
}
