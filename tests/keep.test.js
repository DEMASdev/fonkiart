// A browser that keeps nothing (cookies and site data blocked): asking it THROWS. The whole site used to
// stay on "Loading Fonkiart…", or go blank (src/lib/keep.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { load, read, root } from "./parts/screen.js";

const plant = (name, value) => Object.defineProperty(globalThis, name, typeof value === "function" ? { get: value, configurable: true } : { value, configurable: true, writable: true });
async function withStores(value, fn) {
  const was = ["localStorage", "sessionStorage"].map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]);
  for (const [n] of was) plant(n, value);
  try { return await fn(await load("src/lib/keep.js")); } finally { for (const [n, d] of was) { if (d) Object.defineProperty(globalThis, n, d); else delete globalThis[n]; } }
}
const box = (over = {}) => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), ...over }; };

test("an ordinary browser: kept where it always was", async () => {
  const b = box();
  await withStores(b, ({ keep, keptJson }) => {
    keep.set("k1", 5);
    assert.deepEqual([b.m.get("k1"), keep.get("k1"), keep.get("none")], ["5", "5", null]);
    keep.remove("k1");
    assert.deepEqual([b.m.has("k1"), keep.get("k1")], [false, null]);
    keep.set("j", JSON.stringify([1, 2]));
    assert.deepEqual([keptJson("j", []), keptJson("none", [])], [[1, 2], []]);
    b.m.set("j", "{ not json");
    assert.deepEqual(keptJson("j", ["other"]), ["other"]);
    b.m.set("j", "null");
    assert.deepEqual(keptJson("j", []), [], "null is none");
  });
});

for (const [why, value] of [
  ["asking for it throws", () => { throw new DOMException("denied", "SecurityError"); }],
  ["there is none", null],
  ["every use of it throws", box({ getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); }, removeItem() { throw new Error("no"); } })],
]) {
  test(`a browser that keeps nothing (${why}): nothing throws, and it is remembered in this tab`, async () => {
    await withStores(value, ({ keep, keepTab, keptJson }) => {
      for (const k of [keep, keepTab]) {
        assert.equal(k.get(`a ${why}`), null);
        k.set(`a ${why}`, "1");
        assert.equal(k.get(`a ${why}`), "1");
        k.remove(`a ${why}`);
        assert.equal(k.get(`a ${why}`), null);
      }
      assert.deepEqual(keptJson(`none ${why}`, ["other"]), ["other"]);
    });
  });
}

test("a full browser: what can't be written is remembered in this tab, and the old value never comes back", async () => {
  let full = true;
  const b = box();
  const write = b.setItem;
  b.setItem = (k, v) => { if (full) throw new DOMException("full", "QuotaExceededError"); write(k, v); };
  b.m.set("cart full", "old");
  await withStores(b, ({ keep }) => {
    keep.set("cart full", "new");
    assert.deepEqual([keep.get("cart full"), b.m.get("cart full")], ["new", "old"]);
    full = false;
    keep.set("cart full", "newer");
    assert.deepEqual([keep.get("cart full"), b.m.get("cart full")], ["newer", "newer"]);
  });
});

test("everything the site can't start without asks that way: nowhere else is the browser asked outside a try", () => {
  const files = [];
  const walk = (dir) => { for (const d of readdirSync(new URL(`${dir}/`, root), { withFileTypes: true })) { if (d.isDirectory()) walk(`${dir}/${d.name}`); else if (/\.jsx?$/.test(d.name)) files.push(`${dir}/${d.name}`); } };
  walk("src");
  assert.ok(files.length > 60, "control: the site's files are read");
  const bare = [];
  for (const f of files) {
    const lines = read(f).split("\n");
    lines.forEach((l, i) => {
      if (!/\b(localStorage|sessionStorage)\b/.test(l) || /^\s*(\/\/|\*|\/\*)/.test(l) || !/(localStorage|sessionStorage)\s*\.|(localStorage|sessionStorage)\[/.test(l)) return;
      // in a try on that line, or opened a few lines above and not closed yet
      const above = lines.slice(Math.max(0, i - 8), i + 1).join("\n");
      if (/try\s*\{[^}]*\b(localStorage|sessionStorage)\b/.test(above)) return;
      bare.push(`${f}:${i + 1} ${l.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(bare, []);
});
