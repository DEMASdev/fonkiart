// For the tests that draw one of the site's screens by itself (the name keeps it out of the test run:
// npm test takes tests/*.test.js). Each import of the file becomes a read from the stand-ins given, and
// one with none fails, so a test always says what its screen is standing on.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { transformWithOxc } from "vite";
import * as salePrice from "../../src/lib/salePrice.js";
import * as keepLib from "../../src/lib/keep.js";

export const root = new URL("../../", import.meta.url);
export const read = (p) => readFileSync(new URL(p, root), "utf8");
// Loaded when each test runs, so a shop without it fails each test by name, not the whole file.
export const load = async (p) => { assert.ok(existsSync(new URL(p, root)), `${p} is there`); return import(new URL(p, root).href); };

let drawing = null;
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
export const React = {
  useState(init) {
    const d = drawing, n = d.at++;
    if (!(n in d.hooks)) d.hooks[n] = typeof init === "function" ? init() : init;
    return [d.hooks[n], (v) => { d.hooks[n] = typeof v === "function" ? v(d.hooks[n]) : v; d.draw(); }];
  },
  useEffect(fn, deps) {
    const d = drawing, n = d.at++;
    if (d.hooks[n] && same(d.hooks[n].deps, deps)) return;
    const was = d.hooks[n];
    d.hooks[n] = { deps, off: was?.off };
    d.effects.push(() => { d.hooks[n].off?.(); d.hooks[n].off = fn(); });
  },
  useRef(init) { const d = drawing, n = d.at++; return (d.hooks[n] ||= { current: init }); },
  useCallback(fn, deps) { const d = drawing, n = d.at++; if (d.hooks[n] && same(d.hooks[n].deps, deps)) return d.hooks[n].fn; d.hooks[n] = { fn, deps }; return fn; },
  useMemo(fn, deps) { const d = drawing, n = d.at++; if (d.hooks[n] && same(d.hooks[n].deps, deps)) return d.hooks[n].v; d.hooks[n] = { v: fn(), deps }; return d.hooks[n].v; },
};
React.useLayoutEffect = React.useEffect;
const FRAGMENT = Symbol("Fragment");
React.Fragment = FRAGMENT;
const jsx = (type, props) => ({ type, props: props || {} });
globalThis.__screens = {};
let loads = 0;
// One of the site's files, as a module, standing on `given` ({ "../lib/store": {...}, ... }).
export async function part(file, given = {}) {
  assert.ok(existsSync(new URL(file, root)), `${file} is there`);
  const { code } = await transformWithOxc(read(file), file, { lang: "jsx", jsx: { runtime: "automatic" } });
  const key = `${file} ${++loads}`;
  const all = globalThis.__screens[key] = { react: React, "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: FRAGMENT }, ...given };
  // The Admin form's words and checks (src/lib/artForm.js) are pure too: always the real ones. Read only when
  // a screen imports them, so a test can still draw a shop from before the file existed.
  for (const [, from] of code.matchAll(/^import\s+.+?\s+from\s+"([^"]+)";?[ \t]*$/gm)) {
    if (!(from in all) && /^(\.\.?\/)+(lib\/)?artForm(\.js)?$/.test(from)) all[from] = await import(new URL("src/lib/artForm.js", root).href);
    // So is the shop's hanging by collection (src/lib/byCollection.js): always the real one.
    if (!(from in all) && /^(\.\.?\/)+(lib\/)?byCollection(\.js)?$/.test(from)) all[from] = await import(new URL("src/lib/byCollection.js", root).href);
    // So is the shop's own Back (src/lib/shopBack.js): with no page name given, it never touches the history.
    if (!(from in all) && /^(\.\.?\/)+(lib\/)?shopBack(\.js)?$/.test(from)) all[from] = await import(new URL("src/lib/shopBack.js", root).href);
    // So is the Animations switch (motion, below): on, unless a test turns it off.
    if (!(from in all) && /^(\.\.?\/)+(lib\/)?motion(\.js)?$/.test(from)) all[from] = await motion();
    // So is every street box (src/components/AddressBox.jsx): the real one, asking nothing of the network (no address is
    // found); a test that wants suggestions gives its own (tests/addressCheck.test.js).
    if (!(from in all) && /^(\.\.?\/)+(components\/)?AddressBox(\.jsx)?$/.test(from)) all[from] = await addressBox();
  }
  const body = code.replace(/^import\s+"[^"]+\.css";?[ \t]*$/gm, "").replace(/^import\s+(.+?)\s+from\s+"([^"]+)";?[ \t]*$/gm, (line, names, from) => {
    // The shop's one price rule is pure (no screen, no network): it is always the real one, never a stand-in.
    if (!(from in all) && /^(\.\.?\/)+(lib\/)?salePrice(\.js)?$/.test(from)) all[from] = salePrice;
    if (!(from in all)) throw new Error(`${file} imports "${from}", and this test has no stand-in for it`);
    const m = names.match(/^([\w$]+)?\s*,?\s*(?:\{([^}]*)\})?$/);
    const mod = `globalThis.__screens[${JSON.stringify(key)}][${JSON.stringify(from)}]`;
    return [m[1] && `const ${m[1]} = ${mod}.default;`, m[2] && `const {${m[2].replace(/\s+as\s+/g, ": ")}} = ${mod};`].filter(Boolean).join(" ");
  });
  assert.doesNotMatch(body, /^\s*import[\s{]/m, `${file}: an import was left unread`);
  return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(body)}`);
}
export const component = async (file, given, name = "default") => (await part(file, given))[name];
// The footer's Animations switch (src/lib/motion.js): the real one, standing on the stand-in React and the real keep,
// and ONE for the whole test file, so every screen drawn sees the same switch. A test that turns it off turns it back on.
let motionOnce = null;
export const motion = () => (motionOnce ||= part("src/lib/motion.js", { "./keep": keepLib }));
let boxOnce = null;
export const NO_ADDRESSES = { findAddresses: async () => ({ found: [], from: "" }) };
// The street box, on the real address rules (src/lib/addressMatch.js), with `find` standing in for the server.
export const addressBox = async (find = null) => {
  const given = async (f) => ({ "../lib/addressMatch": await load("src/lib/addressMatch.js"), "../lib/addressFind": f });
  return find ? part("src/components/AddressBox.jsx", await given(find)) : (boxOnce ||= part("src/components/AddressBox.jsx", await given(NO_ADDRESSES)));
};

// Drawn, with its state kept between draws. A component of its own inside it keeps its own state (by its
// place on the screen, and its key).
// An effect's clean-up, run when a screen goes. Only an effect's own: a state value may well hold an "off" of its own.
const stop = (h) => { if (h && typeof h === "object" && "deps" in h && typeof h.off === "function") h.off(); };
export function draw(Component, props = {}) {
  const inner = new Map();
  let seen = null;
  const inside = (type, p, at) => {
    const key = `${at} ${type.name} ${p.key ?? ""}`;
    seen.add(key);
    const kid = inner.get(key) || { hooks: [], effects: [], draw: () => d.draw() };
    inner.set(key, kid);
    const outer = drawing; drawing = kid; kid.at = 0;
    try { return type(p); } finally { drawing = outer; }
  };
  const flat = (n, at = "0") => n == null || typeof n === "boolean" ? [] : Array.isArray(n) ? n.flatMap((x, i) => flat(x, `${at}.${i}`)) : typeof n === "object"
    ? typeof n.type === "function" ? flat(inside(n.type, n.props, at), `${at}>`) : n.type === FRAGMENT ? flat(n.props.children, at) : [{ type: n.type, props: n.props, children: flat(n.props.children, at) }]
    : [String(n)];
  const d = { hooks: [], effects: [], at: 0, tree: null, drawn: 0 };
  d.draw = () => {
    if (d.closed) return;
    const outer = drawing; drawing = d; d.at = 0; d.drawn += 1;
    seen = new Set();
    try { d.tree = { type: "#", props: {}, children: flat(Component(d.props)) }; } finally { drawing = outer; }
    for (const [key, kid] of inner) if (!seen.has(key)) { kid.hooks.forEach(stop); inner.delete(key); }
    for (const run of [...d.effects.splice(0), ...[...inner.values()].flatMap(k => k.effects.splice(0))]) run();
  };
  d.props = props;
  d.draw();
  const find = (want, n = d.tree) => typeof n === "string" ? [] : [...(want(n) ? [n] : []), ...n.children.flatMap((x) => find(want, x))];
  const text = (n = d.tree) => typeof n === "string" ? n : n.children.map((x) => text(x)).join(/^(p|div|h1|h2|h3|li|td|tr|#)$/.test(n.type) ? " " : "");
  const words = (n) => text(n).replace(/\s+/g, " ").trim();
  const button = (label) => { const [b] = find((n) => n.type === "button" && words(n) === label); assert.ok(b, `a button "${label}" among: ${find((n) => n.type === "button").map(words).join(" | ")}`); return b; };
  return {
    find, text: words, button, press: (label) => button(label).props.onClick({ preventDefault() {}, stopPropagation() {} }),
    buttons: () => find((n) => n.type === "button").map(words),
    has: (label) => find((n) => n.type === "button").some((n) => words(n) === label),
    type: (n, value) => n.props.onChange({ target: { value } }),
    alerts: () => find((n) => n.props.role === "alert").map(words),
    give: (more) => { d.props = { ...d.props, ...more }; d.draw(); },
    close: () => { d.closed = true; for (const kid of [d, ...inner.values()]) kid.hooks.forEach(stop); },
  };
}
export const settle = async () => { for (let k = 0; k < 8; k++) await new Promise((r) => setImmediate(r)); };

export async function quiet(fn) {
  const keep = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  for (const k of Object.keys(keep)) console[k] = () => {};
  try { return await fn(); } finally { Object.assign(console, keep); }
}
