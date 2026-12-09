import { useState, useEffect, useRef } from "react";
import { adminDb as supabase } from "../lib/adminDb";
import { mouseHover } from "../utils/hover";
import Pic from "../components/Pic";
import { useOnce } from "../lib/useOnce";
import { priceProblem } from "../lib/salePrice";

// Admin -> Artworks, the Add / Edit form (DEMAS 1579, for Aliana: "it doesn't have 'save' button ...
// 'feels' odd"; Andy: "dig deeper, make it more intuitive"). Typing waits for a Save button, and the
// form always says, AT that button, where things stand: "No changes yet" (Save changes greyed), "You have
// changes that are not saved yet" (Save changes ready, Discard changes beside it), "Saving…", "✓ Saved"
// (and the piece stays open, so she sees it), or what went wrong. The bar sticks to the bottom of the
// screen, so on a phone the button and its words are always where she is, never above, off the screen.
// Leaving with changes not saved (another tab, another piece, back to the site) asks first, in the page
// itself, never one of the browser's pop-ups: Save and go, Go without saving, or Stay here.
// What it saves is the piece AS THE SHOP HAS IT NOW plus only what she changed here, so a Sold or New
// picked on the list while the piece is open is never put back by saving the form.
// onUnsaved(n): 1 while something here is not saved, else 0 (AdminPanel asks before leaving).
// leaving: someone wants to go while it is not saved; onGo() lets them, onStay() keeps her here.
const photosOf = (p) => (p.images?.length ? p.images : (p.image ? [p.image] : []));
// Where a new photo is kept in the shop's storage: "<category>/<title>-<time>.<ext>".
const photoPath = (file, form) => {
  const ext = (file.name.split(".").pop()||"jpg").toLowerCase().replace("jpeg","jpg");
  const titleSlug = (form.title||"art").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,40);
  const catSlug  = (form.category||"general").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,20);
  return `${catSlug}/${titleSlug}-${Date.now()}.${ext}`;
};
// Two values the same for the form ("950" typed is 950 saved; an unticked box is no box).
const norm = (v) => (Array.isArray(v) ? JSON.stringify(v) : v == null || v === false ? "" : String(v));
// The Category menu's "＋ New Category…" while it is picked: never a category (12-08: a piece was saved
// with "__new__" as its category, so nothing in the shop's menu found it). Save waits until it is added.
const NEW_CAT = "__new__";
const NEW_CAT_FIRST = "Finish the new category first: type its name and press Add, or pick one from the Category list.";

