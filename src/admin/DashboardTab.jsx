import { useState, useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { adminDb as supabase } from "../lib/adminDb";
import AdminTasksWidget from "./AdminTasksWidget";
import { ORDER_STATUSES, statusLook } from "../lib/orderStatus";
import { lacksPaidAt, listedOrders, revenueOf } from "../lib/orderRow";
import { ADMIN_EMAIL } from "../lib/adminAuth";

const Stat = ({ label, value, sub, note, color }) => (
  <div style={{ background:"#fff", border:"1px solid var(--border)", padding:"24px 28px", borderTop:`3px solid ${color||"var(--gold)"}` }}>
    <div style={{ letterSpacing:".14em", textTransform:"uppercase", color:"var(--muted)", marginBottom:10 }}>{label}</div>
    <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:42, fontWeight:600, fontVariantNumeric:"lining-nums", color:"var(--ink)", lineHeight:1 }}>{value}</div>
    {sub && <div style={{ color:"var(--muted)", marginTop:8 }}>{sub}</div>}
    {note && <div style={{ color:"var(--muted)", marginTop:6, fontStyle:"italic" }}>{note}</div>}
  </div>
);

// The orders, with the day each was paid (paid_at) when the database keeps it. Until
// db/2026-12-03-paid-at.sql is run there is no such column: they are read as before, and the revenue
// counts by order date and says so (dated: false). Any other failure is the failure, said as one.
const ORDER_COLUMNS = "id,status,amount,created_at,notes";
async function readOrders() {
  const withDate = await supabase.from("Orders").select(`${ORDER_COLUMNS},paid_at`);
  if (!lacksPaidAt(withDate?.error)) return { ...withDate, dated: true };
  console.warn("Dashboard: no payment dates yet (db/2026-12-03-paid-at.sql), revenue by order date");
  return { ...(await supabase.from("Orders").select(ORDER_COLUMNS)), dated: false };
}

