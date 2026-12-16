// 12-08, 7:47 to 7:49pm: every Admin save Andy made was refused with 401 ("Admin login required"), two
// minutes after he had signed in. His new category "Minis" showed in the menu as if saved, the form could
// only say "try again" (which could never work), and earlier a piece had been saved with the menu's own
// placeholder "__new__" as its category. Two causes were possible and the log could not tell them apart:
//  (a) a sign-in that had ended (or an old copy of it) was sent, with no way back in on the page;
//  (b) the server quietly SWITCHED its signing secret: a database hiccup whose words mention the "schema
//      cache" (PGRST002) was read as "no password table", so ADMIN_PASSWORD signed instead: every token
//      handed out was refused, and the old env password signed in again.
// Both are closed here, and every refusal now logs why. Every test but the ones marked "control" fails on
// 1081a97 (MEASURED). FAKE data, fake keys and fake passwords only: nothing here reaches the real shop.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, quiet, read, settle } from "./parts/screen.js";

const STORED_SECRET = "stored-signing-secret-for-tests-only";
const ENV_PASSWORD = "env-password-for-tests-only";
const ENV = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: ["sb", "secret", "madeupfortests"].join("_"), ADMIN_PASSWORD: ENV_PASSWORD, VITE_SUPABASE_URL: undefined };

// The real handlers, on the real supabase-js client, talking to a pretend Supabase: `admin_auth()` says
// what reading the password row answers. What they log is caught, to check the reason (and that no token
// or secret is in it).
async function server(admin_auth, fn) {
  const { hashPassword } = await load("api/_lib/adminSecret.js");
  const row = { id: 1, password_hash: hashPassword("stored-password-for-tests"), token_secret: STORED_SECRET };
  const keepEnv = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  const put = (vals) => { for (const [k, v] of Object.entries(vals)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  const keepFetch = globalThis.fetch;
  const logs = [];
  const keepLog = { warn: console.warn, error: console.error, log: console.log };
  globalThis.fetch = async (url) => {
    const path = new URL(String(url)).pathname;
    if (path !== "/rest/v1/admin_auth") return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    const [status, body] = admin_auth(row);
    // supabase-js asks again after a 503 (3 times, waiting as long as Retry-After says): 0 here, so the test is quick.
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "retry-after": "0" } });
  };
  for (const k of Object.keys(keepLog)) console[k] = (...a) => logs.push(a.map(String).join(" "));
  put(ENV);
  try {
    const call = async (file, req) => {
      const res = { code: null, body: null, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; } };
      await (await load(file)).default({ method: "POST", headers: {}, body: {}, query: {}, ...req }, res);
      return res;
    };
    return await fn({ call, logs });
  } finally {
    globalThis.fetch = keepFetch;
    Object.assign(console, keepLog);
    put(keepEnv);
  }
}
const HEALTHY = (row) => [200, row];
const SCHEMA_CACHE = () => [503, { code: "PGRST002", details: null, hint: null, message: "Could not query the database for the schema cache. Retrying." }];
const NO_TABLE = () => [404, { code: "PGRST205", details: null, hint: null, message: "Could not find the table 'public.admin_auth' in the schema cache" }];
const bearer = (t) => ({ authorization: `Bearer ${t}` });

test("api/admin.js: a database hiccup about the 'schema cache' is 'try again in a minute' (503), never a switch to the env password", async () => {
  const { issueAdminToken } = await load("api/_lib/adminToken.js");
  const mine = issueAdminToken(STORED_SECRET), envSigned = issueAdminToken(ENV_PASSWORD);
  await server(SCHEMA_CACHE, async ({ call }) => {
    const a = await call("api/admin.js", { headers: bearer(mine), body: { kind: "no-such-kind" } });
    assert.deepEqual([a.code, a.body], [503, { error: { message: "Admin login unavailable, try again in a minute" } }], "her own sign-in: told to wait, not signed out (1081a97: 401)");
    const b = await call("api/admin.js", { headers: bearer(envSigned), body: { kind: "no-such-kind" } });
    assert.equal(b.code, 503, "a token signed with the OLD env password is never let in (1081a97: let in)");
    const c = await call("api/admin-login.js", { body: { password: ENV_PASSWORD } });
    assert.equal(c.code, 500, "and the old env password does not sign in (1081a97: it did)");
    assert.equal(c.body.token, undefined);
  });
});

