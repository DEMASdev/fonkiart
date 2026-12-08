import { SHOP_EMAIL } from "../lib/shopEmail";
import { SALES_FINAL, DAMAGED } from "../lib/salesTerms";

// Care & Delivery (Andy, 2026-12-02: "add something very elegant saying we take care of our customer with
// lots of care etc etc and use the highest standarts when shipping art etc etc !! DO SOMETHIN EXTRA
// professional !"), linked at the bottom of the site beside Privacy. Written the way a gallery would:
// warm, confident, short.
// ⛔ Every sentence is a promise of care or something the shop already does. It must NOT say, unless Andy
// says the shop does it: insured, museum-grade, archival, acid-free, white-glove, a
// delivery time, a certificate, a signature on delivery, crates. And nothing about what shipping costs:
// the shop pays it and says nothing about it (Andy's ruling). "Ships worldwide" is his ruling too.
// The damage promise is the one he picked, "110bm", word for word, and his "sales are final" with it:
// both from src/lib/salesTerms.js, the same words the checkout, the invoice page and the order emails
// use, so they can never drift apart. tests/care.test.js holds all of it.
// Tracking is allowed since 2026-12-08, in ONE sentence only (part II), Andy: "228bm yes, always tracked !"
// Any other tracking claim stays forbidden.
const DAMAGE_PROMISE = DAMAGED;

const PARTS = [
  ["I", "Every piece, every collector", "We look over each piece before it leaves our studio, and we look after every order as if the art were going to hang on our own wall. Your first piece or your tenth, you are a collector to us, and we are grateful you are here."],
  ["II", "How your art travels", "We pack every piece with the same care it was created with, so it is protected for its journey. From the Florida Keys, we ship worldwide. Every order ships with a tracking number, so you can follow your piece to your door."],
];

export default function CarePage({ setPage }) {
  const [before, after] = DAMAGE_PROMISE.split(SHOP_EMAIL);
  const mail = <a href={`mailto:${SHOP_EMAIL}`}>{SHOP_EMAIL}</a>;
  return (
    <div>
      <div className="page-hero">
        <p className="page-hero-eyebrow">Our Promise</p>
        <h1 className="page-hero-title">Care &amp; Delivery</h1>
        <p className="page-hero-sub care-sub">How we look after every piece, and everyone who gives one a home.</p>
      </div>
      <div className="care">
        <p className="care-lead">Every piece carries a little of the hand that made it. We treat each one that way, and every collector too.</p>
        {PARTS.map(([n, title, words]) => (
          <section key={n} className="care-part">
            <span className="care-num" aria-hidden="true">{n}</span>
            <div>
              <h2>{title}</h2>
              <p>{words}</p>
            </div>
          </section>
        ))}
        <section className="care-part">
          <span className="care-num" aria-hidden="true">III</span>
          <div>
            <h2>Our promise</h2>
            <div className="care-promise">
              <div className="care-final">
                <h3>Chosen with care</h3>
                <p>{SALES_FINAL} Take all the time you need to choose, and ask us anything before you buy: we&apos;re happy to help.</p>
              </div>
              <div className="care-damage">
                <h3>And if something goes wrong</h3>
                <p>{before}{mail}{after}</p>
              </div>
            </div>
          </div>
        </section>
        <section className="care-part care-reach">
          <span className="care-num" aria-hidden="true">IV</span>
          <div>
            <h2>We&apos;re here for you</h2>
            <p>A question about a piece, your order or its delivery? Write to us at {mail}, or use the button below.</p>
            <button type="button" className="btn-p" onClick={() => setPage("contact")}>Write to us</button>
          </div>
        </section>
        <p className="care-sign">With care, from our studio to you.</p>
      </div>
    </div>
  );
}
