import { useState, useEffect } from "react";
import { keep } from "../lib/keep";

// The note at the foot of the page, under the footer and in the page itself (never over the shop: Andy,
// 2026-12-10, "should be in the site not over and go off when hit ok"), until "Got it", which hides it for good. It says only what is true (Andy, 2026-12-01, with the Privacy
// page): the cart and the page you were on stay in this browser, and Stripe's cookies stop fraud. Nothing
// here remembers anyone's taste, so the strip no longer says so.
// 2026-12-02 (Andy: "make sure NONE OF IT can bring us trouble"): it names the details kept here too
// (email, name, phone and address once you go on to pay), and it has a NEW key: a "Got it" pressed on
// the old strip ("taste", "by continuing to browse, you agree"), here or on the old copies at /new/V2 and
// /new/V3 (same site, same storage, the old key), must not hide these true words. Everyone sees them once.
const COOKIE_OK = "fonkiart-cookie-ok-2";
export default function CookieBanner({ onPrivacy }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!keep.get(COOKIE_OK)) setVisible(true);
  }, []);
  if (!visible) return null;
  return (
    <div className="cookie-banner">
      <p>
        Fonkiart keeps your cart, your details and your place in this browser, and Stripe uses cookies to stop fraud.{" "}
        <a href="#" onClick={e => { e.preventDefault(); onPrivacy?.(); }}>How we treat your details</a>
      </p>
      <button
        className="btn-p"
        style={{ background:"var(--gold)", padding:"10px 22px", fontSize:16, letterSpacing:".1em", whiteSpace:"nowrap", flexShrink:0 }}
        onClick={() => { keep.set(COOKIE_OK,"1"); setVisible(false); }}
      >
        Got it
      </button>
    </div>
  );
}
