// V3's header (the third look, Andy, 2026-11-01, after a painter's gallery site he chose): the menu button on the left, the name in a
// double gold box in the middle (it takes you Home), the cart and the account on the right, and on a computer the
// shopping rooms and Contact in a row underneath. The menu button stays at every width: every room, Track My Order and
// Request Access live in the menu. The menu button, the cart and the account are the shop's own (src/App.jsx), passed
// in. Ported from v3-catchup (61ff845); the name reads "IslaMorada". Since 2026-12-21 the boxed name is every look's
// (src/components/ShopTitle.jsx), with Aliana's mark beside it.
import { NAV_ITEMS } from "../constants";
import ShopTitle from "../components/ShopTitle";

// The rooms in the row, in this order, each only while Admin shows it.
const V3_NAV = ["home", "catalog", "collections", "artprints", "new", "specials", "contact"];

export default function HeaderV3({ page, navVisible, go, menuButton, icons }) {
  const rooms = NAV_ITEMS.filter(({ id }) => V3_NAV.includes(id) && navVisible?.[id] !== false);
  return (
    <div className="topbar">
      <div className="v3-bar-side">{menuButton}</div>
      <ShopTitle go={go} className="v3-logo" />
      <div className="topbar-right">{icons}</div>
      <nav className="v3-nav" aria-label="The shop">
        {rooms.map(({ id, label }) => (
          <button key={id} className={`v3-nav-link${page === id ? " active" : ""}`} aria-current={page === id ? "page" : undefined} onClick={() => go(id)}>{label}</button>
        ))}
      </nav>
    </div>
  );
}
