import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Menu, Package, LogIn, KeyRound, ShoppingBag, MessageCircle, Receipt, Mail, Lock, Gift } from "lucide-react";

import { supabase } from "./lib/supabase";
import { adminHasToken, setAdminPassword } from "./lib/adminAuth";
import { storeCall } from "./lib/store";
import { useCartSaving } from "./lib/useCartSaving";
import { useSavedCart } from "./lib/useSavedCart";
import { adminDb } from "./lib/adminDb";
import { loadData, saveData } from "./utils/helpers";
import { keep, keepTab, keptJson } from "./lib/keep";
import { shopSettings } from "./lib/shopSettings";
import { loadPayOff, knownPayOff, knownPayPal, onPayOff } from "./lib/payOff";
import { isSignInLink, landing } from "./lib/landing";
import { NAV_ITEMS, DEFAULT_CATEGORIES, DEFAULT_STATE } from "./constants";
import { NEWS_ID } from "./lib/a11y";
import { readPreview } from "./lib/seasons";
import { LOOK_SWITCHER_ON, lookLoaded, lookNow, inviteDue, inviteSeen } from "./looks/looks";
// The V1 · V2 · V3 switcher, shown while its flag is on. In the shop's first file, so its line is there with the page
// and nothing moves when it arrives; it is small, and carries none of a look's own parts.
import LookSwitcher from "./looks/LookSwitcher.jsx";

import CookieBanner from "./components/CookieBanner";
import Footer from "./components/Footer";
import MarqueeStrip from "./components/MarqueeStrip";
import WelcomeSplash from "./components/WelcomeSplash";
import SocialIcons from "./components/SocialIcons";
import FloatingCart from "./components/FloatingCart";
import CartJoy from "./components/CartJoy";
import SeasonalLayer from "./components/SeasonalLayer";
import { seasonFor } from "./lib/seasons";
import MobileBottomNav from "./components/MobileBottomNav";
import WelcomeModal from "./components/WelcomeModal";
import GiftTab from "./components/GiftTab";
import { giftStatus, windowDue, invited, declined, claimed, onGift } from "./lib/welcomeGift";
import { welcomeSeason, greetingFor, seasonFirst } from "./lib/welcomeSeason";
import { rememberedEmail, onRemembered } from "./lib/cartMemory";
import CartMemory from "./components/CartMemory";
import CartRemembered from "./components/CartRemembered";
import AuthModal from "./components/AuthModal";
import ArtworkModal from "./components/ArtworkModal";
import PriceInquiryModal from "./components/PriceInquiryModal";
import TrackOrderModal from "./components/TrackOrderModal";
import BuyerAuthModal from "./components/BuyerAuthModal";
import NewPasswordModal from "./components/NewPasswordModal";

import InvoicePage from "./pages/InvoicePage";
import { readInvoiceParams } from "./lib/invoiceView";
import { liveCart } from "./lib/liveCart";
import CardReturnPage from "./pages/CardReturnPage";
import { readCardReturn, dropCardOrder, withoutTitles } from "./lib/cartOrder";
import { firstEntry, newEntry, samePageAgain } from "./lib/backInside";
import { readAdminLink, withoutAdminLink, askOpenList, isAdminDoor, takeDoor } from "./lib/adminLink";
import { readUnsubscribe, withoutUnsubscribe } from "./lib/unsubscribeLink";
import ThreadPage from "./pages/ThreadPage";
import UnsubscribePage from "./pages/UnsubscribePage";
import PrivacyPage from "./pages/PrivacyPage";
import GiveawayPage from "./pages/GiveawayPage";
import GiveawayInvite from "./components/GiveawayInvite";
import { readGiveaway, withoutGiveaway } from "./lib/lookVote";
import CarePage from "./pages/CarePage";
import HomePage from "./pages/HomePage";
import CatalogPage from "./pages/CatalogPage";
import CollectionsPage from "./pages/CollectionsPage";
import CartPage from "./pages/CartPage";
import NewCollectionsPage from "./pages/NewCollectionsPage";
import SpecialsPage from "./pages/SpecialsPage";
import SoldPage from "./pages/SoldPage";
import SpecialOrdersPage from "./pages/SpecialOrdersPage";
import AuctionsPage from "./pages/AuctionsPage";
import PartnersPage from "./pages/PartnersPage";
import ContactPage from "./pages/ContactPage";
import AboutPage from "./pages/AboutPage";
import ChildrenPage from "./pages/ChildrenPage";
import CollectorsRoomPage from "./pages/CollectorsRoomPage";
import ExclusiveCollectorsPage from "./pages/ExclusiveCollectorsPage";
import BuyerDashboard from "./pages/BuyerDashboard";

import AdminPage from "./admin/AdminPage";
import { sellPrice } from "./lib/salePrice";
import { knownPins, loadPins } from "./lib/collectionPins";
import { useMotion } from "./lib/motion";

// Pages that only exist while their link (?thread= / ?invoice= / ?unsubscribe=) is in the address bar,
// and the way back from a card payment on Stripe (?cart=FA-...&card=...), which is read once on arrival.
const LINK_PAGES = new Set(["conversation", "invoice", "unsubscribe", "card-return", "giveaway-confirm"]);
// Where the Collectors Room was opened from: "admin" (the Admin Panel), or "" (the site).
const ROOM_FROM = "fonkiart-room-from";
// The shop's settings, read and saved (src/lib/shopSettings.js: never saved by the site itself).
const shop = shopSettings({ db: supabase, admin: adminDb, otherCategories: DEFAULT_CATEGORIES });
// This page was opened by the sign-in link in an email (read before supabase-js takes it out).
const BY_SIGN_IN_LINK = isSignInLink(window.location.hash);

