import { useState } from "react";
import { adminAction } from "../lib/adminDb";
import { useOnce } from "../lib/useOnce";
import { ACT_WORDS, OUTSIDE, erasePlan, nothingKept, personText, placesEmpty, placesWithSomething, somethingToErase } from "../lib/personFind";
import "./privacy.css";

// Admin -> Privacy: "Find a person" (Andy, 2026-12-02: "build it yes ... but dig deeper first"). The
// Privacy page promises: "Write to us with the email you gave us. We'll show you what we keep about you,
// fix it or erase it." Type the email: everything the shop keeps for it, place by place (the server
// reads it: api/_lib/erasePerson.js). "Copy what we keep" is the answer to send them. "Erase this
// person…" opens a panel here in the page (never a browser pop-up) saying what goes, what stays and
// why; "Yes, erase it" does it, and the result says, place by place, what was done. Never "Erased"
// when a part wasn't. Outside the shop (Gmail, Brevo, Stripe) is a short list done by hand.
// act: the admin action (adminDb.js adminAction), a stand-in in the tests and pictures.
export default function PrivacyTab({ act = adminAction }) {
  const [email, setEmail] = useState("");
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState("");
  const once = useOnce();

  const find = (who = email) => once(async () => {
    setBusy("find"); setErr(""); setAsking(false); setResult(null); setCopied("");
    try { setFound(await act("person-find", { email: who })); }
    catch (e) { setFound(null); setErr(e?.message || "That didn't work. Nothing changed."); }
    finally { setBusy(""); }
  });

  const erase = () => once(async () => {
    setBusy("erase"); setErr("");
    try { setResult(await act("person-erase", { email: found.email, plan: found.plan })); setAsking(false); }
    catch (e) { setErr(`${e?.message || "That didn't work."}`); }
    finally { setBusy(""); }
  });

  const copy = async () => {
    const text = personText(found);
    try { await navigator.clipboard.writeText(text); setCopied("ok"); } catch { setCopied(text); }
  };

  const plan = found ? erasePlan(found) : null;
  const waits = found?.waits || [];
  return (
    <div className="crm-wrap pv">
      <div className="crm-header"><span className="crm-title">Find a person</span></div>
      <p className="pv-lead">
        Type the email someone gave the shop. You see everything the shop keeps for it, place by place, and
        can copy it to send them. Then you can erase it in one go. A sale stays, for taxes, without their
        name and contact.
      </p>
      <form className="pv-find" onSubmit={(e) => { e.preventDefault(); find(); }}>
        <label htmlFor="pv-email">Their email</label>
        <div className="pv-find-row">
          <input id="pv-email" type="email" autoCapitalize="none" autoComplete="off" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
          <button type="submit" className="btn-p" disabled={!!busy || !email.trim()}>{busy === "find" ? "Looking…" : "Find"}</button>
        </div>
      </form>
      {err && !asking && <p className="pv-err" role="alert">⚠ {err}</p>}

      {found && !result && (
        <div className="pv-found">
          <h2 className="pv-h">What the shop keeps for <span className="pv-email">{found.email}</span></h2>
          <p className="pv-sub">Found by this email only. Anything they sent from another email is not here.</p>

          {waits.length > 0 && (
            <div className="pv-box pv-wait" role="alert">
              <h3>Can&apos;t erase yet</h3>
              <ul>{waits.map(w => <li key={w.id}><span>{w.line}</span><b>{w.why}</b></li>)}</ul>
            </div>
          )}

          {nothingKept(found)
            ? <p className="pv-nothing">The shop keeps nothing for this email. Gmail and Brevo can still hold their emails: check them by hand (the list below).</p>
            : placesWithSomething(found).map(p => (
              <section key={p.key} className={`pv-place pv-act-${p.act}`}>
                <header>
                  <h3>{p.title}</h3>
                  <span className="pv-count">{p.error ? "?" : p.count}</span>
                  <span className="pv-tag">{p.error ? "Couldn't be read" : ACT_WORDS[p.act]}</span>
                </header>
                {p.error
                  ? <p className="pv-err">This place couldn&apos;t be read just now ({p.error}). Erasing leaves it as it is and says so.</p>
                  : <ul>{p.items.map(i => <li key={i.id}>{i.line}</li>)}</ul>}
                {p.why && <p className="pv-why">{p.why}</p>}
              </section>
            ))}
          {!nothingKept(found) && placesEmpty(found).length > 0 && (
            <p className="pv-empty">Checked, nothing there: {placesEmpty(found).map(p => p.title).join(" · ")}.</p>
          )}

          {nothingKept(found) && <Outside />}

          {!nothingKept(found) && !asking && (
            <div className="pv-actions">
              <button type="button" className="btn-s" onClick={copy}>Copy what we keep</button>
              {somethingToErase(found) && (
                <button type="button" className="pv-erase" disabled={waits.length > 0 || !!busy} onClick={() => setAsking(true)}>Erase this person…</button>
              )}
            </div>
          )}
          {copied === "ok" && <p className="pv-said" role="status">Copied. Paste it into your reply to them.</p>}
          {copied && copied !== "ok" && (
            <div className="pv-copybox">
              <label htmlFor="pv-copy">Copy this into your reply to them:</label>
              <textarea id="pv-copy" readOnly value={copied} rows={8} onFocus={(e) => e.target.select()} />
            </div>
          )}

          {asking && (
            <div className="pv-box pv-panel" role="group" aria-label={`Erase ${found.email}?`}>
              <h3>{`Erase ${found.email}?`}</h3>
              <div className="pv-cols">
                <div>
                  <h4>Erased now</h4>
                  <ul>{plan.goes.map(g => <li key={g}>{g}</li>)}</ul>
                </div>
                <div>
                  <h4>Kept, and why</h4>
                  {plan.stays.length ? <ul>{plan.stays.map(s => <li key={s}>{s}</li>)}</ul> : <p>Nothing.</p>}
                </div>
              </div>
              <p className="pv-warn">This can&apos;t be undone. Gmail, Brevo and Stripe are done by hand: their list comes next.</p>
              {err && <p className="pv-err" role="alert">⚠ {err}</p>}
              <div className="pv-actions">
                <button type="button" className="pv-erase" onClick={erase} disabled={!!busy}>{busy === "erase" ? "Erasing…" : "Yes, erase it"}</button>
                <button type="button" className="btn-s" onClick={() => setAsking(false)} disabled={!!busy}>Cancel</button>
                {err && <button type="button" className="btn-s" onClick={() => find(found.email)} disabled={!!busy}>Look again</button>}
              </div>
            </div>
          )}
        </div>
      )}

      {result && (
        <div className={`pv-box pv-result ${result.complete ? "is-done" : "is-partial"}`} role="status">
          <h2 className="pv-h">{result.complete ? "Erased: " : "NOT fully erased: "}<span className="pv-email">{result.email}</span></h2>
          {!result.complete && (
            <p className="pv-partial">Some parts were done and some were not (marked ✗ below). Press Look again, then erase again: what was done is not done twice.</p>
          )}
          <ul className="pv-steps">
            {result.steps.map(s => (
              <li key={s.key} className={s.ok ? "is-ok" : "is-no"}>
                <span className="pv-mark" aria-hidden="true">{s.ok ? "✓" : "✗"}</span>
                <span><b>{s.title}</b>: {s.did}{s.error && <span className="pv-step-err"> ({s.error})</span>}</span>
              </li>
            ))}
          </ul>
          <Outside />
          <div className="pv-actions">
            <button type="button" className="btn-s" onClick={() => find(result.email)} disabled={!!busy}>Look again</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Outside() {
  return (
    <div className="pv-outside">
      <h3>By hand, outside the shop</h3>
      <ol>{OUTSIDE.map(([where, what]) => <li key={where}><b>{where}</b><span>{what}</span></li>)}</ol>
    </div>
  );
}
