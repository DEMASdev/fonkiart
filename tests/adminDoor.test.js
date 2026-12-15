// fonkiart.com/admin opens Admin (2026-12-15). Before, /admin was Vercel's 404, and fonkiart.com/#/admin opened
// whatever page that browser was on last (the shop is one page and never read that address), so the Admin "was at
// #/admin" only on a browser that had been in Admin last.
//   - vercel.json sends /admin, /admin/ and anything under it to /#/admin (307: not for good, so it can change);
//   - the shop reads #/admin once, opens Admin (which asks for its password on a device that isn't signed in),
//     and takes it out of the address bar, as it does the daily email's ?admin= link;
//   - nothing else is sent anywhere: /administrator, /api/admin and the shop's own pages stay where they are.
// Control: on 9f7a494, before this change, every test here fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAdminDoor, ADMIN_DOOR } from "../src/lib/adminLink.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const cfg = JSON.parse(read("vercel.json"));

// Vercel's reading of a "source" (path-to-regexp, strict and case-sensitive), for the two forms used here: a plain
// path, and a path followed by "/(.*)". Anything else is refused, so this never quietly reads a rule wrongly.
const pattern = (source) => {
  const m = /^((?:\/[A-Za-z0-9_-]+)+)(\/\(\.\*\))?$/.exec(source);
  if (!m) return null;
  return new RegExp(`^${m[1].replace(/\//g, "\\/")}${m[2] ? "\\/(.*)" : ""}$`);
};
// Where Vercel sends a path on fonkiart.com: the first redirect whose source matches it, or null.
const sends = (path) => {
  for (const r of cfg.redirects) {
    if (r.has) continue;
    const re = pattern(r.source);
    assert.ok(re, `a redirect this test can read: ${r.source}`);
    if (re.test(path)) return { to: r.destination, permanent: r.permanent };
  }
  return null;
};

test("fonkiart.com/admin, /admin/ and anything under it go to /#/admin, and not for good", () => {
  for (const path of ["/admin", "/admin/", "/admin/orders", "/admin/index.html"]) {
    assert.deepEqual(sends(path), { to: "/#/admin", permanent: false }, path);
  }
  assert.equal(ADMIN_DOOR, "#/admin");
  assert.equal(`/${ADMIN_DOOR}`, "/#/admin", "where it is sent is the address the shop reads");
});

test("nothing else is sent to Admin: the shop, its pages, /api and look-alike addresses stay where they are", () => {
  for (const path of ["/", "/administrator", "/admins", "/myadmin", "/api/admin", "/api/store", "/assets/index-abc.js", "/sitemap.xml"]) {
    const to = sends(path);
    assert.ok(to === null || to.to !== "/#/admin", path);
  }
  assert.equal(sends("/administrator"), null);
  assert.equal(sends("/api/admin"), null);
});

test("the shop reads #/admin as Admin, and nothing else as it", () => {
  for (const hash of ["#/admin", "#/admin/"]) assert.equal(isAdminDoor(hash), true, hash);
  for (const hash of ["", "#", "#admin", "#/admin/orders", "#/administrator", "#/Admin", "#admin-reset=abc", "#access_token=x", undefined, null]) {
    assert.equal(isAdminDoor(hash), false, String(hash));
  }
});

test("App.jsx: #/admin opens Admin (its own password first), read once, then out of the address bar", () => {
  const app = read("src/App.jsx");
  assert.match(app, /import \{[^}]*\bisAdminDoor\b[^}]*\} from "\.\/lib\/adminLink";/);
  assert.match(app, /const \[adminDoor\]\s+= useState\(\(\) => isAdminDoor\(window\.location\.hash\)\);/, "read once, on arrival");
  assert.match(app, /: adminDoor \? "admin" : adminLink \? "admin" : readPreview\(/, "it opens Admin, over the page that browser was on last");
  assert.match(app, /if \(adminDoor\) window\.history\.replaceState\(window\.history\.state, "", window\.location\.pathname \+ window\.location\.search\);/, "then leaves the address bar");
  // Admin itself asks for its password when this device isn't signed in: the door opens nothing by itself.
  const admin = read("src/admin/AdminPage.jsx");
  assert.match(admin, /const \[authed, setAuthed\] = useState\(\(\) => autoAuth \|\| adminHasToken\(\)\);/);
  assert.match(admin, /if \(!authed\) return \(/);
  assert.match(app, /autoAuth=\{adminAuthed\}/, "Admin's own sign-in, as from My Account");
  assert.doesNotMatch(app, /adminDoor[^\n]*setAdminAuthed\(true\)/, "the door never signs anyone in");
});
