// Privacy (Andy, 2026-11-23, "3bc yes"): one short page in plain words, linked at the bottom of the site:
// what the shop keeps, why, and how to ask it to erase it. 2026-12-01 (Andy: "dig deeper something is off,
// check other ART selling sites"): who we are, every visit, how long, safety, children, Do Not Track and
// changes were added, the parts other art shops and California's privacy law expect.
//  1. The page: its words, and "Write to us".
//  2. The site around it: the link at the bottom, its title, and a reload stays on it.
//  3. What it says is what the code does: the 30 days, the Unsubscribe link, no ads or ad trackers, and
//     every outside service the code talks to is named on it. A new one fails here until the page says so.
//     2026-12-02 (Andy: "make sure NONE OF IT can bring us trouble ! acting like a lawyer"): Supabase on
//     every visit, Gmail as the inbox, the sign-in a coupon makes, private invoice links, and no absolute
//     the code can't keep.
//     2026-12-03 (Andy: "what you wrote for anything about your details ..... sounds extremely weird"): the
//     page now speaks like a fine art gallery's privacy policy. Only the voice changed, so every fact test
//     below checks the same fact in the new words. "IslaMorada" as Andy writes it (tests/placeName.test.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { transformWithOxc } from "vite";
import { CART_DAYS } from "../api/_lib/cartMemory.js";
import { unsubscribeLink } from "../src/lib/unsubscribeLink.js";
import * as payWays from "../src/lib/payWays.js";
import * as shopEmail from "../src/lib/shopEmail.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
const code = [...walk("src"), ...walk("api")].filter((f) => /\.(jsx?|css)$/.test(f)).concat("index.html");

