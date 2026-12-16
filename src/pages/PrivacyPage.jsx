import { Gift, MessageCircle, Palette, ShoppingBag, Smartphone, UserRound, Vote } from "lucide-react";
import { SHOP_EMAIL } from "../lib/shopEmail";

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
// 2026-12-02 (Andy chose the one email buyers see everywhere, lib/shopEmail.js has his words): "who we are"
// gives it, no longer Settings' "Zelle Email or Phone", which is only for paying by Zelle.
// 2026-12-03 (Andy: "what you wrote for anything about your details ..... sounds extremely weird"): the
// words were in the plain voice used for messages to Andy, which reads oddly to buyers. Rewritten in the
// voice of a fine art gallery's privacy policy ("personal information", "service providers"). Only the
// voice changed: every fact above (what is kept, why, how long, who, the promises) is the same, and
// tests/privacy.test.js still holds each one to the code. "IslaMorada" is spelled as Andy writes it.
// 2026-12-09 (Andy: "112bm build it yes !", "120bm build it"): the new-art email ("Tell collectors" in
// Admin, api/_lib/newArtEmail.js) and the first-look box on a sold piece (FirstLook.jsx). The page names
// both: what a first look keeps (an email address and the kind of art it was asked on), and that the one
// Unsubscribe link in every coupon and new-art email stops both kinds. Aliana picks who gets each new-art
// email (Andy, 2026-12-09: "Aliana should be able to select A or B or All"), so the page says who can: those
// who joined the collectors, asked for a first look, or bought from the shop, chosen by the kind of art.
// 2026-12-10 (Andy: "And Giveaway yes!"): the vote for the shop's look and its Giveaway. The page says what an
// entry keeps (an email address, the look, whether it was confirmed) and that a vote counts once confirmed.
// 2026-12-16 (Andy: "a way through whatsapp or telegram ... only admin"): Telegram named with the service providers,
// as it carries a collector's name and contact details from Andy's or Aliana's own phone to the shop's Admin.
// 2026-12-16 (Andy, 291a: "build it for handwritten notes only"): Anthropic named with the service providers, as Claude,
// its AI, reads the photo of a collector's handwritten note when the reader on Admin's own device can't (api/_lib/aiReader.js).
const UPDATED = "December 16, 2026";

const KEPT = [
  [Palette, "When you make a purchase", "We keep your name, email address, phone number and address, the artwork you choose and how you choose to pay. This is kept from the moment you proceed to payment, whether or not you complete the purchase, so that we can deliver your artwork and assist you. If a purchase is not completed, we may email you a coupon for it. Once you have bought from us, we may also tell you by email when Aliana has a new piece."],
  [MessageCircle, "When you contact us", "We keep your name, email address, your phone number if you provide one, your message and our reply, so that we can assist you. For a commission, we also keep your idea and budget."],
  [Gift, "When you receive a coupon or join our collectors", "We keep your email address and your coupon code, so that the code works at checkout, along with a record of when we sent it. If you join our collectors list, we keep your email address so that you hear about new artwork first. In either case, we also create a sign-in for that email address, so that a link we send can sign you in. If you ask for a first look at Aliana's next piece, we keep your email address and the kind of art you asked about, so that we can tell you when a new piece is ready."],
  [Vote, "When you enter the Giveaway", "We keep your email address, your vote and whether you confirmed it, to count each email once, reach the winner and share the result if asked."],
  [ShoppingBag, "When you leave artwork in your cart", "If you have given us your email address or are signed in, we save the pieces in your cart so that they are waiting for you, and we may send you a coupon for them. After about 30 days, the pieces are removed from your saved cart. Your email address stays on file until you ask us to delete it."],
  [UserRound, "When you create an account", "We keep your name, email address and password, so that you can sign in and view your orders. The password you choose is scrambled (hashed) before it is stored, so no one at Fonkiart can read it. If we invite you into our Collectors Room, we give you its password and keep it on file so that it works."],
  [Smartphone, "In your browser", "Your browser keeps your cart, your email address, your coupon code, your name, phone number and address once you proceed to payment, the page you were viewing and your sign-in, so that you can pick up where you left off. Clearing your browser's data removes them."],
];

