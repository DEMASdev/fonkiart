// What the site says when something couldn't be asked (no internet, the shop out of reach): that, never
// "incorrect", "not found", "expired", "nothing here" or "sent". And one press is one request: the Enter
// key held down used to send everything twice. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, quiet, read, settle } from "./parts/screen.js";

const NO_NET = () => { throw new TypeError("Failed to fetch"); };
const status = (n, message = `Store ${n}`) => () => { throw Object.assign(new Error(message), { status: n }); };
const CANT = "We couldn't check that just now. Please check your internet and try again.";
const real = async () => ({ "../lib/useOnce": await part("src/lib/useOnce.js"), "../lib/a11y": await part("src/lib/a11y.js") });
const again = async () => ({ "../components/LoadAgain": await part("src/components/LoadAgain.jsx") });
const input = (props) => ({ type: "input", props });

// ── one press, one request ──────────────────────────────────────
test("useOnce: a second press while the first is being answered does nothing; after it, it works again, also after a failure", async () => {
  const { useOnce } = await part("src/lib/useOnce.js", { react: { useRef: (v) => ({ current: v }) } });
  const go = useOnce();
  let n = 0, done;
  const first = go(() => { n += 1; return new Promise((ok) => { done = ok; }); });
  await go(() => { n += 1; }); await go(() => { n += 1; });
  assert.equal(n, 1);
  done("answer");
  assert.equal(await first, "answer");
  await assert.rejects(go(() => { n += 1; throw new Error("no"); }));
  await go(() => { n += 1; });
  assert.equal(n, 3);
});

