import { useEffect, useRef, useState } from "react";
import { SHIP_FIELDS, shipFields, withUsCountry } from "../lib/shipAddress";
import { neededFields, orderRef } from "../lib/orderRow";
import ArtThumb from "./ArtThumb";
import StatePicker from "./StatePicker";
import AddressBox, { ZipNote, zipKeys, zipNote, ZIP_HELD } from "../components/AddressBox";

// The shipping address pop-up of Admin -> Orders (Andy, 2026-11-18: "when click add shipping
// address a pop up should come up with prefilled info of the shipping information .... customer
// name , phone , etc if any and the blank spaces needed to be filled"). Built into the page, never
// a browser pop-up. The Add button beside the orange "Needs address" flag opens it, and so does
// Edit.
//  - It opens filled in with everything already known (shipPrefill, src/lib/orderRow.js), says
//    where that came from, and marks the required boxes still empty with "Needed".
//  - The cursor starts in the first empty box.
//  - Country left empty with a US state (code or name) fills in as the US, on leaving the State box and
//    on Save (withUsCountry, src/lib/shipAddress.js).
//  - Save checks it (shipFields) and hands it to onSave, which returns null once it is saved (the
//    page then closes this) or what went wrong. Enter in a box saves too.
//  - A US ZIP that is not five numbers gets a calm note just under the ZIP and Country boxes (ZipNote, AddressBox.jsx),
//    and Save waits until it is right. Any other country's postal code is its own.
//  - Cancel, Escape or a click outside close it without saving. Tab stays inside it.
// On a phone it fills the screen, with Save and Cancel always in reach at the bottom (index.css).
const WIDE = new Set(["ship_name", "ship_address"]);
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "";

