import { useState, useEffect, useRef } from "react";
import { adminDb as supabase } from "../lib/adminDb";
import { mouseHover } from "../utils/hover";
import Pic from "../components/Pic";
import { useOnce } from "../lib/useOnce";
import { ART_SAVING } from "../lib/artSaving";
// saving: how Artworks saves (src/lib/artSaving.js); in "button" (a) an edit's button says "Save changes".
// onUnsaved(n): 1 while the form has something typed that is not saved, else 0.
export default function ItemForm({ data, updateData, addArtwork, editArtwork, editItem, setEditItem, saving = ART_SAVING, onUnsaved }) {
  const blank = { title:"", description:"", medium:"", dimensions:"", category:data.categories[0]||"", price:"", salePrice:"", images:[], image:"", isNew:false, isSold:false, isChildren:false, isCollectorsOnly:false, isEarlyAccess:false, stripeLink:"" };
  const [form, setForm] = useState(blank);
  const [opened, setOpened] = useState(blank); // the form as it opened, to tell what is not saved
  const [status, setStatus] = useState("");
  const [uploading, setUploading] = useState(false);
  const once = useOnce();
  const [newCatInput, setNewCatInput] = useState("");
  const [previewImg, setPreviewImg] = useState(null);
  const multiFileRef = useRef();

  useEffect(() => {
    if (editItem) {
      const imgs = editItem.images?.length ? editItem.images : (editItem.image ? [editItem.image] : []);
      setForm({ ...editItem, images: imgs }); setOpened({ ...editItem, images: imgs });
    } else {
      setForm(blank); setOpened(blank);
    }
  }, [editItem]);
  const dirty = JSON.stringify(form) !== JSON.stringify(opened);
  useEffect(() => { onUnsaved?.(dirty ? 1 : 0); }, [dirty, onUnsaved]);
  // Gone from the screen: nothing of it is left unsaved.
  useEffect(() => () => onUnsaved?.(0), [onUnsaved]);

  const handleAddPhoto = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    e.target.value = "";
    if (!supabase) {
      const url = URL.createObjectURL(file);
      setForm(fm => { const imgs = [...fm.images, url]; return { ...fm, images: imgs, image: imgs[0] }; });
      return;
    }
    setUploading(true);
    try {
      const ext = (file.name.split(".").pop()||"jpg").toLowerCase().replace("jpeg","jpg");
      const titleSlug = (form.title||"art").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,40);
      const catSlug  = (form.category||"general").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,20);
      const path = `${catSlug}/${titleSlug}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("artworks").upload(path, file, { upsert:false });
      if (error) throw error;
      const { data: { publicUrl } } = supabase.storage.from("artworks").getPublicUrl(path);
      setForm(fm => { const imgs = [...fm.images, publicUrl]; return { ...fm, images: imgs, image: imgs[0] }; });
    } catch(err) {
      console.error("Photo upload:", err); setStatus("upload-error");
    }
    setUploading(false);
  };

  const handleRemovePhoto = (idx) => {
    setForm(fm => {
      const imgs = fm.images.filter((_, i) => i !== idx);
      return { ...fm, images: imgs, image: imgs[0]||"" };
    });
  };

  const handleSave = () => once(async () => {
    if (!form.title || form.images.length === 0) { setStatus("warn"); return; }
    setStatus("saving");
    const entry = { ...form, image: form.images[0]||"", images: form.images, id: editItem ? editItem.id : Date.now().toString() };
    // Saved is said only when it was; if not, everything typed stays in the form.
    try {
      if (editItem) { await editArtwork(editItem.id, entry); }
      else { await addArtwork(entry); }
    } catch (e) { console.error("Artwork save:", e); setStatus("save-error"); return; }
    // Said for what was done: once the form is cleared it is no longer an edit, so "Updated" is decided
    // here (it used to say "Added to gallery!" after an Update).
    const done = editItem ? "updated" : "added";
    setForm(blank); setOpened(blank); setEditItem(null);
    setStatus(done); setTimeout(() => setStatus(""), 3000);
  });

  const f = (k,v) => setForm(fm => ({ ...fm,[k]:v }));
  // "＋ New Category…" saves the shop's list at once; chosen only once it is saved.
  const addCategory = async () => {
    const cat = newCatInput.trim();
    if (!cat || data.categories.includes(cat)) return;
    try { await updateData({ categories: [...data.categories, cat] }); }
    catch (e) { console.error("New category:", e); setStatus("cat-error"); return; }
    f("category", cat); setNewCatInput("");
  };

  return (
    <div>
      <h2>{editItem ? "Edit Artwork" : "Add Artwork"}</h2>
      {status==="updated"      && <div className="ok-msg" role="status">✓ Updated!</div>}
      {status==="added"        && <div className="ok-msg" role="status">✓ Added to gallery!</div>}
      {status==="cat-error"    && <p className="admin-ask-err" role="alert" style={{marginBottom:12}}>⚠ The new category wasn&apos;t saved. Please try again.</p>}
      {status==="warn"         && <div className="warn-msg">⚠ Title and at least one photo are required.</div>}
      {status==="saving"       && <div className="warn-msg" style={{background:"#f0f8ff",borderColor:"#b0d4f0",color:"#1a4a7a"}}>Saving…</div>}
      {status==="save-error"   && <div className="warn-msg" role="alert">⚠ That wasn&apos;t saved. Everything you typed is still here: please try again.</div>}
      {status==="upload-error" && <div className="warn-msg">⚠ Upload failed. Check that the "artworks" bucket is public in Supabase Storage.</div>}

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
        {form.images.length > 1 && <p style={{color:"var(--muted)",marginTop:8}}>First photo is the main gallery image. Remove and re-add to change order.</p>}
        <input ref={multiFileRef} type="file" accept="image/*" style={{display:"none"}} onChange={handleAddPhoto} />
      </div>

      <div className="fld"><label>Title *</label><input value={form.title} onChange={e=>f("title",e.target.value)} placeholder="e.g. Lady in Blue" /></div>
      <div className="fld"><label>Category</label>
        <select value={form.category === "__new__" ? "__new__" : form.category}
          onChange={e => { if (e.target.value === "__new__") { f("category","__new__"); setNewCatInput(""); } else f("category", e.target.value); }}>
          {data.categories.map(c => <option key={c} value={c}>{c}</option>)}
          <option value="__new__">＋ New Category…</option>
        </select>
        {form.category === "__new__" && (
          <div style={{display:"flex",gap:8,marginTop:8}}>
            <input value={newCatInput} onChange={e=>setNewCatInput(e.target.value)}
              placeholder="Category name…" autoFocus
              onKeyDown={e => {
                if (e.key === "Enter") {
                  addCategory();
                }
              }}
              style={{flex:1,border:"1px solid var(--border)",padding:"8px 12px",outline:"none"}} />
            <button className="btn-p" style={{padding:"8px 16px",flexShrink:0}} onClick={() => {
              addCategory();
            }}>Add</button>
          </div>
        )}
      </div>
      <div className="fld"><label>Description</label><textarea value={form.description} onChange={e=>f("description",e.target.value)} placeholder="About this piece…" /></div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
        <div className="fld"><label>Medium</label><input value={form.medium||""} onChange={e=>f("medium",e.target.value)} placeholder="Oil on canvas" /></div>
        <div className="fld"><label>Dimensions</label><input value={form.dimensions||""} onChange={e=>f("dimensions",e.target.value)} placeholder="24 × 36 in." /></div>
      </div>
      <div className="fld"><label>Price (USD)</label><input type="number" value={form.price} onChange={e=>f("price",e.target.value)} placeholder="350" /></div>
      <div className="fld"><label>Sale Price (USD — leave blank if not on sale)</label><input type="number" value={form.salePrice||""} onChange={e=>f("salePrice",e.target.value)} placeholder="250" /></div>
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
      <div className="row-btns">
        <button className="btn-p" onClick={handleSave}>{editItem ? (saving === "button" ? "Save changes" : "Update") : "Add to Gallery"}</button>
        {editItem && <button className="btn-s" onClick={() => { setForm(blank); setEditItem(null); }}>Cancel</button>}
      </div>
    </div>
  );
}
