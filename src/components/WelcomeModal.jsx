import { useRef, useState } from "react";
import { storeCall } from "../lib/store";
import { remember } from "../lib/cartMemory";
import Pic from "./Pic";
import SignInLine from "./SignInLine";
import { useDialog } from "../lib/a11y";

// saving: whether cart saving is on (App.jsx). Only then does the small print say the cart is
// remembered, and only then is the email told so (src/lib/cartMemory.js remember). An email that was
// on the list already has no pass, so its cart is saved only once they sign in: SignInLine says so
// (onSignIn(email): opens the sign-in window; none for someone signed in).
// The code goes to the email, never onto this screen, and the words after sending are the same for
// everyone (Andy, 2026-12-01, "fix yes of course !"; api/_lib/storeOps.js opWelcome): anyone can type
// anyone's email.
// onDecline: "No, thank you" (Andy, 2026-12-10, "until someone clicks disregard"): the window stops opening by itself,
// and the small "Get 15% OFF" tab stays until an email is given; the x alone only closes it for this visit.
// onClaimed: the email was given and its code is on its way; neither the window nor the tab shows again here
// (src/lib/welcomeGift.js).
// Behind it, the shop stays in view, frosted white, never a flat grey sheet (Andy, 2026-12-21: "the background should
// be the site blurred white ... not a gray background , and should have automatically the festive"): the frost is a
// layer of its own under the window's sheet, so the season's falling layer can drift between the two
// (src/index.css, .welcome-frost). greeting: the season's own line ("Merry Christmas"), or none out of season
// (src/lib/welcomeSeason.js, chosen in App.jsx, which also puts the season's own pieces first in artworks).
export default function WelcomeModal({ onClose, onDecline, onClaimed, discount = 15, artworks = [], saving = false, onSignIn, greeting = null }) {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const going = useRef(false); // Enter pressed again while it is on its way: still one
  const [err, setErr] = useState("");

  const handleSubmit = async () => {
    if (!email || !email.includes("@")) { setErr("Please enter a valid email."); return; }
    if (going.current) return;
    going.current = true;
    setLoading(true);
    try {
      const r = await storeCall("welcome", { email });
      remember(email, { told: saving, pass: r.pass }); // the cart is saved with it when the small print said so, and it was new (src/lib/cartMemory.js)
    } catch(e) { console.error("Error:", e); setErr("Error: " + e.message); setLoading(false); return; } finally { going.current = false; }
    setLoading(false);
    setSubmitted(true);
    onClaimed?.(); // given and sent: kept for good in this browser
  };

  // Unsold pieces first, SOLD ones to fill the rest, so the three boxes are always art (Andy, 2026-12-02:
  // "we need the art to be shown either way !"; every piece is sold today). Shown whole, never cropped.
  const withArt = artworks.filter(a => a.image);
  const previewImgs = [...withArt.filter(a => !a.isSold), ...withArt.filter(a => a.isSold)].slice(0, 3);
  const box = useDialog(onClose); // a window for the keyboard and a screen reader (src/lib/a11y.js)

  return (
    <>
    <div className="welcome-frost" aria-hidden="true" />
    <div className="modal-bg welcome-bg" onClick={onClose}>
      <div ref={box} className="welcome-modal" role="dialog" aria-modal="true" aria-labelledby="welcome-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
        <button className="welcome-close-x" aria-label="Close" onClick={onClose}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <div className="welcome-gallery">
          {Array.from({ length: 3 }).map((_, i) => {
            const art = previewImgs[i];
            return (
              <div key={i} className="wg-item">
                {art ? <Pic src={art.image} w={640} alt={art.title} /> : <div style={{ background:"linear-gradient(135deg,#eeeeee,#dddddd)",width:"100%",height:"100%" }} />}
              </div>
            );
          })}
        </div>
        <div className="welcome-form-side">
          <div className="welcome-top">
            <div className="welcome-pct-wrap">
              <div className="welcome-pct">{discount}%</div>
              <div className="welcome-pct-off">OFF</div>
            </div>
            <div className="welcome-top-text">
              <div id="welcome-title" className="welcome-top-title">Your Welcome Gift</div>
              <div className="welcome-top-sub">Exclusive discount on your first original piece from Fonkiart.</div>
            </div>
          </div>
          <div className="welcome-body">
            {greeting && <p className="welcome-greeting"><span>{greeting}</span></p>}
            {!submitted ? (
              <>
                <p>Enter your email and we'll send your unique coupon instantly.</p>
                <input type="email" autoComplete="email" aria-label="Your email" aria-invalid={err ? true : undefined} value={email} onChange={e => { setEmail(e.target.value); setErr(""); }} placeholder="your@email.com" onKeyDown={e => e.key === "Enter" && handleSubmit()}
                  style={{ width:"100%", border:"1px solid var(--border)", padding:"11px 14px", fontFamily:"'DM Sans',sans-serif", fontSize:16, marginBottom:8 }} />
                {err && <p role="alert" style={{ color:"#c0392b", fontSize:16, marginBottom:6 }}>{err}</p>}
                <button className="btn-p" style={{ width:"100%", background:"var(--gold)", marginBottom:10, padding:"14px", fontSize:16 }} onClick={handleSubmit} disabled={loading}>
                  {loading ? "Sending…" : "Get My Coupon →"}
                </button>
                <p style={{ fontSize:16, color:"var(--muted)", textAlign:"center" }}>No spam. Unsubscribe anytime.{saving ? " We'll remember your cart with your email." : ""}</p>
                <button type="button" className="welcome-decline" onClick={onDecline || onClose}>No, thank you</button>
              </>
            ) : (
              <>
                <div role="status">
                  <p>Check your inbox! Your welcome code is on its way to <strong style={{ overflowWrap:"anywhere" }}>{email.trim()}</strong>.</p>
                  <p style={{ fontSize:16, color:"#5b4a5c", marginBottom:10 }}>One use only · tied to your email. For your privacy, codes only go to their own email, and never to one that turned off coupon emails.</p>
                </div>
                <button className="btn-p" style={{ width:"100%", background:"var(--gold)", padding:"14px", fontSize:16 }} onClick={onClose}>Browse the Collection</button>
                {saving && <SignInLine email={email} onSignIn={onSignIn && ((v) => { onClose(); onSignIn(v); })} />}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
