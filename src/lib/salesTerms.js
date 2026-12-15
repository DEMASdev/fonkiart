import { SHOP_EMAIL } from "./shopEmail.js";

// What a buyer is told before paying, on the checkout's payment step (CheckoutModal.jsx), and again in
// the email after paying (api/_lib/emails.js orderBuyer and paymentReceived, cartEmails.js cartReceived).
// Andy, 2026-12-02: "all sales are final". A damaged piece: the words he picked the same day (110bm).
export const SALES_FINAL = "All sales are final.";
export const DAMAGED = `If your piece arrives damaged, email ${SHOP_EMAIL} with photos within 48 hours of delivery and we'll replace it or refund you.`;
export const SALES_TERMS = `${SALES_FINAL} ${DAMAGED}`;

// Under the invoice's total: the shop pays to send the piece (Andy, 2026-12-14: "for now we pay shipping ... first free
// for the client"). One sentence, read by the invoice page (src/pages/InvoicePage.jsx, on the computer's side and the
// phone's strip) and the invoice email (src/lib/adminEmails.js invoiceEmail) alike, by one rule: "" for a pickup or
// hand delivery (src/lib/tracking.js isPickup), where nothing ships. No charge is ever named: there is none.
export const SHIP_FREE = "Shipping is included, with our compliments.";
export const shipFreeLine = (pickup) => (pickup ? "" : SHIP_FREE);
