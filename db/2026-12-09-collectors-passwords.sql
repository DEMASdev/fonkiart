-- FonkiArt: Collectors Room passwords, scrambled (2026-12-09). Run in Supabase -> SQL Editor.
-- Safe on the live site, before or after the code of 2026-12-09 is live, and safe to run again.
--
-- What it does:
--  1. Proves its own scrambler first, on three published PBKDF2-HMAC-SHA256 test answers. Any mismatch stops
--     everything with an error and NOTHING is changed.
--  2. Every Collectors Room password still kept as the password itself, or as the quick unsalted fingerprint
--     Admin used to save (64 hex letters), becomes "pbkdf2$310000$<salt>$<hash>": PBKDF2-HMAC-SHA256, 310,000
--     rounds, its own random salt, of the password's SHA-256 fingerprint. The collector's password does not
--     change and still works; the shop's code checks this kind (api/_lib/collectorPassword.js) and turns it
--     into its usual scrypt scramble the next time that collector signs in. Rows already scrambled
--     ("scrypt$..." or "pbkdf2$...") and rows with no password are not touched.
--     Each one takes a few seconds (that slowness is the point), so one run stops starting new ones after about
--     20 seconds, to finish well inside the SQL Editor's time. The table at the end says if any are left:
--     then press Run again; each run carries on where the last one stopped.
--  3. Takes away the public key's rights on the Clients table (it already sees no row of it: row security
--     has no rule for it; this is the second lock). The website never reads Clients with the public key.
-- Then it shows the count of each kind, which is what to look for afterwards.
begin;
set local statement_timeout = '5min';
create extension if not exists pgcrypto with schema extensions;
set local search_path = public, extensions;

create or replace function pg_temp.fk_pbkdf2(pw bytea, salt bytea, rounds int) returns bytea
language plpgsql set search_path = public, extensions as $fk$
declare
  u bytea;
  t bit(256);
  h text := '';
begin
  u := hmac(salt || '\x00000001'::bytea, pw, 'sha256');
  t := ('x' || encode(u, 'hex'))::bit(256);
  for i in 2..rounds loop
    u := hmac(u, pw, 'sha256');
    t := t # ('x' || encode(u, 'hex'))::bit(256);
  end loop;
  for k in 0..3 loop
    h := h || lpad(to_hex(substring(t from k * 64 + 1 for 64)::bit(64)::bigint), 16, '0');
  end loop;
  return decode(h, 'hex');
end $fk$;

do $proof$
begin
  if encode(pg_temp.fk_pbkdf2('password'::bytea, 'salt'::bytea, 1), 'hex') <> '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b'
  or encode(pg_temp.fk_pbkdf2('password'::bytea, 'salt'::bytea, 2), 'hex') <> 'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43'
  or encode(pg_temp.fk_pbkdf2('password'::bytea, 'salt'::bytea, 4096), 'hex') <> 'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a' then
    raise exception 'STOPPED, nothing changed: the scrambler failed its own test';
  end if;
end $proof$;

do $scramble$
declare
  r record;
  fp text;
  salt bytea;
  started timestamptz := clock_timestamp();
  n int := 0;
begin
  for r in select id, password from public."Clients"
           where password is not null and password <> ''
             and password not like 'scrypt$%' and password not like 'pbkdf2$%'
           for update
  loop
    exit when clock_timestamp() - started > interval '20 seconds';
    fp := case when r.password ~ '^[0-9a-f]{64}$' then r.password
               else encode(digest(convert_to(r.password, 'UTF8'), 'sha256'), 'hex') end;
    salt := gen_random_bytes(16);
    update public."Clients"
       set password = 'pbkdf2$310000$' || encode(salt, 'hex') || '$' || encode(pg_temp.fk_pbkdf2(convert_to(fp, 'UTF8'), salt, 310000), 'hex')
     where id = r.id and password = r.password;
    n := n + 1;
  end loop;
  raise notice 'Collectors Room passwords scrambled in this run: %', n;
end $scramble$;

revoke all on table public."Clients" from anon, authenticated;
commit;

select case when password is null or password = '' then 'no password'
            when password like 'scrypt$%' then 'scrambled (scrypt)'
            when password like 'pbkdf2$%' then 'scrambled (pbkdf2, becomes scrypt at their next sign-in)'
            else 'NOT YET SCRAMBLED: press Run again' end as "Collectors Room passwords",
       count(*) as clients
from public."Clients"
group by 1
order by 1;
