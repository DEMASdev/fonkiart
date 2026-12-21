import { useState, useEffect, useCallback, useRef } from "react";
import { adminDb as supabase } from "../lib/adminDb";
import { pendingCount } from "../lib/orderRow";
import ErrorBoundary from "../components/ErrorBoundary";
import DashboardTab from "./DashboardTab";
import LeadsTab from "./LeadsTab";
import OrdersTab from "./OrdersTab";
import RequestsTab from "./RequestsTab";
import ClientsTab from "./ClientsTab";
import PrivacyTab from "./PrivacyTab";
import ItemForm from "./ItemForm";
import ItemList from "./ItemList";
import SettingsForm, { SETTINGS_GROUPS } from "./SettingsForm";
import ArtFlipper from "./ArtFlipper";
import { mouseHover, mouseOnly } from "../utils/hover";
import "./adminTight.css";

const Badge = ({ n }) => n > 0
  ? <span style={{ display:"inline-block", minWidth:24, background:"#c0392b", color:"#fff", borderRadius:12, fontSize:16, lineHeight:1.35, letterSpacing:0, textAlign:"center", padding:"0 7px", marginLeft:8, fontWeight:600, fontVariantNumeric:"lining-nums" }}>{n}</span>
  : null;

export default function AdminPanel({ data, updateData, addArtwork, editArtwork, deleteArtwork, patchArtwork, loadArtworks, onBack, onLogout, onViewRoom, tab, setTab }) {
  // Artworks (DEMAS 1579): a choice on the list is saved at once (ItemList.jsx); the Add / Edit form
  // waits for its Save button (ItemForm.jsx). Going anywhere that closes the form while it has
  // something not saved asks first, in the form itself: formUnsaved is what it has not saved, leaving
  // where she was going while it asks.
  const [formUnsaved, setFormUnsaved] = useState(0);
  const [leaving, setLeaving] = useState(null);
  const onFormUnsaved = useCallback((n) => setFormUnsaved(n), []);
  const [editItem, setEditItem] = useState(null);
  // to: the tab it goes to ("edit": another piece into the form), or null for leaving Admin. Only
  // staying on Artworks with the same piece open keeps the form as it is.
  const leave = (to, go) => {
    const keepsForm = to === "items" && tab === "items";
    if (tab === "items" && formUnsaved > 0 && !keepsForm) { setLeaving(() => go); return; }
    go();
  };
  const setTabAndSave = (id) => leave(id, () => setTab(id));
  const [badges, setBadges] = useState({ orders:0, requests:0 });
  const [settingsHover, setSettingsHover] = useState(false);
  const [settingsJumpTo, setSettingsJumpTo] = useState(null);
  // The Settings fly-out (Andy, 2026-12-21: "the settings menu grew too big"): the five groups and Pending Tasks, not 17
  // lines. A click (or a tap) on a group opens its sections under it, never a hover alone; a group of one goes straight
  // to its section. flyGroup: the group open in it. Closing the fly-out folds it back to the five.
  const [flyGroup, setFlyGroup] = useState(null);
  // It opens toward the room there is: leftward from its tab when the screen ends within its width (a narrow computer,
  // e.g. 1024px wide, where it ran 50px past the edge).
  const [flyLeftward, setFlyLeftward] = useState(false);
  const openFly = (e) => {
    const r = e?.currentTarget?.getBoundingClientRect?.();
    setFlyLeftward(!!r && typeof window !== "undefined" && r.left + 248 > window.innerWidth);
    setSettingsHover(true);
  };
  const closeFly = () => { setSettingsHover(false); setFlyGroup(null); };
  const openSettings = (section) => { closeFly(); leave("settings", () => { setTab("settings"); setSettingsJumpTo(section); }); };
  const [ordersHover, setOrdersHover] = useState(false);
  const [ordersAction, setOrdersAction] = useState(null);
  const isCRM = ["dashboard","leads","orders","requests","clients","privacy"].includes(tab);

  // The red numbers: the Pending orders the Orders list shows (pendingCount: a card checkout that never
  // finished paying stays Pending for good but is not in that list, so it is not counted; Andy,
  // 2026-12-02: "2 orders on top, does not go away"), and the New requests. Read when a tab is picked;
  // while Orders or Requests is open, that screen says its own count the moment it changes
  // (onPending, onNew). A count that couldn't be read keeps the number it had.
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    Promise.all([
      supabase.from("Orders").select("id,status,notes").eq("status","pending"),
      supabase.from("Requests").select("id", { count:"exact", head:true }).eq("status","new"),
    ]).then(([o, r]) => {
      if (!live) return;
      setBadges(b => ({
        orders: o.error || tab === "orders" ? b.orders : pendingCount(o.data),
        requests: r.error || tab === "requests" ? b.requests : r.count || 0,
      }));
    });
    return () => { live = false; };
  }, [tab]);
  const onPending = useCallback((n) => setBadges(b => b.orders === n ? b : { ...b, orders: n }), []);
  const onNewRequests = useCallback((n) => setBadges(b => b.requests === n ? b : { ...b, requests: n }), []);

  // Admin's head on a phone (round B, 2026-12-15: the pink bar, its three buttons and the tabs on three rows took about
  // 235px before anything of the page showed). Now one pink bar with Menu, which opens the same three (Collectors
  // Room, Back to Site, Logout) in the page, and the tabs on one line that slides sideways, its edge fading where there
  // are more. A computer keeps the three buttons in the bar and every tab in sight (src/index.css, the 900px rule).
  const actions = [["🔑 Collectors Room", onViewRoom], ["← Back to Site", onBack], ["Logout", onLogout]];
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuOpen || typeof document === "undefined") return;
    const away = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [menuOpen]);
  // The tabs' line: which edges have more tabs past them (the fade shows only there), and the tab she is on kept in sight.
  const tabsRef = useRef(null);
  const [tabEdges, setTabEdges] = useState("");
  useEffect(() => {
    const el = tabsRef.current;
    if (!el || typeof window === "undefined") return;
    const measure = () => {
      const more = el.scrollWidth - el.clientWidth;
      setTabEdges(`${el.scrollLeft > 4 ? " more-left" : ""}${more > 4 && el.scrollLeft < more - 4 ? " more-right" : ""}`);
    };
    measure();
    el.addEventListener("scroll", measure, { passive:true });
    window.addEventListener("resize", measure);
    return () => { el.removeEventListener("scroll", measure); window.removeEventListener("resize", measure); };
  }, []);
  useEffect(() => {
    const el = tabsRef.current;
    const on = el?.querySelector?.(".admin-tab.active");
    if (!on || el.scrollWidth <= el.clientWidth) return;
    const a = on.getBoundingClientRect(), b = el.getBoundingClientRect(), room = 40;
    if (a.left < b.left + room) el.scrollLeft -= b.left + room - a.left;
    else if (a.right > b.right - room) el.scrollLeft += a.right - (b.right - room);
  }, [tab]);

  return (
    <div className="admin-wrap">
      <div className="admin-top">
        <div className="admin-top-brand">
          <ArtFlipper items={data.items} />
          <span className="admin-top-title">Fonkiart · Admin Panel</span>
        </div>
        <div className="admin-top-actions">
          {actions.map(([label, go]) => <button key={label} className="btn-s" onClick={() => leave(null, go)}>{label}</button>)}
        </div>
        <div className="admin-top-menu" ref={menuRef}>
          <button type="button" className="btn-s admin-menu-btn" aria-haspopup="true" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
            Menu <span aria-hidden="true">{menuOpen ? "×" : "☰"}</span>
          </button>
          {menuOpen && (
            <div className="admin-menu" role="menu" aria-label="Admin menu">
              {actions.map(([label, go]) => (
                <button key={label} type="button" role="menuitem" className="admin-menu-item" onClick={() => { setMenuOpen(false); leave(null, go); }}>{label}</button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className={`crm-tabs${tabEdges}`} ref={tabsRef}>
        {[["dashboard","Dashboard"],["items","Artworks"],["leads","Leads"]].map(([id,label]) => (
          <button key={id} className={`admin-tab${tab===id?" active":""}`} onClick={() => setTabAndSave(id)}>
            {label}
          </button>
        ))}
        <div style={{ position:"relative" }} onPointerEnter={mouseOnly(() => setOrdersHover(true))} onPointerLeave={mouseOnly(() => setOrdersHover(false))}>
          <button className={`admin-tab${tab==="orders"?" active":""}`} onClick={() => leave("orders", () => { setTab("orders"); setOrdersAction(null); })}>
            Orders<Badge n={badges.orders} />
          </button>
          {ordersHover && (
            <div className="admin-tab-drop" style={{ position:"absolute", top:"100%", left:0, background:"#fff", border:"1px solid var(--border)", minWidth:180, zIndex:600, boxShadow:"0 4px 16px rgba(0,0,0,.1)", marginTop:1 }}>
              {[["view","📋 View Orders"],["invoice","✉ Send Invoice"],["add","+ Add Order"]].map(([k,label]) => (
                <button key={k} onClick={() => { setOrdersHover(false); leave("orders", () => { setTab("orders"); setOrdersAction(k==="view" ? null : k); }); }}
                  style={{ display:"block", width:"100%", padding:"10px 16px", background:"none", border:"none", borderBottom:"1px solid var(--border)", cursor:"pointer", textAlign:"left", color:"var(--ink)", letterSpacing:".04em" }}
                  {...mouseHover({ background:"var(--cream)" }, { background:"none" })}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        {[["requests","Requests"],["clients","Clients"],["privacy","Privacy"]].map(([id,label]) => (
          <button key={id} className={`admin-tab${tab===id?" active":""}`} onClick={() => setTabAndSave(id)}>
            {label}
            {id==="requests" && <Badge n={badges.requests} />}
          </button>
        ))}
        <div style={{ position:"relative" }} onPointerEnter={mouseOnly(openFly)} onPointerLeave={mouseOnly(closeFly)}>
          <button className={`admin-tab${tab==="settings"?" active":""}`} onClick={() => setTabAndSave("settings")}>Settings</button>
          {settingsHover && (
            <div className={`admin-tab-drop set-fly${flyLeftward ? " is-leftward" : ""}`}>
              {SETTINGS_GROUPS.map(g => {
                const one = g.sections.length === 1, open = flyGroup === g.key;
                return (
                  <div key={g.key} className={`set-fly-group${open ? " is-open" : ""}`}>
                    <button type="button" className="set-fly-head" aria-expanded={one ? undefined : open}
                      onClick={() => one ? openSettings(g.sections[0][0]) : setFlyGroup(open ? null : g.key)}>
                      {g.label}{!one && <span className="set-fly-chev" aria-hidden="true" />}
                    </button>
                    {open && (
                      <div className="set-fly-secs" role="group" aria-label={`${g.label} sections`}>
                        {g.sections.map(([k, label]) => (
                          <button key={k} type="button" className="set-fly-sec" onClick={() => openSettings(k)}>{label}</button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <button type="button" className="set-fly-tasks" onClick={() => { closeFly(); setTabAndSave("dashboard"); }}>Pending tasks</button>
            </div>
          )}
        </div>
      </div>
      {isCRM ? (
        <div>
          <ErrorBoundary key={tab}>
            {tab==="dashboard" && <DashboardTab goToTab={setTabAndSave} goToSettings={(section) => { setTab("settings"); setSettingsJumpTo(section); }} />}
            {tab==="leads"    && <LeadsTab discount={data.settings.couponDiscount ?? 15} />}
            {tab==="orders"   && <OrdersTab data={data} action={ordersAction} onActionHandled={() => setOrdersAction(null)} onPending={onPending} />}
            {tab==="requests" && <RequestsTab onNew={onNewRequests} />}
            {tab==="clients"  && <ClientsTab />}
            {tab==="privacy"  && <PrivacyTab />}
          </ErrorBoundary>
        </div>
      ) : (
        <div className={`admin-body${tab==="settings" ? " is-settings" : ""}`}>
          <div className={`admin-side${tab==="items" ? " is-art" : ""}`}>
            {tab==="items"
              ? <ItemForm data={data} updateData={updateData} addArtwork={addArtwork} editArtwork={editArtwork} editItem={editItem} setEditItem={setEditItem} onUnsaved={onFormUnsaved}
                  leaving={!!leaving} onStay={() => setLeaving(null)} onGo={() => { const go = leaving; setLeaving(null); go?.(); }} />
              : <SettingsForm data={data} updateData={updateData} patchArtwork={patchArtwork} loadArtworks={loadArtworks} jumpTo={settingsJumpTo} onJumpHandled={() => setSettingsJumpTo(null)} />}
          </div>
          <div className="admin-main">
            <h2>
              {data.items.filter(i => !i.isSold).length} Available
              {data.items.filter(i => i.isSold).length > 0 &&
                <span style={{ fontWeight:300, color:"var(--muted)", marginLeft:10 }}>
                  · {data.items.filter(i => i.isSold).length} Sold
                </span>
              }
            </h2>
            <ItemList data={data} deleteArtwork={deleteArtwork} patchArtwork={patchArtwork}
              onEdit={item => leave(item.id === editItem?.id ? "items" : "edit", () => { setTab("items"); setEditItem(item); })} />
          </div>
        </div>
      )}
    </div>
  );
}
