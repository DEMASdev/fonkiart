import crypto from "crypto";
import { InputError } from "./errors.js";
import { hashPassword, checkPassword } from "./adminSecret.js";
import { pwRulesMet, pwRulesFailed } from "./pwRules.js";

// Collectors Room passwords: the one Admin gives a collector, kept in Clients.password (2026-12-09, "Collectors
// Room passwords may be stored as plain text"). Only the server ever reads that column: Admin's own reads
// come back without it (adminOps.js scrubClients), and the public key sees no row of Clients at all.
//
// What can be in it, and how each is checked (every compare is constant-time):
//  - "scrypt$<salt>$<hash>": salted scrypt (hashPassword, adminSecret.js, the admin password's own). The ONLY
//    kind written from 2026-12-09 on: by Admin's "Set password" (opClientPassword below), by "Forgot
//    password?" (customerReset.js), and by a sign-in that finds one of the older kinds below.
//  - "pbkdf2$<iterations>$<salt hex>$<hash hex>": made by db/2026-12-09-collectors-passwords.sql from the two
//    older kinds, which SQL can do without knowing the password: PBKDF2-HMAC-SHA256 of the lowercase hex
//    SHA-256 of the password.
//  - 64 lowercase hex letters: Admin's save until 2026-12-09, one unsalted SHA-256 made in the browser.
//  - anything else: the password itself, from before Admin scrambled anything.
// The last three are replaced by scrypt the first time that password signs in (opLegacyLogin, storeOps.js).
// (A password that was itself exactly 64 lowercase hex letters would be read as the third kind and refused;
// Admin's rules never made one: they ask for a capital and a special character.)

const PBKDF2_MIN = 1000, PBKDF2_MAX = 2_000_000;
const sha256 = (s) => crypto.createHash("sha256").update(String(s), "utf8").digest();
const sha256hex = (s) => sha256(s).toString("hex");
const sameBytes = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);

export function passwordKind(stored) {
  if (typeof stored !== "string" || stored === "") return "none";
  if (stored.startsWith("scrypt$")) return "scrypt";
  if (stored.startsWith("pbkdf2$")) return "pbkdf2";
  if (/^[0-9a-f]{64}$/.test(stored)) return "sha256";
  return "plain";
}

// PBKDF2 kind: "pbkdf2$<iterations>$<32 hex salt>$<64 hex hash>", anything else refused.
function checkPbkdf2(password, stored) {
  const m = /^pbkdf2\$(\d{1,7})\$([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(stored);
  if (!m) return false;
  const iterations = Number(m[1]);
  if (iterations < PBKDF2_MIN || iterations > PBKDF2_MAX) return false;
  const want = Buffer.from(m[3], "hex");
  const got = crypto.pbkdf2Sync(sha256hex(password), Buffer.from(m[2], "hex"), iterations, want.length, "sha256");
  return sameBytes(got, want);
}

// true only when `password` is the one `stored` was made from.
export function checkCollectorPassword(password, stored) {
  if (typeof password !== "string" || password === "") return false;
  switch (passwordKind(stored)) {
    case "scrypt": return checkPassword(password, stored);
    case "pbkdf2": return checkPbkdf2(password, stored);
    case "sha256": return sameBytes(sha256(password), Buffer.from(stored, "hex"));
    // Fingerprints of both, so the compare takes the same time whatever the lengths.
    case "plain": return sameBytes(sha256(password), sha256(stored));
    default: return false;
  }
}

export const isScrambled = (stored) => passwordKind(stored) === "scrypt";
export const scrambleCollectorPassword = (password) => hashPassword(password);

// A client's id as the table has it: a whole number (or its digits), or a uuid.
function clientId(id) {
  if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) return id;
  if (typeof id === "string" && (/^\d{1,15}$/.test(id) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) return id;
  throw new InputError("Bad client");
}

// The admin action "client-password": { id, password }. Admin -> Clients -> Set / Reset password. The password
// arrives once, is scrambled here and only the scramble is saved; the answer never carries either.
export async function opClientPassword(db, body = {}) {
  const id = clientId(body.id);
  const password = body.password;
  if (typeof password !== "string" || !pwRulesMet(password)) {
    throw new InputError(`That password does not meet the requirements: ${pwRulesFailed(typeof password === "string" ? password : "").join(", ")}`);
  }
  if (password.length > 200) throw new InputError("That password is too long.");
  const { data, error } = await db.from("Clients").update({ password: scrambleCollectorPassword(password) }).eq("id", id).select("id");
  if (error) throw new Error(`Clients password: ${error.message || error}`);
  if (!Array.isArray(data) || data.length !== 1) throw new InputError("That client isn't there any more. Close this and open Clients again.", 404);
  return { ok: true };
}
