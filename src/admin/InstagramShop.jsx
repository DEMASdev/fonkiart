import CopyButton from "../components/CopyButton";
import { FEED_URL, feedPieces } from "../lib/metaFeed.js";
import "./igShop.css";

// Admin -> Settings -> Instagram shop (Andy, 2026-12-09: "we need to connect instagram asap also"). The link Meta
// reads the shop's catalog from, with a Copy button, how many pieces it holds now (the same rule Meta gets:
// src/lib/metaFeed.js), and the four steps on Meta's side. Read-only: nothing here is saved, and no key is shown.
const IG_STEPS = [
  "Meta Business Suite → Commerce Manager: create a catalog.",
  "In the catalog: Data sources → Data feed → Scheduled feed. Paste the link above and choose hourly or daily.",
  "Verify the domain fonkiart.com, with a DNS TXT record or a meta-tag. A meta-tag's code is not secret: send it over and it goes on the site.",
  "On Instagram: Settings → Business → Shopping. Connect the catalog, then wait for Meta's review.",
];

const countWords = (n) => (n === 0
  ? "No piece is in the catalog yet. A piece joins it once it is for sale with a price."
  : `${n === 1 ? "piece is" : "pieces are"} in the catalog now: every piece for sale with a price.`);

export default function InstagramShop({ items }) {
  const n = feedPieces(items).length;
  return (
    <div className="settings-box ig-shop">
      <h3>🛍 Instagram shop</h3>
      <p className="ig-lead">Your pieces for sale, ready to be tagged on Instagram and Facebook. Meta reads this link on its own schedule: a new piece joins, and a sold one leaves, at its next read.</p>
      <div className="ig-link">
        {/* A long link breaks after "feeds/", never inside a word. */}
        <code className="ig-url">{FEED_URL.replace(/[^/]*$/, "")}<wbr />{FEED_URL.replace(/^.*\//, "")}</code>
        <CopyButton text={FEED_URL} label="Copy the catalog link" caption="Copy the link" />
      </div>
      <p className="ig-count">{n > 0 && <strong>{n}</strong>} {countWords(n)} Sold pieces, Collectors-only pieces and pieces without a price stay out.</p>
      <ol className="ig-steps">
        {IG_STEPS.map((step) => <li key={step}>{step}</li>)}
      </ol>
    </div>
  );
}
