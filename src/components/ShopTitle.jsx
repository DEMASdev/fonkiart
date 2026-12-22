// The shop's name, the same on every look and every page, always at the top (Andy, 2026-12-21: "the title / Fonkiart /
// IslaMorada · Florida Keys / in version 3 should be the global tittle in all versions !" and "it should maintain
// through the browsing of the site at the top"): Aliana's mark (her drawing, traced: public/fonkiart-mark.svg), then the
// name in V3's double gold box. It takes you Home. On a phone the box keeps the name only. The mark is here on Andy's
// word after he saw it on the site (2026-12-21, "Do not pull up anything with the logo until you verify with me", then
// "306a": put it live as shown).
export default function ShopTitle({ go, className = "" }) {
  return (
    <button className={`shop-title${className ? ` ${className}` : ""}`} aria-label="Fonkiart, Home" onClick={() => go("home")}>
      <img className="shop-title-mark" src="/fonkiart-mark.svg" alt="" width="285" height="508" />
      <span className="shop-title-words">
        <span className="shop-title-name">Fonkiart</span>
        <span className="shop-title-sub">IslaMorada · Florida Keys</span>
      </span>
    </button>
  );
}
