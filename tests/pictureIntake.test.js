// "From a picture" (Andy, 2026-12-16: "i need a hoover over add new order and add new client ... where it can take a
// screenshoot or picture etc etc recognize the information and create/input so after verifying the information"). The
// camera button beside + Add Order and + Add Client, its window, the picture beside Paste the collector's details, and
// how a picture is made ready to read. On a stand-in reader: the words it "reads" are given here (no tesseract in the
// tests; what the real reader gives for made-up pictures is in tests/pictureRead.test.js). FAKE data only.
// Run: node --test tests/pictureIntake.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, read, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { AI_OFF, addressBits, nothing, ordersTab, pictureReader, readDetailsOn } from "./parts/adminScreens.js";

const FIVE = "9:16 5G 77%\nToday\nJordan\nLee\n2804 Rio Grande St, Austin, TX 78705\n512-555-0128\njordan.lee@example.com 9:15 PM";
// What the paste box keeps of it: the phone's top line, "Today" and the time set aside.
const KEPT = "Jordan\nLee\n2804 Rio Grande St, Austin, TX 78705\n512-555-0128\njordan.lee@example.com";
const photo = (name = "chat.png") => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
const byLabel = (screen, label) => screen.find((n) => n.props["aria-label"] === label);
const fileBox = (screen, scope) => screen.find((n) => n.type === "input" && n.props.type === "file" && !n.props.capture, scope)[0];
const choose = async (screen, input, f = photo()) => { input.props.onChange({ target: { files: [f], value: "C:\\fakepath\\x" } }); await settle(); };
const pinkCount = (screen) => screen.find((n) => typeof n.props.className === "string" && n.props.className.split(" ").includes("is-guessed")).length;

// ── The window by itself ──
async function intake({ readPicture = async () => FIVE, what = "order" } = {}) {
  const read = [];
  const pictureText = await pictureReader(readPicture);
  const Intake = await component("src/admin/PictureIntake.jsx", { "../lib/pictureText": pictureText, "../lib/aiReader": AI_OFF, "../lib/readDetails": await readDetailsOn(pictureText) });
  const screen = draw(Intake, { what, onRead: (r) => read.push(r) });
  await settle();
  const open = async () => { byLabel(screen, "From a picture")[0].props.onClick(); await settle(); };
  const dialog = () => screen.find((n) => n.props.role === "dialog")[0];
  return { screen, read, open, dialog };
}

test("the camera button is always there beside + Add, says what it does, and opens a window over the page", async () => {
  const { screen, open, dialog } = await intake();
  const [btn] = byLabel(screen, "From a picture");
  assert.ok(btn, "the camera button");
  assert.equal(btn.props["data-tip"], "Add from a screenshot or photo");
  assert.equal(dialog(), undefined, "closed until asked");
  await open();
  assert.ok(dialog(), "a window");
  assert.equal(dialog().props["aria-modal"], "true");
  assert.match(screen.text(dialog()), /New order from a picture/);
  assert.match(screen.text(dialog()), /Drop a screenshot, paste it, or take a photo\./);
  assert.match(screen.text(dialog()), /The picture is not uploaded or kept\./);
  assert.ok(screen.has("Choose a picture"));
  assert.equal(screen.has("Take a photo"), false, "on a computer, no camera to offer");
  assert.equal(fileBox(screen, dialog()).props.accept, "image/*");
  const css = read("src/admin/pictureIntake.css");
  assert.match(css, /\.pic-bg\s*\{[^}]*position:\s*fixed/, "it floats over the page, never a panel at the bottom");
  screen.close();
});

test("on a phone, Take a photo opens the camera", async () => {
  const was = globalThis.window;
  globalThis.window = { ...(was || {}), matchMedia: (q) => ({ matches: q === "(pointer: coarse)" }) };
  try {
    const { screen, open, dialog } = await intake({ what: "client" });
    await open();
    assert.ok(screen.has("Take a photo"));
    assert.match(screen.text(dialog()), /New client from a picture/);
    const [cam] = screen.find((n) => n.type === "input" && n.props.capture === "environment", dialog());
    assert.ok(cam, "a picture box that asks for the back camera");
    assert.equal(cam.props.accept, "image/*");
  } finally { globalThis.window = was; }
});

