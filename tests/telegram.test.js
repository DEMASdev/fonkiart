// Telegram intake (Andy, 2026-12-16: "a way through whatsapp or telegram or whichever way to do so / only admin / for
// example i msg x number with structure / name / lastname / address / phone / email"). The shop's Telegram bot takes a
// collector's details from a paired Admin chat and leaves them in Orders and Clients as a draft to check and save.
//  1. The webhook: refused (401, nothing done) without Telegram's secret; calm "not connected yet" without the bot's key.
//  2. Only Admin, by pairing: a 6-digit code for 15 minutes, 5 tries, 3 chats at most; any other chat gets silence and
//     nothing of theirs is kept.
//  3. A paired chat's text: Andy's five lines, plus "Piece:" and "Price:" for the order; the bot says what it understood.
//  4. A picture: kept privately, read later in Admin's own browser; 10 MB at most.
//  5. Admin: "From Telegram (N)" opens the normal form filled in; Save or Discard deletes the draft; Cancel keeps it.
//  6. Settings -> Telegram: status, Connect with its code, Remove.
// FAKE everything: the bot's key, Telegram (never called), Storage, every person. Run: node --test tests/telegram.test.js
import { test, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, read, settle, quiet } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { addressBits, nothing, ordersTab as drawOrders } from "./parts/adminScreens.js";

// Every screen drawn here is closed after its test, passed or failed: the drafts list looks again every minute, and an
// open screen would keep the run from ever ending.
const open = [];
afterEach(() => { while (open.length) open.pop().close(); });
const kept = (s) => { open.push(s); return s; };
const ordersTab = async (...a) => { const o = await drawOrders(...a); kept(o.screen); return o; };

const TG = () => load("api/_lib/telegram.js");
const KEY = "made-up-test-key-not-real";
const SITE = "https://shop.example.test";
const NOW = new Date("2026-12-16T15:00:00Z");
const minutes = (n) => new Date(NOW.getTime() + n * 60_000);
const ANDY = { id: 5550001, type: "private", first_name: "Andy" };
const ALIANA = { id: 5550002, type: "private", first_name: "Aliana" };
const STRANGER = { id: 9990009, type: "private", first_name: "Someone", username: "someone" };
const FIVE = "Jane\nSmith\n12 Ocean Drive, Miami, FL 33139\n+1 305 555 0100\njane@example.com";

// Storage's private bucket, as systemNote.js uses it.
function fakeDb() {
  const files = {};
  const db = {
    files,
    storage: {
      async createBucket() { return { data: {}, error: null }; },
      from: () => ({
        async download(p) { return files[p] ? { data: files[p], error: null } : { data: null, error: { message: "Object not found", statusCode: "404" } }; },
        async upload(p, blob, { upsert } = {}) {
          if (!upsert && files[p]) return { data: null, error: { message: "The resource already exists", statusCode: "409" } };
          files[p] = blob; return { data: { path: p }, error: null };
        },
        async remove(paths) { for (const p of paths) delete files[p]; return { data: [], error: null }; },
        async list(dir, { limit = 100, offset = 0 } = {}) {
          const names = Object.keys(files).filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1)).sort();
          return { data: names.slice(offset, offset + limit).map((name) => ({ name })), error: null };
        },
        async createSignedUrl(p, seconds) {
          return files[p] ? { data: { signedUrl: `https://store.example.test/object/sign/system/${p}?token=made-up&for=${seconds}` }, error: null }
            : { data: null, error: { message: "Object not found", statusCode: "404" } };
        },
      }),
    },
  };
  db.note = async (p) => (files[p] ? JSON.parse(await files[p].text()) : null);
  db.names = () => Object.keys(files).sort();
  return db;
}

// Telegram's Bot API, never the real one: every call is written down.
function fakeTelegram({ pictures = {}, fail = {} } = {}) {
  const calls = [];
  return {
    calls,
    sent: () => calls.filter((c) => c.method === "sendMessage").map((c) => c.params.text),
    async call(method, params = {}) {
      calls.push({ method, params });
      if (fail[method]) throw Object.assign(new Error(`Telegram refused ${method}: made up`), fail[method]);
      if (method === "getMe") return { id: 1, is_bot: true, username: "fonkiart_test_bot" };
      if (method === "setWebhook" || method === "sendMessage") return true;
      if (method === "getFile") return { file_id: params.file_id, file_size: pictures[params.file_id]?.length, file_path: `photos/${params.file_id}.jpg` };
      throw new Error(`unexpected ${method}`);
    },
    async file(path) { calls.push({ method: "file", params: { path } }); return pictures[path.split("/").pop().replace(/\.\w+$/, "")]; },
  };
}

