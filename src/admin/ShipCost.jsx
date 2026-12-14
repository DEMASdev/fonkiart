import { useState } from "react";
import { adminAction } from "../lib/adminDb";
import { costAmount, costOf, shippingSoFar } from "../lib/shipCost";
import { money } from "../lib/shipLabel";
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
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const percent = (share) => `${(share * 100).toFixed(1).replace(/\.0$/, "")}%`;

// costs: { <order id>: cost } as the server answers; state: "loading", "ok" or "failed".
export function ShippingSoFar({ orders, costs, state }) {
  const s = shippingSoFar(orders, costs || {});
  const figures = [
    ["Orders shipped", String(s.shipped)],
    ["Spent on shipping", s.counted ? money(s.total) : "—"],
    ["Average per order", s.average === null ? "—" : money(s.average)],
    ["Of their sales", s.share === null ? "—" : percent(s.share)],
  ];
  return (
    <section className="ship-sofar" aria-label="Shipping so far">
      <div className="ship-sofar-head">
        <h3 className="ship-sofar-title">Shipping so far</h3>
        <p className="ship-sofar-sub">What the shop pays to send its pieces. Only you see this.</p>
      </div>
      {state === "failed" ? (
        <p className="ship-sofar-err" role="alert">The shipping costs couldn't be read just now. Open Orders again in a moment.</p>
      ) : state === "loading" ? (
        <p className="ship-sofar-note">Gathering the costs…</p>
      ) : !s.shipped ? (
        <p className="ship-sofar-note">Nothing has shipped yet. As each piece goes out, what it cost to send gathers here.</p>
      ) : (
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
      </div>
    );
  }
  if (amount !== null) {
    return (
      <div className="o-cost" data-source="hand">
        <span className="o-cost-k">Shipping cost</span> <span className="o-cost-v">{money(amount)}</span>
        <button className="tap o-link o-cost-btn" aria-expanded={!!open} onClick={onOpen}>Edit cost</button>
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
