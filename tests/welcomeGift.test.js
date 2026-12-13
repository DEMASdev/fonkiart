// The Welcome Gift, offered until it is taken. Andy, 2026-12-10: "15% welcome gift should keep showing until someone
// clicks disregard and even there there should be somewhere showing Get15%OFF somewhere visible until the email is
// given and remember welcome codes are unique to the client not 1 for all".
// src/lib/welcomeGift.js has the rule, src/components/WelcomeModal.jsx the window and its "No, thank you",
// src/components/GiftTab.jsx the small "Get 15% OFF" tab, src/welcomeGift.css their look, and App.jsx the wiring.
// What is held here:
//  - the window: once a visit in each tab, back on the next visit and in a new tab after the x, never again after
//    "No, thank you" or once the email is given; the x is not a "No";
//  - the tab: for whoever was invited or declined and has not given an email; never on the cart, its checkout, a
//    payment page or a page opened from an email; never under the cart drawer, the window or any other window;
//  - claimed is kept for good (keep, not keepTab), and an email already given here counts;
//  - the codes: one per email, made for that person, useless to anyone else (api/_lib/storeOps.js), the server
//    mocked exactly as the other tests do; no real email anywhere.
// Each "never" has its control beside it, so a check that cannot see is not mistaken for one that passes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, part, draw, read, load, settle } from "./parts/screen.js";
import { leadCoupon, opCoupon, newCouponCode } from "../api/_lib/storeOps.js";

const gift = () => load("src/lib/welcomeGift.js");
// A browser's two stores, by themselves: one kept for good, one for this tab.
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)), remove: (k) => m.delete(k), m }; };
const ANA = "ana.test@example.com", BO = "bo.test@example.com"; // made up: never a real person

// ── the rule ───────────────────────────────────────────────────
test("where a browser stands: never invited, invited, declined, claimed; junk is never invited; an email already given here is claimed, for good", async () => {
  const { giftStatus, GIFT_KEY } = await gift();
  assert.equal(GIFT_KEY, "fonkiart-welcome-gift");
  assert.equal(giftStatus("", store()), "");
  for (const s of ["invited", "declined", "claimed"]) assert.equal(giftStatus("", store({ [GIFT_KEY]: s })), s);
  assert.equal(giftStatus("", store({ [GIFT_KEY]: "maybe" })), "", "junk: never invited");
  const kept = store({ [GIFT_KEY]: "declined" });
  assert.equal(giftStatus(ANA, kept), "claimed", "an email given here (the window or the cart's 5-minute box)");
  assert.equal(kept.get(GIFT_KEY), "claimed", "and kept so");
  assert.equal(giftStatus("", kept), "claimed", "still claimed after the email is forgotten here (Not you?)");
});

test("the window: once a visit in each tab; back on the next visit and in a new tab after the x; never after 'No, thank you' or the email", async () => {
  const { windowDue, invited, declined, claimed, giftStatus, GIFT_KEY, SEEN_KEY } = await gift();
  assert.equal(SEEN_KEY, "fonkiart-welcome-seen");
  const kept = store();
  // First visit: due; it opens, and the tab's turn is taken.
  let tab = store();
  assert.equal(windowDue(giftStatus("", kept), !!tab.get(SEEN_KEY)), true, "a first visit: the window opens");
  assert.equal(invited(kept, tab), "invited");
  assert.equal(tab.get(SEEN_KEY), "1");
  assert.equal(windowDue(giftStatus("", kept), !!tab.get(SEEN_KEY)), false, "the same visit, after the x: never again");
  // A new tab, or the next visit: the x was not a "No".
  tab = store();
  assert.equal(windowDue(giftStatus("", kept), !!tab.get(SEEN_KEY)), true, "next visit or a new tab: once more");
  invited(kept, tab);
  assert.equal(kept.get(GIFT_KEY), "invited", "still only invited");
  // "No, thank you": not again, in any tab.
  assert.equal(declined(kept), "declined");
  assert.equal(windowDue(giftStatus("", kept), false), false, "declined: not in a new tab either");
  assert.equal(invited(kept, store()), "declined", "the window opened from the tab never undoes the No");
  // The email: for good, and nothing undoes it.
  assert.equal(claimed(kept), "claimed");
  assert.equal(windowDue(giftStatus("", kept), false), false, "claimed: never");
  assert.equal(declined(kept), "claimed", "a No after the email changes nothing");
  assert.equal(invited(kept, store()), "claimed");
  // Control: a browser that was only invited is due in a fresh tab.
  assert.equal(windowDue("invited", false), true);
  assert.equal(windowDue("", false), true);
});