test("control: with the row read, her token works and an env-signed one is refused; with no table at all, the env password still applies", async () => {
  const { issueAdminToken } = await load("api/_lib/adminToken.js");
  await server(HEALTHY, async ({ call }) => {
    const ok = await call("api/admin.js", { headers: bearer(issueAdminToken(STORED_SECRET)), body: { kind: "no-such-kind" } });
    assert.deepEqual([ok.code, ok.body], [400, { error: { message: "Unknown request" } }], "past the sign-in check");
    assert.equal((await call("api/admin.js", { headers: bearer(issueAdminToken(ENV_PASSWORD)), body: { kind: "no-such-kind" } })).code, 401);
  });
  await server(NO_TABLE, async ({ call }) => {
    const ok = await call("api/admin.js", { headers: bearer(issueAdminToken(ENV_PASSWORD)), body: { kind: "no-such-kind" } });
    assert.equal(ok.code, 400, "the password table was never made: ADMIN_PASSWORD is the password, as before");
  });
});

test("every refusal logs ONE line saying why: no token, malformed, expired (how long ago), signed with another secret, and which secret; never the token or a secret", async () => {
  const { issueAdminToken } = await load("api/_lib/adminToken.js");
  const DAY = 24 * 3600 * 1000;
  const expired = issueAdminToken(STORED_SECRET, Date.now() - DAY - 7 * 60_000);
  const other = issueAdminToken("some-other-secret-for-tests");
  await server(HEALTHY, async ({ call, logs }) => {
    const cases = [[{}, /^admin: refused \(401\): no token sent · secret: stored · query$/],
      [bearer("not-a-token"), /^admin: refused \(401\): malformed token · secret: stored · query$/],
      [bearer(expired), /^admin: refused \(401\): expired 7 min ago \(signed 1447 min ago\) · secret: stored · query$/],
      [bearer(other), /^admin: refused \(401\): signature does not match: signed with another secret, or changed \(signed 0 min ago\) · secret: stored · query$/]];
    for (const [headers, line] of cases) {
      logs.length = 0;
      const r = await call("api/admin.js", { headers, body: { kind: "query", table: "Artworks" } });
      assert.deepEqual([r.code, r.body], [401, { error: { message: "Admin login required" } }], "what the browser hears is unchanged");
      assert.equal(logs.length, 1, `one line: ${logs.join(" | ")}`);
      assert.match(logs[0], line);
    }
    logs.length = 0;
    await call("api/admin-verify.js", { method: "GET", query: { token: other } });
    assert.match(logs.join("\n"), /^admin-verify: not valid: signature does not match.* · secret: stored$/);
    await call("api/admin-login.js", { body: { password: "a wrong password" } });
    assert.match(logs.at(-1), /^admin-login: wrong password · checked against: stored$/);
    const all = logs.join("\n");
    for (const secret of [STORED_SECRET, ENV_PASSWORD, other.split(".")[1], expired.split(".")[1], "a wrong password"]) assert.ok(!all.includes(secret), "no token, secret or password in the log");
  });
  await server(SCHEMA_CACHE, async ({ call, logs }) => {
    await call("api/admin.js", { headers: bearer(other), body: { kind: "query" } });
    assert.match(logs.join("\n"), /admin: admin_auth read: PGRST002 Could not query the database for the schema cache/, "a 503 says what the database answered, with its code");
  });
});

