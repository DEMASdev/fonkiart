import { useEffect, useRef, useState } from "react";
import { readPictureText, pictureIn, textIn } from "../lib/pictureText";
import { aiReaderOn, smarterRead } from "../lib/aiReader";
import "./pictureIntake.css";

// "From a picture" beside + Add Order (Orders) and + Add Client (Clients). Andy, 2026-12-16: "i need a hoover over add
// new order and add new client ... where it can take a screenshoot or picture etc etc recognize the information and
// create/input so after verifying the information". A quiet camera button, always there (a phone has no hover), opens a
// small window over the page (his rule of 12-14: "in a pop up or some other nice way in the page not just boom bottom"):
// drop a screenshot, paste it, choose a picture or, on a phone, take a photo. It is read here, in this browser
// (src/lib/readPicture.js, loaded only now), and the normal New Order or New Client form opens filled in, each box it
// filled marked in pink, the picture beside the paste box to check against. Nothing is saved until the form's own Save.
// Pasted TEXT (Cmd/Ctrl+V of a message) goes straight to the same reading as the paste box.
//   onRead({ text, picture, doubts, ai, failed }): picture is { url, name } (an in-memory link to the picture), or null
//   for pasted text; doubts, the words the reader was least sure of (the form names the boxes they landed in).
// Handwriting (Andy, 2026-12-16, 291a): a PHOTO this device's reader is unsure of goes on to the handwriting reader,
// Claude, when DEMAS's key is set (src/lib/aiReader.js): "Reading the handwriting…" shows meanwhile, and ai holds what it
// read ({ fields, unsure, text, cost }). If it can't help, failed holds one calm line and the free reader's result
// stands. A screenshot never goes out. The note under the window says which, truthfully.
//   what: "order" or "client", for the window's title.
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
export const CameraMark = ({ size = 22 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M4 8h3l1.6-2.4A1 1 0 0 1 9.4 5h5.2a1 1 0 0 1 .8.4L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
    <circle cx="12" cy="13.2" r="3.6" />
  </svg>
);
// A phone or a tablet: the finger is the pointer, so "Take a photo" is offered.
const onPhone = () => { try { return !!window.matchMedia?.("(pointer: coarse)").matches; } catch { return false; } };

// startOpen + noButton (Andy, 2026-12-16 "the drop down in add new client, in new order, should have the add by picture"):
// the client list in New Order opens this window straight away, with no camera button of its own; onDismiss tells it
// the window was closed without a picture.
export default function PictureIntake({ onRead, what = "order", startOpen = false, noButton = false, onDismiss }) {
  const [open, setOpen] = useState(startOpen);
  const [reading, setReading] = useState(null);   // { url } while a picture is read
  const [first, setFirst] = useState(false);      // the reader is still loading (the first picture on this device)
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);
  const [hand, setHand] = useState(false);        // the photo is with the handwriting reader
  const [aiOn, setAiOn] = useState(false);        // DEMAS's key is set: the note under the window says so
  const box = useRef(null), choose = useRef(null), take = useRef(null);
  // Each picture read gets a number: one closed or replaced while it was being read is dropped when it comes back.
  const ticket = useRef(0);
  // Handed to the form: the keyboard is not given back to the camera (its tip would sit over the form just filled).
  const handed = useRef(false);
  const busy = !!reading;
  const close = () => {
    ticket.current += 1;
    if (reading?.url) URL.revokeObjectURL?.(reading.url);
    setOpen(false); setReading(null); setErr(""); setOver(false); setProgress(0); setFirst(false); setHand(false);
    onDismiss?.();
  };
  const read = async (file) => {
    if (!file || busy) return;
    const url = URL.createObjectURL(file);
    const mine = ++ticket.current;
    setErr(""); setReading({ url }); setProgress(0); setFirst(false); setHand(false);
    let got;
    try {
      got = await readPictureText(file, (m) => {
        if (mine !== ticket.current) return;
        if (/loading|initiali/i.test(m?.status || "")) setFirst(true);
        if (m?.status === "recognizing text") { setFirst(false); setProgress(Math.round((m.progress || 0) * 100)); }
      }, { detail: true });
    } catch (e) {
      URL.revokeObjectURL?.(url);
      if (mine !== ticket.current) return;
      setReading(null);
      setErr(`The picture couldn't be read just now (${e?.message || "unknown error"}). Try it again, or close this and type the details in.`);
      return;
    }
    const text = typeof got === "string" ? got : String(got?.text || "");
    const doubts = typeof got === "string" ? [] : got?.doubts || [];
    if (mine !== ticket.current) { URL.revokeObjectURL?.(url); return; }
    // A handwritten photo the free reader is unsure of: on to the handwriting reader (never throws; null = not needed).
    const more = await smarterRead(file, { text, doubts, photo: typeof got === "object" && got?.photo === true }, { onSend: () => { if (mine === ticket.current) setHand(true); } });
    if (mine !== ticket.current) { URL.revokeObjectURL?.(url); return; }
    handed.current = true;
    setOpen(false); setReading(null); setProgress(0); setFirst(false); setHand(false);
    onRead({ text, picture: { url, name: file.name || "" }, doubts, ...(more?.ai ? { ai: more.ai } : {}), ...(more?.failed ? { failed: more.failed } : {}) });
  };
  const fromText = (text) => { if (!text.trim()) return; handed.current = true; close(); onRead({ text, picture: null }); };
  // A paste anywhere while the window is open: a picture is read, text goes straight to the form.
  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    const onPaste = (e) => {
      const file = pictureIn(e.clipboardData);
      if (file) { e.preventDefault(); read(file); return; }
      const text = textIn(e.clipboardData);
      if (text.trim()) { e.preventDefault(); fromText(text); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [open, busy]);
  // Opened: whether the handwriting reader is on (asked once a visit), for the note under the window.
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    aiReaderOn().then((on) => { if (live) setAiOn(on === true); }, () => {});
    return () => { live = false; };
  }, [open]);
  // Opened: the window takes the keyboard (so Cmd/Ctrl+V lands here), and gives it back when it closes unread.
  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    const back = document.activeElement;
    box.current?.focus?.();
    return () => {
      const toForm = handed.current; handed.current = false;
      if (!toForm && back?.isConnected && typeof back.focus === "function") back.focus();
    };
  }, [open]);
  const onKeyDown = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length);
    if (!items.length) return;
    const a = items[0], z = items[items.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };
  const onDrop = (e) => {
    e.preventDefault(); setOver(false);
    const file = pictureIn(e.dataTransfer);
    if (file) { read(file); return; }
    fromText(textIn(e.dataTransfer));
  };
  const picked = (e) => { const file = e.target.files?.[0]; e.target.value = ""; read(file); };
  const phone = onPhone();
  const downOnBg = useRef(false);
  return (
    <>
      {!noButton && (
        <button type="button" className="tap pic-btn" aria-label="From a picture" data-tip="Add from a screenshot or photo"
          onClick={() => { setOpen(true); setErr(""); }}>
          <CameraMark />
        </button>
      )}
      {open && (
        <div className="pic-bg lock-scroll" onKeyDown={onKeyDown}
          onPointerDown={(e) => { downOnBg.current = e.target === e.currentTarget; }}
          onClick={(e) => { if (downOnBg.current && e.target === e.currentTarget && !busy) close(); }}>
          <div className="pic-dlg" role="dialog" aria-modal="true" aria-labelledby="pic-title" tabIndex={-1} ref={box}>
            <div className="pic-head">
              <h2 id="pic-title" className="pic-title">{what === "client" ? "New client" : "New order"} from a picture</h2>
              <button type="button" className="tap pic-x" aria-label="Close" onClick={close}>Close <span aria-hidden="true">×</span></button>
            </div>
            <p className="pic-lede">A collector&apos;s message, email or note: the name, address, phone and email fill in the form for you to check before saving.</p>
            <div className={`pic-drop${over ? " is-over" : ""}${busy ? " is-reading" : ""}`}
              onDragOver={(e) => { e.preventDefault(); if (!over) setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
              {busy ? (
                <>
                  <img className="pic-drop-img" src={reading.url} alt="The picture being read" />
                  <p className="pic-reading" role="status">{hand ? "Reading the handwriting…" : "Reading the picture…"}</p>
                  <div className={`pic-bar${hand ? " is-hand" : ""}`} aria-hidden="true"><span style={{ width: hand ? "100%" : `${Math.max(6, progress)}%` }} /></div>
                  {first && !hand && <p className="pic-first">The first picture on this device takes a moment longer while the reader loads.</p>}
                </>
              ) : (
                <>
                  <span className="pic-drop-mark"><CameraMark size={34} /></span>
                  <p className="pic-drop-say">Drop a screenshot, paste it, or take a photo.</p>
                  <div className="pic-ways">
                    <button type="button" className="btn-p pic-choose" onClick={() => choose.current?.click?.()}>Choose a picture</button>
                    {phone && <button type="button" className="btn-s pic-take" onClick={() => take.current?.click?.()}>Take a photo</button>}
                  </div>
                </>
              )}
              <input ref={choose} className="pic-file" type="file" accept="image/*" tabIndex={-1} aria-hidden="true" onChange={picked} />
              <input ref={take} className="pic-file" type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden="true" onChange={picked} />
            </div>
            {err && <p className="pic-err" role="alert">{err}</p>}
            <p className="pic-note">{aiOn
              ? "Read here, on this device. A handwritten photo it can't read goes once to Claude, Anthropic's AI, to be read; it is not kept."
              : "Read here, on this device. The picture is not uploaded or kept."}</p>
          </div>
        </div>
      )}
    </>
  );
}
