import { useState, useEffect, useCallback } from "react";
import { adminDb as supabase } from "../lib/adminDb";
import { pendingCount } from "../lib/orderRow";
import ErrorBoundary from "../components/ErrorBoundary";
import DashboardTab from "./DashboardTab";
import LeadsTab from "./LeadsTab";
import OrdersTab from "./OrdersTab";
import RequestsTab from "./RequestsTab";
import ClientsTab from "./ClientsTab";
import ItemForm from "./ItemForm";
import ItemList from "./ItemList";
import SettingsForm, { SETTINGS_SECTIONS as SETTINGS_FORM_SECTIONS } from "./SettingsForm";
import ArtFlipper from "./ArtFlipper";
import { mouseHover, mouseOnly } from "../utils/hover";
import { ART_SAVING } from "../lib/artSaving";

const Badge = ({ n }) => n > 0
  ? <span style={{ display:"inline-block", minWidth:24, background:"#c0392b", color:"#fff", borderRadius:12, fontSize:16, lineHeight:1.35, letterSpacing:0, textAlign:"center", padding:"0 7px", marginLeft:8, fontWeight:600, fontVariantNumeric:"lining-nums" }}>{n}</span>
  : null;

// saving: how Artworks saves (src/lib/artSaving.js); in "button" (a), leaving it with changes not saved asks first.
export default function AdminPanel({ data, updateData, addArtwork, editArtwork, deleteArtwork, patchArtwork, loadArtworks, onBack, onLogout, onViewRoom, tab, setTab, saving = ART_SAVING }) {
  // "button" (a): what Artworks has not saved yet (its list's pieces, its form), and, while Admin asks
  // "leave without saving?", where it was going.
  const [listUnsaved, setListUnsaved] = useState(0);
  const [formUnsaved, setFormUnsaved] = useState(0);
  const [leaving, setLeaving] = useState(null);
  const onListUnsaved = useCallback((n) => setListUnsaved(n), []);
  const onFormUnsaved = useCallback((n) => setFormUnsaved(n), []);
  // to: the tab it goes to ("edit": another piece into the form), or null for leaving Admin. The list
  // stays on Artworks and Settings; the form only while Artworks stays open.
  const leave = (to, go) => {
    const keepsList = to === "items" || to === "settings" || to === "edit";
    const keepsForm = to === "items" && tab === "items";
    const lost = (keepsList ? 0 : listUnsaved) + (keepsForm ? 0 : formUnsaved);
    if (saving === "button" && lost > 0) { setLeaving(() => go); return; }
    go();
  };
  const setTabAndSave = (id) => leave(id, () => setTab(id));
  const [editItem, setEditItem] = useState(null);
  const [badges, setBadges] = useState({ orders:0, requests:0 });
  const [settingsHover, setSettingsHover] = useState(false);
  const [settingsJumpTo, setSettingsJumpTo] = useState(null);
  const [ordersHover, setOrdersHover] = useState(false);
  const [ordersAction, setOrdersAction] = useState(null);
  const isCRM = ["dashboard","leads","orders","requests","clients"].includes(tab);
  const SETTINGS_SECTIONS = [...SETTINGS_FORM_SECTIONS, ["tasks","☑️ Pending Tasks"]];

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

  return (
    <div className="admin-wrap">
      <div className="admin-top">
        <div className="admin-top-brand">
          <ArtFlipper items={data.items} />
          <span className="admin-top-title">Fonkiart · Admin Panel</span>
        </div>
        <div className="admin-top-actions" style={{ display:"flex", gap:10 }}>
          <button className="btn-s" onClick={() => leave(null, onViewRoom)}>🔑 Collectors Room</button>
          <button className="btn-s" onClick={() => leave(null, onBack)}>← Back to Site</button>
          <button className="btn-s" onClick={() => leave(null, onLogout)}>Logout</button>
        </div>
      </div>
      <div className="crm-tabs">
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
            <div style={{ position:"absolute", top:"100%", left:0, background:"#fff", border:"1px solid var(--border)", minWidth:180, zIndex:600, boxShadow:"0 4px 16px rgba(0,0,0,.1)", marginTop:1 }}>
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
        {[["requests","Requests"],["clients","Clients"]].map(([id,label]) => (
          <button key={id} className={`admin-tab${tab===id?" active":""}`} onClick={() => setTabAndSave(id)}>
            {label}
            {id==="requests" && <Badge n={badges.requests} />}
          </button>
        ))}
        <div style={{ position:"relative" }} onPointerEnter={mouseOnly(() => setSettingsHover(true))} onPointerLeave={mouseOnly(() => setSettingsHover(false))}>
          <button className={`admin-tab${tab==="settings"?" active":""}`} onClick={() => setTabAndSave("settings")}>Settings</button>
          {settingsHover && (
            <div style={{ position:"absolute", top:"100%", left:0, background:"#fff", border:"1px solid var(--border)", minWidth:200, zIndex:600, boxShadow:"0 4px 16px rgba(0,0,0,.1)", marginTop:1 }}>
              {SETTINGS_SECTIONS.map(([k, label]) => (
                <button key={k} onClick={() => { setSettingsHover(false); if(k==="tasks") setTabAndSave("dashboard"); else leave("settings", () => { setTab("settings"); setSettingsJumpTo(k); }); }}
                  style={{ display:"block", width:"100%", padding:"10px 16px", background:"none", border:"none", borderBottom:"1px solid var(--border)", cursor:"pointer", textAlign:"left", color:"var(--ink)", letterSpacing:".04em" }}
                  {...mouseHover({ background:"var(--cream)" }, { background:"none" })}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {leaving && (
        <div className="art-leave" role="alertdialog" aria-label="Changes not saved">
          <span>Artworks has changes that are not saved yet. If you leave now, they are lost.</span>
          <button className="btn-p" onClick={() => setLeaving(null)}>Stay here</button>
          <button className="btn-s" onClick={() => { const go = leaving; setLeaving(null); go(); }}>Leave without saving</button>
        </div>
      )}
      {isCRM ? (
        <div>
          <ErrorBoundary key={tab}>
            {tab==="dashboard" && <DashboardTab goToTab={setTabAndSave} goToSettings={(section) => { setTab("settings"); setSettingsJumpTo(section); }} />}
            {tab==="leads"    && <LeadsTab discount={data.settings.couponDiscount ?? 15} />}
            {tab==="orders"   && <OrdersTab data={data} action={ordersAction} onActionHandled={() => setOrdersAction(null)} onPending={onPending} />}
            {tab==="requests" && <RequestsTab onNew={onNewRequests} />}
            {tab==="clients"  && <ClientsTab />}
          </ErrorBoundary>
        </div>
      ) : (
        <div className="admin-body">
          <div className="admin-side">
            {tab==="items"
              ? <ItemForm data={data} updateData={updateData} addArtwork={addArtwork} editArtwork={editArtwork} editItem={editItem} setEditItem={setEditItem} saving={saving} onUnsaved={onFormUnsaved} />
              : <SettingsForm data={data} updateData={updateData} patchArtwork={patchArtwork} loadArtworks={loadArtworks} jumpTo={settingsJumpTo} onJumpHandled={() => setSettingsJumpTo(null)} />}
          </div>
          <div className="admin-main">
            <h2>
              {data.items.filter(i => !i.isSold).length} Active
              {data.items.filter(i => i.isSold).length > 0 &&
                <span style={{ fontWeight:300, color:"var(--muted)", marginLeft:10 }}>
                  · {data.items.filter(i => i.isSold).length} Sold
                </span>
              }
            </h2>
            <ItemList data={data} deleteArtwork={deleteArtwork} patchArtwork={patchArtwork} saving={saving} onUnsaved={onListUnsaved}
              onEdit={item => leave("edit", () => { setTab("items"); setEditItem(item); })} />
          </div>
        </div>
      )}
    </div>
  );
}