export default function DashboardTab({ goToTab, goToSettings }) {
  const [stats, setStats] = useState(null);
  const [loadErr, setLoadErr] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    setStats(null); setLoadErr(false);
    Promise.all([
      supabase.from("Leads").select("id", { count:"exact", head:true }),
      readOrders(),
      supabase.from("Clients").select("id", { count:"exact", head:true }),
      supabase.from("Requests").select("id,status"),
      supabase.from("Leads").select("id,email,created_at").eq("source","collectors-request").order("created_at",{ascending:false}),
    ]).then(([leadsRes, ordersRes, clientsRes, requestsRes, collectorsRes]) => {
      // adminDb answers a failure with { error }, never by throwing: a count that couldn't be read is
      // said ("Could not load dashboard"), never shown as a 0.
      const failed = [leadsRes, ordersRes, clientsRes, requestsRes, collectorsRes].find(r => r?.error);
      if (failed) { console.error("Dashboard load:", failed.error.message); setLoadErr(true); return; }
      // Counted as Admin -> Orders counts them: a card checkout that never finished paying is not in its
      // list, so it is not in these counts either (listedOrders, src/lib/orderRow.js).
      const orders = listedOrders(ordersRes.data);
      const pending   = orders.filter(o => o.status === "pending").length;
      const confirmed = orders.filter(o => o.status === "confirmed").length;
      const paidCount = orders.filter(o => o.status === "paid").length;
      const shipped   = orders.filter(o => o.status === "shipped").length;
      const delivered = orders.filter(o => o.status === "delivered").length;
      // Money is counted once the order is Paid (or later: shipped, delivered). Before 11-17 there
      // was no Paid step, so it waited for Shipped. "Confirmed" means the client approved the invoice:
      // NOT paid yet, so it shows apart as "Waiting for payment" (Andy, 2026-11-17).
      // This month: the sales PAID this month, on the day the money came in (Andy, 2026-12-03: "the day
      // the money came in ! .... bird in hand not flying !"), not the month they were ordered
      // (src/lib/revenue.js).
      const sum = (list) => list.reduce((total, o) => total + Number(o.amount || 0), 0);
      const money = revenueOf(orders, { dated: ordersRes.dated });
      const revenue   = money.allTime;
      const monthRevenue = money.month;
      const awaiting  = sum(orders.filter(o => o.status === "confirmed"));
      const newRequests = (requestsRes.data || []).filter(r => r.status === "new").length;
      // Who asked for the Collectors Room (the shop's "Request Access" form). Never the shop itself: its
      // own address signing into its own Room is not a request (DEMAS 1578: Admin listed it).
      const collectorRequests = (collectorsRes.data || []).filter(r => String(r.email || "").trim().toLowerCase() !== ADMIN_EMAIL);
      setStats({ leads:leadsRes.count||0, orders:orders.length, clients:clientsRes.count||0, pending, confirmed, paidCount, shipped, delivered, revenue, monthRevenue, monthNote:money.note, awaiting, newRequests, collectorRequests });
    }).catch(e => { console.error("Dashboard load:", e); setLoadErr(true); });
  }, [tick]);

  if (loadErr) return <div className="crm-wrap"><p className="crm-empty">Could not load dashboard. Check your connection and <button className="btn-s" style={{marginLeft:8}} onClick={()=>setTick(t=>t+1)}>retry</button></p></div>;
  if (!stats) return <div className="crm-wrap"><p className="crm-empty">Loading…</p></div>;

  return (
    <div className="crm-wrap">
      <div className="crm-header">
        <span className="crm-title">Dashboard</span>
        <button className="btn-s" style={{ display:"flex", alignItems:"center", gap:6 }} onClick={() => setTick(t => t+1)}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      {stats.collectorRequests.length > 0 && (
        <div style={{ background:"#fffbf0", border:"2px solid var(--gold)", padding:"16px 22px", marginBottom:8, display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:12 }}>
          <div style={{ display:"flex", alignItems:"center", gap:12 }}>
            <span style={{ fontSize:20 }}>🔑</span>
            <div>
              {/* What really happens (DEMAS 1578, Andy 2026-12-02: "not intuitive at all"). It said "Waiting
                  for Access", but nobody waits: "Request Access" emails a sign-in link at once, and the link
                  opens the Collectors Room. There is no step where the shop lets someone in or refuses them. */}
              <div style={{ fontWeight:600, color:"var(--ink)", marginBottom:2 }}>{stats.collectorRequests.length} {stats.collectorRequests.length > 1 ? "people" : "person"} asked for the Collectors Room</div>
              <div style={{ color:"var(--ink)", lineHeight:1.5, marginBottom:2 }}>Each one was emailed a sign-in link right away. The link lets them in: nobody has to approve them.</div>
              <div style={{ color:"var(--muted)" }}>{stats.collectorRequests.slice(0,3).map(r => r.email).join(", ")}{stats.collectorRequests.length > 3 ? ` +${stats.collectorRequests.length - 3} more` : ""}</div>
              <div style={{ color:"var(--muted)" }}>In Leads, their Source says collectors-request.</div>
            </div>
          </div>
          <button className="tap" onClick={() => goToTab("leads")} style={{ background:"var(--gold)", color:"#fff", border:"none", padding:"8px 18px", cursor:"pointer", letterSpacing:".1em", textTransform:"uppercase", whiteSpace:"nowrap" }}>View in Leads →</button>
        </div>
      )}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))", gap:2, marginBottom:2 }}>
        <Stat label="Revenue (All Time)" value={`$${stats.revenue.toLocaleString()}`} sub="Paid, shipped + delivered" color="var(--gold)" />
        <Stat label="Revenue (This Month)" value={`$${stats.monthRevenue.toLocaleString()}`} sub={`Paid, shipped + delivered · ${new Date().toLocaleString("default",{month:"long",year:"numeric"})}`} note={stats.monthNote} color="#a07a3a" />
        <Stat label="Waiting for Payment" value={`$${stats.awaiting.toLocaleString()}`} sub={`${stats.confirmed} client-approved, not paid yet`} color="#b5651d" />
        <Stat label="Total Orders" value={stats.orders} sub={`${stats.pending} pending · ${stats.confirmed} confirmed · ${stats.paidCount} paid`} color="#1e3a52" />
        <Stat label="Clients" value={stats.clients} color="var(--ok)" />
        <Stat label="Leads" value={stats.leads} sub="Email subscribers" color="#7a4f00" />
        {stats.newRequests > 0 && <Stat label="New Requests" value={stats.newRequests} sub="Need attention" color="#c0392b" />}
      </div>
      <div style={{ background:"#fff", border:"1px solid var(--border)", padding:"24px 28px", marginTop:2 }}>
        <p style={{ letterSpacing:".14em", textTransform:"uppercase", color:"var(--muted)", marginBottom:18 }}>Orders by Status</p>
        <div style={{ display:"flex", gap:32, flexWrap:"wrap" }}>
          {/* The five steps and their colours come from lib/orderStatus, as on My Account and Track my order. */}
          {ORDER_STATUSES.map(([s, label]) => (
            <div key={s} style={{ display:"flex", alignItems:"center", gap:10 }}>
              <div style={{ width:10, height:10, borderRadius:"50%", background:statusLook(s).dot, flexShrink:0, border:"1px solid rgba(0,0,0,.1)" }} />
              <span style={{ color:"var(--muted)" }}>{label}</span>
              <span style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:22, fontWeight:600, fontVariantNumeric:"lining-nums", color:"var(--ink)" }}>{stats[s === "paid" ? "paidCount" : s]}</span>
            </div>
          ))}
        </div>
      </div>
      <AdminTasksWidget goToTab={goToTab} goToSettings={goToSettings} />
    </div>
  );
}
