import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { GROUPS, cleanChoice, isNewPiece, people, sentWords, tally } from "../lib/newArt";
import "../newArt.css";

// "Tell collectors" on a new piece's row in Admin -> Artworks (Andy, 2026-12-02, "112bm build it yes !"):
// one short email with the piece's picture and a link, each with the person's own Unsubscribe link
// (api/_lib/newArtEmail.js). Aliana picks who gets it, each time (Andy, 2026-12-09: "Aliana should be able
// to select A or B or All or etc etc !!"): any mix of the groups, or all of them, and "only people who
// like" the piece's category. Each group shows how many it holds; the total counts each person once, and
// says how many were skipped because they unsubscribed. Nothing is ever sent by saving a piece: only here,
// on her press, after she has seen the email itself and the number, in the page's own box (never the
// browser's pop-up). "Send me a test copy" sends one to the shop's own inbox. Once per piece: afterwards
// its row says when it went, and to how many; her groups are ticked for her the next time.
// When it is offered, the groups and the counting: src/lib/newArt.js.

// Which pieces went: asked once for the whole list, shared by its rows.
const shared = { value: null, asking: null, rows: new Set() };
const tell = (v) => { shared.value = v; for (const set of shared.rows) set(v); };
function ask() {
  shared.asking ||= adminAction("newart-status")
    .catch((e) => { console.warn("Tell collectors:", e?.message || e); return { ready: false, sent: {} }; })
    .then((v) => { tell(v); return v; });
  return shared.asking;
}
const markSent = (id, note) => tell({ ...(shared.value || {}), sent: { ...(shared.value?.sent || {}), [String(id)]: note } });

// A group's name, with the piece's own category where it has one.
const nameOf = (g, category) => (g.same ? `First look: asked on a ${category} piece` : g.label);

