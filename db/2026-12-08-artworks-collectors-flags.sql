-- FonkiArt (2026-12-08): the two flags Admin's "Add to Gallery" (and every Artworks save) has sent since 2026-06-06,
-- which the live Artworks table did not have, so every save failed.
-- isCollectorsOnly: the piece shows only in the Collectors' room.   isEarlyAccess: the collectors see it early.
--   Both default to false, so every piece already in the shop stays exactly as it is (public, not early).
-- Orders.paid_at (db/2026-12-03-paid-at.sql) is repeated here so one paste leaves nothing out: it is a no-op where it exists.
-- Nothing is lost: it only adds empty columns. The last line asks the API to reload its picture of the tables.
-- Safe to run on the live site, and safe to run twice.
-- RUN by Andy on 2026-12-08 (the live check, tools/schema-check.mjs, found no other column missing).
alter table public."Artworks" add column if not exists "isCollectorsOnly" boolean not null default false;
alter table public."Artworks" add column if not exists "isEarlyAccess" boolean not null default false;
alter table public."Orders" add column if not exists paid_at timestamptz;
notify pgrst, 'reload schema';
