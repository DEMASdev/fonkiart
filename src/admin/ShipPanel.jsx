import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { isPaid } from "../lib/orderStatus";
import { hasShipAddress } from "../lib/shipAddress";
import { hasTrackingSaved } from "../lib/tracking";
import { PRESETS, presetSize, shipDefaults, insuredFor, parcelOf, money, wholeMoney, daysWords, ratesFor, extraCosts, extraWords, pricesHold, MAX_INSURED, CARRIERS_LINK, SHIPPO_CARRIERS_URL, carrierOffIn } from "../lib/shipLabel";
import { Switch } from "./SeasonsSettings";
import InfoTip from "./InfoTip";
import "./shipPanel.css";

// Admin -> Orders -> "Ship this piece", on the panel under one order (Andy, 2026-12-08: "also i want the site to be
// able to create labels automatically for UPS , USPS , Fedex , and know the prices beforehand !"). Admin picks a
// parcel (presets she tunes), sees USPS, UPS and FedEx prices side by side, cheapest marked, and buys one label with
// one confirm. Everything is done on the server (api/_lib/shipping.js), which refuses an unpaid order whatever this
// screen shows; here an unpaid order only says it ships once paid. The tracking goes onto the order; the collector
// is emailed only through the order's own "Mark shipped" question, never by buying a label.
// onLabel(tracking, label): the order's new tracking, to show in its row, and the label bought (its cost goes under
// the order's shipping, ShipCost.jsx). onMarkShipped(): opens that question. bare: inside the Ship dialog, whose own
// head already names the piece, the collector and where it goes.
// The prices come on their own as it opens, every extra priced exactly (Andy, 2026-12-14: "let the admin decide that
// and have the correct info on whats going to be the cost"): the server asks Shippo with and without insurance and the
// signature at once (every: true), so each switch shows what it adds per carrier, on or off, and flipping one changes
// every price at once with no new request. The price shown is the price bought: each list keeps its own rate ids.
// Only a new size asks again ("See prices again").
const SIDES = [["length", "Length", "in"], ["width", "Width", "in"], ["height", "Height", "in"], ["weight", "Weight", "lb"]];
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const UNREAD = "Shipping couldn't be read just now. Close this and open it again.";
const asText = (p) => Object.fromEntries(SIDES.map(([k]) => [k, p ? String(p[k]) : ""]));
const why = (e, other) => (e?.signedOut ? SIGNED_OUT : e?.message || other);
// What went wrong, under the prices. A carrier not switched on in Shippo yet (Andy, 2026-12-15) is not a fault: it is
// said calmly, with the way to Shippo's Carriers page as a link (a new tab, so this window and its prices stay).
function Said({ err }) {
  if (!carrierOffIn(err)) return <p className="ship-err" role="alert">{err}</p>;
  const [before, after] = err.split(CARRIERS_LINK);
  return (
    <p className="ship-warn ship-carrier-off" role="alert">
      {before}<a href={SHIPPO_CARRIERS_URL} target="_blank" rel="noopener noreferrer">{CARRIERS_LINK}</a>{after}
    </p>
  );
}

