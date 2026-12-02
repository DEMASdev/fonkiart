import { useState, useEffect } from "react";
import { SUPABASE_URL } from "../lib/supabase";
import { ART_SAVING } from "../lib/artSaving";
import { adminDb as supabase } from "../lib/adminDb";
import Pic from "../components/Pic";
import AskRow from "./AskRow";
// "Done" words in plum-grey, never green (as Admin -> Orders says them).
const SAVED_TEXT = { margin:0, fontSize:16, lineHeight:1.5, color:"#5b4a5c" };
const FLAGS = { isNew: "New", isSold: "Sold" };
// "✓ Saved: “Ocean” is marked Sold." / "... is no longer marked New."
const savedWords = (title, key, on) => `✓ Saved: “${title || "Untitled"}” is ${on ? "" : "no longer "}marked ${FLAGS[key]}.`;

// saving: how New and Sold save (src/lib/artSaving.js): "instant" (b), or "button" (a), with
// "Save changes". onUnsaved(n): how many pieces have a change not saved yet (always 0 in "instant").
export default function ItemList({ data, deleteArtwork, patchArtwork, onEdit, saving = ART_SAVING, onUnsaved }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [asking, setAsking] = useState(null); // the piece being asked about: "Delete …?"
  const [notSaved, setNotSaved] = useState(null); // New or Sold that couldn't be saved: { id, why }
  const [saved, setSaved] = useState(null);       // "instant": the last change that was saved: { id, text }
  const [draft, setDraft] = useState({});         // "button": the changes not saved yet, by piece: { isNew?, isSold? }
  const [busy, setBusy] = useState(false);        // "button": Save changes is working
  const [said, setSaid] = useState(null);         // "button": what Save changes did: { ok, text }
  const byButton = saving === "button";
  const unsaved = Object.keys(draft).length;
  useEffect(() => { onUnsaved?.(unsaved); }, [unsaved, onUnsaved]);
  // Gone from the screen: nothing of it is left unsaved.
  useEffect(() => () => onUnsaved?.(0), [onUnsaved]);
  const PER_PAGE = 15;

  // Asked on the piece itself (AskRow). The piece first, its photo after: a delete that fails leaves
  // the shop showing the piece, so it must still have its picture.
  const handleDelete = async id => {
    const item = data.items.find(i => i.id === id);
    await deleteArtwork(id);
    setAsking(null);
    setDraft(d => { if (!d[id]) return d; const next = { ...d }; delete next[id]; return next; });
    if (item?.image && supabase) {
      const storageBase = `${SUPABASE_URL}/storage/v1/object/public/artworks/`;
      if (item.image.startsWith(storageBase)) {
        const path = item.image.slice(storageBase.length).split("?")[0];
        supabase.storage.from("artworks").remove([path]).catch(() => {});
      }
    }
  };
  // A piece as it shows: with its changes not saved yet ("button").
  const shown = (item) => ({ ...item, ...draft[item.id] });
  // New or Sold tapped. "instant": saved at once, then said, on the piece. "button": only marked; tapped
  // back to what is saved, it is no longer a change.
  const flip = async (item, key) => {
    const on = !shown(item)[key];
    setNotSaved(null); setSaved(null); setSaid(null);
    if (byButton) {
      setDraft(d => {
        const mine = { ...d[item.id], [key]: on };
        if (!!item[key] === on) delete mine[key];
        const next = { ...d, [item.id]: mine };
        if (!Object.keys(mine).length) delete next[item.id];
        return next;
      });
      return;
    }
    try { await patchArtwork(item.id, { [key]: on }); setSaved({ id: item.id, text: savedWords(item.title, key, on) }); }
    catch (e) { setNotSaved({ id: item.id, why: e?.message || "unknown error" }); }
  };
  // "Save changes": each piece's changes, one piece at a time. A piece that couldn't be saved keeps its
  // change marked, so pressing Save changes again tries it again.
  const saveAll = async () => {
    if (busy || !unsaved) return;
    setBusy(true); setSaid(null);
    const failed = [];
    let done = 0;
    for (const [id, patch] of Object.entries(draft)) {
      const item = data.items.find(i => String(i.id) === id);
      try {
        await patchArtwork(item ? item.id : id, patch);
        done += 1;
        setDraft(d => { const next = { ...d }; delete next[id]; return next; });
      } catch (e) { failed.push(`“${item?.title || "Untitled"}” (${e?.message || "unknown error"})`); }
    }
    setBusy(false);
    setSaid(failed.length
      ? { ok: false, text: `${done ? `${done} saved. ` : ""}Not saved: ${failed.join(", ")}. Its change is still marked: press Save changes to try again.` }
      : { ok: true, text: `✓ Saved: ${done === 1 ? "1 piece" : `${done} pieces`}.` });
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
      {byButton && (unsaved > 0 || said) && (
        <div className="art-unsaved" role="status">
          {unsaved > 0 && <span className="art-unsaved-words">{unsaved === 1 ? "1 piece has" : `${unsaved} pieces have`} changes not saved yet.</span>}
          {unsaved > 0 && <button className="btn-p" onClick={saveAll} disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>}
          {unsaved > 0 && <button className="btn-s" onClick={() => { setDraft({}); setSaid(null); }} disabled={busy}>Discard</button>}
          {said && <p className={said.ok ? undefined : "admin-ask-err"} style={said.ok ? SAVED_TEXT : undefined} role={said.ok ? "status" : "alert"}>{said.text}</p>}
        </div>
      )}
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
      {paged.map(stored => { const item = shown(stored); const changed = !!draft[stored.id]; return (
        <div key={item.id} className={`admin-item${changed ? " is-unsaved" : ""}`}>
          <Pic src={item.image} w={320} alt={item.title} />
          <div style={{ flex:1 }}>
            <div className="ai-title">{item.title}</div>
            {changed && <div className="art-unsaved-mark">Not saved yet</div>}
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
                onClick={() => flip(stored, "isNew")}
                style={{ padding:"4px 12px", fontSize:16, letterSpacing:".08em", textTransform:"uppercase", border:"1px solid", borderColor:item.isNew?"var(--sidebar-bg)":"var(--border)", background:item.isNew?"var(--sidebar-bg)":"transparent", color:item.isNew?"var(--ink)":"var(--muted)", cursor:"pointer", transition:"all .2s", borderRadius:2 }}
              >New</button>
              <button className="ai-toggle"
                onClick={() => flip(stored, "isSold")}
                style={{ padding:"4px 12px", fontSize:16, letterSpacing:".08em", textTransform:"uppercase", border:"1px solid", borderColor:item.isSold?"#c0392b":"var(--border)", background:item.isSold?"#c0392b":"transparent", color:item.isSold?"#fff":"var(--muted)", cursor:"pointer", transition:"all .2s", borderRadius:2 }}
              >Sold</button>
            </div>
            <div style={{ display:"flex", gap:5 }}>
              <button className="btn-s" onClick={() => onEdit(stored)}>Edit</button>
              <button className="btn-d" onClick={() => setAsking(item.id)}>Del</button>
            </div>
          </div>
          {(asking === item.id || notSaved?.id === item.id || saved?.id === item.id) && (
            <div className="admin-item-ask">
              {asking === item.id && <AskRow question={`Delete “${item.title}” from the shop? This can't be undone.`} yes="Delete" onYes={() => handleDelete(item.id)} onNo={() => setAsking(null)} />}
              {notSaved?.id === item.id && <p className="admin-ask-err" role="alert">That wasn&apos;t saved ({notSaved.why}). Please try again.</p>}
              {saved?.id === item.id && <p style={SAVED_TEXT} role="status">{saved.text}</p>}
            </div>
          )}
        </div>
      ); })}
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
