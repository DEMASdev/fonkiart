// The shop's catalog for Instagram and Facebook (Andy, 2026-12-09: "we need to connect instagram asap also"):
// https://fonkiart.com/feeds/meta-catalog.csv, one line per piece a buyer can take home today (src/lib/metaFeed.js,
// api/catalog-feed.js, vercel.json), and Admin -> Settings -> Instagram shop. FAKE data only: no real database.
// Each check has a control that shows it can fail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { read, load, component, draw } from "./parts/screen.js";

// Key-shaped words are put together at run time, so the shop's key scan never meets one in this file.
const KEYISH = { stripe: ["sk", "live", "fake000"].join("_"), jwt: "ey" + "J" };
const BASE = "9c9eddb397a265635fe8a3ebdc830fcbed8a980d"; // live main before the feed
const PIC = (n) => `https://aynesillxtejdvxucxdr.supabase.co/storage/v1/object/public/artworks/minis/fake-${n}.jpg`;
const PIECES = [
  { id: 101, title: "Wild hibiscus flower", category: "Minis", price: 100, salePrice: 80, medium: "Acrylic", dimensions: "4x4", description: "Thick acrylic on canvas", image: PIC(1), images: [PIC(1), PIC(2), PIC(3)], isSold: false, isCollectorsOnly: false, isEarlyAccess: false, stripeLink: "https://buy.stripe.com/fake_admin_link", created_at: "2026-12-01" },
  { id: 102, title: "Madame Mango", category: "The Ladies", price: 778, salePrice: null, medium: "acrylic on canvas", dimensions: "20 x 20 in", description: "", image: PIC(4), images: [], isSold: false, isCollectorsOnly: false },
  { id: 103, title: "Flamingo Party", category: "The Ladies", price: 950, image: PIC(5), isSold: true },
  { id: 104, title: "Room piece", category: "Minis", price: 300, image: PIC(6), isSold: false, isCollectorsOnly: true },
  { id: 105, title: "Price on request piece", category: "Minis", price: null, salePrice: null, image: PIC(7), isSold: false },
  { id: 106, title: "Zero price piece", category: "Minis", price: 0, image: PIC(8), isSold: false },
  { id: 107, title: "Test piece", category: "Minis", price: 10, image: PIC(9), isSold: false },
  { id: 108, title: "No picture", category: "Minis", price: 40, image: "", images: [], isSold: false },
  { id: 109, title: "Sunset, the \"Keys\"\nislamorada", category: "Islamorada nights", price: "120.5", medium: "oil", dimensions: "8x10", description: "Painted at dusk,\nin islamorada", image: PIC(10), isSold: false },
];

// RFC 4180, read the long way: quoted cells may hold commas, doubled quotes and line breaks.
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const table = (csv) => { const [head, ...body] = parseCsv(csv); return body.map((r) => Object.fromEntries(head.map((h, k) => [h, r[k]]))); };

test("the heading line names every field Meta reads, in order", async () => {
  const { feedCsv, COLUMNS } = await load("src/lib/metaFeed.js");
  const head = feedCsv(PIECES).split("\n")[0].split(",");
  assert.deepEqual(head, COLUMNS);
  for (const f of ["id", "title", "description", "availability", "condition", "price", "link", "image_link", "brand",
    "google_product_category", "product_type", "additional_image_link", "quantity_to_sell_on_facebook", "sale_price"]) {
    assert.ok(head.includes(f), `${f} is a column`);
  }
  assert.ok(!head.includes("stripeLink"), "control: a field that is not Meta's is not a column");
});

test("one line per piece a buyer can take home: sold, Collectors-only, no-price, test and picture-less pieces stay out", async () => {
  const { feedCsv, feedPieces } = await load("src/lib/metaFeed.js");
  const rows = table(feedCsv(PIECES));
  assert.deepEqual(rows.map((r) => r.id), ["101", "102", "109"]);
  assert.equal(feedPieces(PIECES).length, 3, "Admin's count is the feed's count");
  for (const out of ["103", "104", "105", "106", "107", "108"]) assert.ok(!rows.some((r) => r.id === out), `${out} is not in the feed`);
  // Control: the same piece, not sold, is in.
  assert.equal(table(feedCsv([{ ...PIECES[2], isSold: false }])).length, 1, "control: Flamingo Party, unsold, would be in");
  assert.equal(table(feedCsv([{ ...PIECES[3], isCollectorsOnly: false }])).length, 1, "control: the room piece, public, would be in");
  for (const r of rows) { assert.equal(r.availability, "in stock"); assert.equal(r.condition, "new"); assert.equal(r.brand, "Fonkiart"); }
});

