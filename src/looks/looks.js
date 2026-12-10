// THE SHOP'S THREE LOOKS, on ONE shop (Andy, 2026-12-09, "255bm A"): the same pieces, the same cart and checkout,
// the same piece window, Admin and data. V1 is the default and the official look. A look changes only its own
// header, its own Home and its own sheet; everything else is the shop's one copy.
//
// Which look a page is in is decided ONCE, by the first script in index.html, before the first paint:
// ?look=v1|v2|v3, then the look this browser chose (LOOK_KEY), then v1. It is read here from <html data-look>.
// A look's own parts are loaded only when the page is in it (loadLook), so V1's bundle never carries them.
import { keep } from "../lib/keep";

export const LOOKS = ["v1", "v2", "v3"];
export const DEFAULT_LOOK = "v1";
// Where this browser keeps the look it chose. index.html reads the same key, by name.
export const LOOK_KEY = "fonkiart-look";

// THE FLAG. The look icon (src/looks/LookSwitcher.jsx) shows on the site only while this is true. On since V3 was
// built (2026-12-10); ?look=v1|v2|v3 opens a look all the same.
export const LOOK_SWITCHER_ON = true;

// The look after this one, round the three: V1 -> V2 -> V3 -> V1 (Andy, 2026-12-10: "if you touch it goes to V2 ...
// then V3 then back to V1").
export const nextLook = (look) => LOOKS[(LOOKS.indexOf(look) + 1) % LOOKS.length];

// THE INVITATION to vote and enter the Giveaway (src/components/GiveawayInvite.jsx): once per browser, the first time
// the icon goes from V1 to V2, opened once V2 has loaded (the tap opens the page again, so it waits here as "due").
// Then "shown" (it opened), "exploring" ("Keep exploring", remembered) or "entered". After that, a tap only turns
// the look.
export const INVITE_KEY = "fonkiart-giveaway-invite";
export function stepLook(current, choose = chooseLook) {
  const to = nextLook(current);
  if (current === "v1" && to === "v2" && keep.get(INVITE_KEY) == null) keep.set(INVITE_KEY, "due");
  return choose(to);
}
export const inviteDue = () => keep.get(INVITE_KEY) === "due" && lookNow() === "v2";
export const inviteSeen = (how) => keep.set(INVITE_KEY, how === "entered" || how === "exploring" ? how : "shown");

// The look the page opened in.
export function lookNow() {
  const at = typeof document !== "undefined" ? document.documentElement?.getAttribute("data-look") : null;
  return LOOKS.includes(at) ? at : DEFAULT_LOOK;
}

// A look's own parts ({ Header, Home }, and its sheet), loaded only for that look. V1 has none: it is the shop's own
// pages. A look not built has none either, so it opens as V1.
const PARTS = { v2: () => import("./v2.js"), v3: () => import("./v3.js") };
export const lookBuilt = (look) => look === DEFAULT_LOOK || Object.hasOwn(PARTS, look);

// The parts of the look this page is in, once loaded (null: the shop's own header and Home, V1).
let loaded = null;
export const lookLoaded = () => loaded;

// src/main.jsx asks this before the shop is drawn. V1 (and a look not built yet): null, and the shop is drawn at
// once, exactly as before the looks. A built look: a promise that settles when its parts are in; if they cannot
// load (the network dropped), the page falls back to V1 rather than show nothing.
export function loadLook(look, root) {
  if (look === DEFAULT_LOOK || !Object.hasOwn(PARTS, look)) return null;
  return PARTS[look]().then(
    (parts) => { loaded = parts; },
    () => { loaded = null; (root || document.documentElement).setAttribute("data-look", DEFAULT_LOOK); },
  );
}

// The switcher's choice: kept in this browser, ?look= taken out of the address (it would win over the choice),
// and the page opened again in the new look.
export function chooseLook(look, where = window.location) {
  const to = LOOKS.includes(look) ? look : DEFAULT_LOOK;
  keep.set(LOOK_KEY, to);
  const url = new URL(where.href);
  if (url.searchParams.has("look")) {
    url.searchParams.delete("look");
    where.replace(url.href);
  } else {
    where.reload();
  }
  return to;
}
