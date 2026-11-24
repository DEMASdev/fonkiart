import { Gift, MessageCircle, Palette, ShoppingBag, Smartphone, UserRound } from "lucide-react";

// Privacy (Andy, 2026-11-23, "3bc yes"): one short page in plain words, linked at the bottom of the
// site: what the shop keeps, why, and how to ask it to erase it. He and Aliana read it before it goes
// live: what it promises is theirs to promise. What it says the shop does is what the code does:
// tests/privacy.test.js holds it to the shop's own 30 days and to every outside service it talks to.
// Change what is kept, or who is sent it, and this page changes too, with the month at the end.
const KEPT = [
  [Palette, "When you buy", "Your name, email, phone and address, the art, and how you chose to pay. We keep it once you go on to pay, finished or not, so we can send your art and help you."],
  [MessageCircle, "When you write to us", "Your name, email, phone if you give it, what you wrote and what we answered, so we can help you."],
  [Gift, "When you get a coupon or join us", "Your email and your code, so it works when you pay. If you join our collectors, your email, so you hear about new art first."],
  [ShoppingBag, "When you leave art in your cart", "If you gave us your email or you're signed in: which pieces, so they wait for you. We may send you a coupon for them. After 30 days we let them go."],
  [UserRound, "When you make an account", "Your name, email and password, so you can sign in and see your orders. The password you choose is scrambled: nobody here can read it."],
  [Smartphone, "In your own browser", "Your cart, your email, your name and address once you go on to pay, the page you were on and your sign-in, so you can pick up where you left off. Clear your browser's data and they're gone."],
];

const MORE = [
  ["What we never see", "Your card number. You type it on Stripe's own form and it goes straight to Stripe, which may also set cookies on our pages to stop fraud. With Zelle, Venmo or Cash App you pay in your own app."],
  ["Who helps us", "Stripe takes card and bank payments, with Klarna if you choose it. Supabase keeps our records. Brevo carries our emails. Vercel runs this site and Google its lettering. A delivery company gets your name and address. Each gets what it needs."],
  ["What we don't do", "We don't sell your details. There are no ads and no ad trackers here."],
  ["Coupons by email", "Each one has an Unsubscribe link with one button: press it and we won't send you another. We keep a coded note of that. Emails about your orders still come."],
];

export default function PrivacyPage({ setPage }) {
  return (
    <div>
      <div className="page-hero">
        <p className="page-hero-eyebrow">Your Details</p>
        <h1 className="page-hero-title">Privacy</h1>
        <p className="page-hero-sub privacy-sub">What we keep about you, why, and how to ask us to erase it.</p>
      </div>
      <div className="privacy">
        <h2>What we keep, and why</h2>
        <ul className="privacy-kept">
          {KEPT.map(([Icon, title, words]) => (
            <li key={title}>
              <span className="privacy-icon"><Icon size={22} aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{words}</p>
            </li>
          ))}
        </ul>
        <div className="privacy-more">
          {MORE.map(([title, words]) => <section key={title}><h2>{title}</h2><p>{words}</p></section>)}
        </div>
        <section className="privacy-ask">
          <h2>See it, fix it or erase it</h2>
          <p>Write to us with the email you gave us. We&apos;ll show you what we keep about you, fix it or erase it. We may have to keep the record of a sale for our taxes.</p>
          <button type="button" className="btn-p" onClick={() => setPage("contact")}>Write to us</button>
        </section>
        <p className="privacy-date">Last updated November 2026</p>
      </div>
    </div>
  );
}
