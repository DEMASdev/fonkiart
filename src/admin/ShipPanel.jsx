import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { isPaid } from "../lib/orderStatus";
import { hasShipAddress } from "../lib/shipAddress";
import { hasTrackingSaved } from "../lib/tracking";
import { PRESETS, presetSize, shipDefaults, insuredFor, parcelOf, money, wholeMoney, daysWords } from "../lib/shipLabel";
import { Switch } from "./SeasonsSettings";
import "./shipPanel.css";

// Admin -> Orders -> "Ship this piece", on the panel under one order (Andy, 2026-12-08: "also i want the site to be
// able to create labels automatically for UPS , USPS , Fedex , and know the prices beforehand !"). Admin picks a
// parcel (presets she tunes), sees USPS, UPS and FedEx prices side by side, cheapest marked, and buys one label with
// one confirm. Everything is done on the server (api/_lib/shipping.js), which refuses an unpaid order whatever this
// screen shows; here an unpaid order only says it ships once paid. The tracking goes onto the order; the collector
// is emailed only through the order's own "Mark shipped" question, never by buying a label.
// onLabel(tracking, label): the order's new tracking, to show in its row, and the label bought (its cost goes under
// the order's shipping, ShipCost.jsx). onMarkShipped(): opens that question.
const SIDES = [["length", "Length", "in"], ["width", "Width", "in"], ["height", "Height", "in"], ["weight", "Weight", "lb"]];
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const UNREAD = "Shipping couldn't be read just now. Close this and open it again.";
const asText = (p) => Object.fromEntries(SIDES.map(([k]) => [k, p ? String(p[k]) : ""]));
const why = (e, other) => (e?.signedOut ? SIGNED_OUT : e?.message || other);

