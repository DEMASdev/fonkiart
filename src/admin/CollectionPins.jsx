import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { adminAction } from "../lib/adminDb";
import { shopOrder } from "../lib/byCollection";
import { seasonFor } from "../lib/seasons";
import { keepPins } from "../lib/collectionPins";
import "../pins.css";

// Admin -> Settings -> Categories -> The Shop's Order (the owner, 2026-12-09: "A, push it live... But B if she
// decides to put something atop"). The shop's collections in the order a buyer sees them. On its own the shop
// leads with the collections that have a piece for sale and hangs the fully sold ones last; "Pin to top" puts a
// collection at the very top, even sold out, the arrows set the order of the pinned ones, and "Unpin" gives a
// collection back its own place. Each tap saves at once on the server (api/_lib/collectionPins.js), never in this
// browser; the shop's own rule for the order: src/lib/byCollection.js.
const SIGNED_OUT = "Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const NOT_SAVED = "The order wasn't saved just now, so nothing changed. Please try again.";
const UNREAD = "The shop's order couldn't be read just now, so nothing can be changed yet.";
const pieces = (n) => `${n} ${n === 1 ? "piece" : "pieces"}`;
const stock = (c) => (c.forSale ? `${pieces(c.forSale)} for sale${c.inSeason ? " · in season, so it leads" : ""}` : c.shown ? "Sold out" : "No art yet: hidden from the shop until its first piece");

export default function CollectionPins({ data }) {
  const [pins, setPins] = useState(null); // her pinned collections, in order, once read
  const [readErr, setReadErr] = useState(false);
  const [asks, setAsks] = useState(0); // "Try again" asks once more
  const [saving, setSaving] = useState(""); // the collection being saved
  const [said, setSaid] = useState(null); // { ok, text, name }
  const going = useRef(false);

  useEffect(() => {
    let on = true;
    adminAction("pins")
      .then((r) => { if (on) { setPins(Array.isArray(r.pins) ? r.pins : []); setReadErr(false); } })
      .catch((e) => { console.error("Collection pins:", e?.message || e); if (on) setReadErr(true); });
    return () => { on = false; };
  }, [asks]);

  const order = shopOrder(data.categories || [], data.items || [], pins || [], seasonFor(new Date()));
  const pinned = order.filter((c) => c.pinned).map((c) => c.name);
  // The place each collection hangs in the shop (one with no pieces in the shop has no wall, so no number).
  let n = 0;
  const rows = order.map((c) => ({ ...c, at: c.shown ? ++n : null }));

  const save = async (next, name, words) => {
    if (going.current) return;
    going.current = true;
    setSaving(name); setSaid(null);
    try {
      const r = await adminAction("pins-set", { pins: next });
      const list = Array.isArray(r.pins) ? r.pins : [];
      setPins(list);
      keepPins(list);
      setSaid({ ok: true, name, text: words });
    } catch (e) {
      console.error("Collection pins save:", e?.message || e);
      setSaid({ ok: false, name, text: e?.signedOut ? SIGNED_OUT : NOT_SAVED });
    } finally {
      going.current = false;
      setSaving("");
    }
  };
  const pin = (name) => save([name, ...pinned], name, `✓ Saved. ${name} is pinned to the very top of the shop.`);
  const unpin = (name) => save(pinned.filter((p) => p !== name), name, `✓ Saved. ${name} is unpinned and takes its own place again.`);
  const move = (name, by) => {
    const at = pinned.indexOf(name), to = at + by;
    if (at < 0 || to < 0 || to >= pinned.length) return;
    const next = [...pinned];
    [next[at], next[to]] = [next[to], next[at]];
    save(next, name, `✓ Saved. ${name} moved ${by < 0 ? "up" : "down"}.`);
  };

  const ready = !!pins && !saving;
  return (
    <div className="settings-box pins-box">
      <h3>📌 The Shop's Order</h3>
      <p className="pins-intro">The collections in the order buyers see them in the shop. On its own, the shop shows the collections with pieces for sale first and the sold-out ones last; among them, the season's own collection leads, then the newest. A collection with no art yet stays out of the shop until its first piece is added. Pin a collection to place it at the very top, even when it is sold out. Each change is saved the moment you tap.</p>
      {readErr && (
        <div className="pins-note">
          <p className="pins-err" role="alert">{UNREAD}</p>
          <button type="button" className="btn-s pins-btn" onClick={() => { setReadErr(false); setAsks((k) => k + 1); }}>Try again</button>
        </div>
      )}
      {!pins && !readErr && <p className="pins-how" role="status">Reading the shop's order…</p>}
      {rows.length === 0 && <p className="pins-how">No collections yet. Add one in Categories above.</p>}
      <ul className="pins-list">
        {rows.map((c) => {
          const at = pinned.indexOf(c.name);
          return (
            <li key={c.name} className={`pins-row${c.pinned ? " is-pinned" : ""}`}>
              <span className="pins-n" aria-hidden={c.at ? undefined : "true"}>{c.at ?? "–"}</span>
              <div className="pins-info">
                <div className="pins-name">{c.name}</div>
                {c.pinned && <div className="pins-tag">Pinned to the top</div>}
                <div className="pins-how">{saving === c.name ? "Saving…" : stock(c)}</div>
              </div>
              <div className="pins-acts">
                {c.pinned
                  ? <>
                      <button type="button" className="pins-arrow" aria-label={`Move ${c.name} up`} disabled={!ready || at <= 0} onClick={() => move(c.name, -1)}><ArrowUp size={22} strokeWidth={1.75} aria-hidden="true" /></button>
                      <button type="button" className="pins-arrow" aria-label={`Move ${c.name} down`} disabled={!ready || at >= pinned.length - 1} onClick={() => move(c.name, 1)}><ArrowDown size={22} strokeWidth={1.75} aria-hidden="true" /></button>
                      <button type="button" className="pins-unpin" aria-label={`Unpin ${c.name}`} disabled={!ready} onClick={() => unpin(c.name)}>Unpin</button>
                    </>
                  : <button type="button" className="btn-s pins-btn" aria-label={`Pin ${c.name} to the top`} disabled={!ready} onClick={() => pin(c.name)}>Pin to top</button>}
              </div>
              {said && said.name === c.name && <p className={said.ok ? "pins-ok" : "pins-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
