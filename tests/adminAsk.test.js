// Admin asks "are you sure?" on the page itself (src/admin/AskRow.jsx), never in one of the browser's own
// pop-ups; and nothing is said saved, or leaves the screen, unless the shop really did it. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { component, draw, load, part, quiet, read, root, settle } from "./parts/screen.js";
import { addressBits } from "./parts/adminScreens.js";

// The Admin database, as these screens use it: what it was told, and what it answers.
function adminDb(rows, { fail = {} } = {}) {
  const did = [], world = { fail };
  const from = (table) => {
    let op = "select", payload, where = [];
    const q = {
      select: () => q, order: () => q, limit: () => q,
      insert: (v) => { op = "insert"; payload = v; return q; }, update: (v) => { op = "update"; payload = v; return q; }, delete: () => { op = "delete"; return q; },
      eq: (k, v) => { where.push([k, v]); return q; }, ilike: (k, v) => { where.push([k, v]); return q; },
      then: (ok, bad) => Promise.resolve().then(() => {
        did.push([op, table, payload, where]);
        const no = world.fail[`${table}.${op}`];
        return no ? { data: null, error: { message: no } } : { data: op === "select" ? structuredClone(rows[table] || []) : null, error: null };
      }).then(ok, bad),
    };
    return q;
  };
  return { adminDb: { from, storage: { from: () => ({ remove: async (p) => { did.push(["remove", p]); } }) } }, world, did, writes: () => did.filter(([op]) => op !== "select") };
}
const bits = async () => ({ "./AskRow": { default: (await ask()).default }, "../lib/useOnce": await once(), "./TellCollectors": { default: () => null } });
const once = () => part("src/lib/useOnce.js");
const ask = async () => part("src/admin/AskRow.jsx", { "../lib/useOnce": await once() });

