// A tab already open on the shop, sent to fonkiart.com/#/admin (typed in the address bar, a bookmark, a link), opens
// Admin. Before 2026-12-16 App.jsx read #/admin only as the shop opened, so such a tab stayed on the shop (on Catalog
// it even fell back to the home page). Now the new entry for #/admin becomes Admin's own, #/admin comes out of the
// address bar as on arrival, Back goes to the page before it, and Forward comes back to Admin. Admin still asks for
// its own password: nothing here signs anyone in. Any other #address is read as before.
// Run from App.jsx's own lines (as tests/wayBack.test.js and tests/shopBack.test.js run them), on a small browser.
// Each test but the controls fails on 50eaac5. Run: node --test tests/adminDoorHash.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
let fresh = 0;
const lib = (p) => import(`${new URL(p, root).href}?door${++fresh}`);

// A browser tab: its entries (address and state), Back, Forward, and a typed #address. Listeners heard in the order
// they were added; one may stop the rest (stopImmediatePropagation), as a real browser does.
function browser(start) {
  const b = { entries: [{ url: start, state: null }], at: 0, listeners: [] };
  const split = (url) => { const u = new URL(url, "https://shop.example"); return { pathname: u.pathname, search: u.search, hash: u.hash, href: u.href }; };
  const cur = () => b.entries[b.at];
  const fire = (type, state) => {
    let stopped = false;
    const e = { type, state, stopImmediatePropagation() { stopped = true; } };
    for (const l of [...b.listeners]) { if (l.type !== type) continue; l.fn(e); if (stopped) break; }
  };
  b.window = {
    get location() { return split(cur().url); },
    history: {
      get state() { return cur().state; },
      pushState(state, _t, url) { b.entries.splice(b.at + 1, Infinity, { url: url ?? cur().url, state }); b.at++; },
      replaceState(state, _t, url) { b.entries[b.at] = { url: url ?? cur().url, state }; },
      back() { if (b.at > 0) { b.at--; fire("popstate", cur().state); } },
      forward() { if (b.at < b.entries.length - 1) { b.at++; fire("popstate", cur().state); } },
    },
    addEventListener(type, fn) { b.listeners.push({ type, fn }); },
    removeEventListener(type, fn) { b.listeners = b.listeners.filter((l) => !(l.type === type && l.fn === fn)); },
  };
  // Typed in the address bar: a new entry, popstate (no state), then hashchange.
  b.typeHash = (hash) => {
    const was = split(cur().url);
    b.entries.splice(b.at + 1, Infinity, { url: `${was.pathname}${was.search}${hash}`, state: null }); b.at++;
    fire("popstate", null);
    if (split(cur().url).hash !== was.hash) fire("hashchange", null);
  };
  b.url = () => { const l = split(cur().url); return l.pathname + l.search + l.hash; };
  return b;
}

