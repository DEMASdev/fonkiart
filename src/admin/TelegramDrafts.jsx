import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { readDetails } from "../lib/readDetails";
import { aiReaderOn } from "../lib/aiReader";
import { guessContact, tidyText } from "../lib/pasteContact";
import "./telegram.css";

// "From Telegram (N)" beside + Add Order (Orders) and + Add Client (Clients). Andy, 2026-12-16: "a way through whatsapp
// or telegram or whichever way to do so / only admin / for example i msg x number with structure / name / lastname /
// address / phone / email". What a paired chat sent the shop's Telegram bot (api/_lib/telegram.js) waits here as a
// draft. Quiet: nothing shows while none is waiting. Open: the normal New Order or New Client form, filled in and marked
// in pink, as "From a picture" does (a picture is fetched privately and read here, in this browser). Nothing reaches
// Clients or Orders until the form's own Save, which deletes the draft; Discard deletes it too. Closing the form keeps it.
// A picture is read exactly as "From a picture" reads it (Andy, 2026-12-16: "the picture reading should be smarter!!";
// src/lib/readDetails.js, the one way every door reads a picture): the reader's known slips mended and the boxes it was
// least sure of named; a handwritten photo it can't read goes on to Claude when DEMAS's key is set ("Reading the
// handwriting…" in its row meanwhile), and the form says "Read by Claude" with its cost, or one calm line if it couldn't
// help. The words typed with the photo stay under what was read; after Claude, they fill only the boxes it left empty.
//   onOpen({ text, picture, doubts, ai, failed, from, piece, price, done }): picture { url, name } or null; doubts, ai and
//   failed as "From a picture" gives them (PictureIntake.jsx); done() deletes the draft.
//   what: "order" or "client", for the window's words.
const REFRESH_MS = 60_000;
const usd = (n) => `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
function when(iso, now = new Date()) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
  const day = d.toDateString() === now.toDateString() ? "today" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${day}, ${time}`;
}
const nameOf = (f = {}) => [f.first, f.last].filter(Boolean).join(" ");
const placeOf = (f = {}) => [f.city, f.state].filter(Boolean).join(", ");
// A picture's caption (what was typed with it, less its Piece and Price lines), added to what was read: under the
// words, and, when Claude read the photo, into the boxes Claude left empty. Nothing Claude read is replaced.
function withCaption(got, caption) {
  const typed = String(caption || "").trim();
  if (!typed) return got;
  const under = (t) => [t, typed].filter((x) => String(x || "").trim()).join("\n");
  if (!got.ai) return { ...got, text: under(got.text) };
  const { fields, guessed } = guessContact(typed);
  const empty = Object.fromEntries(guessed.filter((k) => !got.ai.fields?.[k]).map((k) => [k, fields[k]]));
  return { ...got, ai: { ...got.ai, fields: { ...got.ai.fields, ...empty }, text: under(got.ai.text) } };
}
// What the form fills in, for Admin -> Privacy to find the draft by (the collector's email above all).
const filledIn = (r) => (r.ai ? r.ai.fields : guessContact(tidyText(r.text), { picture: true }).fields);

