// The shop's email, everywhere a buyer sees one: the site's pages and windows, and the emails buyers get
// (Andy, 2026-12-02: "support@fonkiart.com which should go to fonkiart@gmail.com !"). One place, so it can
// never again be two addresses. It is NOT:
//  - the Zelle payee (Settings' "Zelle Email or Phone", zelleContact): money goes wherever Zelle has it
//    registered, so the Zelle line keeps that, and nothing else reads it;
//  - where the shop's own notices go, or who may sign in as Admin (adminSecret.js / adminAuth.js ADMIN_EMAIL);
//  - the address the emails are sent from (BREVO_SENDER, set on Vercel, not here).
// The server's emails read it from here too (api/_lib/emails.js), so it has no second copy.
export const SHOP_EMAIL = "support@fonkiart.com";
