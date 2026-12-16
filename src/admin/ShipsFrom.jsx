import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { FROM_FIELDS, SHOP_NAME, shipsFromOf } from "../lib/shipLabel";
import "./shipPanel.css";
import StatePicker from "./StatePicker";
import AddressBox from "../components/AddressBox";

// Admin -> Settings -> Ships from: the shop's own address, the return address on every shipping label (Orders ->
// "Ship this piece", api/_lib/shipping.js). Kept on the server, never in this browser, and never filled in for her:
// until it is saved, no label prices are asked for. Only the shop's name starts filled in, as FONKIART, the name every
// label carries (src/lib/shipLabel.js SHOP_NAME). Saved by its own button, apart from "Save All Settings".
const SIGNED_OUT = "Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then save again.";
const UNREAD = "The Ships-from address couldn't be read just now. Reload the page, then try again.";
const EMPTY = { ...Object.fromEntries(FROM_FIELDS.map(([k]) => [k, ""])), company: SHOP_NAME };
const WIDE = new Set(["name", "company", "street", "email"]);
const AUTO = { name: "name", company: "organization", street: "street-address", city: "address-level2", state: "address-level1", zip: "postal-code", phone: "tel", email: "email" };

export default function ShipsFrom() {
  const [v, setV] = useState(null);
  const [readErr, setReadErr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState(null); // { ok, text }
  const going = useRef(false);

  useEffect(() => {
    let on = true;
    adminAction("ships-from")
      .then((r) => { if (on) setV({ ...EMPTY, ...(r.from || {}) }); })
      .catch((e) => { console.error("Ships from:", e?.message || e); if (on) setReadErr(true); });
    return () => { on = false; };
  }, []);

  const save = async (e) => {
    e?.preventDefault?.();
    if (going.current || !v) return;
    const { from, problem } = shipsFromOf(v);
    if (problem) { setSaid({ ok: false, text: problem }); return; }
    going.current = true; setSaving(true); setSaid(null);
    try {
      const r = await adminAction("ships-from-set", { from });
      setV({ ...EMPTY, ...r.from });
      setSaid({ ok: true, text: "✓ Saved. Every new label goes out from this address." });
    } catch (err) {
      console.error("Ships from save:", err?.message || err);
      setSaid({ ok: false, text: err?.signedOut ? SIGNED_OUT : err?.message || "That wasn't saved just now. Please try again." });
    } finally { going.current = false; setSaving(false); }
  };

  return (
    <form className="ships-from" onSubmit={save}>
      <p className="ship-how">The return address on every shipping label. It goes to the carrier only, never to a collector's screen.</p>
      {readErr && <p className="ship-err" role="alert">{UNREAD}</p>}
      {!v && !readErr && <p className="ship-how" role="status">Reading the address…</p>}
      {v && (
        <>
          <div className="ships-from-grid">
            {FROM_FIELDS.map(([k, label]) => k === "street" ? (
              // The street: suggests real US addresses as it is typed and checks the one saved (AddressBox.jsx); its
              // list and its buttons sit in a plain group, not inside a label.
              <div key={k} className={`ships-from-field${WIDE.has(k) ? " is-wide" : ""}`} role="group" aria-label={label}>
                <span aria-hidden="true">{label}</span>
                <AddressBox label={label} disabled={saving} only={["street", "city", "state", "zip"]}
                  parts={{ street: v.street, city: v.city, state: v.state, zip: v.zip, country: "US" }}
                  onStreet={(val) => { setV((x) => ({ ...x, street: val })); setSaid(null); }}
                  onPick={(p) => { setV((x) => ({ ...x, street: p.street, city: p.city, state: p.state, zip: p.zip })); setSaid(null); }} />
              </div>
            ) : (
              <label key={k} className={WIDE.has(k) ? "is-wide" : ""}>
                {label}
                {k === "state"
                  ? <StatePicker value={v.state} placeholder="" label={label} disabled={saving}
                      onChange={(val) => { setV((x) => ({ ...x, state: val })); setSaid(null); }} />
                  : <input type={k === "email" ? "email" : k === "phone" ? "tel" : "text"} autoComplete={AUTO[k]} value={v[k]} disabled={saving}
                      onChange={(e) => { setV((x) => ({ ...x, [k]: e.target.value })); setSaid(null); }} />}
                {k === "company" && <span className="ships-from-hint">Printed on every label beside your name.</span>}
              </label>
            ))}
          </div>
          <div className="ship-actions">
            <button type="submit" className="ship-btn ship-btn-pink" disabled={saving}>{saving ? "Saving…" : "Save Ships from"}</button>
          </div>
        </>
      )}
      {said && <p className={said.ok ? "ship-ok" : "ship-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>}
    </form>
  );
}
