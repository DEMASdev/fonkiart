// Keep-alive for the Fonkiart services that switch off when idle.
// Added 2026-12-01 — the same pattern as DEMASdev/isaap (api/keepalive.js + the
// Brevo block in api/contact.js). Public GET, no sign-in, returns no data.
//
//   GET /api/keepalive              -> Supabase, a check by hand. Fonkiart's database
//                                      is already used every day by the reminders cron
//                                      in vercel.json (/api/cron/reminders, 13:00 UTC:
//                                      it reads the orders and requests), so no second
//                                      cron is added. The Free plan pauses a project
//                                      after 7 idle days.
//   GET /api/keepalive?what=brevo   -> Brevo key "fonkiart-site". Driven every 30
//                                      days by .github/workflows/key-care.yml.
//                                      Brevo switches off an API key that "hasn't
//                                      made a successful API call in 90 days".
//   GET /api/keepalive?what=auth    -> Brevo SMTP key "supabase-auth": ONE monthly
//                                      check email to Andy's test login (below).
//                                      Driven every 30 days by key-care.yml too.
//
// SUPABASE: one tiny service-role READ (a head count on `Artworks`, the table
// the shop is built on; capital A, as in catalog-feed.js). ISAAP writes a timestamp instead, because a write is
// activity under any definition; Fonkiart has no spare row to write to. If a
// pause ever happens anyway, add a one-row `keepalive` table and UPDATE it here.
//
// BREVO: ONE read-only call (GET /v3/smtp/statistics/aggregatedReport?days=1).
// It SENDS NO EMAIL; the statistics never leave this function.
//
// ABUSE: the worst anyone can do is cause one small read, or (?what=auth) one
// email to Andy's own test login every 20 days. A good answer is reused for
// 60s per warm instance, so hammering cannot burn a limit.
// Function budget: this is the 8th file in api/ (Hobby cap is 12).
import { getServiceClient } from "./_lib/supabaseAdmin.js";
import { readNote, writeNote } from "./_lib/systemNote.js";
import { findAuthUser } from "./_lib/customerReset.js";

const REUSE_MS = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const lastGood = {};   // what -> { at, body }

async function supabase() {
  const db = getServiceClient();
  if (!db) return [500, { ok: false, error: "Supabase not configured" }];
  const { error } = await db.from("Artworks").select("id", { count: "exact", head: true });
  if (error) return [500, { ok: false, error: String(error.message || error).slice(0, 120) }];
  return [200, { ok: true, what: "supabase", checkedAt: new Date().toISOString() }];
}

async function brevo() {
  const key = process.env.BREVO_API_KEY;
  if (!key) return [500, { ok: false, error: "BREVO_API_KEY not configured" }];
  const r = await fetch("https://api.brevo.com/v3/smtp/statistics/aggregatedReport?days=1", {
    method: "GET",
    headers: { "api-key": key, accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  const checkedAt = new Date().toISOString();
  if (r.ok) return [200, { ok: true, brevoStatus: r.status, checkedAt }];
  let brevoCode = "";
  try { brevoCode = String((await r.json())?.code || "").slice(0, 60); } catch { /* not JSON */ }
  return [502, { ok: false, brevoStatus: r.status, brevoCode, checkedAt }];
}

// AUTH (Andy, 2026-12-01: "monthly email CHECK !" and "of course ONLY FOR ME that MONTLY CHECK").
// Brevo's SMTP key "supabase-auth" carries Supabase's own emails (sign-up codes, collectors' sign-in
// links) and Brevo switches it off after 90 days with no email through it. So once a month ONE
// password-reset email goes, through Supabase Auth itself, to Andy's test login. Its address is the
// Vercel variable KEYCARE_TEST_EMAIL, never in this public repo. That login carries
// user_metadata.keycare, and only that makes Supabase's Reset Password template put MONTHLY EMAIL
// CHECK at the top. Real customers never get that template: their "Forgot password?" is Fonkiart's
// own (customerReset.js, through the Brevo API).
// The path is public: a private note (system/keycare/auth-email.json) lets ONE email out every
// AUTH_GAP_DAYS however often it is hit, and a note that can't be read sends nothing. Two hits in the
// same second: Supabase itself refuses a second reset for one login within 60 seconds.
export const AUTH_GAP_DAYS = 20;
export const AUTH_NOTE = "keycare/auth-email.json";

export async function authEmail(db, email, now = new Date()) {
  const was = await readNote(db, AUTH_NOTE, { strict: true });
  const last = Date.parse(was.at || "");
  if (Number.isFinite(last) && now.getTime() - last < AUTH_GAP_DAYS * DAY) return [200, { ok: true, what: "auth", sent: false, lastSentAt: was.at }];
  // The test login: made once, a buyer (so it never opens the Collectors Room), marked for the banner.
  const user = await findAuthUser(db, email);
  if (!user) {
    const { error } = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { role: "buyer", keycare: true } });
    if (error) return [502, { ok: false, error: `test login not made: ${String(error.message || error).slice(0, 120)}` }];
  } else if (user.user_metadata?.keycare !== true) {
    const { error } = await db.auth.admin.updateUserById(user.id, { user_metadata: { ...user.user_metadata, keycare: true } });
    if (error) return [502, { ok: false, error: `test login not marked: ${String(error.message || error).slice(0, 120)}` }];
  }
  // Noted BEFORE it goes, so a crash after sending can't send twice; if it can't be noted, nothing goes.
  await writeNote(db, AUTH_NOTE, { at: now.toISOString() }, "key care note");
  const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: "https://fonkiart.com" });
  if (error) {
    await writeNote(db, AUTH_NOTE, was, "key care note").catch(() => {}); // it did not go: the next try may send
    return [502, { ok: false, error: `reset email refused: ${String(error.message || error).slice(0, 120)}` }];
  }
  return [200, { ok: true, what: "auth", sent: true, sentAt: now.toISOString() }];
}

async function auth() {
  const email = String(process.env.KEYCARE_TEST_EMAIL || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) return [500, { ok: false, error: "KEYCARE_TEST_EMAIL not configured" }];
  const db = getServiceClient();
  if (!db) return [500, { ok: false, error: "Supabase not configured" }];
  return authEmail(db, email);
}

const WHAT = { supabase, brevo, auth };

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  res.setHeader("Cache-Control", "no-store");
  const what = String(req.query?.what || "supabase");
  if (!Object.prototype.hasOwnProperty.call(WHAT, what)) return res.status(400).json({ error: "Unknown what", valid: Object.keys(WHAT) });
  const hit = lastGood[what];
  if (hit && Date.now() - hit.at < REUSE_MS) return res.status(200).json({ ...hit.body, reused: true });
  try {
    const [code, body] = await WHAT[what]();
    if (code === 200) lastGood[what] = { at: Date.now(), body };
    else console.error("keepalive", what, "failed:", JSON.stringify(body));
    return res.status(code).json(body);
  } catch (e) {
    console.error("keepalive", what, "error:", e);
    return res.status(502).json({ ok: false, error: "upstream unreachable" });
  }
}