test("adminCredentials: only a missing TABLE (by its code) or an empty row means the env password; any other read error throws", async () => {
  const { adminCredentials, hashPassword, isMissingTable } = await load("api/_lib/adminSecret.js");
  const db = (answer) => ({ from: () => { const q = { select: () => q, eq: () => q, maybeSingle: async () => answer }; return q; } });
  const keep = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_PASSWORD = ENV_PASSWORD;
  try {
    for (const error of [{ code: "PGRST002", message: "Could not query the database for the schema cache. Retrying." },
      { code: "42703", message: "column admin_auth.x does not exist" }, { message: "relation does not exist" }, { code: "57014", message: "timeout" }]) {
      await assert.rejects(adminCredentials(db({ data: null, error })), /admin_auth read/, `${error.code}: throws, never the env password`);
      assert.equal(isMissingTable(error), false, `${error.code} is not "no table"`);
    }
    await assert.rejects(adminCredentials(db({ data: { id: 1, password_hash: hashPassword("x-pass-123") }, error: null })), /both be there/, "half a stored password: throws");
    await assert.rejects(adminCredentials(db({ data: { id: 1, token_secret: "s" }, error: null })), /both be there/);
    // control: the ways the env password rightly applies, and the stored one
    for (const error of [{ code: "PGRST205", message: "Could not find the table 'public.admin_auth' in the schema cache" }, { code: "42P01", message: 'relation "public.admin_auth" does not exist' }]) {
      const c = await adminCredentials(db({ data: null, error }));
      assert.deepEqual([c.secret, c.source, c.check(ENV_PASSWORD)], [ENV_PASSWORD, "env", true], error.code);
    }
    assert.equal((await adminCredentials(db({ data: { id: 1, reset_token_hash: "h" }, error: null }))).source, "env", "a reset asked for but never finished");
    const stored = await adminCredentials(db({ data: { id: 1, password_hash: hashPassword("x-pass-123"), token_secret: "s2" }, error: null }));
    assert.deepEqual([stored.secret, stored.source, stored.check("x-pass-123"), stored.check(ENV_PASSWORD)], ["s2", "stored", true, false]);
  } finally { if (keep === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = keep; }
});

test("a token signed with one secret is refused under another, and the reason says so (the log's instrument); under its own secret it is good", async () => {
  const { issueAdminToken, isValidAdminToken, adminTokenProblem } = await load("api/_lib/adminToken.js");
  const t = issueAdminToken("secret-A", 1_000_000);
  assert.equal(isValidAdminToken(t, "secret-B", 1_060_000), false);
  assert.match(adminTokenProblem(t, "secret-B", 1_060_000), /^signature does not match/);
  assert.equal(adminTokenProblem(t, "secret-A", 1_060_000), null);
  assert.equal(isValidAdminToken(t, "secret-A", 1_060_000), true);
});

// ── the browser ──────────────────────────────────────────────────────────────────────────────

// This browser's keep (src/lib/keep.js), as a plain map.
const fakeKeep = (start = {}) => { const m = new Map(Object.entries(start)); return { m, keep: { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, String(v)), remove: (k) => m.delete(k) } }; };
const TOKEN = "fonkiart-admin-authed";
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

// Admin's own modules, ONE copy each, all standing on `keep`, as in the shop.
async function adminModules(keep) {
  const auth = await part("src/lib/adminAuth.js", { "./keep.js": { keep } });
  const db = await part("src/lib/adminDb.js", { "./supabase": { supabase: { storage: { from: () => ({}) } } }, "./adminAuth": auth, "./adminQuery": await load("src/lib/adminQuery.js") });
  return { auth, db };
}

