-- FonkiArt: a collector may be kept with no email (2026-12-16). Run in Supabase -> SQL Editor.
-- Safe on the live site, before or after the code of 2026-12-16 is live, and safe to run again.
--
-- Why: Andy, 2026-12-16 ("290a"): a collector from a handwritten note, with a name and an address but no email,
-- is kept by name and address; the email-only parts (invoices, order emails, the Collectors Room) skip them.
-- Admin now saves such a card with email = null (never "": two cards with "" would be one email twice).
--
-- Whether this is needed could not be read from the code: no file in db/ creates the Clients table. If the
-- email column already allows null, step 1 changes nothing. Until it runs (if it is needed), Admin says
-- "the shop's database still asks every collector for an email" when a card with no email is saved, and
-- saves nothing.
--
-- What it does:
--  1. Lets Clients.email be empty (null). Any UNIQUE rule on email stays: null never matches null, so any
--     number of collectors may have no email, and two cards still can't share one.
--  2. Shows the column afterwards: is_nullable should read YES.
alter table public."Clients" alter column email drop not null;

select column_name, is_nullable, data_type
  from information_schema.columns
 where table_schema = 'public' and table_name = 'Clients' and column_name = 'email';
