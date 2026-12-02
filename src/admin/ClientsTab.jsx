import { useState, useEffect, Fragment } from "react";
import { adminDb as supabase } from "../lib/adminDb";
import { hashPassword } from "../utils/helpers";
import PasswordInput from "../components/PasswordInput";
import PasswordRules from "../components/PasswordRules";
import { pwRulesMet } from "../lib/pwRules";
import AskRow from "./AskRow";
import { useOnce } from "../lib/useOnce";
export default function ClientsTab() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  // A list that couldn't be read is said, with Try again, never shown as "No clients yet".
  const [loadErr, setLoadErr] = useState("");
  const [read, setRead] = useState(false);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [editClient, setEditClient] = useState(null);
  const [expandedClientId, setExpandedClientId] = useState(null);
  const [asking, setAsking] = useState(null);   // the client being asked about: "Delete …?"
  const [saveErr, setSaveErr] = useState("");
  const once = useOnce();
  const [clientOrders, setClientOrders] = useState({});
  const [historyErr, setHistoryErr] = useState({});
  const blank = { name:"", email:"", phone:"", address:"", city:"", state:"", zip:"", country:"", notes:"", password:"" };
  const [form, setForm] = useState(blank);
  const f = (k,v) => setForm(fm=>({...fm,[k]:v}));
  const load = async () => {
    if (!supabase) { setLoading(false); return; }
    try {
      const { data, error } = await supabase.from("Clients").select("*").order("created_at",{ascending:false});
      if (error) { setLoadErr(`The clients couldn't be loaded just now (${error.message || "unknown error"}).`); return; }
      setClients(data||[]); setRead(true); setLoadErr("");
    } catch(e) { console.error("Clients load:", e); setLoadErr(`The clients couldn't be loaded just now (${e?.message || "unknown error"}).`); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const save = () => once(async () => {
    if (!form.name||!form.email) return;
    if (form.password && !pwRulesMet(form.password)) return;
    const payload = { ...form };
    if (form.password) {
      payload.password = await hashPassword(form.password);
    } else if (editClient) {
      delete payload.password; // keep existing hash if field left blank while editing
    }
    // The email as a sign-in has it, so this client and their orders find each other.
    payload.email = payload.email.trim().toLowerCase();
    setSaveErr("");
    const { error } = editClient
      ? await supabase.from("Clients").update(payload).eq("id", editClient.id)
      : await supabase.from("Clients").insert([payload]);
    // The form closes only once it is saved.
    if (error) { setSaveErr(`That wasn't saved (${error.message || "unknown error"}). Please try again.`); return; }
    setForm(blank); setAdding(false); setEditClient(null); load();
  });
  const toggleHistory = async (client) => {
    if (expandedClientId === client.id) { setExpandedClientId(null); return; }
    setExpandedClientId(client.id);
    if (!clientOrders[client.id]) {
      // Theirs in any capitals ("Ana@…" is "ana@…"), and nobody else's.
      const email = String(client.email || "").trim().toLowerCase();
      const { data, error } = await supabase.from("Orders").select("*").ilike("client_email", email.replace(/[\\%_]/g, "\\$&")).order("created_at", { ascending:false });
      setClientOrders(prev => ({...prev, [client.id]: error ? null : (data || []).filter(o => String(o.client_email || "").trim().toLowerCase() === email)}));
      setHistoryErr(prev => ({...prev, [client.id]: !!error}));
    }
  };
  const startEdit = (c) => { setEditClient(c); setForm({...blank,...c, password:""}); setAdding(true); };
  const cancelForm = () => { setAdding(false); setEditClient(null); setForm(blank); setSaveErr(""); };
  // Asked on the row itself (AskRow): they leave the list only once the database has deleted them.
  const deleteClient = async (id) => {
    const { error } = await supabase.from("Clients").delete().eq("id",id);
    if (error) throw error;
    setAsking(null);
    setClients(list => list.filter(c=>c.id!==id));
  };
  const filtered = clients.filter(c =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.email?.toLowerCase().includes(search.toLowerCase())
  );
  return (
    <div className="crm-wrap">
      <div className="crm-header">
        <span className="crm-title">Clients ({clients.length})</span>
        <button className="btn-p" onClick={()=>{ if(adding){cancelForm();}else{setAdding(true);} }}>{adding?"Cancel":"+ Add Client"}</button>
      </div>
      {adding && (
        <div className="crm-add-form">
          <h3>{editClient ? "Edit Client" : "New Client"}</h3>
          <div className="fld"><label>Name *</label><input value={form.name} onChange={e=>f("name",e.target.value)} placeholder="Jane Smith" /></div>
          <div className="fld"><label>Email *</label><input type="email" autoCapitalize="none" value={form.email} onChange={e=>f("email",e.target.value)} placeholder="jane@email.com" /></div>
          <div className="fld"><label>Phone</label><input type="tel" value={form.phone||""} onChange={e=>f("phone",e.target.value)} placeholder="+1 305 000 0000" /></div>
          <div className="fld"><label>Street Address</label><input value={form.address||""} onChange={e=>f("address",e.target.value)} placeholder="123 Main St" /></div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <div className="fld"><label>City</label><input value={form.city||""} onChange={e=>f("city",e.target.value)} placeholder="Miami" /></div>
            <div className="fld"><label>State</label><input value={form.state||""} onChange={e=>f("state",e.target.value)} placeholder="FL" /></div>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <div className="fld"><label>ZIP Code</label><input value={form.zip||""} onChange={e=>f("zip",e.target.value)} placeholder="33101" /></div>
            <div className="fld"><label>Country</label><input value={form.country||""} onChange={e=>f("country",e.target.value)} placeholder="USA" /></div>
          </div>
          <div className="fld"><label>Notes</label><textarea value={form.notes||""} onChange={e=>f("notes",e.target.value)} placeholder="Any notes about this client…" /></div>
          <div className="fld"><label>Collectors Password {editClient ? <span style={{fontWeight:300,textTransform:"none",letterSpacing:0}}>(leave blank to keep existing)</span> : ""}</label><PasswordInput value={form.password||""} onChange={e=>f("password",e.target.value)} placeholder={editClient ? "Enter new password to change…" : "Set a password for this client"} autoComplete="new-password" />{form.password && <PasswordRules value={form.password} />}</div>
          <div style={{display:"flex",gap:10}}>
            <button className="btn-p" onClick={save} disabled={!!form.password && !pwRulesMet(form.password)}>{editClient ? "Update Client" : "Save Client"}</button>
            <button className="btn-s" onClick={cancelForm}>Cancel</button>
          </div>
          {saveErr && <p role="alert" style={{color:"#c0392b",fontSize:16,lineHeight:1.5,marginTop:10}}>{saveErr}</p>}
        </div>
      )}
      <input className="crm-search" placeholder="Search by name or email…" value={search} onChange={e=>setSearch(e.target.value)} />
      {loadErr && <p role="alert" style={{color:"#c0392b",fontSize:16,lineHeight:1.5,margin:"0 0 12px"}}>⚠ {loadErr} <button className="btn-s" style={{marginLeft:8}} onClick={()=>{ setLoading(true); load(); }}>Try again</button></p>}
      {loading ? <p className="crm-empty">Loading…</p>
        : !read ? null
        : filtered.length===0 ? <p className="crm-empty">No clients yet.</p>
        : <table className="crm-table crm-cards">
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Notes</th><th>Login</th><th>Date Added</th><th></th></tr></thead>
            <tbody>{filtered.map(c=>(
              <Fragment key={c.id}>
                <tr>
                  <td data-label="Name" className="crm-wide">{c.name}</td>
                  <td data-label="Email" className="crm-wide">{c.email}</td>
                  <td data-label="Phone">{c.phone||"—"}</td>
                  <td data-label="Notes" style={{maxWidth:180,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{c.notes||"—"}</td>
                  <td data-label="Login">{c.password ? <span style={{color:"var(--ok)",fontWeight:600}}>✓ Set</span> : <span style={{color:"#aaa"}}>—</span>}</td>
                  <td data-label="Date Added">{c.created_at?new Date(c.created_at).toLocaleDateString():"—"}</td>
                  <td className="crm-wide">
                    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                      <button className="btn-s" style={{padding:"4px 10px"}} onClick={()=>toggleHistory(c)}>
                        {expandedClientId===c.id ? "▲ Hide" : "▼ Orders"}
                      </button>
                      <button className="btn-s" style={{padding:"4px 10px"}} onClick={()=>startEdit(c)}>Edit</button>
                      <button className="btn-d" onClick={()=>setAsking(c.id)}>Delete</button>
                    </div>
                  </td>
                </tr>
                {asking===c.id && (
                  <tr className="crm-detail crm-ask"><td colSpan={7}>
                    <AskRow question={`Delete ${c.name || c.email}? This can't be undone. Their orders stay.`} yes="Delete" onYes={()=>deleteClient(c.id)} onNo={()=>setAsking(null)} />
                  </td></tr>
                )}
                {expandedClientId===c.id && (
                  <tr className="crm-detail">
                    <td colSpan={7} style={{background:"#fafafa",padding:"12px 14px 16px",borderTop:"none"}}>
                      <p style={{letterSpacing:".1em",textTransform:"uppercase",color:"var(--muted)",marginBottom:10}}>Order History</p>
                      {historyErr[c.id]
                        ? <p style={{color:"#c0392b"}} role="alert">Their orders couldn&apos;t be loaded just now. Close this and open it again.</p>
                        : !clientOrders[c.id]
                        ? <p style={{color:"var(--muted)"}}>Loading…</p>
                        : clientOrders[c.id].length === 0
                          ? <p style={{color:"var(--muted)"}}>No orders yet.</p>
                          : <table style={{width:"100%",borderCollapse:"collapse"}}>
                              <thead>
                                <tr>
                                  {["Artwork","Amount","Status","Date"].map(h=>(
                                    <th key={h} style={{letterSpacing:".1em",textTransform:"uppercase",color:"var(--muted)",padding:"4px 12px",textAlign:"left",borderBottom:"1px solid var(--border)"}}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {clientOrders[c.id].map(o=>(
                                  <tr key={o.id}>
                                    <td style={{padding:"8px 12px"}}>{o.item_title}</td>
                                    <td style={{padding:"8px 12px",fontFamily:"'Cormorant Garamond',serif",fontSize:19,fontWeight:600,fontVariantNumeric:"lining-nums"}}>{o.amount?`$${Number(o.amount).toLocaleString()}`:"—"}</td>
                                    <td style={{padding:"8px 12px",textTransform:"capitalize"}}>{o.status||"pending"}</td>
                                    <td style={{padding:"8px 12px"}}>{o.created_at?new Date(o.created_at).toLocaleDateString():"—"}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                      }
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}</tbody>
          </table>
      }
    </div>
  );
}
