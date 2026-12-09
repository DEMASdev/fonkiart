import { useState, useRef } from "react";
import { SUPABASE_URL } from "../lib/supabase";
import { adminDb as supabase } from "../lib/adminDb";
import Pic from "../components/Pic";
import TellCollectors from "./TellCollectors";
import AskRow from "./AskRow";

// Admin -> Artworks, the list of pieces (DEMAS 1579). Aliana, the artist: "When I go and mark sold on
// painting or do any adjustments, it doesn't have 'save' button, the changes go through though, but
// 'feels' odd". Andy: "it is not intuitive at all", then, shown a Save bar and a "✓ Saved" line: "dig
// deeper, make it more intuitive".
// How it works now, one rule for each kind of change:
//  - A quick choice on a piece (Available or Sold; New) works like a light switch: it is saved the moment
//    it is picked, and the piece then says in words what the shop shows now, with an Undo button right
//    there. No Save to remember, nothing left "not saved yet".
//  - Typing (the edit form, ItemForm.jsx) waits for its own Save changes button.
//  - Delete is the one thing asked first, because it can't be undone.
const name = (item) => `“${item?.title || "Untitled"}”`;
// What the shop shows for a choice: "shows as Sold", "doesn't show as New".
const shows = (key, on) => key === "isSold" ? `shows as ${on ? "Sold" : "Available"}` : on ? "shows as New" : "doesn't show as New";
const savedWords = (item, key, on) => key === "isNew" && !on
  ? `✓ Saved. ${name(item)} no longer shows as New in the shop.`
  : `✓ Saved. ${name(item)} now ${shows(key, on)} in the shop.`;
const undoneWords = (item, key, on) => key === "isNew" && !on
  ? `✓ Undone. ${name(item)} no longer shows as New.`
  : `✓ Undone. ${name(item)} ${shows(key, on)} again.`;