const MORE = [
  ["Information shared on every visit", "As with any website, your browser shares its IP address and browser type with the services that deliver our pages: Vercel for the site, Supabase for the artwork and the shop's details, Google for our fonts, and Stripe when you view a piece or make a payment. These services may keep this information in their own logs for a time. We do not add it to your orders."],
  ["Payment details", "We never see your card number: you enter it on Stripe's own form, and it goes directly to Stripe. Stripe also sets cookies to help prevent fraud, and these may help it recognize the same device on other shops that use Stripe. If you pay with Zelle, Venmo, Cash App or PayPal, you pay within your own app."],
  ["Our service providers", "Stripe handles card and bank payments, including Klarna if you choose it. Supabase stores our records and sign-ins. Brevo sends our emails, receives your replies, and may record when an email is opened or a link in it is clicked. Gmail, from Google, is our inbox, where your orders and messages reach us. Vercel hosts this site. Google provides the fonts our pages use. Shippo prepares our shipping labels, so it receives your name and address, and your phone number if you gave us one. When we take an order ourselves, we may send your name and contact details from our own phone to our records through Telegram. Claude, an AI from Anthropic, may read a photo of a handwritten note you give us, to record your name and address. An address typed on our site is checked against OpenStreetMap, and the US Census Bureau for US addresses, to suggest the right one, and only the address itself is sent. A delivery company receives your name and address to deliver your artwork."],
  ["How we share information", "We do not sell your personal information or share it for advertising. There are no ads and no ad trackers on this site. Beyond the service providers above, we share personal information only when the law requires it, or with a new owner should Fonkiart ever be sold."],
  ["How long we keep information", "Pieces saved in a cart are kept for about 30 days. The record of a sale is kept at least as long as tax law requires. A note that you unsubscribed from our emails is kept permanently, so that none are sent again. Everything else is kept until you ask us to delete it."],
  ["How we protect your information", "Our site and our service providers send your information over encrypted connections. Our records are open only to the people who run Fonkiart and to the service providers above. Each invoice and each conversation with us opens through its own private link, so please keep those links to yourself. An email is only as secure as the services it passes through. No website is perfectly secure: if your personal information is ever exposed, we will tell you, as the law requires."],
  ["Coupon and new-art emails", "A new-art email goes to those who joined our collectors, asked for a first look, or bought from us, and we may choose by the kind of art you bought, asked about or saved in your cart. Every coupon email and every new-art email includes an Unsubscribe link with a single button: press it, and we will not send you either kind again. We keep a coded record of that choice. Emails about your orders will still be sent."],
  ["Children's privacy", "Fonkiart is intended for adults purchasing art. We do not knowingly keep personal information about anyone under 13, and if we learn that we have, we delete it."],
  ["Do Not Track", "We do not track you on other websites, so your browser's Do Not Track setting has no effect here."],
  ["Visitors outside the United States", "Fonkiart is based in the United States. Your personal information may be stored there and in other countries where our service providers operate. If the law where you live, as in Europe or the United Kingdom, gives you additional rights over your personal information, contact us and we will honor them. You may also lodge a complaint with the data protection authority where you live."],
  ["Changes to this policy", "When this policy changes, the date below changes too, and any significant change is noted at the top of this page."],
];

export default function PrivacyPage({ setPage }) {
  return (
    <div>
      <div className="page-hero">
        <p className="page-hero-eyebrow">Your Privacy</p>
        <h1 className="page-hero-title">Privacy Policy</h1>
        <p className="page-hero-sub privacy-sub">How Fonkiart collects, uses and looks after your personal information, and how you can see, correct or delete it.</p>
      </div>
      <div className="privacy">
        <section className="privacy-who">
          <h2>Who we are</h2>
          <p>
            Fonkiart is the art studio of Aliana Fonseca, based in IslaMorada in the Florida Keys, USA.
            {" "}Questions about your privacy? Contact us at <a href={`mailto:${SHOP_EMAIL}`}>{SHOP_EMAIL}</a> or use the button at the end of this page.
          </p>
        </section>
        <h2>Information we collect, and why</h2>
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
          <h2>See, correct or delete your information</h2>
          <p>Contact us from the email address you gave us. We will show you the personal information we hold about you, and correct or delete it. We may need to keep the record of a sale for tax purposes.</p>
          <button type="button" className="btn-p" onClick={() => setPage("contact")}>Contact us</button>
        </section>
        <p className="privacy-date">Last updated {UPDATED}</p>
      </div>
    </div>
  );
}
