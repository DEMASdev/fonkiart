import { useState } from "react";
import { supabase } from "../lib/supabase";
import { adminLogin, requestAdminReset } from "../lib/adminAuth";
import { storeCall } from "../lib/store";
import PasswordInput from "./PasswordInput";
import PasswordRules from "./PasswordRules";
import { pwRulesMet } from "../lib/pwRules";
import { useOnce } from "../lib/useOnce";
import { useDialog } from "../lib/a11y";

const ADMIN_EMAIL = "fonkiart@gmail.com";
// Nobody could check the password (no internet, the shop out of reach): never "incorrect".
const CANT_CHECK = "We couldn't check that just now. Please check your internet and try again.";
// Asked, and the password is not the one: said gently, with the way back in.
const WRONG_PASSWORD = "That email and password don't match. Please try again, or choose “Forgot password?”.";
const linkBtn = { background:"none", border:"none", cursor:"pointer", color:"var(--gold)", fontSize:16, fontFamily:"'DM Sans',sans-serif", textDecoration:"underline", textUnderlineOffset:3, padding:0 };

const TabBtn = ({ label, active, onClick }) => (
  <button onClick={onClick} aria-pressed={active}
    style={{ flex:1, background:"none", border:"none", borderBottom:`2px solid ${active?"var(--ink)":"transparent"}`,
      padding:"12px 0", cursor:"pointer", fontFamily:"'DM Sans',sans-serif", fontSize:16,
      letterSpacing:".08em", textTransform:"uppercase", color:active?"var(--ink)":"var(--muted)",
      fontWeight:active?500:400, transition:"all .2s" }}>
    {label}
  </button>
);