test("the tab: for whoever was invited or declined and has not given an email; never on the cart, a payment or a page from an email, nor under any window", async () => {
  const { tabShows, NO_TAB_ON } = await gift();
  const on = (over = {}) => tabShows({ status: "invited", page: "home", ...over });
  assert.equal(on(), true, "control: invited, on Home");
  assert.equal(on({ status: "declined" }), true, "declined: the tab stays");
  assert.equal(on({ status: "claimed" }), false, "the email given: never");
  assert.equal(on({ status: "" }), false, "never invited yet (a first visit before the window): not yet");
  assert.equal(on({ open: true }), false, "while the window itself is open");
  assert.equal(on({ cartOpen: true }), false, "under the cart drawer");
  assert.equal(on({ covered: true }), false, "while a piece's window or any other window is open");
  assert.deepEqual(NO_TAB_ON, ["cart", "card-return", "invoice", "conversation", "unsubscribe", "giveaway-confirm"]);
  for (const page of NO_TAB_ON) assert.equal(on({ page }), false, page);
  for (const page of ["home", "catalog", "artprints", "collections", "new", "specials", "archive", "about", "contact", "giveaway", "privacy", "care"]) assert.equal(on({ page }), true, `control: ${page}`);
});

// ── the window, drawn ──────────────────────────────────────────
async function welcomeWindow(answer = { sent: true }) {
  const asked = [];
  const Welcome = await component("src/components/WelcomeModal.jsx", {
    "../lib/a11y": await part("src/lib/a11y.js", { react: React }),
    "../lib/store": { storeCall: async (op, body) => { asked.push([op, body.email]); if (answer instanceof Error) throw answer; return answer; } },
    "../lib/cartMemory": { remember() {} }, "./Pic": { default: () => null }, "./SignInLine": { default: () => null },
  });
  const said = [];
  const screen = draw(Welcome, { onClose: () => said.push("close"), onDecline: () => said.push("decline"), onClaimed: () => said.push("claimed"), discount: 15, artworks: [] });
  return { screen, said, asked };
}

test("the window: 'No, thank you' declines; the x only closes; both under the offer, the offer first", async () => {
  const { screen, said } = await welcomeWindow();
  assert.deepEqual(screen.buttons(), ["", "Get My Coupon →", "No, thank you"], "the x (an icon), the offer, then the quiet No");
  screen.press("No, thank you");
  assert.deepEqual(said, ["decline"], "No, thank you: declined, nothing else");
  const [x] = screen.find((n) => n.type === "button" && n.props["aria-label"] === "Close");
  x.props.onClick();
  assert.deepEqual(said, ["decline", "close"], "the x: closed, never a No");
  const [no] = screen.find((n) => n.type === "button" && n.props.className === "welcome-decline");
  assert.equal(no.props.type, "button");
});