test("src/lib/adminDb.js: a 401 says the sign-in ended (signedOut) and tells the Admin page; signed in again meanwhile, it asks once more with the new sign-in", async () => {
  const { keep } = fakeKeep({ [TOKEN]: "old-token" });
  const { auth, db } = await adminModules(keep);
  const keepFetch = globalThis.fetch;
  const sent = [];
  let heard = 0;
  const stop = auth.onAdminSignInEnded?.(() => { heard += 1; });
  try {
    globalThis.fetch = async (url, o) => { sent.push(o.headers.Authorization); return json(401, { error: { message: "Admin login required" } }); };
    const r = await db.adminDb.from("Artworks").update({ title: "x" }).eq("id", 1);
    assert.equal(r.error?.signedOut, true, "the error says why");
    assert.match(r.error.message, /Admin sign-in ended/);
    assert.equal(heard, 1, "the Admin page is told");
    await assert.rejects(db.adminAction("carts-left"), (e) => e.signedOut === true, "an action's error says it too");
    sent.length = 0; heard = 0;
    globalThis.fetch = async (url, o) => {
      sent.push(o.headers.Authorization);
      if (sent.length === 1) { keep.set(TOKEN, "new-token"); return json(401, {}); } // signed in again while this one was on its way
      return json(200, { data: null, error: null });
    };
    const again = await db.adminDb.from("Artworks").update({ title: "x" }).eq("id", 1);
    assert.equal(again.error, null);
    assert.deepEqual(sent, ["Bearer old-token", "Bearer new-token"]);
    assert.equal(heard, 0, "nothing ended: nobody is asked to sign in");
    // control: any other refusal is passed on as before, with no sign-in box
    sent.length = 0;
    globalThis.fetch = async () => json(503, { error: { message: "Admin login unavailable, try again in a minute" } });
    const busy = await db.adminDb.from("Artworks").update({ title: "x" }).eq("id", 1);
    assert.deepEqual(busy.error, { message: "Admin login unavailable, try again in a minute" });
    assert.equal(heard, 0);
  } finally { globalThis.fetch = keepFetch; stop?.(); }
});

test("control: a successful sign-in replaces an older copy kept for this tab, so the NEW token is the one sent", async () => {
  const keepLs = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const keepFetch = globalThis.fetch;
  const store = new Map();
  let full = true; // the browser won't keep anything at first: the token is held for this tab
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error("QuotaExceededError"); store.set(k, v); }, removeItem: (k) => store.delete(k) } });
  try {
    const { keep } = await load("src/lib/keep.js");
    const auth = await part("src/lib/adminAuth.js", { "./keep.js": { keep } });
    globalThis.fetch = async () => json(200, { ok: true, token: "first-token" });
    assert.equal(await auth.adminLogin("pw"), true);
    assert.equal(auth.adminTokenValue(), "first-token");
    full = false;
    store.set(TOKEN, "some-older-token");
    globalThis.fetch = async () => json(200, { ok: true, token: "second-token" });
    assert.equal(await auth.adminLogin("pw"), true);
    assert.equal(auth.adminTokenValue(), "second-token", "the held copy is gone; the new one is sent");
  } finally {
    globalThis.fetch = keepFetch;
    if (keepLs) Object.defineProperty(globalThis, "localStorage", keepLs); else delete globalThis.localStorage;
  }
});

test("adminVerify: a hiccup (a 503, an answer that isn't JSON) keeps her sign-in; only an OK answer saying valid: false removes it", async () => {
  const keepFetch = globalThis.fetch;
  const ask = async (answer) => {
    const { m, keep } = fakeKeep({ [TOKEN]: "kept-token" });
    const auth = await part("src/lib/adminAuth.js", { "./keep.js": { keep } });
    globalThis.fetch = async () => answer;
    return [await auth.adminVerify(), m.get(TOKEN) ?? null];
  };
  const notJson = (status) => ({ ok: status >= 200 && status < 300, status, json: async () => { throw new SyntaxError("Unexpected token '<'"); } });
  try {
    assert.deepEqual(await ask(json(503, { valid: false })), [false, "kept-token"], "the server's 'try again in a minute' keeps it (bcb7038: removed)");
    assert.deepEqual(await ask(notJson(502)), [false, "kept-token"], "a gateway page that isn't JSON keeps it (bcb7038: removed)");
    assert.deepEqual(await ask(notJson(200)), [false, "kept-token"], "an OK answer that isn't JSON says nothing about it either (bcb7038: removed)");
    // control: what the server really says about the token, as before
    assert.deepEqual(await ask(json(200, { valid: false })), [false, null], "expired, forged or from an old password: removed");
    assert.deepEqual(await ask(json(200, { valid: true })), [true, "kept-token"]);
  } finally { globalThis.fetch = keepFetch; }
});

