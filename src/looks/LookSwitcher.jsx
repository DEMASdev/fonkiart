// The look icon (Andy, 2026-12-10: "better an icon there with V1 in gold and if you touch it goes to V2 but then it's
// when it asks you if you want to participate then V3 then back to V1"). One small gold medallion in the header row,
// beside the cart and the account, in all three looks (src/App.jsx draws it with the shop's own icons). It shows the
// look you are in; each tap opens the next one, V1 -> V2 -> V3 -> V1, kept in this browser (looks.js chooseLook).
// The first tap from V1 to V2 leaves the invitation waiting for V2 (looks.js stepLook). It shows only while the flag
// LOOK_SWITCHER_ON is on.
import "./switcher.css";
import { LOOKS, LOOK_SWITCHER_ON, lookNow, nextLook, stepLook } from "./looks";

export default function LookSwitcher({ on = LOOK_SWITCHER_ON, current = lookNow(), step = stepLook }) {
  if (!on) return null;
  const name = current.toUpperCase();
  return (
    <button type="button" className="topbar-icon-btn look-icon" onClick={() => step(current)}
      aria-label={`Look ${name} of ${LOOKS.length}, tap for the next look`} title={`The gallery's look: ${name}. Tap for ${nextLook(current).toUpperCase()}`}>
      <span className="look-icon-gem" aria-hidden="true">{name}</span>
    </button>
  );
}
