import { useState } from "react";
import PasswordInput from "./PasswordInput";
import PasswordRules from "./PasswordRules";
import { pwRulesMet } from "../lib/pwRules";
import { useOnce } from "../lib/useOnce";
import { useDialog } from "../lib/a11y";

// Opens from a "Choose a new password" email link, for the admin or a customer.
// onSubmit saves the password (and throws with a readable message if it can't).
export default function NewPasswordModal({ title, subtitle, submitLabel, onSubmit, onDone, onClose }) {
  const [pw, setPw]         = useState("");
  const [pw2, setPw2]       = useState("");
  const [err, setErr]       = useState("");
  const [saving, setSaving] = useState(false);

  const once = useOnce();
  const save = () => once(async () => {
    if (!pwRulesMet(pw)) { setErr("That password does not meet all the requirements yet."); return; }
    if (pw !== pw2)      { setErr("Those two do not match."); return; }
    setErr(""); setSaving(true);
    try {
      await onSubmit(pw);
      onDone();
    } catch (e) {
      // A TypeError is fetch itself failing: no internet, the shop out of reach.
      setErr(e instanceof TypeError || e.status >= 500 ? "We couldn't save it just now. Please check your internet and try again." : e.message);
      setSaving(false);
    }
  });

  const box = useDialog(onClose); // a window for the keyboard and a screen reader (src/lib/a11y.js)
  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className="checkout" role="dialog" aria-modal="true" aria-labelledby="new-pw-title" tabIndex={-1} style={{ maxWidth:420 }} onClick={e => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" style={{ position:"absolute", top:18, right:22 }} onClick={onClose}>✕</button>

        <h2 id="new-pw-title" style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:32, fontWeight:300, marginBottom:6 }}>{title}</h2>
        <p className="checkout-sub" style={{ marginBottom:20 }}>{subtitle}</p>

        <div className="fld">
          <label htmlFor="new-pw">New Password</label>
          <PasswordInput id="new-pw" value={pw} onChange={e=>{ setPw(e.target.value); setErr(""); }} placeholder="New password" autoFocus autoComplete="new-password" />
          <PasswordRules value={pw} />
        </div>
        <div className="fld">
          <label htmlFor="new-pw-again">Confirm Password</label>
          <PasswordInput id="new-pw-again" value={pw2} onChange={e=>{ setPw2(e.target.value); setErr(""); }}
            placeholder="Type it again" autoComplete="new-password" onKeyDown={e=>e.key==="Enter"&&save()} />
        </div>
        {err && <p role="alert" style={{ color:"#c0392b", fontSize:16, lineHeight:1.5, marginBottom:10 }}>{err}</p>}
        <button className="btn-p" style={{ width:"100%", background:"var(--sidebar-bg)" }} onClick={save} disabled={saving || !!(pw && !pwRulesMet(pw))}>
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </div>
  );
}
