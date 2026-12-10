// The V1 · V2 · V3 switcher (Andy, 2026-12-09: "there should be a toggle for V1, V2, V3"). It shows only while the
// flag LOOK_SWITCHER_ON (src/looks/looks.js) is on. The shop draws it as a quiet line at the top of the page, under the
// header, in the page itself, so it never lies over the art (src/App.jsx); not in the Cart, its checkout or a page
// opened from an email. A choice is kept in this browser and the page opens again in that look. A look not built
// cannot be chosen. The look you are in is marked: ink on the gold.
import "./switcher.css";
import { Fragment } from "react";
import { LOOKS, LOOK_SWITCHER_ON, lookNow, lookBuilt, chooseLook } from "./looks";

export default function LookSwitcher({ on = LOOK_SWITCHER_ON, current = lookNow(), choose = chooseLook }) {
  if (!on) return null;
  return (
    <aside className="look-switcher" aria-label="The shop's look">
      <p className="look-switcher-label" id="look-switcher-label">Choose your look</p>
      <div className="look-switcher-looks" role="group" aria-labelledby="look-switcher-label">
        {LOOKS.map((look, i) => (
          <Fragment key={look}>
            {i > 0 && <span className="look-switcher-dot" aria-hidden="true">·</span>}
            <button type="button" className={`look-switcher-btn${look === current ? " active" : ""}`} aria-pressed={look === current}
              disabled={!lookBuilt(look)} onClick={() => { if (look !== current) choose(look); }}>{look.toUpperCase()}</button>
          </Fragment>
        ))}
      </div>
      {/* THE NEXT JOB'S PLACE, and its only one: "Vote for this look and enter the Giveaway" goes here, beside the
          looks. Empty until then, and an empty place takes no room (switcher.css). */}
      <div className="look-switcher-vote" />
    </aside>
  );
}
