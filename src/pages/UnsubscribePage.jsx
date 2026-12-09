import { useState } from "react";
import { storeCall } from "../lib/store";

// Where "Unsubscribe" in a coupon email leads (Andy, 2026-11-23, "1bc yes"): one button, no sign-in.
// Opening it changes nothing (mail programs open links by themselves): only the button does (the store
// action "unsubscribe", api/_lib/unsubscribe.js). It says what stops and what still comes.
// Since 2026-12-02 the new-art email to the collectors leads here too: the shop has ONE "no more emails"
// list, so the page names both, and the one button stops both.
export default function UnsubscribePage({ token, setPage }) {
  const [state, setState] = useState("ask"); // ask · sending · done · bad (not a link of ours) · error

  const stop = async () => {
    setState("sending");
    try {
      await storeCall("unsubscribe", { token });
      setState("done");
    } catch (e) {
      console.warn("Unsubscribe:", e?.message || e);
      setState(e?.status === 404 ? "bad" : "error");
    }
  };

  const title = state === "done" ? "You're unsubscribed" : state === "bad" ? "This link didn't work" : "Stop coupon and new-art emails?";
  const text = state === "done" ? "You will no longer receive new-art emails or coupons. Emails about your orders will still be sent."
    : state === "bad" ? "Please contact us and we will stop them for you."
    : "Press the button and we will no longer send you coupons or new-art emails. Emails about your orders will still be sent.";
  return (
    <div className="inv-embed pay-return unsub">
      <div className="invoice-card">
        <div className="invoice-header">
          <div className="invoice-logo"><div className="invoice-logo-dot"/>Fonkiart</div>
        </div>
        <div role="status">
          <h1 className="pay-return-title">{title}</h1>
          <p className="pay-return-text">{text}</p>
          {state === "error" && <p className="pay-return-text unsub-err">That didn&apos;t go through. Please try again.</p>}
        </div>
        <div className="pay-return-actions">
          {state === "done" ? <button type="button" className="tap confirm-btn pay-return-btn" onClick={() => setPage("catalog")}>Back to the shop</button>
            : state === "bad" ? <button type="button" className="tap confirm-btn pay-return-btn" onClick={() => setPage("contact")}>Write to us</button>
            : <button type="button" className="tap confirm-btn pay-return-btn" onClick={stop} disabled={state === "sending"}>{state === "sending" ? "One moment…" : "Unsubscribe"}</button>}
        </div>
      </div>
    </div>
  );
}
