import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { keepPayPal } from "../lib/payOff";
import { payPalOf, PAYPAL_ASK } from "../lib/payWays";
import PayOnSwitch from "./PayOnSwitch";
import InfoTip from "./InfoTip";
import "./adminTight.css";
import "../seasons.css";

// Admin -> Settings -> PayPal (Andy, 2026-12-14: "just enable paypal we'll provide the customer with the information").
// As Venmo and Cash App: the collector sends the money in their own PayPal app, to the shop's PayPal, and Aliana
// marks the order Paid by hand. No PayPal account is signed in to here and no key is kept: only the email or the
// paypal.me name the collectors send to, kept by the server with the "Offer at checkout" switches
// (api/_lib/payOn.js), never a Settings column. Nothing is ever filled in for her: until it is saved, PayPal shows
// nowhere for a buyer. Saved by its own button, apart from "Save All Settings".
// The fee: what PayPal keeps of a Goods and services payment, in one line and a "?" (Andy, 2026-12-14: "if there's a
// fee or something to use the admin should know how much what why for up to how much"). From PayPal's own "PayPal US
// Merchant Fees" (www.paypalobjects.com/marketing/ua/pdf/US/us-merchant-fees-01-october-2026.pdf, "Last Updated:
// October 1, 2026"): "Send/Receive Money for Goods and Services 2.99%", no fixed fee; 1.50% more for an
// international commercial transaction, i.e. when the payment comes from another country.
const RATE = 0.0299, ABROAD = 0.015;
const usd = (n) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fee = (amount, rate) => Math.round(amount * rate * 100) / 100;
export const FEE_LINE = `PayPal keeps 2.99% of each payment, e.g. ${usd(fee(500, RATE))} on a $500 piece; 4.49% from abroad; no cap.`;
const SIGNED_OUT = "Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then save again.";
const UNREAD = "The shop's PayPal couldn't be read just now. Reload the page, then try again.";

export default function PayPalSettings() {
  const [saved, setSaved] = useState(null); // the shop's PayPal as saved, once read ("" none)
  const [typed, setTyped] = useState("");
  const [readErr, setReadErr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState(null); // { ok, text }
  const going = useRef(false);

  useEffect(() => {
    let on = true;
    adminAction("pay-ways")
      .then((r) => { if (!on) return; const now = payPalOf(r.paypal) || ""; setSaved(now); setTyped(now); })
      .catch((e) => { console.error("PayPal:", e?.message || e); if (on) setReadErr(true); });
    return () => { on = false; };
  }, []);

  const save = async (e) => {
    e?.preventDefault?.();
    if (going.current || saved === null) return;
    const paypal = payPalOf(typed);
    if (paypal === null) { setSaid({ ok: false, text: PAYPAL_ASK }); return; }
    going.current = true; setSaving(true); setSaid(null);
    try {
      const r = await adminAction("pay-paypal-set", { paypal });
      const now = payPalOf(r.paypal) || "";
      setSaved(now); setTyped(now);
      keepPayPal(now);
      setSaid({ ok: true, text: now ? `✓ Saved. Collectors send to ${now}.` : "✓ Saved. PayPal is hidden from buyers." });
    } catch (err) {
      console.error("PayPal save:", err?.message || err);
      setSaid({ ok: false, text: err?.signedOut ? SIGNED_OUT : err?.message || "That wasn't saved just now. Please try again." });
    } finally { going.current = false; setSaving(false); }
  };

  return (
    <div className="settings-box">
      <h3>💙 PayPal</h3>
      <PayOnSwitch way="paypal" detail={saved || ""} />
      {readErr && <p className="seasons-err" role="alert">{UNREAD}</p>}
      {saved === null && !readErr && <p className="seasons-how" role="status">Reading the shop&apos;s PayPal…</p>}
      {saved !== null && (
        <form onSubmit={save}>
          <div className="fld">
            <label htmlFor="pay-paypal">PayPal email or paypal.me name</label>
            <input id="pay-paypal" value={typed} disabled={saving} autoComplete="off" spellCheck={false} placeholder="e.g. paypal.me/yourname"
              onChange={(e) => { setTyped(e.target.value); setSaid(null); }} />
          </div>
          <FeeLine />
          <button type="submit" className="btn-p pay-paypal-save" disabled={saving}>{saving ? "Saving…" : "Save PayPal"}</button>
        </form>
      )}
      {said && <p className={said.ok ? "seasons-ok" : "seasons-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>}
    </div>
  );
}

// The fee in one line, and Admin's own "?" (InfoTip.jsx, as on Ship's insurance and signature) that opens the detail
// right under it: what PayPal keeps and why, how much and up to how much, with examples, and why never "Friends and family".
function FeeLine() {
  const at = (amount, rate) => `${usd(fee(amount, rate))} (you receive ${usd(amount - fee(amount, rate))})`;
  return (
    <p className="pay-fee-line">
      {FEE_LINE}
      <InfoTip about="PayPal's fee">
        <strong>What:</strong> PayPal&apos;s fee on a Goods and services payment, taken before the money reaches the shop&apos;s PayPal. The collector pays nothing extra.<br />
        <strong>Why:</strong> it gives the collector PayPal&apos;s Purchase Protection, so the steps ask for Goods and services. Friends and family is never offered: PayPal doesn&apos;t allow it for a sale, and the collector would have no protection.<br />
        <strong>How much:</strong> 2.99%, no fixed fee; 4.49% when the collector pays from abroad.<br />
        <strong>Up to:</strong> no cap. A $500 piece: {at(500, RATE)}; from abroad {usd(fee(500, RATE + ABROAD))}. A $2,000 piece: {usd(fee(2000, RATE))}.<br />
        <span className="pay-fee-src">From PayPal&apos;s US fee page, updated October 1, 2026.</span>
      </InfoTip>
    </p>
  );
}
