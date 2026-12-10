import { useEffect, useRef, useState } from "react";
import { storeCall } from "../lib/store";
import { EMAIL_RE, FIRST_LOOK_CONSENT, FIRST_LOOK_INVITE, FIRST_LOOK_LINE, FIRST_LOOK_THANKS, askFirstLook, joinedFirstLook, markJoinedFirstLook, tookFirstLook } from "../lib/firstLook";
import "../firstLook.css";

// "Get first look at Aliana's next piece" on a sold piece (Andy, 2026-12-02, "120bm build it"). Whoever
// leaves their email here gets the new-art email when Aliana adds a piece (api/_lib/newArtEmail.js), with
// an Unsubscribe link in every one. The words: src/lib/firstLook.js.
//  - FirstLookLink: the sold piece's card's one line, "Sold · First look at Aliana's next piece →"
//    (ShopButton.jsx; the owner, 2026-12-09: "Sold Out" and the link joined into ONE line, so the caption
//    is shorter). Since "Request yours" (RequestYours.jsx, the same day) the pink bar above it is that
//    request, and this line under it is quiet: white words, a gold underline. A card is too small
//    for a box on a phone, so it is only a link: the card's own tap opens the piece's window, and the link
//    asks that window to bring the box into view. The arrow is not read out.
//  - FirstLook (default): the invitation, the box and the button, in the piece's window (ArtworkModal.jsx).
//    "You're on the list" only once the shop has it; if not, the email stays in the box.
export function FirstLookLink() {
  return <button type="button" className="card-sold" onClick={() => askFirstLook()}>{FIRST_LOOK_LINE} <span aria-hidden="true">→</span></button>;
}

// piece: the sold piece's id, so the shop knows which kind of art they asked about (its category).
export default function FirstLook({ piece }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState(() => (joinedFirstLook() ? "done" : "ask")); // ask · sending · done
  const [err, setErr] = useState("");
  const going = useRef(false); // Enter pressed again while it is on its way is still one
  const box = useRef(null);
  const field = useRef(null);

  useEffect(() => {
    if (!tookFirstLook()) return;
    box.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    field.current?.focus?.({ preventScroll: true });
  }, []);

  const join = async () => {
    if (going.current) return;
    const typed = email.trim();
    if (typed.length > 254 || !EMAIL_RE.test(typed)) { setErr("Please enter a valid email address."); return; }
    going.current = true;
    setState("sending"); setErr("");
    try {
      await storeCall("first-look", { email: typed, ...(piece != null && { id: piece }) });
      markJoinedFirstLook();
      setState("done");
    } catch (e) {
      console.warn("First look:", e?.message || e);
      setErr("That didn't go through. Please try again.");
      setState("ask");
    } finally {
      going.current = false;
    }
  };

  if (state === "done") return <div className="firstlook" ref={box}><p className="firstlook-thanks" role="status">{FIRST_LOOK_THANKS}</p></div>;
  return (
    <div className="firstlook" ref={box}>
      <p className="firstlook-line">{FIRST_LOOK_INVITE}</p>
      <div className="firstlook-row">
        <input ref={field} className="firstlook-input" type="email" inputMode="email" autoComplete="email" placeholder="your@email.com" aria-label="Your email"
          value={email} onChange={(e) => { setEmail(e.target.value); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter") join(); }} />
        <button type="button" className="firstlook-btn" onClick={join} disabled={state === "sending"}>{state === "sending" ? "One moment…" : "Notify me"}</button>
      </div>
      {err && <p className="firstlook-err" role="alert">{err}</p>}
      <p className="firstlook-consent">{FIRST_LOOK_CONSENT}</p>
    </div>
  );
}