let ids = 100;
const msg = (chat, more) => ({ update_id: ++ids, message: { message_id: ++ids, date: 0, chat, from: { id: chat.id, first_name: chat.first_name }, ...more } });
const withKey = async (fn) => {
  const was = process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN = KEY;
  try { return await fn(); } finally { if (was === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = was; }
};
// Telegram calling the webhook: with the right secret unless told otherwise.
async function hook(db, tg, update, { secret, now = NOW } = {}) {
  const t = await TG();
  const headers = secret === null ? {} : { "x-telegram-bot-api-secret-token": secret ?? t.webhookSecret(KEY) };
  return t.opTelegram(db, { headers, body: update }, { api: tg, now, site: SITE });
}
async function pair(db, tg, chat = ANDY, now = NOW) {
  const t = await TG();
  const { code } = await t.adminTelegramConnect(db, {}, { api: tg, now, site: SITE });
  await hook(db, tg, msg(chat, { text: `/start ${code}` }), { now });
  return code;
}

// ── 1. the webhook's door ─────────────────────────────────────

test("no bot key yet: the webhook says 'not connected yet' calmly, calls nobody, keeps nothing; Settings says so; Connect explains", async () => {
  const t = await TG();
  const was = process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_BOT_TOKEN;
  try {
    const db = fakeDb(), tg = fakeTelegram();
    const out = await t.opTelegram(db, { headers: {}, body: msg(ANDY, { text: FIVE }) }, { api: tg, now: NOW, site: SITE });
    assert.deepEqual(out, { ok: true, connected: false, said: "Telegram is not connected yet." });
    assert.deepEqual(tg.calls, []); assert.deepEqual(db.names(), []);
    const st = await t.adminTelegram(db, {}, { api: tg });
    assert.equal(st.connected, false); assert.deepEqual(st.chats, []); assert.equal(st.waiting, 0);
    await assert.rejects(t.adminTelegramConnect(db, {}, { api: tg, now: NOW, site: SITE }), (e) => e.status === 409 && /not connected yet/.test(e.message));
    assert.deepEqual(tg.calls, [], "Telegram never asked");
  } finally { if (was !== undefined) process.env.TELEGRAM_BOT_TOKEN = was; }
});

test("with the key: a call without Telegram's secret, or with a wrong one, is refused (401) and does nothing", () => withKey(async () => {
  const t = await TG();
  const db = fakeDb(), tg = fakeTelegram();
  await pair(db, tg);
  const before = db.names(), calls = tg.calls.length;
  for (const secret of [null, "", "wrong", t.webhookSecret("another-key"), t.webhookSecret(KEY).slice(0, -1)]) {
    await assert.rejects(hook(db, tg, msg(ANDY, { text: FIVE }), { secret }), (e) => e.status === 401 && e.message === "Unauthorized", String(secret));
  }
  assert.deepEqual(db.names(), before, "nothing kept");
  assert.equal(tg.calls.length, calls, "no reply");
  // The secret: made from the key, Telegram's letters only, never the key itself.
  assert.match(t.webhookSecret(KEY), /^[a-f0-9]{64}$/);
  assert.ok(!t.webhookSecret(KEY).includes(KEY));
}));

test("the router: 'telegram' is a POST op of /api/store (no new function), and Admin's kinds sit behind the admin sign-in", async () => {
  const { STORE_OPS, GET_OPS } = await load("api/_lib/storeOps.js");
  assert.equal(typeof STORE_OPS.telegram, "function");
  assert.equal(GET_OPS.has("telegram"), false);
  const admin = read("api/admin.js");
  const gate = admin.indexOf('return res.status(401).json({ error: { message: "Admin login required" } });');
  assert.ok(gate > 0);
  for (const kind of ["telegram", "telegram-connect", "telegram-remove", "intake-list", "intake-picture", "intake-read", "intake-drop"]) {
    const at = admin.indexOf(`body.kind === "${kind}"`);
    assert.ok(at > gate, `${kind} is behind the admin sign-in`);
  }
  const code = read("api/_lib/telegram.js");
  assert.match(code, /process\.env\.TELEGRAM_BOT_TOKEN/, "the key comes from Vercel only");
  assert.doesNotMatch(code, /console\.\w+\([^)]*token/i, "the key is never logged");
});

test("Telegram's own error words never carry the key", async () => {
  const { telegramApi } = await TG();
  const api = telegramApi(KEY, { fetch: async () => ({ status: 401, json: async () => ({ ok: false, description: `Unauthorized for bot${KEY}` }) }) });
  await assert.rejects(api.call("getMe"), (e) => e.status === 401 && !e.message.includes(KEY) && /Telegram refused getMe/.test(e.message));
  const down = telegramApi(KEY, { fetch: async () => { throw new Error(`connect ECONNREFUSED https://api.telegram.org/bot${KEY}/getMe`); } });
  await assert.rejects(down.call("getMe"), (e) => !e.message.includes(KEY));
});

// ── 2. pairing: Admin only ────────────────────────────────────

test("Connect: the webhook is set with its secret, and a 6-digit code for 15 minutes; only its fingerprint is kept", () => withKey(async () => {
  const t = await TG();
  const db = fakeDb(), tg = fakeTelegram();
  const out = await t.adminTelegramConnect(db, {}, { api: tg, now: NOW, site: SITE });
  assert.match(out.code, /^\d{6}$/);
  assert.equal(out.bot, "fonkiart_test_bot");
  assert.equal(out.link, `https://t.me/fonkiart_test_bot?start=${out.code}`);
  assert.equal(out.until, minutes(15).toISOString());
  const hookCall = tg.calls.find((c) => c.method === "setWebhook");
  assert.deepEqual(hookCall.params, { url: `${SITE}/api/store?op=telegram`, secret_token: t.webhookSecret(KEY), allowed_updates: ["message"] });
  const note = await db.note("telegram.json");
  assert.equal(note.bot, "fonkiart_test_bot");
  assert.ok(!JSON.stringify(note).includes(out.code), "the code itself is not kept");
  assert.ok(!JSON.stringify(note).includes(KEY), "nor the key");
}));

test("'/start <code>' pairs that chat once; the code is spent; the bot says it is connected", () => withKey(async () => {
  const t = await TG();
  const db = fakeDb(), tg = fakeTelegram();
  const code = await pair(db, tg, ANDY);
  const note = await db.note("telegram.json");
  assert.deepEqual(note.chats.map((c) => [String(c.id), c.name]), [["5550001", "Andy"]]);
  assert.equal(note.code, null, "spent");
  assert.match(tg.sent().at(-1), /^Connected to FONKIART's Admin as @fonkiart_test_bot\./);
  assert.match(tg.sent().at(-1), /Jane\nSmith\n12 Ocean Drive, Miami, FL 33139/, "with the example to follow");
  // The same code from another chat: nothing.
  const sent = tg.sent().length;
  await hook(db, tg, msg(ALIANA, { text: `/start ${code}` }));
  assert.equal((await db.note("telegram.json")).chats.length, 1);
  assert.equal(tg.sent().length, sent, "silence");
  const st = await t.adminTelegram(db, {}, { api: tg });
  assert.deepEqual([st.connected, st.bot, st.chats.map((c) => c.name)], [true, "fonkiart_test_bot", ["Andy"]]);
}));

test("a wrong or a late code pairs nothing and gets no answer; five wrong tries spend the code", () => withKey(async () => {
  const t = await TG();
  const db = fakeDb(), tg = fakeTelegram();
  const { code } = await t.adminTelegramConnect(db, {}, { api: tg, now: NOW, site: SITE });
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
  await hook(db, tg, msg(STRANGER, { text: `/start ${wrong}` }));
  await hook(db, tg, msg(STRANGER, { text: "/start hello" }));
  await hook(db, tg, msg(ANDY, { text: `/start ${code}` }), { now: minutes(16) });
  assert.deepEqual((await db.note("telegram.json")).chats, []);
  assert.deepEqual(tg.sent(), [], "never an answer");
  // Five wrong tries in all: the right code no longer works.
  for (let i = 0; i < 4; i++) await hook(db, tg, msg(STRANGER, { text: `/start ${wrong}` }));
  await hook(db, tg, msg(ANDY, { text: `/start ${code}` }));
  assert.deepEqual((await db.note("telegram.json")).chats, [], "spent by the tries");
  assert.equal((await db.note("telegram.json")).code, null);
}));

test("a chat that isn't paired gets silence, and nothing of what it sends is kept (text, picture, a group)", () => withKey(async () => {
  const db = fakeDb(), tg = fakeTelegram({ pictures: { p1: new Uint8Array(500) } });
  await pair(db, tg, ANDY);
  const before = db.names(), sent = tg.sent().length;
  await hook(db, tg, msg(STRANGER, { text: FIVE }));
  await hook(db, tg, msg(STRANGER, { text: "/start" }));
  await hook(db, tg, msg(STRANGER, { photo: [{ file_id: "p1", file_size: 500, width: 90, height: 90 }] }));
  await hook(db, tg, msg({ ...ANDY, type: "group" }, { text: FIVE }), {});
  assert.deepEqual(db.names(), before);
  assert.equal(tg.sent().length, sent);
  assert.ok(!tg.calls.some((c) => c.method === "getFile"), "a stranger's picture is never fetched");
}));

test("three chats at most; Remove takes one off and it can pair again", () => withKey(async () => {
  const t = await TG();
  const db = fakeDb(), tg = fakeTelegram();
  await pair(db, tg, ANDY); await pair(db, tg, ALIANA); await pair(db, tg, { ...STRANGER, id: 5550003, first_name: "Studio" });
  await assert.rejects(t.adminTelegramConnect(db, {}, { api: tg, now: NOW, site: SITE }), (e) => e.status === 409 && /3 chats are paired already/.test(e.message));
  const out = await t.adminTelegramRemove(db, { id: "5550002" });
  assert.deepEqual(out.chats.map((c) => c.name), ["Andy", "Studio"]);
  await hook(db, tg, msg(ALIANA, { text: FIVE }));
  assert.deepEqual(db.names().filter((n) => n.startsWith("intake/")), [], "a removed chat is a stranger again");
  await pair(db, tg, ALIANA);
  assert.equal((await db.note("telegram.json")).chats.length, 3);
}));

// ── 3. text from a paired chat ────────────────────────────────

test("Andy's five lines become one draft, and the bot says what it understood, with the way to Admin", () => withKey(async () => {
  const db = fakeDb(), tg = fakeTelegram();
  await pair(db, tg);
  const update = msg(ANDY, { text: FIVE });
  const out = await hook(db, tg, update);
  const file = `intake/${ANDY.id}-${update.message.message_id}.json`;
  assert.equal(out.draft, `${ANDY.id}-${update.message.message_id}`);
  const d = await db.note(file);
  assert.deepEqual([d.kind, d.from, d.text, d.piece, d.price, d.picture], ["text", "Andy", FIVE, null, null, null]);
  assert.deepEqual(d.found, { first: "Jane", last: "Smith", email: "jane@example.com", phone: "+1 305 555 0100", city: "Miami", state: "FL" });
  assert.equal(tg.sent().at(-1), `Jane Smith\nMiami, FL\n+1 305 555 0100\njane@example.com\n\nWaiting in Admin for you to check and save.\n${SITE}/#/admin`);
  // Telegram sending the same message again (its first call went unanswered): still one draft, one answer.
  const sent = tg.sent().length;
  await hook(db, tg, update);
  assert.equal(db.names().filter((n) => n.startsWith("intake/")).length, 1);
  assert.equal(tg.sent().length, sent);
}));

test("'Piece:' and 'Price:' lines go to the order; a bare number is never a price", async () => {
  const { orderLines } = await TG();
  assert.deepEqual(orderLines(`${FIVE}\nPiece: Ocean Dream\nPrice: $1,250`), { text: FIVE, piece: "Ocean Dream", price: 1250 });
  assert.deepEqual(orderLines(`${FIVE}\n$500`), { text: FIVE, piece: null, price: 500 });
  assert.deepEqual(orderLines(`${FIVE}\nprice - 480.50 USD`), { text: FIVE, piece: null, price: 480.5 });
  assert.deepEqual(orderLines(`${FIVE}\n33139`), { text: `${FIVE}\n33139`, piece: null, price: null }, "a ZIP stays an address");
  assert.deepEqual(orderLines(`${FIVE}\nArtwork: Tide Pool Study`).piece, "Tide Pool Study");
  await withKey(async () => {
    const db = fakeDb(), tg = fakeTelegram();
    await pair(db, tg);
    await hook(db, tg, msg(ANDY, { text: `${FIVE}\nPiece: Ocean Dream\nPrice: 1250` }));
    const [file] = db.names().filter((n) => n.startsWith("intake/"));
    const d = await db.note(file);
    assert.deepEqual([d.piece, d.price, d.text], ["Ocean Dream", 1250, FIVE]);
    assert.match(tg.sent().at(-1), /jane@example\.com\nPiece: Ocean Dream, \$1,250\n\nWaiting in Admin/);
  });
});

test("nothing understood: the bot says so plainly, shows the five lines to send, and keeps nothing", () => withKey(async () => {
  const db = fakeDb(), tg = fakeTelegram();
  await pair(db, tg);
  const before = db.names();
  await hook(db, tg, msg(ANDY, { text: "hello there, see you at the show" }));
  assert.deepEqual(db.names(), before);
  assert.match(tg.sent().at(-1), /^I couldn't find a name, address, phone or email in that\.\n\nSend a collector's details in five lines, like this:\n\nJane\nSmith\n12 Ocean Drive, Miami, FL 33139\n\+1 305 555 0100\njane@example\.com/);
}));

// ── 4. a picture ──────────────────────────────────────────────

test("a photo from a paired chat: its largest size within 10 MB is kept privately, with a draft; read later in Admin", () => withKey(async () => {
  const db = fakeDb(), tg = fakeTelegram({ pictures: { small: new Uint8Array(900), big: new Uint8Array(4000) } });
  await pair(db, tg);
  const update = msg(ANDY, { photo: [{ file_id: "small", file_size: 900 }, { file_id: "big", file_size: 4000 }, { file_id: "huge", file_size: 11 * 1024 * 1024 }], caption: "Piece: Ocean Dream" });
  await hook(db, tg, update);
  const id = `${ANDY.id}-${update.message.message_id}`;
  assert.deepEqual(db.names().filter((n) => n.startsWith("intake/")), [`intake/${id}.jpg`, `intake/${id}.json`]);
  assert.equal(db.files[`intake/${id}.jpg`].size, 4000, "the largest within 10 MB");
  assert.equal(db.files[`intake/${id}.jpg`].type, "image/jpeg");
  const d = await db.note(`intake/${id}.json`);
  assert.deepEqual([d.kind, d.picture, d.piece, d.type], ["picture", `intake/${id}.jpg`, "Ocean Dream", "image/jpeg"]);
  assert.match(tg.sent().at(-1), /^Picture received\. It is read when you open it in Admin\.\n\nPiece: Ocean Dream\n\nWaiting in Admin for you to check and save\./);
}));

test("a picture over 10 MB, or a file that isn't a picture: said plainly, nothing kept or fetched", () => withKey(async () => {
  const db = fakeDb(), tg = fakeTelegram({ pictures: { doc1: new Uint8Array(10) } });
  await pair(db, tg);
  const before = db.names();
  await hook(db, tg, msg(ANDY, { photo: [{ file_id: "huge", file_size: 12 * 1024 * 1024 }] }));
  assert.match(tg.sent().at(-1), /over 10 MB/);
  await hook(db, tg, msg(ANDY, { document: { file_id: "doc1", file_size: 10, mime_type: "application/pdf", file_name: "x.pdf" } }));
  assert.match(tg.sent().at(-1), /can't be read\. Send a screenshot or a photo/);
  assert.deepEqual(db.names(), before);
  assert.ok(!tg.calls.some((c) => c.method === "getFile"));
}));

// ── 5. Admin: the drafts ──────────────────────────────────────

test("Admin's list, newest first; a picture's private link for 5 minutes; Save or Discard deletes the draft and its picture", () => withKey(async () => {
  const t = await TG();
  const db = fakeDb(), tg = fakeTelegram({ pictures: { p1: new Uint8Array(700) } });
  await pair(db, tg);
  await hook(db, tg, msg(ANDY, { text: FIVE }), { now: minutes(1) });
  const pic = msg(ANDY, { photo: [{ file_id: "p1", file_size: 700 }] });
  await hook(db, tg, pic, { now: minutes(2) });
  const { drafts } = await t.adminIntakeList(db);
  assert.deepEqual(drafts.map((d) => d.kind), ["picture", "text"], "newest first");
  assert.deepEqual(drafts[1].found, { first: "Jane", last: "Smith", email: "jane@example.com", phone: "+1 305 555 0100", city: "Miami", state: "FL" });
  const { url } = await t.adminIntakePicture(db, { id: drafts[0].id });
  assert.match(url, /^https:\/\/store\.example\.test\/object\/sign\/system\/intake\/5550001-\d+\.jpg\?token=made-up&for=300$/);
  await t.adminIntakeRead(db, { id: drafts[0].id, found: { first: "Rita", email: "rita@example.com", street: "not kept" } });
  assert.deepEqual((await t.adminIntakeList(db)).drafts[0].found, { first: "Rita", email: "rita@example.com" });
  await t.adminIntakeDrop(db, { id: drafts[0].id });
  await t.adminIntakeDrop(db, { id: drafts[1].id });
  assert.deepEqual(db.names().filter((n) => n.startsWith("intake/")), [], "draft and picture gone");
  await assert.rejects(t.adminIntakeDrop(db, { id: "../telegram" }), (e) => e.status === 400);
  await assert.rejects(t.adminIntakePicture(db, { id: drafts[0].id }), (e) => e.status === 404);
}));

test("Admin -> Privacy finds a Telegram draft by the collector's email (typed or read) and erases it, picture and all", () => withKey(async () => {
  const t = await TG();
  const db = fakeDb(), tg = fakeTelegram({ pictures: { p1: new Uint8Array(700) } });
  await pair(db, tg);
  await hook(db, tg, msg(ANDY, { text: FIVE }));
  await hook(db, tg, msg(ANDY, { text: "Bob\nTest\n1 Palm Way, Miami, FL 33101\nbob@example.com" }));
  const pic = msg(ANDY, { photo: [{ file_id: "p1", file_size: 700 }] });
  await hook(db, tg, pic);
  const picId = `${ANDY.id}-${pic.message.message_id}`;
  assert.deepEqual(await t.intakeNotesOf(db, "jane@example.com").then((f) => f.length), 1);
  assert.deepEqual(await t.intakeNotesOf(db, "rita@example.com"), [], "the picture is not read yet");
  await t.adminIntakeRead(db, { id: picId, found: { first: "Rita", email: "Rita@Example.com" } });
  const [found] = await t.intakeNotesOf(db, "rita@example.com");
  assert.deepEqual([found.file, found.more], [`intake/${picId}.json`, [`intake/${picId}.jpg`]]);
  assert.match(found.line, /Sent to the shop's Telegram on 2026-12-16, waiting in Admin to be checked \(with a picture of their details\)/);
  const { NOTES } = await load("api/_lib/erasePerson.js");
  assert.match(NOTES["intake/"], /DELETED by the erase, picture and all/);
  assert.match(NOTES["telegram.json"], /holds no collector/);
}));

// ── the screens ───────────────────────────────────────────────

const DRAFTS = [
  { id: "5550001-20", at: "2026-12-16T14:58:00Z", from: "Andy", kind: "text", text: `${FIVE}`, piece: "ocean dream", price: 1250, found: { first: "Jane", last: "Smith", email: "jane@example.com", phone: "+1 305 555 0100", city: "Miami", state: "FL" } },
  { id: "5550002-21", at: "2026-12-16T14:50:00Z", from: "Aliana", kind: "picture", text: "", piece: null, price: null, found: {} },
];
function fakeAdminAction(drafts = DRAFTS) {
  const asked = [];
  let list = structuredClone(drafts);
  const act = async (kind, body = {}) => {
    asked.push([kind, body]);
    if (kind === "intake-list") return { drafts: structuredClone(list) };
    if (kind === "intake-drop") { list = list.filter((d) => d.id !== body.id); return { ok: true }; }
    if (kind === "intake-picture") return { url: `https://store.example.test/object/sign/system/intake/${body.id}.jpg?token=made-up` };
    if (kind === "intake-read") return { ok: true };
    throw new Error(`unexpected ${kind}`);
  };
  return { act, asked, kinds: () => asked.map(([k]) => k) };
}
const box = (screen, placeholder) => {
  const [b] = screen.find((n) => n.type === "input" && n.props.placeholder === placeholder);
  assert.ok(b, `a box showing "${placeholder}"`);
  return b;
};
const pinkCount = (screen) => screen.find((n) => typeof n.props.className === "string" && n.props.className.split(" ").includes("is-guessed")).length;
const dialog = (screen) => screen.find((n) => n.props.role === "dialog")[0];
const OPEN_ROW = (screen, i) => screen.find((n) => n.type === "button" && n.props.className === "btn-p tg-open")[i];

test("Orders: nothing waiting, no button; two waiting, a quiet 'From Telegram (2)' beside + Add Order", async () => {
  const none = fakeAdminAction([]);
  const a = await ordersTab({ Orders: [], Clients: [] }, { telegram: none.act });
  assert.equal(a.screen.buttons().some((b) => /From Telegram/.test(b)), false);
  a.screen.close();
  const two = fakeAdminAction();
  const { screen } = await ordersTab({ Orders: [], Clients: [] }, { telegram: two.act });
  const head = screen.find((n) => n.props.className === "o-head-btns")[0];
  assert.deepEqual(screen.find((n) => n.type === "button", head).map((b) => screen.text(b)).slice(-1), ["From Telegram (2)"]);
  await screen.press("From Telegram (2)"); await settle();
  const d = dialog(screen);
  assert.equal(d.props["aria-modal"], "true", "a window over the page, never a panel at the bottom");
  const words = screen.text(d);
  assert.match(words, /From Telegram/);
  assert.match(words, /Open one to check it in the New Order form; nothing is saved until Save Order ?\./);
  assert.match(words, /Jane Smith Miami, FL · \+1 305 555 0100 · jane@example\.com ocean dream · \$1,250 From Andy, /);
  assert.match(words, /A picture of their details From Aliana, /);
  screen.close();
});

test("Orders: Open fills the New Order form (pink marks, the piece from the catalogue, the price); Save Order deletes the draft", async () => {
  const tg = fakeAdminAction();
  const data = { items: [{ id: 9, title: "Ocean Dream", price: 1400 }], settings: {}, categories: [] };
  const { db, screen } = await ordersTab({ Orders: [], Clients: [] }, { telegram: tg.act, data });
  await screen.press("From Telegram (2)"); await settle();
  OPEN_ROW(screen, 0).props.onClick(); await settle();
  assert.equal(dialog(screen), undefined, "the window closes onto the form");
  assert.match(screen.text(), /New Order/);
  assert.equal(box(screen, "e.g. Jane").props.value, "Jane");
  assert.equal(box(screen, "e.g. Smith").props.value, "Smith");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "jane@example.com");
  assert.equal(box(screen, "e.g. Miami").props.value, "Miami");
  assert.ok(pinkCount(screen) >= 7, `the boxes filled are marked (${pinkCount(screen)})`);
  assert.equal(box(screen, "Or type a custom item title").props.value, "Ocean Dream", "the catalogue's own title");
  assert.equal(screen.find((n) => n.type === "input" && n.props.type === "number")[0].props.value, "1250", "the price typed in Telegram");
  assert.equal(db.writes().length, 0, "nothing saved yet");
  assert.equal(tg.kinds().includes("intake-drop"), false);
  await screen.press("Save Order"); await settle();
  assert.equal(db.rows.Clients[0].email, "jane@example.com");
  assert.deepEqual([db.rows.Orders[0].item_title, Number(db.rows.Orders[0].amount)], ["Ocean Dream", 1250]);
  assert.deepEqual(tg.asked.find(([k]) => k === "intake-drop"), ["intake-drop", { id: "5550001-20" }], "saved: the draft is deleted");
  await settle();
  assert.match(screen.buttons().join(" | "), /From Telegram \(1\)/);
  screen.close();
});

test("Orders: Cancel keeps the draft waiting; Discard asks in the row, then deletes it", async () => {
  const tg = fakeAdminAction();
  const { db, screen } = await ordersTab({ Orders: [], Clients: [] }, { telegram: tg.act });
  await screen.press("From Telegram (2)"); await settle();
  OPEN_ROW(screen, 0).props.onClick(); await settle();
  await screen.press("Cancel"); await settle();
  assert.equal(tg.kinds().includes("intake-drop"), false, "Cancel keeps it");
  assert.equal(db.writes().length, 0);
  await screen.press("From Telegram (2)"); await settle();
  screen.find((n) => n.type === "button" && n.props.className === "tap tg-discard")[0].props.onClick(); await settle();
  assert.match(screen.text(dialog(screen)), /Discard it\? It is deleted, not saved\./);
  await screen.press("Keep"); await settle();
  assert.equal(tg.kinds().includes("intake-drop"), false);
  screen.find((n) => n.type === "button" && n.props.className === "tap tg-discard")[1].props.onClick(); await settle();
  screen.find((n) => n.type === "button" && n.props.className === "btn-s tg-discard-yes")[0].props.onClick(); await settle();
  assert.deepEqual(tg.asked.filter(([k]) => k === "intake-drop"), [["intake-drop", { id: "5550002-21" }]]);
  assert.match(screen.text(dialog(screen)), /Jane Smith/);
  assert.doesNotMatch(screen.text(dialog(screen)), /A picture of their details/);
  screen.close();
});

test("Orders: a picture draft is fetched privately, read in this browser, and opens with the picture beside the paste box", async () => {
  const tg = fakeAdminAction();
  const was = globalThis.fetch;
  const fetched = [];
  globalThis.fetch = async (url) => { fetched.push(url); return { ok: true, status: 200, blob: async () => new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" }) }; };
  try {
    const seen = [];
    const { screen } = await ordersTab({ Orders: [], Clients: [] }, { telegram: tg.act, readPicture: async (f) => { seen.push([f.name, f.type]); return "Rita\nDemo\n4 Bay Road, Tampa, FL 33602\n813 555 0100\nrita@example.com"; } });
    await screen.press("From Telegram (2)"); await settle();
    OPEN_ROW(screen, 1).props.onClick(); await settle(); await settle();
    assert.deepEqual(fetched, ["https://store.example.test/object/sign/system/intake/5550002-21.jpg?token=made-up"]);
    assert.deepEqual(seen, [["telegram-5550002-21.jpeg", "image/jpeg"]]);
    assert.equal(box(screen, "e.g. Jane").props.value, "Rita");
    assert.equal(box(screen, "e.g. Miami").props.value, "Tampa");
    const [pic] = screen.find((n) => n.type === "img" && /^blob:/.test(String(n.props.src)));
    assert.ok(pic, "the picture beside the paste box, to check against");
    const readCall = tg.asked.find(([k]) => k === "intake-read");
    assert.equal(readCall[1].found.email, "rita@example.com", "what was read is kept for Privacy");
    screen.close();
  } finally { globalThis.fetch = was; }
});

// ── A Telegram picture, read exactly as "From a picture" reads it (2026-12-17) ──
// Andy, 2026-12-16: "the picture reading should be smarter!!" and "for example i msg x number with structure". "From a
// picture" asks the free reader for the words it was least sure of and names the boxes they filled; a handwritten photo
// it can't read goes on to Claude when DEMAS's key is set. A Telegram picture now takes the very same steps
// (src/lib/readDetails.js). Each test fails on f78e9b9, where a Telegram picture was read without its doubts and never
// reached Claude. Invented collectors and made-up answers only; Anthropic and Telegram are never called.
const SLIPS = "PERRY ViNCENT\n58 Coral Reef Rd\nKey LARGO, EL 33O37\n3O5-555-O177\nperry.vincent@gmial.com";
// The free reader as it is: the words alone, or, asked for its detail, the words, its doubts and whether it was a photo.
const reader = (text, doubts, photo, asked = []) => async (f, step, opts) => { asked.push(opts); return opts?.detail ? { text, doubts, photo } : text; };
const pictureDraft = (over = {}) => fakeAdminAction([{ id: "5550002-31", at: "2026-12-17T14:50:00Z", from: "Aliana", kind: "picture", text: "", piece: null, price: null, found: {}, ...over }]);
async function withPicture(fn) {
  const was = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, blob: async () => new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" }) });
  try { return await fn(); } finally { globalThis.fetch = was; }
}
// What the shop's own server answers for the handwriting reader (api/_lib/aiReader.js's shape), made up here: Admin's
// browser side is the real src/lib/aiReader.js. hold: a promise the answer waits on, to see the row while Claude reads.
const NOTE = { text: "Wren Calloway\n\n77 Junipr Ln\nAsheville, NC 2880l", doubts: ["Junipr", "2880l"] };
const CLAUDE = { ok: true, fields: { first: "Wren", last: "Calloway", email: "", phone: "", street: "77 Juniper Ln", city: "Asheville", state: "NC", zip: "28801", country: "" },
  unsure: ["street"], lines: ["Wren Calloway", "77 Juniper Ln", "Asheville, NC 28801"], tokens: { in: 2650, out: 180 }, cost: 0.000355 };
async function handwriting({ on = true, answer = async () => CLAUDE } = {}) {
  const kinds = [];
  const adminAction = async (kind) => {
    kinds.push(kind);
    if (kind === "ai-status") return { on };
    if (kind === "ai-read") return answer();
    return { ok: true };
  };
  const ai = await part("src/lib/aiReader.js", {
    "./adminDb": { adminAction }, "./pasteContact": await load("src/lib/pasteContact.js"), "./usStates": await load("src/lib/usStates.js"),
    "./pictureText": { shrinkPicture: async () => ({ data: "bWFkZS11cA==", media: "image/jpeg", width: 900, height: 700, tokens: 840 }) },
  });
  return { ai, kinds };
}

test("Orders: a Telegram picture is read as 'From a picture' reads it: its doubts asked for, the boxes it was least sure of named, the slips mended for Privacy too", () => withPicture(async () => {
  const tg = pictureDraft(), asked = [];
  const { screen } = await ordersTab({ Orders: [], Clients: [] }, { telegram: tg.act, readPicture: reader(SLIPS, ["ViNCENT", "Coral"], false, asked) });
  await screen.press("From Telegram (1)"); await settle();
  OPEN_ROW(screen, 0).props.onClick(); await settle(); await settle();
  assert.deepEqual(asked, [{ detail: true }], "the reader is asked for its doubts, as From a picture asks");
  assert.deepEqual(["e.g. Jane", "e.g. Smith", "e.g. 123 Main St", "e.g. Miami", "e.g. 33101", "e.g. +1 305 000 0000", "e.g. jane@email.com"].map((p) => box(screen, p).props.value),
    ["Perry", "Vincent", "58 Coral Reef Rd", "Key Largo", "33037", "305-555-0177", "perry.vincent@gmail.com"], "the reader's slips mended");
  assert.match(screen.text(), /Read from the picture: [^.]+\. Marked in pink; check them against the picture, then save\. Hardest to read: last name and street\. Check those first\./);
  const [, { found }] = tg.asked.find(([k]) => k === "intake-read");
  assert.deepEqual([found.first, found.last, found.email], ["Perry", "Vincent", "perry.vincent@gmail.com"], "Privacy finds the draft by the email as the form has it");
  assert.doesNotMatch(screen.text(), /Read by Claude/, "a screenshot stays on this device");
  screen.close();
}));

test("Clients: a handwritten Telegram photo goes on to Claude: 'Reading the handwriting…' in its row, then New Client filled and marked, 'Read by Claude' with its cost; the words typed with it fill only what Claude left empty", () => withPicture(async () => {
  let let_go;
  const hold = new Promise((r) => { let_go = r; });
  const { ai, kinds } = await handwriting({ answer: async () => { await hold; return CLAUDE; } });
  const tg = pictureDraft({ text: "wren.calloway@example.com\n99 Wrong Way" });
  const { db, screen } = await clientsTab(tg.act, { readPicture: reader(NOTE.text, NOTE.doubts, true), ai });
  await screen.press("From Telegram (1)"); await settle();
  assert.match(screen.text(dialog(screen)), /A handwritten photo this device can't read goes once to Claude, Anthropic's AI, to be read\./, "said before it goes, as From a picture says it");
  OPEN_ROW(screen, 0).props.onClick(); await settle(); await settle();
  assert.match(screen.text(dialog(screen)), /Reading the handwriting…/, "the row says so while Claude reads");
  let_go(); await settle(); await settle();
  assert.equal(dialog(screen), undefined, "then the window closes onto the form");
  assert.deepEqual(kinds, ["ai-status", "ai-read"], "the photo went once");
  assert.equal(box(screen, "e.g. Jane Smith").props.value, "Wren Calloway");
  assert.equal(box(screen, "e.g. 123 Main St").props.value, "77 Juniper Ln", "Claude's street, not the caption's");
  assert.equal(box(screen, "e.g. Miami").props.value, "Asheville");
  assert.equal(box(screen, "e.g. 33101").props.value, "28801");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "wren.calloway@example.com", "the email typed with the photo, where Claude found none");
  assert.match(screen.text(), /Read by Claude, Anthropic's AI: about 1\/28 of a cent\./);
  assert.match(screen.text(), /Hardest to read: street\. Check that first\./);
  assert.ok(pinkCount(screen) >= 5, `the boxes filled are marked until touched (${pinkCount(screen)})`);
  const [, { found }] = tg.asked.find(([k]) => k === "intake-read");
  assert.deepEqual([found.first, found.last, found.email], ["Wren", "Calloway", "wren.calloway@example.com"]);
  assert.equal(db.writes().length, 0, "nothing saved yet");
  await screen.press("Save Client"); await settle();
  assert.deepEqual([db.rows.Clients[0].name, db.rows.Clients[0].email, db.rows.Clients[0].address], ["Wren Calloway", "wren.calloway@example.com", "77 Juniper Ln"]);
  assert.deepEqual(tg.asked.find(([k]) => k === "intake-drop"), ["intake-drop", { id: "5550002-31" }], "saved: the draft is deleted");
  screen.close();
}));

test("Clients: a Telegram photo Claude couldn't help with keeps this device's reading, with the same calm line; with the reader off, nothing goes out and nothing says it does", () => withPicture(async () => {
  const quiet = console.warn;
  console.warn = () => {};
  try {
    const down = await handwriting({ answer: async () => ({ ok: false, why: "late" }) });
    let t = await clientsTab(pictureDraft().act, { readPicture: reader(NOTE.text, NOTE.doubts, true), ai: down.ai });
    await t.screen.press("From Telegram (1)"); await settle();
    OPEN_ROW(t.screen, 0).props.onClick(); await settle(); await settle();
    assert.deepEqual(down.kinds, ["ai-status", "ai-read"]);
    assert.equal(box(t.screen, "e.g. 123 Main St").props.value, "77 Junipr Ln", "this device's reading stands");
    assert.match(t.screen.text(), /The handwriting reader couldn't help with this one just now, so the boxes hold what this device read\./);
    assert.match(t.screen.text(), /Hardest to read: street and ZIP\. Check those first\./, "this device's doubts, named as From a picture names them");
    assert.doesNotMatch(t.screen.text(), /Read by Claude/);
    t.screen.close();

    const off = await handwriting({ on: false });
    t = await clientsTab(pictureDraft().act, { readPicture: reader(NOTE.text, NOTE.doubts, true), ai: off.ai });
    await t.screen.press("From Telegram (1)"); await settle();
    assert.doesNotMatch(t.screen.text(dialog(t.screen)), /Claude/, "off: no word of Claude");
    OPEN_ROW(t.screen, 0).props.onClick(); await settle(); await settle();
    assert.ok(!off.kinds.includes("ai-read"), "off: the photo goes nowhere");
    assert.equal(box(t.screen, "e.g. Jane Smith").props.value, "Wren Calloway");
    assert.doesNotMatch(t.screen.text(), /Read by Claude|couldn't help/);
    t.screen.close();
  } finally { console.warn = quiet; }
}));

test("one way to read a picture: From a picture, the Picture in the paste box and From Telegram all read through src/lib/readDetails.js, never a copy of its steps", () => {
  const direct = /\b(readPictureText|smarterRead)\s*\(/;
  for (const f of ["src/admin/PictureIntake.jsx", "src/admin/PasteToFill.jsx", "src/admin/TelegramDrafts.jsx"]) {
    const code = read(f);
    assert.match(code, /^import \{ readDetails \} from "\.\.\/lib\/readDetails";$/m, `${f}: the one way`);
    assert.match(code, /\breadDetails\(/, `${f}: used`);
    assert.doesNotMatch(code, direct, `${f}: no step of its own`);
  }
  assert.match("const got = await readPictureText(file, step);", direct, "control: the scan sees a step of its own");
  const one = read("src/lib/readDetails.js");
  assert.match(one, /readPictureText\(file, onStep, \{ detail: true \}\)/, "the free reader, asked for its doubts");
  assert.match(one, /smarterRead\(file, /, "then the handwriting reader");
  assert.doesNotMatch(read("src/admin/TelegramDrafts.jsx"), /api\.telegram\.org/, "Admin never calls Telegram");
});

async function clientsTab(tg, { readPicture, ai } = {}) {
  const db = fakeAdminDb({ Clients: [], Orders: [] });
  const useOnce = await part("src/lib/useOnce.js");
  const Tab = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits({ telegram: tg, readPicture, ai })), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) },
    "../components/PasswordInput": nothing, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const screen = kept(draw(Tab));
  await settle();
  return { db, screen };
}
test("Clients: 'From Telegram (2)' beside + Add Client opens New Client filled in; Save Client deletes the draft", async () => {
  const tg = fakeAdminAction();
  const { db, screen } = await clientsTab(tg.act);
  const head = screen.find((n) => n.props.className === "crm-head-btns")[0];
  assert.ok(screen.find((n) => n.type === "button" && screen.text(n) === "From Telegram (2)", head).length);
  await screen.press("From Telegram (2)"); await settle();
  assert.match(screen.text(dialog(screen)), /New Client form; nothing is saved until Save Client ?\./);
  OPEN_ROW(screen, 0).props.onClick(); await settle();
  assert.equal(box(screen, "e.g. Jane Smith").props.value, "Jane Smith");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "jane@example.com");
  assert.equal(db.writes().length, 0);
  await screen.press("Save Client"); await settle();
  assert.equal(db.rows.Clients[0].email, "jane@example.com");
  assert.deepEqual(tg.asked.find(([k]) => k === "intake-drop"), ["intake-drop", { id: "5550001-20" }]);
  screen.close();
});

// ── Settings -> Telegram ──────────────────────────────────────

async function settingsCard(answers) {
  const asked = [];
  const act = async (kind, body = {}) => { asked.push([kind, body]); const a = answers[kind]; if (a instanceof Error) throw a; return typeof a === "function" ? a(body) : a; };
  const Card = await component("src/admin/TelegramSettings.jsx", { "../lib/adminDb": { adminAction: act } });
  const screen = kept(draw(Card));
  await settle();
  return { screen, asked };
}
const status = (over = {}) => ({ connected: true, bot: "fonkiart_test_bot", hooked: false, chats: [], max: 3, waiting: 0, problem: null, ...over });

test("Settings -> Telegram, no key yet: one line of what it is, 'Not connected yet', and Connect waits", async () => {
  const { screen } = await settingsCard({ telegram: status({ connected: false, bot: null }) });
  const words = screen.text();
  assert.match(words, /Telegram Send a collector's details to the shop's Telegram bot: they wait in Orders and Clients, ready to check and save\./);
  assert.match(words, /Not connected yet\./);
  assert.match(words, /The bot's key goes into Vercel first, as TELEGRAM_BOT_TOKEN\. Then Connect works here\./);
  assert.equal(screen.button("Connect").props.disabled, true);
  screen.close();
});

test("Settings -> Telegram: Connect shows the 6-digit code and the bot's link; the new chat appears the moment it is paired; Remove asks first", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    let chats = [];
    const { screen, asked } = await settingsCard({
      telegram: () => status({ chats }),
      "telegram-connect": { bot: "fonkiart_test_bot", code: "482913", until: new Date(Date.now() + 15 * 60_000).toISOString(), link: "https://t.me/fonkiart_test_bot?start=482913", chats: [] },
      "telegram-remove": ({ id }) => ({ chats: chats.filter((c) => c.id !== id) }),
    });
    assert.match(screen.text(), /Connected as @fonkiart_test_bot ?\. No chat paired yet\./);
    await screen.press("Connect"); await settle();
    assert.match(screen.text(), /Send this code to @fonkiart_test_bot in Telegram: 482 913 e\.g\. \/start 482913 · good until .+, about 15 minutes\./);
    const [link] = screen.find((n) => n.type === "a");
    assert.equal(link.props.href, "https://t.me/fonkiart_test_bot?start=482913");
    assert.equal(screen.text(link), "Open @fonkiart_test_bot in Telegram");
    chats = [{ id: "5550001", name: "Andy", at: "2026-12-16T15:01:00Z" }];
    mock.timers.tick(4000); await settle();
    assert.deepEqual(asked.at(-1), ["telegram", { quick: true }], "a quick look: Telegram itself is not asked");
    assert.match(screen.text(), /✓ Andy is paired\. Send the bot a collector's details to try it\./);
    assert.doesNotMatch(screen.text(), /482 913/, "the code is gone");
    assert.match(screen.text(), /1 chat paired\. Andy, paired Dec 16/);
    await screen.press("Remove"); await settle();
    assert.match(screen.text(), /Remove Andy's chat\? It stops reaching Admin\./);
    assert.equal(asked.some(([k]) => k === "telegram-remove"), false, "asked first, in the row");
    screen.find((n) => n.type === "button" && n.props.className === "btn-s tg-remove-yes")[0].props.onClick(); await settle();
    assert.deepEqual(asked.at(-1), ["telegram-remove", { id: "5550001" }]);
    assert.match(screen.text(), /✓ Removed\. That chat no longer reaches Admin\./);
    screen.close();
  } finally { mock.timers.reset(); }
});

test("Settings -> Telegram: three chats paired, Connect makes way for a plain line; a refusal is said", async () => {
  const three = ["Andy", "Aliana", "Studio"].map((name, i) => ({ id: String(i + 1), name, at: "2026-12-16T15:00:00Z" }));
  const a = await settingsCard({ telegram: status({ chats: three }) });
  assert.match(a.screen.text(), /Three chats are paired, the most there can be\. Remove one to pair another\./);
  assert.equal(a.screen.has("Connect") || a.screen.has("Pair another chat"), false);
  a.screen.close();
  const b = await settingsCard({ telegram: status({ chats: three.slice(0, 1) }), "telegram-connect": new Error("Telegram doesn't recognise the bot's key. Check TELEGRAM_BOT_TOKEN in Vercel.") });
  await quiet(async () => { await b.screen.press("Pair another chat"); await settle(); });
  assert.deepEqual(b.screen.alerts(), ["Telegram doesn't recognise the bot's key. Check TELEGRAM_BOT_TOKEN in Vercel."]);
  b.screen.close();
});

test("the look: 16px and up, Admin's colours (no sand, cream or green), no browser pop-ups, and a place in Settings", () => {
  const css = read("src/admin/telegram.css").replace(/\/\*[\s\S]*?\*\//g, ""); // the rules, not their notes
  for (const [, px] of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) assert.ok(Number(px) >= 16, `font-size ${px}px`);
  assert.doesNotMatch(css, /#(f5f0e6|faf3e0|fdf6e3|f5f5dc|fffdd0|fffff0|fdfbf7|f8f4ec)\b|cream|beige|ivory|sand|green/i);
  assert.match(css, /#df88b7/); assert.match(css, /184,146,63|#b8923f/, "pink and gold");
  // Admin fills every .btn-s plum (.admin-wrap .btn-s, index.css); "From Telegram" keeps plum words, so it must win
  // the fill back to white, or it reads as an empty plum bar (seen in Orders' first picture, 2026-12-16).
  const btn = css.match(/\.admin-wrap \.tg-btn\.btn-s[^{]*\{([^}]*)\}/);
  assert.ok(btn, "the button's own rule outranks .admin-wrap .btn-s");
  assert.match(btn[1], /background:#fff/); assert.match(btn[1], /color:#b0528a/);
  for (const f of ["src/admin/TelegramDrafts.jsx", "src/admin/TelegramSettings.jsx"]) {
    const code = read(f);
    assert.doesNotMatch(code, /window\.(alert|confirm|prompt)|\balert\(|\bconfirm\(|\bprompt\(/, `${f}: no browser pop-ups`);
    assert.doesNotMatch(code, /fontSize:\s*"?(1[0-5]|\d)\b/, `${f}: nothing under 16px`);
  }
  assert.match(read("src/admin/SettingsForm.jsx"), /\["telegram", "✈️ Telegram"\]/);
  assert.match(read("src/admin/SettingsForm.jsx"), /\{section === "telegram" && <TelegramSettings \/>\}/);
});