test("the window: the email given and sent is claimed, once; one that failed is not; after it, no 'No, thank you'", async () => {
  const quietly = async (fn) => { const keep = console.error; console.error = () => {}; try { await fn(); } finally { console.error = keep; } };
  const failed = await welcomeWindow(new Error("not now"));
  failed.screen.type(failed.screen.find((n) => n.type === "input")[0], ANA);
  await quietly(async () => { await failed.screen.press("Get My Coupon →"); await settle(); });
  assert.deepEqual(failed.asked, [["welcome", ANA]]);
  assert.deepEqual(failed.said, [], "control: a send that failed claims nothing");
  assert.ok(failed.screen.has("No, thank you"), "and the No is still there");

  const { screen, said, asked } = await welcomeWindow({ sent: true });
  screen.type(screen.find((n) => n.type === "input")[0], ANA);
  await screen.press("Get My Coupon →");
  await settle();
  assert.deepEqual(asked, [["welcome", ANA]], "the shop's server, mocked: asked once");
  assert.deepEqual(said, ["claimed"], "claimed, once");
  assert.match(screen.text(), /Check your inbox!/);
  assert.equal(screen.has("No, thank you"), false, "after the email: no No");
  assert.ok(screen.has("Browse the Collection"));
});

// ── the tab, drawn ─────────────────────────────────────────────
test("the tab: 'Get 15% OFF', the shop's own %, a button that opens the Welcome Gift; nothing for the claimed or the never-invited", async () => {
  const GiftTab = await component("src/components/GiftTab.jsx", { "lucide-react": { Gift: () => null }, "../lib/welcomeGift": await gift() });
  const opened = [];
  const screen = draw(GiftTab, { status: "invited", page: "home", discount: 15, onOpen: () => opened.push(1) });
  assert.deepEqual(screen.buttons(), ["Get 15% OFF"]);
  const [b] = screen.find((n) => n.type === "button");
  assert.equal(b.props.className, "gift-tab");
  assert.equal(b.props["aria-haspopup"], "dialog");
  assert.equal(b.props["aria-label"], "Get 15% off, your welcome gift", "the words on it are in its name");
  b.props.onClick();
  assert.deepEqual(opened, [1], "a tap opens the Welcome Gift");
  screen.give({ discount: 20 });
  assert.deepEqual(screen.buttons(), ["Get 20% OFF"], "the % the shop sets in Admin");
  screen.give({ status: "declined" });
  assert.deepEqual(screen.buttons(), ["Get 20% OFF"], "after No, thank you: still there");
  for (const [over, why] of [[{ status: "claimed" }, "the email given"], [{ status: "" }, "never invited"], [{ status: "declined", open: true }, "the window open"],
    [{ status: "declined", cartOpen: true }, "the cart drawer open"], [{ status: "declined", page: "cart" }, "the cart and its checkout"], [{ status: "declined", page: "invoice" }, "an invoice"]]) {
    screen.give({ status: "declined", page: "home", open: false, cartOpen: false, ...over }); // each case by itself
    assert.deepEqual(screen.buttons(), [], why);
    screen.give({ status: "declined", page: "home", open: false, cartOpen: false });
    assert.deepEqual(screen.buttons(), ["Get 20% OFF"], `control for "${why}": back`);
  }
  screen.give({ status: "invited", page: "catalog", open: false, cartOpen: false });
  assert.deepEqual(screen.buttons(), ["Get 20% OFF"], "control: back on the shop");
  screen.close();
});