// The Admin page, as the shop draws it, with Artworks -> Edit open on a piece: the real AdminPage,
// sign-in box, ItemForm and adminDb; only the server is pretend. `server(url, options)` answers.
const PIECE = { id: 7, title: "Wild hibiscus flower", category: "Paintings", images: ["https://db.example/h.jpg"], image: "https://db.example/h.jpg", description: "", medium: "", dimensions: "", price: "450", salePrice: "" };
async function adminScreen(answer) {
  const { m, keep } = fakeKeep({ [TOKEN]: "old-token" });
  const { auth, db } = await adminModules(keep);
  const hover = { mouseHover: () => ({}) };
  const nothing = { default: () => null };
  const Form = await component("src/admin/ItemForm.jsx", { "../lib/useOnce": await part("src/lib/useOnce.js"), "../lib/adminDb": db, "../utils/hover": hover, "../components/Pic": nothing });
  const PasswordInput = await component("src/components/PasswordInput.jsx", { "lucide-react": { Eye: () => null, EyeOff: () => null } });
  const given = { "../lib/adminAuth": auth, "../lib/keep": { keep }, "../components/PasswordInput": { default: PasswordInput }, "../utils/hover": hover };
  if (read("src/admin/AdminPage.jsx").includes('from "./SignInAgain"')) given["./SignInAgain"] = { default: await component("src/admin/SignInAgain.jsx", given) };
  let items = [PIECE];
  // As App.jsx saves an edit: through Admin's database, and the piece changes once it is saved.
  const editArtwork = async (id, entry) => { const { error } = await db.adminDb.from("Artworks").update(entry).eq("id", id); if (error) throw error; items = items.map(i => (i.id === id ? { ...i, ...entry } : i)); };
  const Panel = (p) => ({ type: Form, props: { data: { ...p.data, items }, updateData: p.updateData, addArtwork: p.addArtwork, editArtwork: p.editArtwork, editItem: PIECE, setEditItem() {} } });
  const Page = await component("src/admin/AdminPage.jsx", { ...given, "./AdminPanel": { default: Panel } });
  const sent = [];
  const keepFetch = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    sent.push([String(url).replace(/\?.*/, ""), o.headers?.Authorization, o.body]);
    return answer(String(url), o, m);
  };
  const screen = draw(Page, { data: { items, settings: {}, categories: ["Paintings", "Prints"] }, updateData: async () => {}, addArtwork: async () => {}, editArtwork,
    deleteArtwork: async () => {}, patchArtwork: async () => {}, loadArtworks() {}, onBack() {}, autoAuth: true, onAutoAuthUsed() {}, onViewRoom() {}, tab: "art", setTab() {} });
  await settle();
  return { screen, sent, m, done: () => { screen.close(); globalThis.fetch = keepFetch; } };
}
const titleBox = (screen, v) => screen.find((x) => x.type === "input" && x.props.value === v)[0];
const saveButton = (screen) => screen.find((x) => x.type === "button" && /btn-p/.test(x.props.className || "") && /Save changes|✓ Saved/.test(screen.text(x)))[0];

