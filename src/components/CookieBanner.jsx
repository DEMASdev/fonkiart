import { useState, useEffect } from "react";
import { keep } from "../lib/keep";

// The strip at the bottom until "Got it". It says only what is true (Andy, 2026-12-01, with the Privacy
// page): the cart and the page you were on stay in this browser, and Stripe's cookies stop fraud. Nothing
// here remembers anyone's taste, so the strip no longer says so.
export default function CookieBanner({ onPrivacy }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!keep.get("fonkiart-cookie-ok")) setVisible(true);
  }, []);
  if (!visible) return null;
  return (
    <div className="cookie-banner">
      <p>
        Fonkiart keeps your cart and your place in this browser, and Stripe uses cookies to stop fraud.{" "}
        <a href="#" onClick={e => { e.preventDefault(); onPrivacy?.(); }}>How we treat your details</a>
      </p>
      <button
        className="btn-p"
        style={{ background:"var(--gold)", padding:"10px 22px", fontSize:16, letterSpacing:".1em", whiteSpace:"nowrap", flexShrink:0 }}
        onClick={() => { keep.set("fonkiart-cookie-ok","1"); setVisible(false); }}
      >
        Got it
      </button>
    </div>
  );
}