test("a picture chosen is read, the window closes, and what it read goes to the form with the picture", async () => {
  const seen = [];
  const { screen, read, open, dialog } = await intake({ readPicture: async (f) => { seen.push(f.name); return FIVE; } });
  await open();
  await choose(screen, fileBox(screen, dialog()), photo("jordan.png"));
  assert.deepEqual(seen, ["jordan.png"]);
  assert.equal(dialog(), undefined, "the window closes");
  assert.equal(read.length, 1);
  assert.equal(read[0].text, FIVE);
  assert.equal(read[0].picture.name, "jordan.png");
  assert.match(read[0].picture.url, /^blob:/, "the picture stays in this browser");
  screen.close();
});

test("while it reads, it says so, with the picture; a picture it cannot read says so and keeps the window", async () => {
  let done;
  const { screen, read, open, dialog } = await intake({ readPicture: () => new Promise((ok, no) => { done = { ok, no }; }) });
  await open();
  await choose(screen, fileBox(screen, dialog()));
  assert.match(screen.text(dialog()), /Reading the picture…/);
  assert.ok(screen.find((n) => n.type === "img" && /^blob:/.test(n.props.src), dialog()).length, "the picture shows while it is read");
  done.no(new Error("the reader could not load"));
  await settle();
  assert.ok(dialog(), "the window stays");
  assert.deepEqual(screen.alerts(), ["The picture couldn't be read just now (the reader could not load). Try it again, or close this and type the details in."]);
  assert.equal(read.length, 0);
  screen.close();
});

test("text pasted into the window goes straight to the form; a picture pasted is read; Close and Escape close it", async () => {
  const listeners = {};
  const was = globalThis.document;
  globalThis.document = { addEventListener: (k, fn) => { listeners[k] = fn; }, removeEventListener: (k) => { delete listeners[k]; }, activeElement: null };
  try {
    const { screen, read, open, dialog } = await intake();
    await open();
    assert.ok(listeners.paste, "Cmd/Ctrl+V is heard while the window is open");
    let stopped = 0;
    listeners.paste({ clipboardData: { files: [], items: [], getData: (k) => (k === "text/plain" ? "Ana Demo\nana@example.com" : "") }, preventDefault: () => { stopped += 1; } });
    await settle();
    assert.equal(stopped, 1);
    assert.deepEqual(read, [{ text: "Ana Demo\nana@example.com", picture: null }]);
    assert.equal(dialog(), undefined);
    assert.equal(listeners.paste, undefined, "and no longer heard once closed");

    await open();
    listeners.paste({ clipboardData: { files: [photo("pasted.png")], items: [], getData: () => "" }, preventDefault() {} });
    await settle();
    assert.equal(read[1].picture.name, "pasted.png");

    await open();
    await screen.press("Close ×"); await settle();
    assert.equal(dialog(), undefined, "Close");
    await open();
    screen.find((n) => n.props.className === "pic-bg lock-scroll")[0].props.onKeyDown({ key: "Escape", stopPropagation() {} });
    await settle();
    assert.equal(dialog(), undefined, "Escape");
    screen.close();
  } finally { globalThis.document = was; }
});

test("a picture closed while it was still being read never fills the form", async () => {
  let done;
  const { screen, read, open, dialog } = await intake({ readPicture: () => new Promise((ok) => { done = ok; }) });
  await open();
  await choose(screen, fileBox(screen, dialog()));
  await screen.press("Close ×"); await settle();
  done(FIVE); await settle();
  assert.equal(read.length, 0);
  screen.close();
});

// ── How a picture is made ready ──
test("a small screenshot grows, a huge photo shrinks, a good size is left exactly as it is", async () => {
  const { prepPlan } = await load("src/lib/picturePrep.js");
  assert.deepEqual(prepPlan({ width: 600, height: 900 }), { scale: 1600 / 600, width: 1600, height: 2400 });
  assert.deepEqual(prepPlan({ width: 300, height: 200 }), { scale: 3, width: 900, height: 600 }, "at most three times");
  assert.deepEqual(prepPlan({ width: 1179, height: 2556 }), { scale: 1, width: 1179, height: 2556 }, "a phone screenshot as it is");
  assert.deepEqual(prepPlan({ width: 900, height: 700 }), { scale: 1, width: 900, height: 700 }, "a photo of a card, its letters already large");
  assert.deepEqual(prepPlan({ width: 3300, height: 2000 }), { scale: 1, width: 3300, height: 2000 }, "a resize under 10% only softens the letters");
  assert.deepEqual(prepPlan({ width: 4032, height: 3024 }), { scale: 3200 / 4032, width: 3200, height: 2400 }, "a phone photo");
});

