import { useEffect, useRef, useState } from "react";

// For shoppers who use a screen reader or only a keyboard (2026-12-02 check). Nothing here changes how
// the shop looks: it says what things are, keeps the keyboard inside a window while it is open, closes
// it with Escape, and puts the keyboard back where it was when it closes.

// What the Tab key can land on.
export const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const shownOnScreen = (el) => typeof el.checkVisibility === "function"
  ? el.checkVisibility({ visibilityProperty: true })
  : !!el.getClientRects?.().length;

// The places Tab can stop inside a box, in order: only ones on the screen.
export function tabStops(box) {
  if (!box?.querySelectorAll) return [];
  return [...box.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && shownOnScreen(el));
}

// One key pressed while a window is open. Escape: "close". Tab on the last stop goes round to the
// first, Shift+Tab on the first to the last, and from outside the window (or the window itself) back
// in: "held". Anything else: null (the browser does it as usual).
export function dialogKey(e, box, stops = tabStops(box), at = typeof document === "undefined" ? null : document.activeElement) {
  if (e.key === "Escape" || e.key === "Esc") return "close";
  if (e.key !== "Tab" || !box) return null;
  if (stops.length === 0) { e.preventDefault(); box.focus?.(); return "held"; }
  const first = stops[0], last = stops[stops.length - 1];
  const inside = !!at && at !== box && !!box.contains?.(at);
  if (e.shiftKey && (!inside || at === first)) { e.preventDefault(); last.focus(); return "held"; }
  if (!e.shiftKey && (at === last || (!inside && at !== box))) { e.preventDefault(); first.focus(); return "held"; }
  return null;
}

// The windows open right now, newest last: only the newest one hears the keys.
const open = [];

// A window (a pop-up, the cart's drawer): give its box ref={...} with role="dialog" aria-modal="true"
// tabIndex={-1}. While it is open the keyboard stays inside it and Escape closes it (onClose); as it
// opens the keyboard moves into it (unless something in it took it already, as an autoFocus field);
// once it closes the keyboard goes back to what opened it. on=false: a box that is not a window now.
// ref: the component's own ref for its box, when it has one already (it gets this one back).
export function useDialog(onClose, on = true, ref = null) {
  const own = useRef(null);
  const box = ref || own;
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  // What had the keyboard as it opened: where it goes back to. A window opened from inside another
  // one that closes with it goes back to what opened that one.
  const [from] = useState(() => {
    if (typeof document === "undefined") return null;
    const at = document.activeElement, top = open[open.length - 1];
    return { at, before: top?.box.current?.contains?.(at) ? top.from : null };
  });
  useEffect(() => {
    if (!on || typeof document === "undefined" || typeof document.addEventListener !== "function") return undefined;
    const me = { box, from };
    open.push(me);
    const el = box.current;
    if (el?.focus && !el.contains?.(document.activeElement)) el.focus({ preventScroll: true });
    const key = (e) => {
      if (open[open.length - 1] !== me) return;
      const what = dialogKey(e, box.current);
      if (what === "close") { e.preventDefault(); e.stopPropagation(); close.current?.(); }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      const at = open.indexOf(me);
      if (at >= 0) open.splice(at, 1);
      let back = from;
      while (back && !back.at?.isConnected) back = back.before;
      // Back only if the keyboard is lost (in the window that went, or nowhere): never taken from
      // something the shopper went to since.
      const now = document.activeElement;
      const lost = !now || now === document.body || !now.isConnected || !!el?.contains?.(now);
      if (back?.at?.focus && lost) back.at.focus({ preventScroll: true });
    };
  }, [on, from, box]); // `from` and `box` never change: this runs again only if `on` does
  return box;
}

// Something that is not a button but opens a piece (its picture, its title): reachable with Tab and
// opened with Enter or Space, as a button is. Its click stays as it was.
export function keyPress(fn) {
  return {
    role: "button", tabIndex: 0,
    onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(e); } },
  };
}

// The keyboard to a heading (a new step, a thank-you), so a screen reader says where it is now; with
// no heading, to the box itself.
export function focusHeading(box, sel = "h1, h2") {
  if (!box) return false;
  const h = box.querySelector?.(sel) || box;
  if (typeof h.focus !== "function") return false;
  if (!h.hasAttribute?.("tabindex")) h.setAttribute?.("tabindex", "-1");
  h.setAttribute?.("data-focus-here", "");
  h.focus({ preventScroll: true });
  return true;
}

// What the cart's words say once pieces leave it: gone (the pieces taken out), from the cart as it was.
export function cartNews(cart, gone) {
  const out = cart.filter((i) => gone.includes(i.id));
  const left = cart.length - out.length;
  const what = out.length === 1 ? `${out[0].title || "The piece"} was taken out of your cart.` : `${out.length} pieces were taken out of your cart.`;
  return `${what} ${left === 0 ? "Your cart is empty." : `${left} ${left === 1 ? "piece" : "pieces"} left in your cart.`}`;
}

// Said aloud by a screen reader, politely: the shop's one place for it (App.jsx draws it, empty, from
// the start, so it is there before the words are). The same words twice are said twice.
export const NEWS_ID = "shop-news";
export function say(words) {
  if (typeof document === "undefined") return;
  const el = document.getElementById?.(NEWS_ID);
  if (!el) return;
  el.textContent = "";
  setTimeout(() => { el.textContent = words; }, 60);
}