const FRAGMENT = Symbol("Fragment");
const jsx = (type, props) => ({ type, props: props || {} });
async function component(file, given = {}) {
  assert.ok(existsSync(new URL(file, root)), `${file} is there`);
  const { code: js } = await transformWithOxc(read(file), file, { lang: "jsx", jsx: { runtime: "automatic" } });
  globalThis.__privacyTest = { "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: FRAGMENT }, ...given };
  const body = js.replace(/^import\s+\{([^}]*)\}\s+from\s+"([^"]+)";?[ \t]*$/gm, (line, names, from) => `const {${names.replace(/\s+as\s+/g, ": ")}} = globalThis.__privacyTest[${JSON.stringify(from)}];`);
  assert.doesNotMatch(body, /^import /m, "every import has a stand-in");
  return (await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${body}\n// ${Math.random()}`)}`)).default;
}
function draw(Component, props) {
  const flat = (n) => n == null || typeof n === "boolean" ? [] : Array.isArray(n) ? n.flatMap(flat) : typeof n === "object"
    ? typeof n.type === "function" ? flat(n.type(n.props)) : n.type === FRAGMENT ? flat(n.props.children) : [{ type: n.type, props: n.props, children: flat(n.props.children) }]
    : [String(n)];
  const tree = { type: "#", props: {}, children: flat(Component(props)) };
  const find = (want, n = tree) => typeof n === "string" ? [] : [...(want(n) ? [n] : []), ...n.children.flatMap((x) => find(want, x))];
  const text = (n = tree) => typeof n === "string" ? n : n.children.map((x) => text(x)).join(/^(p|div|h1|h2|h3|li|ul|section|#)$/.test(n.type) ? " " : "");
  const words = (n) => text(n).replace(/\s+/g, " ").trim();
  return { find, words, press: (label) => { const b = find((n) => n.type === "button" && words(n) === label); assert.equal(b.length, 1, label); b[0].props.onClick(); } };
}
const icons = new Proxy({}, { get: (_, k) => () => jsx("svg", { "data-icon": String(k) }) });
const privacy = async (props = {}) => draw(await component("src/pages/PrivacyPage.jsx", { "lucide-react": icons, "../lib/shopEmail": shopEmail }), props);

// ── 1. the page ─────────────────────────────────────────────────

test("the page: what we keep and why, who helps, and how to ask us to see, correct or delete it", async () => {
  const went = [];
  const p = await privacy({ setPage: (x) => went.push(x) });
  assert.deepEqual(p.find((n) => n.props.className === "page-hero-eyebrow").map((n) => p.words(n)), ["Your Privacy"]);
  assert.deepEqual(p.find((n) => n.type === "h1").map((n) => p.words(n)), ["Privacy Policy"]);
  assert.deepEqual(p.find((n) => n.type === "h2").map((n) => p.words(n)), ["Who we are", "Information we collect, and why", "Information shared on every visit", "Payment details", "Our service providers", "How we share information", "How long we keep information", "How we protect your information", "Coupon and new-art emails", "Children's privacy", "Do Not Track", "Visitors outside the United States", "Changes to this policy", "See, correct or delete your information"]);
  assert.deepEqual(p.find((n) => n.type === "h3").map((n) => p.words(n)), ["When you make a purchase", "When you contact us", "When you receive a coupon or join our collectors", "When you enter the Giveaway", "When you leave artwork in your cart", "When you create an account", "In your browser"]);
  for (const li of p.find((n) => n.type === "li")) assert.ok(p.words(li).length > 60, "each says what and why");
  // The promise: see it, correct it, delete it; and the one thing that may stay (a sale, for taxes).
  assert.match(p.words(), /We will show you the personal information we hold about you, and correct or delete it\. We may need to keep the record of a sale for tax purposes\./);
  assert.match(p.words(), /Last updated (January|February|March|April|May|June|July|August|September|October|November|December) [1-9]\d?, 20\d\d$/, "a full date, as California's law asks");
  p.press("Contact us");
  assert.deepEqual(went, ["contact"], "to the Contact page");
});

test("the page: a gallery's privacy policy, warm and clear, never legalese or our own notes' voice", async () => {
  const all = (await privacy()).words();
  // 2026-12-02: complete and true beats short (Andy: make sure NONE OF IT can bring us trouble)
  // 2026-12-10: +21 words, the one sentence naming Shippo, which now receives a collector's name and address for a
  // shipping label (the page must name every service that does: see "every outside service" below).
  // 2026-12-16: +22 words, the one sentence naming Telegram, which carries a collector's name and contact details when
  // Andy or Aliana send them from their own phone to the shop's Admin (the shop's Telegram bot, api/_lib/telegram.js).
  // 2026-12-16: +30 words, the one sentence naming OpenStreetMap and the US Census, which receive the address text (only
  // the address) typed into any address box, to suggest and check it (src/components/AddressBox.jsx, api/_lib/addressLookup.js).
  // 2026-12-16: +21 words, the one sentence naming Anthropic, whose AI, Claude, reads the photo of a collector's
  // handwritten note when Admin's own reader can't (api/_lib/aiReader.js).
  assert.ok(all.split(" ").length < 1300, `${all.split(" ").length} words`);
  // 2026-12-03 (Andy: "sounds extremely weird"): the standard terms a buyer expects...
  for (const said of [/personal information/, /service providers/, /Questions about your privacy\? Contact us at support@fonkiart\.com /]) assert.match(all, said, String(said));
  // ...no legalese, and none of the plain voice used for messages to Andy.
  assert.doesNotMatch(all, /—|third part|data subject|pursuant|hereby|heretofore|whereas|notwithstanding/i);
  for (const odd of [/your details/i, /helpers/i, /what every visit shares/i, /lettering/i, /Who helps us/, /write to us/i, /we let the pieces go/i]) assert.doesNotMatch(all, odd, String(odd));
});

test("every fact the page gave before the new voice is still on it (2026-12-03: only the voice changed)", async () => {
  // The facts the other tests below don't already hold to the code, each by the words that carry it.
  const all = (await privacy()).words();
  const facts = {
    "a purchase": [/We keep your name, email address, phone number and address, the artwork you choose and how you choose to pay\./, /from the moment you proceed to payment, whether or not you complete the purchase, so that we can deliver your artwork and assist you\./, /If a purchase is not completed, we may email you a coupon for it\./, /Once you have bought from us, we may also tell you by email when Aliana has a new piece\./],
    "a message": [/your phone number if you provide one, your message and our reply, so that we can assist you\./, /For a commission, we also keep your idea and budget\./],
    "a coupon": [/We keep your email address and your coupon code, so that the code works at checkout, along with a record of when we sent it\./],
    "a cart": [/If you have given us your email address or are signed in, we save the pieces in your cart so that they are waiting for you, and we may send you a coupon for them\./],
    "an account": [/We keep your name, email address and password, so that you can sign in and view your orders\./, /The password you choose is scrambled \(hashed\) before it is stored, so no one at Fonkiart can read it\./],
    "the browser": [/so that you can pick up where you left off\. Clearing your browser's data removes them\./],
    "every visit": [/your browser shares its IP address and browser type with the services that deliver our pages: Vercel for the site, Supabase for the artwork and the shop's details, Google for our fonts, and Stripe when you view a piece or make a payment\./, /These services may keep this information in their own logs for a time\. We do not add it to your orders\./],
    "the card": [/We never see your card number: you enter it on Stripe's own form, and it goes directly to Stripe\./, /Stripe also sets cookies to help prevent fraud, and these may help it recognize the same device on other shops that use Stripe\./, /If you pay with Zelle, Venmo, Cash App or PayPal, you pay within your own app\./],
    "who helps": [/Stripe handles card and bank payments, including Klarna if you choose it\./, /Supabase stores our records and sign-ins\./, /Vercel hosts this site\./, /Google provides the fonts our pages use\./, /Shippo prepares our shipping labels, so it receives your name and address, and your phone number if you gave us one\./, /When we take an order ourselves, we may send your name and contact details from our own phone to our records through Telegram\./, /Claude, an AI from Anthropic, may read a photo of a handwritten note you give us, to record your name and address\./, /A delivery company receives your name and address to deliver your artwork\./],
    "sharing": [/We do not sell your personal information or share it for advertising\./, /Beyond the service providers above, we share personal information only when the law requires it, or with a new owner should Fonkiart ever be sold\./],
    "how long": [/Everything else is kept until you ask us to delete it\./],
    "safety": [/Our site and our service providers send your information over encrypted connections\./, /Our records are open only to the people who run Fonkiart and to the service providers above\./, /An email is only as secure as the services it passes through\./],
    "unsubscribing": [/We keep a coded record of that choice\. Emails about your orders will still be sent\./],
    "children": [/Fonkiart is intended for adults purchasing art\. We do not knowingly keep personal information about anyone under 13, and if we learn that we have, we delete it\./],
    "outside the US": [/Fonkiart is based in the United States\. Your personal information may be stored there and in other countries where our service providers operate\./, /If the law where you live, as in Europe or the United Kingdom, gives you additional rights over your personal information, contact us and we will honor them\./, /You may also lodge a complaint with the data protection authority where you live\./],
    "changes": [/When this policy changes, the date below changes too, and any significant change is noted at the top of this page\./],
  };
  for (const [what, said] of Object.entries(facts)) for (const re of said) assert.match(all, re, `${what}: ${re}`);
});

// ── 2. the site around it ───────────────────────────────────────

test("the bottom of the site: Privacy, beside Track my order", async () => {
  const taps = [];
  // The Animations switch has its own test (tests/motionSwitch.test.js): here it is simply on.
  const Footer = await component("src/components/Footer.jsx", { "../lib/payWays": payWays, "../lib/motion": { useMotion: () => true, setMotion() {} } });
  const f = draw(Footer, { settings: {}, onTrackOrder: () => taps.push("track"), onPrivacy: () => taps.push("privacy") });
  f.press("Track my order"); f.press("Privacy");
  assert.deepEqual(taps, ["track", "privacy"]);
});

test("the site: the link opens the page, it has its own title, and a reload stays on it", () => {
  const app = read("src/App.jsx");
  assert.match(app, /onPrivacy=\{\(\) => goToPage\("privacy"\)\}/);
  // The shop's email, written once (src/lib/shopEmail.js), never Settings' Zelle field (Andy, 2026-12-02).
  assert.match(app, /\{page === "privacy"\s+&& <PrivacyPage setPage=\{goToPage\} \/>\}/);
  assert.match(read("src/pages/ContactPage.jsx"), /<Mail size=\{19\} \/>\{SHOP_EMAIL\}<\/div>/, "the same email the Contact page shows");
  assert.match(app, /<CookieBanner onPrivacy=\{\(\) => goToPage\("privacy"\)\} \/>/, "the cookie strip leads here");
  assert.match(app, /privacy:"Privacy — Fonkiart"/);
  assert.match(app, /page === "privacy" \? \{ label: "Privacy", Icon: Lock \}/);
  assert.doesNotMatch(app.match(/const LINK_PAGES = .*/)[0], /privacy/, "remembered, as any page is");
});

test("the page's words are 16px or more", () => {
  const css = read("src/index.css").split("\n").filter((l) => /^\s*\.(page-hero )?\.?(privacy|footer-links)/.test(l));
  assert.ok(css.length > 10, "its rules are there");
  for (const l of css) for (const [, px] of l.matchAll(/font-size:([\d.]+)px/g)) assert.ok(Number(px) >= 16, l);
  for (const tag of ["p", "h2", "h3"]) assert.ok(css.some((l) => l.startsWith(`.privacy ${tag} {`) && /font-size:/.test(l)), tag);
});

test("who we are, and how to reach us: support@fonkiart.com, whatever Settings' Zelle field holds", async () => {
  // Andy, 2026-12-02: "support@fonkiart.com which should go to fonkiart@gmail.com !". Settings' field is
  // "Zelle Email or Phone", for paying by Zelle only: a phone, nothing, or Zelle's own email there changes
  // nothing here, and is never shown or made a mail link.
  assert.match(read("src/admin/SettingsForm.jsx"), /<label>Zelle Email or Phone<\/label><input value=\{s\.zelleContact\}/, "why: the field can hold a phone");
  assert.match(read("src/pages/PrivacyPage.jsx"), /^export default function PrivacyPage\(\{ setPage \}\) \{$/m, "the page is given no email");
  assert.doesNotMatch(read("src/pages/PrivacyPage.jsx"), /zelleContact/);
  for (const zelle of ["305-555-0100", "", undefined, "zelle-payee@example.com"]) {
    const p = await privacy({ email: zelle, settings: { zelleContact: zelle } });
    const [who] = p.find((n) => n.type === "section" && n.props.className === "privacy-who");
    assert.match(p.words(who), /^Who we are Fonkiart is the art studio of Aliana Fonseca, based in IslaMorada in the Florida Keys, USA\. Questions about your privacy\? Contact us at support@fonkiart\.com or use the button at the end of this page\.$/, String(zelle));
    assert.deepEqual(p.find((n) => n.type === "a").map((a) => a.props.href), ["mailto:support@fonkiart.com"], "one mail link, to the shop");
    assert.doesNotMatch(p.words(), /305-555-0100|zelle-payee|undefined|null/);
  }
  assert.match(read("index.html"), /by Aliana Fonseca, an artist in IslaMorada, Florida Keys/, "the site says the same about itself");
});

test("the cookie strip says what is true, and leads to this page", async () => {
  const went = [];
  const Banner = await component("src/components/CookieBanner.jsx", { react: { useState: () => [true, () => {}], useEffect: () => {} }, "../lib/keep": { keep: { get: () => null, set: () => {} } } });
  const b = draw(Banner, { onPrivacy: () => went.push("privacy") });
  assert.equal(b.words(), "Fonkiart keeps your cart, your details and your place in this browser, and Stripe uses cookies to stop fraud. How we treat your details Got it");
  assert.doesNotMatch(b.words(), /taste|preferences|agree/i);
  // A "Got it" pressed on the OLD strip (same site: here before, or the old copies once at /new/V2 and /new/V3,
  // retired 2026-12-10) must not hide the true words: a new key, so everyone sees them once (2026-12-02).
  const strip = read("src/components/CookieBanner.jsx");
  assert.match(strip, /const COOKIE_OK = "fonkiart-cookie-ok-2";/);
  assert.doesNotMatch(strip, /"fonkiart-cookie-ok"/);
  // In the page, never over it (Andy, 2026-12-10: "should be in the site not over"): no fixed or sticky
  // rule anywhere for the strip, and it sits after the footer in the page.
  const css = read("src/index.css");
  for (const rule of css.match(/\.cookie-banner[^{]*\{[^}]*\}/g)) assert.doesNotMatch(rule, /position:\s*(fixed|sticky)|bottom:/, rule);
  const app = read("src/App.jsx");
  assert.ok(app.indexOf("<CookieBanner") > app.indexOf("<Footer "), "the note comes after the footer");
  assert.match(strip, /keep\.set\(COOKIE_OK,"1"\); setVisible\(false\)/, "Got it hides it for good (localStorage)");
  const [a] = b.find((n) => n.type === "a");
  a.props.onClick({ preventDefault() {} });
  assert.deepEqual(went, ["privacy"]);
});

// ── 3. what it says is what the code does ───────────────────────

test("how long: the cart's own days, and a sale's record for taxes", async () => {
  const all = (await privacy()).words();
  assert.match(all, new RegExp(`Pieces saved in a cart are kept for about ${CART_DAYS} days\\.`));
  // "at least": no code ever deletes an order, so the page must not promise it goes when tax law stops asking.
  assert.match(all, /The record of a sale is kept at least as long as tax law requires\./);
  assert.match(all, /A note that you unsubscribed from our emails is kept permanently, so that none are sent again\./);
});

test("Supabase is asked on every visit, not only at sign-in, and the page says so", async () => {
  assert.match(read("src/App.jsx"), /await supabase\.from\("Artworks"\)\.select\("\*"\)/, "the art comes from Supabase on every visit");
  assert.match(read("src/lib/shopSettings.js"), /db\.from\("Settings"\)\.select\("\*"\)/, "and the shop's details");
  const all = (await privacy()).words();
  assert.match(all, /Supabase for the artwork and the shop's details/);
  assert.doesNotMatch(all, /Supabase when you sign in/);
});

test("Gmail is the shop's inbox, and the page names it", async () => {
  assert.match(read("api/_lib/adminSecret.js"), /export const ADMIN_EMAIL = "[^"@]+@gmail\.com";/, "the daily list and the shop's notes go to a Gmail inbox");
  assert.match((await privacy()).words(), /Gmail, from Google, is our inbox, where your orders and messages reach us\./);
});

test("Brevo may note opens and link presses, and the page says both", async () => {
  // 2026-12-02, MEASURED: a real shop email arrived with its link rewritten to Brevo's click-tracking address.
  assert.match((await privacy()).words(), /Brevo sends our emails, receives your replies, and may record when an email is opened or a link in it is clicked\./);
});

test("a coupon or the collectors form makes a sign-in, and the page says so", async () => {
  assert.match(read("api/_lib/verifyLink.js"), /admin\.generateLink\(\{ type: "magiclink", email/, "a sign-in link is made for that email");
  assert.match((await privacy()).words(), /In either case, we also create a sign-in for that email address, so that a link we send can sign you in\./);
});

test("an invoice opens to whoever holds its link: the page says to keep it private", async () => {
  assert.match(read("api/_lib/storeOps.js"), /\.from\("Orders"\)\.select\("\*"\)\.eq\("invoice_token", token\)/, "the whole order row, by its link alone");
  assert.match((await privacy()).words(), /Each invoice and each conversation with us opens through its own private link, so please keep those links to yourself\./);
});

test("nothing absolute the code can't keep", async () => {
  const all = (await privacy()).words();
  for (const said of [/Each gets only what its job needs/, /Your details travel encrypted/, /open only for the people who run Fonkiart\./, /After \d+ days we let them go/, /Each one has an Unsubscribe link/,
    // the same absolutes in the gallery voice (2026-12-03)
    /only (the|what) (information|data) (it|they|each) needs/i, /(open|accessible) only to the people who run Fonkiart\./, /After \d+ days,? the pieces/, /every email (we send )?(includes|has) an Unsubscribe/i,
    /(fully|completely|100%) (secure|safe)/i, /guarantee/i]) assert.doesNotMatch(all, said, String(said));
  assert.match(all, /No website is perfectly secure: if your personal information is ever exposed, we will tell you, as the law requires\./);
  assert.match(all, /If we invite you into our Collectors Room, we give you its password and keep it on file so that it works\./, "Admin types those, so they are not promised as scrambled");
  assert.doesNotMatch(all, /Collectors Room[^.]*(scrambled|hashed)/, "not promised as scrambled");
});

test("Stripe loads only where the page says: looking at a piece, and paying", () => {
  const loads = code.filter((f) => /^src\/.*\.jsx?$/.test(f) && f !== "src/lib/stripeJs.js" && /from "\.\.\/lib\/stripeJs"/.test(read(f)));
  assert.deepEqual(loads.sort(), ["src/components/CheckoutModal.jsx", "src/components/KlarnaLine.jsx", "src/pages/InvoicePage.jsx"]);
  assert.match(read("src/components/ArtworkModal.jsx"), /KlarnaLine/, "the Klarna line sits in a piece's window");
});

test("our records open only for the people who run Fonkiart: every table locked, two read rules", () => {
  const lock = read("db/2026-10-31-lock-part2.sql");
  assert.match(lock, /execute format\('alter table public\.%I enable row level security', t\.tablename\)/, "every table gets row security");
  const rules = [...lock.matchAll(/create policy "([^"]+)" on public\."?([A-Za-z_]+)"? for (\w+)/g)].map((m) => `${m[2]} ${m[3]}`);
  assert.deepEqual(rules, ["Settings select", "Artworks select"], "the public may only read the art and the settings");
});

test("Do Not Track: nothing here follows anyone to other websites", async () => {
  assert.match((await privacy()).words(), /We do not track you on other websites, so your browser's Do Not Track setting has no effect here\./);
});

test("the 30 days are the shop's own", async () => {
  // "about": a daily job lets them go, and it skips a day if anything before it fails. The email stays.
  assert.match((await privacy()).words(), new RegExp(`After about ${CART_DAYS} days, the pieces are removed from your saved cart\\. Your email address stays on file until you ask us to delete it\\.`));
});

test("every outside service the code talks to is named on the page", async () => {
  const all = (await privacy()).words();
  const named = [[/(^|\.)stripe\.com$/, "Stripe"], [/(^|\.)brevo\.com$/, "Brevo"], [/(^|\.)(googleapis|gstatic)\.com$/, "Google"], [/(^|\.)supabase\.(co|com)$/, "Supabase"], [/(^|\.)vercel\.(com|app)$/, "Vercel"], [/(^|\.)goshippo\.com$/, "Shippo"], [/(^|\.)(api\.telegram\.org|t\.me)$/, "Telegram"], [/(^|\.)photon\.komoot\.io$/, "OpenStreetMap"], [/(^|\.)geocoding\.geo\.census\.gov$/, "Census"], [/(^|\.)anthropic\.com$/, "Anthropic"]];
  // Not services the site talks to: names inside pictures and page data, our own address, and places a
  // person goes to only by tapping a link (social pages, a delivery company's tracking page or its price list, Link's site).
  const notServices = /(^|\.)(w3\.org|schema\.org|fonkiart\.com|link\.com|usps\.com|ups\.com|fedex\.com|dhl\.com|express\.dhl|instagram\.com|facebook\.com|tiktok\.com)$/;
  const hosts = new Set(code.flatMap((f) => [...read(f).matchAll(/(?:https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)].map((m) => m[1].toLowerCase())));
  assert.ok(hosts.size > 8, "the code was read");
  for (const host of hosts) {
    if (notServices.test(host)) continue;
    const who = named.find(([re]) => re.test(host));
    assert.ok(who, `${host}: a service the privacy page doesn't know`);
    assert.ok(all.includes(who[1]), `${who[1]} is on the page`);
  }
  for (const who of ["Stripe", "Klarna", "Supabase", "Brevo", "Vercel", "Google", "Shippo", "Telegram", "Anthropic", "Zelle", "Venmo", "Cash App"]) assert.ok(all.includes(who), who);
});

test("no ads and no ad trackers, as it says", async () => {
  assert.match((await privacy()).words(), /There are no ads and no ad trackers on this site\./);
  const trackers = /googletagmanager|google-analytics|gtag\(|fbq\(|connect\.facebook|doubleclick|adsbygoogle|hotjar|clarity\.ms|posthog|mixpanel|segment\.(io|com)|sentry|plausible|vercel\/analytics|vercel\/speed-insights|analytics\.tiktok|ttq\./i;
  for (const f of code) assert.doesNotMatch(read(f), trackers, f);
  const deps = Object.keys({ ...JSON.parse(read("package.json")).dependencies });
  for (const d of deps) assert.doesNotMatch(d, /analytics|tracking|pixel|sentry|posthog|hotjar|mixpanel|gtm/i, d);
});

test("Unsubscribe is in the coupon emails and the new-art emails, as it says", async () => {
  assert.match((await privacy()).words(), /Coupon and new-art emails A new-art email goes to those who joined our collectors, asked for a first look, or bought from us, and we may choose by the kind of art you bought, asked about or saved in your cart\. Every coupon email and every new-art email includes an Unsubscribe link with a single button: press it, and we will not send you either kind again\./);
  assert.match(unsubscribeLink("https://fonkiart.com", "abc"), /^https:\/\/fonkiart\.com\/\?unsubscribe=abc$/);
  assert.match(read("api/_lib/emails.js"), /Unsubscribe/);
});

test("what stays in the buyer's own browser is what the page says: a new thing kept there fails here first", async () => {
  // Every name the site keeps something under, and the page's own words for it ("" = nothing about the
  // person: what they closed, how the site looks, or Admin's own screen).
  const kept = {
    "fonkiart-cart": "your cart", "fonkiart-cart-since": "your cart", "fonkiart-cart-box": "", "fonkiart-cart-sent": "your cart", "fonkiart-cart-back": "your cart",
    "fonkiart-cart-email": "your email address", "fonkiart-cart-told": "your email address", "fonkiart-cart-pass": "your email address",
    "fonkiart-card-order": "your name, phone number and address once you proceed to payment", "fonkiart-invoice-card:": "", "fonkiart-page": "the page you were viewing",
    "fonkiart-collectors-client": "your sign-in", "fonkiart-welcomed-": "your sign-in", "fonkiart-cookie-ok-2": "", "fonkiart-welcome-seen": "", "fonkiart-welcome-gift": "", "fonkiart-nav-visible": "", "fonkiart-v2": "", "fonkiart-look": "", "fonkiart-motion": "", "fonkiart-giveaway-invite": "",
    "fonkiart-admin-authed": "", "fonkiart-admin-tab": "", "fonkiart-admin-tasks": "", "fonkiart-open-unfinished": "", "fonkiart-room-from": "",
    // "From a picture" (Admin only, 2026-12-16): the reader's English and Spanish, kept so the next picture reads at
    // once (src/lib/readPicture.js). Never a picture, nothing about anyone.
    "fonkiart-ocr-1": "",
  };
  const names = new Set(code.filter((f) => /^src\/.*\.jsx?$/.test(f)).flatMap((f) => [...read(f).matchAll(/["'`](fonkiart-[a-z0-9:-]+)(?=["'`$])/g)].map((m) => m[1])));
  assert.ok(names.size > 15, "the code was read");
  assert.deepEqual([...names].filter((n) => !(n in kept)), [], "kept in the browser, and not on the page");
  assert.deepEqual(Object.keys(kept).filter((n) => !names.has(n)), [], "no longer kept");
  const p = await privacy();
  const [card] = p.find((n) => n.type === "li").filter((li) => /^In your browser /.test(p.words(li)));
  for (const said of new Set(Object.values(kept))) assert.ok(p.words(card).includes(said), said);
  assert.match(read("src/lib/cartOrder.js"), /const DETAILS = \["firstName", "lastName", "email", "phone", "address", /, "what it keeps of a card payment that isn't finished");
  assert.match(read("src/lib/cartOrder.js"), /\.\.\.taken\(coupon, couponWords\),/, "and the coupon it used");
  assert.ok(p.words(card).includes("your coupon code"), "your coupon code");
});

test("who is kept for a coupon, and who for joining the collectors: both are on the page", async () => {
  const p = await privacy();
  const [card] = p.find((n) => n.type === "li").filter((li) => /^When you receive a coupon or join our collectors /.test(p.words(li)));
  assert.match(p.words(card), /If you join our collectors list, we keep your email address so that you hear about new artwork first\./);
  assert.match(read("api/_lib/storeOps.js"), /"collectors-request" \? "collectors-request" : "collectors-section"/, "the two doors they come in by");
});

test("the card number is typed on Stripe's own form: no field of ours takes one", () => {
  for (const f of code.filter((x) => x.startsWith("src/"))) assert.doesNotMatch(read(f), /autoComplete="cc-|name="card(number|Number)"|placeholder="(Card number|1234 )/, f);
});
