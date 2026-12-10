import { useEffect, useState } from "react";
import { storeCall } from "../lib/store";
import { useDialog, focusHeading } from "../lib/a11y";
import Pic from "./Pic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // as the server's own check

// version: "Request yours" on a sold piece (RequestYours.jsx; the owner, 2026-12-09): the same window and the
// same path, asking for a one-of-a-kind version of the piece, painted for them. The piece is shown and named in
// it, so it is never typed; they add the size they have in mind and a note, both if they like. It goes to the
// shop as a price inquiry does (api/_lib/storeOps.js opRequest, kind "inquiry", version): Admin -> Requests,
// and an email to the shop; a copy to them.
export default function PriceInquiryModal({ item, onClose, version = false }) {
  const blank = { name:"", email:"", phone:"", message:"", size:"" };
  const [form, setForm] = useState(blank);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const f = (k,v) => { setForm(fm=>({...fm,[k]:v})); setErr(""); };
  const canSend = form.name.trim() && form.email.includes("@");
  const box = useDialog(onClose); // a window for the keyboard and a screen reader (src/lib/a11y.js)
  useEffect(() => { if (done) focusHeading(box.current); }, [done, box]); // sent: the keyboard to "Inquiry Sent!"

  const send = async () => {
    if (!EMAIL_RE.test(form.email.trim())) { setErr("Please enter a valid email address."); return; }
    setSending(true);
    setErr("");
    // "Inquiry Sent!" only once it was. If not, what they wrote stays in the form.
    try {
      await storeCall("request", version
        ? { kind: "inquiry", version: true, artworkId: item.id, name: form.name, email: form.email, size: form.size, message: form.message }
        : { kind: "inquiry", artworkId: item.id, name: form.name, email: form.email, phone: form.phone, message: form.message });
      setDone(true);
    } catch (e) {
      console.warn("Inquiry:", e?.message || e);
      setErr("That didn't go through. Please try again.");
    }
    setSending(false);
  };

  if (done && version) return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className="checkout ry-thanks" role="dialog" aria-modal="true" aria-labelledby="inquiry-title" tabIndex={-1} style={{ textAlign:"center" }} onClick={e => e.stopPropagation()}>
        <h2 id="inquiry-title" style={{ marginBottom:10 }}>Thank you, {form.name.trim().split(/\s+/)[0]}.</h2>
        <hr className="ry-thanks-rule" />
        <p>
          Your request for a one-of-a-kind version of <strong>{item.title}</strong> is with Aliana.<br />
          She will write to <strong>{form.email.trim()}</strong> shortly.
        </p>
        <button className="btn-p" style={{ width:"100%", minHeight:48, fontSize:16 }} onClick={onClose}>Close</button>
      </div>
    </div>
  );

  if (version) return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className="checkout" role="dialog" aria-modal="true" aria-labelledby="inquiry-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" style={{ position:"absolute", top:18, right:22 }} onClick={onClose}>✕</button>
        <h2 id="inquiry-title">Request yours</h2>
        <div className="ry-piece">
          {item.image && <Pic className="ry-piece-pic" src={item.image} w={240} alt="" />}
          <p className="ry-piece-words">A one-of-a-kind version of<strong className="ry-piece-title">{item.title}</strong>{item.category && <span className="ry-piece-cat">{item.category}</span>}</p>
        </div>
        <p className="ry-intro">Painted by Aliana, just for you. Tell her a little about the one you have in mind, and she will write to you.</p>
        <div className="stack-phone" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:4 }}>
          <div className="fld"><label htmlFor="inquiry-name">Name *</label><input id="inquiry-name" autoComplete="name" value={form.name} onChange={e=>f("name",e.target.value)} placeholder="Jane Smith" /></div>
          <div className="fld"><label htmlFor="inquiry-email">Email *</label><input id="inquiry-email" type="email" autoComplete="email" autoCapitalize="none" value={form.email} onChange={e=>f("email",e.target.value)} placeholder="jane@email.com" /></div>
        </div>
        <div className="fld"><label htmlFor="inquiry-size">Size you have in mind <span style={{fontWeight:300,textTransform:"none",letterSpacing:0}}>(optional)</span></label><input id="inquiry-size" maxLength={100} value={form.size} onChange={e=>f("size",e.target.value)} placeholder="24 × 36 in" /></div>
        <div className="fld"><label htmlFor="inquiry-message">A note for Aliana <span style={{fontWeight:300,textTransform:"none",letterSpacing:0}}>(optional)</span></label><textarea id="inquiry-message" value={form.message} onChange={e=>f("message",e.target.value)} placeholder="The colours you love, the room it will live in…" style={{ minHeight:70, resize:"vertical" }} /></div>
        {err && <p className="contact-err" role="alert">{err}</p>}
        <button className="btn-p ry-send" style={{ opacity:canSend?1:.5, cursor:canSend?"pointer":"default" }} onClick={canSend&&!sending?send:undefined} disabled={!canSend||sending}>
          {sending ? "Sending…" : "Send my request"}
        </button>
      </div>
    </div>
  );

  if (done) return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className="checkout" role="dialog" aria-modal="true" aria-labelledby="inquiry-title" tabIndex={-1} style={{ textAlign:"center" }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize:48, marginBottom:14 }} aria-hidden="true">✉️</div>
        <h2 id="inquiry-title" style={{ marginBottom:10 }}>Inquiry Sent!</h2>
        <p style={{ color:"var(--muted)", fontSize:17, lineHeight:1.6, marginBottom:24 }}>
          Thank you for your interest in <strong>{item.title}</strong>.<br />
          Aliana will reply to <strong>{form.email}</strong> shortly with pricing and availability.
        </p>
        <button className="btn-p" style={{ width:"100%" }} onClick={onClose}>Close</button>
      </div>
    </div>
  );

  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className="checkout" role="dialog" aria-modal="true" aria-labelledby="inquiry-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" style={{ position:"absolute", top:18, right:22 }} onClick={onClose}>✕</button>
        <h2 id="inquiry-title">Request Pricing</h2>
        <p className="checkout-sub">{item.title}{item.category ? ` · ${item.category}` : ""}</p>
        <p style={{ fontSize:16, color:"var(--muted)", lineHeight:1.6, marginBottom:20 }}>
          This piece is available by request. Fill in your details and Aliana will get back to you with pricing and availability.
        </p>
        <div className="stack-phone" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:4 }}>
          <div className="fld"><label htmlFor="inquiry-name">Name *</label><input id="inquiry-name" autoComplete="name" value={form.name} onChange={e=>f("name",e.target.value)} placeholder="Jane Smith" /></div>
          <div className="fld"><label htmlFor="inquiry-email">Email *</label><input id="inquiry-email" type="email" autoComplete="email" autoCapitalize="none" value={form.email} onChange={e=>f("email",e.target.value)} placeholder="jane@email.com" /></div>
        </div>
        <div className="fld"><label htmlFor="inquiry-phone">Phone <span style={{fontWeight:300,textTransform:"none",letterSpacing:0}}>(optional)</span></label><input id="inquiry-phone" type="tel" autoComplete="tel" value={form.phone} onChange={e=>f("phone",e.target.value)} placeholder="+1 305 000 0000" /></div>
        <div className="fld"><label htmlFor="inquiry-message">Message <span style={{fontWeight:300,textTransform:"none",letterSpacing:0}}>(optional)</span></label><textarea id="inquiry-message" value={form.message} onChange={e=>f("message",e.target.value)} placeholder="I'm interested in this piece for my living room…" style={{ minHeight:70, resize:"vertical" }} /></div>
        {err && <p className="contact-err" role="alert">{err}</p>}
        <button className="btn-p" style={{ width:"100%", marginTop:8, opacity:canSend?1:.5, cursor:canSend?"pointer":"default" }} onClick={canSend&&!sending?send:undefined} disabled={!canSend||sending}>
          {sending ? "Sending…" : "Send Inquiry"}
        </button>
      </div>
    </div>
  );
}