export default function TellCollectors({ item }) {
  const [status, setStatus] = useState(shared.value);
  const [open, setOpen] = useState(false);
  const [mail, setMail] = useState(null); // { ready, subject, html, category, people, choice, sent } | { err }
  const [choice, setChoice] = useState(null); // { groups, likes }: what is ticked
  const [busy, setBusy] = useState(""); // "send" | "test" while one is on its way
  const [said, setSaid] = useState(null); // what Send did: { ok, text }
  const [tested, setTested] = useState(null); // what the test copy did: { ok, text }
  const going = useRef(false);
  const head = useRef(null);

  useEffect(() => {
    shared.rows.add(setStatus);
    ask();
    return () => { shared.rows.delete(setStatus); };
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    head.current?.focus?.();
    const esc = (e) => { if (e.key === "Escape" && !going.current) setOpen(false); };
    globalThis.addEventListener?.("keydown", esc);
    return () => globalThis.removeEventListener?.("keydown", esc);
  }, [open]);

  const done = status?.sent?.[String(item.id)];
  if (done && !open) return <p className="newart-sent" role="status">{sentWords(done)}</p>;
  if (!done && !isNewPiece(item)) return null;

  const look = () => {
    setOpen(true); setMail(null); setSaid(null); setTested(null); setChoice(null);
    adminAction("newart-preview", { id: item.id })
      .then((m) => { setMail(m); setChoice(cleanChoice(m.choice)); if (m.sent) markSent(item.id, m.sent); })
      .catch((e) => setMail({ err: `The email couldn't be made (${e?.message || "unknown error"}). Please try again.` }));
  };

  const category = mail?.category || "";
  const shown = GROUPS.filter((g) => !g.same || category); // "asked on a <category> piece" needs one
  const picked = choice ? { groups: choice.groups.filter((k) => shown.some((g) => g.key === k)), likes: !!category && choice.likes } : { groups: [], likes: false };
  const count = tally(mail?.people || [], picked);
  const all = shown.every((g) => picked.groups.includes(g.key));
  const tick = (key) => setChoice((c) => ({ ...c, groups: c.groups.includes(key) ? c.groups.filter((k) => k !== key) : [...c.groups, key] }));
  const tickAll = () => setChoice((c) => ({ ...c, groups: all ? [] : shown.map((g) => g.key) }));
  const tickLikes = () => setChoice((c) => ({ ...c, likes: !c.likes }));

  const send = async () => {
    if (going.current || !mail?.ready || !count.to) return;
    going.current = true; setBusy("send"); setSaid(null);
    try {
      const r = await adminAction("newart-send", { id: item.id, choice: picked, count: count.to });
      if (r.sent) {
        const note = { at: r.at, sent: r.count, failed: r.failed, choice: r.choice };
        setSaid({ ok: true, text: sentWords(note) + (r.noted === false ? " (The shop couldn't note it, so press Send no more.)" : "") });
        markSent(item.id, note);
      } else if (r.why === "count") {
        setSaid({ ok: false, text: `The number changed while you looked: these groups hold ${people(r.count)} now. Nothing was sent. The counts below are fresh: press Send again if that's right.` });
        await adminAction("newart-preview", { id: item.id }).then(setMail).catch(() => setMail((m) => ({ ...m, ready: false, why: "" })));
      } else if (r.why === "already") {
        setSaid({ ok: true, text: `Already done: ${sentWords(r.note)}` });
        markSent(item.id, r.note);
      }
    } catch (e) {
      setSaid({ ok: false, text: `Nothing was sent (${e?.message || "unknown error"}).` });
    } finally {
      going.current = false; setBusy("");
    }
  };
  const test = async () => {
    if (going.current || !mail?.html) return;
    going.current = true; setBusy("test"); setTested(null);
    try {
      await adminAction("newart-test", { id: item.id });
      setTested({ ok: true, text: "✓ A test copy went to the shop's inbox. It doesn't count as sending." });
    } catch (e) {
      setTested({ ok: false, text: `The test copy didn't go (${e?.message || "unknown error"}).` });
    } finally {
      going.current = false; setBusy("");
    }
  };
  const close = () => { if (!going.current) setOpen(false); };
  const over = said?.ok && !busy;
  const canPick = mail?.ready && !mail.sent && !over && choice;

  return (
    <>
      {!done && <button type="button" className="btn-s newart-btn" onClick={look}>✉ Tell collectors</button>}
      {open && (
        <div className="newart-bg" onClick={close}>
          <div className="newart-panel" role="dialog" aria-modal="true" aria-label={`Tell collectors about “${item.title}”`} onClick={(e) => e.stopPropagation()}>
            <h3 ref={head} tabIndex={-1}>Tell collectors about “{item.title}”</h3>
            {!mail && <p className="newart-line">Making the email…</p>}
            {mail?.err && <p className="newart-err" role="alert">{mail.err}</p>}
            {mail?.html && <>
              <p className="newart-line"><strong>Subject:</strong> {mail.subject}</p>
              <iframe className="newart-preview" title="The email, as collectors get it" srcDoc={mail.html} sandbox="" />
            </>}
            {mail && !mail.err && !mail.ready && mail.why && <p className="newart-err" role="alert">{mail.why}</p>}
            {mail?.ready && mail.sent && !said && <p className="newart-done" role="status">{sentWords(mail.sent)}</p>}
            {canPick && (
              <fieldset className="newart-who">
                <legend>Who gets it</legend>
                <label className="newart-pick newart-all">
                  <input type="checkbox" checked={all} onChange={tickAll} disabled={!!busy} />
                  <span className="newart-name">All of the above</span>
                </label>
                {shown.map((g) => (
                  <label key={g.key} className="newart-pick">
                    <input type="checkbox" checked={picked.groups.includes(g.key)} onChange={() => tick(g.key)} disabled={!!busy} />
                    <span className="newart-name">{nameOf(g, category)}<span className="newart-how">{g.how}</span></span>
                    <span className="newart-n" aria-label={people(count.per[g.key])}>{count.per[g.key]}</span>
                  </label>
                ))}
                {category && (
                  <label className="newart-pick newart-likes">
                    <input type="checkbox" checked={picked.likes} onChange={tickLikes} disabled={!!busy} />
                    <span className="newart-name">Only people who like {category}<span className="newart-how">They bought one, asked for a first look on one, or saved one in their cart</span></span>
                  </label>
                )}
              </fieldset>
            )}
            {canPick && (count.to > 0
              ? <p className="newart-count">This email goes to <strong>{people(count.to)}</strong>, each once, each with their own Unsubscribe link. It can be sent only once for this piece.</p>
              : <p className="newart-count">{picked.groups.length ? "Nobody in the groups ticked." : "Tick who gets it."}</p>)}
            {canPick && count.skipped > 0 && <p className="newart-skipped">{count.skipped} skipped: unsubscribed.</p>}
            {said && <p className={said.ok ? "newart-done" : "newart-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>}
            {tested && <p className={tested.ok ? "newart-done" : "newart-err"} role={tested.ok ? "status" : "alert"}>{tested.text}</p>}
            <div className="newart-acts">
              {canPick && count.to > 0 && <button type="button" className="btn-p newart-send" onClick={send} disabled={!!busy}>{busy === "send" ? "Sending…" : `Send to ${people(count.to)}`}</button>}
              {mail?.html && !over && <button type="button" className="btn-s" onClick={test} disabled={!!busy}>{busy === "test" ? "Sending the test…" : "Send me a test copy"}</button>}
              <button type="button" className="btn-s" onClick={close} disabled={!!busy}>{over || mail?.sent ? "Close" : "Cancel"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
