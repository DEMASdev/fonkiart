// Admin screens drawn by themselves for the tests, their own pieces standing in where they are not what
// is tested (the name keeps it out of the test run). FAKE data only.
import { component, draw, load, settle } from "./screen.js";
import { fakeAdminDb } from "./adminFake.js";

export const nothing = { default: () => null };
export const DATA = { items: [], settings: {}, categories: [] };

// Admin -> Orders. sendEmail: what sending an email does (the email itself is not built here).
export async function ordersTab(tables, { opts, sendEmail = async () => {}, onPending } = {}) {
  const db = fakeAdminDb(tables, opts);
  globalThis.window ||= { location: { origin: "https://shop.example" } };
  const Tab = await component("src/admin/OrdersTab.jsx", {
    "../lib/supabase": { BREVO_SENDER: { name: "Test Shop", email: "shop@example.com" } },
    "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ coupons: {}, choose: true, percent: 15 }) },
    "../lib/adminLink": await load("src/lib/adminLink.js"),
    "../utils/helpers": { sendEmail },
    "../lib/adminEmails": { invoiceEmail: () => ({ heading: "Invoice", content: "<p>Invoice</p>" }), statusEmailFor: () => null },
    "../lib/invoiceView": { invoiceLink: (origin, token) => `${origin}/?invoice=${token}`, findArtwork: () => null },
    "../lib/invoiceNumber": await load("src/lib/invoiceNumber.js"),
    "../components/CopyButton": nothing, "./ArtThumb": nothing, "./CouponAsk": nothing, "./CartsLeft": nothing, "./ShipAddressDialog": nothing, "./ShipPanel": nothing,
    "../lib/orderStatus": await load("src/lib/orderStatus.js"),
    "../lib/tracking": await load("src/lib/tracking.js"),
    "../lib/shipAddress": await load("src/lib/shipAddress.js"),
    "../lib/orderRow": await load("src/lib/orderRow.js"),
  });
  const screen = draw(Tab, { data: DATA, action: null, onActionHandled() {}, onPending });
  await settle();
  return { db, screen };
}

