import { SHOP_EMAIL } from "./shopEmail.js";

// What a buyer is told before paying, on the checkout's payment step (CheckoutModal.jsx), and again in
// the email after paying (api/_lib/emails.js orderBuyer and paymentReceived, cartEmails.js cartReceived).
// Andy, 2026-12-02: "all sales are final". A damaged piece: the words he picked the same day (110bm).
// Nothing about shipping costs: Andy ruled the shop pays shipping and says nothing about it.
export const SALES_FINAL = "All sales are final.";
export const DAMAGED = `If your piece arrives damaged, email ${SHOP_EMAIL} with photos within 48 hours of delivery and we'll replace it or refund you.`;
export const SALES_TERMS = `${SALES_FINAL} ${DAMAGED}`;
