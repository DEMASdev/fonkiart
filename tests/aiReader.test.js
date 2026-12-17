// The handwriting reader (Andy, 2026-12-16, 291a: "build it for handwritten notes only. Screenshots and typed text stay
// on the free reader"). Anthropic is never called here: every answer below is made up, and the key is a marker that is
// not shaped like any real key. FAKE data only: an invented collector, an invented note.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, part, draw, settle, load, read, addressBox } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { addressBits, nothing } from "./parts/adminScreens.js";

const KEY = ["AIKEYHEAD", "made", "up", "for", "tests", "AIKEYTAIL"].join("-");
const IMG = Buffer.from("an invented handwritten note, made small, for the tests").toString("base64");
// What this device's free reader made of the note: unsure of the house number, the state and a 4-digit ZIP.
const HARD = { text: "Owen Fitzgerald\n\n40 Maple Ave\nEvanston, IL 0201", doubts: ["40", "IL", "0201"] };
// What Claude "read": the street whole, the ZIP with a slip it says it is unsure of.
const READ = { first: "Owen", last: "Fitzgerald", email: "", phone: "", street: "640 Maple Ave", city: "Evanston", state: "IL", zip: "60210", country: "", unsure: ["zip"], lines: ["Owen Fitzgerald", "640 Maple Ave", "Evanston, IL 60210"] };
const USAGE = { input_tokens: 2650, output_tokens: 180 };
const message = (text, extra = {}) => ({ id: "msg_made_up", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text }], usage: USAGE, ...extra });
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const anthropic = (answer = () => reply(message(JSON.stringify(READ)))) => {
  const asked = [];
  return { asked, fetchImpl: async (url, init) => { asked.push({ url: String(url), init }); return answer(); } };
};
const server = () => load("api/_lib/aiReader.js");
// Everything written to the console while fn runs.
async function logsOf(fn) {
  const said = [], keep = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) { keep[k] = console[k]; console[k] = (...a) => said.push(a.map(String).join(" ")); }
  try { await fn(); } finally { Object.assign(console, keep); }
  return said.join("\n");
}
const neverLogged = (logs) => {
  for (const secret of [IMG, KEY, "Owen", "Fitzgerald", "Maple", "Evanston"]) assert.ok(!logs.includes(secret), `never logged: ${secret.slice(0, 12)}`);
};

// ── The server's side (api/_lib/aiReader.js) ──
test("no key: the reader is off, says only that, and nothing is sent", async () => {
  const s = await server();
  const a = anthropic();
  assert.deepEqual(s.aiStatus({ env: {} }), { on: false });
  assert.deepEqual(s.aiStatus({ env: { ANTHROPIC_API_KEY: "  " } }), { on: false });
  assert.deepEqual(await s.aiRead({ image: IMG, media: "image/jpeg" }, { env: {}, fetchImpl: a.fetchImpl }), { ok: false, why: "off" });
  assert.equal(a.asked.length, 0);
  assert.deepEqual(s.aiStatus({ env: { ANTHROPIC_API_KEY: KEY } }), { on: true }, "on or off only, never the key");
});

test("a photo goes once to Claude Haiku 5.5, small and plain, and what it read comes back checked, with its cost", async () => {
  const s = await server();
  const a = anthropic();
  let got;
  const logs = await logsOf(async () => { got = await s.aiRead({ image: IMG, media: "image/jpeg" }, { env: { ANTHROPIC_API_KEY: KEY }, fetchImpl: a.fetchImpl }); });
  assert.equal(a.asked.length, 1);
  const [{ url, init }] = a.asked;
  assert.equal(url, "https://api.anthropic.com/v1/messages");
  assert.equal(init.method, "POST");
  assert.equal(init.headers["x-api-key"], KEY);
  assert.equal(init.headers["anthropic-version"], "2026-10-21");
  const body = JSON.parse(init.body);
  assert.equal(body.model, "claude-haiku-5-5");
  assert.ok(body.max_tokens <= 1024, "a small answer");
  assert.deepEqual(body.thinking, { type: "disabled" });
  assert.equal(body.output_config.effort, "low");
  assert.equal(body.output_config.format.type, "json_schema");
  assert.ok(!("temperature" in body) && !("top_p" in body) && !("top_k" in body));
  assert.deepEqual(body.messages[0].content[0], { type: "image", source: { type: "base64", media_type: "image/jpeg", data: IMG } });
  assert.match(body.system, /Never guess/);
  assert.equal(got.ok, true);
  assert.equal(got.fields.street, "640 Maple Ave");
  assert.deepEqual(got.unsure, ["zip"]);
  assert.deepEqual(got.tokens, { in: 2650, out: 180 });
  assert.equal(got.cost, (2650 * 0.1 + 180 * 0.5) / 1e6);
  assert.ok(!JSON.stringify(got).includes(KEY), "the key never comes back");
  neverLogged(logs);
});

