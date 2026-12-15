import { useState } from "react";
import { guessContact } from "../lib/pasteContact";

// "Paste the collector's details", at the top of a new client in Admin -> Orders (Andy, 2026-12-14: "there should be an
// intuitive text box area where i can paste info and try to guess organize the info of the new client then i can save
// or fix it"). Paste a block from an email, a message or a label: the boxes below fill in at once, each one it filled
// marked softly in pink until it is touched. Nothing is saved until the order is; every box stays editable; whatever
// it could not place stays in sight; Clear puts the boxes back as they were. All in this browser (src/lib/
// pasteContact.js): no outside service, nothing sent anywhere.
//   onFill(fields, keys): fields as guessContact gives them ({ first, last, email, phone, street, city, state, zip,
//   country }), keys the ones it found. onClear(): put the boxes back.
const NAMES = { first: "first name", last: "last name", email: "email", phone: "phone", street: "street", city: "city", state: "state", zip: "ZIP", country: "country" };

export default function PasteToFill({ onFill, onClear, only }) {
  const [text, setText] = useState("");
  const [said, setSaid] = useState(null); // { keys, left }
  const fill = (t) => {
    const { fields, guessed, left } = guessContact(t);
    const keys = only ? guessed.filter((k) => only.includes(k)) : guessed;
    const kept = Object.fromEntries(keys.map((k) => [k, fields[k]]));
    const extra = only ? guessed.filter((k) => !only.includes(k)).map((k) => fields[k]) : [];
    setSaid({ keys, left: [...left, ...extra] });
    if (keys.length) onFill(kept, keys);
  };
  const clear = () => { setText(""); setSaid(null); onClear(); };
  return (
    <div className="paste-fill">
      <label className="paste-fill-label">
        <span className="paste-fill-name">Paste the collector's details</span>
        <textarea className="paste-fill-box" value={text} rows={3} spellCheck={false}
          placeholder="A name, email, phone and address, copied from an email or a message. They sort themselves into the boxes below."
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const t = e.clipboardData?.getData?.("text");
            if (!t) return;
            e.preventDefault();
            const next = text.trim() ? `${text}\n${t}` : t;
            setText(next);
            fill(next);
          }} />
      </label>
      <div className="paste-fill-row">
        <button type="button" className="tap o-btn o-btn-ink paste-fill-go" onClick={() => fill(text)} disabled={!text.trim()}>Fill in</button>
        {(said || text) && <button type="button" className="tap o-btn" onClick={clear}>Clear</button>}
      </div>
      {said && (
        <p className="paste-fill-said" role="status">
          {said.keys.length
            ? `Filled in: ${said.keys.map((k) => NAMES[k]).join(", ")}. Marked in pink; check them, then save.`
            : "Nothing here looked like a name, email, phone or address. Type them in below."}
        </p>
      )}
      {said?.left?.length > 0 && (
        <div className="paste-fill-left">
          <span className="paste-fill-left-k">Not placed, check by hand:</span>
          {said.left.map((l, i) => <span key={i} className="paste-fill-line">{l}</span>)}
        </div>
      )}
    </div>
  );
}
