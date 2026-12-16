import { useEffect, useRef, useState } from "react";
import { guessContact, tidyText, doubtfulKeys } from "../lib/pasteContact";
import { readPictureText, pictureIn } from "../lib/pictureText";
import { smarterRead, costWords, aiFacts } from "../lib/aiReader";
import InfoTip from "./InfoTip";
import "./adminTight.css";
import "./pictureIntake.css";

// "Paste the collector's details", at the top of a new client in Admin -> Orders (Andy, 2026-12-14: "there should be an
// intuitive text box area where i can paste info and try to guess organize the info of the new client then i can save
// or fix it"). Paste a block from an email, a message or a label: the boxes below fill in at once, each one it filled
// marked softly in pink until it is touched. Nothing is saved until the order is; every box stays editable; whatever
// it could not place stays in sight; Clear puts the boxes back as they were. All in this browser (src/lib/
// pasteContact.js): no outside service, nothing sent anywhere (a handwritten photo excepted, below).
// A picture too (Andy, 2026-12-16, "From a picture"): a screenshot or a photo pasted or dropped here, or chosen with
// Picture, is read in this browser (src/lib/pictureText.js) and its words fill the boxes the same way. The picture
// stays beside the box, small, to check against (a tap shows it larger); it is never uploaded or kept. The box holds
// what was read, tidied (tidyText: the phone's status bar, the chat's own words and the times set aside).
//   onFill(fields, keys): fields as guessContact gives them ({ first, last, email, phone, street, city, state, zip,
//   country }), keys the ones it found. onClear(): put the boxes back.
//   given: { text, picture, doubts, ai, failed } from "From a picture" (PictureIntake.jsx): read already, filled in as it
//   arrives.
// Handwriting (Andy, 2026-12-16, 291a): a PHOTO the free reader was unsure of, read by Claude, Anthropic's AI, when
// DEMAS's key is set (src/lib/aiReader.js). Its fields fill the boxes directly (each pink until touched, the ones it was
// unsure of named first, an empty one left empty: nothing invented), the box holds the note's lines as Claude read
// them, and one quiet line says so with what it cost and a "?" for what, why, how much and up to how much (his rule,
// 2026-12-14: "if there's a fee ... the admin should know how much what why for up to how much"). If it couldn't help,
// one calm line, and the free reader's result as before.
// Smarter (Andy, 2026-12-16: "the picture reading should be smarter!!"): text from a picture is read with the reader's
// known slips mended (guessContact's picture mode), and the boxes holding the words it was least sure of are named, so
// the eye goes there first; every box it filled stays pink until touched.
let made = 0;
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const NAMES = { first: "first name", last: "last name", email: "email", phone: "phone", street: "street", city: "city", state: "state", zip: "ZIP", country: "country" };
const ORDER = Object.keys(NAMES);
// The handwriting reader's four facts, behind its "?" (src/lib/aiReader.js aiFacts).
const AiFacts = ({ cost }) => aiFacts(cost).map(([k, v], i) => <span key={k}>{i > 0 && <br />}<strong>{k}:</strong> {v}</span>);