export default function App() {
  // The look this page is in (src/looks/looks.js): its own header and Home, or null for V1, the shop's own.
  const look = lookLoaded();
  // The footer's Animations switch (src/lib/motion.js): off, the Home window hangs three still pieces.
  const motion = useMotion();
  const [invoiceToken] = useState(() => new URLSearchParams(window.location.search).get("invoice"));
  const [invoiceShopView] = useState(() => readInvoiceParams(window.location.search).shopView);
  const [threadToken]  = useState(() => new URLSearchParams(window.location.search).get("thread"));
  // "Unsubscribe" in a coupon email (src/lib/unsubscribeLink.js): its own small page.
  const [unsubToken]   = useState(() => readUnsubscribe(window.location.search));
  // "Confirm my entry" in the Giveaway's email (src/lib/lookVote.js): the rules page, which confirms it first.
  const [giveawayToken] = useState(() => readGiveaway(window.location.search));
  // The Giveaway's invitation: once per browser, after the look icon's first tap from V1 to V2 (src/looks/looks.js).
  const [invite, setInvite] = useState(false);
  const [deepLinkId]   = useState(() => new URLSearchParams(window.location.search).get("artwork"));
  // Back from paying a Cart order by card: { ref, session } once paid, { ref, cancelled } from
  // Stripe's own page without paying (src/lib/cartOrder.js readCardReturn).
  const [cardReturn]   = useState(() => readCardReturn(window.location.search));
  // The daily email's "Open in Admin → Orders" (?admin=unfinished or carts, src/lib/adminLink.js):
  // Admin -> Orders with the list it is about open. Read once (Admin's tab is set to Orders here, before
  // it is read below), then taken out of the address bar.
  const [adminLink]    = useState(() => { const link = readAdminLink(window.location.search); if (link) keep.set("fonkiart-admin-tab", "orders"); return link; });
  // fonkiart.com/admin (vercel.json sends it to /#/admin): Admin, which asks for its password on a device that isn't
  // signed in (src/lib/adminLink.js isAdminDoor). Read once, then taken out of the address bar.
  const [adminDoor]    = useState(() => isAdminDoor(window.location.hash));
  const [deepModal, setDeepModal] = useState(null);
  const [deepPriceInquiry, setDeepPriceInquiry] = useState(null);
  // "#admin-reset=<token>" / "#reset=<token>" are the links in the admin and customer
  // password reset emails. They open over the home page, and the hash is cleared so
  // the token doesn't linger.
  const [resetLink, setResetLink] = useState(() => {
    const m = window.location.hash.match(/^#(admin-reset|reset)=([A-Za-z0-9_-]{43})$/);
    return m ? { admin: m[1] === "admin-reset", token: m[2] } : null;
  });
  const [loginNotice, setLoginNotice] = useState(null);
  // "Sign in and your cart is saved too." (SignInLine): the sign-in window, with that email in it.
  const signInAs = (email) => { setLoginNotice({ email, text: "" }); setLoginModal(true); };
  // The link in our answers (?thread=<token>) opens the conversation INSIDE the full
  // site, with the menu, top bar and footer (Andy, 2026-11-13: "should go to the full
  // site not a chat site").
  // The invoice link (?invoice=<token>) does the same (Andy, 2026-11-17: "should go to
  // the site ... not to some lost page somewhere").
  const [page, setPage] = useState(() => (threadToken ? "conversation" : invoiceToken ? "invoice" : cardReturn ? "card-return" : unsubToken ? "unsubscribe" : resetLink ? "home" : giveawayToken ? "giveaway-confirm" : adminDoor ? "admin" : adminLink ? "admin" : readPreview(window.location.search) ? "home" : keep.get("fonkiart-page") || "home"));
  const pageRef = useRef(page);
  useEffect(() => { pageRef.current = page; }, [page]);
  useEffect(() => {
    if (resetLink) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [resetLink]);
  // The way back from Stripe is read once (above), then taken out of the address bar, so a
  // reload or the next page never carries it.
  useEffect(() => {
    if (!cardReturn) return;
    const q = new URLSearchParams(window.location.search);
    q.delete("cart"); q.delete("card");
    const rest = q.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
  }, [cardReturn]);
  const [pendingCategory, setPendingCategory] = useState(null);
  const goToCategory = (cat) => { setPendingCategory(cat); setPage("catalog"); };
  const goToPage = (p) => { if (p === "catalog") setPendingCategory(null); setPage(p); };
  // The Cart page, opened afresh: on the cart itself ("View Cart", also from inside its checkout,
  // where it did nothing before), or straight on its checkout ("Checkout →" on a piece already in
  // the cart; Andy, 2026-11-23: "once a item is clicked ( the shop buttom ) , the button of that item
  // should be checkout !").
  const [cartView, setCartView] = useState({ n: 0, checkout: false });
  const openCart = (checkout) => { setCartView(v => ({ n: v.n + 1, checkout })); setPage("cart"); };
  const goCheckout = () => openCart(true);
  const [data, setData] = useState(null);
  const [artworks, setArtworks] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // The menu with the keyboard (2026-12-02): opened, the keyboard goes into it; Escape closes it and
  // the keyboard goes back to its button; a choice in it leaves the keyboard on that button, not on
  // a menu that is no longer on the screen.
  const menuBtn = useRef(null);
  const menu = useRef(null);
  const closeMenu = () => { if (menu.current?.contains(document.activeElement)) menuBtn.current?.focus({ preventScroll: true }); setSidebarOpen(false); };
  useEffect(() => {
    if (!sidebarOpen) return undefined;
    menu.current?.querySelector(".nav-item")?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === "Escape") { menuBtn.current?.focus({ preventScroll: true }); setSidebarOpen(false); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sidebarOpen]);
  const [showWelcome, setShowWelcome] = useState(false);
  // The season on the calendar today, read once: it orders the collections (src/lib/byCollection.js).
  const [season] = useState(() => seasonFor(new Date()));
  // The Welcome Gift (src/lib/welcomeGift.js): never invited, invited, declined or claimed, kept for good in this
  // browser. An email given in the window or the cart's 5-minute box (both send the code) is claimed, here or in
  // another tab: from then on no window and no "Get 15% OFF" tab.
  const [gift, setGift] = useState(() => giftStatus(rememberedEmail()));
  useEffect(() => {
    const look = () => setGift(giftStatus(rememberedEmail()));
    const stopGift = onGift(look), stopEmail = onRemembered(look);
    return () => { stopGift(); stopEmail(); };
  }, []);
  // The season the welcome window wears (src/lib/welcomeSeason.js): its greeting, and the season's own pieces first.
  // Known before the window opens (it waits 1.5s), so it never jumps in; the same one read as the falling layer's.
  const [welcomeDress, setWelcomeDress] = useState(null);
  useEffect(() => { let on = true; welcomeSeason().then((k) => { if (on) setWelcomeDress(k); }); return () => { on = false; }; }, []);
  const cartSaving = useCartSaving(); // is cart saving on (its SQL has run)? Only then does the site say a cart is saved
  const [cart, setCart] = useState(() => keptJson("fonkiart-cart", []));
  const [cartOpen, setCartOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [authModal, setAuthModal] = useState(false);
  const [trackModal, setTrackModal] = useState(false);
  const [loginModal, setLoginModal] = useState(false);
  const [adminAuthed, setAdminAuthed] = useState(() => adminHasToken());
  const [adminTab, setAdminTabState] = useState(() => keep.get("fonkiart-admin-tab") || "dashboard");
  useEffect(() => {
    if (!adminLink) return;
    askOpenList(adminLink);
    window.history.replaceState(window.history.state, "", window.location.pathname + withoutAdminLink(window.location.search) + window.location.hash);
  }, [adminLink]);
  useEffect(() => {
    if (adminDoor) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, [adminDoor]);
  const setAdminTab = (t) => { keep.set("fonkiart-admin-tab", t); setAdminTabState(t); };
  // The Collectors Room leads back to where it was opened from (Andy: "when going to the collectors
  // room there's no way back to the orders page"): from Admin, "← Back to Orders". Kept beside the
  // page, so a reload in the room still knows.
  const [roomFrom, setRoomFromState] = useState(() => keep.get(ROOM_FROM) || "");
  const setRoomFrom = (from) => { keep.set(ROOM_FROM, from); setRoomFromState(from); };
  // "My Account" / mobile account icon — go straight back to admin if already logged in,
  // without re-prompting for the admin password. AdminPage still re-verifies the token
  // with the server on mount, so a stale/forged token doesn't get a free pass here.
  const goAccount = () => {
    if (user?.user_metadata?.role === "buyer") { setPage("buyer-dashboard"); return; }
    if (adminHasToken()) { setPage("admin"); return; }
    setLoginModal(true);
  };
  const [collectorsClient, setCollectorsClient] = useState(() => keptJson("fonkiart-collectors-client", null));
  // A tap on the welcome in the ticker (src/components/WelcomeSplash.jsx): their own room.
  const openWelcomed = (to) => { if (to === "collectors-room") setRoomFrom(""); setPage(to); };

  // The moment a piece goes in (CartJoy): only for a tap that adds it, never for a cart that comes back.
  const [joy, setJoy] = useState(null);
  const addToCart = (item) => {
    setCart(prev => prev.find(i => i.id === item.id) ? prev : [...prev, item]);
    if (!cart.some(i => i.id === item.id)) setJoy(prev => ({ n: (prev?.n || 0) + 1, item }));
  };
  const removeFromCart = (id) => {
    setCart(prev => prev.filter(i => i.id !== id));
  };
  // A Cart order paid by card (back from Stripe, or the checkout or the cart finding it paid):
  // only its pieces leave the cart, each title once, and the order kept for paying again is
  // done with.
  const paidCart = (titles) => {
    dropCardOrder();
    setCart(prev => withoutTitles(prev, titles));
  };

  // Brief pulse on the cart icon whenever an item is added, so it's easier to spot.
  const prevCartLen = useRef(cart.length);
  const [cartPulse, setCartPulse] = useState(false);
  useEffect(() => {
    if (cart.length > prevCartLen.current) {
      setCartPulse(true);
      const t = setTimeout(() => setCartPulse(false), 600);
      prevCartLen.current = cart.length;
      return () => clearTimeout(t);
    }
    prevCartLen.current = cart.length;
  }, [cart.length]);

  const loadArtworks = async () => {
    if (!supabase) return;
    try {
      const { data: rows } = await supabase.from("Artworks").select("*").order("created_at", { ascending: false });
      setArtworks(rows || []);
      if (rows) setCart(prev => liveCart(prev, rows));
      if (deepLinkId && rows) {
        const found = rows.find(a => String(a.id) === String(deepLinkId));
        if (found) setDeepModal(found);
      }
    } catch(e) { console.error("Artworks load:", e); }
  };

  useEffect(() => {
    const init = async () => {
      const local = await loadData();
      // The shop's own settings; not read (null): this browser's copy, or the built-in ones, are only
      // shown, never saved over the shop's.
      const remote = await shop.load();
      setData({ ...(local || JSON.parse(JSON.stringify(DEFAULT_STATE))), ...remote });
    };
    init();
    loadArtworks();
    // Once a visit in each tab, until the email is given or "No, thank you" is chosen (src/lib/welcomeGift.js).
    if (!threadToken && !invoiceToken && !cardReturn && !unsubToken && !keepTab.get("fonkiart-welcome-seen") && windowDue(giftStatus(rememberedEmail()), false)) {
      setTimeout(() => { if (!windowDue(giftStatus(rememberedEmail()), !!keepTab.get("fonkiart-welcome-seen"))) return; setGift(invited()); setShowWelcome(true); }, 1500);
    }
  }, []);

  // Aliana's "Offer at checkout" switches (src/lib/payOff.js): which of Zelle, Venmo, Cash App and PayPal are switched
  // off, and the shop's PayPal (kept with them, never a Settings column), asked once a visit; until known, none off
  // and no PayPal (as before the switches). A switch or a PayPal she saves in Admin shows at once.
  const [payOff, setPayOff] = useState(knownPayOff);
  const [paypal, setPayPal] = useState(knownPayPal);
  useEffect(() => {
    let on = true;
    loadPayOff().then((off) => { if (on && off) { setPayOff(off); setPayPal(knownPayPal()); } });
    const stop = onPayOff((off, name) => { if (on) { setPayOff(off); setPayPal(name); } });
    return () => { on = false; stop(); };
  }, []);

  // The collections Aliana pinned to the top of the shop (src/lib/collectionPins.js): asked once a visit, when the
  // shop first opens; a pin she saves in Admin in this same tab shows at once. Until they are known the shop hangs
  // by itself: the collections with a piece for sale first.
  const [pins, setPins] = useState(knownPins);
  const shopOpen = page === "catalog" || page === "artprints";
  useEffect(() => {
    if (!shopOpen) return undefined;
    let on = true;
    loadPins().then((p) => { if (on) setPins(p); });
    return () => { on = false; };
  }, [shopOpen]);

  // Not the conversation, the invoice or Unsubscribe: they only exist while their link is in the address bar.
  useEffect(() => { if (!LINK_PAGES.has(page)) keep.set("fonkiart-page", page); }, [page]);
  // The Unsubscribe link stays in the address bar while its page is open (a reload opens it again)
  // and leaves with it.
  useEffect(() => {
    if (!unsubToken || page === "unsubscribe") return;
    window.history.replaceState(window.history.state, "", window.location.pathname + withoutUnsubscribe(window.location.search) + window.location.hash);
  }, [unsubToken, page]);
  // The Giveaway's link, the same way.
  useEffect(() => {
    if (!giveawayToken || page === "giveaway-confirm") return;
    window.history.replaceState(window.history.state, "", window.location.pathname + withoutGiveaway(window.location.search) + window.location.hash);
  }, [giveawayToken, page]);
  // The invitation opens a moment after V2 has drawn, never over a page opened from an email; it opens once.
  useEffect(() => {
    if (!LOOK_SWITCHER_ON || !inviteDue() || LINK_PAGES.has(pageRef.current)) return undefined;
    const t = setTimeout(() => { inviteSeen("shown"); setInvite(true); }, 900);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => { keep.set("fonkiart-cart", JSON.stringify(cart)); }, [cart]);
  // After the line above: it counts on the cart being kept here first.
  useSavedCart({ cart, setCart, user, artworks, saving: cartSaving });
  useEffect(() => {
    if (collectorsClient) keep.set("fonkiart-collectors-client", JSON.stringify(collectorsClient));
    else keep.remove("fonkiart-collectors-client");
  }, [collectorsClient]);

  // Every page (and every admin section) opens at the top. Without this the
  // browser kept the old scroll position, so a menu tap from far down one page
  // landed far down the next — Andy, 2026-11-12: "big bug". Layout effect, so
  // the new page is never painted at the old position first.
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  }, []);
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [page, adminTab]);

  // Browser back/forward support — without this, navigating into a page
  // (e.g. Admin) never adds a history entry, so the back button leaves the
  // site entirely (or does nothing) instead of returning to the prior page.
  // Admin tab switches (Dashboard/Artworks/Leads/.../Settings) are tracked
  // too, so Back steps through admin sections before leaving Admin.
  // A checkout (or an invoice's card form) open on a page has Back step inside
  // it first: src/lib/backInside.js. A layout effect, so a page opened with its
  // checkout on it (goCheckout) has its own entry before the checkout adds its.
  const isFirstRender = useRef(true);
  const fromPopState = useRef(false);
  const shown = useRef({ page, adminTab });
  useLayoutEffect(() => {
    shown.current = { page, adminTab };
    if (isFirstRender.current) {
      isFirstRender.current = false;
      history.replaceState(firstEntry({ page, adminTab }), "", window.location.href);
      return;
    }
    if (fromPopState.current) { fromPopState.current = false; return; }
    history.pushState(newEntry({ page, adminTab }), "", window.location.href);
  }, [page, adminTab]);

  useEffect(() => {
    const onPopState = (e) => {
      if (samePageAgain(e.state)) { history.back(); return; }
      const to = e.state?.page || "home", tab = e.state?.adminTab || shown.current.adminTab;
      // Back on the same page (inside its checkout): no page change is coming to skip the entry of.
      if (to !== shown.current.page || tab !== shown.current.adminTab) fromPopState.current = true;
      setPage(to);
      if (e.state?.adminTab) setAdminTabState(e.state.adminTab);
    };
    // A tab already on the shop sent to #/admin (typed in the address bar, a bookmark, a link): Admin, which asks for its
    // password on a device that isn't signed in (takeDoor, src/lib/adminLink.js). Before 2026-12-16 the door was read
    // only as the shop opened, so such a tab stayed on the shop. Heard first, on the new entry's popstate (and on its
    // hashchange, for a browser that sends no popstate): Back and Forward above read nothing more from it. Back from
    // Admin goes to the page before it; every other address is read as before.
    const openDoor = (e) => {
      if (!takeDoor(window, () => newEntry({ page: "admin", adminTab: shown.current.adminTab }))) return;
      e.stopImmediatePropagation();
      if (shown.current.page !== "admin") { fromPopState.current = true; setPage("admin"); }
    };
    window.addEventListener("popstate", openDoor);
    window.addEventListener("hashchange", openDoor);
    window.addEventListener("popstate", onPopState);
    return () => { window.removeEventListener("popstate", openDoor); window.removeEventListener("hashchange", openDoor); window.removeEventListener("popstate", onPopState); };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    // Who is signed in, as this tab hears of it, and where signing in takes them: once, as they sign in
    // (src/lib/landing.js). A signed-in customer opening a conversation or invoice link stays on it.
    let was; // undefined until the first answer
    const heard = (u) => {
      const to = landing({ user: u, was, byLink: BY_SIGN_IN_LINK, hidden: document.hidden, stays: LINK_PAGES.has(pageRef.current) });
      // My Account with nobody signed in (the sign-in ran out): there is nothing there to show.
      if (!u && pageRef.current === "buyer-dashboard") setPage("home");
      was = u?.id || "";
      setUser(u);
      if (!to) return;
      // The Collectors Room remembers where it was opened from.
      if (to === "collectors-room" && pageRef.current !== to) setRoomFrom(pageRef.current === "admin" ? "admin" : "");
      setPage(to);
    };
    supabase.auth.getSession().then(({ data: { session } }) => heard(session?.user || null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => heard(session?.user || null));
    return () => subscription.unsubscribe();
  }, []);

  // A new page: the keyboard (and a screen reader) goes to its start, unless a window is open over it.
  const main = useRef(null);
  const lastPage = useRef(page);
  useEffect(() => {
    if (lastPage.current === page) return;
    lastPage.current = page;
    const at = document.activeElement;
    if (at?.closest?.('[aria-modal="true"]') || (at && at !== document.body && main.current?.contains(at))) return;
    main.current?.focus({ preventScroll: true });
  }, [page]);

  useEffect(() => {
    const titles = {
      home:"Fonkiart — Original Art & Fine Art Prints | IslaMorada, Florida Keys",
      catalog:"Original Art — Fonkiart", cart:"Your Cart — Fonkiart", collections:"Collections — Fonkiart", artprints:"Art Prints — Fonkiart", new:"New Collections — Fonkiart",
      specials:"Specials — Fonkiart", archive:"Past Works — Fonkiart",
      special:"Special Orders — Fonkiart", auctions:"Auctions — Fonkiart",
      partners:"Partners — Fonkiart", contact:"Contact — Fonkiart",
      about:"About Fonkiart", children:"Children Benefit — Fonkiart",
      admin:"Admin — Fonkiart", "buyer-dashboard":"My Account — Fonkiart",
      conversation:"Your Conversation — Fonkiart", invoice:"Your Invoice — Fonkiart",
      unsubscribe:"Coupon Emails — Fonkiart", privacy:"Privacy — Fonkiart", care:"Care & Delivery — Fonkiart",
      giveaway:"The Giveaway — Fonkiart", "giveaway-confirm":"The Giveaway — Fonkiart",
      "card-return": cardReturn?.cancelled ? "Your Cart — Fonkiart" : "Your Order — Fonkiart",
    };
    document.title = titles[page] || "Fonkiart";
  }, [page, cardReturn]);

  // The screen (and this browser's copy) change only once the shop has saved it: a refused save threw
  // here AFTER showing the new category, so it sat in the menu as if saved (12-08, "Minis").
  const updateData = async (patch) => {
    const { items: _, ...rest } = patch;
    const next = { ...data, ...rest };
    if (rest.settings || rest.categories) await shop.save(next.settings, next.categories);
    setData(next);
    await saveData(next);
  };

  const cleanArtwork = (item) => {
    const imgs = Array.isArray(item.images) && item.images.length > 0 ? item.images : (item.image ? [item.image] : []);
    return {
      id: item.id, title: item.title || '', category: item.category || '',
      price: item.price !== '' && item.price != null ? Number(item.price) : null,
      salePrice: item.salePrice !== '' && item.salePrice != null ? Number(item.salePrice) : null,
      description: item.description || '', medium: item.medium || '', dimensions: item.dimensions || '',
      image: imgs[0] || '', images: imgs,
      isNew: !!item.isNew, isSold: !!item.isSold, isChildren: !!item.isChildren,
      isCollectorsOnly: !!item.isCollectorsOnly, isEarlyAccess: !!item.isEarlyAccess,
      stripeLink: item.stripeLink || '',
    };
  };

  // Each of these throws when the shop didn't save it: the screen changes only once the database has.
  const addArtwork    = async (entry) => { if (!supabase) return; const { data: row, error } = await adminDb.from("Artworks").insert([cleanArtwork(entry)]).select().single(); if (error) throw error; setArtworks(prev => [row || entry, ...prev]); };
  const editArtwork   = async (id, entry) => { if (!supabase) return; const { error } = await adminDb.from("Artworks").update(cleanArtwork(entry)).eq("id", id); if (error) throw error; setArtworks(prev => prev.map(a => a.id === id ? { ...a, ...entry } : a)); };
  const deleteArtwork = async (id) => { if (!supabase) return; const { error } = await adminDb.from("Artworks").delete().eq("id", id); if (error) throw error; setArtworks(prev => prev.filter(a => a.id !== id)); };
  const patchArtwork  = async (id, patch) => { if (!supabase) return; const { error } = await adminDb.from("Artworks").update(patch).eq("id", id); if (error) throw error; setArtworks(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a)); };

  const settingsNow = useMemo(() => (data ? { ...data.settings, payOff, paypalHandle: paypal } : null), [data, payOff, paypal]);
  const mergedData = data ? { ...data, settings: settingsNow, items: artworks.length > 0 ? artworks : (data.items || []) } : null;
  // "Explore the collection" from a checkout whose piece has just found its collector: the Shop at that piece's
  // collection, or the Shop's All when it is not one of the shop's collections.
  const openShopAt = (cat) => goToCategory(cat && mergedData?.categories?.includes(cat) ? cat : null);

  if (!mergedData) return <div style={{ display:"flex", alignItems:"center", justifyContent:"center", height:"100vh", fontFamily:"'Cormorant Garamond',serif", fontSize:22, color:"#8a8078" }}>Loading Fonkiart…</div>;

  if (page === "buyer-dashboard" && user) return <BuyerDashboard user={user} onLogout={async () => { await supabase.auth.signOut(); setUser(null); setPage("home"); }} onBack={() => setPage("home")} />;

  if (page === "collectors" && collectorsClient) return <ExclusiveCollectorsPage client={collectorsClient} onLogout={() => { setCollectorsClient(null); setPage("home"); }} artworks={mergedData?.items ?? []} />;

  if (page === "collectors-room") return <CollectorsRoomPage user={user} artworks={mergedData?.items ?? []} settings={mergedData?.settings} onLogout={async () => { await supabase.auth.signOut(); setUser(null); setPage("home"); }} onBack={() => setPage("home")} isAdmin={user?.email?.toLowerCase() === "fonkiart@gmail.com"} onAdminEnter={() => setPage("admin")}
    onBackToOrders={roomFrom === "admin" ? () => { setAdminTab("orders"); setPage("admin"); } : undefined} />;

  if (page === "admin") return <AdminPage data={mergedData} updateData={updateData} addArtwork={addArtwork} editArtwork={editArtwork} deleteArtwork={deleteArtwork} patchArtwork={patchArtwork} loadArtworks={loadArtworks} onBack={() => setPage("home")} autoAuth={adminAuthed} onAutoAuthUsed={() => setAdminAuthed(false)} onViewRoom={() => { setRoomFrom("admin"); setPage("collectors-room"); }} tab={adminTab} setTab={setAdminTab} />;

  const currentNav = page === "cart" || (page === "card-return" && !cardReturn?.session) ? { label: "Your Cart", Icon: ShoppingBag }
    : page === "card-return" ? { label: "Your Order", Icon: Receipt }
    : page === "conversation" ? { label: "Your Conversation", Icon: MessageCircle }
    : page === "invoice" ? { label: "Your Invoice", Icon: Receipt }
    : page === "unsubscribe" ? { label: "Coupons", Icon: Mail }
    : page === "privacy" ? { label: "Privacy", Icon: Lock }
    : page === "care" ? { label: "Care", Icon: Package }
    : page === "giveaway" || page === "giveaway-confirm" ? { label: "Giveaway", Icon: Gift }
    : (NAV_ITEMS.find(n => n.id === page) || NAV_ITEMS[0]);

  // The menu button, the cart and the account: the shop's one copy, in every look's header.
  const menuButton = (
    <button ref={menuBtn} className="hamburger" aria-label="Menu" aria-expanded={sidebarOpen} aria-controls="site-menu" onClick={() => setSidebarOpen(o => !o)}><Menu size={24} /></button>
  );
  const topIcons = (
    <>
      {/* The look icon (src/looks/LookSwitcher.jsx): beside the cart and the account, in every look. Not in the Cart (and
          its checkout), nor on a page opened from an email: a tap opens the page again in the next look. */}
      {LOOK_SWITCHER_ON && page !== "cart" && !LINK_PAGES.has(page) && <LookSwitcher />}
      <button onClick={() => setCartOpen(o => !o)} title="Shopping Cart" aria-label={`Shopping Cart, ${cart.length} ${cart.length === 1 ? "piece" : "pieces"}`} aria-expanded={cartOpen} className={`topbar-icon-btn topbar-cart${cartPulse ? " cart-icon-pulse" : ""}`}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
        {cart.length > 0 && <span className="cart-fab-badge" style={{ position:"absolute", top:"calc(50% - 21px)", right:"calc(50% - 24px)" }}>{cart.length}</span>}
      </button>
      <button onClick={goAccount} title="My Account" aria-label="My Account" className="topbar-icon-btn topbar-account">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        {user && <span style={{ position:"absolute", bottom:"calc(50% - 11px)", right:"calc(50% - 11px)", width:8, height:8, borderRadius:"50%", background:"var(--ok)", border:"1px solid #fff" }} />}
      </button>
    </>
  );

  return (
    <div className="layout">
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      <p id={NEWS_ID} className="sr-only" role="status" aria-live="polite" aria-atomic="true" />
      <div className={`sidebar-overlay${sidebarOpen ? " open" : ""}`} onClick={() => setSidebarOpen(false)} />

      <aside id="site-menu" ref={menu} className={`sidebar${sidebarOpen ? " open" : ""}`} aria-label="Menu">
        <div className="sidebar-logo" style={{ cursor:"pointer" }} onClick={() => { setPage("home"); setSidebarOpen(false); }}>
          <div className="logo-text"><div className="logo-dot" />Fonkiart</div>
          <div className="logo-sub">Art & Fine Art Prints</div>
        </div>
        <nav className="sidebar-nav" aria-label="Shop">
          {NAV_ITEMS.filter(({ id }) => mergedData.settings.navVisible?.[id] !== false).map(({ id, label, Icon }) => (
            <button key={id} className={`nav-item${page === id ? " active" : ""}`} aria-current={page === id ? "page" : undefined} onClick={() => { if (id === "catalog") setPendingCategory(null); setPage(id); closeMenu(); }}>
              <Icon size={19} />{label}
            </button>
          ))}
          <div style={{ borderTop:"2px solid var(--border)", margin:"8px 0" }} />
          <button className="nav-item" onClick={() => { closeMenu(); setTrackModal(true); }}><Package size={19} />Track My Order</button>
          <button className="nav-item" onClick={() => { closeMenu(); goAccount(); }}>
            <LogIn size={23} />
            {user?.user_metadata?.role === "buyer"
              ? user.user_metadata?.name?.split(" ")[0] || "My Account"
              : collectorsClient ? collectorsClient.name?.split(" ")[0] || "My Account"
              : "Login / Sign Up"}
          </button>
          <button className="nav-item" onClick={() => { closeMenu(); setAuthModal(true); }}><KeyRound size={19} />Request Access</button>
        </nav>
        <div className="sidebar-bottom" />
      </aside>

      <div className="content">
        {look?.Header ? (
          <look.Header page={page} navVisible={mergedData.settings.navVisible} go={goToPage} menuButton={menuButton} icons={topIcons} onShop={() => goToPage("catalog")} />
        ) : (
        <div className="topbar">
          <div className="topbar-left">
            {menuButton}
            <SocialIcons settings={data.settings} className="social-icons-desktop" />
            {page !== "home" && (
              <div className="topbar-title"><currentNav.Icon size={19} style={{ flexShrink:0 }} /><span className="topbar-title-text">{currentNav.label}</span></div>
            )}
          </div>
          {page === "home" && (
            <div className="topbar-logo" style={{ position:"absolute", left:"50%", transform:"translateX(-50%)", fontFamily:"'Cormorant Garamond',serif", fontSize:20, fontWeight:600, letterSpacing:".14em", textTransform:"uppercase", color:"var(--ink)", display:"flex", alignItems:"center", gap:8, pointerEvents:"none" }}>
              <div style={{ width:5, height:5, borderRadius:"50%", background:"var(--gold)", flexShrink:0 }} />Fonkiart
            </div>
          )}
          <div className="topbar-right">
            {topIcons}
            {page !== "home" && <button className="topbar-home-btn" onClick={() => setPage("home")} style={{ background:"none", border:"none", cursor:"pointer", fontFamily:"'DM Sans',sans-serif", fontSize:16, letterSpacing:".1em", color:"#8a6a20", display:"flex", alignItems:"center", gap:5, padding:0 }}>← Home</button>}
            {page === "home" && <button className="topbar-tag" onClick={() => goToPage("catalog")} style={{ cursor:"pointer", border:"none" }}>Shop Now</button>}
          </div>
        </div>
        )}

        {showWelcome && <WelcomeModal onClose={() => { setShowWelcome(false); keepTab.set("fonkiart-welcome-seen","1"); }} onDecline={() => { setGift(declined()); setShowWelcome(false); keepTab.set("fonkiart-welcome-seen","1"); }} onClaimed={() => setGift(claimed())} discount={mergedData.settings.couponDiscount ?? 15} artworks={seasonFirst(mergedData.items, welcomeDress)} greeting={greetingFor(welcomeDress)} saving={cartSaving} onSignIn={user ? undefined : signInAs} />}
        {authModal && <AuthModal user={user} onClose={() => setAuthModal(false)} artworks={mergedData.items} />}
        <CartMemory cart={cart} user={user} settings={mergedData.settings} quiet={LINK_PAGES.has(page)} saving={cartSaving} onSignIn={user ? undefined : signInAs} />
        {trackModal && <TrackOrderModal onClose={() => setTrackModal(false)} />}
        {resetLink?.admin && <NewPasswordModal title="New Admin Password" subtitle="Choose the password you'll use to sign in to the admin."
          submitLabel="Save and open the admin →" onSubmit={(pw) => setAdminPassword(resetLink.token, pw)} onClose={() => setResetLink(null)}
          onDone={() => { setResetLink(null); setAdminAuthed(true); setPage("admin"); }} />}
        {resetLink && !resetLink.admin && <NewPasswordModal title="New Password" subtitle="Choose a new password for your Fonkiart account."
          submitLabel="Save my new password →" onClose={() => setResetLink(null)}
          onSubmit={async (pw) => { const r = await storeCall("reset-set", { token: resetLink.token, password: pw }); setLoginNotice({ email: r.email, text: "Password changed. Sign in with your new password." }); }}
          onDone={() => { setResetLink(null); setLoginModal(true); }} />}
        {loginModal && <BuyerAuthModal initialEmail={loginNotice?.email} notice={loginNotice?.text} onClose={() => { setLoginModal(false); setLoginNotice(null); }}onAdminLogin={() => { setAdminAuthed(true); setPage("admin"); setLoginModal(false); setSidebarOpen(false); }} onClientLogin={(client) => { setCollectorsClient(client); setPage("collectors"); setLoginModal(false); setSidebarOpen(false); }} />}
        {invite && <GiveawayInvite current={lookNow()} onClose={(how) => { inviteSeen(how); setInvite(false); }} onRules={() => { inviteSeen("exploring"); setInvite(false); goToPage("giveaway"); }} />}
        {/* The welcome in the ticker: just before the strip, which it pauses while it shows (src/welcome.css). */}
        <WelcomeSplash user={user} client={collectorsClient} page={page} cartOpen={cartOpen} onOpen={openWelcomed} />
        <MarqueeStrip settings={data.settings} setPage={goToPage} onCart={() => openCart(false)} />

        <main id="main" ref={main} tabIndex={-1}>
        {page === "home"     && (look?.Home ? <look.Home setPage={goToPage} data={mergedData} onView={setDeepModal} /> : <HomePage setPage={goToPage} data={mergedData} onView={setDeepModal} motion={motion} />)}
        {page === "catalog"  && <CatalogPage data={mergedData} pins={pins} season={season} addToCart={addToCart} cart={cart} onCheckout={goCheckout} initialCategory={pendingCategory} key={pendingCategory || "all"} pageName="catalog" onContact={() => goToPage("contact")} />}
        {page === "artprints" && <CatalogPage data={mergedData} pins={pins} season={season} addToCart={addToCart} cart={cart} onCheckout={goCheckout} initialCategory="Art Prints" key="artprints" pageName="artprints" onContact={() => goToPage("contact")} />}
        {page === "collections" && <CollectionsPage data={mergedData} pins={pins} season={season} setPage={goToPage} goToCategory={goToCategory} />}
        {(page === "cart" || (page === "card-return" && !cardReturn?.session)) && <CartPage key={cartView.n} startCheckout={cartView.checkout} onStarted={() => setCartView(v => ({ ...v, checkout: false }))} cart={cart} removeFromCart={removeFromCart} addToCart={addToCart} items={mergedData.items} settings={mergedData.settings} setPage={goToPage} openShopAt={openShopAt} onPaid={paidCart} cancelledRef={page === "card-return" ? cardReturn?.ref : undefined} savedFor={<CartRemembered count={cart.length} user={user} saving={cartSaving} />} />}
        {page === "card-return" && cardReturn?.session && <CardReturnPage orderRef={cardReturn.ref} session={cardReturn.session} artworks={mergedData.items} onPaid={paidCart} setPage={goToPage} />}
        {page === "special"  && <SpecialOrdersPage setPage={goToPage} />}
        {page === "auctions" && <AuctionsPage />}
        {page === "partners" && <PartnersPage setPage={goToPage} />}
        {page === "contact"  && <ContactPage />}
        {page === "new"      && <NewCollectionsPage data={mergedData} addToCart={addToCart} cart={cart} onCheckout={goCheckout} onShop={() => goToPage("catalog")} />}
        {page === "specials" && <SpecialsPage data={mergedData} addToCart={addToCart} cart={cart} onCheckout={goCheckout} onShop={() => goToPage("catalog")} />}
        {page === "about"    && <AboutPage />}
        {page === "privacy"  && <PrivacyPage setPage={goToPage} />}
        {page === "archive"  && <SoldPage data={mergedData} onShop={() => goToPage("catalog")} />}
        {page === "children" && <ChildrenPage setPage={goToPage} />}
        {page === "care"     && <CarePage setPage={goToPage} />}
        {page === "conversation" && threadToken && <ThreadPage token={threadToken} embedded artworks={mergedData.items} />}
        {page === "invoice" && invoiceToken && <InvoicePage token={invoiceToken} shopView={invoiceShopView} embedded artworks={mergedData.items} />}
        {page === "unsubscribe" && unsubToken && <UnsubscribePage token={unsubToken} setPage={goToPage} />}
        {(page === "giveaway" || (page === "giveaway-confirm" && giveawayToken)) && <GiveawayPage token={page === "giveaway-confirm" ? giveawayToken : null} />}
        </main>

        <Footer settings={mergedData.settings} onTrackOrder={() => setTrackModal(true)} onCare={() => goToPage("care")} onPrivacy={() => goToPage("privacy")} onGiveaway={() => goToPage("giveaway")} />
        {/* The cookie note lives IN the page, under the footer, never over the shop (Andy, 2026-12-10: "should be in the site not over and go off when hit ok"). */}
        <CookieBanner onPrivacy={() => goToPage("privacy")} />
        <FloatingCart cart={cart} removeFromCart={removeFromCart} cartOpen={cartOpen} setCartOpen={setCartOpen} onView={setDeepModal} onViewCart={() => openCart(false)} />
        <MobileBottomNav page={page} setPage={goToPage} cartCount={cart.length} onCart={() => setCartOpen(true)} onAccount={goAccount} />
        {/* "Get 15% OFF" until the email is given (src/components/GiftTab.jsx): a tap opens the Welcome Gift. */}
        <GiftTab status={gift} open={showWelcome} page={page} cartOpen={cartOpen} discount={mergedData.settings.couponDiscount ?? 15} onOpen={() => setShowWelcome(true)} />

        {deepModal && !deepPriceInquiry && (
          <ArtworkModal
            item={deepModal}
            sold={!!deepModal.isSold}
            onClose={() => setDeepModal(null)}
            inCart={cart.some(i => i.id === deepModal.id)}
            onCheckout={() => { setDeepModal(null); setCartOpen(false); goCheckout(); }}
            onBuy={deepModal.isSold ? undefined : (s) => {
              setDeepModal(null);
              sellPrice(s) !== null ? addToCart(s) : setDeepPriceInquiry(s);
            }}
          />
        )}
        {deepPriceInquiry && (
          <PriceInquiryModal item={deepPriceInquiry} onClose={() => setDeepPriceInquiry(null)} />
        )}
        {joy && <CartJoy key={joy.n} item={joy.item} onDone={() => setJoy(null)} />}
        {/* The season falling across the shop (src/lib/seasons.js): never over a piece's window, the cart or a payment. */}
        <SeasonalLayer page={page} cartOpen={cartOpen} />
      </div>
    </div>
  );
}
