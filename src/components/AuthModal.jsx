import { useState } from "react";
import { useOnce } from "../lib/useOnce";
import { supabase } from "../lib/supabase";
import { storeCall } from "../lib/store";
import Pic from "./Pic";
import { useDialog } from "../lib/a11y";

export default function AuthModal({ user, onClose, artworks = [] }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const once = useOnce();

  // Their link is sent first: that is what they came for. The shop's own note of the request, with
  // their name on the list, must never hold it up; it is tried again a moment later if it didn't go.
  const noteIt = async (tries = 2) => {
    try { await storeCall("collectors", { email, source: "collectors-request" }); }
    catch (e) {
      console.warn("Collectors request:", e);
      if (tries > 1) setTimeout(() => noteIt(tries - 1), 4000);
    }
  };
  const sendOtp = () => once(async () => {
    if (!email || !email.includes("@")) { setErr("Enter a valid email."); return; }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({ email });
      if (error) { setErr(error.message); setLoading(false); return; }
      noteIt();
      setSent(true);
    } catch { setErr("We couldn't send the link just now. Please try again."); }
    setLoading(false);
  });

  const logout = async () => { await supabase.auth.signOut(); onClose(); };
  // Unsold pieces first, SOLD ones to fill the rest, so the three boxes are always art (Andy, 2026-12-02:
  // "we need the art to be shown either way !"; every piece is sold today). Shown whole, never cropped.
  const withArt = artworks.filter(a => a.image);
  const previewImgs = [...withArt.filter(a => !a.isSold), ...withArt.filter(a => a.isSold)].slice(0, 3);
  const box = useDialog(onClose); // a window for the keyboard and a screen reader (src/lib/a11y.js)

  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className="welcome-modal" role="dialog" aria-modal="true" aria-labelledby="collectors-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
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
          <div style={{ display:"flex", justifyContent:"flex-end", padding:"6px 10px 0" }}>
            <button className="auth-close" aria-label="Close" onClick={onClose} style={{ width:28, height:28, borderRadius:"50%", background:"rgba(0,0,0,.12)", border:"none", cursor:"pointer", color:"var(--ink)", fontSize:16, display:"flex", alignItems:"center", justifyContent:"center" }}>✕</button>
          </div>
          <div className="welcome-top" style={{ padding:"14px 20px 12px" }}>
            <div className="welcome-top-text" style={{ width:"100%" }}>
              <div id="collectors-title" className="welcome-top-title" style={{ fontSize:"clamp(32px,4vw,52px)" }}>Exclusive Collectors<br />Login Form</div>
              <div className="welcome-top-sub" style={{ fontSize:22, marginTop:6, lineHeight:1.4 }}>Private Collectors Showroom<br />Request Secure Access Now</div>
            </div>
          </div>
          <div className="welcome-body" style={{ padding:"14px 22px 18px" }}>
            {user ? (
              <>
                <div className="ok-msg" style={{ marginBottom:16 }}>✓ Signed in as {user.email}</div>
                <p style={{ fontSize:17, color:"var(--muted)", lineHeight:1.65, marginBottom:20 }}>You have full collector access. Enjoy exclusive first looks at new works and private sales.</p>
                <button className="btn-p" style={{ width:"100%", fontSize:16 }} onClick={logout}>Sign Out</button>
              </>
            ) : !sent ? (
              <>
                <p>Enter your email and we'll send a secure sign-in link. No password needed.</p>
                <input type="email" autoComplete="email" aria-label="Your email" aria-invalid={err ? true : undefined} value={email} onChange={e => { setEmail(e.target.value); setErr(""); }} placeholder="your@email.com" onKeyDown={e => e.key === "Enter" && sendOtp()}
                  style={{ width:"100%", border:"1px solid var(--border)", padding:"11px 14px", fontFamily:"'DM Sans',sans-serif", fontSize:16, marginBottom:8 }} />
                {err && <p role="alert" style={{ color:"#c0392b", fontSize:16, lineHeight:1.5, marginBottom:8 }}>{err}</p>}
                <button className="btn-p" style={{ width:"100%", background:"var(--sidebar-bg)", marginBottom:10, padding:"14px", fontSize:16 }} onClick={sendOtp} disabled={loading}>
                  {loading ? "Sending…" : "Send Request →"}
                </button>
                {/* What joining means (Andy, 2026-12-02: the new-art email goes to the collectors): said right under the button, before they press it. */}
                <p style={{ fontSize:16, color:"var(--muted)", lineHeight:1.5, marginBottom:0 }}>We'll also email you when Aliana has new art. Unsubscribe anytime.</p>
              </>
            ) : (
              <>
                <div className="ok-msg" style={{ marginBottom:16 }}>✓ Request sent!</div>
                <p style={{ fontSize:17, color:"var(--muted)", lineHeight:1.65 }}>We sent a secure access link to <strong>{email}</strong>. Click the link in your email to enter the Private Collectors Showroom.</p>
                <button className="btn-p" style={{ width:"100%", background:"var(--gold)", padding:"14px", fontSize:16, marginTop:12 }} onClick={onClose}>Close</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