test("Admin: a save refused because her sign-in ended says so where she is, with a password box; signed in again, Save works with everything she typed", async () => {
  const { screen, sent, m, done } = await adminScreen((url, o, kept) => {
    if (url.startsWith("/api/admin-verify")) return json(200, { valid: true });
    if (url === "/api/admin-login") return JSON.parse(o.body).password === "right-password-for-tests" ? json(200, { ok: true, token: "new-token" }) : json(401, { ok: false, error: "Incorrect password" });
    if (url === "/api/admin") return o.headers.Authorization === "Bearer new-token" ? json(200, { data: null, error: null }) : json(401, { error: { message: "Admin login required" } });
    throw new Error(`no answer for ${url} (${kept.size})`);
  });
  try {
    await quiet(async () => {
      screen.type(titleBox(screen, "Wild hibiscus flower"), "Wild hibiscus flower, red"); await settle();
      await saveButton(screen).props.onClick(); await settle();
    });
    assert.equal(titleBox(screen, "Wild hibiscus flower, red")?.props.value, "Wild hibiscus flower, red", "what she typed is still in the box");
    const said = screen.text();
    assert.match(said, /Your Admin sign-in has ended\. Sign in again here — everything you typed stays\./, "the box says it, over the page (1081a97: nothing)");
    assert.match(said, /That wasn't saved: your Admin sign-in has ended\. Sign in again in the box on the screen, then press Save changes\. Everything you typed is still here\./, "the Save bar says why, never just 'try again'");
    assert.doesNotMatch(said, /please try again/);
    const dialog = screen.find((x) => x.props.role === "alertdialog")[0];
    assert.ok(dialog, "an in-page box, not a browser pop-up");
    const pw = screen.find((x) => x.type === "input" && x.props.id === "admin-again-pw")[0];
    assert.equal(pw.props.type, "password");
    screen.type(pw, "a-wrong-password"); await settle();
    await screen.press("Sign in"); await settle();
    assert.match(screen.text(), /That password isn't right\. Please try again\./);
    screen.type(screen.find((x) => x.type === "input" && x.props.id === "admin-again-pw")[0], "right-password-for-tests"); await settle();
    await screen.press("Sign in"); await settle();
    assert.equal(screen.find((x) => x.props.role === "alertdialog").length, 0, "signed in: the box goes");
    assert.equal(m.get(TOKEN), "new-token", "the new sign-in is kept");
    assert.equal(titleBox(screen, "Wild hibiscus flower, red")?.props.value, "Wild hibiscus flower, red", "and her typing is still there");
    await quiet(async () => { await saveButton(screen).props.onClick(); await settle(); });
    assert.match(screen.text(), /✓ Saved\. “Wild hibiscus flower, red” is in Paintings\./);
    const saves = sent.filter(([u]) => u === "/api/admin");
    assert.deepEqual(saves.map(([, a]) => a), ["Bearer old-token", "Bearer new-token"], "the save went again with the NEW sign-in");
    assert.equal(JSON.parse(saves[1][2]).chain[0].a[0].title, "Wild hibiscus flower, red");
    assert.equal(sent.filter(([u]) => u === "/api/admin-verify").length, 1, "checked once, as Admin opened: nothing reloaded");
  } finally { done(); }
});

test("'Not now' closes the box and keeps Admin open; the next refused save brings it back", async () => {
  const { screen, done } = await adminScreen((url) => (url.startsWith("/api/admin-verify") ? json(200, { valid: true }) : json(401, { error: { message: "Admin login required" } })));
  try {
    await quiet(async () => {
      screen.type(titleBox(screen, "Wild hibiscus flower"), "Wild hibiscus"); await settle();
      await saveButton(screen).props.onClick(); await settle();
    });
    assert.equal(screen.find((x) => x.props.role === "alertdialog").length, 1);
    await screen.press("Not now"); await settle();
    assert.equal(screen.find((x) => x.props.role === "alertdialog").length, 0);
    assert.ok(titleBox(screen, "Wild hibiscus"), "still editing, typing kept");
    await quiet(async () => { await saveButton(screen).props.onClick(); await settle(); });
    assert.equal(screen.find((x) => x.props.role === "alertdialog").length, 1, "asked again");
  } finally { done(); }
});

// ── the new category, and "__new__" ──────────────────────────────────────────────────────────

// updateData exactly as App.jsx has it (lifted from the file, not copied), on a pretend shop.
function liftedUpdateData() {
  const app = read("src/App.jsx");
  const start = app.indexOf("  const updateData = async (patch) => {");
  assert.ok(start > 0, "App.jsx has updateData");
  const end = app.indexOf("\n  };\n", start);
  const body = app.slice(start, end + 5);
  return new Function("data", "setData", "saveData", "shop", `${body}\nreturn updateData;`);
}

test("App.jsx updateData: a refused category save changes nothing on the screen or in this browser's copy; a saved one still shows", async () => {
  const make = liftedUpdateData();
  const shown = [], cached = [];
  const refused = make({ categories: ["Paintings"], settings: {} }, (d) => shown.push(d), async (d) => { cached.push(d); }, { save: async () => { throw { message: "Admin sign-in ended: sign in again in the box on the screen", signedOut: true }; } });
  await assert.rejects(refused({ categories: ["Paintings", "Minis"] }), (e) => e.signedOut === true);
  assert.deepEqual(shown, [], "the menu never shows Minis (1081a97: it did)");
  assert.deepEqual(cached, [], "and this browser does not keep it either");
  const saved = [];
  const ok = make({ categories: ["Paintings"], settings: {} }, (d) => shown.push(d), async (d) => { cached.push(d); }, { save: async (...a) => { saved.push(a); } });
  await ok({ categories: ["Paintings", "Minis"] });
  assert.deepEqual(saved, [[{}, ["Paintings", "Minis"]]]);
  assert.deepEqual(shown.map((d) => d.categories), [["Paintings", "Minis"]]);
  assert.equal(cached.length, 1);
});

// The form by itself, on a shop whose list changes the way App.jsx does it.
async function form({ editItem = PIECE, refuse = null } = {}) {
  const Form = await component("src/admin/ItemForm.jsx", { "../lib/useOnce": await part("src/lib/useOnce.js"), "../lib/adminDb": { adminDb: null }, "../utils/hover": { mouseHover: () => ({}) }, "../components/Pic": { default: () => null } });
  let data = { categories: ["Paintings", "Prints"], settings: {}, items: [editItem] };
  const edited = [];
  let screen;
  const updateData = liftedUpdateData()(data, (d) => { data = d; screen.give({ data }); }, async () => {}, { save: async () => { if (refuse) throw refuse; } });
  screen = draw(Form, { data, updateData, addArtwork: async () => {}, editArtwork: async (id, entry) => { edited.push(entry); }, editItem, setEditItem() {} });
  await settle();
  return { screen, edited };
}
const categoryMenu = (screen) => screen.find((x) => x.type === "select")[0];
const options = (screen) => screen.find((x) => x.type === "option", categoryMenu(screen)).map((o) => o.props.value);

test("New Category refused: it is NOT in the menu, the piece keeps its category, and the words say why", async () => {
  const { screen } = await form({ refuse: { message: "Admin sign-in ended: sign in again in the box on the screen", signedOut: true } });
  categoryMenu(screen).props.onChange({ target: { value: "__new__" } }); await settle();
  screen.type(screen.find((x) => x.type === "input" && x.props.placeholder === "Category name…")[0], "Minis"); await settle();
  await quiet(async () => { await screen.press("Add"); await settle(); });
  assert.deepEqual(options(screen), ["Paintings", "Prints", "__new__"], "no Minis in the menu (1081a97: Minis showed as if saved)");
  assert.equal(categoryMenu(screen).props.value, "__new__", "still on New Category, the name still typed");
  assert.match(screen.text(), /The new category wasn't saved: your Admin sign-in has ended\. Sign in again in the box on the screen, then press Add\./);
});

test("Save waits while '＋ New Category…' is picked and no name is typed: greyed, and the bar says what to do; it never saves '__new__'", async () => {
  const { screen, edited } = await form();
  categoryMenu(screen).props.onChange({ target: { value: "__new__" } }); await settle();
  const button = saveButton(screen);
  assert.equal(button.props.disabled, true, "Save changes is greyed (1081a97: ready)");
  assert.ok(screen.alerts().includes("⚠ Type the new category's name (it is added when you save), or pick one from the Category list."), screen.alerts().join(" | "));
  await quiet(async () => { await button.props.onClick(); await settle(); }); // Enter, or "Save and go" asking it anyway
  assert.deepEqual(edited, [], "nothing saved, and never with \"__new__\"");
  // control: once a real category is picked, Save is ready again and saves it
  categoryMenu(screen).props.onChange({ target: { value: "Prints" } }); await settle();
  assert.equal(saveButton(screen).props.disabled, false);
  await quiet(async () => { await saveButton(screen).props.onClick(); await settle(); });
  assert.equal(edited.length, 1);
  assert.equal(edited[0].category, "Prints");
});

test("a piece already saved with '__new__' as its category opens asking for a real one, and is saved only with one", async () => {
  const { screen, edited } = await form({ editItem: { ...PIECE, category: "__new__" } });
  assert.ok(screen.alerts().some((a) => a.startsWith("⚠ Type the new category's name")), "says it as it opens");
  screen.type(titleBox(screen, "Wild hibiscus flower"), "Wild hibiscus flower!"); await settle();
  assert.equal(saveButton(screen).props.disabled, true);
  categoryMenu(screen).props.onChange({ target: { value: "Paintings" } }); await settle();
  await quiet(async () => { await saveButton(screen).props.onClick(); await settle(); });
  assert.deepEqual(edited.map((e) => e.category), ["Paintings"]);
});

test("control: a New Category that saves is added to the menu and picked, as before", async () => {
  const { screen } = await form();
  categoryMenu(screen).props.onChange({ target: { value: "__new__" } }); await settle();
  screen.type(screen.find((x) => x.type === "input" && x.props.placeholder === "Category name…")[0], "Minis"); await settle();
  await screen.press("Add"); await settle();
  assert.deepEqual(options(screen), ["Paintings", "Prints", "Minis", "__new__"]);
  assert.equal(categoryMenu(screen).props.value, "Minis");
});

test("Admin -> Settings: a save refused for the sign-in says so; any other failure still says what it said before", async () => {
  const { SETTINGS_UNREAD } = await load("src/lib/shopSettings.js");
  const Form = await component("src/admin/SettingsForm.jsx", { "../constants": { NAV_ITEMS: [] }, "./CardStatus": { default: () => null }, "./CollectionCovers": { default: () => null }, "./SeasonsSettings": { default: () => null }, "./PayOnSwitch": { default: () => null }, "./PayPalSettings": { default: () => null }, "./CollectionPins": { default: () => null }, "./LookVotes": { default: () => null }, "./ShipsFrom": { default: () => null }, "./InstagramShop": { default: () => null }, "./TelegramSettings": { default: () => null }, "./AiReaderSettings": { default: () => null }, "../lib/shopSettings": { SETTINGS_UNREAD } });
  const say = (thrown) => quiet(async () => {
    const screen = draw(Form, { data: { settings: {}, categories: [] }, updateData: async () => { throw thrown; } });
    await screen.press("Save All Settings"); await settle();
    const t = screen.text(); screen.close(); return t;
  });
  assert.match(await say({ message: "Admin sign-in ended: sign in again in the box on the screen", signedOut: true }), /Not saved: your Admin sign-in has ended\. Sign in again in the box on the screen, then press Save All Settings\. Everything you typed is still here\./);
  assert.match(await say(new Error("denied")), /Error saving settings\. Please try again\./);
});

test("the sign-in box: Admin's sizes (16px), over the 'not saved yet' question, existing colours only", () => {
  const css = read("src/index.css");
  const has = (line, why) => assert.ok(css.includes(line), `src/index.css: ${why || line}`); // (not the whole file in a failure)
  has("\n.admin-again-bg { z-index:960; }", "the box sits above .art-leave-bg (950)");
  has("\n.art-leave-bg { position:fixed;inset:0;z-index:950;");
  has("\n.admin-again :where(button, input), .admin-again .fld label, .admin-again .fld input { font-family:inherit;font-size:16px; }");
  has("\n.admin-again .btn-p { min-height:44px;font-size:16px;background:#b0528a;");
  const box = read("src/admin/SignInAgain.jsx");
  assert.doesNotMatch(box, /window\.(alert|confirm|prompt)|\balert\(|confirm\(|prompt\(/, "no browser pop-ups");
  assert.doesNotMatch(box, /fontSize:\s*"?(1[0-5]|\d)\b/, "nothing under 16px");
});
