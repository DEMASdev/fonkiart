import { useEffect, useRef, useState } from "react";
import { whatFalls, seasonFor, readPreview, loadSeasons, knownSeasons, ALL_ON } from "../lib/seasons";

// The season falling across the shop (src/lib/seasons.js has the rule, src/lib/seasonSky.js the drawing): ONE fixed
// canvas over the page that never takes a tap or a click, under the top bar, the menu and every window. It shows
// only in the gallery's rooms, never over a piece's window, the cart, the checkout or a payment, and never for a
// buyer whose device asks for less motion. Nothing is asked of the server and nothing is downloaded on a day with
// no season (unless ?season= asks for one), so a plain visit costs nothing.
const calmNow = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const SKY = { position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 90 };

export default function SeasonalLayer({ page, cartOpen = false }) {
  const [preview] = useState(() => (typeof location === "undefined" ? null : readPreview(location.search)));
  const [settings, setSettings] = useState(knownSeasons);
  const [calm, setCalm] = useState(calmNow);
  const [piece, setPiece] = useState(false);
  // A season's dates are here (before any switch): only then is anything asked for or watched.
  const due = !!preview || !!seasonFor(new Date(), ALL_ON);

  useEffect(() => {
    if (!due || preview || settings) return undefined;
    let on = true;
    loadSeasons().then((s) => { if (on && s) setSettings(s); });
    return () => { on = false; };
  }, [due, preview, settings]);

  // Reduce Motion, followed live.
  useEffect(() => {
    if (!due || typeof matchMedia !== "function") return undefined;
    const ask = matchMedia("(prefers-reduced-motion: reduce)");
    const heard = () => setCalm(ask.matches);
    ask.addEventListener?.("change", heard);
    return () => ask.removeEventListener?.("change", heard);
  }, [due]);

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
  const season = due ? whatFalls({ page, open, calm, settings, preview }) : null;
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
