import crypto from "crypto";

const TTL_MS = 1000 * 60 * 60 * 24;

function sign(secret, payload) {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function issueAdminToken(secret, now = Date.now()) {
  const expires = now + TTL_MS;
  return `${expires}.${sign(secret, String(expires))}`;
}

// Why a token is refused, in plain words for the server log, or null when it is good. Never says the
// token or the secret: only which check failed, and when the token was signed (its first half is just
// a time). 12-08: every Admin save was refused for 2.5 minutes and nothing said why, so the cause could
// only be guessed; this is the line that answers it next time.
export function adminTokenProblem(token, secret, now = Date.now()) {
  if (!secret) return "no signing secret on the server";
  if (typeof token !== "string" || !token) return "no token sent";
  const [expiresStr, sig] = token.split(".");
  const expires = Number(expiresStr);
  if (!expires || !/^[0-9a-f]{64}$/i.test(sig || "")) return "malformed token";
  const signed = `signed ${Math.round((now - (expires - TTL_MS)) / 60000)} min ago`;
  if (now > expires) return `expired ${Math.round((now - expires) / 60000)} min ago (${signed})`;
  const expected = sign(secret, expiresStr);
  if (!crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"))) {
    return `signature does not match: signed with another secret, or changed (${signed})`;
  }
  return null;
}

export function isValidAdminToken(token, secret, now = Date.now()) {
  return adminTokenProblem(token, secret, now) === null;
}

export function samePassword(given, actual) {
  if (typeof given !== "string" || typeof actual !== "string") return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(actual).digest();
  return crypto.timingSafeEqual(a, b);
}

export function bearer(req) {
  const h = req.headers?.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}