export default function ItemForm({ data, updateData, addArtwork, editArtwork, editItem, setEditItem, onUnsaved, leaving, onGo, onStay }) {
  const blank = { title:"", description:"", medium:"", dimensions:"", category:data.categories[0]||"", price:"", salePrice:"", images:[], image:"", isNew:false, isSold:false, isChildren:false, isCollectorsOnly:false, isEarlyAccess:false, stripeLink:"" };
  // The piece as the shop has it now (a choice saved on the list meanwhile is in it), or a new one.
  const stored = editItem ? (data.items?.find(i => i.id === editItem.id) || editItem) : null;
  const base = stored ? { ...stored, images: photosOf(stored) } : blank;
  const id = editItem ? editItem.id : null;
  // For the piece open (`for`): only what she changed here (edits), what the Save bar says after
  // something (said: { kind, title? }), and what Discard threw away, for its Undo (thrown). Another
  // piece opened (or none) starts clean.
  const CLEAN = { edits: {}, said: null, thrown: null };
  const [st, setSt] = useState({ for: id, ...CLEAN });
  const cur = st.for === id ? st : { for: id, ...CLEAN };
  const put = (fn) => setSt(s => { const c = s.for === id ? s : { for: id, ...CLEAN }; return { ...c, ...fn(c) }; });
  const [saving, setSaving] = useState(false);
  const mine = cur.edits, note = cur.said, thrown = cur.thrown;
  const form = { ...base, ...mine };
  const dirty = Object.keys(mine).some(k => norm(mine[k]) !== norm(base[k]));
  const [uploading, setUploading] = useState(false);
  const once = useOnce();
  const [newCatInput, setNewCatInput] = useState("");
  const [previewImg, setPreviewImg] = useState(null);
  const multiFileRef = useRef();
  const topRef = useRef(null);
  const barRef = useRef(null);

  useEffect(() => { onUnsaved?.(dirty ? 1 : 0); }, [dirty, onUnsaved]);
  // Gone from the screen: nothing of it is left unsaved.
  useEffect(() => () => onUnsaved?.(0), [onUnsaved]);
  // Edit pressed on a piece: the form opens on it, where she can see it (on a phone the form sits above
  // the list, so it would otherwise fill in out of sight).
  useEffect(() => { if (id != null) { topRef.current?.scrollIntoView?.({ block:"start", behavior:"smooth" }); topRef.current?.focus?.({ preventScroll:true }); } }, [id]);

  // Every change she makes. What the bar said before is over.
  const change = (fn) => put(c => ({ edits: fn({ ...base, ...c.edits }, c.edits), said: null, thrown: null }));
  const f = (k,v) => change((_, e) => ({ ...e, [k]:v }));
  const setPhotos = (fn) => change((all, e) => { const imgs = fn(all.images); return { ...e, images: imgs }; });

  const handleAddPhoto = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    e.target.value = "";
    if (!supabase) {
      const url = URL.createObjectURL(file);
      setPhotos(imgs => [...imgs, url]);
      return;
    }
    setUploading(true);
    try {
      const path = photoPath(file, form);
      const { error } = await supabase.storage.from("artworks").upload(path, file, { upsert:false });
      if (error) throw error;
      const { data: { publicUrl } } = supabase.storage.from("artworks").getPublicUrl(path);
      setPhotos(imgs => [...imgs, publicUrl]);
    } catch(err) {
      console.error("Photo upload:", err); put(() => ({ said: { kind: err?.signedOut ? "upload-signed-out" : "upload-error" } }));
    }
    setUploading(false);
  };

  const handleRemovePhoto = (idx) => setPhotos(imgs => imgs.filter((_, i) => i !== idx));

  // Saved is said only when it was; if not, everything typed stays in the form. true when it was saved.
  const save = () => once(async () => {
    if (!form.title || form.images.length === 0) { put(() => ({ said: { kind:"warn" } })); return false; }
    if (priceProblem(form) || form.category === NEW_CAT) return false; // its words are already showing, at the button
    setSaving(true); put(() => ({ said: null }));
    const entry = { ...form, image: form.images[0]||"", images: form.images, id: editItem ? editItem.id : Date.now().toString() };
    try {
      if (editItem) { await editArtwork(editItem.id, entry); }
      else { await addArtwork(entry); }
    } catch (e) { console.error("Artwork save:", e); setSaving(false); put(() => ({ said: { kind: e?.signedOut ? "signed-out" : "save-error" } })); return false; }
    // An edit stays open, showing what is saved now; a new piece leaves the form empty for the next.
    setSaving(false);
    put(() => ({ edits: {}, thrown: null, said: editItem ? { kind:"saved" } : { kind:"added", title: entry.title } }));
    return true;
  });
  const discard = () => put(c => ({ thrown: c.edits, edits: {}, said: { kind:"thrown" } }));
  const undoDiscard = () => put(c => ({ edits: c.thrown || {}, thrown: null, said: null }));
  // Close: back to the piece in the list, where she pressed Edit.
  const close = () => {
    setEditItem(null);
    if (typeof document !== "undefined") document.getElementById(`art-${id}`)?.scrollIntoView?.({ block:"center", behavior:"smooth" });
  };
  // "Stay here" (or a save that didn't work): back to the Save bar, where its words say why.
  const stay = () => { onStay?.(); barRef.current?.scrollIntoView?.({ block:"end", behavior:"smooth" }); };
  const saveAndGo = async () => { if (await save()) onGo?.(); else stay(); };

  // "＋ New Category…" saves the shop's list at once; chosen only once it is saved, and only then in the
  // menu (App.jsx updateData changes the list after the shop has saved it, never before).
  const addCategory = async () => {
    const cat = newCatInput.trim();
    if (!cat || cat === NEW_CAT || data.categories.includes(cat)) return;
    try { await updateData({ categories: [...data.categories, cat] }); }
    catch (e) { console.error("New category:", e); put(() => ({ said: { kind: e?.signedOut ? "cat-signed-out" : "cat-error" } })); return; }
    f("category", cat); setNewCatInput("");
  };

  const title = form.title || stored?.title;
  // The Save bar: its words, and its two buttons, for where things stand.
  const kind = saving ? "saving" : note?.kind;
  const words = {
    saving: "Saving…",
    warn: "⚠ Title and at least one photo are required.",
    "save-error": "⚠ That wasn't saved. Everything you typed is still here: please try again.",
    "signed-out": `⚠ That wasn't saved: your Admin sign-in has ended. Sign in again in the box on the screen, then press ${editItem ? "Save changes" : "Add to Gallery"}. Everything you typed is still here.`,
    saved: "✓ Saved. The shop shows these changes now.",
    added: `✓ Added “${note?.title || "Untitled"}” to the shop.`,
    thrown: "Your changes were thrown away.",
  }[kind] || (dirty ? (editItem ? "You have changes that are not saved yet." : "This piece is not in the shop yet.")
    : editItem ? "No changes yet." : "A new piece needs a title and at least one photo.");
  // The prices must follow the shop's one rule (src/lib/salePrice.js): the sale price above 0 and lower than the price.
  const problem = priceProblem(form);
  // What keeps Save from working, said at the button: the price rule, or a new category not added yet.
  const stop = problem || (form.category === NEW_CAT ? NEW_CAT_FIRST : "");
  const trouble = kind === "warn" || kind === "save-error" || kind === "signed-out" || !!stop;
  const plain = !stop && dirty && !["saving", "warn", "save-error", "signed-out", "saved", "added", "thrown"].includes(kind); // "not saved yet"
  const quiet = !editItem && !dirty && !kind; // an empty Add form: its bar waits at its end, not on the screen
  const mainWord = saving ? "Saving…" : !editItem ? "Add to Gallery" : kind === "saved" && !dirty ? "✓ Saved" : "Save changes";

  return (
    <div>
      <h2 ref={topRef} tabIndex={-1} className="art-form-head">{editItem ? `Editing “${stored?.title || "Untitled"}”` : "Add Artwork"}</h2>

      {previewImg && (
        <div className="lock-scroll" onClick={() => setPreviewImg(null)} style={{
          position:"fixed",inset:0,background:"rgba(0,0,0,.82)",zIndex:9999,
          display:"flex",alignItems:"center",justifyContent:"center",cursor:"zoom-out"
        }}>
          <Pic src={previewImg} w={1600} alt="Preview" style={{maxWidth:"90vw",maxHeight:"90vh",objectFit:"contain",border:"2px solid var(--gold)",boxShadow:"0 8px 48px rgba(0,0,0,.6)"}} />
          <button onClick={() => setPreviewImg(null)} aria-label="Close preview" style={{
            position:"fixed",top:24,right:24,background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",
            color:"#fff",width:44,height:44,borderRadius:"50%",cursor:"pointer",fontSize:16,
            display:"flex",alignItems:"center",justifyContent:"center"
          }}>✕</button>
        </div>
      )}

      <div style={{marginBottom:16}}>
        <label style={{display:"block",letterSpacing:".1em",textTransform:"uppercase",color:"var(--muted)",marginBottom:8}}>
          Photos <span style={{fontWeight:300,textTransform:"none",letterSpacing:0}}>(click to preview)</span>
        </label>
        <div style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"flex-start"}}>
          {form.images.map((url, i) => (
            <div key={i} className="photo-tile" style={{position:"relative",width:220,height:220,flexShrink:0,cursor:"zoom-in"}} onClick={() => setPreviewImg(url)}>
              <Pic src={url} w={640} style={{width:"100%",height:"100%",objectFit:"contain",background:"#f4f4f4",border:"2px solid var(--border)",display:"block",transition:"border-color .2s"}}
                {...mouseHover({ borderColor:"var(--gold)" }, { borderColor:"var(--border)" })}
                alt={`photo ${i+1}`} />
              <button className="photo-remove" aria-label="Remove photo" onClick={e => { e.stopPropagation(); handleRemovePhoto(i); }} style={{
                position:"absolute",top:-8,right:-8,width:24,height:24,borderRadius:"50%",
                background:"#c0392b",color:"#fff",border:"2px solid #fff",cursor:"pointer",
                lineHeight:1,display:"flex",alignItems:"center",justifyContent:"center",padding:0,zIndex:2
              }}>✕</button>
              {i===0 && <div style={{position:"absolute",bottom:0,left:0,right:0,background:"rgba(0,0,0,.55)",color:"#fff",fontSize:16,textAlign:"center",letterSpacing:".08em",padding:"3px 0",pointerEvents:"none"}}>MAIN</div>}
              <div style={{position:"absolute",inset:0,background:"rgba(0,0,0,0)",display:"flex",alignItems:"center",justifyContent:"center",transition:"background .2s",pointerEvents:"none"}}
                className="img-hover-overlay">
                <span style={{color:"#fff",letterSpacing:".1em",opacity:0,transition:"opacity .2s"}}>🔍 Preview</span>
              </div>
            </div>
          ))}
          {form.images.length < 6 && (
            <button className="photo-add" onClick={() => multiFileRef.current.click()} disabled={uploading} style={{
              width:220,height:220,border:"2px dashed var(--border)",background:"none",
              cursor:uploading?"not-allowed":"pointer",color:"var(--muted)",fontSize:36,
              display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
              flexShrink:0,gap:8,transition:"border-color .2s"
            }}
              {...mouseHover({ borderColor:"var(--gold)" }, { borderColor:"var(--border)" })}
            >
              {uploading ? <span style={{fontSize:28}}>⏳</span> : <>
                <span style={{fontSize:36,lineHeight:1}}>+</span>
                <span style={{letterSpacing:".1em",textTransform:"uppercase"}}>Add Photo</span>
              </>}
            </button>
          )}
        </div>
        {uploading && <p style={{color:"var(--muted)",marginTop:8}}>Uploading photo…</p>}
        {note?.kind === "upload-error" && <div className="warn-msg" role="alert" style={{marginTop:8}}>⚠ Upload failed. Check that the &quot;artworks&quot; bucket is public in Supabase Storage.</div>}
        {note?.kind === "upload-signed-out" && <div className="warn-msg" role="alert" style={{marginTop:8}}>⚠ The photo wasn&apos;t added: your Admin sign-in has ended. Sign in again in the box on the screen, then add the photo again.</div>}
        {form.images.length > 1 && <p style={{color:"var(--muted)",marginTop:8}}>First photo is the main gallery image. Remove and re-add to change order.</p>}
        <input ref={multiFileRef} type="file" accept="image/*" style={{display:"none"}} onChange={handleAddPhoto} />
      </div>

      <div className="fld"><label>Title *</label><input value={form.title} onChange={e=>f("title",e.target.value)} placeholder="e.g. Lady in Blue" /></div>
      <div className="fld"><label>Category</label>
        <select value={form.category}
          onChange={e => { if (e.target.value === NEW_CAT) { f("category",NEW_CAT); setNewCatInput(""); } else f("category", e.target.value); }}>
          {data.categories.map(c => <option key={c} value={c}>{c}</option>)}
          <option value={NEW_CAT}>＋ New Category…</option>
        </select>
        {form.category === NEW_CAT && (
          <div style={{display:"flex",gap:8,marginTop:8}}>
            <input value={newCatInput} onChange={e=>setNewCatInput(e.target.value)}
              placeholder="Category name…" autoFocus
              onKeyDown={e => {
                if (e.key === "Enter") {
                  addCategory();
                }
              }}
              style={{flex:1,border:"1px solid var(--border)",padding:"8px 12px"}} />
            <button className="btn-p" style={{padding:"8px 16px",flexShrink:0}} onClick={() => {
              addCategory();
            }}>Add</button>
          </div>
        )}
        {note?.kind === "cat-error" && <p className="admin-ask-err" role="alert" style={{marginTop:8}}>⚠ The new category wasn&apos;t saved. Please try again.</p>}
        {note?.kind === "cat-signed-out" && <p className="admin-ask-err" role="alert" style={{marginTop:8}}>⚠ The new category wasn&apos;t saved: your Admin sign-in has ended. Sign in again in the box on the screen, then press Add.</p>}
      </div>
      <div className="fld"><label>Description</label><textarea value={form.description} onChange={e=>f("description",e.target.value)} placeholder="About this piece…" /></div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
        <div className="fld"><label>Medium</label><input value={form.medium||""} onChange={e=>f("medium",e.target.value)} placeholder="Oil on canvas" /></div>
        <div className="fld"><label>Dimensions</label><input value={form.dimensions||""} onChange={e=>f("dimensions",e.target.value)} placeholder="24 × 36 in." /></div>
      </div>
      <div className="fld"><label>Price (USD)</label><input type="number" value={form.price} onChange={e=>f("price",e.target.value)} placeholder="350" /></div>
      <div className="fld"><label>Sale Price (USD — leave blank if not on sale)</label><input type="number" value={form.salePrice||""} onChange={e=>f("salePrice",e.target.value)} placeholder="250" aria-invalid={!!problem} aria-describedby={problem ? "art-price-problem" : undefined} />
        {problem && <p id="art-price-problem" className="admin-ask-err" role="alert" style={{marginTop:6}}>⚠ {problem}</p>}
      </div>
      <div className="fld" style={{display:"flex",alignItems:"center",gap:10}}>
        <input type="checkbox" id="isNew" checked={!!form.isNew} onChange={e=>f("isNew",e.target.checked)} style={{width:"auto"}} />
        <label htmlFor="isNew" style={{textTransform:"none",letterSpacing:0}}>Mark as New Collection</label>
      </div>
      <div className="fld" style={{display:"flex",alignItems:"center",gap:10}}>
        <input type="checkbox" id="isSold" checked={!!form.isSold} onChange={e=>f("isSold",e.target.checked)} style={{width:"auto"}} />
        <label htmlFor="isSold" style={{textTransform:"none",letterSpacing:0,color:"#c0392b"}}>Mark as Sold (shows "Sold Out" badge — stays visible until deleted)</label>
      </div>
      <div className="fld" style={{display:"flex",alignItems:"center",gap:10}}>
        <input type="checkbox" id="isChildren" checked={!!form.isChildren} onChange={e=>f("isChildren",e.target.checked)} style={{width:"auto"}} />
        <label htmlFor="isChildren" style={{textTransform:"none",letterSpacing:0,color:"#e74c3c"}}>❤️ Children Benefit piece (shows heart badge in catalog)</label>
      </div>
      <div style={{borderTop:"1px solid var(--border)",margin:"12px 0 12px",paddingTop:12}}>
        <p style={{letterSpacing:".1em",textTransform:"uppercase",color:"var(--muted)",marginBottom:10}}>🔑 Exclusive Collectors Room</p>
        <div className="fld" style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
          <input type="checkbox" id="isCollectorsOnly" checked={!!form.isCollectorsOnly} onChange={e=>f("isCollectorsOnly",e.target.checked)} style={{width:"auto",accentColor:"#b8923f"}} />
          <label htmlFor="isCollectorsOnly" style={{textTransform:"none",letterSpacing:0,color:"#b8923f",fontWeight:500}}>Private Collectors Room only (hidden from public)</label>
        </div>
        <div className="fld" style={{display:"flex",alignItems:"center",gap:10}}>
          <input type="checkbox" id="isEarlyAccess" checked={!!form.isEarlyAccess} onChange={e=>f("isEarlyAccess",e.target.checked)} style={{width:"auto",accentColor:"#b8923f"}} />
          <label htmlFor="isEarlyAccess" style={{textTransform:"none",letterSpacing:0,color:"#b8923f"}}>Early Access — show to collectors before public release</label>
        </div>
      </div>
      <div className="fld"><label>Stripe Link (optional)</label><input value={form.stripeLink} onChange={e=>f("stripeLink",e.target.value)} placeholder="https://buy.stripe.com/…" /></div>

      {/* The Save bar: where things stand, said at the button. */}
      <div ref={barRef} className={`art-save${plain ? " is-dirty" : ""}${trouble ? " is-trouble" : ""}${quiet ? " is-quiet" : ""}`}>
        <p className={trouble ? "admin-ask-err" : "art-save-words"} role={trouble ? "alert" : "status"}>{stop ? `⚠ ${stop}` : words}</p>
        <div className="art-save-btns">
          <button className="btn-p" onClick={save} disabled={saving || !dirty || !!stop}>{mainWord}</button>
          {kind === "thrown" && thrown && <button type="button" className="art-undo" onClick={undoDiscard}>Undo</button>}
          {dirty
            ? <button type="button" className="art-btn-plain" onClick={discard} disabled={saving}>{editItem ? "Discard changes" : "Discard"}</button>
            : editItem && <button type="button" className="art-btn-plain" onClick={close} disabled={saving}>Close</button>}
        </div>
      </div>

      {leaving && (
        <div className="art-leave-bg">
          <div className="art-leave" role="alertdialog" aria-modal="true" aria-labelledby="art-leave-q" onKeyDown={e => { if (e.key === "Escape") stay(); }}>
            <p id="art-leave-q" className="art-leave-q">{editItem ? `Your changes to “${stored?.title || title || "Untitled"}” are not saved yet.` : `Your new piece${title ? ` “${title}”` : ""} is not added yet.`}</p>
            <p className="art-leave-sub">{editItem ? "If you go without saving, they are lost." : "If you go without adding it, what you typed is lost."}</p>
            <div className="art-leave-btns">
              <button type="button" className="btn-p" autoFocus onClick={saveAndGo} disabled={saving}>{saving ? "Saving…" : editItem ? "Save and go" : "Add it and go"}</button>
              <button type="button" className="art-btn-plain" onClick={() => onGo?.()} disabled={saving}>{editItem ? "Go without saving" : "Go without adding"}</button>
              <button type="button" className="art-btn-plain" onClick={stay} disabled={saving}>Stay here</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