test("any failure is calm: late, unreachable, a refusal, a cut-off or odd answer, a bad picture; never the picture or its words in the log", async () => {
  const s = await server();
  const env = { ANTHROPIC_API_KEY: KEY };
  const late = Object.assign(new Error("late"), { name: "TimeoutError" });
  const cases = [
    ["late", () => { throw late; }],
    ["failed", () => { throw new Error("offline"); }],
    ["failed", () => reply({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, 529)],
    ["refused", () => reply(message("", { stop_reason: "refusal" }))],
    ["unclear", () => reply(message(JSON.stringify(READ).slice(0, 40), { stop_reason: "max_tokens" }))],
    ["unclear", () => reply(message("Owen Fitzgerald, 640 Maple Ave"))],
    ["unclear", () => reply(message(JSON.stringify({ ...READ, street: 640 })))],
  ];
  const logs = await logsOf(async () => {
    for (const [why, answer] of cases) {
      const a = anthropic(answer);
      assert.deepEqual(await s.aiRead({ image: IMG, media: "image/jpeg" }, { env, fetchImpl: a.fetchImpl }), { ok: false, why }, why);
    }
    for (const body of [{}, { image: IMG, media: "image/gif" }, { image: "not base64!", media: "image/jpeg" }, { image: "A".repeat(s.MAX_IMAGE_CHARS + 4), media: "image/jpeg" }]) {
      const a = anthropic();
      assert.deepEqual(await s.aiRead(body, { env, fetchImpl: a.fetchImpl }), { ok: false, why: "picture" });
      assert.equal(a.asked.length, 0, "a bad picture is never sent");
    }
  });
  neverLogged(logs);
  assert.match(logs, /Anthropic answered 529 \(overloaded_error\)/, "why it failed, and only that");
  for (const f of ["api/_lib/aiReader.js", "src/lib/aiReader.js"]) assert.doesNotMatch(read(f), /console\.log/, f);
  for (const line of read("api/_lib/aiReader.js").split("\n").filter((l) => /console\./.test(l))) assert.doesNotMatch(line, /\b(image|text|fields|lines|body|got)\b/, line);
});

test("api/admin.js: the reader is Admin's only; without the login nothing goes to Anthropic, with it on or off and never the key", async () => {
  const { issueAdminToken } = await import("../api/_lib/adminToken.js");
  const handler = (await import("../api/admin.js")).default;
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: ["sb", "secret", "madeupfortests"].join("_"), ADMIN_PASSWORD: "test-only-admin-password", VITE_SUPABASE_URL: undefined, ANTHROPIC_API_KEY: undefined };
  const keepEnv = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const put = (vals) => { for (const [k, v] of Object.entries(vals)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  const keepFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    if (String(url).includes("anthropic.com")) return new Response(JSON.stringify(message(JSON.stringify(READ))), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table 'public.admin_auth' in the schema cache" }), { status: 404, headers: { "content-type": "application/json" } });
  };
  put(env);
  try {
    const call = async (authorization, body) => {
      const res = { code: null, body: null, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; } };
      await handler({ method: "POST", headers: authorization ? { authorization } : {}, body }, res);
      return res;
    };
    process.env.ANTHROPIC_API_KEY = KEY;
    for (const auth of [null, "Bearer nope", `Bearer ${issueAdminToken("some other password")}`]) {
      for (const kind of ["ai-read", "ai-status"]) {
        const res = await call(auth, { kind, image: IMG, media: "image/jpeg" });
        assert.deepEqual([res.code, res.body], [401, { error: { message: "Admin login required" } }], `${kind} ${auth}`);
      }
    }
    assert.ok(!asked.some((u) => u.includes("anthropic.com")), "nothing sent without the login");
    const admin = `Bearer ${issueAdminToken(env.ADMIN_PASSWORD)}`;
    const on = await call(admin, { kind: "ai-status" });
    assert.deepEqual([on.code, on.body], [200, { on: true }]);
    const readIt = await call(admin, { kind: "ai-read", image: IMG, media: "image/jpeg" });
    assert.equal(readIt.code, 200);
    assert.equal(readIt.body.fields.city, "Evanston");
    assert.ok(!JSON.stringify([on.body, readIt.body]).includes(KEY));
    delete process.env.ANTHROPIC_API_KEY;
    assert.deepEqual((await call(admin, { kind: "ai-status" })).body, { on: false }, "no key: off, quietly");
    assert.deepEqual((await call(admin, { kind: "ai-read", image: IMG, media: "image/jpeg" })).body, { ok: false, why: "off" });
  } finally {
    globalThis.fetch = keepFetch;
    put(keepEnv);
  }
});

// ── Admin's side (src/lib/aiReader.js): which pictures go, at what size and cost ──
test("the picture is made small for it: 1568 px at most, and its tokens counted as Anthropic counts them", async () => {
  const { aiPlan, AI_EDGE } = await load("src/lib/picturePrep.js");
  assert.equal(AI_EDGE, 1568);
  const phone = aiPlan({ width: 4032, height: 3024 });
  assert.deepEqual([phone.width, phone.height, phone.tokens], [1568, 1176, 56 * 42]);
  const small = aiPlan({ width: 800, height: 600 });
  assert.deepEqual([small.width, small.height, small.tokens], [800, 600, 29 * 22], "a small one is never made larger");
});

async function aiModule(adminAction, shrunk = { data: IMG, media: "image/jpeg", width: 1568, height: 1176, tokens: 2352 }) {
  return part("src/lib/aiReader.js", {
    "./adminDb": { adminAction },
    "./pasteContact": await load("src/lib/pasteContact.js"),
    "./usStates": await load("src/lib/usStates.js"),
    "./pictureText": { shrinkPicture: async () => shrunk },
  });
}
// The server as Admin's browser meets it: the real api/_lib/aiReader.js, on a made-up Anthropic.
async function madeUpServer({ key = KEY, answer } = {}) {
  const s = await server();
  const a = anthropic(answer);
  const kinds = [];
  const env = key ? { ANTHROPIC_API_KEY: key } : {};
  const adminAction = async (kind, payload) => {
    kinds.push(kind);
    if (kind === "ai-status") return s.aiStatus({ env });
    if (kind === "ai-read") return s.aiRead(payload, { env, fetchImpl: a.fetchImpl });
    return { ok: true };
  };
  return { adminAction, kinds, sent: a.asked };
}

test("only a photo the free reader is unsure of goes out; a screenshot or a clean photo never does", async () => {
  const file = new File([new Uint8Array([255, 216, 255])], "note.jpg", { type: "image/jpeg" });
  const srv = await madeUpServer();
  const ai = await aiModule(srv.adminAction);
  assert.equal(await ai.smarterRead(file, { ...HARD, photo: false }), null, "a screenshot stays on the free reader");
  assert.equal(await ai.smarterRead(file, { text: "Mara Quinn\n12 Lindon Rd\nAustin, TX 78705", doubts: [], photo: true }), null, "a photo read cleanly stays too");
  assert.deepEqual(srv.kinds, [], "not even asked whether the reader is on");
  let sent = 0;
  const got = await ai.smarterRead(file, { ...HARD, photo: true }, { onSend: () => sent++ });
  assert.equal(sent, 1);
  assert.deepEqual(srv.kinds, ["ai-status", "ai-read"]);
  assert.deepEqual(got.ai.fields, { first: "Owen", last: "Fitzgerald", street: "640 Maple Ave", city: "Evanston", state: "IL", zip: "60210", country: "USA" }, "nothing invented: no email, no phone");
  assert.ok(got.ai.unsure.includes("zip"));
  assert.equal(got.ai.text, "Owen Fitzgerald\n640 Maple Ave\nEvanston, IL 60210");
  assert.equal(ai.costWords(got.ai.cost), "about 1/28 of a cent");
  // Off (no key): the free reader's result stands, and the photo goes nowhere.
  const off = await madeUpServer({ key: "" });
  const quiet = await aiModule(off.adminAction);
  assert.equal(await quiet.smarterRead(file, { ...HARD, photo: true }), null);
  assert.deepEqual([off.kinds, off.sent.length], [["ai-status"], 0]);
  // A failure: one calm line, nothing more.
  const down = await madeUpServer({ answer: () => reply({ type: "error", error: { type: "overloaded_error" } }, 529) });
  const calm = await aiModule(down.adminAction);
  let failed;
  await logsOf(async () => { failed = await calm.smarterRead(file, { ...HARD, photo: true }); });
  assert.deepEqual(failed, { failed: calm.CALM });
});

test("its cost in plain words, and its four facts: what, why, how much, up to how much, with no cap made up", async () => {
  const ai = await aiModule(async () => ({}));
  assert.equal(ai.costWords(0.000355), "about 1/28 of a cent");
  assert.equal(ai.costWords(0.01), "about 1 cent");
  assert.equal(ai.costWords(0.02), "about 2 cents");
  assert.equal(ai.costWords(0), "a fraction of a cent");
  const facts = ai.aiFacts(0.000355);
  assert.deepEqual(facts.map(([k]) => k), ["What", "Why", "How much", "Up to how much"]);
  const all = facts.map(([, v]) => v).join(" ");
  assert.match(all, /Claude, Anthropic's AI/);
  assert.match(all, /this picture cost \$0\.0003\d, about 1\/28 of a cent/);
  assert.match(all, /DEMAS sets a monthly spending limit/);
  assert.doesNotMatch(all, /\$\d+(\.\d+)?\s*(a|per)\s*month|up to \$/i, "the limit is DEMAS's own, never a figure of ours");
});

// ── The real job: Clients -> From a picture -> a handwritten note ──
async function clients({ srv, picture = { ...HARD, photo: true }, find }) {
  const ai = await aiModule(srv.adminAction);
  const db = fakeAdminDb({ Clients: [], Orders: [] });
  const useOnce = await part("src/lib/useOnce.js");
  const Tab = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits({ readPicture: async () => picture, ai })),
    "../components/AddressBox": await addressBox(find),
    "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) },
    "../components/PasswordInput": nothing, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const screen = draw(Tab);
  await settle();
  screen.find((n) => n.props["aria-label"] === "From a picture")[0].props.onClick(); await settle();
  const dialog = screen.find((n) => n.props.role === "dialog")[0];
  const input = screen.find((n) => n.type === "input" && n.props.type === "file" && !n.props.capture, dialog)[0];
  input.props.onChange({ target: { files: [new File([new Uint8Array([255, 216, 255])], "note.jpg", { type: "image/jpeg" })], value: "C:\\fakepath\\note.jpg" } });
  for (let i = 0; i < 6; i++) await settle();
  const box = (ph) => screen.find((n) => n.type === "input" && n.props.placeholder === ph)[0];
  return { screen, db, box };
}
const CHECK = { found: [{ street: "640 Maple Ave", city: "Evanston", state: "IL", zip: "60201", country: "USA" }], from: "census" };

test("Clients: a hard handwritten note is read by Claude; the boxes fill, marked; one quiet line with its cost and a ?; the address is still checked; Save keeps it", async () => {
  const { CHECK_WAIT_MS } = await load("src/lib/addressMatch.js");
  const srv = await madeUpServer();
  const checked = [];
  const find = { findAddresses: async (parts, mode) => { checked.push({ parts: { ...parts }, mode }); return CHECK; } };
  let t;
  const logs = await logsOf(async () => { t = await clients({ srv, find }); });
  const { screen, db, box } = t;
  assert.deepEqual(srv.kinds, ["ai-status", "ai-read"]);
  assert.equal(srv.sent.length, 1, "the photo went once");
  assert.equal(box("e.g. Jane Smith").props.value, "Owen Fitzgerald");
  assert.equal(box("e.g. 123 Main St").props.value, "640 Maple Ave");
  assert.equal(box("e.g. Miami").props.value, "Evanston");
  assert.equal(box("e.g. 33101").props.value, "60210");
  assert.equal(box("e.g. jane@email.com").props.value, "", "nothing invented");
  assert.match(screen.text(), /Read by Claude, Anthropic's AI: about 1\/28 of a cent\./);
  assert.match(screen.text(), /Hardest to read[^.]*ZIP/);
  const pink = screen.find((n) => typeof n.props.className === "string" && n.props.className.split(" ").includes("is-guessed"));
  assert.ok(pink.length >= 4, `filled boxes are marked until touched (${pink.length})`);
  screen.find((n) => n.props["aria-label"] === "About the handwriting reader")[0].props.onClick({}); await settle();
  const note = screen.text(screen.find((n) => n.props.role === "note")[0]);
  for (const k of ["What:", "Why:", "How much:", "Up to how much:"]) assert.ok(note.includes(k), k);
  // The address box checks what Claude read, as it checks any address filled in from elsewhere.
  await new Promise((r) => setTimeout(r, CHECK_WAIT_MS + 60)); await settle();
  assert.ok(checked.some((c) => c.mode === "check" && c.parts.street === "640 Maple Ave" && c.parts.zip === "60210"), JSON.stringify(checked));
  assert.match(screen.text(), /Did you mean: 640 Maple Ave, Evanston, IL 60201\?/);
  await screen.press("Save Client"); await settle();
  const [c] = db.rows.Clients;
  assert.deepEqual([c.name, c.address, c.city, c.state, c.country], ["Owen Fitzgerald", "640 Maple Ave", "Evanston", "IL", "USA"]);
  neverLogged(logs);
  screen.close();
});

test("Clients: with the reader off, or failing, the free reader's result stands, with no fee line, and nothing breaks", async () => {
  const find = { findAddresses: async () => ({ found: [] }) };
  const off = await madeUpServer({ key: "" });
  const a = await clients({ srv: off, find });
  assert.equal(off.sent.length, 0);
  assert.equal(a.box("e.g. Jane Smith").props.value, "Owen Fitzgerald");
  assert.equal(a.box("e.g. 123 Main St").props.value, "40 Maple Ave", "the free reader's street");
  assert.doesNotMatch(a.screen.text(), /Read by Claude|couldn't help/);
  // The free reader's ZIP, "0201", is not a US ZIP: it waits at its box (tests/usZip.test.js) until it is fixed, as here.
  assert.match(a.screen.text(), /A US ZIP has 5 digits, e\.g\. 33036/);
  a.screen.type(a.box("e.g. 33101"), "60201");
  await a.screen.press("Save Client"); await settle();
  assert.equal(a.db.rows.Clients[0].name, "Owen Fitzgerald");
  a.screen.close();
  const down = await madeUpServer({ answer: () => { throw Object.assign(new Error("late"), { name: "TimeoutError" }); } });
  let b;
  const logs = await logsOf(async () => { b = await clients({ srv: down, find }); });
  assert.equal(b.box("e.g. 123 Main St").props.value, "40 Maple Ave");
  assert.match(b.screen.text(), /The handwriting reader couldn't help with this one just now, so the boxes hold what this device read\./);
  assert.doesNotMatch(b.screen.text(), /Read by Claude/);
  neverLogged(logs);
  b.screen.close();
  // A screenshot of the same words: read here only, whatever the reader's state.
  const on = await madeUpServer();
  const shot = await clients({ srv: on, find, picture: { ...HARD, photo: false } });
  assert.ok(!on.kinds.includes("ai-read") && on.sent.length === 0, "a screenshot never goes out");
  shot.screen.close();
});

// ── Admin -> Settings -> Handwriting reader ──
test("Settings: one honest line, on or off waiting for DEMAS's key, and its four facts one tap away", async () => {
  for (const [answer, says] of [[{ on: false }, "Handwriting reader: off, waiting for DEMAS's key"], [{ on: true }, "Handwriting reader: on"]]) {
    const asked = [];
    const adminAction = async (kind) => { asked.push(kind); return answer; };
    const Settings = await component("src/admin/AiReaderSettings.jsx", {
      "../lib/adminDb": { adminAction },
      "../lib/aiReader": await aiModule(adminAction),
      "./InfoTip": await part("src/admin/InfoTip.jsx"),
    });
    const screen = draw(Settings);
    await settle();
    assert.deepEqual(asked, ["ai-status"]);
    assert.ok(screen.text().includes(says), says);
    assert.match(screen.text(), /About 1\/30 of a cent a picture, only when it is used\./);
    screen.find((n) => n.props["aria-label"] === "About the handwriting reader")[0].props.onClick({}); await settle();
    assert.match(screen.text(screen.find((n) => n.props.role === "note")[0]), /Up to how much: DEMAS sets a monthly spending limit/);
    screen.close();
  }
  assert.match(read("src/admin/SettingsForm.jsx"), /\["aireader", "✍️ Handwriting reader"\]/);
});
