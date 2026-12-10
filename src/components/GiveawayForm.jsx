import "../giveaway.css";
import { useRef, useState } from "react";
import { storeCall } from "../lib/store";
import { CHECK_EMAIL, CLOSED_WORDS, VOTE_LOOKS, lookName, voteOpen } from "../lib/lookVote";

// The Giveaway's entry (src/lib/lookVote.js): the email, the favourite look (the one you are in, chosen already), the
// "18+ and in the US" tick and one line to hear which look wins. The same form in the invitation
// (GiveawayInvite.jsx) and on the rules page (src/pages/GiveawayPage.jsx). The vote counts once the email's link is
// tapped (api/_lib/lookVote.js); the screen says the same words whoever's email it is. After the close: one line.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOT_SENT = "We couldn't send that just now. Please try again.";

export default function GiveawayForm({ current = "v1", onEntered, now = Date.now }) {
  const [email, setEmail] = useState("");
  const [look, setLook] = useState(VOTE_LOOKS.includes(current) ? current : VOTE_LOOKS[0]);
  const [adult, setAdult] = useState(false);
  const [news, setNews] = useState(false);
  const [state, setState] = useState(null); // null, "sending", "sent", "closed"
  const [err, setErr] = useState("");
  const going = useRef(false);

  if (state === "closed" || !voteOpen(now())) return <p className="giveaway-closed" role="status">{CLOSED_WORDS}</p>;
  if (state === "sent") {
    return (
      <div className="giveaway-sent" role="status">
        <p className="giveaway-sent-title">{CHECK_EMAIL}</p>
        <p className="giveaway-small">Its link counts your vote for {lookName(look)}. Nothing there in a few minutes? Look in your spam folder.</p>
      </div>
    );
  }

  const send = async () => {
    if (!EMAIL_RE.test(email.trim())) { setErr("Please enter a valid email."); return; }
    if (!adult) { setErr("Please confirm you are 18 or older and live in the US."); return; }
    if (going.current) return;
    going.current = true;
    setState("sending"); setErr("");
    try {
      await storeCall("look-vote", { email: email.trim(), look, adult: true, news });
      setState("sent");
      onEntered?.();
    } catch (e) {
      if (e?.status === 410) { setState("closed"); return; }
      setErr(e?.status === 400 && e.message ? e.message : NOT_SENT);
      setState(null);
    } finally {
      going.current = false;
    }
  };

  return (
    <div className="giveaway-form">
      <label className="giveaway-label" htmlFor="giveaway-email">Your email</label>
      <input id="giveaway-email" className="giveaway-input" type="email" autoComplete="email" value={email} placeholder="your@email.com"
        aria-invalid={err ? true : undefined} onChange={(e) => { setEmail(e.target.value); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter") send(); }} />
      <p className="giveaway-label" id="giveaway-look">Your favourite look</p>
      <div className="giveaway-looks" role="radiogroup" aria-labelledby="giveaway-look">
        {VOTE_LOOKS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={l === look} className={`giveaway-look${l === look ? " is-on" : ""}`} onClick={() => setLook(l)}>{lookName(l)}</button>
        ))}
      </div>
      <label className="giveaway-tick">
        <input type="checkbox" checked={adult} onChange={(e) => { setAdult(e.target.checked); setErr(""); }} />
        <span>I am 18 or older and live in the US</span>
      </label>
      <label className="giveaway-tick">
        <input type="checkbox" checked={news} onChange={(e) => setNews(e.target.checked)} />
        <span>Email me which look wins</span>
      </label>
      {err && <p className="giveaway-err" role="alert">{err}</p>}
      <button type="button" className="giveaway-yes giveaway-send" onClick={send} disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Enter the Giveaway"}</button>
      <p className="giveaway-small">No purchase necessary. One entry per email.</p>
    </div>
  );
}
