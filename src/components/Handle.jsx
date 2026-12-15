// The shop's name to send money to (a Zelle email or phone, a Venmo, Cash App or PayPal name), set so a
// phone wraps it only where it naturally parts: after its "@", or, in a part too long for one line, before
// a dot. Never in the middle of a word, and never after a hyphen ("@Shop-" at a line's end reads as the
// whole name). Each part stays whole (.handle-part, white-space:nowrap, src/index.css) while it can fit
// a phone's line; a part longer than that (over RUN characters, with no dot to part at) is left free
// to break, the last resort, so nothing ever runs off the screen. A name with a long part is said a
// little smaller (is-long), still 16px or more. tests/handle.test.js holds it.
export const LONG = 22;
export const RUN = 30;
// The pieces between the places it may wrap: "studio.fonkiart@" | "gmail.com"; a long part at its dots.
export function handleParts(text = "") {
  const s = String(text ?? "");
  const at = s.indexOf("@");
  const halves = at > 0 && at < s.length - 1 ? [s.slice(0, at + 1), s.slice(at + 1)] : [s];
  return halves.flatMap((h) => (h.length > LONG ? h.split(/(?=\.)/) : [h])).filter(Boolean);
}
export const isLong = (text = "") => String(text ?? "").split(/(?<=@)/).some((h) => h.length > LONG);
export default function Handle({ text }) {
  const parts = handleParts(text);
  return (
    <span className={`handle${isLong(text) ? " is-long" : ""}`}>
      {parts.flatMap((p, n) => [n > 0 && <wbr key={`w${n}`} />, <span key={n} className={p.length > RUN ? "handle-run" : "handle-part"}>{p}</span>]).filter(Boolean)}
    </span>
  );
}