export default function TelegramDrafts({ onOpen, what = "order" }) {
  const [drafts, setDrafts] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");          // the draft being opened or discarded
  const [progress, setProgress] = useState(null); // a picture being read: 0-100
  const [first, setFirst] = useState(false);      // the reader is still loading (the first picture on this device)
  const [hand, setHand] = useState(false);        // the photo is with the handwriting reader
  const [aiOn, setAiOn] = useState(false);        // DEMAS's key is set: the note under the list says so
  const [sure, setSure] = useState("");          // the draft asking "Discard it?"
  const [err, setErr] = useState("");
  const box = useRef(null);
  const live = useRef(true);

  const load = async () => {
    try {
      const r = await adminAction("intake-list");
      if (live.current) setDrafts(Array.isArray(r?.drafts) ? r.drafts : []);
    } catch (e) { console.warn("From Telegram:", e?.message || e); } // quiet: the button simply waits for the next look
  };
  useEffect(() => {
    live.current = true;
    load();
    const t = setInterval(() => { if (typeof document === "undefined" || document.visibilityState !== "hidden") load(); }, REFRESH_MS);
    return () => { live.current = false; clearInterval(t); };
  }, []);
  useEffect(() => { if (open && !drafts.length) setOpen(false); }, [open, drafts.length]);
  useEffect(() => { if (open) box.current?.focus?.(); }, [open]);
  // A picture waiting: whether the handwriting reader is on (asked once a visit), for the note under the list.
  const pictures = drafts.some((d) => d.kind === "picture");
  useEffect(() => {
    if (!open || !pictures) return undefined;
    let here = true;
    aiReaderOn().then((on) => { if (here) setAiOn(on === true); }, () => {});
    return () => { here = false; };
  }, [open, pictures]);

  const drop = async (id) => {
    try { await adminAction("intake-drop", { id }); }
    catch (e) { console.warn("From Telegram drop:", e?.message || e); }
    if (live.current) setDrafts((ds) => ds.filter((d) => d.id !== id));
    load();
  };
  const discard = async (id) => {
    setBusy(id); setErr("");
    try { await adminAction("intake-drop", { id }); setDrafts((ds) => ds.filter((d) => d.id !== id)); setSure(""); }
    catch (e) { setErr(e?.signedOut ? "Not discarded: your Admin sign-in has ended. Sign in again in the box on the screen." : `That wasn't discarded just now (${e?.message || "unknown error"}). Please try again.`); }
    finally { setBusy(""); }
  };
  const openOne = async (d) => {
    if (busy) return;
    setBusy(d.id); setErr(""); setSure("");
    try {
      let read = { text: d.text || "", picture: null };
      if (d.kind === "picture") {
        setProgress(0); setFirst(false); setHand(false);
        const { url } = await adminAction("intake-picture", { id: d.id });
        const res = await fetch(url);
        if (!res.ok) throw new Error(`the picture didn't come (${res.status})`);
        const blob = await res.blob();
        const file = new File([blob], `telegram-${d.id}.${(blob.type || "image/jpeg").split("/")[1] || "jpg"}`, { type: blob.type || "image/jpeg" });
        const got = await readDetails(file, {
          onStep: (m) => {
            if (/loading|initiali/i.test(m?.status || "")) setFirst(true);
            if (m?.status === "recognizing text") { setFirst(false); setProgress(Math.round((m.progress || 0) * 100)); }
          },
          onSend: () => setHand(true),
        });
        read = { ...withCaption(got, d.text), picture: { url: URL.createObjectURL(blob), name: "From Telegram" } };
        // What was read, so Admin -> Privacy finds this draft by the collector's email too.
        adminAction("intake-read", { id: d.id, found: filledIn(read) }).catch(() => {});
      }
      setOpen(false);
      onOpen({ ...read, from: d.id, piece: d.piece || null, price: d.price ?? null, done: () => drop(d.id) });
    } catch (e) {
      setErr(e?.signedOut ? "Your Admin sign-in has ended. Sign in again in the box on the screen, then open it again." : `That one couldn't be opened just now (${e?.message || "unknown error"}). Please try again.`);
    } finally { setBusy(""); setProgress(null); setFirst(false); setHand(false); }
  };

  if (!drafts.length) return null;
  const form = what === "client" ? "New Client" : "New Order";
  const saveWord = what === "client" ? "Save Client" : "Save Order";
  return (
    <>
      <button type="button" className="btn-s tg-btn" onClick={() => { setOpen(true); setErr(""); setSure(""); load(); }}
        aria-label={`From Telegram: ${drafts.length} waiting`}>
        From Telegram ({drafts.length})
      </button>
      {open && (
        <div className="pic-bg tg-bg lock-scroll" onClick={(e) => { if (e.target === e.currentTarget && !busy) setOpen(false); }}
          onKeyDown={(e) => { if (e.key === "Escape" && !busy) { e.stopPropagation(); setOpen(false); } }}>
          <div className="pic-dlg tg-dlg" role="dialog" aria-modal="true" aria-labelledby="tg-title" tabIndex={-1} ref={box}>
            <div className="pic-head">
              <h2 id="tg-title" className="pic-title">From Telegram</h2>
              <button type="button" className="tap pic-x" aria-label="Close" disabled={!!busy} onClick={() => setOpen(false)}>Close <span aria-hidden="true">×</span></button>
            </div>
            <p className="pic-lede">Sent to the shop&apos;s Telegram bot. Open one to check it in the {form} form; nothing is saved until {saveWord}.</p>
            <ul className="tg-list">
              {drafts.map((d) => {
                const f = d.found || {};
                const name = nameOf(f);
                const lines = [placeOf(f), f.phone, f.email].filter(Boolean);
                return (
                  <li key={d.id} className="tg-row">
                    <div className="tg-who">
                      <p className="tg-name">{d.kind === "picture" ? (name ? `${name}, a picture` : "A picture of their details") : name || "Details to check"}</p>
                      {lines.length > 0 && <p className="tg-line">{lines.join(" · ")}</p>}
                      {(d.piece || d.price != null) && <p className="tg-piece">{[d.piece, d.price != null ? usd(d.price) : ""].filter(Boolean).join(" · ")}</p>}
                      <p className="tg-when">{[d.from ? `From ${d.from}` : "", when(d.at)].filter(Boolean).join(", ")}</p>
                      {busy === d.id && progress !== null && <p className="tg-reading" role="status">{hand ? "Reading the handwriting…" : `Reading the picture… ${progress}%`}</p>}
                      {busy === d.id && progress !== null && first && !hand && <p className="tg-first">The first picture on this device takes a moment longer while the reader loads.</p>}
                    </div>
                    {sure === d.id ? (
                      <div className="tg-ask" role="group" aria-label="Discard it?">
                        <p className="tg-ask-say">Discard it? It is deleted, not saved.</p>
                        <div className="tg-btns">
                          <button type="button" className="btn-s tg-discard-yes" disabled={!!busy} onClick={() => discard(d.id)}>{busy === d.id ? "Discarding…" : "Discard"}</button>
                          <button type="button" className="btn-s" disabled={!!busy} onClick={() => setSure("")}>Keep</button>
                        </div>
                      </div>
                    ) : (
                      <div className="tg-btns">
                        <button type="button" className="btn-p tg-open" disabled={!!busy} onClick={() => openOne(d)}>{busy === d.id ? "Opening…" : "Open"}</button>
                        <button type="button" className="tap tg-discard" disabled={!!busy} onClick={() => setSure(d.id)}>Discard</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {err && <p className="pic-err" role="alert">{err}</p>}
            {aiOn && pictures && <p className="pic-note">A handwritten photo this device can&apos;t read goes once to Claude, Anthropic&apos;s AI, to be read.</p>}
          </div>
        </div>
      )}
    </>
  );
}
