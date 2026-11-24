// Privacy (Andy, 2026-11-23, "3bc yes"): one short page in plain words, linked at the bottom of the site:
// what the shop keeps, why, and how to ask it to erase it.
//  1. The page: its words, and "Write to us".
//  2. The site around it: the link at the bottom, its title, and a reload stays on it.
//  3. What it says is what the code does: the 30 days, the Unsubscribe link, no ads or ad trackers, and
//     every outside service the code talks to is named on it. A new one fails here until the page says so.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { transformWithOxc } from "vite";
import { CART_DAYS } from "../api/_lib/cartMemory.js";
import { unsubscribeLink } from "../src/lib/unsubscribeLink.js";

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
const privacy = async (props = {}) => draw(await component("src/pages/PrivacyPage.jsx", { "lucide-react": icons }), props);

// ── 1. the page ─────────────────────────────────────────────────

test("the page: what we keep and why, who helps, and how to ask us to erase it", async () => {
  const went = [];
  const p = await privacy({ setPage: (x) => went.push(x) });
  assert.deepEqual(p.find((n) => n.type === "h1").map((n) => p.words(n)), ["Privacy"]);
  assert.deepEqual(p.find((n) => n.type === "h2").map((n) => p.words(n)), ["What we keep, and why", "What we never see", "Who helps us", "What we don't do", "Coupons by email", "See it, fix it or erase it"]);
  assert.deepEqual(p.find((n) => n.type === "h3").map((n) => p.words(n)), ["When you buy", "When you write to us", "When you get a coupon or join us", "When you leave art in your cart", "When you make an account", "In your own browser"]);
  for (const li of p.find((n) => n.type === "li")) assert.ok(p.words(li).length > 60, "each says what and why");
  assert.match(p.words(), /We'll show you what we keep about you, fix it or erase it\./);
  assert.match(p.words(), /Last updated [A-Z][a-z]+ 20\d\d$/);
  p.press("Write to us");
  assert.deepEqual(went, ["contact"], "to the Contact page");
});

test("the page: one short page, in plain words", async () => {
  const all = (await privacy()).words();
  assert.ok(all.split(" ").length < 420, `${all.split(" ").length} words`);
  assert.doesNotMatch(all, /—|third part|data subject|processing|pursuant|hereby|personal information/i);
});

// ── 2. the site around it ───────────────────────────────────────

test("the bottom of the site: Privacy, beside Track my order", async () => {
  const taps = [];
  const Footer = await component("src/components/Footer.jsx");
  const f = draw(Footer, { settings: {}, onTrackOrder: () => taps.push("track"), onPrivacy: () => taps.push("privacy") });
  f.press("Track my order"); f.press("Privacy");
  assert.deepEqual(taps, ["track", "privacy"]);
});

test("the site: the link opens the page, it has its own title, and a reload stays on it", () => {
  const app = read("src/App.jsx");
  assert.match(app, /onPrivacy=\{\(\) => goToPage\("privacy"\)\}/);
  assert.match(app, /\{page === "privacy"\s+&& <PrivacyPage setPage=\{goToPage\} \/>\}/);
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

// ── 3. what it says is what the code does ───────────────────────

test("the 30 days are the shop's own", async () => {
  assert.match((await privacy()).words(), new RegExp(`After ${CART_DAYS} days we let them go\\.`));
});

test("every outside service the code talks to is named on the page", async () => {
  const all = (await privacy()).words();
  const named = [[/(^|\.)stripe\.com$/, "Stripe"], [/(^|\.)brevo\.com$/, "Brevo"], [/(^|\.)(googleapis|gstatic)\.com$/, "Google"], [/(^|\.)supabase\.(co|com)$/, "Supabase"], [/(^|\.)vercel\.(com|app)$/, "Vercel"]];
  // Not services the site talks to: names inside pictures and page data, our own address, and places a
  // person goes to only by tapping a link (social pages, a delivery company's tracking page, Link's site).
  const notServices = /(^|\.)(w3\.org|schema\.org|fonkiart\.com|link\.com|usps\.com|ups\.com|fedex\.com|dhl\.com|instagram\.com|facebook\.com|tiktok\.com)$/;
  const hosts = new Set(code.flatMap((f) => [...read(f).matchAll(/(?:https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)].map((m) => m[1].toLowerCase())));
  assert.ok(hosts.size > 8, "the code was read");
  for (const host of hosts) {
    if (notServices.test(host)) continue;
    const who = named.find(([re]) => re.test(host));
    assert.ok(who, `${host}: a service the privacy page doesn't know`);
    assert.ok(all.includes(who[1]), `${who[1]} is on the page`);
  }
  for (const who of ["Stripe", "Klarna", "Supabase", "Brevo", "Vercel", "Google", "Zelle", "Venmo", "Cash App"]) assert.ok(all.includes(who), who);
});

test("no ads and no ad trackers, as it says", async () => {
  assert.match((await privacy()).words(), /There are no ads and no ad trackers here\./);
  const trackers = /googletagmanager|google-analytics|gtag\(|fbq\(|connect\.facebook|doubleclick|adsbygoogle|hotjar|clarity\.ms|posthog|mixpanel|segment\.(io|com)|sentry|plausible|vercel\/analytics|vercel\/speed-insights|analytics\.tiktok|ttq\./i;
  for (const f of code) assert.doesNotMatch(read(f), trackers, f);
  const deps = Object.keys({ ...JSON.parse(read("package.json")).dependencies });
  for (const d of deps) assert.doesNotMatch(d, /analytics|tracking|pixel|sentry|posthog|hotjar|mixpanel|gtm/i, d);
});

test("Unsubscribe is in the coupon emails, as it says", async () => {
  assert.match((await privacy()).words(), /Each one has an Unsubscribe link with one button: press it and we won't send you another\./);
  assert.match(unsubscribeLink("https://fonkiart.com", "abc"), /^https:\/\/fonkiart\.com\/\?unsubscribe=abc$/);
  assert.match(read("api/_lib/emails.js"), /Unsubscribe/);
});

test("what stays in the buyer's own browser is what the page says: a new thing kept there fails here first", async () => {
  // Every name the site keeps something under, and the page's own words for it ("" = nothing about the
  // person: what they closed, how the site looks, or Admin's own screen).
  const kept = {
    "fonkiart-cart": "Your cart", "fonkiart-cart-since": "Your cart", "fonkiart-cart-box": "", "fonkiart-cart-sent": "Your cart", "fonkiart-cart-back": "Your cart",
    "fonkiart-cart-email": "your email", "fonkiart-cart-told": "your email", "fonkiart-cart-pass": "your email",
    "fonkiart-card-order": "your name and address once you go on to pay", "fonkiart-invoice-card:": "", "fonkiart-page": "the page you were on",
    "fonkiart-collectors-client": "your sign-in", "fonkiart-cookie-ok": "", "fonkiart-welcome-seen": "", "fonkiart-nav-visible": "", "fonkiart-v2": "",
    "fonkiart-admin-authed": "", "fonkiart-admin-tab": "", "fonkiart-admin-tasks": "", "fonkiart-open-unfinished": "", "fonkiart-room-from": "",
  };
  const names = new Set(code.filter((f) => /^src\/.*\.jsx?$/.test(f)).flatMap((f) => [...read(f).matchAll(/["'`](fonkiart-[a-z0-9:-]+)(?=["'`$])/g)].map((m) => m[1])));
  assert.ok(names.size > 15, "the code was read");
  assert.deepEqual([...names].filter((n) => !(n in kept)), [], "kept in the browser, and not on the page");
  assert.deepEqual(Object.keys(kept).filter((n) => !names.has(n)), [], "no longer kept");
  const p = await privacy();
  const [card] = p.find((n) => n.type === "li").filter((li) => /In your own browser/.test(p.words(li)));
  for (const said of new Set(Object.values(kept))) assert.ok(p.words(card).includes(said), said);
  assert.match(read("src/lib/cartOrder.js"), /const DETAILS = \["firstName", "lastName", "email", "phone", "address", /, "what it keeps of a card payment that isn't finished");
});

test("who is kept for a coupon, and who for joining the collectors: both are on the page", async () => {
  const p = await privacy();
  const [card] = p.find((n) => n.type === "li").filter((li) => /When you get a coupon or join us/.test(p.words(li)));
  assert.match(p.words(card), /If you join our collectors, your email, so you hear about new art first\./);
  assert.match(read("api/_lib/storeOps.js"), /"collectors-request" \? "collectors-request" : "collectors-section"/, "the two doors they come in by");
});

test("the card number is typed on Stripe's own form: no field of ours takes one", () => {
  for (const f of code.filter((x) => x.startsWith("src/"))) assert.doesNotMatch(read(f), /autoComplete="cc-|name="card(number|Number)"|placeholder="(Card number|1234 )/, f);
});
