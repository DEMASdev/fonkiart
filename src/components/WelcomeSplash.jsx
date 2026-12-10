import { useEffect, useRef, useState } from "react";
import { adminHasToken, ADMIN_EMAIL } from "../lib/adminAuth";
import { keepTab } from "../lib/keep";
import { say } from "../lib/a11y";
import { whoIsWelcomed, welcomeWords, welcomeGoes, welcomeKey, mayWelcome, WELCOME_MS, LEAVE_MS, SETTLE_MS, ENOUGH_MS } from "../lib/welcome";
import "../welcome.css";

// The welcome in the ticker (src/lib/welcome.js has the rule): a signed-in buyer or collector opening the shop sees
// the strip pause and give way to one line, "Welcome back, Maria Lopez", with small gold stars twinkling round it and a
// handful of pink and gold balloons rising across the screen, for 4 seconds; then the strip moves on from exactly
// where it stopped. Once a visit, each person. A tap on the line opens their own room. Never for the Admin, never
// during a payment, never over a piece's window, the cart or any other window: it waits for them to close. The
// balloons and stars are the seasons' own engine (src/lib/seasonSky.js), loaded only when a welcome plays, on a canvas
// that never takes a tap; a buyer whose device asks for less motion gets the line alone.
// Sits just before <MarqueeStrip /> in App.jsx: the line is the strip's earlier sibling, which is how welcome.css
// pauses and hides the strip's words while it shows.
const calmNow = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
// Anything over the shop: a piece's window, a sign-in, the first-visit window, the cart drawer, any dialog; the menu.
const COVERS = '#art-window-title, [aria-modal="true"], .sidebar.open';
const coveredNow = () => typeof document !== "undefined" && !!document.querySelector?.(COVERS);
const awayNow = () => typeof document !== "undefined" && !!document.hidden;
const SKY = { position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 203 };
const boxOf = (el) => { const r = el?.getBoundingClientRect?.(); return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : undefined; };

export default function WelcomeSplash({ user = null, client = null, page, cartOpen = false, onOpen }) {
  const [covered, setCovered] = useState(coveredNow);
  const [away, setAway] = useState(awayNow);
  const [calm, setCalm] = useState(calmNow);
  const [run, setRun] = useState(null);        // { key, words, go, at, leaving } while the welcome shows
  const [finished, setFinished] = useState(""); // whose welcome is over (or never due) in this tab
  const sky = useRef(null), line = useRef(null), words = useRef(null);

  // Who, by plain values only: a new copy of the same signed-in person (each token refresh) changes nothing.
  const uid = user?.id || "", uname = user?.user_metadata?.name || "", urole = user?.user_metadata?.role || "";
  const made = user?.created_at || "", mail = user?.email || "";
  const cid = client?.id == null ? "" : String(client.id), cname = client?.name || "";
  const key = uid ? `u-${uid}` : cid ? `c-${cid}` : "";
  const waiting = !!key && finished !== key;
  const clear = mayWelcome({ page, cartOpen, covered, away });

  // While a welcome is still to come: is a window open over the shop, is the tab behind another.
  useEffect(() => {
    if (!waiting || typeof document === "undefined") return undefined;
    const look = () => setCovered(coveredNow());
    const seen = () => setAway(awayNow());
    const first = setTimeout(() => { look(); seen(); }, 0);
    const watch = typeof MutationObserver === "function" ? new MutationObserver(look) : null;
    watch?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-modal"] });
    document.addEventListener("visibilitychange", seen);
    return () => { clearTimeout(first); watch?.disconnect(); document.removeEventListener("visibilitychange", seen); };
  }, [waiting]);

  // Reduce Motion, followed live.
  useEffect(() => {
    if (!waiting || typeof matchMedia !== "function") return undefined;
    const ask = matchMedia("(prefers-reduced-motion: reduce)");
    const heard = () => setCalm(ask.matches);
    ask.addEventListener?.("change", heard);
    return () => ask.removeEventListener?.("change", heard);
  }, [waiting]);

  // The welcome itself: after the page has settled, 4 seconds, then done for this visit. Cut short by a window in its
  // first 2 seconds, it plays again when the window closes; later than that, it counts as seen.
  useEffect(() => {
    if (!waiting) return undefined;
    const admin = adminHasToken() || (!!mail && mail.toLowerCase() === String(ADMIN_EMAIL).toLowerCase());
    const who = whoIsWelcomed({
      user: uid ? { id: uid, created_at: made, user_metadata: { name: uname, role: urole } } : null,
      client: cid ? { id: cid, name: cname } : null,
      admin,
    });
    if (!who || keepTab.get(welcomeKey(who))) {
      const none = setTimeout(() => setFinished(key), 0);
      return () => clearTimeout(none);
    }
    if (!clear) return undefined;
    const timers = [];
    const later = (ms, fn) => { timers.push(setTimeout(fn, ms)); };
    const seenNow = () => keepTab.set(welcomeKey(who), "1");
    later(SETTLE_MS, () => {
      const text = welcomeWords(who);
      setRun({ key: who.key, words: text, go: who.go, at: Date.now(), leaving: false });
      say(text);
      later(ENOUGH_MS, seenNow);
      later(WELCOME_MS - LEAVE_MS, () => setRun((r) => r && { ...r, leaving: true }));
      later(WELCOME_MS, () => { seenNow(); setRun(null); setFinished(who.key); });
    });
    return () => { timers.forEach(clearTimeout); setRun((r) => (r ? null : r)); };
  }, [waiting, clear, key, uid, uname, urole, made, mail, cid, cname]);

  // The balloons and stars, for as long as the line shows (not for a device that asks for less motion).
  const shown = run && run.key === key ? run : null;
  const playing = !!shown && !calm;
  const at = shown?.at || 0;
  useEffect(() => {
    if (!playing || !sky.current) return undefined;
    let stop = null, gone = false;
    import("../lib/seasonSky.js")
      .then(({ celebrate }) => {
        if (gone || !sky.current) return;
        stop = celebrate(sky.current, { line: boxOf(words.current), band: boxOf(line.current), ms: Math.max(1200, WELCOME_MS - (Date.now() - at)) });
      })
      .catch((e) => console.warn("Welcome:", e?.message || e));
    return () => { gone = true; stop?.(); };
  }, [playing, at]);

  if (!shown) return null;
  const open = () => {
    keepTab.set(welcomeKey(shown), "1");
    setFinished(shown.key);
    setRun(null);
    onOpen?.(shown.go);
  };
  return (
    <>
      {playing && <canvas ref={sky} className="welcome-sky" aria-hidden="true" style={SKY} />}
      <button type="button" ref={line} className={shown.leaving ? "welcome-line is-leaving" : "welcome-line"} aria-label={`${shown.words}: ${welcomeGoes(shown.go)}`} onClick={open}>
        <span ref={words} className="welcome-words">{shown.words}</span>
      </button>
    </>
  );
}