test("Track My Order: Enter held down asks once; the same words for every email; out of reach is said", async () => {
  await quiet(async () => {
    const asked = [];
    let answer;
    const Track = await component("src/components/TrackOrderModal.jsx", { ...(await real()), "../lib/store": { storeCall: (...a) => { asked.push(a); return answer(); } }, "../lib/orderStatus": await load("src/lib/orderStatus.js") });
    const screen = draw(Track, { onClose() {} });
    const box = () => screen.find((n) => n.props.type === "email")[0];
    screen.type(box(), "ana@example.com");
    let say; answer = () => new Promise((ok) => { say = ok; });
    for (let i = 0; i < 4; i++) box().props.onKeyDown({ key: "Enter" });
    assert.equal(asked.length, 1, "once");
    say({ sent: true }); await settle();
    // Andy, 2026-12-01 ("fix yes of course !"): the orders go to the email, never onto the screen, and the
    // words are the same whether that email has orders or not.
    assert.match(screen.text(), /If there are orders for ana@example\.com ?, they're on their way to that inbox now\./, `control: the shop's own words (${screen.text()})`);
    assert.doesNotMatch(screen.text(), /No orders found|Pending|Paid|Shipped|\$/, "nothing about any order");
    answer = NO_NET;
    box().props.onKeyDown({ key: "Enter" }); await settle();
    assert.match(screen.text(), /We couldn't send that just now\. Please try again\./);
    assert.doesNotMatch(screen.text(), /on their way/);
  });
});

// ── signing in ──────────────────────────────────────────────────
async function account({ supabase = {}, admin = async () => false, store = async () => ({ ok: false }), props = {} } = {}) {
  const asked = [];
  const auth = {
    signInWithPassword: async () => ({ error: { status: 400, message: "Invalid login credentials" } }), signUp: async () => ({ data: {}, error: null }),
    verifyOtp: async () => ({ error: null }), resend: async () => ({ error: null }), ...supabase,
  };
  const Modal = await component("src/components/BuyerAuthModal.jsx", {
    ...(await real()), "../lib/supabase": { supabase: { auth } }, "../lib/adminAuth": { adminLogin: admin, requestAdminReset: async () => { throw new TypeError("Failed to fetch"); } },
    "../lib/store": { storeCall: async (...a) => { asked.push(a); return store(...a); } },
    "./PasswordInput": { default: input }, "./PasswordRules": { default: () => null }, "../lib/pwRules": { pwRulesMet: () => true },
  });
  const screen = draw(Modal, { onClose() {}, onAdminLogin() {}, onClientLogin() {}, ...props });
  const fields = () => screen.find((n) => n.type === "input");
  return { screen, fields, asked };
}
test("Sign In: 'incorrect' only when every place a password is kept said so; out of reach, that is said", async () => {
  await quiet(async () => {
    const signIn = async (over, email = "ana@example.com") => {
      const { screen, fields } = await account(over);
      screen.type(fields()[0], email); screen.type(fields()[1], "pw");
      await screen.press("Sign In →"); await settle();
      return screen.text();
    };
    assert.match(await signIn(), /That email and password don't match\. Please try again, or choose “Forgot password\?”\./, "control: it was asked, and it isn't the password");
    for (const [why, over, email] of [
      ["the sign-in server can't be reached", { supabase: { signInWithPassword: async () => ({ error: { message: "Failed to fetch", status: 0 } }) } }],
      ["...or is down", { supabase: { signInWithPassword: async () => ({ error: { message: "x", status: 503 } }) } }],
      ["...or throws", { supabase: { signInWithPassword: NO_NET } }],
      ["the shop's own passwords can't be reached", { store: NO_NET }], ["...or are down", { store: status(500) }],
      ["the Admin password can't be checked", { admin: async () => null }, "fonkiart@gmail.com"],
    ]) {
      const said = await signIn(over, email);
      assert.ok(said.includes(CANT), `${why}: ${said}`);
      assert.doesNotMatch(said, /Incorrect/, why);
    }
    assert.match(await signIn({ store: status(400, "Invalid email") }), /That email and password don't match\. Please try again, or choose “Forgot password\?”\./, "an email the shop won't look up isn't a customer's");
  });
});
test("Forgot password, for a customer and for Admin: 'on its way' only when it was asked", async () => {
  await quiet(async () => {
    for (const [email, store, want] of [["ana@example.com", async () => ({ ok: true }), /✓ If that email has an account, a reset link is on its way/], ["ana@example.com", NO_NET, CANT], ["ana@example.com", status(500), CANT], ["ana@example.com", status(429, "Please wait a minute."), /Please wait a minute\./], ["fonkiart@gmail.com", undefined, CANT]]) {
      const { screen, fields } = await account({ store });
      screen.type(fields()[0], email);
      await screen.press("Forgot password?"); await settle();
      if (want instanceof RegExp) assert.match(screen.text(), want); else assert.ok(screen.text().includes(want), screen.text());
      if (want === CANT) assert.doesNotMatch(screen.text(), /on its way|Reset link sent|Failed to fetch/);
    }
  });
});
test("Create Account, the code and 'Resend code': each says what really happened", async () => {
  await quiet(async () => {
    const make = async (supabase, props) => {
      const a = await account({ supabase, props });
      a.screen.press("Create one free");
      const [name, email, pw, pw2] = a.fields();
      a.screen.type(name, "Ana Test"); a.screen.type(email, "Ana@Example.com"); a.screen.type(pw, "Aa1!aaaa"); a.screen.type(pw2, "Aa1!aaaa");
      await a.screen.press("Create Account →"); await settle();
      return a;
    };
    const failed = await make({ signUp: async () => ({ error: { status: 0, message: "Failed to fetch" } }) });
    assert.match(failed.screen.text(), /We couldn't create your account just now\. Please check your internet and try again\./);
    assert.match((await make({ signUp: async () => ({ error: { status: 422, message: "Password is too weak" } }) })).screen.text(), /Password is too weak/, "control: their own words when they refuse");

    for (const [answer, want] of [[{ status: 403, message: "x" }, /Invalid or expired code\. Check your email and try again\./], [{ status: 0, message: "x" }, new RegExp(CANT.slice(0, 35))], [{ status: 500, message: "x" }, new RegExp(CANT.slice(0, 35))]]) {
      const a = await make({ verifyOtp: async () => ({ error: answer }) });
      a.screen.type(a.fields()[0], "123456");
      await a.screen.press("Verify My Account →"); await settle();
      assert.match(a.screen.text(), want);
    }
    let sends = 0;
    const a = await make({ resend: async () => { sends += 1; return { error: sends === 1 ? { message: "rate" } : null }; } });
    await a.screen.press("Resend code"); await settle();
    assert.deepEqual(a.screen.alerts(), ["We couldn't send a new code just now. Please try again in a minute."]);
    assert.equal(a.screen.has("✓ Sent!"), false);
    const { setTimeout: later } = globalThis;
    globalThis.setTimeout = (fn, ms) => (ms === 4000 ? 0 : later(fn, ms));
    try { await a.screen.press("Resend code"); await settle(); } finally { globalThis.setTimeout = later; }
    assert.deepEqual([a.screen.alerts(), a.screen.has("✓ Sent!")], [[], true], "control: sent");
  });
});
test("the Admin password: true, false, or null when it couldn't be asked; the page says which", async () => {
  const fetchWas = globalThis.fetch;
  try {
    const kept = [];
    const { adminLogin } = await part("src/lib/adminAuth.js", { "./keep.js": { keep: { set: (...a) => kept.push(a), get: () => null, remove() {} } } });
    const answer = (n, body) => { globalThis.fetch = async () => ({ ok: n < 400, status: n, json: async () => body }); };
    answer(200, { ok: true, token: "t" }); assert.equal(await adminLogin("pw"), true);
    assert.deepEqual(kept, [["fonkiart-admin-authed", "t"]]);
    answer(401, { ok: false }); assert.equal(await adminLogin("pw"), false);
    answer(429, {}); assert.equal(await adminLogin("pw"), false);
    answer(500, {}); assert.equal(await adminLogin("pw"), null);
    globalThis.fetch = NO_NET; assert.equal(await adminLogin("pw"), null);
  } finally { globalThis.fetch = fetchWas; }
  assert.match(read("src/admin/AdminPage.jsx"), /else setErr\(ok === null \? "We couldn't check the password just now\. Please check your internet and try again\." : "Incorrect password"\);/);
});
test("a new password: out of reach is said in words, not the browser's 'Failed to fetch'; the server's own reason stays; Enter held down saves once", async () => {
  const Modal = await component("src/components/NewPasswordModal.jsx", { ...(await real()), "./PasswordInput": { default: input }, "./PasswordRules": { default: () => null }, "../lib/pwRules": { pwRulesMet: () => true } });
  for (const [fail, want] of [[NO_NET, "We couldn't save it just now. Please check your internet and try again."], [status(500), "We couldn't save it just now. Please check your internet and try again."], [status(400, "That link has expired."), "That link has expired."]]) {
    let n = 0;
    const screen = draw(Modal, { title: "T", subtitle: "S", submitLabel: "Save", onDone() {}, onClose() {}, onSubmit: async () => { n += 1; await null; fail(); } });
    for (const f of screen.find((x) => x.type === "input")) screen.type(f, "Aa1!aaaa");
    const second = screen.find((x) => x.type === "input")[1];
    for (let i = 0; i < 3; i++) second.props.onKeyDown({ key: "Enter" });
    await settle();
    assert.equal(n, 1);
    assert.ok(screen.text().includes(want), screen.text());
    assert.doesNotMatch(screen.text(), /Failed to fetch|Store 500/);
  }
});

// ── the Collectors Room's request ───────────────────────────────
test("Collectors Login: the link is said sent as soon as it is, and the shop's own note of it is tried again if it didn't go", async () => {
  await quiet(async () => {
    const { setTimeout: later } = globalThis;
    const waits = [];
    globalThis.setTimeout = (fn, ms, ...a) => (ms === 4000 ? (waits.push(fn), 0) : later(fn, ms, ...a));
    try {
      const notes = [];
      let note = () => new Promise(() => {}); // the note never answers
      const Auth = await component("src/components/AuthModal.jsx", { ...(await real()), "../lib/supabase": { supabase: { auth: { signInWithOtp: async () => ({ error: null }) } } }, "../lib/store": { storeCall: (...a) => { notes.push(a); return note(); } }, "./Pic": { default: () => null } });
      const ask = async () => {
        const screen = draw(Auth, { onClose() {} });
        screen.type(screen.find((n) => n.props.type === "email")[0], "ana@example.com");
        await screen.press("Send Request →"); await settle();
        return screen.text();
      };
      assert.match(await ask(), /✓ Request sent!/, "not held up by the note");
      assert.deepEqual(notes, [["collectors", { email: "ana@example.com", source: "collectors-request" }]]);
      assert.equal(waits.length, 0);
      notes.length = 0; note = async () => NO_NET();
      assert.match(await ask(), /✓ Request sent!/);
      assert.equal(waits.length, 1, "tried again a little later");
      await waits.shift()(); await settle();
      assert.deepEqual([notes.length, waits.length], [2, 0], "once more, and no further");
    } finally { globalThis.setTimeout = later; }
  });
});
test("Collectors Login: a link that couldn't be sent is never said sent, and nothing is noted", async () => {
  await quiet(async () => {
    const notes = [];
    const Auth = await component("src/components/AuthModal.jsx", { ...(await real()), "../lib/supabase": { supabase: { auth: { signInWithOtp: NO_NET } } }, "../lib/store": { storeCall: async (...a) => { notes.push(a); } }, "./Pic": { default: () => null } });
    const screen = draw(Auth, { onClose() {} });
    const box = screen.find((n) => n.props.type === "email")[0];
    screen.type(box, "ana@example.com");
    await screen.press("Send Request →"); await settle();
    assert.match(screen.text(), /We couldn't send the link just now\. Please try again\./);
    assert.doesNotMatch(screen.text(), /Request sent/);
    assert.deepEqual(notes, []);
  });
});

// ── pages that load something ───────────────────────────────────
const tryAgain = async (screen, answer, after) => {
  assert.match(screen.alerts()[0] || "", /^We couldn't load .* just now\. Please check your internet and try again\. ?Try Again$/, screen.text());
  answer();
  screen.press("Try Again"); await settle();
  assert.match(screen.text(), after);
  assert.deepEqual(screen.alerts(), []);
};
test("My Account: orders that couldn't be loaded are said so with Try Again, never 'No orders yet'", async () => {
  await quiet(async () => {
    let answer = NO_NET;
    const Page = await component("src/pages/BuyerDashboard.jsx", { ...(await again()), "../lib/shopEmail": await load("src/lib/shopEmail.js"), "../lib/store": { storeCall: async () => answer() }, "../lib/orderStatus": await load("src/lib/orderStatus.js") });
    const open = async () => { const s = draw(Page, { user: { email: "ana@example.com", user_metadata: {} }, onLogout() {}, onBack() {} }); await settle(); return s; };
    const screen = await open();
    assert.doesNotMatch(screen.text(), /No orders yet/i);
    await tryAgain(screen, () => { answer = () => ({ orders: [{ id: 1, item_title: "Ocean", amount: 950, status: "paid", created_at: "2026-11-01T12:00:00Z" }] }); }, /Ocean/);
    answer = () => ({ orders: [] });
    assert.match((await open()).text(), /No orders yet/i, "control: the shop's own word");
  });
});
test("the Collectors Room: the same for My Collection", async () => {
  await quiet(async () => {
    let answer = NO_NET;
    const Page = await component("src/pages/CollectorsRoomPage.jsx", { ...(await again()), "../lib/store": { storeCall: async () => answer() }, "../components/CheckoutModal": { default: () => null }, "../utils/hover": { mouseHover: () => ({}) }, "../components/Pic": { default: () => null } });
    const open = async () => {
      const s = draw(Page, { user: { email: "ana@example.com" }, artworks: [], settings: {}, onLogout() {}, onBack() {}, isAdmin: false, onAdminEnter() {} });
      await settle();
      const tab = s.find((n) => n.type === "button" && /Collection/i.test(s.text(n)) && !/Room/.test(s.text(n))).at(-1);
      tab.props.onClick(); await settle();
      return s;
    };
    const screen = await open();
    assert.doesNotMatch(screen.text(), /No purchases yet/i);
    await tryAgain(screen, () => { answer = () => ({ orders: [] }); }, /No purchases yet/i);
  });
});
test("a conversation's link and an invoice's link: 'invalid or expired' only when the shop said so", async () => {
  await quiet(async () => {
    let answer = NO_NET;
    globalThis.window = globalThis.window || {};
    const doc = globalThis.document;
    globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: "visible", hidden: false };
    const intervals = globalThis.setInterval;
    globalThis.setInterval = () => 0;
    try {
      const Page = await component("src/pages/ThreadPage.jsx", { ...(await again()), "../lib/store": { storeCall: async () => answer() }, "../components/ThreadBubble": { default: () => null }, "../components/Pic": { default: () => null } });
      const open = async () => { const s = draw(Page, { token: "t", artworks: [] }); await settle(); return s; };
      for (const no of [NO_NET, status(500), status(503)]) {
        answer = no;
        const screen = await open();
        assert.doesNotMatch(screen.text(), /invalid|expired/i);
        await tryAgain(screen, () => { answer = () => ({ id: 1, name: "Ana", messages: [] }); }, /Hi Ana , here is everything/);
        screen.close();
      }
      answer = status(404);
      assert.match((await open()).text(), /invalid|expired/i, "control: the shop's own word");
    } finally { globalThis.document = doc; globalThis.setInterval = intervals; }
  });
  const inv = read("src/pages/InvoicePage.jsx");
  assert.match(inv, /if \(e\.status === 404 \|\| e\.status === 400\) setNotFound\(true\);\s*else \{ console\.warn\("Invoice:", e\); setUnread\(true\); \}/);
  assert.match(inv, /if \(unread && !order\) return shell\(\s*<div className="invoice-card">\s*<LoadAgain what="your invoice"/);
  assert.ok(inv.indexOf("if (unread && !order)") < inv.indexOf("if (notFound) return shell("), "asked first");
});