test("prices read the way Meta asks: two decimals, a space, USD; a real sale is sale_price under the price", async () => {
  const { feedCsv } = await load("src/lib/metaFeed.js");
  const by = Object.fromEntries(table(feedCsv(PIECES)).map((r) => [r.id, r]));
  assert.equal(by["102"].price, "778.00 USD");
  assert.equal(by["102"].sale_price, "");
  assert.equal(by["101"].price, "100.00 USD");
  assert.equal(by["101"].sale_price, "80.00 USD");
  assert.equal(by["109"].price, "120.50 USD");
  for (const r of Object.values(by)) assert.match(r.price, /^\d+\.\d{2} USD$/);
  // A "sale" price at or above the price does not count (src/lib/salePrice.js): it is not sent.
  const [odd] = table(feedCsv([{ ...PIECES[1], salePrice: 900 }]));
  assert.equal(odd.price, "778.00 USD"); assert.equal(odd.sale_price, "");
});

test("each line links to the piece's own page in the shop, marked as coming from Instagram's shop", async () => {
  const { feedCsv } = await load("src/lib/metaFeed.js");
  const rows = table(feedCsv(PIECES));
  for (const r of rows) assert.equal(r.link, `https://fonkiart.com/?artwork=${r.id}&utm_source=instagram&utm_medium=shop`);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by["101"].image_link, PIC(1), "the main picture, whole, from the shop's public bucket");
  assert.equal(by["101"].additional_image_link, `${PIC(2)},${PIC(3)}`, "the other pictures, the main one not twice");
  assert.equal(by["102"].additional_image_link, "");
  assert.equal(by["101"].quantity_to_sell_on_facebook, "1", "an original is one of a kind");
  assert.equal(by["101"].product_type, "Minis");
  assert.equal(by["101"].google_product_category, "500044");
});

test("titles and descriptions are gallery copy from the piece's own details, and IslaMorada is written IslaMorada", async () => {
  const { feedCsv, feedDescription } = await load("src/lib/metaFeed.js");
  const by = Object.fromEntries(table(feedCsv(PIECES)).map((r) => [r.id, r]));
  assert.equal(by["101"].description, "An original work by Fonkiart, from the Minis collection. Acrylic, 4x4. Thick acrylic on canvas.");
  assert.equal(by["102"].description, "An original work by Fonkiart, from The Ladies collection. Acrylic on canvas, 20 x 20 in.");
  assert.equal(by["109"].title, "Sunset, the \"Keys\" IslaMorada");
  assert.equal(by["109"].product_type, "IslaMorada nights");
  assert.match(by["109"].description, /Painted at dusk, in IslaMorada\.$/);
  assert.equal(feedDescription({ title: "Print", category: "Art Prints" }), "A fine art print by Fonkiart, from the Art Prints collection.", "a print is never called an original");
  for (const r of Object.values(by)) assert.doesNotMatch(r.title + r.description, /\p{Extended_Pictographic}/u, "no emoji in buyer copy");
});

test("a value with a comma, a quote or a line break is escaped the CSV way, and reads back whole", async () => {
  const { csvCell, feedCsv } = await load("src/lib/metaFeed.js");
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("one\ntwo"), '"one\ntwo"');
  assert.equal(csvCell("one\r\ntwo"), '"one\r\ntwo"');
  assert.equal(csvCell(null), "");
  const csv = feedCsv(PIECES);
  const rows = parseCsv(csv);
  assert.ok(rows.every((r) => r.length === rows[0].length), "every line has exactly as many cells as the heading");
  assert.equal(rows.length, 4, "a heading and three pieces: no cell broke a line");
  assert.ok(csv.includes('"Sunset, the ""Keys"" IslaMorada"'), "the title with a comma and quotes is quoted, its quotes doubled");
  // Control: written naively, the same title breaks the line into too many cells.
  assert.notEqual(parseCsv('Sunset, the "Keys" IslaMorada')[0].length, 1);
});

test("nothing but Meta's fields goes out: no Admin field, no buyer, no key", async () => {
  const { feedCsv } = await load("src/lib/metaFeed.js");
  const withPrivate = PIECES.map((p) => ({ ...p, email: "buyer@example.com", buyer_name: "Fake Buyer", notes: "admin note fake", stripeLink: "https://buy.stripe.com/fake_admin_link", service_key: KEYISH.stripe }));
  const csv = feedCsv(withPrivate);
  for (const leak of ["buyer@example.com", "Fake Buyer", "admin note fake", "buy.stripe.com", KEYISH.stripe, KEYISH.jwt, "isCollectorsOnly", "isEarlyAccess", "created_at", "stripeLink", "@"]) {
    assert.ok(!csv.includes(leak), `${leak} is not in the feed`);
  }
  assert.ok(feedCsv(PIECES).includes("Wild hibiscus flower"), "control: the scan reads the feed");
});