export default function BuyerAuthModal({ onClose, onAdminLogin, onClientLogin, initialEmail = "", notice = "" }) {
  const [tab, setTab] = useState("login"); // "login" | "signup"

  // ── LOGIN STATE ────────────────────────────
  const [loginEmail, setLoginEmail]     = useState(initialEmail);
  const [loginPw, setLoginPw]           = useState("");
  const [loginErr, setLoginErr]         = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [reset, setReset]               = useState(""); // "" | "sending" | "sent" | an error message
  const isAdminEmail = loginEmail.trim().toLowerCase() === ADMIN_EMAIL;

  // ── SIGNUP STATE ───────────────────────────
  const [name, setName]                 = useState("");
  const [signupEmail, setSignupEmail]   = useState("");
  const [signupPw, setSignupPw]         = useState("");
  const [signupPw2, setSignupPw2]       = useState("");
  const [signupErr, setSignupErr]       = useState("");
  const [signupLoading, setSignupLoading] = useState(false);

  // ── VERIFICATION STATE ─────────────────────
  const [step, setStep]                 = useState("form"); // "form" | "verify" | "success"
  const [verifyCode, setVerifyCode]     = useState("");
  const [verifyErr, setVerifyErr]       = useState("");
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [resending, setResending]       = useState(false);
  const [resent, setResent]             = useState(false);
  const [resendErr, setResendErr]       = useState("");
  const onceIn = useOnce(), onceUp = useOnce(), onceVerify = useOnce(), onceForgot = useOnce(), onceResend = useOnce();

  // ── LOGIN ──────────────────────────────────
  const handleLogin = () => onceIn(async () => {
    if (!loginEmail || !loginPw) { setLoginErr("Enter your email and password."); return; }
    setLoginErr(""); setLoginLoading(true);
    let unreached = false; // one of the places a password is kept couldn't be asked

    // Admin shortcut — checked server-side, never compared in the browser
    if (isAdminEmail) {
      const isAdmin = await adminLogin(loginPw);
      if (isAdmin) { onAdminLogin(); return; }
      if (isAdmin === null) unreached = true;
    }

    // Supabase Auth (new buyer accounts)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim().toLowerCase(),
        password: loginPw,
      });
      if (!error) { onClose(); return; } // onAuthStateChange handles routing
      if (!(error.status >= 400 && error.status < 500)) unreached = true;
    } catch { unreached = true; /* fall through to legacy */ }

    // Legacy fallback: passwords set by hand on the Clients table (checked on the server,
    // so the stored password never reaches the browser)
    try {
      const r = await storeCall("legacy-login", { email: loginEmail, password: loginPw });
      if (r.ok && r.client) { onClientLogin(r.client); return; }
    } catch (e) { console.warn("Legacy login:", e); if (e.status !== 400) unreached = true; }

    setLoginErr(unreached ? CANT_CHECK : WRONG_PASSWORD);
    setLoginLoading(false);
  });

  // ── FORGOT PASSWORD ────────────────────────
  // The admin's link goes to the admin inbox; a customer's covers both kinds of
  // customer password (a "Create Account" sign-in and a collectors password).
  const handleForgot = () => onceForgot(async () => {
    const email = loginEmail.trim().toLowerCase();
    if (!email.includes("@")) { setReset("Type your email above first."); return; }
    setReset("sending");
    try {
      if (isAdminEmail) await requestAdminReset(email);
      else await storeCall("reset-request", { email });
      setReset("sent");
    } catch (e) { setReset(e instanceof TypeError || e.status >= 500 ? CANT_CHECK : e.message); } // a TypeError: fetch itself failed
  });

  // ── SIGN UP ────────────────────────────────
  const handleSignup = () => onceUp(async () => {
    if (!name.trim())                         { setSignupErr("Enter your name."); return; }
    if (!signupEmail.includes("@"))           { setSignupErr("Enter a valid email address."); return; }
    if (!pwRulesMet(signupPw))                { setSignupErr("That password does not meet all the requirements yet."); return; }
    if (signupPw !== signupPw2)               { setSignupErr("Those two do not match."); return; }

    setSignupErr(""); setSignupLoading(true);

    const { data, error } = await supabase.auth.signUp({
      email: signupEmail.trim().toLowerCase(),
      password: signupPw,
      options: { data: { name: name.trim(), role: "buyer" } },
    });

    if (error) {
      setSignupErr(error.status >= 400 && error.status < 500 ? error.message : "We couldn't create your account just now. Please check your internet and try again.");
      setSignupLoading(false); return;
    }

    // Session returned immediately = email confirmation is disabled in Supabase
    if (data.session) { onClose(); return; }

    // Email confirmation required → show OTP entry
    setSignupLoading(false);
    setStep("verify");
  });

  // ── VERIFY OTP ─────────────────────────────
  const handleVerify = () => onceVerify(async () => {
    const token = verifyCode.trim();
    if (token.length < 4) { setVerifyErr("Enter the code from your email."); return; }
    setVerifyErr(""); setVerifyLoading(true);

    const { error } = await supabase.auth.verifyOtp({
      email: signupEmail.trim().toLowerCase(),
      token,
      type: "signup",
    });

    if (error) {
      setVerifyErr(error.status >= 400 && error.status < 500 ? "Invalid or expired code. Check your email and try again." : CANT_CHECK);
      setVerifyLoading(false);
      return;
    }

    // Verified! onAuthStateChange will fire and route to buyer-dashboard
    setVerifyLoading(false);
    setStep("success");
    setTimeout(() => onClose(), 3000); // auto-close after celebration
  });

  // ── RESEND CODE ────────────────────────────
  const handleResend = () => onceResend(async () => {
    setResending(true); setResent(false); setResendErr("");
    const { error } = await supabase.auth.resend({ type: "signup", email: signupEmail.trim().toLowerCase() });
    setResending(false);
    // "Sent" only when it was.
    if (error) { setResendErr("We couldn't send a new code just now. Please try again in a minute."); return; }
    setResent(true);
    setTimeout(() => setResent(false), 4000);
  });

  const goTab = (id) => { setTab(id); setLoginErr(""); setSignupErr(""); setStep("form"); };

  const box = useDialog(onClose); // a window for the keyboard and a screen reader (src/lib/a11y.js)
  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className="checkout" role="dialog" aria-modal="true" aria-labelledby="account-title" tabIndex={-1} style={{ maxWidth:420 }} onClick={e => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" style={{ position:"absolute", top:18, right:22 }} onClick={onClose}>✕</button>

        <h2 id="account-title" style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:32, fontWeight:300, marginBottom:6 }}>My Account</h2>
        <p className="checkout-sub" style={{ marginBottom:20 }}>Fonkiart · Original Art & Fine Art Prints</p>

        {/* ── TABS (only show during form step) ── */}
        {step === "form" && (
          <div style={{ display:"flex", borderBottom:"1px solid var(--border)", marginBottom:24 }}>
            <TabBtn label="Sign In"        active={tab==="login"}  onClick={() => goTab("login")} />
            <TabBtn label="Create Account" active={tab==="signup"} onClick={() => goTab("signup")} />
          </div>
        )}

        {/* ══════════════ LOGIN TAB ══════════════ */}
        {tab === "login" && step === "form" && (
          <>
            {notice && <p style={{ color:"var(--ok)", fontSize:16, lineHeight:1.5, marginBottom:14 }}>✓ {notice}</p>}
            <div className="fld">
              <label htmlFor="acct-login-email">Email</label>
              <input id="acct-login-email" type="email" value={loginEmail} onChange={e=>{ setLoginEmail(e.target.value); setLoginErr(""); setReset(""); }}
                placeholder="your@email.com" onKeyDown={e=>e.key==="Enter"&&handleLogin()} autoFocus />
            </div>
            <div className="fld">
              <label htmlFor="acct-login-pw">Password</label>
              <PasswordInput id="acct-login-pw" value={loginPw} onChange={e=>{ setLoginPw(e.target.value); setLoginErr(""); }}
                placeholder="Password" onKeyDown={e=>e.key==="Enter"&&handleLogin()} />
            </div>
            <p style={{ fontSize:16, lineHeight:1.5, color:"var(--muted)", marginTop:-4, marginBottom:14, textAlign:"right" }}>
              {reset === "sent"
                ? <span style={{ color:"var(--ok)" }}>{isAdminEmail
                    ? `✓ Reset link sent to ${ADMIN_EMAIL}. It works once, for 30 minutes.`
                    : "✓ If that email has an account, a reset link is on its way. It works once, for 30 minutes."}</span>
                : <button className="tap" onClick={handleForgot} disabled={reset === "sending"} style={linkBtn}>
                    {reset === "sending" ? "Sending…" : "Forgot password?"}
                  </button>}
              {reset && reset !== "sending" && reset !== "sent" && <span role="alert" style={{ display:"block", color:"#c0392b", marginTop:6 }}>{reset}</span>}
            </p>
            {loginErr && <p role="alert" style={{ color:"#c0392b", fontSize:16, lineHeight:1.5, marginBottom:10 }}>{loginErr}</p>}
            <button className="btn-p" style={{ width:"100%", background:"var(--sidebar-bg)", marginBottom:12 }}
              onClick={handleLogin} disabled={loginLoading}>
              {loginLoading ? "Signing in…" : "Sign In →"}
            </button>
            <p style={{ fontSize:16, lineHeight:1.5, color:"var(--muted)", textAlign:"center" }}>
              No account?{" "}
              <button className="tap" onClick={() => setTab("signup")} style={linkBtn}>Create one free</button>
            </p>
          </>
        )}

        {/* ══════════════ SIGN UP FORM ══════════════ */}
        {tab === "signup" && step === "form" && (
          <>
            <div className="fld">
              <label htmlFor="acct-name">Full Name</label>
              <input id="acct-name" type="text" autoComplete="name" value={name} onChange={e=>{ setName(e.target.value); setSignupErr(""); }}
                placeholder="Jane Smith" autoFocus />
            </div>
            <div className="fld">
              <label htmlFor="acct-signup-email">Email</label>
              <input id="acct-signup-email" type="email" value={signupEmail} onChange={e=>{ setSignupEmail(e.target.value); setSignupErr(""); }}
                placeholder="your@email.com" />
            </div>
            <div className="fld">
              <label htmlFor="acct-signup-pw">Password</label>
              <PasswordInput id="acct-signup-pw" value={signupPw} onChange={e=>{ setSignupPw(e.target.value); setSignupErr(""); }}
                placeholder="Create a password" autoComplete="new-password" />
              <PasswordRules value={signupPw} />
            </div>
            <div className="fld">
              <label htmlFor="acct-signup-pw2">Confirm Password</label>
              <PasswordInput id="acct-signup-pw2" value={signupPw2} onChange={e=>{ setSignupPw2(e.target.value); setSignupErr(""); }}
                placeholder="Repeat password" autoComplete="new-password" onKeyDown={e=>e.key==="Enter"&&handleSignup()} />
            </div>
            {signupErr && <p role="alert" style={{ color:"#c0392b", fontSize:16, lineHeight:1.5, marginBottom:10 }}>{signupErr}</p>}
            <button className="btn-p" style={{ width:"100%", background:"var(--sidebar-bg)", marginBottom:12 }}
              onClick={handleSignup} disabled={signupLoading || !!(signupPw && !pwRulesMet(signupPw))}>
              {signupLoading ? "Creating account…" : "Create Account →"}
            </button>
            <p style={{ fontSize:16, lineHeight:1.5, color:"var(--muted)", textAlign:"center" }}>
              Already have an account?{" "}
              <button className="tap" onClick={() => setTab("login")} style={linkBtn}>Sign in</button>
            </p>
          </>
        )}

        {/* ══════════════ VERIFY OTP ══════════════ */}
        {step === "verify" && (
          <div>
            <div style={{ textAlign:"center", marginBottom:24 }}>
              <div style={{ fontSize:36, marginBottom:12 }} aria-hidden="true">📬</div>
              <h3 style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:28, fontWeight:300, color:"var(--ink)", marginBottom:8 }}>Check your inbox</h3>
              <p style={{ fontSize:17, color:"var(--muted)", lineHeight:1.6 }}>
                We sent a verification code to<br />
                <strong style={{ color:"var(--ink)" }}>{signupEmail}</strong>
              </p>
              <p style={{ fontSize:16, color:"var(--muted)", marginTop:10, lineHeight:1.55 }}>
                Enter the code below, or click the link in the email — either works.
              </p>
            </div>

            <div className="fld">
              <label htmlFor="acct-code" style={{ textAlign:"center", display:"block" }}>Verification Code</label>
              <input
                id="acct-code"
                type="text"
                inputMode="numeric"
                value={verifyCode}
                onChange={e => { setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 8)); setVerifyErr(""); }}
                placeholder="Enter your code"
                className="otp-input"
                autoComplete="one-time-code"
                autoFocus
                style={{ textAlign:"center", fontSize:22, letterSpacing:"0.3em", fontFamily:"monospace" }}
                onKeyDown={e => e.key === "Enter" && handleVerify()}
              />
            </div>

            {verifyErr && <p role="alert" style={{ color:"#c0392b", fontSize:16, lineHeight:1.5, marginBottom:10, textAlign:"center" }}>{verifyErr}</p>}

            <button className="btn-p" style={{ width:"100%", background:"var(--sidebar-bg)", marginBottom:14 }}
              onClick={handleVerify} disabled={verifyLoading}>
              {verifyLoading ? "Verifying…" : "Verify My Account →"}
            </button>

            <p style={{ fontSize:16, lineHeight:1.5, color:"var(--muted)", textAlign:"center" }}>
              Didn't get the email?{" "}
              <button className="tap" onClick={handleResend} disabled={resending} style={linkBtn}>
                {resending ? "Sending…" : resent ? "✓ Sent!" : "Resend code"}
              </button>
              {resendErr && <span role="alert" style={{ display:"block", color:"#c0392b", marginTop:6 }}>{resendErr}</span>}
            </p>
          </div>
        )}

        {/* ══════════════ SUCCESS ══════════════ */}
        {step === "success" && (
          <div role="status" style={{ textAlign:"center", padding:"8px 0 4px" }}>
            <div style={{ fontSize:40, marginBottom:16 }} aria-hidden="true">🎉</div>
            <h3 style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:30, fontWeight:300, color:"var(--ink)", marginBottom:10 }}>Email Verified!</h3>
            <p style={{ fontSize:17, color:"var(--muted)", lineHeight:1.6, marginBottom:8 }}>
              Congratulations on your new account.
            </p>
            <p style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:22, color:"var(--gold)", lineHeight:1.4 }}>
              Welcome to Fonkiart —<br />
              Original Art & Fine Art Prints
            </p>
            <p style={{ fontSize:16, color:"var(--muted)", marginTop:16 }}>Taking you to your account…</p>
          </div>
        )}
      </div>
    </div>
  );
}
