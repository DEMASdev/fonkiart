import { useState } from "react";
import { adminAction } from "../lib/adminDb";
import { CR_CARRIERS, CR_COMPARE, CR_LEAVES_OUT, CR_ON_TOP, costAmount, costOf, crEstimate, crFigure, crList, crQuoteOf, crSoFar, shippingSoFar } from "../lib/shipCost";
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
//   - CrLine: under each order's shipping: what it would cost from Costa Rica (FedEx's 2026 estimate, or her real
//     quote with the estimate beside it, smaller), and whether that figure is kept with the order yet.
//   - CrPanel: on the order's panel: the box for the estimate, the estimate itself and where it comes from, a real DHL
//     or FedEx quote, and the rule that keeps it.
//   - ShippingSoFar's last line: the same orders, priced from Costa Rica.
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const percent = (share) => `${(share * 100).toFixed(1).replace(/\.0$/, "")}%`;

const day = (iso, year = true) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year && { year: "numeric" }) });
};
const kilos = (n) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 1 })} kg`;
const boxWords = (b) => `${b.length} × ${b.width} × ${b.height} in, ${b.weight} lb`;
const BEFORE = CR_LEAVES_OUT;
const times = (x) => (x >= 1 ? `about ${x.toFixed(1).replace(/\.0$/, "")} times their US cost` : `about ${Math.round(x * 100)}% of their US cost`);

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
              <p className="ship-sofar-cr-line">
                <span className="ship-sofar-cr-k">{c.orders === 1 ? "The same order from Costa Rica" : `The same ${c.orders} orders from Costa Rica`}</span>{" "}
                <span className="ship-sofar-cr-v">{money(c.total)}</span>
              </p>
              <p className="ship-sofar-cr-sub">
                {c.quotes === c.orders ? (c.orders === 1 ? "By its real quote" : "Every one by its real quote")
                  : `FedEx Economy est., ${BEFORE}${c.quotes ? ` · ${c.quotes} of ${c.orders} by a real quote` : " · no real quote typed yet"}`}
                {c.times !== null && ` · ${times(c.times)}`}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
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
// Under an order's shipping. cr: the server's ({ box, estimate, quote, kept, labelBox }); open: its panel is open.
export function CrLine({ cr, open, onOpen }) {
  const f = crFigure(cr), e = cr?.estimate;
  const box = cr?.box;
  return (
    <div className={`o-cr${cr?.kept ? " is-kept" : ""}`} data-from={f?.from || "none"}>
      <span className="o-cr-main">
        {f && <span className="o-cr-v">{money(f.amount)}</span>}{f && " "}
        <span className="o-cr-what">{f?.from === "quote" ? `${CR_CARRIERS[f.carrier]} quote` : f ? "FedEx Economy estimate" : "No FedEx estimate for this address"}</span>
        {(f || e) && (
          <InfoTip about="the Costa Rica figure">
            {f?.from === "quote" ? `The real price ${CR_CARRIERS[f.carrier]} quoted to send this piece from Costa Rica, as you typed it. It is the figure that counts. ` : ""}
            {e ? `FedEx International Economy from Costa Rica: ${money(e.economy)}; International Priority, faster: ${money(e.priority)}. From FedEx's 2026 Costa Rica price list, for ${box ? `the ${box.name || "chosen"} box (${boxWords(box)})` : "this piece's box"}, billed by the greater of its weight and its size. ${CR_ON_TOP}; neither is counted here, because FedEx does not publish what it will be for this address. ` : ""}
            Only you see it. It never reaches the collector or the checkout.
          </InfoTip>
        )}
      </span>
      {e && (
        <span className="o-cr-more">
          {f?.from === "quote" ? `FedEx Economy estimate ${money(e.economy)}, ${BEFORE}` : `Priority ${money(e.priority)}. Both ${BEFORE}`}
        </span>
      )}
      <span className="o-cr-foot">
        <span className={`o-cr-kept${cr?.kept ? " is-on" : ""}`}>{cr?.kept ? `Locked in since ${day(cr.kept.at, false)}` : "Locks in when it ships; until then it follows FedEx's prices"}</span>{" "}
        <button className="tap o-link o-cr-btn" aria-expanded={!!open} onClick={onOpen}>{cr?.quote ? "Edit quote" : "Box & quote"}</button>
      </span>
    </div>
  );
}

// On the order's panel: the box, the estimate and where it comes from, a real quote, and the rule that keeps it.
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
  // No estimate at all: FedEx prices the address in another zone. Else the saved estimate for the saved box (as it was
  // kept, never priced again), or, for another box, what it comes to by the current list.
  const away = !cr?.estimate;
  const est = away ? null : same ? cr.estimate : crEstimate(box);
  const list = crList(est?.list);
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
            <p className="cr-label">Box for the estimate</p>
            <div className="cr-box-now">
              <span className="cr-box-name">{box?.name}</span>{" "}
              <span className="cr-box-size">{box ? boxWords(box) : ""}</span>{" "}
              {same && from && <span className="cr-box-from">{from}</span>}{" "}
              <button className="tap o-link cr-box-change" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)} disabled={!!busy}>{choosing ? "Done" : "Change box"}</button>
            </div>
            {choosing && (
              <div className="cr-boxes" role="radiogroup" aria-label="Box for the estimate">
                {boxes.map((b) => {
                  const e = away ? null : b.key === cr?.box?.key ? cr.estimate : crEstimate(b);
                  return (
                    <button key={b.key} type="button" role="radio" aria-checked={pick === b.key} data-box={b.key} className={`cr-box${pick === b.key ? " is-on" : ""}`}
                      onClick={() => { setPick(b.key); setErr(""); }} disabled={!!busy}>
                      <span className="cr-box-name">{b.name}</span>
                      <span className="cr-box-size">{boxWords(b)}</span>
                      <span className="cr-box-est">{e ? `${kilos(e.billedKg)} billed · ${money(e.economy)} Economy` : "No FedEx estimate"}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="cr-block cr-est">
            <p className="cr-label">FedEx's estimate</p>
            {est ? (
              <>
                <dl className="cr-figs">
                  <div className="cr-fig"><dt>International Economy</dt><dd>{money(est.economy)}</dd></div>
                  <div className="cr-fig"><dt>International Priority</dt><dd>{money(est.priority)}</dd></div>
                </dl>
                <p className="cr-why">
                  Billed at {kilos(est.billedKg)}: the greater of {kilos(est.actualKg)} on the scale and {kilos(est.dimKg)} by its size, rounded up as FedEx does.
                  {" "}From {list ? <a href={list.source} target="_blank" rel="noopener noreferrer">FedEx's 2026 Costa Rica price list</a> : "FedEx's price list"}
                  {", "}in force from {day(`${est.effective}T12:00:00Z`)}. An estimate, {BEFORE}.
                </p>
              </>
            ) : (
              <p className="cr-why">FedEx prices this address in another zone, so there is no estimate here. A real quote is the figure that counts.</p>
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
            <p className="cr-hint">When DHL or FedEx quotes this shipment, type it here: it becomes the Costa Rica figure, with FedEx's estimate beside it.</p>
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
              ? `Kept with this order since ${day(cr.kept.at)}${cr.kept.when === "shipped" ? ", when it went out" : ""}. A newer FedEx price list never changes it; only choosing another box prices it again.`
              : "Until this order goes out, its estimate follows FedEx's current price list. It is kept with the order when it ships, or as soon as you save here."}
          </p>
        </div>
      </div>
    </div>
  );
}