test("no browser pop-up anywhere on the site: not one alert, confirm or prompt", () => {
  const files = [];
  const walk = (dir) => { for (const d of readdirSync(new URL(`${dir}/`, root), { withFileTypes: true })) { if (d.isDirectory()) walk(`${dir}/${d.name}`); else if (/\.jsx?$/.test(d.name)) files.push(`${dir}/${d.name}`); } };
  walk("src");
  assert.ok(files.length > 60, "control: the files are read");
  const POPUP = /\bwindow\.(alert|confirm|prompt)\b|(?<![\w.])(alert|confirm|prompt)\s*\(/;
  assert.deepEqual(files.filter((f) => read(f).split("\n").some((l) => !/^\s*\/\//.test(l) && POPUP.test(l))), []);
  assert.match('if (!window.confirm("Delete this lead?")) return;', POPUP, "control: it sees one");
});

test("the question: Cancel does nothing; yes does it once, however often it is pressed; a failure is said and the question stays", async () => {
  const AskRow = (await ask()).default;
  let n = 0, cancelled = 0, done;
  const row = draw(AskRow, { question: "Delete Ana?", yes: "Delete", onYes: () => { n += 1; return new Promise((ok, no) => { done = { ok, no }; }); }, onNo: () => { cancelled += 1; } });
  assert.match(row.text(), /^Delete Ana\?/);
  row.press("Cancel");
  assert.deepEqual([n, cancelled], [0, 1]);
  const yes = row.button("Delete");
  yes.props.onClick(); yes.props.onClick(); await settle();
  assert.equal(n, 1);
  assert.deepEqual(row.find((x) => x.type === "button").map((x) => x.props.disabled), [true, true], "while it is being done");
  done.no(new Error("no permission")); await settle();
  assert.deepEqual(row.alerts(), ["That didn't work (no permission). Nothing changed."]);
  assert.deepEqual(row.buttons(), ["Delete", "Cancel"]);
  row.press("Delete"); done.ok(); await settle();
  assert.deepEqual([n, row.alerts()], [2, []], "tried again, and the words are gone");
});

const LEADS = [{ id: 1, email: "ana@example.com", coupon_code: "FK-AAAA-BBBB", coupon_used: true, created_at: null }, { id: 2, email: "bo@example.com", coupon_code: "FK-CCCC-DDDD", created_at: null }];
const leads = async (opts) => {
  const db = adminDb({ Leads: LEADS }, opts);
  const Tab = await component("src/admin/LeadsTab.jsx", { ...(await bits()), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ emails: [] }) }, "../utils/helpers": { generateCouponCode() {} }, "../lib/couponSize": await load("src/lib/couponSize.js") });
  const screen = draw(Tab, { discount: 15 });
  await settle();
  return { db, screen };
};
const rowButton = (screen, label, n = 0) => screen.find((x) => x.type === "button" && screen.text(x) === label)[n];
test("Leads: Delete asks on its own row, naming who and the coupon; only then is it deleted, and only if it was does it leave the list", async () => {
  const { db, screen } = await leads();
  rowButton(screen, "Delete").props.onClick(); await settle();
  assert.match(screen.text(), /Delete ana@example\.com and coupon FK-AAAA-BBBB\? This can't be undone\./);
  assert.deepEqual(db.writes(), [], "asked first");
  screen.press("Cancel");
  assert.doesNotMatch(screen.text(), /This can't be undone/);
  rowButton(screen, "Delete").props.onClick(); await settle();
  await screen.find((x) => x.props.className === "tap ask-danger")[0].props.onClick(); await settle();
  assert.deepEqual(db.writes(), [["delete", "Leads", undefined, [["id", 1]]]]);
  assert.doesNotMatch(screen.text(), /ana@example\.com/);
  assert.match(screen.text(), /bo@example\.com/);
  await quiet(async () => {
    const no = await leads({ fail: { "Leads.delete": "denied" } });
    rowButton(no.screen, "Delete").props.onClick(); await settle();
    await no.screen.find((x) => x.props.className === "tap ask-danger")[0].props.onClick(); await settle();
    assert.deepEqual(no.screen.alerts(), ["That didn't work (denied). Nothing changed."]);
    assert.match(no.screen.text(), /ana@example\.com/, "still there");
  });
});
test("Leads: Reset a used coupon asks the same way", async () => {
  const { db, screen } = await leads();
  rowButton(screen, "Reset").props.onClick(); await settle();
  assert.match(screen.text(), /Reset coupon FK-AAAA-BBBB for ana@example\.com\? It can be used again\./);
  await screen.find((x) => x.props.className === "tap mark-paid-yes")[0].props.onClick(); await settle();
  assert.deepEqual(db.writes(), [["update", "Leads", { coupon_used: false }, [["id", 1]]]]);
  assert.doesNotMatch(screen.text(), /✓ Used|It can be used again/);
});

const CLIENTS = [{ id: 5, name: "Ana", email: "Ana@example.com", created_at: null }];
const clients = async (opts, orders = []) => {
  const db = adminDb({ Clients: CLIENTS, Orders: orders }, opts);
  const Tab = await component("src/admin/ClientsTab.jsx", { ...(await bits()), ...(await addressBits()), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) }, "../components/PasswordInput": { default: () => null }, "../components/PasswordRules": { default: () => null }, "../components/CopyButton": { default: () => null }, "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "Made-Pass-1", collectorNote: () => "" } });
  const screen = draw(Tab);
  await settle();
  return { db, screen };
};
test("Clients: Delete asks and says their orders stay; a save that failed says so and keeps the form; the email is kept as a sign-in has it", async () => {
  await quiet(async () => {
    const { db, screen } = await clients();
    rowButton(screen, "Delete").props.onClick(); await settle();
    assert.match(screen.text(), /Delete Ana\? This can't be undone\. Their orders stay\./);
    await screen.find((x) => x.props.className === "tap ask-danger")[0].props.onClick(); await settle();
    assert.deepEqual(db.writes(), [["delete", "Clients", undefined, [["id", 5]]]]);

    const no = await clients({ fail: { "Clients.insert": "duplicate" } });
    no.screen.press("+ Add Client");
    const [name, email] = no.screen.find((x) => x.type === "input" && x.props.type !== "file");
    no.screen.type(name, "Bo"); no.screen.type(email, " Bo@Example.COM ");
    await no.screen.press("Save Client"); await settle();
    assert.deepEqual(no.screen.alerts(), ["That wasn't saved (duplicate). Please try again."]);
    assert.equal(no.screen.has("Save Client"), true, "the form is still open");
    no.db.world.fail = {};
    await no.screen.press("Save Client"); await settle();
    assert.equal(no.db.writes().at(-1)[2][0].email, "bo@example.com");
    assert.equal(no.screen.has("Save Client"), false, "saved: it closes");
  });
});
test("Clients: their orders in any capitals, nobody else's; orders that couldn't be loaded are said so", async () => {
  await quiet(async () => {
    const orders = [{ id: 1, client_email: "ANA@example.com", item_title: "Ocean", amount: 5 }, { id: 2, client_email: "anaXexample.com", item_title: "Not hers", amount: 5 }];
    const open = async (screen) => { const b = screen.find((x) => x.type === "button" && /History|Orders/i.test(screen.text(x)))[0]; await b.props.onClick(); await settle(); };
    const { screen, db } = await clients({}, orders);
    await open(screen);
    assert.match(screen.text(), /Ocean/);
    assert.doesNotMatch(screen.text(), /Not hers/);
    assert.deepEqual(db.did.at(-1), ["select", "Orders", undefined, [["client_email", "ana@example.com"]]]);
    const no = await clients({ fail: { "Orders.select": "down" } });
    await open(no.screen);
    assert.match(no.screen.text(), /Their orders couldn't be loaded just now\. Close this and open it again\./);
  });
});

test("Requests: Delete asks in the request; a status that wasn't saved is said", async () => {
  await quiet(async () => {
    const make = async (fail) => {
      const db = adminDb({ Requests: [{ id: 3, name: "Ana", email: "ana@example.com", message: "Hi", status: "new", created_at: null }] }, { fail });
      const Tab = await component("src/admin/RequestsTab.jsx", { ...(await bits()), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ messages: [] }) }, "../components/ThreadBubble": { default: () => null } });
      const screen = draw(Tab);
      await settle();
      screen.find((x) => x.type === "button" && /rq-card/.test(x.props.className))[0].props.onClick(); await settle();
      return { db, screen };
    };
    const { db, screen } = await make({});
    screen.press("Delete"); await settle();
    assert.match(screen.text(), /Delete this request and its conversation\? This can't be undone\./);
    await screen.find((x) => x.props.className === "tap ask-danger")[0].props.onClick(); await settle();
    assert.deepEqual(db.writes(), [["delete", "Requests", undefined, [["id", 3]]]]);
    const no = await make({ "Requests.update": "denied" });
    await no.screen.find((x) => x.type === "select")[0].props.onChange({ target: { value: "closed" } }); await settle();
    assert.match(no.screen.text(), /The status wasn't saved \(denied\)\. Please try again\./);
  });
});

const PIECE = { id: "a1", title: "Ocean", category: "Art", image: "https://db.example/storage/v1/object/public/artworks/ocean.jpg", isNew: false, isSold: false };
const list = async (acts) => {
  const db = adminDb({});
  const List = await component("src/admin/ItemList.jsx", { ...(await bits()), "../lib/supabase": { SUPABASE_URL: "https://db.example" }, "../lib/adminDb": { adminDb: db.adminDb }, "../components/Pic": { default: () => null } });
  return { db, screen: draw(List, { data: { items: [PIECE] }, deleteArtwork: async () => {}, patchArtwork: async () => {}, onEdit() {}, ...acts }) };
};
test("Artworks: Delete asks on the piece; the piece goes first and its photo after; one that couldn't be deleted keeps its photo", async () => {
  const gone = [];
  const { db, screen } = await list({ deleteArtwork: async (id) => { gone.push(id); } });
  screen.press("Delete");
  assert.match(screen.text(), /Delete “Ocean” from the shop\? This can't be undone\./);
  assert.deepEqual([gone, db.did], [[], []], "asked first");
  await screen.find((x) => x.props.className === "tap ask-danger")[0].props.onClick(); await settle();
  assert.deepEqual([gone, db.did], [["a1"], [["remove", ["ocean.jpg"]]]]);
  const no = await list({ deleteArtwork: async () => { throw new Error("denied"); } });
  no.screen.press("Delete");
  await no.screen.find((x) => x.props.className === "tap ask-danger")[0].props.onClick(); await settle();
  assert.deepEqual(no.db.did, [], "its photo is untouched");
  assert.deepEqual(no.screen.alerts(), ["That didn't work (denied). Nothing changed."]);
});
test("Artworks: New and Sold that couldn't be saved are said so, on that piece, with what the shop still shows", async () => {
  const { screen } = await list({ patchArtwork: async () => { throw new Error("denied"); } });
  const sold = screen.find((x) => x.props.role === "radio" && screen.text(x) === "Sold")[0];
  await sold.props.onClick(); await settle();
  assert.deepEqual(screen.alerts(), ["That wasn't saved (denied). “Ocean” still shows as Available. Please try again."]);
  const box = screen.find((x) => x.type === "input" && x.props.type === "checkbox")[0];
  await box.props.onChange({ target: { checked: true } }); await settle();
  assert.deepEqual(screen.alerts(), ["That wasn't saved (denied). “Ocean” still doesn't show as New. Please try again."]);
});
test("Add or Edit Artwork: 'Added' only when it was; if not, everything typed stays", async () => {
  await quiet(async () => {
    let fail = true;
    const saved = [];
    const Form = await component("src/admin/ItemForm.jsx", { "../lib/useOnce": await once(), "../lib/adminDb": { adminDb: null }, "../utils/hover": { mouseHover: () => ({}) }, "../components/Pic": { default: () => null } });
    const editItem = { ...PIECE, images: [PIECE.image], description: "", medium: "", dimensions: "", price: "950", salePrice: "" };
    const screen = draw(Form, { data: { categories: ["Art"], items: [] }, updateData() {}, addArtwork: async () => {}, editArtwork: async (...a) => { if (fail) throw new Error("denied"); saved.push(a); }, editItem, setEditItem() {} });
    const title = () => screen.find((x) => x.type === "input" && x.props.value === "Ocean two");
    screen.type(screen.find((x) => x.type === "input" && x.props.value === "Ocean")[0], "Ocean two");
    const save = () => screen.find((x) => x.type === "button" && /btn-p/.test(x.props.className || "") && /Save|Update|Add/.test(screen.text(x)))[0].props.onClick();
    await save(); await settle();
    assert.deepEqual(screen.alerts(), ["⚠ That wasn't saved: the shop answered “denied”. Please press Save changes again. Everything you typed is still here."]);
    assert.doesNotMatch(screen.text(), /✓ (Saved|Updated|Added)/);
    assert.equal(title().length, 1, "what was typed is still there");
    fail = false;
    const later = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...a) => (ms === 3000 ? 0 : later(fn, ms, ...a));
    try { await save(); await settle(); } finally { globalThis.setTimeout = later; }
    assert.equal(saved.length, 1);
    assert.match(screen.text(), /✓ (Saved|Added)/, "control: saved is said");
  });
});
test("the site's own art saves throw when the shop didn't save, and the screen changes only after", () => {
  const app = read("src/App.jsx");
  for (const name of ["addArtwork", "editArtwork", "deleteArtwork", "patchArtwork"]) {
    const line = app.split("\n").find((l) => l.includes(`const ${name} `));
    assert.match(line, /if \(error\) throw error; setArtworks\(/, name);
  }
});

test("Leads and Clients become cards on a tablet too; the Orders table keeps its own steps", () => {
  const css = read("src/index.css");
  const block = css.match(/@media\(max-width:1100px\)\{\n\s*\.crm-cards:not\(\.orders-table\) thead[\s\S]*?\n\}/);
  assert.ok(block, "the block is there");
  for (const line of block[0].split("\n").filter((l) => /\{/.test(l) && !/@media/.test(l))) assert.match(line, /^\s*\.crm-cards(:not\(\.orders-table\)| \.lead-size)/, line);
  assert.match(block[0], /tr > td\[colspan\] \{ grid-column:1 \/ -1; \}|td\[colspan\] \{ grid-column:1 \/ -1; \}/);
  for (const [, px] of block[0].matchAll(/font-size:(\d+)px/g)) assert.ok(Number(px) >= 16);
});
