import "../giveaway.css";
import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { CLOSES_WORDS, RESULT_WAITS_CLOSE, RESULT_WAITS_DRAW, VOTE_LOOKS, lookName, publicName } from "../lib/lookVote";

// Admin -> Settings -> Vote & Giveaway (api/_lib/lookVote.js): the votes for each look, confirmed only, and the
// entries; then, once voting has closed, "Draw the winner", once, at random on the server. The winner's email shows
// here and nowhere else. Then "Send the result", once (SendResult). Nothing here changes a vote.
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const UNREAD = "The votes couldn't be read just now. Reload the page in a minute.";
const day = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" }); };
const RESULT_UNREAD = "Who the result goes to couldn't be counted just now. Reload the page in a minute.";
const people = (n) => (n === 1 ? "person" : "people");

// "Send the result" (api/_lib/lookVoteResult.js): once voting has closed and the winner is drawn, one press sends the
// winner their email and every voter who asked to hear which look wins theirs, ONCE. Before that the button is there,
// off, with the reason in one line. How many it goes to shows first, and Send asks once more here in the page.
function SendResult({ v }) {
  const due = !!v && !v.open && !!v.winner;
  const [r, setR] = useState(null);
  const [name, setName] = useState("");
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState("");
  const going = useRef(false);

  const count = (on = () => true) => adminAction("look-vote-result")
    .then((x) => { if (on()) { setR(x); setName((was) => was || x.name || ""); } })
    .catch((e) => { console.error("Giveaway result:", e?.message || e); if (on()) setErr(e?.signedOut ? SIGNED_OUT : RESULT_UNREAD); });
  useEffect(() => {
    if (!due) return undefined;
    let on = true;
    count(() => on);
    return () => { on = false; };
  }, [due]);

  const send = async () => {
    if (going.current || !r?.ready) return;
    going.current = true;
    setSending(true); setErr("");
    try {
      const out = await adminAction("look-vote-result-send", { count: r.count, name });
      if (out.sent) setDone(out);
      else { setErr(`The number changed a moment ago: it now goes to ${out.count} ${people(out.count)}. Look again, then send.`); await count(); }
    } catch (e) {
      console.error("Giveaway result send:", e?.message || e);
      setErr(e?.signedOut ? SIGNED_OUT : e?.message || "The result didn't go just now. Please try again.");
    } finally {
      going.current = false;
      setSending(false); setAsking(false);
    }
  };

  const shown = publicName(name);
  const waits = !v ? "" : v.open ? RESULT_WAITS_CLOSE : !v.winner ? RESULT_WAITS_DRAW : "";
  const skipped = r?.skipped ? [r.skipped.didNotAsk && `${r.skipped.didNotAsk} who didn't ask to hear which look wins`, r.skipped.unsubscribed && `${r.skipped.unsubscribed} who asked for no more emails`].filter(Boolean) : [];
  return (
    <section className="look-result" aria-labelledby="look-result-title">
      <h4 id="look-result-title" className="look-result-title">The result</h4>
      {done ? (
        <p className="look-result-done" role="status">
          {`Sent. ${done.count} ${people(done.count)} received the result${done.failed ? `, and ${done.failed} didn't go through` : ""}.`}
          {done.winner ? " The winner has their email, and their reply comes to the shop's inbox." : " The winner's email didn't go through: please write to them yourself."}
        </p>
      ) : r?.sent ? (
        <p className="look-result-done" role="status">{r.why}{r.sent.sent != null ? ` ${r.sent.sent} ${people(r.sent.sent)} received it.` : ""}</p>
      ) : r?.ready ? (
        <>
          <p className="look-result-line"><strong>{lookName(r.look)}</strong>{` won, with ${r.share}% of the votes.`}</p>
          <label className="look-result-label" htmlFor="look-result-name">The winner, as the email names them</label>
          <input id="look-result-name" className="look-result-name" value={name} maxLength={60} autoComplete="off" placeholder="First name and last initial" onChange={(e) => setName(e.target.value)} disabled={sending} />
          <p className="look-votes-how">{shown ? `Voters read: “The Giveaway's winner is ${shown}${shown.endsWith(".") ? "" : "."}” First name and last initial only.` : "Left empty, voters read only that the winner has been drawn and told by email."}</p>
          <p className="look-result-count"><strong>{r.count}</strong>{` ${people(r.count)} will receive it: the winner, and ${r.voters} ${r.voters === 1 ? "voter" : "voters"} who asked to hear which look wins.`}</p>
          {skipped.length > 0 && <p className="look-votes-how">{`Not sent to ${skipped.join(", nor to ")}.`}</p>}
          {asking ? (
            <div className="look-result-ask" role="group" aria-labelledby="look-result-ask-q">
              <p id="look-result-ask-q" className="look-result-ask-q">{`Send the result to ${r.count} ${people(r.count)} now? It goes once, and can't be taken back.`}</p>
              <div className="look-result-ask-row">
                <button type="button" className="btn-p" onClick={send} disabled={sending}>{sending ? "Sending…" : "Yes, send it"}</button>
                <button type="button" className="btn-s" onClick={() => setAsking(false)} disabled={sending}>Not yet</button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn-p look-votes-draw" onClick={() => { setErr(""); setAsking(true); }}>Send the result</button>
          )}
        </>
      ) : (
        <>
          <button type="button" className="btn-p look-votes-draw" disabled>Send the result</button>
          <p className="look-votes-how">{waits || r?.why || (err ? "" : "Counting who it goes to…")}</p>
        </>
      )}
      {err && <p className="seasons-err" role="alert">{err}</p>}
    </section>
  );
}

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
          <SendResult v={v} />
        </>
      )}
      {err && <p className="seasons-err" role="alert">{err}</p>}
    </div>
  );
}
