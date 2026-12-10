// V2's header (the second look, 2026-11-01: "sharper cleaner more intuitive"): the name on the left takes you Home,
// the shop's main rooms sit in the middle as plain words on a computer, and the cart and the account on the right.
// The menu button stays at every width: the rooms past the first six, Track My Order and Request Access live only
// in the menu. The menu button, the cart and the account are the shop's own (src/App.jsx), passed in.
import { NAV_ITEMS } from "../constants";

export default function HeaderV2({ page, navVisible, go, menuButton, icons, onShop }) {
  const rooms = NAV_ITEMS.filter(({ id }) => id !== "home" && navVisible?.[id] !== false).slice(0, 6);
  return (
    <div className="topbar">
      <div className="topbar-left">
        {menuButton}
        <button className="v2-logo" aria-label="Fonkiart, Home" onClick={() => go("home")}><span className="v2-logo-dot" aria-hidden="true" />Fonkiart</button>
      </div>
      <nav className="v2-nav" aria-label="The shop">
        {rooms.map(({ id, label }) => (
          <button key={id} className={`v2-nav-link${page === id ? " active" : ""}`} aria-current={page === id ? "page" : undefined} onClick={() => go(id)}>{label}</button>
        ))}
      </nav>
      <div className="topbar-right">
        {icons}
        {page === "home" && <button className="topbar-tag" onClick={onShop} style={{ cursor:"pointer", border:"none" }}>Shop Now</button>}
      </div>
    </div>
  );
}
