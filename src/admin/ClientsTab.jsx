import { useState, useEffect, useRef, Fragment } from "react";
import { adminDb as supabase, adminAction } from "../lib/adminDb";
import PasswordInput from "../components/PasswordInput";
import PasswordRules from "../components/PasswordRules";
import CopyButton from "../components/CopyButton";
import { pwRulesMet } from "../lib/pwRules";
import { makePassword, collectorNote } from "../lib/newPassword";
import AskRow from "./AskRow";
import { useOnce } from "../lib/useOnce";
import StatePicker from "./StatePicker";
import AddressBox, { ZipNote, zipKeys, zipNote, ZIP_HELD } from "../components/AddressBox";
import PasteToFill from "./PasteToFill";
import PictureIntake from "./PictureIntake";
import TelegramDrafts from "./TelegramDrafts";
// A Collectors Room password (2026-12-09): typed here or made by "Make one for me", sent once to the server,
// which keeps only a scramble of it (api/_lib/collectorPassword.js). Admin sees it ONCE, right after it is
// saved, to give to the collector, with a note for them (newPassword.js); after "Done" it is gone from this screen too.
// The list never has it: each client comes with password_set (yes or no) instead, so a password can only be
// replaced (Reset password), never read back.
const PW_NOTE = "The Collectors Room password is shown once, right after you save, to give to them. After that it is kept scrambled: no one can read it, not even here.";
// A collector kept with no email (Andy, 2026-12-16, "290a": "Kept by name and address, and the email-only parts, like
// receipts and the Collectors Room, just skip them"). The card saves its email as null, never "": two collectors with no
// email are two cards, not one email shared. The Collectors Room signs in by email, so with none its password box is
// one calm line instead. A typed email must still look like one (as the server's own check).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NO_EMAIL_ROOM = "No email on file: add one to give them a Collectors Room password.";
// The database refusing a card with no email (Postgres 23502, "not null"): said plainly, never "try again", which could
// not work until the one-time change in db/2026-12-16-clients-email-optional.sql is run.
const NO_EMAIL_DB = "That wasn't saved: the shop's database still asks every collector for an email. Add one to save them today; keeping collectors without one needs a one-time change by Andy.";
const emailRefused = (error) => error?.code === "23502" && /email/i.test(`${error?.message || ""} ${error?.details || ""}`);
// The orders of a collector with no email: theirs by name, with no email on them either. When another card with no email
// has the very same name, the orders can't be told apart, so none are shown as theirs (said instead).
const sameName = (a, b) => !!String(a || "").trim() && String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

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
  const [pwOpen, setPwOpen] = useState(false); // editing a client who has a password: Reset password tapped
  const [given, setGiven] = useState(null);    // { name, email, password }: the one time it is shown
  const [makeErr, setMakeErr] = useState("");
  const once = useOnce();
  const [clientOrders, setClientOrders] = useState({});
  const [historyErr, setHistoryErr] = useState({});
  const blank = { name:"", email:"", phone:"", address:"", city:"", state:"", zip:"", country:"", notes:"", password:"" };
  const [form, setForm] = useState(blank);
  // A box Paste the collector's details or "From a picture" filled (PasteToFill.jsx, PictureIntake.jsx; Andy, 2026-12-16):
  // soft pink until it is touched, as in Orders -> New Order. Clear puts the boxes back as they were. Nothing is saved
  // until Save Client. New Client only: Edit Client keeps its card as it is.
  const [guessed, setGuessed] = useState([]);
  const [pastedFrom, setPastedFrom] = useState(null);
  const [picGiven, setPicGiven] = useState(null);
  const f = (k,v) => { setForm(fm=>({...fm,[k]:v})); setGuessed(g => (g.includes(k) ? g.filter(x => x !== k) : g)); };
  const gf = (k) => (guessed.includes(k) ? "fld is-guessed" : "fld");
  // A US ZIP that is not five numbers (2026-12-16: "0201" was saved): a calm note under its box once she is not typing in
  // it (ZipNote, AddressBox.jsx), and Save waits for it.
  const [zipTyping, setZipTyping] = useState(false);
  // A suggestion or "Use this" under the street box (AddressBox.jsx): every address box at once, each one now chosen,
  // no longer a guess.
  const ADDR = { street:"address", city:"city", state:"state", zip:"zip", country:"country" };
  const pickAddress = (p) => { setForm(fm=>({...fm, ...Object.fromEntries(Object.entries(ADDR).map(([from,to])=>[to,p[from]]))})); setGuessed(g => g.filter(k => !Object.values(ADDR).includes(k))); };
  const PASTED_TO = { email:"email", phone:"phone", street:"address", city:"city", state:"state", zip:"zip", country:"country" };
  const fillPasted = (fields, keys) => {
    setPastedFrom(was => was || form);
    const name = [fields.first, fields.last].filter(Boolean).join(" ");
    setForm(fm => ({ ...fm, ...(name ? { name } : {}), ...Object.fromEntries(keys.filter(k => PASTED_TO[k]).map(k => [PASTED_TO[k], fields[k]])) }));
    setGuessed([...(name ? ["name"] : []), ...keys.filter(k => PASTED_TO[k]).map(k => PASTED_TO[k])]);
  };
  const clearPasted = () => {
    if (pastedFrom) setForm(pastedFrom);
    setPastedFrom(null); setGuessed([]); setPicGiven(null);
  };
  // "From a picture": a New Client, filled in from what it read.
  const fromPicture = (read) => {
    setEditClient(null); setForm(blank); setGuessed([]); setPastedFrom(null);
    setSaveErr(""); setPwOpen(false); setMakeErr("");
    setAdding(true); setPicGiven({ ...read });
  };
  useEffect(() => { if (!adding) { setPicGiven(null); setGuessed([]); setPastedFrom(null); } }, [adding]);
  // "From Telegram" (TelegramDrafts.jsx; Andy, 2026-12-16): a draft the shop's bot took opens New Client as "From a
  // picture" does, a picture read the same way (its doubts, and what the handwriting reader read or its calm line, all
  // handed on). Save Client deletes the draft; Cancel keeps it waiting.
  const tgDraft = useRef(null);
  const fromTelegram = (d) => { fromPicture({ text: d.text, picture: d.picture, doubts: d.doubts, ai: d.ai, failed: d.failed, from: d.from }); tgDraft.current = d; };
  useEffect(() => { if (!adding || editClient || picGiven?.from !== tgDraft.current?.from) tgDraft.current = null; }, [adding, editClient, picGiven]);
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
    // Never a silent no (Andy, 2026-12-16: "Does not save!" with the email box empty): say what is missing. A name is
    // all a card needs; an email, when typed, must look like one.
    const email = String(form.email || "").trim().toLowerCase();
    if (!form.name) { setSaveErr("Add the collector's name to save them."); return; }
    if (email && !EMAIL_RE.test(email)) { setSaveErr("That email doesn't look right. Check it, or leave the box empty to keep them by name and address."); return; }
    if (zipNote(form)) { setSaveErr(ZIP_HELD); return; }
    // No email, no Collectors Room: its box is a line then, and nothing typed in it before is sent.
    const password = email ? form.password || "" : "";
    if (password && !pwRulesMet(password)) return;
    // The card's own details only: the password never goes in a Clients write (the server refuses one).
    // The email as a sign-in has it, so this client and their orders find each other. None: null.
    const card = { name: form.name, email: email || null, phone: form.phone, address: form.address, city: form.city, state: form.state, zip: form.zip, country: form.country, notes: form.notes };
    setSaveErr("");
    const { data, error } = editClient
      ? await supabase.from("Clients").update(card).eq("id", editClient.id)
      : await supabase.from("Clients").insert([card]).select("id");
    // The form closes only once it is saved.
    if (error) { setSaveErr(!email && emailRefused(error) ? NO_EMAIL_DB : `That wasn't saved (${error.message || "unknown error"}). Please try again.`); return; }
    const id = editClient ? editClient.id : data?.[0]?.id;
    if (!editClient) { const fromTg = tgDraft.current; tgDraft.current = null; fromTg?.done?.(); }
    if (password && id == null) {
      // Saved, but the new card's number didn't come back, so the password has nothing to go on yet.
      setForm(blank); setAdding(false); setEditClient(null); setPwOpen(false); load();
      setSaveErr(`${card.name} is saved, but the Collectors Room password isn't yet. Tap Edit on their card and set it there.`);
      return;
    }
    if (password) {
      try {
        await adminAction("client-password", { id, password });
      } catch (e) {
        // The card is saved; the password is not. The form stays open on this client, password still typed,
        // so Update Client tries the password again.
        setEditClient(c => c || { id, ...card, password_set: false });
        setSaveErr(`${card.name} is saved, but the Collectors Room password isn't yet (${e?.message || "unknown error"}). Press Update Client to try again.`);
        load();
        return;
      }
      setGiven({ name: card.name, email: card.email, password });
    }
    setForm(blank); setAdding(false); setEditClient(null); setPwOpen(false); load();
  });
  const makeOne = () => {
    setMakeErr("");
    try { f("password", makePassword()); } catch (e) { setMakeErr(e.message); }
  };
  const toggleHistory = async (client) => {
    if (expandedClientId === client.id) { setExpandedClientId(null); return; }
    setExpandedClientId(client.id);
    if (!clientOrders[client.id]) {
      // Theirs in any capitals ("Ana@…" is "ana@…"), and nobody else's.
      const email = String(client.email || "").trim().toLowerCase();
      // No email: the orders with no email under their name, unless another card with no email has that name too.
      if (!email && clients.some(c => c.id !== client.id && !String(c.email || "").trim() && sameName(c.name, client.name))) {
        setClientOrders(prev => ({...prev, [client.id]: "shared"})); setHistoryErr(prev => ({...prev, [client.id]: false}));
        return;
      }
      const like = (v) => v.replace(/[\\%_]/g, "\\$&");
      const { data, error } = email
        ? await supabase.from("Orders").select("*").ilike("client_email", like(email)).order("created_at", { ascending:false })
        : await supabase.from("Orders").select("*").ilike("client_name", like(String(client.name || "").trim())).order("created_at", { ascending:false });
      const theirs = (o) => email ? String(o.client_email || "").trim().toLowerCase() === email : !String(o.client_email || "").trim() && sameName(o.client_name, client.name);
      setClientOrders(prev => ({...prev, [client.id]: error ? null : (data || []).filter(theirs)}));
      setHistoryErr(prev => ({...prev, [client.id]: !!error}));
    }
  };
  const startEdit = (c) => { setEditClient(c); setForm({...blank,...c, password:""}); setAdding(true); setPwOpen(false); setMakeErr(""); setSaveErr(""); };
  const cancelForm = () => { setAdding(false); setEditClient(null); setForm(blank); setSaveErr(""); setPwOpen(false); setMakeErr(""); };
  const hasPassword = !!editClient?.password_set;
  const pwField = !hasPassword || pwOpen;
  const noEmail = !String(form.email || "").trim();
  // Asked on the row itself (AskRow): they leave the list only once the database has deleted them.
  const deleteClient = async (id) => {
    const { error } = await supabase.from("Clients").delete().eq("id",id);
    if (error) throw error;
    setAsking(null);
    setClients(list => list.filter(c=>c.id!==id));
  };
  // A search reads what was typed, spaces at either end aside ("smith " finds Smith).
  const looking = search.trim().toLowerCase();
  const filtered = clients.filter(c =>
    c.name?.toLowerCase().includes(looking) ||
    c.email?.toLowerCase().includes(looking)
  );
  return (
    <div className="crm-wrap">
      <div className="crm-header">
        <span className="crm-title">Clients ({clients.length})</span>
        <div className="crm-head-btns">
          <button className="btn-p" onClick={()=>{ if(adding){cancelForm();}else{setAdding(true); setSaveErr("");} }}>{adding?"Cancel":"+ Add Client"}</button>
          {!editClient && <PictureIntake what="client" onRead={fromPicture} />}
          {!editClient && <TelegramDrafts what="client" onOpen={fromTelegram} />}
        </div>
      </div>
      {adding && (
        <div className="crm-add-form">
          <h3>{editClient ? "Edit Client" : "New Client"}</h3>
          {!editClient && <PasteToFill onFill={fillPasted} onClear={clearPasted} given={picGiven} />}
          <div className={gf("name")}><label>Name *</label><input value={form.name} onChange={e=>f("name",e.target.value)} placeholder="e.g. Jane Smith" /></div>
          <div className={gf("email")}><label>Email</label><input type="email" autoCapitalize="none" value={form.email||""} onChange={e=>f("email",e.target.value)} placeholder="e.g. jane@email.com" /></div>
          <div className={gf("phone")}><label>Phone</label><input type="tel" value={form.phone||""} onChange={e=>f("phone",e.target.value)} placeholder="e.g. +1 305 000 0000" /></div>
          <div className={gf("address")}><label>Street Address</label><AddressBox label="Street Address" parts={{street:form.address||"", city:form.city||"", state:form.state||"", zip:form.zip||"", country:form.country||""}} onStreet={v=>f("address",v)} onPick={pickAddress} placeholder="e.g. 123 Main St" /></div>
          <div className="addr-line">
            <div className={gf("city")}><label>City</label><input value={form.city||""} onChange={e=>f("city",e.target.value)} placeholder="e.g. Miami" /></div>
            <div className={gf("state")}><label>State</label><StatePicker value={form.state||""} country={form.country} onChange={v=>f("state",v)} placeholder="e.g. FL" /></div>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <div className={gf("zip")}><label>ZIP Code</label><input inputMode={zipKeys(form)} value={form.zip||""} onChange={e=>f("zip",e.target.value)} onFocus={()=>setZipTyping(true)} onBlur={()=>setZipTyping(false)} placeholder="e.g. 33101" /></div>
            <div className={gf("country")}><label>Country</label><input value={form.country||""} onChange={e=>f("country",e.target.value)} placeholder="e.g. USA" /></div>
          </div>
          <ZipNote parts={form} typing={zipTyping} />
          <div className="fld"><label>Notes</label><textarea value={form.notes||""} onChange={e=>f("notes",e.target.value)} placeholder="Any notes about this client…" /></div>
          <div className="fld">
            <label htmlFor={noEmail ? undefined : "client-pw"}>Collectors Room Password</label>
            {noEmail ? (
              <p className="crm-no-email" role="status" style={{fontSize:16,lineHeight:1.5,color:"var(--muted)",margin:0}}>{NO_EMAIL_ROOM}</p>
            ) : !pwField ? (
              <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",fontSize:16,lineHeight:1.5}}>
                <span><span style={{color:"#8a6a20"}}>✓</span> A password is set. It is kept scrambled, so it can&apos;t be shown, only replaced.</span>
                <button type="button" className="btn-s" onClick={()=>{ setPwOpen(true); f("password",""); }}>Reset password</button>
              </div>
            ) : (
              <>
                <PasswordInput id="client-pw" value={form.password||""} onChange={e=>f("password",e.target.value)} placeholder={hasPassword ? "Their new password" : "Optional: a password for the Collectors Room"} autoComplete="new-password" />
                <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:8}}>
                  <button type="button" className="btn-s" onClick={makeOne}>Make one for me</button>
                  {hasPassword && <button type="button" className="btn-s" onClick={()=>{ setPwOpen(false); f("password",""); }}>Keep the current one</button>}
                </div>
                {makeErr && <p role="alert" style={{color:"#c0392b",fontSize:16,lineHeight:1.5,marginTop:8}}>{makeErr}</p>}
                {form.password && <PasswordRules value={form.password} />}
                <p style={{fontSize:16,lineHeight:1.5,color:"var(--muted)",marginTop:8}}>{PW_NOTE}</p>
              </>
            )}
          </div>
          <div style={{display:"flex",gap:10}}>
            <button className="btn-p" onClick={save} disabled={!noEmail && !!form.password && !pwRulesMet(form.password)}>{editClient ? "Update Client" : "Save Client"}</button>
            <button className="btn-s" onClick={cancelForm}>Cancel</button>
          </div>
          {saveErr && <p role="alert" style={{color:"#c0392b",fontSize:16,lineHeight:1.5,marginTop:10}}>{saveErr}</p>}
        </div>
      )}
      {given && (
        <div className="crm-add-form" role="status" aria-live="polite" style={{borderColor:"var(--gold)",borderTop:"3px solid var(--gold)",padding:"26px 28px"}}>
          <p style={{fontSize:16,letterSpacing:".14em",textTransform:"uppercase",color:"#8a6a20",marginBottom:6}}>Collectors Room</p>
          <h3 style={{fontFamily:"'Cormorant Garamond',serif",fontSize:30,fontWeight:400,lineHeight:1.2,marginBottom:6}}>New password for {given.name}</h3>
          <p style={{fontSize:16,lineHeight:1.5,marginBottom:14}}>Shown once: copy it now and give it to them. It opens the room for {given.email}.</p>
          <p style={{fontFamily:"'DM Mono',ui-monospace,Menlo,Consolas,monospace",fontSize:26,letterSpacing:".08em",textAlign:"center",color:"var(--ink)",background:"#fff",border:"1px solid var(--gold)",padding:"14px 16px",overflowWrap:"anywhere",marginBottom:10}}>{given.password}</p>
          <CopyButton text={given.password} label="Copy the password" caption="Copy the password" size={16} />
          <CopyButton text={collectorNote(given)} label="Copy a note for them" caption="Copy a welcome note for them, with the password" size={16} />
          <p style={{fontSize:16,lineHeight:1.5,color:"var(--muted)",margin:"14px 0"}}>After Done it can&apos;t be shown again, not even here: it is kept scrambled. If it is ever lost, tap Edit on their card, then Reset password.</p>
          <button className="btn-p" onClick={()=>setGiven(null)}>Done</button>
        </div>
      )}
      {saveErr && !adding && <p role="alert" style={{color:"#c0392b",fontSize:16,lineHeight:1.5,margin:"0 0 12px"}}>{saveErr}</p>}
      <input className="crm-search" placeholder="Search by name or email…" value={search} onChange={e=>setSearch(e.target.value)} />
      {loadErr && <p role="alert" style={{color:"#c0392b",fontSize:16,lineHeight:1.5,margin:"0 0 12px"}}>⚠ {loadErr} <button className="btn-s" style={{marginLeft:8}} onClick={()=>{ setLoading(true); load(); }}>Try again</button></p>}
      {loading ? <p className="crm-empty">Loading…</p>
        : !read ? null
        // Nothing found says what was looked for, with the way back; "No clients yet." only for a list with nobody in it.
        : filtered.length===0 ? (clients.length===0 ? <p className="crm-empty">No clients yet.</p>
          : <p className="crm-empty" role="status">{`No collectors match “${search.trim()}”.`}{" "}
              <button type="button" className="crm-clear" onClick={()=>setSearch("")}>Clear the search</button></p>)
        : <table className="crm-table crm-cards">
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Notes</th><th>Login</th><th>Date Added</th><th></th></tr></thead>
            <tbody>{filtered.map(c=>(
              <Fragment key={c.id}>
                <tr>
                  <td data-label="Name" className="crm-wide">{c.name}</td>
                  <td data-label="Email" className="crm-wide">{c.email||"—"}</td>
                  <td data-label="Phone">{c.phone||"—"}</td>
                  <td data-label="Notes" style={{maxWidth:180,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{c.notes||"—"}</td>
                  <td data-label="Login">{c.password_set ? <span style={{color:"var(--ok)",fontWeight:600}}>✓ Set</span> : <span style={{color:"#aaa"}}>—</span>}</td>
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
                        : clientOrders[c.id] === "shared"
                          ? <p style={{color:"var(--muted)"}} role="status">Another collector with no email has this name, so their orders can&apos;t be told apart here. Add an email to either card to keep them apart.</p>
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