export default function PasteToFill({ onFill, onClear, only, given }) {
  const [text, setText] = useState("");
  const [said, setSaid] = useState(null); // { keys, left, picture, unsure, ai }
  const [pic, setPic] = useState(null);   // { url, name }: the picture it was read from
  const [reading, setReading] = useState(false);
  const [big, setBig] = useState(false);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);
  const [calm, setCalm] = useState("");   // the handwriting reader couldn't help: one calm line
  const file = useRef(null), root = useRef(null), view = useRef(null), id = useRef("");
  id.current ||= `paste-fill-${++made}`;
  // The picture is held in memory only while this box is open: let go of it when it is replaced, cleared, or the form
  // closes. Kept in a ref too, so the latest is always the one let go of.
  const held = useRef(null), typed = useRef(""), fromPic = useRef(null), doubts = useRef([]);
  typed.current = text;
  const showPic = (next) => {
    if (held.current && held.current !== next && held.current.url) URL.revokeObjectURL?.(held.current.url);
    held.current = next; setPic(next);
  };
  useEffect(() => () => { if (held.current?.url) URL.revokeObjectURL?.(held.current.url); }, []);
  useEffect(() => { if (big) view.current?.focus?.(); }, [big]);
  const fill = (t, fromPicture = false) => {
    const { fields, guessed, left } = guessContact(t, { picture: fromPicture });
    const keys = only ? guessed.filter((k) => only.includes(k)) : guessed;
    const kept = Object.fromEntries(keys.map((k) => [k, fields[k]]));
    const extra = only ? guessed.filter((k) => !only.includes(k)).map((k) => fields[k]) : [];
    const unsure = fromPicture ? doubtfulKeys(kept, doubts.current).filter((k) => keys.includes(k)) : [];
    setSaid({ keys, left: [...left, ...extra], picture: fromPicture, unsure });
    if (keys.length) onFill(kept, keys);
  };
  // What the handwriting reader read: straight into the boxes. A field it left empty stays empty.
  const fillAi = (ai) => {
    const keys = ORDER.filter((k) => ai.fields?.[k] && (!only || only.includes(k)));
    const kept = Object.fromEntries(keys.map((k) => [k, ai.fields[k]]));
    const unsure = ORDER.filter((k) => (ai.unsure || []).includes(k) && (!only || only.includes(k)));
    setSaid({ keys, left: [], picture: true, unsure, ai: { cost: Number(ai.cost) || 0 } });
    if (keys.length) onFill(kept, keys);
  };
  // "From a picture" opened this form: what it read, in the box and in the boxes below, the picture beside it.
  useEffect(() => {
    if (!given) return;
    showPic(given.picture || null);
    doubts.current = given.picture ? given.doubts || [] : [];
    const t = given.ai ? String(given.ai.text || "") : given.picture ? tidyText(String(given.text || "")) : String(given.text || "");
    fromPic.current = given.picture ? t : null;
    setText(t); setErr(""); setBig(false); setCalm(given.failed || "");
    if (given.ai) fillAi(given.ai); else fill(t, !!given.picture);
    root.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [given]);
  // A picture pasted, dropped or chosen here: read, and its words added to the box (in place of an earlier picture's,
  // when the box holds only those), then sorted into the boxes below.
  const readPic = async (f) => {
    if (!f || reading) return;
    showPic({ url: URL.createObjectURL(f), name: f.name || "" });
    setReading(true); setErr(""); setSaid(null); setCalm("");
    try {
      const got = await readPictureText(f, undefined, { detail: true });
      const raw = typeof got === "string" ? got : String(got?.text || "");
      doubts.current = typeof got === "string" ? [] : got?.doubts || [];
      // A handwritten photo the free reader is unsure of: on to the handwriting reader (never throws).
      const more = await smarterRead(f, { text: raw, doubts: doubts.current, photo: typeof got === "object" && got?.photo === true }, { onSend: () => setReading("hand") });
      const t = more?.ai ? String(more.ai.text || "") : tidyText(raw);
      const was = typed.current;
      const next = !was.trim() || was === fromPic.current ? t : `${was}\n${t}`;
      fromPic.current = next === t ? t : null;
      setText(next);
      if (more?.ai) fillAi(more.ai); else fill(next, true);
      setCalm(more?.failed || "");
    } catch (e) {
      setErr(`The picture couldn't be read just now (${e?.message || "unknown error"}). It stays here to type from, or try Picture again.`);
    } finally {
      setReading(false);
    }
  };
  const clear = () => { setText(""); setSaid(null); setErr(""); setCalm(""); setBig(false); fromPic.current = null; doubts.current = []; showPic(null); onClear(); };
  return (
    <div className={`paste-fill${over ? " is-over" : ""}`} ref={root}
      onDragOver={(e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); if (!over) setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { const f = pictureIn(e.dataTransfer); setOver(false); if (f) { e.preventDefault(); readPic(f); } }}>
      <div className="paste-fill-label">
        <label className="paste-fill-name" htmlFor={id.current}>Paste the collector&apos;s details</label>
        <div className={`paste-fill-in${pic ? " has-pic" : ""}`}>
          {pic && (
            <button type="button" className="tap paste-fill-pic" aria-label="See the picture larger" onClick={() => setBig(true)}>
              <img src={pic.url} alt="The picture the details were read from" />
            </button>
          )}
          <textarea id={id.current} className="paste-fill-box" value={text} rows={3} spellCheck={false}
            placeholder="A name, email, phone and address, copied from an email or a message, or a screenshot of it. They sort themselves into the boxes below."
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const f = pictureIn(e.clipboardData);
              if (f) { e.preventDefault(); readPic(f); return; }
              const t = e.clipboardData?.getData?.("text");
              if (!t) return;
              e.preventDefault();
              const next = text.trim() ? `${text}\n${t}` : t;
              setText(next);
              fill(next);
            }} />
        </div>
      </div>
      <div className="paste-fill-row">
        <button type="button" className="tap o-btn o-btn-ink paste-fill-go" onClick={() => { setCalm(""); fill(text, !!pic); }} disabled={!text.trim() || reading}>Fill in</button>
        <button type="button" className="tap o-btn paste-fill-picture" onClick={() => file.current?.click?.()} disabled={reading}>Picture</button>
        {(said || text || pic) && <button type="button" className="tap o-btn" onClick={clear} disabled={reading}>Clear</button>}
        <input ref={file} className="pic-file" type="file" accept="image/*" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; readPic(f); }} />
      </div>
      {reading && <p className="paste-fill-reading" role="status">{reading === "hand" ? "Reading the handwriting…" : "Reading the picture…"}</p>}
      {err && <p className="paste-fill-said pic-err" role="alert">{err}</p>}
      {said && !reading && (
        <p className="paste-fill-said" role="status">
          {said.keys.length
            ? `${said.picture ? "Read from the picture" : "Filled in"}: ${said.keys.map((k) => NAMES[k]).join(", ")}. Marked in pink; check them${said.picture ? " against the picture" : ""}, then save.${said.unsure?.length ? ` Hardest to read: ${andList(said.unsure.map((k) => NAMES[k]))}. Check ${said.unsure.length > 1 ? "those" : "that"} first.` : ""}`
            : said.picture
              ? "Nothing useful could be read from this picture. It stays here: tap it to see it larger, and type the details in below."
              : "Nothing here looked like a name, email, phone or address. Type them in below."}
        </p>
      )}
      {said?.ai && !reading && (
        <p className="paste-fill-ai">
          {`Read by Claude, Anthropic's AI: ${costWords(said.ai.cost)}.`}
          <InfoTip about="the handwriting reader"><AiFacts cost={said.ai.cost} /></InfoTip>
        </p>
      )}
      {calm && !reading && <p className="paste-fill-said paste-fill-calm" role="status">{calm}</p>}
      {said?.left?.length > 0 && !reading && (
        <div className="paste-fill-left">
          <span className="paste-fill-left-k">Not placed, check by hand:</span>
          {said.left.map((l, i) => <span key={i} className="paste-fill-line">{l}</span>)}
        </div>
      )}
      {big && pic && (
        <div className="pic-bg pic-view lock-scroll" onClick={(e) => { if (e.target === e.currentTarget) setBig(false); }}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setBig(false); } }}>
          <div className="pic-dlg" role="dialog" aria-modal="true" aria-label="The picture" tabIndex={-1} ref={view}>
            <div className="pic-head">
              <h2 className="pic-title">The picture</h2>
              <button type="button" className="tap pic-x" aria-label="Close" onClick={() => setBig(false)}>Close <span aria-hidden="true">×</span></button>
            </div>
            <img className="pic-view-img" src={pic.url} alt="The picture the details were read from" />
          </div>
        </div>
      )}
    </div>
  );
}
