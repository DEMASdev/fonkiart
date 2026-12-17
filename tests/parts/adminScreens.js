// Admin screens drawn by themselves for the tests, their own pieces standing in where they are not what
// is tested (the name keeps it out of the test run). FAKE data only.
import { component, draw, load, part, settle } from "./screen.js";
import { fakeAdminDb } from "./adminFake.js";

export const nothing = { default: () => null };
export const DATA = { items: [], settings: {}, categories: [] };

// Admin -> Orders. sendEmail: what sending an email does (the email itself is not built here). adminAction: the
// server's answers (the coupons' by default; Orders' shipping costs read as none). data: what App hands Admin
// (DATA by default: no settings, so no PayPal saved).
// "From a picture" (PictureIntake.jsx, and the Picture in PasteToFill.jsx): the real screens and the real paste and drop
// helpers, on a stand-in reader (no tesseract in the tests). readPicture(file) -> the text it "read"; by default nothing.
export const pictureReader = async (readPicture = async () => "") => {
  const real = await load("src/lib/pictureText.js");
  return { readPictureText: (file, onStep, opts) => readPicture(file, onStep, opts), pictureIn: real.pictureIn, textIn: real.textIn };
};
// The handwriting reader (src/lib/aiReader.js): off (no key on the server, nothing sent anywhere) unless a test gives
// its own, e.g. the real one on a made-up server (tests/aiReader.test.js).
export const AI_OFF = { aiReaderOn: async () => false, smarterRead: async () => null, costWords: () => "", aiFacts: () => [] };
// The one way every door reads a picture (src/lib/readDetails.js): the real one, on the reader and the handwriting
// reader given.
export const readDetailsOn = (pictureText, ai = AI_OFF) => part("src/lib/readDetails.js", { "./pictureText": pictureText, "./aiReader": ai });
// "From Telegram" (TelegramDrafts.jsx): quiet (nothing waiting) unless telegram, the server's answers for it, is given.
export async function addressBits({ readPicture, telegram, ai = AI_OFF } = {}) {
  const usStates = await load("src/lib/usStates.js");
  const pictureText = await pictureReader(readPicture);
  const readDetails = await readDetailsOn(pictureText, ai);
  return {
    "./StatePicker": await part("src/admin/StatePicker.jsx", { "../lib/usStates": usStates }),
    "./PasteToFill": await part("src/admin/PasteToFill.jsx", { "../lib/pasteContact": await load("src/lib/pasteContact.js"), "../lib/pictureText": pictureText, "../lib/aiReader": ai, "../lib/readDetails": readDetails, "./InfoTip": await part("src/admin/InfoTip.jsx") }),
    "./PictureIntake": await part("src/admin/PictureIntake.jsx", { "../lib/pictureText": pictureText, "../lib/aiReader": ai, "../lib/readDetails": readDetails }),
    "./TelegramDrafts": telegram ? await part("src/admin/TelegramDrafts.jsx", { "../lib/adminDb": { adminAction: telegram }, "../lib/readDetails": readDetails, "../lib/aiReader": ai, "../lib/pasteContact": await load("src/lib/pasteContact.js") }) : nothing,
  };
}
const COUPONS = async () => ({ coupons: {}, choose: true, percent: 15 });
// parts: stand-ins of a test's own, in place of the ones below (e.g. the Ship window's address step and its ShipPanel).
export async function ordersTab(tables, { opts, sendEmail = async () => {}, onPending, adminAction = COUPONS, data = DATA, readPicture, telegram, ai, parts = {} } = {}) {
  const db = fakeAdminDb(tables, opts);
  globalThis.window ||= { location: { origin: "https://shop.example" } };
  const shipCost = await load("src/lib/shipCost.js");
  const Tab = await component("src/admin/OrdersTab.jsx", {
    "../lib/supabase": { BREVO_SENDER: { name: "Test Shop", email: "shop@example.com" } },
    "../lib/adminDb": { adminDb: db.adminDb, adminAction },
    // What shipping cost the shop (ShipCost.jsx): the real screen, on the same server answers.
    "./ShipCost": await part("src/admin/ShipCost.jsx", { "../lib/adminDb": { adminAction }, "../lib/shipCost": shipCost, "../lib/shipLabel": await load("src/lib/shipLabel.js"), "./InfoTip": nothing }),
    "../lib/shipCost": shipCost,
    "../lib/adminLink": await load("src/lib/adminLink.js"),
    "../utils/helpers": { sendEmail },
    "../lib/adminEmails": { invoiceEmail: () => ({ heading: "Invoice", content: "<p>Invoice</p>" }), statusEmailFor: () => null },
    "../lib/invoiceView": { invoiceLink: (origin, token) => `${origin}/?invoice=${token}`, findArtwork: () => null },
    "../lib/invoiceNumber": await load("src/lib/invoiceNumber.js"),
    "../components/CopyButton": nothing, "./ArtThumb": nothing, "./CouponAsk": nothing, "./CartsLeft": nothing, "./ShipAddressDialog": nothing, "./ShipPanel": nothing,
    // The order's window: the real one, so what opens in it is tested where it shows.
    "./OrderDialog": await part("src/admin/OrderDialog.jsx", { "./ArtThumb": nothing }),
    // The State box and Paste to fill: the real ones, on the real state list and the real reading of a paste.
    ...(await addressBits({ readPicture, telegram, ai })),
    "../lib/orderStatus": await load("src/lib/orderStatus.js"),
    "../lib/tracking": await load("src/lib/tracking.js"),
    "../lib/shipAddress": await load("src/lib/shipAddress.js"),
    "../lib/orderRow": await load("src/lib/orderRow.js"),
    // Which ways to pay the shop has saved: the real rule, the one the Cart's checkout reads.
    "../lib/payWays": await load("src/lib/payWays.js"),
    ...parts,
  });
  const screen = draw(Tab, { data, action: null, onActionHandled() {}, onPending });
  await settle();
  return { db, screen };
}