test("the tab: never while a piece's window, a sign-in, the menu or any other window is open; control: it is there when none is", async () => {
  const GiftTab = await component("src/components/GiftTab.jsx", { "lucide-react": { Gift: () => null }, "../lib/welcomeGift": await gift() });
  const had = globalThis.document;
  let over = null; // what the page has open
  const asked = [];
  globalThis.document = { body: {}, activeElement: null, querySelector: (sel) => { asked.push(sel); return over; } };
  try {
    over = { id: "art-window-title" };
    const covered = draw(GiftTab, { status: "invited", page: "catalog", discount: 15 });
    assert.deepEqual(covered.buttons(), [], "a piece's window open");
    assert.match(asked[0], /#art-window-title/);
    assert.match(asked[0], /\[aria-modal="true"\]/);
    assert.match(asked[0], /\.sidebar\.open/);
    assert.match(asked[0], /\.welcome-line/, "and a returning collector's welcome line, which plays in the same ribbon");
    covered.close();
    over = null;
    const clear = draw(GiftTab, { status: "invited", page: "catalog", discount: 15 });
    assert.deepEqual(clear.buttons(), ["Get 15% OFF"], "control: nothing open, the tab is there");
    clear.close();
  } finally { globalThis.document = had; }
});

// ── App: the wiring ────────────────────────────────────────────
test("App: kept for good, the window once a visit until declined or claimed, the window's No and its claim, the tab on every page", () => {
  const app = read("src/App.jsx");
  assert.match(app, /const \[gift, setGift\] = useState\(\(\) => giftStatus\(rememberedEmail\(\)\)\);/, "where this browser stands, from what it keeps");
  assert.match(app, /const stopGift = onGift\(look\), stopEmail = onRemembered\(look\);/, "claimed in another tab, or in the cart's 5-minute box: followed");
  assert.match(app, /!cardReturn && !unsubToken && !keepTab\.get\("fonkiart-welcome-seen"\) && windowDue\(giftStatus\(rememberedEmail\(\)\), false\)\) \{/, "the window: not from an email's link, once a tab, until declined or claimed");
  assert.match(app, /setTimeout\(\(\) => \{ if \(!windowDue\(giftStatus\(rememberedEmail\(\)\), !!keepTab\.get\("fonkiart-welcome-seen"\)\)\) return; setGift\(invited\(\)\); setShowWelcome\(true\); \}, 1500\);/);
  assert.match(app, /<WelcomeModal onClose=\{\(\) => \{ setShowWelcome\(false\); keepTab\.set\("fonkiart-welcome-seen","1"\); \}\} onDecline=\{\(\) => \{ setGift\(declined\(\)\); setShowWelcome\(false\); keepTab\.set\("fonkiart-welcome-seen","1"\); \}\} onClaimed=\{\(\) => setGift\(claimed\(\)\)\} /, "the x closes; No declines; the email claims");
  assert.match(app, /<MobileBottomNav [^\n]*\/>\n[^\n]*\n\s*<GiftTab status=\{gift\} open=\{showWelcome\} page=\{page\} cartOpen=\{cartOpen\} discount=\{mergedData\.settings\.couponDiscount \?\? 15\} onOpen=\{\(\) => setShowWelcome\(true\)\} \/>/, "the tab, inside the page, after the bottom bar");
  // Kept for good: localStorage (keep), never the tab's own sessionStorage.
  const lib = read("src/lib/welcomeGift.js");
  assert.match(lib, /export function giftStatus\(email = "", store = keep\)/);
  assert.match(lib, /export const claimed = \(store = keep\) =>/);
  assert.match(lib, /export const declined = \(store = keep\) =>/);
  assert.doesNotMatch(lib, /keepTab\.set\(GIFT_KEY/, "the answer is never kept for one tab only");
});

// ── the look ───────────────────────────────────────────────────
const css = read("src/welcomeGift.css");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel, text = strip(css)) => (text.match(new RegExp(`(?:^|\\n|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] ?? null;
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const index = strip(read("src/index.css"));

test("the tab's look: a gold tab with a fine white line on the shop's pink ribbon, ink words that read, 16px and more, no sand, cream or green", () => {
  const t = rule(".gift-tab"), chip = rule(".gift-tab-chip");
  assert.ok(t && chip, ".gift-tab and its chip are there");
  assert.match(t, /background:linear-gradient\(to right, #df88b7 calc\(100% - 26px\), rgba\(223,136,183,0\)\);/, "the ribbon's own pink, fading so its words slide under");
  assert.match(index, /--sidebar-bg:#DF88B7;/i, "the ribbon is that pink");
  assert.match(index, /\.marquee-wrap \{[^}]*background:var\(--sidebar-bg\);/);
  assert.match(chip, /background:#b8923f;color:#1c1a18;border-radius:15px;/);
  assert.match(chip, /box-shadow:inset 0 0 0 1px rgba\(255,255,255,\.8\)/, "a fine white line inside its edge");
  assert.match(chip, /font-size:16px;font-weight:600;/);
  assert.match(rule(".gift-tab-pct"), /font-size:20px;font-weight:700;/);
  assert.ok(contrast("#1c1a18", "#b8923f") >= 4.5, `ink on the gold: ${contrast("#1c1a18", "#b8923f").toFixed(2)}`);
  assert.ok(contrast("#1c1a18", "#ffffff") >= 4.5, "ink on white, under the pointer");
  assert.ok(contrast("#5b4a5c", "#ffffff") >= 4.5, "the No on white");
  assert.ok(contrast("#ffffff", "#df88b7") < 4.5, "control: white words on the pink would not read, the instrument can tell");
  assert.match(css, /\.gift-tab:focus-visible \.gift-tab-chip \{ outline:2px solid #1c1a18;outline-offset:2px; \}/, "the keyboard's ring in ink, seen on the pink");
  const sizes = [...strip(css).matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 2, "control: the sizes were read");
  assert.deepEqual(sizes.filter((n) => n < 16), [], "nothing under 16px");
  assert.doesNotMatch(css, /sand|cream|beige|ivory|green|#f5f0e8|#faf7f2/i);
  assert.match(rule(".welcome-decline", index), /font-size:16px;letter-spacing:\.06em;color:#5b4a5c;/, "the window's No, in the window's own sheet");
  assert.match(rule(".welcome-decline", index), /min-height:44px;/, "room for a finger");
});

test("the tab's place: the left end of the top ribbon, on every screen, so it is never over the art, the cart, the medallion or the bottom bar; over the ribbon, under the cart drawer and every window", () => {
  const t = rule(".gift-tab");
  assert.match(t, /position:fixed;z-index:202;top:0;left:var\(--sidebar\);height:var\(--marquee\);/);
  assert.match(index, /\.marquee-wrap \{ position:fixed;top:0;left:var\(--sidebar\);right:0;height:var\(--marquee\);[^}]*z-index:201;/, "the ribbon: the same top, the same left, the same height");
  const z = Number(/z-index:(\d+)/.exec(t)[1]);
  const zOf = (sel) => Number(new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{[^}]*?z-index:(\\d+)`).exec(index)?.[1]);
  const over = { ".modal-bg": zOf(".modal-bg"), ".cart-drawer": zOf(".cart-drawer"), ".cart-overlay": zOf(".cart-overlay") };
  for (const [sel, n] of Object.entries(over)) { assert.ok(Number.isFinite(n), `${sel}: its z-index was read`); assert.ok(z < n, `${sel} (${n}) is over the tab (${z})`); }
  assert.ok(z > zOf(".marquee-wrap"), "over the ribbon");
  assert.ok(Number.isFinite(zOf(".marquee-wrap")), "control: the ribbon's z-index was read");
  // Nothing moves it anywhere else, on any screen: no other place, no lifted page end.
  assert.doesNotMatch(strip(css), /bottom:|right:|\.content|\.mobile-bottom-nav/, "never down by the bottom bar, never at the right end");
  const phone = strip(css).match(/@media \(max-width:900px\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.ok(phone.includes(".gift-tab-chip"), "control: the phone's rules were read");
  assert.doesNotMatch(phone, /position|top:|left:/, "a phone: the same place");
  assert.match(index, /\.marquee-social \{\s*display:flex;[^}]*position:absolute;top:0;right:0;/, "the phone's social icons hold the ribbon's right end");
  assert.match(css, /^html\[data-motion="off"\] \.gift-tab \{ animation:none; \} html\[data-motion="off"\] \.gift-tab-chip \{ transition:none; \}$/m, "Animations off: still");
});

// ── the codes: one per person ──────────────────────────────────
// The Leads table as the server reads and writes it, and nothing else.
function leadsDb(leads = []) {
  const tables = { Leads: leads.map((l) => ({ ...l })), Settings: [{ id: 1, couponDiscount: 15 }] };
  let nextId = 100;
  const from = (table) => {
    const tests = []; let op = "select", payload = null, lim = null, single = false;
    const b = {
      select() { return b; }, insert(p) { op = "insert"; payload = p; return b; }, update(p) { op = "update"; payload = p; return b; },
      eq(k, v) { tests.push((r) => String(r[k]) === String(v)); return b; }, limit(n) { lim = n; return b; }, maybeSingle() { single = true; return b; },
      then(ok, bad) {
        return Promise.resolve().then(() => {
          const rows = tables[table];
          if (op === "insert") { rows.push(...[].concat(payload).map((r) => ({ id: nextId++, ...r }))); return { data: null, error: null }; }
          const hit = rows.filter((r) => tests.every((t) => t(r)));
          if (op === "update") { hit.forEach((r) => Object.assign(r, payload)); return { data: null, error: null }; }
          const out = hit.slice(0, lim ?? undefined);
          return { data: single ? out[0] ?? null : out, error: null };
        }).then(ok, bad);
      },
    };
    return b;
  };
  return { from, tables };
}

test("the welcome codes: one per email, made for that person; the same email gets its own code back; nobody else can use it; never one for all", async () => {
  const db = leadsDb();
  const ana = await leadCoupon(db, ANA, "welcome-popup");
  const bo = await leadCoupon(db, BO, "welcome-popup");
  assert.match(ana.code, /^FK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.notEqual(ana.code, bo.code, "two people, two codes");
  assert.equal(ana.made && bo.made, true);
  assert.deepEqual(db.tables.Leads.map((l) => [l.email, l.coupon_code]), [[ANA, ana.code], [BO, bo.code]], "each saved on its own person's row");
  const again = await leadCoupon(db, ANA, "welcome-popup");
  assert.equal(again.code, ana.code, "the same person again: their own code, not a new one");
  assert.equal(again.made, false);
  assert.equal(db.tables.Leads.length, 2, "and no second row");
  // Checking out: the code is theirs alone.
  assert.equal((await opCoupon(db, { code: ana.code, email: ANA })).status, "valid", "control: Ana's code, Ana's email");
  assert.equal((await opCoupon(db, { code: ana.code, email: BO })).status, "wrong-email", "Ana's code typed by Bo: refused");
  assert.equal((await opCoupon(db, { code: "FK-AAAA-AAAA", email: ANA })).status, "invalid", "a made-up code: refused");
  // Two rows that ever shared one code: it works for neither, so a code can never serve two people.
  const twice = leadsDb([{ id: 1, email: ANA, coupon_code: "FK-SAME-CODE", coupon_used: false }, { id: 2, email: BO, coupon_code: "FK-SAME-CODE", coupon_used: false }]);
  for (const who of [ANA, BO]) assert.equal((await opCoupon(twice, { code: "FK-SAME-CODE", email: who })).status, "invalid", who);
  // Made at random from 32 letters and digits, 8 places (about 1.1 trillion): 2,000 in a row, all different.
  const many = new Set(Array.from({ length: 2000 }, () => newCouponCode()));
  assert.equal(many.size, 2000);
  // No code written into the shop for everyone.
  for (const f of ["api/_lib/storeOps.js", "api/_lib/couponMail.js", "src/components/WelcomeModal.jsx", "src/components/GiftTab.jsx", "src/lib/welcomeGift.js"]) {
    assert.doesNotMatch(read(f), /["'`]FK-[A-Z0-9]{4}-[A-Z0-9]{4}["'`]|WELCOME15|WELCOME-?\d+/, f);
  }
  assert.match('const c = "FK-ABCD-EF23";', /["'`]FK-[A-Z0-9]{4}-[A-Z0-9]{4}["'`]/, "control: the scan sees a code written in");
});
