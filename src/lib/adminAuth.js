// Admin session helper. The password itself never reaches this file or the
// browser bundle — /api/admin-login checks it server-side (see that file)
// and hands back a signed, time-limited token that we just store and relay.

import { keep } from "./keep.js";

const TOKEN_KEY = "fonkiart-admin-authed";
// The shop's own address, as the server has it (api/_lib/adminSecret.js ADMIN_EMAIL).
export const ADMIN_EMAIL = "fonkiart@gmail.com";

// true, false (not the password), or null: it couldn't be asked.
export async function adminLogin(password) {
  try {
    const res = await fetch("/api/admin-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) return res.status >= 500 ? null : false;
    keep.set(TOKEN_KEY, body.token);
    return true;
  } catch {
    return null;
  }
}

// Re-checks the stored token against the server. A token that's expired,
// forged, or left over from a rotated password fails here even though it's
// still kept in this browser.
export async function adminVerify() {
  const token = keep.get(TOKEN_KEY);
  if (!token) return false;
  try {
    const res = await fetch(`/api/admin-verify?token=${encodeURIComponent(token)}`);
    const body = await res.json().catch(() => ({}));
    if (!body.valid) keep.remove(TOKEN_KEY);
    return !!body.valid;
  } catch {
    return false; // network hiccup: don't trust a token we couldn't verify
  }
}

// "Forgot password?": the server emails a one-time link to the admin inbox.
export async function requestAdminReset(email) {
  const res = await fetch("/api/admin-reset?op=request", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Couldn't send the reset email. Try again in a minute.");
}

// Saves the new password from the emailed link and signs straight in.
export async function setAdminPassword(token, password) {
  const res = await fetch("/api/admin-reset?op=set", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.token) throw new Error(body.error || "Couldn't save the new password. Try again.");
  keep.set(TOKEN_KEY, body.token);
}

export function adminHasToken() {
  return !!keep.get(TOKEN_KEY);
}

export function adminTokenValue() {
  return keep.get(TOKEN_KEY) || "";
}

export function adminLogout() {
  keep.remove(TOKEN_KEY);
}