test("a dark-mode picture becomes dark letters on white; a light one is left untouched", async () => {
  const { darkToLight, lightness } = await load("src/lib/picturePrep.js");
  const px = (...rgb) => new Uint8ClampedArray(Array.from({ length: 100 }, () => [...rgb, 255]).flat());
  const dark = px(17, 27, 33);
  dark.set([233, 237, 239, 255], 0);
  assert.ok(lightness(dark) < 110);
  assert.deepEqual(darkToLight(dark), { inverted: true });
  assert.ok(dark[4] > 220 && dark[4] === dark[5] && dark[5] === dark[6], "the dark page is now light grey");
  assert.ok(dark[0] < 30, "the light letters are now dark");
  const light = px(255, 255, 255);
  light.set([20, 20, 20, 255], 0);
  const before = Array.from(light);
  assert.deepEqual(darkToLight(light), { inverted: false });
  assert.deepEqual(Array.from(light), before, "not a pixel changed");
});

test("the reader is fetched only when a picture is read, and never by the shop", async () => {
  const door = read("src/lib/pictureText.js");
  assert.match(door, /import\("\.\/readPicture\.js"\)/, "loaded on first use");
  assert.doesNotMatch(door, /^import .*readPicture/m);
  const reader = read("src/lib/readPicture.js");
  assert.doesNotMatch(reader, /https?:\/\/(?!localhost)[^\s"'`]+\.(js|wasm|gz|traineddata)/, "no outside address: the reader's files are the site's own");
  assert.match(reader, /\/ocr\//);
  for (const f of ["src/App.jsx", "src/main.jsx"]) {
    try { assert.doesNotMatch(read(f), /readPicture|tesseract/, `${f} never carries the reader`); } catch (e) { if (e.code !== "ENOENT") throw e; }
  }
});

test("a paste or a drop: the first picture in it, else its text", async () => {
  const { pictureIn, textIn } = await load("src/lib/pictureText.js");
  const png = photo("a.png"), doc = new File(["x"], "a.txt", { type: "text/plain" });
  assert.equal(pictureIn({ files: [doc, png] }), png);
  assert.equal(pictureIn({ files: [], items: [{ kind: "file", type: "image/jpeg", getAsFile: () => png }] }), png);
  assert.equal(pictureIn({ files: [doc], items: [] }), null);
  assert.equal(pictureIn(null), null);
  assert.equal(textIn({ getData: (k) => (k === "text/plain" ? "Ana" : "") }), "Ana");
  assert.equal(textIn(undefined), "");
});

// ── Orders -> the camera beside + Add Order ──
const box = (screen, placeholder) => {
  const [b] = screen.find((n) => n.type === "input" && n.props.placeholder === placeholder);
  assert.ok(b, `a box showing "${placeholder}"`);
  return b;
};
test("Orders: a picture opens New Order with a new client filled in, each box in pink, the picture beside the paste box; nothing saved", async () => {
  const { db, screen } = await ordersTab({ Orders: [], Clients: [] }, { readPicture: async () => FIVE });
  const head = screen.find((n) => n.props.className === "o-head-btns")[0];
  assert.ok(byLabel(screen, "From a picture").some((b) => screen.find((n) => n === b, head).length), "beside + Add Order");
  byLabel(screen, "From a picture")[0].props.onClick(); await settle();
  await choose(screen, fileBox(screen, screen.find((n) => n.props.role === "dialog")[0]));
  assert.equal(box(screen, "e.g. Jane").props.value, "Jordan");
  assert.equal(box(screen, "e.g. Smith").props.value, "Lee");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "jordan.lee@example.com");
  assert.equal(box(screen, "e.g. +1 305 000 0000").props.value, "512-555-0128");
  assert.equal(box(screen, "e.g. 123 Main St").props.value, "2804 Rio Grande St");
  assert.equal(box(screen, "e.g. Miami").props.value, "Austin");
  assert.equal(box(screen, "e.g. FL").props.value, "Texas");
  assert.equal(box(screen, "e.g. 33101").props.value, "78705");
  assert.equal(pinkCount(screen), 9);
  const [paste] = screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box");
  assert.equal(paste.props.value, KEPT, "what it read, tidied, to check against");
  assert.equal(byLabel(screen, "See the picture larger").length, 1, "the picture, small, beside it");
  assert.match(screen.text(), /Read from the picture: first name, last name, email, phone, street, city, state, ZIP, country\. Marked in pink; check them against the picture, then save\./);
  assert.equal(db.writes().length, 0, "nothing saved by the picture itself");
  await screen.press("Clear"); await settle();
  assert.equal(box(screen, "e.g. Jane").props.value, "");
  assert.equal(byLabel(screen, "See the picture larger").length, 0);
  screen.close();
});

test("Orders: Picture in the paste box reads a picture; one with nothing useful says so plainly and keeps it", async () => {
  let words = "Thank you!!\n10:42 AM";
  const { screen } = await ordersTab({ Orders: [], Clients: [] }, { readPicture: async () => words });
  await screen.press("+ Add Order"); await settle();
  const [sel] = screen.find((n) => n.type === "select" && screen.find((o) => o.type === "option" && o.props.value === "__manual__", n).length > 0);
  sel.props.onChange({ target: { value: "__manual__" } }); await settle();
  assert.ok(screen.has("Picture"));
  const pasteFill = () => screen.find((n) => typeof n.props.className === "string" && n.props.className.startsWith("paste-fill") && n.props.className !== "paste-fill-label" && n.type === "div")[0];
  await choose(screen, fileBox(screen, pasteFill()));
  assert.match(screen.text(), /Nothing useful could be read from this picture\. It stays here: tap it to see it larger, and type the details in below\./);
  assert.equal(byLabel(screen, "See the picture larger").length, 1);
  byLabel(screen, "See the picture larger")[0].props.onClick(); await settle();
  assert.ok(screen.find((n) => n.props.role === "dialog" && n.props["aria-label"] === "The picture").length, "seen larger, in a window");
  await screen.press("Close ×"); await settle();
  words = FIVE;
  await choose(screen, fileBox(screen, pasteFill()));
  assert.equal(box(screen, "e.g. Jane").props.value, "Jordan", "a second picture replaces what the first one read");
  const [paste] = screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box");
  assert.equal(paste.props.value, KEPT);
  screen.close();
});

// ── Clients -> the camera beside + Add Client ──
async function clientsTab(readPicture) {
  const db = fakeAdminDb({ Clients: [], Orders: [] });
  const useOnce = await part("src/lib/useOnce.js");
  const Tab = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits({ readPicture })), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) },
    "../components/PasswordInput": nothing, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const screen = draw(Tab);
  await settle();
  return { db, screen };
}
test("Clients: a picture opens New Client filled in and marked, the name as one; Save Client keeps it; the paste box is there for a typed paste too", async () => {
  const { db, screen } = await clientsTab(async () => FIVE);
  byLabel(screen, "From a picture")[0].props.onClick(); await settle();
  assert.match(screen.text(), /New client from a picture/);
  await choose(screen, fileBox(screen, screen.find((n) => n.props.role === "dialog")[0]));
  assert.match(screen.text(), /New Client/);
  assert.equal(box(screen, "e.g. Jane Smith").props.value, "Jordan Lee");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "jordan.lee@example.com");
  assert.equal(box(screen, "e.g. +1 305 000 0000").props.value, "512-555-0128");
  assert.equal(box(screen, "e.g. 123 Main St").props.value, "2804 Rio Grande St");
  assert.equal(box(screen, "e.g. Miami").props.value, "Austin");
  assert.equal(box(screen, "e.g. 33101").props.value, "78705");
  assert.equal(box(screen, "e.g. USA").props.value, "USA");
  assert.equal(pinkCount(screen), 8, "name, email, phone, street, city, state, ZIP, country");
  screen.type(box(screen, "e.g. Jane Smith"), "Jordan A. Lee");
  assert.equal(pinkCount(screen), 7, "the box just fixed is no longer marked");
  assert.equal(db.writes().length, 0, "nothing saved yet");
  await screen.press("Save Client"); await settle();
  const [c] = db.rows.Clients;
  assert.deepEqual([c.name, c.email, c.phone, c.address, c.city, c.state, c.zip, c.country],
    ["Jordan A. Lee", "jordan.lee@example.com", "512-555-0128", "2804 Rio Grande St", "Austin", "TX", "78705", "USA"]);
  screen.close();
});

test("Clients: + Add Client has Paste the collector's details too; Edit Client does not", async () => {
  const { screen } = await clientsTab();
  await screen.press("+ Add Client"); await settle();
  const [paste] = screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box");
  assert.ok(paste);
  paste.props.onPaste({ clipboardData: { files: [], items: [], getData: () => "Ana Demo\nana@example.com\n5 Elm Ct\nAnn Arbor, MI 48104" }, preventDefault() {} }); await settle();
  assert.equal(box(screen, "e.g. Jane Smith").props.value, "Ana Demo");
  assert.equal(box(screen, "e.g. Miami").props.value, "Ann Arbor");
  await screen.press("Clear"); await settle();
  assert.equal(box(screen, "e.g. Jane Smith").props.value, "", "Clear puts the boxes back");
  assert.equal(pinkCount(screen), 0);
  screen.close();
});
