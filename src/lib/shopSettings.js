import { keep, keptJson } from "./keep.js";

// The shop's settings (Admin -> Settings: the Zelle, Venmo and Cash App boxes, the coupon %, the links,
// the categories), read from the shop and saved to it.
// The site NEVER saves them by itself. It used to, whenever it couldn't read them: one failed read in
// the browser signed in to Admin wrote that browser's old copy, or the built-in ones, over the shop's
// real ones (the Cash App and the social links blank again). A read that fails now changes nothing:
// the page goes on with what it has, and until a read has worked Admin can't save over them either.
const ROW = 1;
const NAV = "fonkiart-nav-visible"; // which menu links show: this browser's own, never the shop's row

export const SETTINGS_UNREAD = "The shop's settings couldn't be read just now, so nothing was saved and nothing changed. Reload the page, then try again.";

// db: the public client (reads). admin: the signed-in one (writes). otherCategories: for a shop that has none.
export function shopSettings({ db, admin, otherCategories = [] }) {
  let read = false;
  return {
    // { settings, categories }, or null when they couldn't be read.
    async load() {
      if (!db) return null;
      try {
        const { data: row, error } = await db.from("Settings").select("*").eq("id", ROW).single();
        if (error) throw error;
        if (!row) return null;
        const { id: _id, categories, ...settings } = row;
        settings.navVisible = keptJson(NAV, {});
        read = true;
        return { settings, categories: Array.isArray(categories) ? categories : otherCategories };
      } catch (e) {
        console.error("Settings load:", e?.message || e);
        return null;
      }
    },
    // payOff and paypalHandle: the "Offer at checkout" switches and the shop's PayPal, the server's own
    // (src/lib/payOff.js), never a column of this row: a field the row has no column for would fail the whole save.
    async save({ navVisible, payOff: _payOff, paypalHandle: _paypal, ...settings }, categories) {
      if (db && !read) throw new Error(SETTINGS_UNREAD);
      if (navVisible !== undefined) keep.set(NAV, JSON.stringify(navVisible));
      if (!db) return;
      const { error } = await admin.from("Settings").upsert({ id: ROW, ...settings, categories }, { onConflict: "id" });
      if (error) { console.error("Settings save:", error); throw error; }
    },
  };
}
