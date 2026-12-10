// The shop's catalog for Instagram and Facebook (a Meta "data feed"): one line per piece a buyer can take home
// today, read by Meta from https://fonkiart.com/feeds/meta-catalog.csv (vercel.json -> api/catalog-feed.js).
// Andy, 2026-12-09: "we need to connect instagram asap also". Pure: no screen, no network. Admin -> Settings ->
// Instagram shop counts the same pieces with the same rule, so the number she sees is the number Meta gets.
//
// Which pieces: the shop's own rules, never a second copy of them.
//   - forSale (src/lib/byCollection.js): not sold, and not kept for the Private Collectors Room;
//   - sellPrice (src/lib/salePrice.js): a real price ("Price on request" pieces stay out: Meta needs a price);
//   - shopLink (src/lib/artForm.js): the piece's own page in the shop.
// Meta also needs a title and a picture, so a piece without either stays out, and so does a test piece.
// Only what the shop already shows the public goes in: never an Admin field, a buyer, or a key.
// Meta's format (developers.facebook.com/docs/commerce-platform/catalog/fields, read 2026-12-10): CSV is
// accepted; price is "9.99 USD"; sale_price must be lower than price; pictures are JPEG or PNG under 8 MB;
// extra pictures are one quoted list, separated by commas.
import { forSale } from "./byCollection.js";
import { sellPrice, priceOf, saleOf } from "./salePrice.js";
import { shopLink } from "./artForm.js";

export const SITE = "https://fonkiart.com";
export const FEED_URL = `${SITE}/feeds/meta-catalog.csv`;
// Where the buyer came from, so the shop's numbers can tell Instagram's sales apart.
export const UTM = "utm_source=instagram&utm_medium=shop";
// Google's product taxonomy (google.com/basepages/producttype/taxonomy-with-ids.en-US.txt, read 2026-12-10):
// 500044 = "Home & Garden > Decor > Artwork > Posters, Prints, & Visual Artwork", where paintings belong (the
// list has no "Paintings" of its own). Meta takes this in place of its own fb_product_category.
export const ART_CATEGORY = "500044";
export const BRAND = "Fonkiart";
export const COLUMNS = [
  "id", "title", "description", "availability", "condition", "price", "sale_price", "link",
  "image_link", "additional_image_link", "brand", "google_product_category", "product_type",
  "quantity_to_sell_on_facebook",
];

// The shop's prints collection, by name (the same test as src/pages/CatalogPage.jsx PRINTS).
const PRINTS = /\bprints?\b/i;
// A piece made to try the shop, never one to sell.
const TRIAL = /\b(test|fake|dummy|placeholder)\b/i;
const MORE_PICTURES = 10;

const tidy = (v) => (typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/\s+/g, " ").trim();
// The town is written "IslaMorada" wherever the shop speaks.
const islaMorada = (s) => s.replace(/\bisla\s*morada\b/gi, "IslaMorada");
const words = (v) => islaMorada(tidy(v));
const capital = (s) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s);
const sentence = (s) => (s && !/[.!?…]$/.test(s) ? `${s}.` : s);
const money = (n) => `${n.toFixed(2)} USD`;
const isPrint = (item) => PRINTS.test(tidy(item?.category));

// Every picture of the piece, main one first, each a public https address, none twice.
function pictures(item) {
  const all = [item?.image, ...(Array.isArray(item?.images) ? item.images : [])].map(tidy).filter((u) => /^https:\/\/\S+$/i.test(u));
  return [...new Set(all)];
}

// The pieces Meta gets: the ones a buyer can take home from the shop today.
export function feedPieces(items) {
  return (Array.isArray(items) ? items : []).filter((item) => forSale(item)
    && sellPrice(item) !== null
    && shopLink(item) !== null
    && words(item.title) !== "" && !TRIAL.test(tidy(item.title))
    && pictures(item).length > 0);
}

// One line of gallery copy, from the piece's own details only: what it is, its collection, its medium and size,
// then the artist's own words. Nothing is added that the piece does not say.
export function feedDescription(item) {
  const collection = words(item?.category);
  const from = collection ? `, from ${/^the\s/i.test(collection) ? "" : "the "}${collection} collection` : "";
  const medium = words(item?.medium);
  const label = capital([medium, words(item?.dimensions)].filter(Boolean).join(", "));
  const own = words(item?.description);
  const ownToo = own && own.toLocaleLowerCase() !== medium.toLocaleLowerCase() ? capital(own) : "";
  const what = isPrint(item) ? "A fine art print by Fonkiart" : "An original work by Fonkiart";
  return [`${what}${from}.`, sentence(label), sentence(ownToo)].filter(Boolean).join(" ").slice(0, 5000);
}

// The piece as Meta reads it, field by field (COLUMNS).
export function feedRow(item) {
  const regular = priceOf(item), sale = saleOf(item), sell = sellPrice(item);
  const [main, ...more] = pictures(item);
  return {
    id: tidy(item.id),
    title: words(item.title).slice(0, 200),
    description: feedDescription(item),
    availability: "in stock",
    condition: "new",
    price: money(sale !== null && regular !== null ? regular : sell),
    sale_price: sale !== null && regular !== null ? money(sale) : "",
    link: `${SITE}${shopLink(item)}&${UTM}`,
    image_link: main,
    additional_image_link: more.slice(0, MORE_PICTURES).join(","),
    brand: BRAND,
    google_product_category: ART_CATEGORY,
    product_type: words(item.category),
    // An original is one of a kind. A print's stock is not kept in the shop, so Meta is not told a number.
    quantity_to_sell_on_facebook: isPrint(item) ? "" : "1",
  };
}

// A CSV cell (RFC 4180): quoted when it holds a comma, a quote or a line break, its quotes doubled.
export const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// The whole feed: the heading line, then one line per piece.
export function feedCsv(items) {
  const lines = feedPieces(items).map((item) => { const row = feedRow(item); return COLUMNS.map((c) => csvCell(row[c])).join(","); });
  return [COLUMNS.join(","), ...lines].join("\n") + "\n";
}
