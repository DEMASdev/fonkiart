import { useEffect, useRef, useState } from "react";
import { CHECK_WAIT_MS, MIN_CHARS, TYPE_WAIT_MS, addressKey, checkable, fillFrom, lineBits, placeLine, verdictOf, zipKeys, zipNote } from "../lib/addressMatch";
import { findAddresses } from "../lib/addressFind";
import "../addressBox.css";

// The street box, the same everywhere an address is typed: Admin (Clients, New Order, Send Invoice, the order's
// address pop-up, Ships from) and the shop (the checkout, the invoice page). Andy, 2026-12-16: "Addresses found or
// input should be rechecked and suggested a better match as the person types, inputs etc anywhere".
//  - Typing the street (4 letters or more, a pause of 300 ms): real addresses that fit open in a list under the box.
//    Arrow keys and Enter choose, and so do a click and a tap; one choice fills every box (street, city, state, ZIP,
//    country), the person's own apartment or suite kept.
//  - An address that arrives already filled in (a paste, a picture, Telegram, a saved card, the other boxes) is
//    checked once it is still: a better match is offered in one quiet line, "Did you mean: …?", with Use this and
//    Keep mine. It never replaces what is in the boxes by itself. When the address checks out: "✓ Address found".
//    When nothing can be found: nothing at all.
//  - The lookups go through the shop's own server (src/lib/addressFind.js); any failure simply shows nothing.
//  - The free address data is credited where it shows, in one quiet line: "© OpenStreetMap contributors" under the
//    list and under a check OpenStreetMap answered, "Source: U.S. Census Bureau" under a check the Census answered.
// Props: parts { street, city, state, zip, country } (what the boxes hold now), onStreet(text) (typing here),
// onPick(parts) (every box at once), and the street input's own props (id, placeholder, autoComplete, className...).
// only: the parts this form may fill (a saved client missing part of the address fills only those); a better match
// that would change any other part is not offered there.
let made = 0;
// The free services' credit, as each asks for it (OpenStreetMap's licence; the Census Bureau's own "Source:" line).
const CREDIT = { osm: "© OpenStreetMap contributors", census: "Source: U.S. Census Bureau" };

