// The old copies of the second and third looks are retired (2026-12-10). They were static builds at fonkiart.com/new/V2
// and /new/V3, frozen in time (their titles still said "Isla Morada"). The looks now live in the shop itself, ?look=v2
// and ?look=v3, so an old link, a bookmark or a search result lands in today's shop, in the same look, for good:
//   - vercel.json sends /new/V2 and everything under it to /?look=v2, /new/V3 to /?look=v3, permanently (308), in both
//     spellings (/new/v2, /new/v3): Vercel matches a path case by case, and with or without the last slash;
//   - the old files are gone from public/, and nothing in the shop links to them any more;
//   - every other line of vercel.json is as it was: the www redirect first, the images, the reminder rewrite and cron.
// Control: on 65150d2, before this change, all four tests here fail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const cfg = JSON.parse(read("vercel.json"));

// Vercel's own reading of a "source" (strict, case-sensitive), for the two forms used here: a plain path, and a path
// followed by "/(.*)". Anything else is refused, so this can never quietly read a rule wrongly.
const pattern = (source) => {
  const m = /^((?:\/[A-Za-z0-9_-]+)+)(\/\(\.\*\))?$/.exec(source);
  if (!m) return null;
  return new RegExp(`^${m[1].replace(/\//g, "\\/")}${m[2] ? "\\/(.*)" : ""}$`);
};
// Where Vercel sends a path: the first redirect whose source matches it (no host condition), or null.
const sends = (path) => {
  for (const r of cfg.redirects) {
    if (r.has) continue;
    const re = pattern(r.source);
    assert.ok(re, `a redirect this test can read: ${r.source}`);
    if (re.test(path)) return { to: r.destination, permanent: r.permanent === true };
  }
  return null;
};

test("an old /new/V2 or /new/V3 address goes, for good, to the same look in today's shop", () => {
  for (const [v, look] of [["2", "v2"], ["3", "v3"]]) for (const V of [`V${v}`, `v${v}`]) {
    for (const path of [`/new/${V}`, `/new/${V}/`, `/new/${V}/index.html`, `/new/${V}/assets/index-old.js`, `/new/${V}/favicon.svg`]) {
      assert.deepEqual(sends(path), { to: `/?look=${look}`, permanent: true }, path);
    }
  }
});

test("nothing else is sent away: the shop, its pages and its look addresses stay where they are", () => {
  for (const path of ["/", "/new", "/new/", "/new/V1", "/new/V22", "/new/V2x", "/newV2", "/api/store", "/assets/index-abc.js", "/sitemap.xml"]) {
    assert.equal(sends(path), null, path);
  }
  // Positive control: the reader does see a match when there is one.
  assert.notEqual(sends("/new/V3/"), null);
});

test("the old copies are gone, and nothing in the shop points to them", () => {
  assert.equal(existsSync(new URL("public/new/V2", root)), false, "public/new/V2 removed");
  assert.equal(existsSync(new URL("public/new/V3", root)), false, "public/new/V3 removed");
  const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
  const files = [...walk("src"), ...walk("public"), "index.html"].filter((f) => /\.(jsx?|css|html|json|txt|xml)$/.test(f));
  assert.ok(files.includes("src/App.jsx") && files.includes("public/sitemap.xml"), "the scan reads the shop's files");
  for (const f of files) {
    const t = read(f).split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join("\n"); // what runs or is served, not a note
    assert.doesNotMatch(t, /["'`(=]\s*(https:\/\/fonkiart\.com)?\/new\/V[23]/i, f);
  }
});

test("every other line of vercel.json is as it was", () => {
  const [www, ...rest] = cfg.redirects;
  assert.deepEqual(www, { source: "/:path((?!api/).*)", has: [{ type: "host", value: "www.fonkiart.com" }], destination: "https://fonkiart.com/:path", permanent: true }, "the www redirect, first");
  // Since 2026-12-15, after them, fonkiart.com/admin's two (tests/adminDoor.test.js), and nothing more.
  const old = rest.slice(0, 8);
  assert.deepEqual(rest.slice(8).map((r) => r.source), ["/admin", "/admin/(.*)"], "then /admin's two, last");
  assert.equal(old.length, 8, "the eight for the old copies, and nothing more");
  assert.ok(old.every((r) => /^\/new\/[Vv][23](\/\(\.\*\))?$/.test(r.source)), "every new line is one of the old copies'");
  assert.deepEqual(cfg.rewrites, [{ source: "/api/cron/reminders", destination: "/api/store?op=reminders" }, { source: "/feeds/meta-catalog.csv", destination: "/api/catalog-feed" }]);
  // Since 2026-12-21 ("303A"), the look at carrier scans (api/ship-track.js), three times a day (Andy: "check better 3
  // times a day and that's it"): 14:00, 19:00 and 00:00 UTC, about 9 am, 2 pm and 7 pm in Florida.
  assert.deepEqual(cfg.crons, [{ path: "/api/cron/reminders", schedule: "0 13 * * *" }, { path: "/api/ship-track", schedule: "0 14 * * *" }, { path: "/api/ship-track", schedule: "0 19 * * *" }, { path: "/api/ship-track", schedule: "0 0 * * *" }]);
  assert.deepEqual(Object.keys(cfg), ["images", "redirects", "rewrites", "crons"]);
  assert.deepEqual(cfg.images.sizes, [320, 640, 1080, 1600]);
});
