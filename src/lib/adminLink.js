// The links from the daily "Waiting for you" email into Admin -> Orders, with the list they are about
// open: "Didn't finish paying" (Andy, 2026-11-22) or "Left in the cart" (2026-11-23). The server builds
// them (api/_lib/emails.js), App.jsx reads one once on arrival and takes it out of the address bar,
// and Admin still asks for its password on a device that isn't signed in. The list's wish waits in
// this tab until Orders opens (OrdersTab.jsx, CartsLeft.jsx).
const PARAM = "admin";
const LISTS = ["unfinished", "carts"];
const WISH = "fonkiart-open-unfinished";

const listLink = (list) => (site) => `${site}/?${PARAM}=${list}`;
export const unfinishedLink = listLink("unfinished");
export const cartsLink = listLink("carts");

// The address bar's link, "unfinished" or "carts", or null.
export const readAdminLink = (search) => { const list = new URLSearchParams(search).get(PARAM); return LISTS.includes(list) ? list : null; };

// The same address without the link (and everything else kept).
export function withoutAdminLink(search) {
  const q = new URLSearchParams(search);
  q.delete(PARAM);
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}

// fonkiart.com/admin and /admin/, the address Aliana types or bookmarks: vercel.json sends both to /#/admin (the shop
// is one page, so a path of its own would be Vercel's 404), and App.jsx opens Admin for it, which asks for its
// password on a device that isn't signed in. Before 2026-12-15 /admin was a 404 and #/admin opened whatever page
// that browser was on last.
export const ADMIN_DOOR = "#/admin";
export const isAdminDoor = (hash) => /^#\/admin\/?$/.test(String(hash ?? ""));

// A tab already open on the shop sent to #/admin (typed in the address bar, a bookmark, a link; 2026-12-16: it stayed
// on the shop, the door was read only on arrival). App.jsx asks this on every Back, Forward and new #address: the
// browser's entry for #/admin becomes Admin's own (entry(): its state), with #/admin out of the address bar as on
// arrival, and true says "open Admin". Any other address: false, and nothing is touched.
export function takeDoor(win, entry) {
  if (!isAdminDoor(win.location.hash)) return false;
  win.history.replaceState(entry(), "", win.location.pathname + win.location.search);
  return true;
}

// The wish, kept for this tab only. A private window may refuse storage: then the list just
// starts closed, as it always did.
const session = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };
export function askOpenList(list) { try { session()?.setItem(WISH, list); } catch { /* storage refused */ } }
export function wantsOpenList(list) { try { return session()?.getItem(WISH) === list; } catch { return false; } }
export function doneOpenList() { try { session()?.removeItem(WISH); } catch { /* storage refused */ } }