export default function ShipAddressDialog({ order, art, prefill, clientName, busy, onSave, onClose }) {
  const [form, setForm] = useState(prefill.form);
  const [err, setErr] = useState("");
  const [zipTyping, setZipTyping] = useState(false);
  const zipParts = { zip: form.ship_zip, country: form.ship_country, state: form.ship_state };
  const box = useRef(null);
  const downOnBg = useRef(false);
  const needed = neededFields(SHIP_FIELDS, form);
  const labelOf = (column) => SHIP_FIELDS.find(([c]) => c === column)?.[1] ?? column;

  // The cursor in the first empty box (the first box when all are filled in); back where it was
  // when the pop-up closes.
  useEffect(() => {
    const back = document.activeElement;
    const inputs = [...box.current.querySelectorAll("input")];
    (inputs.find(i => !i.value.trim()) || inputs[0])?.focus();
    return () => { if (back?.isConnected && typeof back.focus === "function") back.focus(); };
  }, []);

  const onKeyDown = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab") return;
    const items = [...box.current.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !box.current.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    // Country left empty with a US state: the US (withUsCountry), shown in its box.
    const ready = withUsCountry(form);
    if (ready !== form) setForm(ready);
    const { fields, problem } = shipFields(ready);
    if (problem) {
      setErr(problem);
      box.current.querySelector(".is-needed input")?.focus();
      return;
    }
    if (zipNote({ zip: ready.ship_zip, country: ready.ship_country, state: ready.ship_state })) { setErr(ZIP_HELD); return; }
    const failed = await onSave(fields);
    if (failed) setErr(failed);
  };

  const sources = [];
  if (prefill.from.client) sources.push(`${clientName}'s saved details (Clients)`);
  if (prefill.from.orders.length === 1) sources.push(`their order of ${fmtDate(prefill.from.orders[0].created_at)}`);
  else if (prefill.from.orders.length > 1) sources.push("their earlier orders");
  const editing = !!String(order.ship_address || "").trim();

  return (
    <div className="ship-dlg-bg lock-scroll" onKeyDown={onKeyDown}
      onPointerDown={e => { downOnBg.current = e.target === e.currentTarget; }}
      onClick={e => { if (downOnBg.current && e.target === e.currentTarget) onClose(); }}>
      <div className="ship-dlg" role="dialog" aria-modal="true" aria-labelledby="ship-dlg-title" tabIndex={-1} ref={box}>
        <div className="ship-dlg-head">
          <ArtThumb key={art?.image || ""} art={art} size="big" />
          <div className="ship-dlg-head-text">
            <h2 id="ship-dlg-title" className="ship-dlg-title">{editing ? "Edit the shipping address" : "Add the shipping address"}</h2>
            <p className="ship-dlg-piece">{order.item_title || "Untitled"}</p>
            <p className="ship-dlg-who">
              <span>{orderRef(order)}</span>
              {clientName && <span>{clientName}</span>}
              {order.client_email && <span className="ship-dlg-email">{order.client_email}</span>}
            </p>
          </div>
        </div>
        {sources.length > 0 && <p className="ship-dlg-from">Filled in from {sources.join(" and ")}. Please check it.</p>}
        {needed.length > 0 && <p className="ship-dlg-todo">Still needed: {needed.map(labelOf).join(", ")}.</p>}
        <form className="ship-dlg-body" onSubmit={save} noValidate>
          <div className="ship-dlg-form">
            {SHIP_FIELDS.map(([column, label, , required]) => {
              const empty = needed.includes(column);
              // The street: a box that suggests real addresses and checks the one filled in (AddressBox.jsx). Its list
              // and its buttons sit in a plain group, not inside a label.
              const Field = column === "ship_address" ? "div" : "label";
              return (
                <Field key={column} className={`ship-dlg-field${WIDE.has(column) ? " wide" : ""}${empty ? " is-needed" : ""}`} role={column === "ship_address" ? "group" : undefined}>
                  <span className="ship-dlg-label">
                    <span className="ship-label-text">{label}</span>
                    {empty && <span className="ship-dlg-needed">Needed</span>}
                  </span>
                  {column === "ship_state"
                    ? <StatePicker value={form.ship_state} country={form.ship_country} placeholder="" label={label}
                        aria-required={required || undefined}
                        onChange={v => { setForm(f => ({ ...f, ship_state: v })); setErr(""); }}
                        onBlur={() => setForm(withUsCountry)} />
                    : column === "ship_address"
                    ? <AddressBox label={label} aria-required={required || undefined}
                        parts={{ street: form.ship_address, city: form.ship_city, state: form.ship_state, zip: form.ship_zip, country: form.ship_country }}
                        onStreet={v => { setForm(f => ({ ...f, ship_address: v })); setErr(""); }}
                        onPick={p => { setForm(f => ({ ...f, ship_address: p.street, ship_city: p.city, ship_state: p.state, ship_zip: p.zip, ship_country: p.country })); setErr(""); }} />
                    : <input type={column === "ship_phone" ? "tel" : "text"} value={form[column]} autoComplete="off" spellCheck={false}
                        aria-required={required || undefined}
                        {...(column === "ship_zip" && { inputMode: zipKeys(zipParts), onFocus: () => setZipTyping(true), onBlur: () => setZipTyping(false) })}
                        onChange={e => { const v = e.target.value; setForm(f => ({ ...f, [column]: v })); setErr(""); }} />}
                </Field>
              );
            }).flatMap((field, i, all) => {
              // City and State share one line (.addr-line, statePicker.css): side by side where it holds the State box's
              // longest name, each on a line of its own where it does not. The ZIP's note sits just under ZIP and Country.
              const column = SHIP_FIELDS[i][0];
              if (column === "ship_state") return [];
              if (column === "ship_city") return [<div key="city-state" className="addr-line">{field}{all[SHIP_FIELDS.findIndex(([c]) => c === "ship_state")]}</div>];
              return column === "ship_country" ? [field, <ZipNote key="zip-note" parts={zipParts} typing={zipTyping} />] : [field];
            })}
          </div>
          {err && <p className="ship-dlg-err" role="alert">⚠ {err}</p>}
          <div className="ship-dlg-actions">
            <button type="submit" className="tap o-btn o-btn-ink" disabled={busy}>{busy ? "Saving…" : "Save address"}</button>
            <button type="button" className="tap o-btn" onClick={onClose} disabled={busy}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
