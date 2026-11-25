import { useState } from "react";
import { SUPABASE_URL } from "../lib/supabase";
import { adminDb as supabase } from "../lib/adminDb";
import Pic from "../components/Pic";
import AskRow from "./AskRow";
export default function ItemList({ data, deleteArtwork, patchArtwork, onEdit }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [asking, setAsking] = useState(null); // the piece being asked about: "Delete …?"
  const [notSaved, setNotSaved] = useState(null); // New or Sold that couldn't be saved: { id, why }
  const PER_PAGE = 15;

  // Asked on the piece itself (AskRow). The piece first, its photo after: a delete that fails leaves
  // the shop showing the piece, so it must still have its picture.
  const handleDelete = async id => {
    const item = data.items.find(i => i.id === id);
    await deleteArtwork(id);
    setAsking(null);
    if (item?.image && supabase) {
      const storageBase = `${SUPABASE_URL}/storage/v1/object/public/artworks/`;
      if (item.image.startsWith(storageBase)) {
        const path = item.image.slice(storageBase.length).split("?")[0];
        supabase.storage.from("artworks").remove([path]).catch(() => {});
      }
    }
  };
  const flip = async (id, patch) => {
    setNotSaved(null);
    try { await patchArtwork(id, patch); } catch (e) { setNotSaved({ id, why: e?.message || "unknown error" }); }
  };

  if (!data.items.length) return <p style={{ color:"var(--muted)" }}>No artworks yet. Add your first piece.</p>;

  const q = search.toLowerCase();
  const filtered = q ? data.items.filter(i =>
    i.title?.toLowerCase().includes(q) ||
    i.category?.toLowerCase().includes(q)
  ) : data.items;

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const paged = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const handleSearch = v => { setSearch(v); setPage(1); };

  return (
    <>
      <div style={{ display:"flex", gap:8, marginBottom:14, alignItems:"center" }}>
        <input
          type="search"
          placeholder="Search by title or category…"
          value={search}
          onChange={e => handleSearch(e.target.value)}
          style={{ flex:1, minWidth:0, border:"1px solid var(--border)", padding:"7px 11px", outline:"none" }}
        />
        {search && <button className="btn-s" onClick={() => handleSearch("")}>Clear</button>}
        <span style={{ color:"var(--muted)", whiteSpace:"nowrap" }}>{filtered.length} result{filtered.length!==1?"s":""}</span>
      </div>
      {paged.map(item => (
        <div key={item.id} className="admin-item">
          <Pic src={item.image} w={320} alt={item.title} />
          <div style={{ flex:1 }}>
            <div className="ai-title">{item.title}</div>
            <div className="ai-meta">{item.category}{item.price?` · $${item.price}`:""}{item.salePrice?` · SALE $${item.salePrice}`:""}{item.medium?` · ${item.medium}`:""}{item.dimensions?` · ${item.dimensions}`:""}{item.isNew?" · NEW":""}{item.isSold?" · SOLD":""}{item.isChildren?" · ❤️ Children":""}</div>
            {!item.price && !item.isSold && (
              <div style={{ marginTop:7, background:"#fffbf0", border:"1px solid #e8c840", borderLeft:"3px solid #e8b800", borderRadius:4, padding:"7px 11px", fontFamily:"'DM Sans',sans-serif" }}>
                <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:3 }}>
                  <span>⚠</span>
                  <span style={{ fontWeight:600, color:"#6b4c00", letterSpacing:".02em" }}>Missing Price — Not listed on Instagram Shopping</span>
                </div>
                <div style={{ color:"#8a6a20", lineHeight:1.6 }}>
                  Meta requires a price for every product in the catalog. Without it, this piece is excluded from the Instagram Shopping feed and cannot be tagged in posts or discovered through the Shop tab. Add a price to make it shoppable.
                </div>
              </div>
            )}
          </div>
          <div className="ai-btns" style={{ flexDirection:"column", alignItems:"flex-end" }}>
            <div style={{ display:"flex", gap:5, marginBottom:5 }}>
              <button className="ai-toggle"
                onClick={() => flip(item.id, { isNew: !item.isNew })}
                style={{ padding:"4px 12px", fontSize:16, letterSpacing:".08em", textTransform:"uppercase", border:"1px solid", borderColor:item.isNew?"var(--sidebar-bg)":"var(--border)", background:item.isNew?"var(--sidebar-bg)":"transparent", color:item.isNew?"var(--ink)":"var(--muted)", cursor:"pointer", transition:"all .2s", borderRadius:2 }}
              >New</button>
              <button className="ai-toggle"
                onClick={() => flip(item.id, { isSold: !item.isSold })}
                style={{ padding:"4px 12px", fontSize:16, letterSpacing:".08em", textTransform:"uppercase", border:"1px solid", borderColor:item.isSold?"#c0392b":"var(--border)", background:item.isSold?"#c0392b":"transparent", color:item.isSold?"#fff":"var(--muted)", cursor:"pointer", transition:"all .2s", borderRadius:2 }}
              >Sold</button>
            </div>
            <div style={{ display:"flex", gap:5 }}>
              <button className="btn-s" onClick={() => onEdit(item)}>Edit</button>
              <button className="btn-d" onClick={() => setAsking(item.id)}>Del</button>
            </div>
          </div>
          {(asking === item.id || notSaved?.id === item.id) && (
            <div className="admin-item-ask">
              {asking === item.id && <AskRow question={`Delete “${item.title}” from the shop? This can't be undone.`} yes="Delete" onYes={() => handleDelete(item.id)} onNo={() => setAsking(null)} />}
              {notSaved?.id === item.id && <p className="admin-ask-err" role="alert">That wasn&apos;t saved ({notSaved.why}). Please try again.</p>}
            </div>
          )}
        </div>
      ))}
      {totalPages > 1 && (
        <div style={{ display:"flex", gap:6, justifyContent:"center", marginTop:16 }}>
          <button className="btn-s" onClick={() => setPage(p => Math.max(1,p-1))} disabled={page===1}>‹ Prev</button>
          <span style={{ color:"var(--muted)", alignSelf:"center" }}>Page {page} of {totalPages}</span>
          <button className="btn-s" onClick={() => setPage(p => Math.min(totalPages,p+1))} disabled={page===totalPages}>Next ›</button>
        </div>
      )}
    </>
  );
}
