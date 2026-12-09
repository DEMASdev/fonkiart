import { pwRulesMet } from "./pwRules.js";

// Admin -> Clients -> "Make one for me": a Collectors Room password to give a collector, e.g. "Kp7m-Xr4t-Wq9z".
// Three groups of four, easy to read out or type (no 0/O, no 1/l/I), about 69 bits of chance; it meets every
// password rule (pwRules.js), the dashes being the special character. Made in this browser with its own
// secure random numbers, sent once to the server, which keeps only a scramble of it.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
const FAIR = 256 - (256 % LETTERS.length); // bytes at or above this are skipped, so no letter comes up more often

export function makePassword(randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  for (let tries = 0; tries < 50; tries++) {
    const picked = [];
    // 24 bytes give 12 letters almost always (each is kept 7 times in 8); a few more draws at most, never forever.
    for (let draw = 0; draw < 8 && picked.length < 12; draw++) {
      for (const b of randomBytes(24)) if (b < FAIR && picked.length < 12) picked.push(LETTERS[b % LETTERS.length]);
    }
    if (picked.length < 12) continue;
    const pw = [picked.slice(0, 4), picked.slice(4, 8), picked.slice(8)].map(g => g.join("")).join("-");
    if (pwRulesMet(pw)) return pw;
  }
  throw new Error("Couldn't make a password just now. Please type one instead.");
}

// The note Admin can copy for the collector with their password (the shop's gallery voice: they read it).
export const collectorNote = ({ email, password }) =>
  `Welcome to the Fonkiart Private Collectors Room. To enter, choose Login / Sign Up at fonkiart.com and sign in with ${email} and this password: ${password}\n\nIt is yours alone. Should you ever wish to change it, choose “Forgot password?” when you sign in.`;