// App.jsx, as it keeps the history: its layout effect and its listeners' effect, run from its own lines.
async function app(start = "/", page = "home") {
  const src = read("src/App.jsx");
  const push = src.match(/useLayoutEffect\(\(\) => \{\n( {4}shown\.current = \{ page, adminTab \};[\s\S]*?)\n {2}\}, \[page, adminTab\]\);/);
  const listen = src.match(/\n {2}useEffect\(\(\) => \{\n( {4}const onPopState = \(e\) => \{[\s\S]*?)\n {2}\}, \[\]\);/);
  assert.ok(push && listen, "App.jsx keeps the history in a layout effect and its listeners");
  const { firstEntry, newEntry, samePageAgain } = await lib("src/lib/backInside.js");
  const door = await lib("src/lib/adminLink.js");
  const b = browser(start);
  const saved = globalThis.window;
  globalThis.window = b.window; // backInside.js reads the tab's own history
  const a = { page, adminTab: "dashboard", signedIn: false };
  const refs = { shown: { current: null }, isFirstRender: { current: true }, fromPopState: { current: false } };
  const effect = new Function("page", "adminTab", "shown", "isFirstRender", "fromPopState", "firstEntry", "newEntry", "samePageAgain", "history", "window", push[1]);
  const drawn = () => effect(a.page, a.adminTab, refs.shown, refs.isFirstRender, refs.fromPopState, firstEntry, newEntry, samePageAgain, b.window.history, { location: { href: b.window.location.href } });
  const set = (what) => (v) => { if (Object.is(a[what], v)) return; a[what] = v; drawn(); };
  const names = ["samePageAgain", "history", "shown", "fromPopState", "setPage", "setAdminTabState", "window", "newEntry", "takeDoor", "isAdminDoor"];
  const listeners = new Function(...names, listen[1]);
  drawn();
  const off = listeners(samePageAgain, b.window.history, refs.shown, refs.fromPopState, set("page"), set("adminTab"), b.window, newEntry, door.takeDoor, door.isAdminDoor);
  a.go = set("page");
  a.done = () => { off?.(); globalThis.window = saved; };
  return { a, b };
}

test("the rule: #/admin is taken as Admin's own entry, out of the address bar; any other address is left alone", async () => {
  const { takeDoor } = await lib("src/lib/adminLink.js");
  for (const [url, taken] of [["/#/admin", true], ["/?ref=x#/admin/", true], ["/", false], ["/#/admins", false], ["/#admin-reset=abc", false], ["/#access_token=x", false]]) {
    const b = browser("/");
    b.window.history.replaceState(null, "", url);
    let asked = 0;
    assert.equal(takeDoor(b.window, () => { asked++; return { page: "admin" }; }), taken, url);
    assert.equal(asked, taken ? 1 : 0, `${url}: Admin's entry made only for the door`);
    if (taken) assert.deepEqual([b.url(), b.window.history.state], [url.replace(/#.*$/, ""), { page: "admin" }]);
    else assert.deepEqual([b.url(), b.window.history.state], [url, null], `${url}: untouched`);
  }
});

test("a tab on the shop's home page, #/admin typed: Admin opens, the address bar is clean; Back: the shop; Forward: Admin", async () => {
  const { a, b } = await app("/", "home");
  try {
    b.typeHash("#/admin");
    assert.equal(a.page, "admin", "Admin opens (it asks for its own password)");
    assert.equal(b.url(), "/", "#/admin out of the address bar, as on arrival");
    assert.equal(a.signedIn, false, "nobody signed in by the door");
    assert.equal(b.entries.length, 2, "one entry for Admin, no extra");
    b.window.history.back();
    assert.equal(a.page, "home", "Back: the shop, where the tab was");
    b.window.history.forward();
    assert.equal(a.page, "admin", "Forward: Admin again");
  } finally { a.done(); }
});

test("from a collection on the shop: #/admin opens Admin, and Back lands on the shop page it came from, not the home page", async () => {
  const { a, b } = await app("/", "home");
  try {
    a.go("catalog");
    b.typeHash("#/admin");
    assert.equal(a.page, "admin");
    b.window.history.back();
    assert.equal(a.page, "catalog");
  } finally { a.done(); }
});

test("control: any other #address is read as before (the shop's own Back), and left in the address bar", async () => {
  const { a, b } = await app("/", "home");
  try {
    a.go("catalog");
    b.typeHash("#somewhere");
    assert.equal(a.page, "home", "an address that is not the door: the home page, as before");
    assert.equal(b.url(), "/#somewhere");
  } finally { a.done(); }
});

test("already in Admin, #/admin typed again: Admin stays (before, the tab fell back to the shop's home page)", async () => {
  const { a, b } = await app("/", "home");
  try {
    a.go("admin");
    const pages = b.entries.length;
    b.typeHash("#/admin");
    assert.equal(a.page, "admin");
    assert.equal(b.url(), "/");
    assert.equal(b.entries.length, pages + 1, "the browser's own new entry, made Admin's");
  } finally { a.done(); }
});

test("App.jsx: the door is heard before Back and Forward, on popstate and on hashchange, and never signs anyone in", () => {
  const app = read("src/App.jsx");
  const listen = app.match(/\n {2}useEffect\(\(\) => \{\n( {4}const onPopState = \(e\) => \{[\s\S]*?)\n {2}\}, \[\]\);/)[1];
  const order = ["addEventListener(\"popstate\", openDoor)", "addEventListener(\"hashchange\", openDoor)", "addEventListener(\"popstate\", onPopState)"].map((s) => listen.indexOf(s));
  assert.ok(order.every((i) => i > 0) && order[0] < order[2] && order[1] < order[2], "the door first, then Back and Forward");
  assert.match(listen, /removeEventListener\("popstate", openDoor\)/);
  assert.match(listen, /removeEventListener\("hashchange", openDoor\)/);
  assert.doesNotMatch(listen, /setAdminAuthed|adminHasToken|setAuthed/, "the door opens Admin's own sign-in, nothing more");
});
