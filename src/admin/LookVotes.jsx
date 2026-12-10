import "../giveaway.css";
import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { CLOSES_WORDS, VOTE_LOOKS, lookName } from "../lib/lookVote";

// Admin -> Settings -> Vote & Giveaway (api/_lib/lookVote.js): the votes for each look, confirmed only, and the
// entries; then, once voting has closed, "Draw the winner", once, at random on the server. The winner's email shows
// here and nowhere else. Read-only otherwise: nothing here changes a vote.
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const UNREAD = "The votes couldn't be read just now. Reload the page in a minute.";
const day = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" }); };

export default function LookVotes() {
  const [v, setV] = useState(null);
  const [err, setErr] = useState("");
  const [drawing, setDrawing] = useState(false);
  const going = useRef(false);

  useEffect(() => {
    let on = true;
    adminAction("look-votes")
      .then((r) => { if (on) setV(r); })
      .catch((e) => { console.error("Look votes:", e?.message || e); if (on) setErr(e?.signedOut ? SIGNED_OUT : UNREAD); });
    return () => { on = false; };
  }, []);

  const draw = async () => {
    if (going.current || !v || v.open || v.winner) return;
    going.current = true;
    setDrawing(true); setErr("");
    try { setV(await adminAction("look-vote-draw")); } catch (e) {
      console.error("Look vote draw:", e?.message || e);
      setErr(e?.signedOut ? SIGNED_OUT : e?.message || "The draw didn't happen just now. Please try again.");
    } finally {
      going.current = false;
      setDrawing(false);
    }
  };

  const top = v ? Math.max(1, ...VOTE_LOOKS.map((l) => v.votes?.[l] || 0)) : 1;
  return (
    <div className="settings-box look-votes">
      <h3>🗳 Vote &amp; Giveaway</h3>
      <p className="look-votes-how">Collectors vote for the shop&apos;s look and enter the Giveaway for a mini baby florecita. A vote counts once its email is confirmed. Voting closes {CLOSES_WORDS}.</p>
      {!v && !err && <p className="look-votes-how" role="status">Reading the votes…</p>}
      {v && (
        <>
          <ul className="look-votes-bars" aria-label="Confirmed votes for each look">
            {VOTE_LOOKS.map((l) => {
              const n = v.votes?.[l] || 0;
              return (
                <li key={l} className="look-votes-row">
                  <span className="look-votes-name">{lookName(l)}</span>
                  <span className="look-votes-track" aria-hidden="true"><span className="look-votes-fill" style={{ width: `${Math.round((n / top) * 100)}%` }} /></span>
                  <span className="look-votes-n">{n} {n === 1 ? "vote" : "votes"}</span>
                </li>
              );
            })}
          </ul>
          <p className="look-votes-total"><strong>{v.entries}</strong> {v.entries === 1 ? "entry" : "entries"} · <strong>{v.confirmed}</strong> confirmed</p>
          {v.winner ? (
            <div className="look-votes-winner" role="status">
              <span className="look-votes-winner-eyebrow">The winner, drawn {day(v.winner.at)} from {v.winner.from} confirmed {v.winner.from === 1 ? "entry" : "entries"}</span>
              <span className="look-votes-winner-email">{v.winner.erased ? "Erased at their request (Admin → Privacy)" : v.winner.email}</span>
            </div>
          ) : (
            <>
              <button type="button" className="btn-p look-votes-draw" onClick={draw} disabled={v.open || drawing}>{drawing ? "Drawing…" : "Draw the winner"}</button>
              <p className="look-votes-how">{v.open ? `The draw opens once voting closes, ${CLOSES_WORDS}.` : "One draw, at random, from the confirmed entries. Only you see the winner's email."}</p>
            </>
          )}
        </>
      )}
      {err && <p className="seasons-err" role="alert">{err}</p>}
    </div>
  );
}
