import { useState } from "react";
import { useOnce } from "../lib/useOnce";

// "Are you sure?", in the page itself, never in one of the browser's own pop-ups (the look of the same
// questions under Orders). onYes does it, and throws when it couldn't: then that is said here and the
// question stays. It leaves the screen only once the shop has really done it.
export default function AskRow({ question, yes, onYes, onNo, danger = true }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const once = useOnce();
  const go = () => once(async () => {
    setBusy(true); setErr("");
    try { await onYes(); } catch (e) { setErr(`That didn't work (${e?.message || "unknown error"}). Nothing changed.`); setBusy(false); }
  });
  return (
    <div className="mark-paid-ask admin-ask" role="group" aria-label={question}>
      <span>{question}</span>
      <button type="button" className={`tap ${danger ? "ask-danger" : "mark-paid-yes"}`} onClick={go} disabled={busy}>{busy ? "One moment…" : yes}</button>
      <button type="button" className="tap mark-paid-no" onClick={onNo} disabled={busy}>Cancel</button>
      {err && <span className="admin-ask-err" role="alert">{err}</span>}
    </div>
  );
}
