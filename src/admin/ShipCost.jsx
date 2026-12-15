import { useState } from "react";
import { adminAction } from "../lib/adminDb";
import { CR_AREA, CR_CARRIERS, CR_LEAVES_OUT, DHL_LEAVES_OUT, DHL_ZONE_WORDS, costAmount, costOf, crEstimate, crFigure, crList, crLower, crQuoteOf, crSoFar, dhlAreaCharge, dhlEstimate, shippingSoFar } from "../lib/shipCost";
import { PRESETS, money } from "../lib/shipLabel";
import InfoTip from "./InfoTip";
import "./shipCost.css";

// Admin -> Orders: what shipping really costs the shop (Andy, 2026-12-14: "for now we pay shipping, we WANT to know
// the cost of shipping before we ship ... admin see's it to know how much is going to cost, then after a few orders
// we'll decide to either do flat cost or put shipping cost or free shipping"; "that cost should be saved on each
// order ... the real shipping cost! but do not display to the client"). ADMIN ONLY: the collector never sees any of it.
//   - ShippingSoFar: the band at the top of Orders: orders shipped, spent on shipping, the average, the share of
//     those orders' sales, and how many shipped orders still have no cost.
//   - ShipCostLine: under an order's shipping: its cost, "Label bought here" (Shippo's own charge, never typed), or a
//     quiet "No shipping cost yet" with Add cost.
//   - ShipCostForm: "Shipping cost (USD)" on the order's panel, for a piece sent any other way; it can be corrected.
// And "From Costa Rica" (Andy, 2026-12-14: "We do want to know the cost of shipping from CR!! For admin to know only and
// each order to save separately ( $ this much if shipped from CR ) be it using dhl or fedex"), the same way:
//   - CrLine: under each order's shipping: what it would cost from Costa Rica by FedEx and by DHL (Andy, 2026-12-15:
//     "i want to know also using DHL from CR"), each by its 2026 price list or her real quote, the lower one marked
//     quietly, one "?" each for what is not included; and whether the figures are kept with the order yet.
//   - CrPanel: on the order's panel: the box for the estimates, the estimates and where they come from, a real DHL or
//     FedEx quote, and the rule that keeps them.
//   - ShippingSoFar's last part: the same orders three ways: what the US cost, FedEx and DHL from Costa Rica.
// For knowing only (Andy: "that's just to know so we know how much would have cost"): never a choice, never a button.
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const percent = (share) => `${(share * 100).toFixed(1).replace(/\.0$/, "")}%`;

