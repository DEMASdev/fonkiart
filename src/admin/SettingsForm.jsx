import { useState, useEffect } from "react";
import { NAV_ITEMS } from "../constants";
import CardStatus from "./CardStatus";
import CollectionCovers from "./CollectionCovers";
import SeasonsSettings from "./SeasonsSettings";
import PayOnSwitch from "./PayOnSwitch";
import PayPalSettings from "./PayPalSettings";
import CollectionPins from "./CollectionPins";
import LookVotes from "./LookVotes";
import ShipsFrom from "./ShipsFrom";
import InstagramShop from "./InstagramShop";
import TelegramSettings from "./TelegramSettings";
import AiReaderSettings from "./AiReaderSettings";
import { SETTINGS_UNREAD } from "../lib/shopSettings";
import "./adminTight.css";

// Settings, by purpose (Andy, 2026-12-21: "the settings menu grew too big , separate by purpose in submenus ... remember
// intuitive easy clean professional"). Sixteen sections in one long list became five groups. This is the ONE list: the
// page's two rows below and the Settings fly-out in AdminPanel.jsx both read it. A section's key never changes: Pending
// Tasks' "Go ->" and the Dashboard open a section by its key. Plain words, no emoji, in the menus; each box keeps its own
// heading.
/* eslint-disable react-refresh/only-export-components -- the list is shared with the fly-out and the tests; in development
   a change to it reloads the page instead of hot-swapping it, nothing more. */
export const SETTINGS_GROUPS = [
  { key: "payments", label: "Payments", sections: [
    ["zelle", "Zelle"], ["venmo", "Venmo"], ["cashapp", "Cash App"], ["paypal", "PayPal"], ["stripe", "Stripe"], ["coupon", "Coupon discount"],
  ] },
  { key: "shipping", label: "Shipping", sections: [["ships", "Ships from"]] },
  { key: "storefront", label: "Storefront", sections: [
    ["cats", "Categories"], ["covers", "Collection covers"], ["seasons", "Seasons"], ["nav", "Navigation links"],
  ] },
  { key: "marketing", label: "Marketing", sections: [["social", "Social media"], ["igshop", "Instagram shop"], ["vote", "Vote & Giveaway"]] },
  { key: "assistants", label: "Assistants", sections: [["telegram", "Telegram"], ["aireader", "Handwriting reader"]] },
];
// Every section, [key, label], in the groups' order.
export const SETTINGS_SECTIONS = SETTINGS_GROUPS.flatMap(g => g.sections);
/* eslint-enable react-refresh/only-export-components */
// The group a section sits in.
const groupOf = (section) => SETTINGS_GROUPS.find(g => g.sections.some(([k]) => k === section)) || SETTINGS_GROUPS[0];