export default function ShipPanel({ order, art, onLabel, onMarkShipped }) {
  const paid = isPaid(order.status);
  const d = shipDefaults(art);
  const insured = insuredFor(order);
  const [status, setStatus] = useState(null); // { connected, shipsFrom, label }
  const [readErr, setReadErr] = useState("");
  const [preset, setPreset] = useState(d.preset);
  const [size, setSize] = useState(() => asText(presetSize(d.preset)));
  const [insure, setInsure] = useState(d.insurance && insured > 0);
  const [sign, setSign] = useState(d.signature);
  const [rates, setRates] = useState(null); // the prices last seen
  const [said, setSaid] = useState("");
  const [pick, setPick] = useState(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [sure, setSure] = useState(false); // the one confirm, open
  const [notice, setNotice] = useState("");
  const going = useRef(false);

  const [again, setAgain] = useState(0); // read it again (after a buy that failed)
  useEffect(() => {
    if (!paid) return;
    let on = true;
    adminAction("ship-status", { orderId: order.id })
      .then((r) => { if (on) { setStatus(r); setReadErr(""); } })
      .catch((e) => { console.error("Ship status:", e?.message || e); if (on) setReadErr(e?.signedOut ? SIGNED_OUT : UNREAD); });
    return () => { on = false; };
  }, [order.id, paid, again]);

  // Anything changed after the prices came: they no longer match, so they go.
  const changed = () => { if (rates) setStale(true); setRates(null); setPick(null); setSure(false); setErr(""); };
  const choosePreset = (key) => { setPreset(key); setSize(asText(presetSize(key))); changed(); };
  const setSide = (k, v) => { setPreset(null); setSize((s) => ({ ...s, [k]: v })); changed(); };

  const seePrices = async () => {
    if (going.current) return;
    const { parcel, problem } = parcelOf(size);
    if (problem) { setErr(problem); return; }
    going.current = true; setBusy("prices"); setErr(""); setStale(false); setSure(false);
    try {
      const r = await adminAction("ship-rates", { orderId: order.id, parcel, insurance: insure, signature: sign });
      setRates(r.rates || []);
      setSaid(r.said || "");
      setPick(r.rates?.[0]?.id ?? null);
      setInsure(!!r.insurance); setSign(!!r.signature);
    } catch (e) {
      console.error("Ship prices:", e?.message || e);
      setErr(why(e, "The prices couldn't be had just now. Please try again."));
    } finally { going.current = false; setBusy(""); }
  };

  const chosen = rates?.find((r) => r.id === pick) || null;
  const buy = async () => {
    if (going.current || !chosen) return;
    going.current = true; setBusy("buy"); setErr("");
    try {
      const r = await adminAction("ship-buy", { orderId: order.id, rateId: chosen.id });
      setStatus((s) => ({ ...s, label: r.label }));
      setNotice(r.notice || "");
      if (r.tracking || r.label?.state === "bought") onLabel?.(r.tracking || null, r.label?.state === "bought" ? r.label : null);
    } catch (e) {
      console.error("Ship buy:", e?.message || e);
      setErr(why(e, "The label couldn't be bought just now, and nothing was charged. Please try again."));
      setSure(false);
      if (/changed/.test(e?.message || "")) { setRates(null); setPick(null); setStale(true); }
      setAgain((n) => n + 1);
    } finally { going.current = false; setBusy(""); }
  };

  // What insurance and the signature add, from the price picked (or the cheapest).
  const shown = chosen || rates?.[0] || null;
  const cost = (on, what) => {
    if (!on) return "Off for this label.";
    if (!shown) return "Its cost shows with the prices.";
    const x = shown[what];
    return x != null ? `Adds ${money(x)} to the ${shown.carrierName} price.` : "Included in each price.";
  };

  if (!paid) {
    return (
      <section className="ship-panel ship-calm" aria-label="Ship this piece">
        <h3 className="ship-title">Ship this piece</h3>
        <p className="ship-lead">Ships once payment is received.</p>
        <p className="ship-how">The prices and the label open here as soon as this order is paid.</p>
      </section>
    );
  }
  if (readErr) return <section className="ship-panel" aria-label="Ship this piece"><p className="ship-err" role="alert">{readErr}</p></section>;
  if (!status) return <section className="ship-panel" aria-label="Ship this piece"><p className="ship-how" role="status">Opening shipping…</p></section>;

  if (!status.connected) {
    return (
      <section className="ship-panel ship-calm" aria-label="Connect shipping">
        <h3 className="ship-title">Connect shipping</h3>
        <p className="ship-how">Three steps, once. Then every paid order can have its USPS, UPS or FedEx label right here, with the prices first.</p>
        <ol className="ship-steps">
          <li>Create a Shippo account at <a href="https://goshippo.com/" target="_blank" rel="noopener noreferrer">goshippo.com</a> and add a card for postage.</li>
          <li>In Shippo, open Settings → API and copy the Live API token.</li>
          <li>In Vercel, open the fonkiart project → Settings → Environment Variables, add it as SHIPPO_API_KEY, then redeploy.</li>
        </ol>
      </section>
    );
  }

  const label = status.label;
  if (label?.state === "bought") {
    return (
      <section className="ship-panel ship-done" aria-label="Shipping label">
        <h3 className="ship-title">Label bought</h3>
        <dl className="ship-facts">
          <div><dt>Carrier</dt><dd>{label.carrierName} · {label.service}</dd></div>
          <div><dt>Tracking</dt><dd className="ship-track">{label.trackingNumber}</dd></div>
          <div><dt>Label cost</dt><dd>{money(label.amount)}</dd></div>
          <div><dt>Insured</dt><dd>{label.insured ? `For ${wholeMoney(label.insured)}` : "No"}</dd></div>
          <div><dt>Signature</dt><dd>{label.signature ? "Signed for at the door" : "Not asked for"}</dd></div>
        </dl>
        <div className="ship-actions">
          {label.labelUrl && <a className="ship-btn ship-btn-pink" href={label.labelUrl} target="_blank" rel="noopener noreferrer">Print label ↗</a>}
          {onMarkShipped && order.status === "paid" && <button type="button" className="ship-btn" onClick={onMarkShipped}>Mark shipped…</button>}
        </div>
        {notice && <p className="ship-warn" role="status">{notice}</p>}
        <p className="ship-how">The tracking is saved on this order.{order.status === "paid" ? " “Mark shipped…” asks before the collector is emailed." : ""}</p>
      </section>
    );
  }
  if (label?.state === "buying") return <section className="ship-panel" aria-label="Ship this piece"><p className="ship-how" role="status">A label is being bought for this order right now. Close this and open it again in a minute.</p></section>;
  if (label?.state === "unsure") return <section className="ship-panel" aria-label="Ship this piece"><h3 className="ship-title">Check Shippo first</h3><p className="ship-warn" role="alert">{label.text}</p></section>;

  if (hasTrackingSaved(order)) {
    return (
      <section className="ship-panel ship-calm" aria-label="Shipping label">
        <h3 className="ship-title">Tracking is saved</h3>
        <p className="ship-how">This order's tracking was added by hand, so there is no label to print here. To buy a label for it, remove that tracking first.</p>
      </section>
    );
  }
  if (!status.shipsFrom) {
    return (
      <section className="ship-panel ship-calm" aria-label="Ship this piece">
        <h3 className="ship-title">Ship this piece</h3>
        <p className="ship-lead">Add your Ships-from address in Settings first.</p>
        <p className="ship-how">Admin → Settings → Ships from. It is the return address on every label.</p>
      </section>
    );
  }
  if (!hasShipAddress(order)) {
    return (
      <section className="ship-panel ship-calm" aria-label="Ship this piece">
        <h3 className="ship-title">Ship this piece</h3>
        <p className="ship-lead">Add the collector's shipping address first.</p>
        <p className="ship-how">Ship to → Add, on this order. The prices open here once it is in.</p>
      </section>
    );
  }

  return (
    <section className="ship-panel" aria-label="Ship this piece">
      <div className="ship-head">
        <h3 className="ship-title">Ship this piece</h3>
        <p className="ship-to">{`To ${order.ship_name || "the collector"} · ${[order.ship_city, order.ship_state].filter(Boolean).join(", ")}`}</p>
      </div>
      <p className="ship-how">{d.kind === "print" ? "A print: it goes without insurance or a signature unless you switch them on." : "An original: insured for its price and signed for at the door, as fine art should travel."}</p>

      <div className="ship-presets" role="group" aria-label="Parcel presets">
        <p className="ship-label">Parcel presets <span>· tune any size below</span></p>
        <div className="ship-chips">
          {PRESETS.map((p) => (
            <button key={p.key} type="button" aria-pressed={preset === p.key} className={`ship-chip${preset === p.key ? " is-on" : ""}`} onClick={() => choosePreset(p.key)} disabled={!!busy}>{p.name}</button>
          ))}
        </div>
      </div>
      <div className="ship-sizes">
        {SIDES.map(([k, name, unit]) => (
          <label key={k} className="ship-size">
            <span className="ship-size-name">{name}</span>
            <span className="ship-size-box">
              <input type="number" inputMode="decimal" min="0" step="0.1" value={size[k]} onChange={(e) => setSide(k, e.target.value)} disabled={!!busy} aria-label={`${name} (${unit})`} />
              <em>{unit}</em>
            </span>
          </label>
        ))}
      </div>

      <div className="ship-cover">
        <div className="ship-cover-row">
          <div>
            <div className="ship-cover-name">Insurance{insured > 0 ? ` for ${wholeMoney(insured)}` : ""}</div>
            <div className="ship-how">{insured > 0 ? cost(insure, "insurance") : "This order has no price to insure."}</div>
          </div>
          <Switch on={insure} label="Insure this parcel" disabled={!insured || !!busy} onClick={() => { setInsure((v) => !v); changed(); }} />
        </div>
        <div className="ship-cover-row">
          <div>
            <div className="ship-cover-name">Signature at the door</div>
            <div className="ship-how">{cost(sign, "signature")}</div>
          </div>
          <Switch on={sign} label="Ask for a signature at the door" disabled={!!busy} onClick={() => { setSign((v) => !v); changed(); }} />
        </div>
      </div>

      <div className="ship-actions">
        <button type="button" className="ship-btn ship-btn-pink" onClick={seePrices} disabled={!!busy}>{busy === "prices" ? "Finding prices…" : rates ? "See prices again" : "See prices"}</button>
      </div>
      {stale && !rates && <p className="ship-how" role="status">Changed. Tap See prices for fresh ones.</p>}

      {rates && rates.length > 0 && (
        <div className="ship-rates" role="radiogroup" aria-label="Label prices">
          {rates.map((r) => (
            <label key={r.id} className={`ship-rate${pick === r.id ? " is-picked" : ""}`}>
              <input type="radio" name={`ship-rate-${order.id}`} checked={pick === r.id} onChange={() => { setPick(r.id); setSure(false); }} disabled={!!busy} />
              <span className="ship-carrier">{r.carrierName}</span>
              <span className="ship-service">{r.service}<span className="ship-days">{daysWords(r.days)}</span></span>
              {r.cheapest && <span className="ship-best">Cheapest</span>}
              <span className="ship-price">{money(r.amount)}</span>
            </label>
          ))}
        </div>
      )}
      {rates && !rates.length && <p className="ship-warn" role="status">No USPS, UPS or FedEx price came back for this parcel.{said ? ` ${said}` : ""}</p>}

      {chosen && !sure && (
        <div className="ship-actions">
          <button type="button" className="ship-btn ship-btn-pink ship-buy" onClick={() => setSure(true)} disabled={!!busy}>Buy label – {money(chosen.amount)}</button>
        </div>
      )}
      {chosen && sure && (
        <div className="ship-sheet" role="dialog" aria-label="Buy this label">
          <p className="ship-sheet-q">{`Buy the ${chosen.carrierName} ${chosen.service} label for ${money(chosen.amount)}?`}</p>
          <p className="ship-how">Shippo charges the shop's card. The tracking is saved on this order; the collector is not emailed.</p>
          <div className="ship-actions">
            <button type="button" className="ship-btn ship-btn-pink" onClick={buy} disabled={!!busy}>{busy === "buy" ? "Buying…" : `Buy label – ${money(chosen.amount)}`}</button>
            <button type="button" className="ship-btn" onClick={() => setSure(false)} disabled={!!busy}>Not now</button>
          </div>
        </div>
      )}
      {err && <p className="ship-err" role="alert">{err}</p>}
    </section>
  );
}
