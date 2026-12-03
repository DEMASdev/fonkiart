import { useState } from "react";
import { Mail, Heart } from "lucide-react";
import { storeCall } from "../lib/store";
import { SHOP_EMAIL } from "../lib/shopEmail";

// The shop's email is support@ (lib/shopEmail.js), never Settings' Zelle payee (Andy, 2026-12-02).
export default function ContactPage() {
  const [form, setForm] = useState({ name:"", email:"", message:"" });
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formErr, setFormErr] = useState("");
  const f = (k,v) => { setForm(fm => ({ ...fm, [k]:v })); setFormErr(""); };

  const handleSend = async () => {
    if (!form.name || !form.email || !form.message) { setFormErr("Please fill in all fields."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setFormErr("Please enter a valid email address."); return; }
    setLoading(true);
    // "Message sent!" only once it was. If not, what they wrote stays in the form.
    try {
      await storeCall("request", { kind: "contact", name: form.name, email: form.email, message: form.message });
      setSent(true);
    } catch (e) {
      console.warn("Contact:", e?.message || e);
      setFormErr("That didn't go through. Please try again.");
    }
    setLoading(false);
  };

  return (
    <div>
      <div className="page-hero">
        <p className="page-hero-eyebrow">Get In Touch</p>
        <h1 className="page-hero-title">Contact Us</h1>
      </div>
      <div className="contact-grid">
        <div className="contact-info">
          <h2>We'd love to hear from you</h2>
          <p>Whether you're interested in purchasing a piece, placing a special order, or just want to say hello — Fonkiart is always happy to connect.</p>
          <div className="contact-detail"><Mail size={19} />{SHOP_EMAIL}</div>
          <div className="contact-detail"><Heart size={19} />Open to commissions & collaborations</div>
        </div>
        <div className="contact-form-box">
          <h3>Send a Message</h3>
          {sent
            ? <div className="ok-msg" role="status" style={{ fontSize:17 }}>✓ Message sent! We'll be in touch soon.</div>
            : <>
                <div className="fld"><label htmlFor="contact-name">Name</label><input id="contact-name" autoComplete="name" value={form.name} onChange={e=>f("name",e.target.value)} placeholder="Your name" /></div>
                <div className="fld"><label htmlFor="contact-email">Email</label><input id="contact-email" type="email" autoComplete="email" autoCapitalize="none" value={form.email} onChange={e=>f("email",e.target.value)} placeholder="your@email.com" /></div>
                <div className="fld"><label htmlFor="contact-message">Message</label><textarea id="contact-message" value={form.message} onChange={e=>f("message",e.target.value)} placeholder="Tell us what you have in mind…" style={{ minHeight:120 }} /></div>
                {formErr && <p className="contact-err" role="alert">{formErr}</p>}
                <button className="btn-p" style={{ width:"100%" }} onClick={handleSend} disabled={loading}>{loading ? "Sending…" : "Send Message"}</button>
              </>
          }
        </div>
      </div>
    </div>
  );
}
