import { useEffect, useRef, useState } from "react";
import { Gift } from "lucide-react";
import { tabShows } from "../lib/welcomeGift";
import "../welcomeGift.css";

// "Get 15% OFF", always within reach until the email is given (Andy, 2026-12-10; src/lib/welcomeGift.js has the
// rule). A small gold tab pinned to the left end of the pink ribbon at the very top of every page, on a computer and
// on a phone alike: the one band that is always in view and holds nothing but its moving words, so it never sits on
// the art, the cart, the look medallion, the phone's bottom bar or a checkout. The ribbon's words slide under it and
// fade. A tap opens the Welcome Gift. It steps aside on the cart, its checkout and a payment page, under the cart
// drawer, while a piece's window or any other window is open, while the menu is open, and while a returning
// collector's welcome line plays in the ribbon.
// Anything over the shop, or over the ribbon: a piece's window, a sign-in, the Welcome Gift itself, the cart drawer,
// any dialog; the menu; the welcome line (src/components/WelcomeSplash.jsx).
const COVERS = '#art-window-title, [aria-modal="true"], .sidebar.open, .welcome-line';
const coveredNow = () => typeof document !== "undefined" && !!document.querySelector?.(COVERS);

export default function GiftTab({ status, open = false, page, cartOpen = false, discount = 15, onOpen }) {
  const [covered, setCovered] = useState(coveredNow);
  const wanted = status === "invited" || status === "declined"; // only then is anything watched
  const shows = tabShows({ status, open, page, cartOpen, covered });
  const btn = useRef(null);
  const back = useRef(false); // the Welcome Gift was opened from here: the keyboard comes back here as it closes

  useEffect(() => {
    if (!wanted || typeof document === "undefined") return undefined;
    const look = () => setCovered(coveredNow());
    const first = setTimeout(look, 0);
    const watch = typeof MutationObserver === "function" ? new MutationObserver(look) : null;
    watch?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-modal"] });
    return () => { clearTimeout(first); watch?.disconnect(); };
  }, [wanted]);

  useEffect(() => {
    if (!shows || !back.current || typeof document === "undefined") return;
    back.current = false;
    const now = document.activeElement;
    if (!now || now === document.body || !now.isConnected) btn.current?.focus?.({ preventScroll: true });
  }, [shows]);

  if (!shows) return null;
  return (
    <button ref={btn} type="button" className="gift-tab" aria-haspopup="dialog" aria-label={`Get ${discount}% off, your welcome gift`}
      onClick={() => { back.current = true; onOpen?.(); }}>
      <span className="gift-tab-chip">
        <Gift size={18} strokeWidth={1.75} aria-hidden="true" className="gift-tab-icon" />
        <span className="gift-tab-words">Get <span className="gift-tab-pct">{discount}%</span> OFF</span>
      </span>
    </button>
  );
}