export default function ItemList({ data, deleteArtwork, patchArtwork, onEdit }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [asking, setAsking] = useState(null); // the piece being asked about: "Delete …?"
  // What the last choice did, said under its piece: { id, kind: "saving"|"saved"|"undone"|"failed",
  // text, undo: the choice that takes it back, retry: the choice to try again }.
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState({}); // pieces whose choice is being saved: { [id]: true }
  const inFlight = useRef(new Set());   // the same, at once: a double tap saves once
  // A deleted piece's photo the shop could not remove from storage: said above the list, in words, until the
  // next delete. (adminDb answers { error }, it never throws, so a refused removal used to pass unseen.)
  const [photoLeft, setPhotoLeft] = useState("");
  const PER_PAGE = 15;

  // Asked on the piece itself (AskRow). The piece first, its photo after: a delete that fails leaves
  // the shop showing the piece, so it must still have its picture.
  const handleDelete = async id => {
    const item = data.items.find(i => i.id === id);
    setPhotoLeft("");
    await deleteArtwork(id);
    setAsking(null);
    setNote(n => (n?.id === id ? null : n));
    if (item?.image && supabase) {
      const storageBase = `${SUPABASE_URL}/storage/v1/object/public/artworks/`;
      if (item.image.startsWith(storageBase)) {
        const path = item.image.slice(storageBase.length).split("?")[0];
        const gone = await supabase.storage.from("artworks").remove([path]).catch(e => ({ error: e }));
        // Her sign-in ended between the two (adminDb: signedOut): said as that, never as a broken store.
        if (gone?.error) setPhotoLeft(gone.error.signedOut
          ? `${name(item)} was deleted, but its photo was not removed from storage: your Admin sign-in has ended. It no longer shows in the shop and nothing else is needed. The file is still in the artworks bucket in Supabase Storage, and can be removed there.`
          : `${name(item)} was deleted, but its photo could not be removed from storage. It no longer shows in the shop and nothing else is needed. The file is still in the artworks bucket in Supabase Storage, and can be removed there.`);
      }
    }
  };
  // A choice picked (or taken back with Undo): saved at once, then said on the piece. The choice shows
  // what the shop has, so it moves only once the shop has saved it; if it couldn't, it stays and says so.
  const choose = async (item, key, on, undoing = false) => {
    if (inFlight.current.has(item.id)) return;
    // Already so: nothing to save. Undo on a piece already put back (say, from its edit form) says so.
    if (!!item[key] === on) { if (undoing) setNote({ id: item.id, kind: "undone", text: undoneWords(item, key, on) }); return; }
    inFlight.current.add(item.id);
    setBusy(b => ({ ...b, [item.id]: true }));
    setNote({ id: item.id, kind: "saving", text: "Saving…" });
    try {
      await patchArtwork(item.id, { [key]: on });
      setNote(undoing
        ? { id: item.id, kind: "undone", text: undoneWords(item, key, on) }
        : { id: item.id, kind: "saved", text: savedWords(item, key, on), undo: { key, on: !on } });
    } catch (e) {
      setNote({ id: item.id, kind: "failed", retry: { key, on, undoing },
        text: `That wasn't saved (${e?.message || "unknown error"}). ${name(item)} still ${shows(key, !on)}. Please try again.` });
    } finally {
      inFlight.current.delete(item.id);
      setBusy(b => { const next = { ...b }; delete next[item.id]; return next; });
    }
  };
  const again = (id, { key, on, undoing }) => { const item = data.items.find(i => i.id === id); if (item) choose(item, key, on, undoing); };

  const photoNote = photoLeft && <p className="admin-ask-err" role="alert" style={{ margin:"0 0 14px" }}>{photoLeft}</p>;
  if (!data.items.length) return <>{photoNote}<p style={{ color:"var(--muted)" }}>No artworks yet. Add your first piece.</p></>;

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
      {photoNote}
      <div style={{ display:"flex", gap:8, marginBottom:14, alignItems:"center" }}>
        <input
          type="search"
          placeholder="Search by title or category…"
          value={search}
          onChange={e => handleSearch(e.target.value)}
          style={{ flex:1, minWidth:0, border:"1px solid var(--border)", padding:"7px 11px" }}
        />
        {search && <button className="btn-s" onClick={() => handleSearch("")}>Clear</button>}
        <span style={{ color:"var(--muted)", whiteSpace:"nowrap" }}>{filtered.length} result{filtered.length!==1?"s":""}</span>
      </div>
      {paged.map(item => { const saving = !!busy[item.id]; const mine = note?.id === item.id ? note : null; return (
        <div key={item.id} id={`art-${item.id}`} className="admin-item">
          <Pic src={item.image} w={320} alt={item.title} />
          <div style={{ flex:1 }}>
            <div className="ai-title">{item.title}</div>
            <div className="ai-meta">{item.category}{item.price?` · $${item.price}`:""}{item.salePrice?` · SALE $${item.salePrice}`:""}{item.medium?` · ${item.medium}`:""}{item.dimensions?` · ${item.dimensions}`:""}{item.isNew?" · NEW":""}{item.isSold?" · SOLD":""}{item.isChildren?" · ❤️ Children":""}</div>
            {!item.price && !item.isSold && (
              <div style={{ marginTop:7, background:"#fff", border:"1px solid #e8c840", borderLeft:"3px solid #e8b800", borderRadius:4, padding:"7px 11px", fontFamily:"'DM Sans',sans-serif" }}>
                <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:3 }}>
                  <span>⚠</span>
                  <span style={{ fontWeight:600, color:"#6b4c00", letterSpacing:".02em" }}>Missing Price — Not listed on Instagram Shopping</span>
                </div>
                <div style={{ color:"#8a6a20", lineHeight:1.6 }}>
                  Meta requires a price for every product in the catalog. Without it, this piece is excluded from the Instagram Shopping feed and cannot be tagged in posts or discovered through the Shop tab. Add a price to make it shoppable.
                </div>
              </div>
            )}
            <TellCollectors item={item} />
          </div>
          <div className="ai-btns" style={{ flexDirection:"column", alignItems:"flex-end" }}>
            {/* In the shop: two words, the true one filled in, with a ✓ (not only a colour). */}
            <div className="art-status" role="radiogroup" aria-label={`${name(item)} in the shop`}>
              {[[false, "Available"], [true, "Sold"]].map(([on, word]) => { const picked = !!item.isSold === on; return (
                <button key={word} type="button" role="radio" aria-checked={picked} className={`art-choice${picked ? " is-picked" : ""}`}
                  disabled={saving} onClick={() => choose(item, "isSold", on)}>{picked ? `✓ ${word}` : word}</button>
              ); })}
            </div>
            <div className="art-acts">
              <label className="art-new"><input type="checkbox" checked={!!item.isNew} disabled={saving} onChange={() => choose(item, "isNew", !item.isNew)} /> New</label>
              <button className="btn-s" onClick={() => onEdit(item)}>Edit</button>
              <button className="btn-d" onClick={() => setAsking(item.id)}>Delete</button>
            </div>
          </div>
          {(asking === item.id || mine) && (
            <div className="admin-item-ask">
              {asking === item.id && <AskRow question={`Delete “${item.title}” from the shop? This can't be undone.`} yes="Delete" onYes={() => handleDelete(item.id)} onNo={() => setAsking(null)} />}
              {mine?.kind === "failed" && (
                <div className="art-note is-failed">
                  <p className="admin-ask-err" role="alert">{mine.text}</p>
                  <button type="button" className="art-undo" onClick={() => again(item.id, mine.retry)}>Try again</button>
                </div>
              )}
              {mine && mine.kind !== "failed" && (
                <div className="art-note">
                  <p role="status">{mine.text}</p>
                  {mine.undo && <button type="button" className="art-undo" disabled={saving} onClick={() => choose(item, mine.undo.key, mine.undo.on, true)}>Undo</button>}
                </div>
              )}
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
