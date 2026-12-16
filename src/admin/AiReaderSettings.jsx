import { useEffect, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { aiFacts, TYPICAL } from "../lib/aiReader";
import InfoTip from "./InfoTip";
import "./telegram.css";
import "../seasons.css";
import "./adminTight.css";

// Admin -> Settings -> Handwriting reader (Andy, 2026-12-16, 291a: "build it for handwritten notes only"; "It's going to
// be a service given by Demas"). One honest line: on, or off until DEMAS's key is in Vercel (ANTHROPIC_API_KEY). The
// server answers only on or off (api/_lib/aiReader.js aiStatus), never the key. Nothing to set here: Andy adds the key
// himself, and DEMAS's monthly limit lives on its Claude account. Then the four facts, one tap away.
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then come back here.";

export default function AiReaderSettings() {
  const [on, setOn] = useState(null);   // true, false, or null while asking
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    adminAction("ai-status").then(
      (r) => { if (live) setOn(r?.on === true); },
      (e) => { if (live) setErr(e?.signedOut ? SIGNED_OUT : "The handwriting reader's status couldn't be read just now. Reload the page to try again."); },
    );
    return () => { live = false; };
  }, []);
  return (
    <div className="settings-box tg-card ai-card">
      <h3>✍️ Handwriting reader</h3>
      <p className="seasons-how tg-what">When this device can&apos;t read a handwritten note from a picture, Claude, Anthropic&apos;s AI, reads it and fills in the collector&apos;s details. Screenshots and typed messages are always read on this device.</p>
      {err && <p className="seasons-err" role="alert">{err}</p>}
      {!err && on === null && <p className="seasons-how" role="status">Reading its status…</p>}
      {!err && on !== null && (
        <p className="tg-status ai-status" role="status">
          <span className={`tg-dot${on ? " is-on" : ""}`} aria-hidden="true" />
          <span>{on ? "Handwriting reader: on" : "Handwriting reader: off, waiting for DEMAS's key"}</span>
        </p>
      )}
      {!err && on === false && <p className="seasons-how">The key goes into Vercel as ANTHROPIC_API_KEY. Until then, pictures are read on this device only, as now.</p>}
      <p className="pay-fee-line ai-fee-line">
        {`${TYPICAL.charAt(0).toUpperCase()}${TYPICAL.slice(1)} a picture, only when it is used.`}
        <InfoTip about="the handwriting reader">{aiFacts().map(([k, v], i) => <span key={k}>{i > 0 && <br />}<strong>{k}:</strong> {v}</span>)}</InfoTip>
      </p>
    </div>
  );
}
