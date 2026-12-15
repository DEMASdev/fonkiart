import { useEffect, useRef, useState } from "react";
import { isUsCountry, matchStates, stateCode, stateName } from "../lib/usStates";
import "./statePicker.css";

// The State box, the same everywhere Admin takes an address: New Order, the order's address pop-up, Clients and Ships
// from (Andy, 2026-12-14: "the state doesn't have a drop down neither auto finishes when i enter the first letters of
// the state, like Mic... michiga or FL / florida or i can just click select it from the drop down").
//  - A US address (or one with no country yet): type a few letters ("Mic", "FL", "flo", "fla") and the list offers the
//    states, territories and DC that fit, best first. Arrow keys and Enter pick; so does a click or a tap. The list
//    opens whole on its own small button. It stores the 2-letter code (MI) and shows the name (Michigan).
//  - Leaving the box keeps the code when what was typed can only mean one state; anything else stays as typed, so an
//    order that already holds "Florida" or a province still shows exactly what it holds.
//  - Any other country: a plain "State / Province" box.
// Built into the page in the Admin's palette, never the browser's own list.
let made = 0;
const shown = (value) => stateName(value) || String(value ?? "");

export default function StatePicker({ value, country, onChange, onBlur, placeholder = "e.g. FL", label = "State", className = "", inputClass, ...rest }) {
  const ids = useRef(null);
  if (!ids.current) { made += 1; ids.current = { list: `state-list-${made}`, opt: `state-opt-${made}` }; }
  const focused = useRef(false);
  const [text, setText] = useState(() => shown(value));
  const [query, setQuery] = useState(null); // null: the list is closed
  const [active, setActive] = useState(-1);
  useEffect(() => { if (!focused.current) setText(shown(value)); }, [value]);

  if (!isUsCountry(country)) {
    return <input type="text" className={inputClass} value={value ?? ""} autoComplete="off" placeholder="State / Province" aria-label={label === "State" ? "State / Province" : label}
      onChange={(e) => onChange(e.target.value)} onBlur={onBlur} {...rest} />;
  }

  const open = query !== null;
  const options = open ? matchStates(query) : [];
  const show = (q, at) => { setQuery(q); setActive(at); };
  const pick = (s) => { setText(s.name); setQuery(null); setActive(-1); onChange(s.code); };
  const typed = (v) => {
    setText(v);
    onChange(v);
    const found = matchStates(v);
    show(v, v.trim() && found.length ? 0 : -1);
  };
  const whole = () => {
    const list = matchStates("");
    show("", Math.max(0, list.findIndex((s) => s.code === stateCode(value))));
  };
  const leave = (e) => {
    focused.current = false;
    const t = String(text ?? "").trim();
    const found = t ? matchStates(t) : [];
    const code = stateCode(t) || (found.length === 1 ? found[0].code : null);
    setQuery(null);
    setActive(-1);
    if (code) { setText(stateName(code)); if (code !== value) onChange(code); }
    else setText(shown(value));
    onBlur?.(e);
  };
  const onKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { whole(); return; }
      const n = options.length;
      if (n) setActive((a) => (e.key === "ArrowDown" ? (a + 1) % n : (a <= 0 ? n - 1 : a - 1)));
    } else if (e.key === "Enter" && open && options[active]) {
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setQuery(null);
    }
  };
  return (
    <span className={`state-pick${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}>
      <input type="text" className={inputClass} value={text} autoComplete="off" spellCheck={false} placeholder={placeholder} aria-label={label}
        role="combobox" aria-autocomplete="list" aria-expanded={open && options.length > 0} aria-controls={ids.current.list}
        aria-activedescendant={open && options[active] ? `${ids.current.opt}-${options[active].code}` : undefined}
        onFocus={(e) => { focused.current = true; e.target?.select?.(); }}
        onBlur={leave} onKeyDown={onKeyDown}
        onChange={(e) => typed(e.target.value)} {...rest} />
      <button type="button" className="state-pick-all" tabIndex={-1} aria-label={`Show every ${label.toLowerCase()}`}
        onMouseDown={(e) => e.preventDefault()} onClick={() => (open ? setQuery(null) : whole())}>
        <span aria-hidden="true" />
      </button>
      {open && options.length > 0 && (
        <ul className="state-pick-list" role="listbox" id={ids.current.list} aria-label={label}>
          {options.map((s, i) => (
            <li key={s.code} id={`${ids.current.opt}-${s.code}`} role="option" aria-selected={i === active}
              className={`state-pick-opt${i === active ? " is-on" : ""}`}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(s)}>
              <span className="state-pick-name">{s.name}</span><span className="state-pick-code">{s.code}</span>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
