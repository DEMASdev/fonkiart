// The V1 · V2 · V3 switcher (Andy, 2026-12-09: "there should be a toggle for V1, V2, V3"). It shows only while the
// flag LOOK_SWITCHER_ON (src/looks/looks.js) is on, which waits for V3; the shop loads it only then (src/App.jsx).
// A choice is kept in this browser and the page opens again in that look. A look not built yet cannot be chosen.
import "./switcher.css";
import { LOOKS, LOOK_SWITCHER_ON, lookNow, lookBuilt, chooseLook } from "./looks";

export default function LookSwitcher({ on = LOOK_SWITCHER_ON, current = lookNow(), choose = chooseLook }) {
  if (!on) return null;
  return (
    <div className="look-switcher" role="group" aria-label="The shop's look">
      {LOOKS.map((look) => (
        <button key={look} type="button" className={`look-switcher-btn${look === current ? " active" : ""}`} aria-pressed={look === current}
          disabled={!lookBuilt(look)} onClick={() => { if (look !== current) choose(look); }}>{look.toUpperCase()}</button>
      ))}
    </div>
  );
}
