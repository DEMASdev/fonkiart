import { useEffect, useRef, useState } from "react";
import { whatFalls, seasonFor, readPreview, loadSeasons, knownSeasons, ALL_ON } from "../lib/seasons";
import { useMotion } from "../lib/motion";

// The season falling across the shop (src/lib/seasons.js has the rule, src/lib/seasonSky.js the drawing): ONE fixed
// canvas over the page that never takes a tap or a click, under the top bar, the menu and every window. It shows
// only in the gallery's rooms, never over a piece's window, the cart, the checkout or a payment, and for every
// buyer, Reduce Motion included (the owner, 2026-12-10: "just leave it on"). Nothing is asked of the server and nothing is downloaded on a day with
// no season (unless ?season= asks for one), so a plain visit costs nothing. Animations off (the footer's switch,
// src/lib/motion.js): nothing falls, and nothing is asked; on again, it falls at once.
const SKY = { position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 90 };

export default function SeasonalLayer({ page, cartOpen = false }) {
  const [preview] = useState(() => (typeof location === "undefined" ? null : readPreview(location.search)));
  const [settings, setSettings] = useState(knownSeasons);
  const [piece, setPiece] = useState(false);
  const motion = useMotion();
  // Animations on and a season's dates are here (before any of Aliana's switches): only then is anything asked for or watched.
  const due = motion && (!!preview || !!seasonFor(new Date(), ALL_ON));

  useEffect(() => {
    if (!due || preview || settings) return undefined;
    let on = true;
    loadSeasons().then((s) => { if (on && s) setSettings(s); });
    return () => { on = false; };
  }, [due, preview, settings]);


  // A piece's window (src/components/ArtworkModal.jsx, whichever page opened it): the sky goes while it is open.
  useEffect(() => {
    if (!due || typeof MutationObserver !== "function" || typeof document === "undefined") return undefined;
    const look = () => setPiece(!!document.getElementById("art-window-title"));
    look();
    const watch = new MutationObserver(look);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [due]);

  const open = [piece && "piece-window", cartOpen && "cart-drawer"].filter(Boolean);
  const season = due ? whatFalls({ page, open, settings, preview }) : null;
  const sky = useRef(null);
  useEffect(() => {
    if (!season) return undefined;
    let stop = null, gone = false;
    import("../lib/seasonSky.js")
      .then(({ startSky }) => { if (!gone && sky.current) stop = startSky(sky.current, season); })
      .catch((e) => console.warn("Seasons:", e?.message || e));
    return () => { gone = true; stop?.(); };
  }, [season]);

  if (!season) return null;
  return <canvas ref={sky} className="season-sky" data-season={season} aria-hidden="true" style={SKY} />;
}
