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
// The kept sign-in is removed ONLY when the server answered OK and said valid: false in so many words.
// A hiccup (a 503 while the database is busy, an answer that isn't JSON) says nothing about the token:
// Admin shows its sign-in page this time, but the sign-in is kept, so it works again once the server
// does (12-08: the same class of bug as the secret that switched on a database hiccup).
export async function adminVerify() {
  const token = keep.get(TOKEN_KEY);
  if (!token) return false;
  try {
    const res = await fetch(`/api/admin-verify?token=${encodeURIComponent(token)}`);
    const body = await res.json().catch(() => null);
    if (res.ok && body?.valid === false) keep.remove(TOKEN_KEY);
    return res.ok && body?.valid === true;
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

// Her Admin sign-in ended while Admin is open (the server answered 401: it ran out, or the password was
// reset). 12-08: Andy's new category and his piece's Save were refused for 2.5 minutes and the form could
// only say "try again", which could never work. Now the Admin page hears it at once and puts a password
// box on the screen, over what she was doing, so nothing typed is lost (src/admin/SignInAgain.jsx).
// SIGNED_OUT: the words a refused save carries, for the screens that show a save's error in their own words.
export const SIGN_IN_AGAIN = "Your Admin sign-in has ended. Sign in again here — everything you typed stays.";
export const SIGNED_OUT = "Admin sign-in ended: sign in again in the box on the screen";
const listening = new Set();
// fn() each time a request is refused for the sign-in; returns the way to stop listening.
export function onAdminSignInEnded(fn) {
  listening.add(fn);
  return () => { listening.delete(fn); };
}
export function adminSignInEnded() {
  for (const fn of [...listening]) fn();
}