export default function AddressBox({ parts, onStreet, onPick, only, label = "Street address", boxClass = "", onFocus, onBlur, onKeyDown, ...rest }) {
  const ids = useRef(null);
  if (!ids.current) { made += 1; ids.current = { list: `addr-list-${made}`, opt: `addr-opt-${made}` }; }
  const street = typeof parts?.street === "string" ? parts.street : parts?.street == null ? "" : String(parts.street);
  const key = addressKey(parts);
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [say, setSay] = useState(null);       // { kind: "found" } | { kind: "better", match, changed } | null
  const latest = useRef(parts);
  latest.current = parts;
  const fills = useRef(only);
  fills.current = only;
  const mine = useRef(null);                  // the street as it was last typed in this box
  const focused = useRef(false);
  const typeTimer = useRef(null);
  const checkTimer = useRef(null);
  const askedList = useRef(0);                // only the newest answer is used
  const askedCheck = useRef(0);
  const judged = useRef(null);                // the address the line below speaks for
  const keptAs = useRef(null);                // the addresses kept as they are ("Keep mine")
  if (!keptAs.current) keptAs.current = new Set();
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; clearTimeout(typeTimer.current); clearTimeout(checkTimer.current); };
  }, []);

  const quiet = () => { clearTimeout(checkTimer.current); askedCheck.current += 1; judged.current = null; setSay(null); };
  const closeList = () => { clearTimeout(typeTimer.current); askedList.current += 1; setOpen(false); setActive(-1); };

  // An address in the boxes, checked once it has been still a moment. The same address is checked once.
  const check = (p) => {
    const k = addressKey(p);
    if (k === judged.current) return;
    quiet();
    if (!checkable(p) || keptAs.current.has(k)) return;
    checkTimer.current = setTimeout(() => {
      const n = askedCheck.current;
      findAddresses(p, "check").then((r) => {
        if (!live.current || n !== askedCheck.current || addressKey(latest.current) !== k) return;
        judged.current = k;
        const v = verdictOf(p, r?.found, { trusted: r?.from === "census" });
        const may = fills.current;
        setSay(!v || (v.kind === "better" && Array.isArray(may) && v.changed.some((c) => !may.includes(c))) ? null : { ...v, from: r?.from || "" });
      }, () => {});
    }, CHECK_WAIT_MS);
  };

  // Filled in from anywhere but typing in this box: checked. Typed here: the list answers instead, and the check
  // waits until the person leaves the box.
  useEffect(() => {
    if (focused.current && mine.current !== null && street === mine.current) return;
    check(latest.current);
  }, [key]);

  const typed = (v) => {
    mine.current = v;
    onStreet?.(v);
    quiet();
    clearTimeout(typeTimer.current);
    if (String(v).trim().length < MIN_CHARS) { askedList.current += 1; setList([]); setOpen(false); setActive(-1); return; }
    typeTimer.current = setTimeout(() => {
      const n = ++askedList.current;
      findAddresses({ ...latest.current, street: v }, "type").then((r) => {
        if (!live.current || n !== askedList.current || !focused.current) return;
        const found = Array.isArray(r?.found) ? r.found : [];
        setList(found);
        setOpen(found.length > 0);
        setActive(-1);
      }, () => {});
    }, TYPE_WAIT_MS);
  };

  const pick = (m) => {
    closeList();
    setList([]);
    mine.current = null;
    onPick?.(fillFrom(m, latest.current));
  };
  const useIt = () => {
    if (say?.kind !== "better") return;
    const next = fillFrom(say.match, latest.current);
    judged.current = addressKey(next);
    setSay({ kind: "found", from: say.from });
    onPick?.(next);
  };
  const keep = () => {
    keptAs.current.add(key);
    judged.current = key;
    setSay(null);
  };

  const leave = (e) => {
    focused.current = false;
    closeList();
    if (mine.current !== null && street === mine.current) { mine.current = null; check(latest.current); }
    onBlur?.(e);
  };
  const showing = open && list.length > 0;
  const keys = (e) => {
    const n = showing ? list.length : 0;
    if (n && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setActive((a) => (e.key === "ArrowDown" ? (a + 1) % n : (a <= 0 ? n - 1 : a - 1)));
      return;
    }
    if (n && e.key === "Enter" && list[active]) { e.preventDefault(); e.stopPropagation?.(); pick(list[active]); return; }
    if (showing && e.key === "Escape") { e.stopPropagation?.(); closeList(); return; }
    if (showing && e.key === "Tab") closeList();
    onKeyDown?.(e);
  };

  // The line shows exactly what "Use this" will fill in (the person's own apartment kept).
  const shown = say?.kind === "better" ? lineBits(fillFrom(say.match, parts)) : [];
  // Whose free data the line below speaks from (the server says: "census" or "osm"): credited beside it, outside what a
  // screen reader announces.
  const credit = CREDIT[say?.from] ? <span className="addr-say-credit">{CREDIT[say.from]}</span> : null;
  return (
    <span className={`addr-box${showing ? " is-open" : ""}${boxClass ? ` ${boxClass}` : ""}`}>
      <input type="text" autoComplete="off" spellCheck={false} aria-label={label} {...rest} value={street}
        role="combobox" aria-autocomplete="list" aria-expanded={showing} aria-controls={ids.current.list}
        aria-activedescendant={showing && active >= 0 ? `${ids.current.opt}-${active}` : undefined}
        onFocus={(e) => { focused.current = true; onFocus?.(e); }}
        onBlur={leave} onKeyDown={keys}
        onChange={(e) => typed(e.target.value)} />
      {showing && (
        <ul className="addr-list" role="listbox" id={ids.current.list} aria-label="Addresses found">
          {list.map((m, i) => (
            <li key={`${addressKey(m)}#${i}`} id={`${ids.current.opt}-${i}`} role="option" aria-selected={i === active}
              className={`addr-opt${i === active ? " is-on" : ""}`}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(m)}>
              <span className="addr-opt-street">{m.street}</span>
              {placeLine(m) && <span className="addr-opt-place">{placeLine(m)}</span>}
            </li>
          ))}
          <li className="addr-credit" role="presentation" onMouseDown={(e) => e.preventDefault()}>{CREDIT.osm}</li>
        </ul>
      )}
      {say && (
        <span className="addr-said">
          {say.kind === "found" && (
            <span className="addr-say is-found" role="status"><span className="addr-say-mark" aria-hidden="true">✓</span> Address found</span>
          )}
          {say.kind === "better" && (
            <span className="addr-say is-better" role="status">
              <span className="addr-say-text">
                Did you mean: {shown.map((b) => (
                  <span key={b.k}>{b.sep}{say.changed?.includes(b.k) ? <strong>{b.text}</strong> : b.text}</span>
                ))}?
              </span>
              <span className="addr-say-btns">
                <button type="button" className="addr-use" onMouseDown={(e) => e.preventDefault()} onClick={useIt}>Use this</button>
                <button type="button" className="addr-keep" onMouseDown={(e) => e.preventDefault()} onClick={keep}>Keep mine</button>
              </span>
            </span>
          )}
          {credit}
        </span>
      )}
    </span>
  );
}

// The note at a US address's ZIP box (zipNote, src/lib/addressMatch.js; 2026-12-16: "0201" was saved as a US ZIP). A ZIP
// that is not five numbers is named in one calm line just under its box, once the person is not typing in it; the
// form's Save waits until it is right. Never a dialog. Anywhere but the US: nothing.
export function ZipNote({ parts, typing = false }) {
  const say = typing ? "" : zipNote(parts);
  return say ? <p className="addr-zip-note" role="status">{say}</p> : null;
}
// The same rule, for the forms' Save, and what Save says beside it while it waits. zipKeys: the same US test, for the
// keyboard a phone shows at every ZIP box (numbers for a US address, the full keyboard anywhere else).
export { zipNote, zipKeys };
export const ZIP_HELD = "Please check the ZIP above.";
