-- FonkiArt (2026-12-03): the day the money came in, so Admin's "Revenue (This Month)" counts a sale in the month it was
-- PAID, not the month it was ordered (Andy: "the day the money came in ! .... bird in hand not flying !").
-- paid_at: written once by the server when an order turns Paid, Shipped or Delivered (api/_lib/paidAt.js), never moved after.
--   Empty on every order paid before this runs: those keep counting on their order date, and the Dashboard says so.
-- Nothing is lost: it only adds one empty column. Until this runs, payments and Admin work exactly as before and the
--   Dashboard counts by order date, saying so on the box.
-- Safe to run on the live site, and safe to run twice.
alter table public."Orders" add column if not exists paid_at timestamptz;
