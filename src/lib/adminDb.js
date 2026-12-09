import { supabase } from "./supabase";
import { adminTokenValue, adminSignInEnded, SIGNED_OUT } from "./adminAuth";
import { recordQuery } from "./adminQuery";

// Same shape as the supabase client the admin screens used before, but every call
// goes to /api/admin, which checks the admin login and runs it on the server.
// A 401 is refused before anything is done, so it is safe to ask again: once, when she has signed in again
// meanwhile (another tab, or the box on the screen); otherwise her sign-in has ended, and the Admin page
// is told so it can ask for the password where she is (adminSignInEnded). The error says so too
// (signedOut: true), never just "try again", which could not work.
async function callAdmin(payload, again = true) {
  const token = adminTokenValue();
  try {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) {
      const now = adminTokenValue();
      if (again && now && now !== token) return callAdmin(payload, false);
      adminSignInEnded();
      return { data: null, count: null, error: { message: SIGNED_OUT, signedOut: true } };
    }
    if (!res.ok) return { data: null, count: null, error: body.error || { message: `Admin API ${res.status}` } };
    return body;
  } catch (e) {
    return { data: null, count: null, error: { message: e?.message || "Network error" } };
  }
}

const storage = {
  from: (bucket) => ({
    async upload(path, file) {
      const signed = await callAdmin({ kind: "storage-sign", path });
      if (signed.error) return { data: null, error: signed.error };
      return supabase.storage.from(bucket).uploadToSignedUrl(signed.path, signed.token, file);
    },
    getPublicUrl: (path) => supabase.storage.from(bucket).getPublicUrl(path),
    remove: (paths) => callAdmin({ kind: "storage-remove", paths }),
  }),
};

export const adminDb = { from: (table) => recordQuery(table, callAdmin), storage };

// An Error with the server's words, still marked signedOut when her sign-in had ended.
const failed = (error, other) => Object.assign(new Error(error.message || other), error.signedOut ? { signedOut: true } : {});

export async function adminSendEmail(message) {
  const r = await callAdmin({ kind: "email", ...message });
  if (r.error) throw failed(r.error, "Email failed");
}

// Admin actions that aren't plain table queries (request conversations, email setup).
export async function adminAction(kind, payload = {}) {
  const r = await callAdmin({ kind, ...payload });
  if (r.error) throw failed(r.error, "Something went wrong");
  return r;
}
