import { useState } from "react";

// A small "?" beside a figure in Admin, and the plain detail it opens under the line (Andy, 2026-12-14: "if there's a
// fee or something to use the admin should know how much what why for up to how much etc etc etc all info seamlesly
// easy"). The line itself stays one line; the detail says what it is, why you'd use it, and up to how much, from the
// figures the shop already has. Never a browser pop-up: the detail opens in the page, under the line, and closes again.
// about: what the "?" is about, for a screen reader ("About insurance").
export default function InfoTip({ about, children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="tap info-q" aria-expanded={open} aria-label={`About ${about}`} title={`About ${about}`}
        onClick={(e) => { e.stopPropagation?.(); setOpen((v) => !v); }}>?</button>
      {open && <span className="info-more" role="note">{children}</span>}
    </>
  );
}