export default function SettingsForm({ data, updateData, jumpTo, onJumpHandled }) {
  const [s, setS] = useState({ ...data.settings });
  const [cats, setCats] = useState([...data.categories]);
  const [newCat, setNewCat] = useState("");
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState("");
  const [navVis, setNavVis] = useState({ ...(data.settings.navVisible || {}) });
  const [section, setSection] = useState(SETTINGS_SECTIONS[0][0]);
  const group = groupOf(section);

  useEffect(() => {
    if (jumpTo) {
      // A jump (Pending Tasks' Go ->, the Settings fly-out) is an event from Admin's frame: taken once, then handed back.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSection(jumpTo);
      onJumpHandled?.();
    }
  }, [jumpTo]);

  const toggleNav = (id) => setNavVis(prev => ({ ...prev, [id]: prev[id] === false ? true : false }));

  // A save that didn't work stays on the screen, right above the Save button, until her next save or
  // until she closes it: it used to vanish after 5 seconds, so she could look up and miss it.
  const save = async () => {
    setErr(""); setOk(false);
    try {
      await updateData({ settings: { ...s, navVisible: navVis }, categories: cats });
      setOk(true); setTimeout(() => setOk(false), 3000);
    } catch (e) {
      console.error("Settings save:", e);
      setErr(e?.message === SETTINGS_UNREAD ? SETTINGS_UNREAD
        : e?.signedOut ? "Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then press Save All Settings. Everything you typed is still here."
        : "Error saving settings. Please try again.");
    }
  };

  return (
    <div>
      <h2>Settings</h2>
      {ok && <div className="ok-msg">✓ Settings saved.</div>}

      {/* Where she is, in two rows: the five groups, then the chosen group's sections (a group of one, Shipping, opens
          its section at once and needs no second row). The chosen section's box shows below, as before. */}
      <nav className="set-nav" aria-label="Settings">
        <div className="set-groups" role="group" aria-label="Settings groups">
          {SETTINGS_GROUPS.map(g => (
            <button key={g.key} type="button" className={`set-group${g === group ? " is-on" : ""}`} aria-current={g === group ? "true" : undefined}
              onClick={() => { if (g !== group) setSection(g.sections[0][0]); }}>
              {g.label}
            </button>
          ))}
        </div>
        {group.sections.length > 1 && (
          <div className="set-secs" role="group" aria-label={`${group.label} sections`}>
            {group.sections.map(([k, label]) => (
              <button key={k} type="button" className={`set-sec${k === section ? " is-on" : ""}`} aria-current={k === section ? "true" : undefined}
                onClick={() => setSection(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </nav>

      {section === "zelle" && (
        <div className="settings-box">
          <h3>💜 Zelle</h3>
          <PayOnSwitch way="zelle" detail={s.zelleContact} />
          <div className="fld"><label>Zelle Email or Phone</label><input value={s.zelleContact} onChange={e=>setS({...s,zelleContact:e.target.value})} /></div>
          <div className="fld"><label>Contact Type</label>
            <select value={s.zelleLabel} onChange={e=>setS({...s,zelleLabel:e.target.value})}>
              <option value="email">Email</option>
              <option value="phone number">Phone number</option>
            </select>
          </div>
        </div>
      )}

      {section === "venmo" && (
        <div className="settings-box">
          <h3>🔵 Venmo</h3>
          <PayOnSwitch way="venmo" detail={s.venmoHandle} />
          <div className="fld"><label>Venmo Handle</label><input value={s.venmoHandle||""} onChange={e=>setS({...s,venmoHandle:e.target.value})} placeholder="Not set: Venmo is hidden" /></div>
          <p style={{color:"var(--muted)",lineHeight:1.7}}>Leave blank to hide Venmo as a payment option on checkout and invoices.</p>
        </div>
      )}

      {section === "cashapp" && (
        <div className="settings-box">
          <h3>💰 Cash App</h3>
          <PayOnSwitch way="cashapp" detail={s.cashAppHandle} />
          <div className="fld"><label>Cash App Cashtag</label><input value={s.cashAppHandle||""} onChange={e=>setS({...s,cashAppHandle:e.target.value})} placeholder="Not set: Cash App is hidden" /></div>
          <p style={{color:"var(--muted)",lineHeight:1.7}}>Leave blank to hide Cash App as a payment option on checkout and invoices.</p>
        </div>
      )}

      {/* The shop's PayPal: saved by its own button (Save PayPal), not by Save All Settings. */}
      {section === "paypal" && <PayPalSettings />}
      {section === "telegram" && <TelegramSettings />}
      {section === "aireader" && <AiReaderSettings />}

      {section === "coupon" && (
        <div className="settings-box">
          <h3>🎟 Coupon Discount</h3>
          <div className="fld">
            <label>Welcome Coupon Discount (%)</label>
            <input type="number" min="1" max="99" value={s.couponDiscount ?? 15} onChange={e=>setS({...s,couponDiscount:Number(e.target.value)})} style={{maxWidth:120}} />
          </div>
          <p style={{ color:"var(--muted)", lineHeight:1.7 }}>Applied automatically when a customer uses a coupon code at checkout.</p>
        </div>
      )}

      {section === "stripe" && (
        <div className="settings-box">
          <h3>💳 Stripe (Credit Card)</h3>
          <CardStatus />
        </div>
      )}

      {section === "social" && (
        <div className="settings-box">
          <h3>📱 Social Media</h3>
          <p style={{ color:"var(--muted)", lineHeight:1.7, marginBottom:14 }}>Links appear as icons in the top bar. Leave blank to hide.</p>
          <div className="fld"><label>Instagram URL</label><input value={s.instagram||""} onChange={e=>setS({...s,instagram:e.target.value})} placeholder="https://instagram.com/fonkiart" /></div>
          <div className="fld"><label>Facebook URL</label><input value={s.facebook||""} onChange={e=>setS({...s,facebook:e.target.value})} placeholder="https://facebook.com/fonkiart" /></div>
          <div className="fld"><label>TikTok URL</label><input value={s.tiktok||""} onChange={e=>setS({...s,tiktok:e.target.value})} placeholder="https://tiktok.com/@fonkiart" /></div>
        </div>
      )}

      {section === "cats" && (
        <div className="settings-box">
          <h3>🗂 Categories</h3>
          <div className="cat-list">
            {cats.map(c => (
              <div key={c} className="cat-chip">{c}
                <button className="cat-chip-del" onClick={() => setCats(cats.filter(x=>x!==c))}>×</button>
              </div>
            ))}
          </div>
          <div style={{ display:"flex", gap:8 }}>
            <input value={newCat} onChange={e=>setNewCat(e.target.value)} placeholder="New category…"
              onKeyDown={e=>e.key==="Enter"&&(()=>{ const c=newCat.trim();if(c&&!cats.includes(c)){setCats([...cats,c]);setNewCat("");}})()}
              style={{ flex:1, border:"1px solid var(--border)", padding:"8px 12px" }} />
            <button className="btn-s" onClick={()=>{ const c=newCat.trim();if(c&&!cats.includes(c)){setCats([...cats,c]);setNewCat("");} }}>Add</button>
          </div>
        </div>
      )}

      {/* Each cover saves on its own, the moment it is chosen: Save All Settings does not apply here. */}
      {section === "covers" && <CollectionCovers data={data} />}

      {/* Each season's switch saves on its own, the moment it is tapped: Save All Settings does not apply here. */}
      {section === "seasons" && <SeasonsSettings />}

      {/* The shop's return address for shipping labels (Orders -> "Ship this piece"): saved by its own button, not by Save All Settings. */}
      {section === "ships" && (
        <div className="settings-box">
          <h3>📦 Ships from</h3>
          <ShipsFrom />
        </div>
      )}

      {/* Instagram shop: the catalog link Meta reads, and its steps. Read-only: nothing here is saved. */}
      {section === "igshop" && <InstagramShop items={data.items} />}

      {/* The vote for the shop's look and its Giveaway: read-only, and the draw. Nothing here is saved by Save All Settings. */}
      {section === "vote" && <LookVotes />}

      {section === "nav" && (
        <div className="settings-box">
          <h3>🔗 Navigation Links</h3>
          <p style={{ color:"var(--muted)", lineHeight:1.7, marginBottom:14 }}>Turn any link off to hide it from the sidebar.</p>
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const on = navVis[id] !== false;
            return (
              <div key={id} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"10px 0", borderBottom:"1px solid var(--border)" }}>
                <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                  <Icon size={17} color="var(--muted)" />
                  <span style={{ color:on?"var(--ink)":"var(--muted)" }}>{label}</span>
                </div>
                <button onClick={() => toggleNav(id)} style={{ width:42, height:24, borderRadius:12, border:"none", cursor:"pointer", background:on?"var(--sidebar-bg)":"#ddd", transition:"background .2s", position:"relative", flexShrink:0, padding:0 }}>
                  <div style={{ width:18, height:18, borderRadius:"50%", background:"#fff", position:"absolute", top:3, left:on?21:3, transition:"left .2s", boxShadow:"0 1px 3px rgba(0,0,0,.2)" }} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {err && (
        <div className="art-note is-failed set-err">
          <p className="admin-ask-err" role="alert">{err}</p>
          <button type="button" className="art-undo" onClick={() => setErr("")}>Close</button>
        </div>
      )}
      {section !== "covers" && section !== "seasons" && section !== "vote" && section !== "ships" && section !== "igshop" && section !== "paypal" && section !== "telegram" && section !== "aireader" && <button className="btn-p" style={{ width:"100%" }} onClick={save}>Save All Settings</button>}
      {/* The shop's order saves on its own, the moment she taps: Save All Settings above is for the categories. */}
      {section === "cats" && <CollectionPins data={data} />}
    </div>
  );
}
