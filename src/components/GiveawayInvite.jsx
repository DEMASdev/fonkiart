import { useState } from "react";
import { useDialog } from "../lib/a11y";
import { PRIZE } from "../lib/lookVote";
import GiveawayForm from "./GiveawayForm";

// The invitation (Andy, 2026-12-10: "then it's when it asks you if you want to participate"): once per browser, the
// first time the look icon goes from V1 to V2, once V2 has loaded (src/looks/looks.js stepLook, inviteDue; App.jsx
// opens it). A sheet of the shop's own, never the browser's pop-up. "Count me in" opens the entry form in it; "Keep
// exploring" closes it, and is remembered (onClose("exploring")), as is an entry (onClose("entered")).
export default function GiveawayInvite({ current = "v2", onClose, onRules }) {
  const [step, setStep] = useState("ask");
  const [entered, setEntered] = useState(false);
  const close = () => onClose?.(entered ? "entered" : "exploring");
  const box = useDialog(close);
  return (
    <div className="modal-bg" onClick={close}>
      <div ref={box} className="giveaway-sheet" role="dialog" aria-modal="true" aria-labelledby="giveaway-title" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <button className="welcome-close-x" aria-label="Close" onClick={close}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <p className="giveaway-eyebrow">The Giveaway</p>
        <h2 id="giveaway-title" className="giveaway-title">Three looks, one gallery.</h2>
        {step === "ask" ? (
          <>
            <p className="giveaway-lede">{`Vote for your favourite and enter our Giveaway to win ${PRIZE}.`}</p>
            <div className="giveaway-actions">
              <button type="button" className="giveaway-yes" onClick={() => setStep("form")}>Count me in</button>
              <button type="button" className="giveaway-no" onClick={close}>Keep exploring</button>
            </div>
          </>
        ) : (
          <>
            <GiveawayForm current={current} onEntered={() => { setEntered(true); box.current?.closest?.(".modal-bg")?.scrollTo?.(0, 0); }} />
            {entered && <div className="giveaway-actions"><button type="button" className="giveaway-no" onClick={close}>Keep exploring</button></div>}
          </>
        )}
        <button type="button" className="giveaway-rules-link" onClick={onRules}>The Giveaway&apos;s rules</button>
      </div>
    </div>
  );
}
