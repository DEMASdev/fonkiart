import { useEffect, useState } from "react";
import { storeCall } from "../lib/store";
import { lookNow } from "../looks/looks";
import { CLOSED_WORDS, CLOSES_WORDS, PRIZE, lookName } from "../lib/lookVote";
import GiveawayForm from "../components/GiveawayForm";

// The Giveaway's rules (the footer's quiet "Giveaway"), with the same entry form, so anyone who has seen all three
// looks can vote. token: the link in the confirmation email (?giveaway=, src/lib/lookVote.js): the entry is confirmed
// first, and the page says so at the top, with the email it registered and a thank-you by first name when the shop
// knows it (Andy, 2026-12-21: "you have registered your email: email here ! Thank you ( client name here if we have it
// if not nothing just Thank You)").
// The owner, 2026-12-21: "in a computer or phone should be a back to top , also in a computer you need to rethink and
// reorganize that page so there's no need to scroll ( both pages filling in form and when submitted )". So: on a
// computer the rules sit on the left and the entry on the right, the whole page inside one screen; once sent, the view
// goes back to the top, and on a phone the "check your email" note moves up there with it (src/giveaway.css).
const SAID = {
  checking: "Confirming your entry…",
  bad: "This link has been used already, or a newer one is in your inbox. To change your vote, enter again below.",
  closed: CLOSED_WORDS,
  error: "We couldn't confirm that just now. Please tap the link in your email again in a minute.",
};

export default function GiveawayPage({ token = null, current = lookNow() }) {
  const [confirm, setConfirm] = useState(token ? { state: "checking" } : null);
  const [entered, setEntered] = useState(false);
  const backToTop = () => { setEntered(true); window.scrollTo(0, 0); };
  useEffect(() => {
    if (!token) return undefined;
    let on = true;
    storeCall("look-vote-confirm", { token }).then(
      (r) => { if (on) setConfirm({ state: "ok", look: r.look, email: r.email || "", name: r.name || "" }); },
      (e) => { if (on) setConfirm({ state: e?.status === 410 ? "closed" : e?.status === 404 ? "bad" : "error" }); },
    );
    return () => { on = false; };
  }, [token]);

  return (
    <div className={`giveaway-page${entered ? " is-entered" : ""}`}>
      <div className="giveaway-about">
      <p className="giveaway-eyebrow">The Giveaway</p>
      <h1 className="giveaway-title">Three looks, one gallery.</h1>
      {confirm && (
        <p className={`giveaway-confirm${confirm.state === "ok" ? " is-ok" : ""}`} role={confirm.state === "error" ? "alert" : "status"}>
          {confirm.state === "ok" ? (
            <>
              {`Your entry is confirmed. Your vote for ${lookName(confirm.look)} counts, and you are in the Giveaway. Good luck!`}
              {confirm.email && <span className="giveaway-confirm-line">You have registered your email: <strong className="giveaway-confirm-email">{confirm.email}</strong></span>}
              <span className="giveaway-confirm-line giveaway-confirm-thanks">{confirm.name ? `Thank you, ${confirm.name}.` : "Thank you."}</span>
            </>
          ) : SAID[confirm.state]}
        </p>
      )}
      <p className="giveaway-lede">{`Vote for your favourite look and enter our Giveaway to win ${PRIZE}.`}</p>
      <ul className="giveaway-rules">
        <li>No purchase necessary.</li>
        <li>Open to US residents 18 and older.</li>
        <li>One entry per email. Entering again changes your vote, never adds an entry.</li>
        <li>Ends {CLOSES_WORDS}.</li>
        <li>The prize: one mini baby florecita, an original by Aliana Fonseca, shipped free in the US.</li>
        <li>The winner is drawn at random from confirmed entries and contacted by email.</li>
        <li>The look with the most votes becomes the shop&apos;s look.</li>
      </ul>
      </div>
      <section className="giveaway-enter" aria-labelledby="giveaway-enter-title">
        <h2 id="giveaway-enter-title" className="giveaway-h2">Choose your look</h2>
        <p className="giveaway-small">Tap the gold medallion at the top of the page to walk through V1, V2 and V3, then choose your favourite here.</p>
        <GiveawayForm current={current} onEntered={backToTop} />
      </section>
    </div>
  );
}
