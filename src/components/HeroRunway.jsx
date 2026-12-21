import { useEffect, useRef, useState } from "react";
import Pic from "./Pic";
import { keyPress } from "../lib/a11y";
import { runwayLoop } from "../lib/runwayLoop";
import "../heroRunway.css";

// The Home page's runway (src/lib/heroRunway.js holds the rules, src/lib/runwayLoop.js moves it): the window's pieces
// glide across the band in one slow, unbroken line, each a print on a white mat in a gold hairline, tilted a little as
// the window's prints always were, the one passing the middle standing a touch forward. Soft white edges let them
// arrive and leave gracefully.
//   - The line is drawn once for real (the keyboard and a screen reader meet these) and again before and after it, hidden
//     from both, so the loop never shows a seam: the band moves by one measured line's width and starts again.
//   - Only a transform moves (the whole line, once a frame, from here; never a React draw); nothing is laid out again.
//   - It slows softly to rest under the mouse, a finger, or the keyboard on a card (Tab glides that card to the middle),
//     and comes back up to pace when let go. A finger or the mouse can drag the line and throw it; it then settles back
//     to its own pace. A drag never opens a piece; a tap does. Off screen, or in a hidden tab, it does not run at all.
// pieces: the line (heroRunway(show).pieces). open(item): the piece's own window (the shop's onView), or nothing.
const SIDE = 2;   // copies drawn before the real line, and at least after it (more after on a very wide band)

export default function HeroRunway({ pieces, open }) {
  const reel = useRef(null);
  const track = useRef(null);
  const [after, setAfter] = useState(SIDE);
  const n = pieces.length;
  // The line's own name: the clock starts again only when its pieces change (or a very wide band needs one more copy),
  // not each time the collection is read again.
  const names = pieces.map((item) => item.id ?? item.image).join("|");

  useEffect(() => {
    const box = reel.current, line = track.current;
    if (!box || !line || typeof requestAnimationFrame !== "function") return undefined;
    return runwayLoop(box, line, { n, side: SIDE, onCopies: (want) => setAfter((had) => (had >= want ? had : want)) });
  }, [names, n, after]);

  // One copy of the line. The real one (copy 0) is the only one a screen reader or the keyboard meets; its first
  // screen of pictures comes at once, the rest as the line brings them near. A copy is on the screen whenever the
  // line's end is (a quarter of the time on a computer), so its prints open their piece to the mouse and a finger
  // too; they are never reached with Tab, and never read.
  const opens = (item, copy) => (!open ? {} : copy === 0
    ? { "data-opens": "", onClick: () => open(item), ...keyPress(() => open(item)) }
    : { "data-opens": "", onClick: () => open(item) });
  const lineOf = (copy) => (
    <div key={copy} className="hero-line" {...(copy === 0 ? { "data-real": "" } : { "aria-hidden": "true" })}>
      {pieces.map((item, i) => (
        <div key={item.id ?? i} className={`hero-card t${i % 4}`} data-i={i}>
          <Pic src={item.image} w={640} alt={copy === 0 ? item.title : ""} draggable={false} loading={copy === 0 && i < 4 ? "eager" : "lazy"}
            {...opens(item, copy)} />
        </div>
      ))}
    </div>
  );
  const copies = [...Array.from({ length: SIDE }, (_, k) => -SIDE + k), 0, ...Array.from({ length: after }, (_, k) => k + 1)];
  return (
    <div className="hero-reel" ref={reel} role="region" aria-label="Pieces from the collection">
      <div className="hero-track" ref={track}>{copies.map(lineOf)}</div>
    </div>
  );
}
