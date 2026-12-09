import { useState, useEffect, Fragment } from "react";
import AskRow from "./AskRow";
import { useOnce } from "../lib/useOnce";
import { adminDb as supabase, adminAction } from "../lib/adminDb";
import { generateCouponCode } from "../utils/helpers";
import { ownSizes, sizesWords } from "../lib/couponSize";

// What a code gives, after it, when it has a size of its own ("· $300 off": chosen under Orders, "Send
// a coupon"). A code with none gives the shop's %, and shows nothing more, as before.
const codeSize = (lead) => {
  const words = lead.coupon_code ? sizesWords(ownSizes(lead.coupon_size)) : "";
  return words && <span className="lead-size" style={{letterSpacing:0}}><span className="lead-size-dot"> ·{"\u00a0"}</span>{words}</span>;
};

export default function LeadsTab({ discount = 15 }) {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  // A list that couldn't be read is said, with Try again, never shown as "No leads yet".
  const [loadErr, setLoadErr] = useState("");
  const [read, setRead] = useState(false);
  const [search, setSearch] = useState("");
  const [couponFilter, setCouponFilter] = useState("all");
  const [creating, setCreating] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [couponEmailEnabled, setCouponEmailEnabled] = useState(true);
  const [createMsg, setCreateMsg] = useState(null);
  const [ask, setAsk] = useState(null); // the row being asked about: { kind: "delete" | "reset", id }
  const once = useOnce();
  const [out, setOut] = useState(new Set()); // the emails that asked for no more coupons (api/_lib/unsubscribe.js)

  const reload = () => {
    if (!supabase) { setLoading(false); return; }
    supabase.from("Leads").select("*").order("created_at", { ascending:false })
      .then(({ data, error }) => {
        if (error) { setLoadErr(`The leads couldn't be loaded just now (${error.message || "unknown error"}).`); setLoading(false); return; }
        setLeads(data||[]); setLoading(false); setRead(true); setLoadErr("");
        const emails = (data||[]).map(l => l.email).filter(Boolean);
        if (emails.length) adminAction("unsubscribed", { emails }).then(r => setOut(new Set(r.emails || []))).catch(e => console.warn("Leads, unsubscribed:", e?.message || e));
      })
      .catch(e => { console.error("Leads load:", e); setLoadErr(`The leads couldn't be loaded just now (${e?.message || "unknown error"}).`); setLoading(false); });
  };
  useEffect(() => { reload(); }, []);

  // Asked on the row itself (AskRow): the screen changes only once the database has.
  const deleteLead = async (id) => {
    const { error } = await supabase.from("Leads").delete().eq("id", id);
    if (error) throw error;
    setAsk(null);
    setLeads(list => list.filter(l => l.id !== id));
  };

  const resetCoupon = async (lead) => {
    const { error } = await supabase.from("Leads").update({ coupon_used: false }).eq("id", lead.id);
    if (error) throw error;
    setAsk(null);
    setLeads(list => list.map(l => l.id === lead.id ? {...l, coupon_used: false} : l));
  };

  // A coupon the website could not mark used after an order (it emails the shop when that happens):
  // marked by hand here, so it can't be used a second time.
  const markCouponUsed = async (lead) => {
    const { error } = await supabase.from("Leads").update({ coupon_used: true }).eq("id", lead.id);
    if (error) throw error;
    setAsk(null);
    setLeads(list => list.map(l => l.id === lead.id ? {...l, coupon_used: true} : l));
  };

  const createCoupon = () => once(async () => {
    const email = newEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) { setCreateMsg({ type:"err", text:"Please enter a valid email." }); return; }
    setCreateMsg({ type:"loading", text:"Checking…" });
    const { data, error: readErr } = await supabase.from("Leads").select("id,coupon_code").eq("email", email);
    if (readErr) { setCreateMsg({ type:"err", text:readErr.message }); return; }
    const rows = data || [];
    const owned = rows.find(l => l.coupon_code);
    if (owned) { setCreateMsg({ type:"err", text:`This email already has coupon ${owned.coupon_code}.` }); return; }
    const code = generateCouponCode();
    setCreateMsg({ type:"loading", text:"Creating…" });
    // On the list with no code yet (a cart saved while signed in makes such a row): its own row gets
    // one (Andy, 2026-11-23, "all 8"; it answered "already has coupon null").
    const { error } = rows.length
      ? await supabase.from("Leads").update({ coupon_code:code, coupon_used:false }).eq("id", rows[0].id)
      : await supabase.from("Leads").insert([{ email, source:"manual", coupon_code:code, coupon_used:false }]);
    if (error) { setCreateMsg({ type:"err", text:error.message }); return; }
    // The server builds and sends it, with the person's own Unsubscribe link (api/_lib/leadsCoupon.js).
    let said = { type:"ok", text:`Coupon ${code} created.` };
    if (couponEmailEnabled) {
      try {
        const r = await adminAction("coupon-gift", { email });
        said = r.sent ? { type:"ok", text:`Coupon ${code} created and emailed to ${email}.` }
          : { type:"err", text:`Coupon ${code} created, but not emailed: they asked not to get coupons.` };
      } catch(e) { said = { type:"err", text:`Coupon ${code} created, but the email did not go (${e?.message || "unknown error"}).` }; }
    }
    setCreateMsg(said);
    setNewEmail(""); setCreating(false); setCouponEmailEnabled(true);
    reload();
  });

  const unusedCount = leads.filter(l => !l.coupon_used).length;
  const usedCount   = leads.filter(l =>  l.coupon_used).length;
  const filtered = leads.filter(l =>
    (couponFilter === "all" || (couponFilter === "unused" ? !l.coupon_used : l.coupon_used)) &&
    l.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="crm-wrap">
      <div className="crm-header">
        <span className="crm-title">Leads ({leads.length})</span>
        <button className="btn-p" onClick={() => { setCreating(c => !c); setCreateMsg(null); setNewEmail(""); }}>
          {creating ? "Cancel" : "+ Create Coupon"}
        </button>
      </div>
      {creating && (
        <div className="crm-add-form">
          <h3>Create a Coupon</h3>
          <p style={{color:"var(--muted)",marginBottom:16,lineHeight:1.6}}>Generate a unique {discount}% off coupon code for any email. The code will appear in the leads list and can be shared manually or emailed directly.</p>
          <div className="fld"><label>Customer Email *</label>
            <input type="email" autoCapitalize="none" value={newEmail} onChange={e=>{setNewEmail(e.target.value);setCreateMsg(null);}} placeholder="customer@email.com" onKeyDown={e=>e.key==="Enter"&&createCoupon()} />
          </div>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:16}}>
            <input type="checkbox" id="sendCouponEmail" checked={couponEmailEnabled} onChange={e=>setCouponEmailEnabled(e.target.checked)} style={{width:"auto"}} />
            <label htmlFor="sendCouponEmail" style={{textTransform:"none",letterSpacing:0,color:"var(--ink)"}}>Email the coupon to this customer</label>
          </div>
          {createMsg && <div className={createMsg.type==="ok"?"ok-msg":"warn-msg"} style={{marginBottom:14}}>{createMsg.text}</div>}
          <button className="btn-p" onClick={createCoupon} disabled={createMsg?.type==="loading"}>Generate & Save</button>
        </div>
      )}
      {/* What it did: the form is closed by then. */}
      {!creating && createMsg && <div className={createMsg.type==="ok"?"ok-msg":"lead-said"} style={{marginBottom:16,overflowWrap:"anywhere"}} role="status">{createMsg.text}</div>}
      <div style={{display:"flex",gap:12,alignItems:"center",marginBottom:16,flexWrap:"wrap"}}>
        <input className="crm-search" style={{marginBottom:0,flex:1,minWidth:200}} placeholder="Search by email…" value={search} onChange={e=>setSearch(e.target.value)} />
        <div className="chip-row" style={{display:"flex",gap:4,flexShrink:0}}>
          {[["all",`All (${leads.length})`],["unused",`Unused (${unusedCount})`],["used",`Used (${usedCount})`]].map(([val,label])=>(
            <button key={val} className="tap" onClick={()=>setCouponFilter(val)}
              style={{border:`1px solid ${couponFilter===val?"var(--ink)":"var(--border)"}`,background:couponFilter===val?"var(--ink)":"none",color:couponFilter===val?"#fff":"var(--muted)",padding:"5px 12px",letterSpacing:".08em",cursor:"pointer",whiteSpace:"nowrap"}}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {loadErr && <p role="alert" style={{color:"#c0392b",fontSize:16,lineHeight:1.5,margin:"0 0 12px"}}>⚠ {loadErr} <button className="btn-s" style={{marginLeft:8}} onClick={()=>{ setLoading(true); reload(); }}>Try again</button></p>}
      {loading ? <p className="crm-empty">Loading…</p>
        : !read ? null
        : filtered.length===0 ? <p className="crm-empty">{leads.length===0 ? "No leads yet. They appear here when customers submit the popup or you create a coupon." : "No leads match this filter."}</p>
        : <table className="crm-table crm-cards">
            <thead><tr><th>Email</th><th>Coupon Code</th><th>Source</th><th>Used</th><th>Date</th><th></th></tr></thead>
            <tbody>{filtered.map(l => (
              <Fragment key={l.id}>
              <tr>
                <td data-label="Email" className="crm-wide">{l.email}{out.has(l.email) && <span className="lead-out">Unsubscribed</span>}</td>
                <td data-label="Coupon Code" style={{letterSpacing:".05em"}}>{l.coupon_code||"—"}{codeSize(l)}</td>
                <td data-label="Source">{l.source||"—"}</td>
                <td data-label="Used">
                  {l.coupon_used
                    ? <div style={{display:"flex",alignItems:"center",gap:6}}>
                        <span style={{color:"var(--ok)",fontWeight:500}}>✓ Used</span>
                        <button className="btn-s" style={{fontSize:16,padding:"4px 12px"}} onClick={()=>setAsk({ kind:"reset", id:l.id })}>Reset</button>
                      </div>
                    : <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                        <span style={{color:"var(--muted)"}}>No</span>
                        {l.coupon_code && <button className="btn-s" style={{fontSize:16,padding:"4px 12px",whiteSpace:"nowrap"}} onClick={()=>setAsk({ kind:"use", id:l.id })}>Mark used</button>}
                      </div>}
                </td>
                <td data-label="Date">{l.created_at ? new Date(l.created_at).toLocaleDateString() : "—"}</td>
                <td className="crm-wide"><button className="btn-d" onClick={() => setAsk({ kind:"delete", id:l.id })}>Delete</button></td>
              </tr>
              {ask?.id === l.id && (
                <tr className="crm-detail crm-ask"><td colSpan={6}>
                  {ask.kind === "delete"
                    ? <AskRow key="delete" question={`Delete ${l.email || "this lead"}${l.coupon_code ? ` and coupon ${l.coupon_code}` : ""}? This can't be undone.`} yes="Delete" onYes={() => deleteLead(l.id)} onNo={() => setAsk(null)} />
                    : ask.kind === "use"
                    ? <AskRow key="use" question={`Mark coupon ${l.coupon_code} for ${l.email} as used? It can't be used again.`} yes="Mark used" danger={false} onYes={() => markCouponUsed(l)} onNo={() => setAsk(null)} />
                    : <AskRow key="reset" question={`Reset coupon ${l.coupon_code} for ${l.email}? It can be used again.`} yes="Reset" danger={false} onYes={() => resetCoupon(l)} onNo={() => setAsk(null)} />}
                </td></tr>
              )}
              </Fragment>
            ))}</tbody>
          </table>
      }
    </div>
  );
}
