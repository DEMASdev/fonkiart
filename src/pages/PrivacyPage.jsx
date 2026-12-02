import { Gift, MessageCircle, Palette, ShoppingBag, Smartphone, UserRound } from "lucide-react";

// Privacy (Andy, 2026-11-23, "3bc yes"): one page in plain words, linked at the bottom of the site:
// who we are, what the shop keeps, why, and how to ask it to erase it. He and Aliana read it before it
// goes live: what it promises is theirs to promise. What it says the shop does is what the code does:
// tests/privacy.test.js holds it to the shop's own 30 days and to every outside service it talks to.
// 2026-12-01 (Andy: "dig deeper something is off, check other ART selling sites"): the parts other art
// shops and California's privacy law (Bus. & Prof. Code 22575) expect were missing: who we are and how
// to reach us, every visit's internet address, how long we keep things, safety, children, Do Not Track,
// what happens when this page changes, and a full date. Change what is kept, or who is sent it, and
// this page changes too, with the date at the end.
// 2026-12-02 (Andy: "make sure NONE OF IT can bring us trouble ! acting like a lawyer digging very deep
// on it"): every sentence checked against the code, and nothing promised that the code can't keep.
// Supabase is asked on every visit (the art and the shop's details), not only at sign-in. Gmail is the
// shop's inbox (adminSecret.js ADMIN_EMAIL). A coupon or the collectors form makes a sign-in. A cart's
// pieces go after about 30 days (a daily job, which skips a day if it fails), the email stays. Invoice and
// conversation links open their page to whoever holds them. Admin-given Collectors Room passwords are not
// promised as scrambled. Buyers outside the US get a way to ask for what their own law gives them.
// Brevo may note a link pressed, not only an email opened (MEASURED: a real shop email's link went
// through Brevo's click tracking).
const UPDATED = "December 2, 2026";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const KEPT = [
  [Palette, "When you buy", "Your name, email, phone and address, the art, and how you chose to pay. We keep it once you go on to pay, finished or not, so we can send your art and help you. If you don't finish paying, we may email you a coupon for it."],
  [MessageCircle, "When you write to us", "Your name, email, phone if you give it, what you wrote and what we answered, so we can help you. For a custom piece, your idea and budget too."],
  [Gift, "When you get a coupon or join us", "Your email and your code, so it works when you pay, and a note of when we sent it. If you join our collectors, your email, so you hear about new art first. For either one we also make a sign-in for that email, so a link we send can sign you in."],
  [ShoppingBag, "When you leave art in your cart", "If you gave us your email or you're signed in: which pieces, so they wait for you. We may send you a coupon for them. After about 30 days we let the pieces go. Your email stays with us until you ask us to erase it."],
  [UserRound, "When you make an account", "Your name, email and password, so you can sign in and see your orders. The password you choose is scrambled before we keep it: nobody here can read it. If we invite you into our Collectors Room, we give you its password and keep it so it works."],
  [Smartphone, "In your own browser", "Your cart, your email, your coupon code, your name, phone and address once you go on to pay, the page you were on and your sign-in, so you can pick up where you left off. Clear your browser's data and they're gone."],
];

const MORE = [
  ["What every visit shares", "Like on any website, your browser shows its internet address and browser type to the services that send our pages: Vercel for the site, Supabase for the art and the shop's details, Google for the lettering, and Stripe when you look at a piece or pay. They may keep it in their own logs for a while. We don't add it to your orders."],
  ["What we never see", "Your card number. You type it on Stripe's own form and it goes straight to Stripe. Stripe also sets cookies to stop fraud, and they may help it recognise the same device on other shops that use Stripe. With Zelle, Venmo or Cash App you pay in your own app."],
  ["Who helps us", "Stripe takes card and bank payments, with Klarna if you choose it. Supabase keeps our records and sign-ins. Brevo sends our emails, receives your replies, and may note when an email is opened or a link in it is pressed. Gmail, from Google, is our inbox: your orders and messages reach us there. Vercel runs this site. Google sends its lettering. A delivery company gets your name and address to bring your art."],
  ["What we don't do", "We don't sell your details or share them for ads. There are no ads and no ad trackers here. Apart from the helpers above, we share details only if the law makes us, or with a new owner if Fonkiart is ever sold."],
  ["How long we keep it", "Art left in a cart: about 30 days. The record of a sale: at least as long as tax law asks. A note that you said no to coupons: for good, so none comes again. Everything else: until you ask us to erase it."],
  ["Keeping it safe", "Our pages and helpers carry your details encrypted. Our records open only for the people who run Fonkiart and the helpers above. Each invoice and each conversation with us opens with its own private link: keep those links to yourself. An email is only as safe as the services it passes through. No website is perfectly safe: if your details are ever exposed, we'll tell you, as the law asks."],
  ["Coupons by email", "Our coupon emails each have an Unsubscribe link with one button: press it and we won't send you another. We keep a coded note of that. Emails about your orders still come."],
  ["Children", "Fonkiart is for adults buying art. We don't knowingly keep details of anyone under 13, and if we learn we have, we erase them."],
  ["Do Not Track", "We don't follow you to other websites, so a browser's Do Not Track setting changes nothing here."],
  ["If you live outside the US", "Fonkiart is in the US. Your details may be kept there and in other countries where our helpers work. If the law where you live, as in Europe or the UK, gives you more say over your details, write to us and we'll honor it. You can also complain to the privacy office where you live."],
  ["When this page changes", "The date below changes too, and a big change gets a note at the top of this page."],
];

export default function PrivacyPage({ setPage, email }) {
  // The shop's Contact email comes from Settings' "Zelle Email or Phone": a phone there must never become a mail link.
  const mail = EMAIL.test(String(email || "").trim()) ? String(email).trim() : null;
  return (
    <div>
      <div className="page-hero">
        <p className="page-hero-eyebrow">Your Details</p>
        <h1 className="page-hero-title">Privacy</h1>
        <p className="page-hero-sub privacy-sub">Who we are, what we keep about you, why, and how to ask us to erase it.</p>
      </div>
      <div className="privacy">
        <section className="privacy-who">
          <h2>Who we are</h2>
          <p>
            Fonkiart is the art studio of Aliana Fonseca in Isla Morada, in the Florida Keys, USA.
            {mail
              ? <> For anything about your details, write to <a href={`mailto:${mail}`}>{mail}</a> or use the button at the end of this page.</>
              : <> For anything about your details, use the button at the end of this page.</>}
          </p>
        </section>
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
        <p className="privacy-date">Last updated {UPDATED}</p>
      </div>
    </div>
  );
}