const day = (iso, year = true) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year && { year: "numeric" }) });
};
const kilos = (n) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 1 })} kg`;
const boxWords = (b) => `${b.length} × ${b.width} × ${b.height} in, ${b.weight} lb`;
const BEFORE = CR_LEAVES_OUT;
const times = (x) => (x >= 1 ? `about ${x.toFixed(1).replace(/\.0$/, "")} times the US cost` : `about ${Math.round(x * 100)}% of the US cost`);
// Each carrier's line in "From Costa Rica": its service, in the order FedEx then DHL (never re-sorted, so it reads the
// same on every order); the lower one carries a quiet "Lower".
const CR_LINES = [["fedex", "FedEx Economy"], ["dhl", "DHL Express Worldwide"]];

// costs: { <order id>: cost } as the server answers; state: "loading", "ok" or "failed". crs, crState: the same for
// "From Costa Rica".
export function ShippingSoFar({ orders, costs, state, crs, crState }) {
  const s = shippingSoFar(orders, costs || {});
  const c = crSoFar(orders, costs || {}, crs || {});
  const figures = [
    ["Orders shipped", String(s.shipped)],
    ["Spent on shipping", s.counted ? money(s.total) : "—"],
    ["Average per order", s.average === null ? "—" : money(s.average)],
    ["Of their sales", s.share === null ? "—" : percent(s.share)],
  ];
  // Nothing to count yet (or still reading, or unread): ONE quiet line, no card (Andy, 2026-12-14: "there's so much
  // wasted space !"). With figures: a compact band.
  if (state !== "ok" || !s.shipped) {
    return (
      <section className="ship-sofar is-quiet" aria-label="Shipping so far">
        <h3 className="ship-sofar-title">Shipping so far</h3>
        {state === "failed" ? <p className="ship-sofar-err" role="alert">The shipping costs couldn't be read just now. Open Orders again in a moment.</p>
          : state === "loading" ? <p className="ship-sofar-note">Gathering the costs…</p>
          : <p className="ship-sofar-note">Nothing has shipped yet. As each piece goes out, what it cost to send gathers here.</p>}
      </section>
    );
  }
  return (
    <section className="ship-sofar" aria-label="Shipping so far">
      <div className="ship-sofar-head">
        <h3 className="ship-sofar-title">Shipping so far</h3>
        <p className="ship-sofar-sub">What the shop pays to send its pieces. Only you see this.
          <InfoTip about="what Shipping so far counts">Every order that went out by a carrier: a label bought here counts at Shippo's own charge; a piece sent any other way counts at the cost you typed in its Details. Pickups and hand deliveries are not counted. "Of their sales" is what those orders cost to send, against what they sold for.</InfoTip>
        </p>
      </div>
      {(
        <>
          <dl className="ship-sofar-figs">
            {figures.map(([label, value]) => (
              <div key={label} className="ship-sofar-fig">
                <dt>{label}</dt>
                <dd>{value}</dd>
                {label === "Of their sales" && s.share !== null && (
                  <span className="ship-sofar-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(2, s.share * 100))}%` }} /></span>
                )}
              </div>
            ))}
          </dl>
          {s.missing ? (
            <p className="ship-sofar-missing"><span className="ship-sofar-dot" aria-hidden="true" />
              {s.missing === 1 ? "1 shipped order has no cost yet. Add it on the order below." : `${s.missing} shipped orders have no cost yet. Add each on its order below.`}</p>
          ) : (
            <p className="ship-sofar-done"><span className="ship-sofar-tick" aria-hidden="true">✓</span>Every shipped order has its cost.</p>
          )}
          {crState === "failed" ? (
            <p className="ship-sofar-note">The Costa Rica figures couldn't be read just now. Open Orders again in a moment.</p>
          ) : crState === "ok" && c.orders > 0 && (
            <div className="ship-sofar-cr">
              <p className="ship-sofar-cr-k">
                For comparison only: {c.orders === 1 ? "the same order from Costa Rica" : `the same ${c.orders} orders from Costa Rica`}
                <InfoTip about="the Costa Rica comparison">{`What these ${c.orders === 1 ? "order" : `${c.orders} orders`} cost to send from the US, against what the same ${c.orders === 1 ? "box" : "boxes"} would have cost from Costa Rica: FedEx International Economy and DHL Express Worldwide, each by its 2026 Costa Rica price list, or by a real quote where you typed one. Only orders with a US cost and both Costa Rica figures are counted, so all three totals are for the same orders. The estimates leave out each carrier's fuel charge (FedEx sets it each week, DHL each month; neither prints a figure) and, for some addresses, an area charge: FedEx $${CR_AREA.fedex.from} to $${CR_AREA.fedex.upTo}, DHL at least $${CR_AREA.dhl.min}. For knowing only.`}</InfoTip>
              </p>
              <dl className="ship-sofar-cr-figs">
                {[["us", "From the US", c.us], ["fedex", "FedEx from Costa Rica", c.fedex], ["dhl", "DHL from Costa Rica", c.dhl]].map(([k, label, f]) => (
                  <div key={k} className="ship-sofar-cr-fig" data-carrier={k}>
                    <dt>{label}</dt>
                    <dd>{money(f.total)}</dd>
                    <dd className="ship-sofar-cr-per"><span>{money(f.average)} an order</span>{f.times != null && <span className="ship-sofar-cr-times">{times(f.times)}</span>}</dd>
                  </div>
                ))}
              </dl>
              <p className="ship-sofar-cr-sub">
                {quotesWords(c)}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// Under the band's three columns: how the Costa Rica figures were reached, in one quiet line.
function quotesWords(c) {
  const est = "Estimates by each carrier's 2026 price list, before fuel and area charges";
  const by = [c.fedex.quotes && `FedEx ${c.fedex.quotes} of ${c.orders}`, c.dhl.quotes && `DHL ${c.dhl.quotes} of ${c.orders}`].filter(Boolean).join(" and ");
  return by ? `${est}; ${by} by a real quote.` : `${est}.`;
}

// Under an order's shipping. cost: the server's, or undefined; open: its form is open; onOpen(): opens it.
export function ShipCostLine({ cost, open, onOpen }) {
  const amount = costAmount(cost);
  if (amount !== null && cost.source === "label") {
    return (
      <div className="o-cost" data-source="label">
        <span className="o-cost-k">Shipping cost</span> <span className="o-cost-v">{money(amount)}</span>
        {/* The carrier already leads the order's shipping (its tracking), and the Label panel names the service. */}
        <span className="o-cost-src" title={[cost.carrier, cost.service].filter(Boolean).join(" · ") || undefined}>Label bought here</span>
        <InfoTip about="this cost">{`What the shop paid Shippo for this label${[cost.carrier, cost.service].filter(Boolean).length ? ` (${[cost.carrier, cost.service].filter(Boolean).join(" · ")})` : ""}: postage, with the insurance and signature it was bought with. Shippo's own charge, kept as it was bought; it can't be changed by hand. Only you see it, and it adds up in Shipping so far.`}</InfoTip>
      </div>
    );
  }
  if (amount !== null) {
    return (
      <div className="o-cost" data-source="hand">
        <span className="o-cost-k">Shipping cost</span> <span className="o-cost-v">{money(amount)}</span>
        <button className="tap o-link o-cost-btn" aria-expanded={!!open} onClick={onOpen}>Edit cost</button>
        <InfoTip about="this cost">What the shop paid to send this piece, as you typed it: postage, insurance and any extras. Only you see it, and it adds up in Shipping so far. Edit it any time.</InfoTip>
      </div>
    );
  }
  return (
    <div className="o-cost is-none">
      <span className="o-cost-none">No shipping cost yet</span>
      <button className="tap o-link o-cost-btn" aria-expanded={!!open} onClick={onOpen}>Add cost</button>
    </div>
  );
}

// "Shipping cost (USD)", on the order's panel. onSaved(cost): what the server kept (null when taken off); onClose().
export function ShipCostForm({ order, cost, onSaved, onClose }) {
  const had = cost?.source === "hand" && costAmount(cost) !== null;
  const [text, setText] = useState(had ? cost.amount.toFixed(2) : "");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const save = async (typed) => {
    if (busy) return;
    const { amount, problem } = costOf(typed);
    if (problem) { setErr(problem); return; }
    if (amount === null && !had) { setErr("Type what it cost to send, like 24.10."); return; }
    setBusy(amount === null ? "remove" : "save");
    setErr("");
    try {
      const r = await adminAction("ship-cost-set", { orderId: order.id, amount });
      onSaved(r?.cost ?? null);
    } catch (e) {
      setBusy("");
      setErr(e?.signedOut ? SIGNED_OUT : e?.message || "The cost couldn't be saved just now. Please try again.");
    }
  };
  const id = `ship-cost-${order.id}`;
  return (
    <div className="o-cost-form">
      <label className="o-cost-label" htmlFor={id}>Shipping cost (USD)</label>
      <div className="o-cost-row">
        <span className="o-cost-box">
          <em aria-hidden="true">$</em>
          <input id={id} className="o-cost-input" type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" value={text} disabled={!!busy}
            onChange={(e) => { setText(e.target.value); setErr(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(text); } }} />
        </span>
        <button className="tap o-cost-save" onClick={() => save(text)} disabled={!!busy}>{busy === "save" ? "Saving…" : "Save"}</button>
        <button className="tap o-cost-cancel" onClick={onClose} disabled={!!busy}>Cancel</button>
        {had && <button className="tap o-link o-cost-remove" onClick={() => save("")} disabled={!!busy}>{busy === "remove" ? "Removing…" : "Remove cost"}</button>}
      </div>
      <p className="o-cost-hint">What the shop paid to send this piece: postage, insurance and any extras. Kept with the order for you; the collector never sees it.</p>
      {err && <p className="track-err" role="alert">⚠ {err}</p>}
    </div>
  );
}

// ── From Costa Rica ────────────────────────────────────────────────────────────────────────────────────────────────
// Under an order's shipping. cr: the server's ({ box, estimate, dhl, quote, kept, labelBox }); open: its panel is open.
// One line per carrier: its figure (her quote when it is that carrier's, else its estimate), its service, a quiet
// "Lower" on the lower one, and one "?" saying what the figure is and what it leaves out, with how much.
export function CrLine({ cr, open, onOpen }) {
  const lower = crLower(cr);
  return (
    <div className={`o-cr${cr?.kept ? " is-kept" : ""}`}>
      {CR_LINES.map(([k, service]) => {
        const f = crFigure(cr, k);
        return (
          <div key={k} className="o-cr-row" data-carrier={k} data-from={f?.from || "none"}>
            {f ? <span className="o-cr-v">{money(f.amount)}</span> : null}
            <span className="o-cr-what">{f?.from === "quote" ? `${CR_CARRIERS[k]} quote` : f ? service : `No ${CR_CARRIERS[k]} estimate for this address`}</span>
            {lower === k && <span className="o-cr-lower">Lower</span>}
            {f && <InfoTip about={`the ${CR_CARRIERS[k]} figure`}>{k === "dhl" ? dhlTip(cr, f) : fedexTip(cr, f)}</InfoTip>}
          </div>
        );
      })}
      <span className="o-cr-foot">
        <span className={`o-cr-kept${cr?.kept ? " is-on" : ""}`}>{cr?.kept ? `Locked in since ${day(cr.kept.at, false)}` : "Locks in when it ships; until then it follows each carrier's prices"}</span>{" "}
        <button className="tap o-link o-cr-btn" aria-expanded={!!open} onClick={onOpen}>{cr?.quote ? "Edit quote" : "Box & quote"}</button>
      </span>
    </div>
  );
}
const forBox = (box) => (box ? `the ${box.name || "chosen"} box (${boxWords(box)})` : "this piece's box");
// Each "?" says how much, what, why and up to how much (Andy, 2026-12-14): her quote first when there is one, then the
// carrier's estimate, what it is for, and what it leaves out, with the figure its price list gives.
const QUOTED = (name, f) => (f.from === "quote" ? `Your real ${name} quote, ${money(f.amount)}, counts in place of ${name}'s estimate. ` : "");
const ONLY = "For knowing only: no collector or checkout ever sees it.";
// FedEx's: Economy and the faster Priority, the box and billed weight; not included: fuel (weekly), area ($4 to $45).
function fedexTip(cr, f) {
  const e = cr?.estimate;
  return `${QUOTED("FedEx", f)}${e ? `FedEx's estimate: International Economy from Costa Rica, ${money(e.economy)} (International Priority, faster: ${money(e.priority)}), by its 2026 Costa Rica price list, for ${forBox(cr.box)}, billed at ${kilos(e.billedKg)}. Not included: FedEx's fuel charge, set each week (its list prints no figure), and, for some US addresses, an area charge of $${CR_AREA.fedex.from} to $${CR_AREA.fedex.upTo}. ` : ""}${ONLY}`;
}
// DHL's: Express Worldwide to the order's zone, the box, billed weight and any charge the box itself adds; not included:
// fuel (monthly), a remote address ($0.70 a kilo, at least $39), taxes; and a round tube's $23.
const DHL_EXTRA = { overweight: "for a piece over 70 kg", oversize: "for a side over 100 cm, or a second side over 80 cm", handling: "for a piece of 25 kg or more" };
function dhlTip(cr, f) {
  const d = cr?.dhl;
  const extras = (d?.extras || []).filter((x) => DHL_EXTRA[x.what]).map((x) => `DHL's $${x.usd} charge ${DHL_EXTRA[x.what]}`);
  const tube = cr?.box?.key === "tube" && !extras.length ? " If the tube is round, DHL adds $23 for handling it by hand." : "";
  return `${QUOTED("DHL", f)}${d ? `DHL's estimate: Express Worldwide from Costa Rica to ${DHL_ZONE_WORDS[d.zone] || "the US"} (DHL's zone ${d.zone}), ${money(d.total)}, by its 2026 Costa Rica price list, for ${forBox(cr.box)}, billed at ${kilos(d.billedKg)}${extras.length ? `, with ${extras.join(" and ")}` : ""}. DHL has no slower, cheaper service from Costa Rica. Not included: DHL's fuel charge, set each month (its list prints no figure); for a remote address, an area charge of ${money(dhlAreaCharge(d.billedKg))} ($${CR_AREA.dhl.perKg.toFixed(2)} a kilo, at least $${CR_AREA.dhl.min}); and taxes.${tube} ` : ""}${ONLY}`;
}

// On the order's panel: the box, the estimates and where they come from, a real quote, and the rule that keeps them.
// onSaved(cr): what the server kept; onClose().
export function CrPanel({ order, cr, onSaved, onClose }) {
  const had = cr?.quote || null;
  const boxes = [...(cr?.labelBox ? [cr.labelBox] : []), ...PRESETS.map((p) => ({ ...p, from: "chosen" }))];
  const [pick, setPick] = useState(cr?.box?.key || "medium");
  const [choosing, setChoosing] = useState(false);
  const [carrier, setCarrier] = useState(had?.carrier || "");
  const [text, setText] = useState(had ? had.amount.toFixed(2) : "");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const same = pick === cr?.box?.key;
  const box = same ? cr.box : boxes.find((b) => b.key === pick) || cr?.box;
  // No FedEx estimate: FedEx prices the address in another zone; no DHL one: outside DHL's zones 2 and 3. Else the saved
  // estimate for the saved box (as it was kept, never priced again), or, for another box, what it comes to by the
  // current list, DHL's in the order's own zone.
  const away = !cr?.estimate, zone = cr?.dhl?.zone ?? null;
  const est = away ? null : same ? cr.estimate : crEstimate(box);
  const dhl = zone === null ? null : same ? cr.dhl : dhlEstimate(box, zone);
  const list = crList(est?.list), dhlList = crList(dhl?.list);
  const save = async (removing) => {
    if (busy) return;
    const payload = { orderId: order.id };
    if (!same) payload.box = pick;
    if (removing) payload.quote = null;
    else if (text.trim()) {
      const q = crQuoteOf(carrier, text);
      if (q.problem) { setErr(q.problem); return; }
      payload.quote = q.quote;
    } else if (had) payload.quote = null;
    if (!("box" in payload) && !("quote" in payload)) payload.quote = null;
    setBusy(removing ? "remove" : "save");
    setErr("");
    try {
      const r = await adminAction("ship-cr-set", payload);
      onSaved(r?.cr ?? cr);
    } catch (e) {
      setBusy("");
      setErr(e?.signedOut ? SIGNED_OUT : e?.message || "It couldn't be saved just now. Please try again.");
    }
  };
  const from = { chosen: "chosen by you", piece: "the usual box for this piece" }[box?.from] || "";
  const id = `cr-quote-${order.id}`;
  return (
    <div className="cr-panel">
      <div className="cr-head">
        <p className="cr-title">From Costa Rica</p>
        <p className="cr-sub">What this piece would cost to send from Costa Rica to the collector. Only you see this.</p>
      </div>

      <div className="cr-cols">
        <div className="cr-col">
          <div className="cr-block">
            <p className="cr-label">Box for the estimates</p>
            <div className="cr-box-now">
              <span className="cr-box-name">{box?.name}</span>{" "}
              <span className="cr-box-size">{box ? boxWords(box) : ""}</span>{" "}
              {same && from && <span className="cr-box-from">{from}</span>}{" "}
              <button className="tap o-link cr-box-change" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)} disabled={!!busy}>{choosing ? "Done" : "Change box"}</button>
            </div>
            {choosing && (
              <div className="cr-boxes" role="radiogroup" aria-label="Box for the estimates">
                {boxes.map((b) => {
                  const mine = b.key === cr?.box?.key;
                  const e = away ? null : mine ? cr.estimate : crEstimate(b);
                  const d = zone === null ? null : mine ? cr.dhl : dhlEstimate(b, zone);
                  const says = [e && `FedEx ${money(e.economy)}`, d && `DHL ${money(d.total)}`].filter(Boolean).join(" · ");
                  return (
                    <button key={b.key} type="button" role="radio" aria-checked={pick === b.key} data-box={b.key} className={`cr-box${pick === b.key ? " is-on" : ""}`}
                      onClick={() => { setPick(b.key); setErr(""); }} disabled={!!busy}>
                      <span className="cr-box-name">{b.name}</span>
                      <span className="cr-box-size">{boxWords(b)}</span>
                      <span className="cr-box-est">{says || "No estimate for this address"}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="cr-block cr-est">
            <p className="cr-label">Estimates for this box</p>
            {(est || dhl) && (
              <dl className="cr-figs">
                {est && <div className="cr-fig" data-carrier="fedex"><dt>FedEx International Economy</dt><dd>{money(est.economy)}</dd></div>}
                {est && <div className="cr-fig" data-carrier="fedex"><dt>FedEx International Priority</dt><dd>{money(est.priority)}</dd></div>}
                {dhl && <div className="cr-fig" data-carrier="dhl"><dt>DHL Express Worldwide</dt><dd>{money(dhl.total)}</dd></div>}
              </dl>
            )}
            {est ? (
              <p className="cr-why">
                FedEx: billed at {kilos(est.billedKg)}: the greater of {kilos(est.actualKg)} on the scale and {kilos(est.dimKg)} by its size, rounded up as FedEx does.
                {" "}From {list ? <a href={list.source} target="_blank" rel="noopener noreferrer">FedEx's 2026 Costa Rica price list</a> : "FedEx's price list"}
                {", "}in force from {day(`${est.effective}T12:00:00Z`)}. An estimate, {BEFORE}.
              </p>
            ) : (
              <p className="cr-why">FedEx prices this address in another zone, so there is no FedEx estimate here.</p>
            )}
            {dhl ? (
              <p className="cr-why">
                DHL: billed at {kilos(dhl.billedKg)}: the same greater weight, to the nearest half kilo, as DHL's list says. To {DHL_ZONE_WORDS[dhl.zone]}, DHL's zone {dhl.zone}.
                {" "}From {dhlList ? <a href={dhlList.source} target="_blank" rel="noopener noreferrer">DHL's 2026 Costa Rica price list</a> : "DHL's price list"}. An estimate, {DHL_LEAVES_OUT}.
              </p>
            ) : (
              <p className="cr-why">DHL prices this address outside the zones taken here, so there is no DHL estimate.</p>
            )}
          </div>
        </div>

        <div className="cr-col cr-col-quote">
          <div className="cr-block">
            <label className="cr-label" htmlFor={id}>A real quote (USD)</label>
            <div className="cr-quote-row">
              <span className="cr-carriers" role="radiogroup" aria-label="Quoted by">
                {Object.entries(CR_CARRIERS).map(([k, name]) => (
                  <button key={k} type="button" role="radio" aria-checked={carrier === k} className={`cr-carrier${carrier === k ? " is-on" : ""}`}
                    onClick={() => { setCarrier(k); setErr(""); }} disabled={!!busy}>{name}</button>
                ))}
              </span>
              <span className="o-cost-box">
                <em aria-hidden="true">$</em>
                <input id={id} className="o-cost-input cr-quote-input" type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" value={text} disabled={!!busy}
                  onChange={(e) => { setText(e.target.value); setErr(""); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(false); } }} />
              </span>
            </div>
            <p className="cr-hint">When DHL or FedEx quotes this shipment, type it here: it becomes that carrier's figure from Costa Rica, with its estimate in the "?".</p>
          </div>

          <div className="cr-actions">
            <button className="tap o-cost-save" onClick={() => save(false)} disabled={!!busy}>{busy === "save" ? "Saving…" : "Save"}</button>
            <button className="tap o-cost-cancel" onClick={onClose} disabled={!!busy}>Cancel</button>
            {had && <button className="tap o-link o-cost-remove" onClick={() => save(true)} disabled={!!busy}>{busy === "remove" ? "Removing…" : "Remove quote"}</button>}
          </div>
          {err && <p className="track-err" role="alert">⚠ {err}</p>}

          <p className={`cr-kept${cr?.kept ? " is-on" : ""}`}>
            <span className="cr-kept-mark" aria-hidden="true" />
            {cr?.kept
              ? `Kept with this order since ${day(cr.kept.at)}${cr.kept.when === "shipped" ? ", when it went out" : ""}. A newer FedEx or DHL price list never changes it; only choosing another box prices it again.`
              : "Until this order goes out, its estimates follow FedEx's and DHL's current price lists. They are kept with the order when it ships, or as soon as you save here."}
          </p>
        </div>
      </div>
    </div>
  );
}
