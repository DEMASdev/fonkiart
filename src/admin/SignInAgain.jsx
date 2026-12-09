import { useState } from "react";
import { adminLogin, SIGN_IN_AGAIN } from "../lib/adminAuth";
import PasswordInput from "../components/PasswordInput";

// Admin's sign-in ended while she was working (src/lib/adminDb.js heard a 401): the password box comes
// to her, in the page, over whatever she was doing, which stays open underneath with everything typed in
// it. Never one of the browser's pop-ups. Signed in again: the box goes, and Save / Add works again with
// the new sign-in. "Not now" closes it; the next save that is refused brings it back.
export default function SignInAgain({ onDone, onLater }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    if (busy || !pw) return;
    setBusy(true); setErr("");
    const ok = await adminLogin(pw);
    setBusy(false);
    if (ok) { setPw(""); onDone?.(); return; }
    setErr(ok === null ? "We couldn't check the password just now. Please check your internet and try again." : "That password isn't right. Please try again.");
  };

  return (
    <div className="art-leave-bg admin-again-bg">
      <div className="art-leave admin-again" role="alertdialog" aria-modal="true" aria-labelledby="admin-again-q"
        onKeyDown={e => { if (e.key === "Escape") onLater?.(); }}>
        <p id="admin-again-q" className="art-leave-q">{SIGN_IN_AGAIN}</p>
        <div className="fld">
          <label htmlFor="admin-again-pw">Password</label>
          <PasswordInput id="admin-again-pw" value={pw} placeholder="Password" autoFocus autoComplete="current-password"
            onChange={e => { setPw(e.target.value); setErr(""); }}
            onKeyDown={e => { if (e.key === "Enter") signIn(); }} />
          {err && <p className="admin-ask-err" role="alert" style={{ marginTop:8 }}>{err}</p>}
        </div>
        <div className="art-leave-btns">
          <button type="button" className="btn-p" onClick={signIn} disabled={busy || !pw}>{busy ? "Checking…" : "Sign in"}</button>
          <button type="button" className="art-btn-plain" onClick={() => onLater?.()} disabled={busy}>Not now</button>
        </div>
      </div>
    </div>
  );
}
