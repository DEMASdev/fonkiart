import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { keepPayOff } from "../lib/payOff";
import { payOffOf, shopName } from "../lib/payWays";
import { Switch } from "./SeasonsSettings";

// Admin -> Settings -> Zelle, Venmo, Cash App, PayPal: "Offer at checkout", one switch each (Andy, 2026-12-02: "if we have
// active the payment method and the information for it is entered in the admin it should show"). A way shows at
// the Cart's checkout only switched on AND filled in (src/lib/payWays.js cartWays). The switch saves the moment it
// is tapped, on the server (api/_lib/payOn.js), never in this browser; with nothing saved every way is on. Off
// hides the way from buyers only: its details stay saved here. The look is the Seasons switch's (seasons.css).
// way: "zelle", "venmo", "cashapp" or "paypal". detail: its details, as typed in the box below (the checkout's own
// test of them); PayPal's as saved (src/admin/PayPalSettings.jsx), since it saves on its own.
const NAMES = { zelle: "Zelle", venmo: "Venmo", cashapp: "Cash App", paypal: "PayPal" };
const DETAILS = { zelle: "email or phone", venmo: "handle", cashapp: "cashtag", paypal: "PayPal email or paypal.me name" };
// On, with nothing filled in: what is missing. PayPal's in its own words (the brief, 2026-12-14).
const waitLine = (way) => way === "paypal" ? "Add the PayPal email or paypal.me name collectors send to."
  : `Buyers will see ${NAMES[way]} once your ${DETAILS[way]} below is filled in and saved.`;
const SIGNED_OUT = "Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then switch it again.";
const NOT_SAVED = "That wasn't saved just now, so nothing changed. Please try again.";
const UNREAD = "This switch couldn't be read just now, so it can't be changed yet. Reload the page, then try again.";

export default function PayOnSwitch({ way, detail }) {
  const filled = !!shopName(detail);
  const [off, setOff] = useState(null); // the ways switched off, once read
  const [readErr, setReadErr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState(null); // { ok, text }
  const going = useRef(false);
  const name = NAMES[way];

  useEffect(() => {
    let on = true;
    adminAction("pay-ways")
      .then((r) => { if (on) setOff(payOffOf(r.off)); })
      .catch((e) => { console.error("Pay ways:", e?.message || e); if (on) setReadErr(true); });
    return () => { on = false; };
  }, []);

  const on = !!off && !off.includes(way);
  const save = async () => {
    if (going.current || !off) return;
    going.current = true;
    setSaving(true); setSaid(null);
    try {
      const r = await adminAction("pay-ways-set", { way, on: !on });
      setOff(payOffOf(r.off));
      keepPayOff(r.off);
      setSaid({ ok: true, text: on ? `✓ ${name} is hidden from buyers. Your details stay saved.` : `✓ ${name} is offered at checkout.` });
    } catch (e) {
      console.error("Pay ways save:", e?.message || e);
      setSaid({ ok: false, text: e?.signedOut ? SIGNED_OUT : NOT_SAVED });
    } finally {
      going.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="pay-on">
      <div className={`seasons-master${on ? " is-on" : ""}`}>
        <div className="seasons-master-words">
          <div className="seasons-master-name">Offer at checkout</div>
          <div className="seasons-how">Off hides it from buyers; your details stay saved.</div>
          {on && !filled && <div className="seasons-how pay-on-wait">{waitLine(way)}</div>}
        </div>
        <Switch on={on} label={`Offer ${name} at checkout`} disabled={!off || saving} saving={saving} onClick={save} />
      </div>
      {!off && !readErr && <p className="seasons-how" role="status">Reading the switch…</p>}
      {readErr && <p className="seasons-err" role="alert">{UNREAD}</p>}
      {said && <p className={said.ok ? "seasons-ok" : "seasons-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>}
    </div>
  );
}
