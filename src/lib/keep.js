// What this browser keeps for the site: which page is open, the cart, who is signed in to Admin. Some
// browsers keep nothing (cookies and site data blocked): just asking then THROWS, and the whole site
// stayed on "Loading Fonkiart…", or went blank. So every part of the site that must never stop because
// of that asks here: a browser that keeps nothing is kept for, in this tab, until it closes.
//
// keep: for good (localStorage). keepTab: for this tab (sessionStorage).
function kept(which) {
  const held = new Map(); // only what the browser wouldn't keep
  const box = () => globalThis[which]; // asking for it can throw too
  return {
    get(key) {
      if (held.has(key)) return held.get(key);
      try { return box().getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { box().setItem(key, String(value)); held.delete(key); } catch { held.set(key, String(value)); }
    },
    remove(key) {
      held.delete(key);
      try { box().removeItem(key); } catch { /* it kept nothing */ }
    },
  };
}

export const keep = kept("localStorage");
export const keepTab = kept("sessionStorage");

// Something kept as JSON; `other` when there is none, or it can't be read.
export function keptJson(key, other) {
  try { return JSON.parse(keep.get(key) ?? "null") ?? other; } catch { return other; }
}