export default function ShipPanel({ order, art, onLabel, onMarkShipped, bare = false }) {
  const paid = isPaid(order.status);
  const d = shipDefaults(art);
  const insured = insuredFor(order);
  const [status, setStatus] = useState(null); // { connected, shipsFrom, label }
  const [readErr, setReadErr] = useState("");
  const [preset, setPreset] = useState(d.preset);
  const [size, setSize] = useState(() => asText(presetSize(d.preset)));
  const [insure, setInsure] = useState(d.insurance && insured > 0);
  const [sign, setSign] = useState(d.signature);
  const [options, setOptions] = useState(null); // the price lists last seen, one per combination of the extras
  const [said, setSaid] = useState("");
  const [pick, setPick] = useState(null); // "<carrier>|<service>", kept as the switches change
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [sure, setSure] = useState(false); // the one confirm, open
  const [notice, setNotice] = useState("");
  const [off, setOff] = useState([]); // carriers Shippo would not sell from yet: marked, never picked for her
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

  const rates = options ? ratesFor(options, insure, sign, off) : null;
  const keyOf = (r) => `${r.carrier}|${r.service}`;
  // A new size after the prices came: they no longer match, so they go.
  const changed = () => { if (options) setStale(true); setOptions(null); setPick(null); setSure(false); setErr(""); };
  const choosePreset = (key) => { setPreset(key); setSize(asText(presetSize(key))); changed(); };
  const setSide = (k, v) => { setPreset(null); setSize((s) => ({ ...s, [k]: v })); changed(); };

  const seePrices = async () => {
    if (going.current) return;
    const { parcel, problem } = parcelOf(size);
    if (problem) { setErr(problem); return; }
    going.current = true; setBusy("prices"); setErr(""); setStale(false); setSure(false);
    try {
      const r = await adminAction("ship-rates", { orderId: order.id, parcel, insurance: insure, signature: sign, every: true });
      setOptions(r.options || { [`${r.insurance ? "i" : ""}${r.signature ? "s" : ""}`]: r.rates || [] });
      setSaid(r.said || "");
      const first = (r.rates || []).find((x) => !off.includes(x.carrier)) || r.rates?.[0];
      setPick(first ? keyOf(first) : null);
      setInsure(!!r.insurance); setSign(!!r.signature);
    } catch (e) {
      console.error("Ship prices:", e?.message || e);
      setErr(why(e, "The prices couldn't be had just now. Please try again."));
    } finally { going.current = false; setBusy(""); }
  };

  // Ready to price: paid, connected, a Ships-from and a ship-to address, no label or tracking yet. Then once, on open.
  const ready = paid && status?.connected && status.shipsFrom && !status.label && hasShipAddress(order) && !hasTrackingSaved(order);
  const asked = useRef(false);
  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    seePrices();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = rates?.find((r) => keyOf(r) === pick) || rates?.find((r) => !r.off) || rates?.[0] || null;
  const flip = (which) => { (which === "insurance" ? setInsure : setSign)((v) => !v); setSure(false); setErr(""); };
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
      if (/changed/.test(e?.message || "")) { setOptions(null); setPick(null); setStale(true); }
      // That carrier is not switched on in Shippo yet: its prices stay, marked, and the pick moves to the cheapest one
      // that can be bought. Nothing was bought; the window stays open.
      if (carrierOffIn(e?.message) && chosen) { setOff((o) => (o.includes(chosen.carrier) ? o : [...o, chosen.carrier])); setPick(null); }
      setAgain((n) => n + 1);
    } finally { going.current = false; setBusy(""); }
  };

  // What insurance and the signature add, per carrier, on or off: Shippo's own figures, with and without.
  const cost = (what) => {
    if (options) return extraWords(extraCosts(options, what, { insurance: insure, signature: sign }));
    return busy === "prices" ? "Finding its exact cost…" : "Its exact cost shows with the prices.";
  };

  if (!paid) {
    return (
      <section className="ship-panel ship-calm" aria-label="Ship this piece">
        {!bare && <h3 className="ship-title">Ship this piece</h3>}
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
    // "Print label": the label 20% smaller (Andy, 2026-12-21: "when printing the shipping label it should be 20% smaller
    // than the actual size it has plz"), made on the server from the shop's own copy (or Shippo's) and opened through a
    // link that lasts two minutes and only Admin can ask for. The tab opens inside the tap, as browsers only allow a new
    // tab there, then goes to the label. Not made: the full-size copy's link; not given either: Shippo's own link.
    const printLabel = (e) => {
      if ((!label.kept && !label.labelUrl) || typeof window === "undefined" || typeof window.open !== "function") return;
      const tab = window.open("", "_blank");
      if (!tab) return;
      e.preventDefault();
      try {
        tab.opener = null;
        tab.document.title = "Shipping label";
        tab.document.body.style.cssText = "font:18px/1.5 Georgia,serif;color:#3a2d3b;padding:32px";
        tab.document.body.textContent = "Opening the label…";
      } catch { /* the tab is already elsewhere: nothing to write */ }
      const go = (r) => (typeof r?.url === "string" && /^https:\/\//.test(r.url) ? (tab.location.replace(r.url), true) : false);
      const shippoCopy = () => { if (label.labelUrl) tab.location.replace(label.labelUrl); else tab.close(); };
      const fullSize = () => (label.kept ? adminAction("ship-label-link", { orderId: order.id }) : Promise.resolve(null))
        .then((r) => go(r) || shippoCopy())
        .catch((x) => { console.error("Print label:", x?.message || x); shippoCopy(); });
      adminAction("ship-label-print", { orderId: order.id })
        .then((r) => go(r) || fullSize())
        .catch((x) => { console.error("Print label, 20% smaller:", x?.message || x); fullSize(); });
    };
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
          {(label.labelUrl || label.kept) && <a className="ship-btn ship-btn-pink" href={label.labelUrl || undefined} target="_blank" rel="noopener noreferrer" onClick={printLabel}>Print label ↗</a>}
          {onMarkShipped && order.status === "paid" && <button type="button" className="ship-btn" onClick={onMarkShipped}>Mark shipped…</button>}
        </div>
        {notice && <p className="ship-warn" role="status">{notice}</p>}
        <p className="ship-how">{`The tracking is saved on this order${label.kept ? ", and a copy of the label is kept in the shop's private records" : ""}.`}{order.status === "paid" ? " It turns Shipped by itself at the carrier's first scan, and the collector is emailed then. “Mark shipped…” does it now, asking first." : ""}</p>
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
        {!bare && <h3 className="ship-title">Ship this piece</h3>}
        <p className="ship-lead">Add your Ships-from address in Settings first.</p>
        <p className="ship-how">Admin → Settings → Ships from. It is the return address on every label.</p>
      </section>
    );
  }
  if (!hasShipAddress(order)) {
    return (
      <section className="ship-panel ship-calm" aria-label="Ship this piece">
        {!bare && <h3 className="ship-title">Ship this piece</h3>}
        <p className="ship-lead">Add the collector's shipping address first.</p>
        <p className="ship-how">{bare ? "Ship to → Add, in this order's row or its Details. The prices open here once it is in." : "Ship to → Add, on this order. The prices open here once it is in."}</p>
      </section>
    );
  }

  return (
    <section className="ship-panel" aria-label="Ship this piece">
      {!bare && (
        <div className="ship-head">
          <h3 className="ship-title">Ship this piece</h3>
          <p className="ship-to">{`To ${order.ship_name || "the collector"} · ${[order.ship_city, order.ship_state].filter(Boolean).join(", ")}`}</p>
        </div>
      )}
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
            <div className="ship-cover-name">Insurance{insured > 0 ? ` for ${wholeMoney(insured)}` : ""}
              <InfoTip about="insurance">{insured > 0
                ? `Pays out if the parcel is lost or damaged on the way: up to ${wholeMoney(insured)}, ${insured >= MAX_INSURED && Number(order.amount) > MAX_INSURED ? `the most Shippo covers (the piece sold for ${wholeMoney(order.amount)})` : "the piece's price"}, through Shippo. What it adds is Shippo's own figure for each carrier, with it and without it, for this parcel. Off, the parcel goes with only what the carrier itself includes.`
                : "This order has no price, so there is nothing to insure it for."}</InfoTip>
            </div>
            <div className="ship-how ship-extra">{insured > 0 ? cost("insurance") : "This order has no price to insure."}</div>
          </div>
          <Switch on={insure} label="Insure this parcel" disabled={!insured || busy === "buy"} onClick={() => flip("insurance")} />
        </div>
        <div className="ship-cover-row">
          <div>
            <div className="ship-cover-name">Signature at the door
              <InfoTip about="the signature">The carrier asks someone at the door to sign before leaving the parcel, so the piece is never left on a porch. What it adds is each carrier's own charge, through Shippo, with it and without it, for this parcel.</InfoTip>
            </div>
            <div className="ship-how ship-extra">{cost("signature")}</div>
          </div>
          <Switch on={sign} label="Ask for a signature at the door" disabled={busy === "buy"} onClick={() => flip("signature")} />
        </div>
      </div>

      {(!options || busy === "prices") && (
        <div className="ship-actions">
          <button type="button" className="ship-btn ship-btn-pink" onClick={seePrices} disabled={!!busy}>{busy === "prices" ? "Finding prices…" : stale || err ? "See prices again" : "See prices"}</button>
        </div>
      )}
      {stale && !options && <p className="ship-how" role="status">New size. Tap See prices again for fresh ones.</p>}

      {rates && rates.length > 0 && (<>
        <p className="ship-label ship-rates-head">Label prices
          <InfoTip about="the label prices">{`The postage Shippo charges the shop's card for this label, ${insure || sign ? `with ${[insure && "the insurance", sign && "the signature"].filter(Boolean).join(" and ")} included` : "with no extras"}, quoted for this parcel just now. The price you pick is the price you pay. The collector pays nothing for shipping and never sees it.`}</InfoTip>
        </p>
        <p className="ship-rates-note">{pricesHold(insure, sign)}</p>
        <div className="ship-rates" role="radiogroup" aria-label="Label prices">
          {rates.map((r) => (
            <label key={r.id} className={`ship-rate${chosen?.id === r.id ? " is-picked" : ""}${r.off ? " is-off" : ""}`}>
              <input type="radio" name={`ship-rate-${order.id}`} checked={chosen?.id === r.id} onChange={() => { setPick(keyOf(r)); setSure(false); }} disabled={!!busy} />
              <span className="ship-carrier">{r.carrierName}</span>
              <span className="ship-service">{r.service}<span className="ship-days">{daysWords(r.days)}</span></span>
              {r.cheapest && <span className="ship-best">Cheapest</span>}
              {r.off && <span className="ship-off">Not switched on in Shippo yet</span>}
              <span className="ship-price">{money(r.amount)}</span>
            </label>
          ))}
        </div>
      </>)}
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
      {err && <Said err={err} />}
    </section>
  );
}