test("the feed answers as CSV, cached an hour at the edge; a failed read says nothing about the database", async () => {
  const { feedHandler, CACHE } = await load("api/catalog-feed.js");
  const call = async (db, method = "GET") => {
    const res = { headers: {}, code: 0, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(c) { this.code = c; return this; }, send(b) { this.body = b; return this; } };
    await feedHandler(() => db)({ method }, res);
    return res;
  };
  const fakeDb = (answer) => ({ from: (t) => { assert.equal(t, "Artworks"); return { select: () => ({ order: async () => answer }) }; } });
  const ok = await call(fakeDb({ data: PIECES, error: null }));
  assert.equal(ok.code, 200);
  assert.equal(ok.headers["content-type"], "text/csv; charset=utf-8");
  assert.equal(ok.headers["cache-control"], "public, s-maxage=3600, stale-while-revalidate=86400");
  assert.equal(CACHE, ok.headers["cache-control"]);
  assert.equal(table(ok.body).length, 3);
  const bad = await call(fakeDb({ data: null, error: { message: "relation secret_table does not exist" } }));
  assert.equal(bad.code, 503);
  assert.ok(!bad.body.includes("secret_table"), "the database's own words never reach the public");
  assert.equal((await call(null)).code, 503, "not configured: 503, not a crash");
  assert.equal((await call(fakeDb({ data: PIECES, error: null }), "POST")).code, 405, "read-only");
});

test("vercel.json sends /feeds/meta-catalog.csv to the existing function, and nothing else in it changed", async () => {
  const now = JSON.parse(read("vercel.json"));
  const ours = { source: "/feeds/meta-catalog.csv", destination: "/api/catalog-feed" };
  assert.deepEqual(now.rewrites.filter((r) => r.source === ours.source), [ours]);
  const before = JSON.parse(execFileSync("git", ["show", `${BASE}:vercel.json`], { cwd: new URL("../", import.meta.url), encoding: "utf8" }));
  // Everything else as before, but fonkiart.com/admin's two redirects, added since (2026-12-15, tests/adminDoor.test.js),
  // and the daily look at carrier scans (2026-12-21, "303A", tests/shipTrack.test.js).
  const since = (r) => r.source === "/admin" || r.source === "/admin/(.*)";
  const carrier = (c) => c.path === "/api/ship-track";
  assert.deepEqual({ ...now, rewrites: now.rewrites.filter((r) => r.source !== ours.source), redirects: now.redirects.filter((r) => !since(r)), crons: now.crons.filter((c) => !carrier(c)) }, before, "everything else is exactly as before");
  assert.ok(!before.rewrites.some((r) => r.source === ours.source), "control: the base did not have it");
  // No new function: the feed is served by api/catalog-feed.js, which was already there.
  const files = execFileSync("git", ["ls-tree", "--name-only", "HEAD", "api/"], { cwd: new URL("../", import.meta.url), encoding: "utf8" });
  assert.ok(files.includes("api/catalog-feed.js"));
});

test("Admin -> Settings -> Instagram shop: the link with a Copy button, the count, and Meta's four steps", async () => {
  const feed = await load("src/lib/metaFeed.js");
  const copies = [];
  const Card = await component("src/admin/InstagramShop.jsx", {
    "../components/CopyButton": { default: (p) => { copies.push(p.text); return null; } },
    "../lib/metaFeed.js": feed,
  });
  const screen = draw(Card, { items: PIECES });
  const text = screen.text();
  assert.ok(text.includes("https://fonkiart.com/feeds/meta-catalog.csv"));
  assert.deepEqual(copies, ["https://fonkiart.com/feeds/meta-catalog.csv"], "the Copy button copies the link");
  assert.match(text, /3 pieces are in the catalog now/);
  for (const step of ["Commerce Manager", "Scheduled feed", "fonkiart.com", "Business → Shopping"]) assert.ok(text.includes(step), step);
  assert.doesNotMatch(text, new RegExp(`${["sk", "pk", "rk"].map((k) => `${k}_`).join("|")}|${KEYISH.jwt}|key:`, "i"), "no key text");
  screen.close();
  const empty = draw(Card, { items: [PIECES[2]] });
  assert.match(empty.text(), /No piece is in the catalog yet/);
  empty.close();
  assert.match(read("src/admin/SettingsForm.jsx"), /\["igshop", "Instagram shop"\]/, "it has its own place in Settings");
});
