import { useState, useEffect, useRef } from "react";
import { adminDb as supabase } from "../lib/adminDb";
import Pic from "../components/Pic";
import { useOnce } from "../lib/useOnce";
import { priceProblem } from "../lib/salePrice";
import { NEW_CAT, categoryName, findCategory, changedFields, unsavedWords, listWords, stillNeeded, whyNot, notSavedWords, savedWords, shopLink, mainWords, whereItIs, SWITCHES } from "../lib/artForm";
import "./artForm.css";

// Admin -> Artworks, the Add / Edit form (DEMAS 1579, for Aliana: "it doesn't have 'save' button ...
// 'feels' odd"; Andy, 12-08: "Dig deeper! Make it enjoyable easy seamless and intuitive! The whole process,
// maybe a bit more compact, and when adding categories nice msgs and showing it's added").
// - ONE main button, in a bar stuck to the bottom of the screen, that says what it will do: "Add to
//   gallery" for a new piece, "Save changes" for an edit. Beside it, always, where things stand: "No changes
//   yet", "2 changes not saved yet · Title, Price", what still blocks it (and pressing it then goes to that
//   field), "Saving…", and after: "✓ Saved. “Wild hibiscus flower” is in Minis. See it in the shop ↗".
// - A new category is ADDED and PICKED in one step (Add, or Enter), and says so. A name typed and not added
//   yet is added by the main button, as part of the save: no separate step to forget. The same name in
//   another letter case is the category already there. One the shop refused is never shown as added.
// - Every failure says what happened, why (sign-in ended, no internet, the shop's own answer), and what to
//   do next; what she typed always stays.
// - Grouped and compact: photos (three across, whole pictures), title, category, price and sale price side
//   by side, medium and size side by side, description, the switches as one row of chips, the Stripe link.
// - Leaving with changes not saved asks first, in the page (never one of the browser's pop-ups): Save and
//   go, Go without saving, or Stay here.
// What it saves is the piece AS THE SHOP HAS IT NOW plus only what she changed here, so a Sold or New
// picked on the list while the piece is open is never put back by saving the form.
// onUnsaved(n): how many changes are not saved yet (a photo still uploading counts), 0 when none.
// leaving: someone wants to go while it is not saved; onGo() lets them, onStay() keeps her here.
const photosOf = (p) => (p.images?.length ? p.images : (p.image ? [p.image] : []));
// Where a new photo is kept in the shop's storage: "<category>/<title>-<time>.<ext>".
const photoPath = (file, form) => {
  const ext = (file.name.split(".").pop()||"jpg").toLowerCase().replace("jpeg","jpg");
  const titleSlug = (form.title||"art").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,40);
  const cat = form.category === NEW_CAT ? "" : form.category;
  const catSlug  = (cat||"general").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,20);
  return `${catSlug}/${titleSlug}-${Date.now()}.${ext}`;
};
const MAX_PHOTOS = 6;
const NAME_IT = "⚠ Type the new category's name (it is added when you save), or pick one from the Category list.";
const online = () => (typeof navigator === "undefined" ? true : navigator.onLine !== false);
// A box on the page, brought to her and put under her finger (after a save that something blocked).
const goTo = (id) => {
  if (typeof document === "undefined") return;
  const el = document.getElementById(id);
  el?.scrollIntoView?.({ block:"center", behavior:"smooth" });
  el?.focus?.({ preventScroll:true });
};

export default function ItemForm({ data, updateData, addArtwork, editArtwork, editItem, setEditItem, onUnsaved, leaving, onGo, onStay }) {
  const blank = { title:"", description:"", medium:"", dimensions:"", category:data.categories[0]||"", price:"", salePrice:"", images:[], image:"", isNew:false, isSold:false, isChildren:false, isCollectorsOnly:false, isEarlyAccess:false, stripeLink:"" };
  // The piece as the shop has it now (a choice saved on the list meanwhile is in it), or a new one.
  const stored = editItem ? (data.items?.find(i => i.id === editItem.id) || editItem) : null;
  const base = stored ? { ...stored, images: photosOf(stored) } : blank;
  const id = editItem ? editItem.id : null;
  const isNew = !editItem;
  // For the piece open (`for`): only what she changed here (edits), what the Save bar says after something
  // (said), what Discard threw away, for its Undo (thrown), and what the Category box says (cat). Another
  // piece opened (or none) starts clean.
  const CLEAN = { edits: {}, said: null, thrown: null, cat: null };
  const [st, setSt] = useState({ for: id, ...CLEAN });
  const cur = st.for === id ? st : { for: id, ...CLEAN };
  const put = (fn) => setSt(s => { const c = s.for === id ? s : { for: id, ...CLEAN }; return { ...c, ...fn(c) }; });
  const [saving, setSaving] = useState(false);
  const mine = cur.edits, note = cur.said, thrown = cur.thrown, catNote = cur.cat;
  const form = { ...base, ...mine };
  const changed = changedFields(base, mine);
  const dirty = changed.length > 0;
  // Photos on their way: [{ key, url (this phone's copy, shown at once), file, state: "up" | "failed", why }].
  const [sending, setSending] = useState([]);
  const uploading = sending.some(p => p.state === "up");
  const once = useOnce();
  const catOnce = useOnce();
  const [newCat, setNewCat] = useState("");
  const [addingCat, setAddingCat] = useState(false);
  const [previewImg, setPreviewImg] = useState(null);
  const multiFileRef = useRef();
  const topRef = useRef(null);
  const barRef = useRef(null);

  const unsaved = changed.length + (sending.length ? 1 : 0);
  useEffect(() => { onUnsaved?.(unsaved); }, [unsaved, onUnsaved]);
  // Gone from the screen: nothing of it is left unsaved.
  useEffect(() => () => onUnsaved?.(0), [onUnsaved]);
  // Edit pressed on a piece: the form opens on it, where she can see it (on a phone the form sits above
  // the list, so it would otherwise fill in out of sight).
  useEffect(() => { if (id != null) { topRef.current?.scrollIntoView?.({ block:"start", behavior:"smooth" }); topRef.current?.focus?.({ preventScroll:true }); } }, [id]);

  // Every change she makes. What the bar said before is over.
  const change = (fn) => put(c => ({ edits: fn({ ...base, ...c.edits }, c.edits), said: null, thrown: null }));
  const f = (k,v) => change((_, e) => ({ ...e, [k]:v }));
  const setPhotos = (fn) => change((all, e) => { const imgs = fn(all.images); return { ...e, images: imgs }; });

  // Photos: each one shows at once, from the phone, with "Uploading…" on it until the shop has it; one
  // that didn't upload says why and offers Try again. Several can be picked at once (up to 6 in all).
  const sendPhoto = async (job) => {
    setSending(s => s.map(p => p.key === job.key ? { ...p, state:"up", why:null } : p));
    try {
      const path = photoPath(job.file, form);
      const { error } = await supabase.storage.from("artworks").upload(path, job.file, { upsert:false });
      if (error) throw error;
      const { data: { publicUrl } } = supabase.storage.from("artworks").getPublicUrl(path);
      setPhotos(imgs => [...imgs, publicUrl]);
      setSending(s => s.filter(p => p.key !== job.key));
    } catch (err) {
      console.error("Photo upload:", err);
      const { why, next } = whyNot(err, { online: online(), press: "Try again on the photo" });
      setSending(s => s.map(p => p.key === job.key ? { ...p, state:"failed", why:`⚠ A photo didn't upload: ${why}. ${next}` } : p));
    }
  };
  const handleAddPhoto = async (e) => {
    const room = MAX_PHOTOS - form.images.length - sending.length;
    const files = [...(e.target.files || [])].slice(0, Math.max(0, room));
    e.target.value = "";
    if (!files.length) return;
    if (!supabase) { setPhotos(imgs => [...imgs, ...files.map(file => URL.createObjectURL(file))]); return; }
    const jobs = files.map((file, i) => ({ key:`${Date.now()}-${i}-${file.name}`, file, url: URL.createObjectURL(file), state:"up", why:null }));
    setSending(s => [...s, ...jobs]);
    for (const job of jobs) await sendPhoto(job);
  };
  const handleRemovePhoto = (idx) => setPhotos(imgs => imgs.filter((_, i) => i !== idx));
  const dropSending = (key) => setSending(s => s.filter(p => p.key !== key));
  // The first photo is the one the shop shows first. Any other can be made the first.
  const makeMain = (idx) => setPhotos(imgs => [imgs[idx], ...imgs.filter((_, i) => i !== idx)]);

  // The Category menu. "＋ New category…" opens a box for the name; Add (or Enter) saves it to the shop's
  // list and picks it, in one step, and says so. The menu shows it only once the shop has saved it
  // (App.jsx updateData). Returns { name } when a category is picked, else { err } (or {} when no name).
  const pickCategory = (v) => { if (v === NEW_CAT) setNewCat(""); f("category", v); put(() => ({ cat: null })); };
  const addCategory = async () => (await catOnce(async () => {
    const name = categoryName(newCat);
    if (!name || name === NEW_CAT) { put(() => ({ cat: { kind:"empty" } })); goTo("art-newcat"); return {}; }
    const have = findCategory(data.categories, name);
    if (have) { f("category", have); setNewCat(""); put(() => ({ cat: { kind:"have", name: have } })); return { name: have }; }
    setAddingCat(true); put(() => ({ cat: { kind:"adding", name } }));
    try { await updateData({ categories: [...data.categories, name] }); }
    catch (e) {
      console.error("New category:", e);
      const { why, next } = whyNot(e, { online: online(), press: "Add" });
      setAddingCat(false); put(() => ({ cat: { kind:"failed", name, words:`⚠ The new category wasn't saved: ${why}. ${next}` } })); goTo("art-newcat");
      return { err: e };
    }
    setAddingCat(false);
    f("category", name); setNewCat(""); put(() => ({ cat: { kind:"added", name } }));
    return { name };
  })) || { busy: true };

  // What keeps the piece from being saved, first in the form's own order: { words, field } or null.
  const problem = priceProblem(form);
  const badSale = !!problem && /^The sale price/.test(problem); // else it is the price's own box
  // "＋ New category…" picked and no name typed: nothing to save it in yet (never "__new__" itself).
  const catStop = form.category === NEW_CAT && !categoryName(newCat);
  const blocker = (p) => {
    if (sending.some(x => x.state === "up")) return { words:"⏳ A photo is still uploading. One moment.", field:"art-photo-add" };
    if (!p.images.length) return { words:"⚠ Add at least one photo first.", field:"art-photo-add" };
    if (!categoryName(p.title)) return { words:"⚠ Give the piece a title first.", field:"art-title" };
    if (p.category === NEW_CAT && !categoryName(newCat)) return { words: NAME_IT, field:"art-newcat" };
    if (problem) return { words:`⚠ ${problem}`, field: badSale ? "art-sale" : "art-price" };
    return null;
  };

  // Saved is said only when it was; if not, everything typed stays in the form. true when it was saved.
  const save = () => once(async () => {
    const stop = blocker(form);
    if (stop) { put(() => ({ said: { kind:"need", words: stop.words } })); goTo(stop.field); return false; }
    let piece = form;
    if (piece.category === NEW_CAT) { // a new category typed and not added yet: added now, as part of this save
      const got = await addCategory();
      if (!got.name) {
        const why = got.busy ? "the new category is still being added" : `the new category “${categoryName(newCat)}” couldn't be added (${whyNot(got.err, { online: online() }).why})`;
        put(() => ({ said: { kind:"fail", words: notSavedWords(got.err, { isNew, online: online(), why }) } }));
        return false;
      }
      piece = { ...piece, category: got.name };
    }
    setSaving(true); put(() => ({ said: { kind:"saving", title: piece.title } }));
    const entry = { ...piece, image: piece.images[0]||"", images: piece.images, id: editItem ? editItem.id : Date.now().toString() };
    try {
      if (editItem) { await editArtwork(editItem.id, entry); }
      else { await addArtwork(entry); }
    } catch (e) { console.error("Artwork save:", e); setSaving(false); put(() => ({ said: { kind:"fail", words: notSavedWords(e, { isNew, online: online() }) } })); return false; }
    // An edit stays open, showing what is saved now; a new piece leaves the form empty for the next.
    setSaving(false);
    put(() => ({ edits: {}, thrown: null, cat: null, said: { kind: isNew ? "added" : "saved", words: savedWords(entry, isNew), link: shopLink(entry), piece: entry } }));
    if (isNew) barRef.current?.scrollIntoView?.({ block:"nearest", behavior:"smooth" });
    return true;
  });
  const discard = () => { setNewCat(""); put(c => ({ thrown: c.edits, edits: {}, said: { kind:"thrown" }, cat: null })); };
  const undoDiscard = () => put(c => ({ edits: c.thrown || {}, thrown: null, said: null }));
  // Close: back to the piece in the list, where she pressed Edit.
  const close = () => {
    setEditItem(null);
    if (typeof document !== "undefined") document.getElementById(`art-${id}`)?.scrollIntoView?.({ block:"center", behavior:"smooth" });
  };
  // "Stay here" (or a save that didn't work): back to the Save bar, where its words say why.
  const stay = () => { onStay?.(); barRef.current?.scrollIntoView?.({ block:"end", behavior:"smooth" }); };
  const saveAndGo = async () => { if (await save()) onGo?.(); else stay(); };
  // Enter in a one-line box goes on to the next box (the phone's key says "next"), never saves by surprise.
  // In the new category's box it adds the category; in the description it starts a new line.
  const onEnter = (e) => {
    if (e.key !== "Enter" || e.nativeEvent?.isComposing) return;
    const t = e.target;
    if (t?.tagName !== "INPUT" || ["checkbox", "file", "button", "submit"].includes(t.type) || t.id === "art-newcat") return;
    e.preventDefault();
    const boxes = [...e.currentTarget.querySelectorAll("input:not([type=checkbox]):not([type=file]), select, textarea")].filter(b => !b.disabled);
    const next = boxes[boxes.indexOf(t) + 1];
    if (next) next.focus(); else t.blur();
  };

  const title = form.title || stored?.title;
  // The Save bar: its words, and its buttons, for where things stand now.
  const kind = saving ? "saving" : note?.kind;
  const done = (kind === "saved" || kind === "added") && !dirty;
  const need = stillNeeded(form);
  // Where the piece goes when it is saved: a new category typed and not added yet is added with it.
  const goesIn = form.category === NEW_CAT ? `in the new category “${categoryName(newCat)}”` : whereItIs(form);
  let words, tone = "";
  if (kind === "saving") words = isNew ? `Adding “${categoryName(note?.title) || "Untitled"}” to the gallery…` : `Saving your changes to “${categoryName(note?.title) || "Untitled"}”…`;
  else if (kind === "fail" || kind === "need") { words = note.words; tone = "trouble"; }
  else if (problem) { words = `⚠ ${problem}`; tone = "trouble"; }
  else if (catStop) { words = NAME_IT; tone = "trouble"; }
  else if (uploading) words = "⏳ A photo is uploading. The button is ready once it's in.";
  else if (done) { words = note.words; tone = "done"; }
  else if (kind === "thrown") words = "Your changes were thrown away.";
  else if (dirty && isNew) { words = need.length ? `Not in the gallery yet. Still needed: ${listWords(need)}.` : `Ready to add “${categoryName(form.title)}” to the gallery, ${goesIn}.`; tone = "dirty"; }
  else if (dirty) { words = `${unsavedWords(changed.length)} · ${changed.join(", ")}`; tone = "dirty"; }
  else words = isNew ? "Add a photo and a title to start." : "No changes yet.";
  const trouble = tone === "trouble";
  const mainWord = mainWords({ isNew, saving, done, dirty });
  const tiles = [...form.images.map((url, i) => ({ url, i })), ...sending.map(p => ({ url: p.url, job: p }))];
  const photoTrouble = sending.find(p => p.state === "failed")?.why;
  const catWords = {
    empty: "⚠ Type the new category's name first.",
    adding: `Adding “${catNote?.name}”…`,
    added: `✓ “${catNote?.name}” is added to your categories, and this piece is in it.`,
    have: `“${catNote?.name}” is already one of your categories, so this piece goes in it.`,
    failed: catNote?.words,
  }[catNote?.kind];
  const ticked = SWITCHES.filter(([k]) => form[k]);

  return (
    <div className="art-form" onKeyDown={onEnter}>
      <h2 ref={topRef} tabIndex={-1} className="art-form-head">{editItem ? `Editing “${stored?.title || "Untitled"}”` : "Add Artwork"}</h2>

      {previewImg && (
        <div className="lock-scroll" role="dialog" aria-modal="true" aria-label="The photo, large" onClick={() => setPreviewImg(null)}
          onKeyDown={e => { if (e.key === "Escape") setPreviewImg(null); }} style={{
          position:"fixed",inset:0,background:"rgba(0,0,0,.82)",zIndex:9999,
          display:"flex",alignItems:"center",justifyContent:"center",cursor:"zoom-out"
        }}>
          <Pic src={previewImg} w={1600} alt="The photo, large" style={{maxWidth:"90vw",maxHeight:"90vh",objectFit:"contain",border:"2px solid var(--gold)",boxShadow:"0 8px 48px rgba(0,0,0,.6)"}} />
          <button onClick={() => setPreviewImg(null)} aria-label="Close the large photo" autoFocus style={{
            position:"fixed",top:24,right:24,background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",
            color:"#fff",width:44,height:44,borderRadius:"50%",cursor:"pointer",fontSize:16,
            display:"flex",alignItems:"center",justifyContent:"center"
          }}>✕</button>
        </div>
      )}

      <div className="fld art-photos-fld">
        <span className="art-label" id="art-photos-label">Photos <span className="art-label-note">· the first is the main one</span></span>
        <div className="art-photos" role="group" aria-labelledby="art-photos-label">
          {tiles.map((t, n) => (
            <div key={t.job ? t.job.key : `p${t.i}-${t.url}`} className={`photo-tile${t.job ? ` is-${t.job.state}` : ""}`}>
              <button type="button" className="photo-view" onClick={() => setPreviewImg(t.url)} aria-label={`See photo ${n + 1} large`}>
                <Pic src={t.url} w={640} style={{width:"100%",height:"100%",objectFit:"contain",background:"#f4f4f4",border:"2px solid var(--border)",display:"block"}} alt={`Photo ${n + 1}`} />
              </button>
              {t.i === 0 && <span className="photo-main">Main</span>}
              {t.i > 0 && <button type="button" className="photo-make-main" onClick={() => makeMain(t.i)} aria-label={`Make photo ${n + 1} the main one`}>Make main</button>}
              {t.job?.state === "up" && <span className="photo-busy" role="status"><span className="art-spin" aria-hidden="true" /> Uploading…</span>}
              {t.job?.state === "failed" && <button type="button" className="photo-retry" onClick={() => sendPhoto(t.job)}>Try again</button>}
              <button type="button" className="photo-remove" aria-label={`Remove photo ${n + 1}`}
                onClick={e => { e.stopPropagation(); if (t.job) dropSending(t.job.key); else handleRemovePhoto(t.i); }}>✕</button>
            </div>
          ))}
          {tiles.length < MAX_PHOTOS && (
            <button type="button" id="art-photo-add" className="photo-add" onClick={() => multiFileRef.current?.click()}>
              <span className="photo-add-plus" aria-hidden="true">+</span>
              <span>{form.images.length || sending.length ? "Add more" : "Add photos"}</span>
            </button>
          )}
        </div>
        {photoTrouble && <p className="admin-ask-err art-under" role="alert">{photoTrouble}</p>}
        <input ref={multiFileRef} type="file" accept="image/*" multiple style={{display:"none"}} onChange={handleAddPhoto} />
      </div>

      <div className="fld"><label htmlFor="art-title">Title</label>
        <input id="art-title" value={form.title} onChange={e=>f("title",e.target.value)} placeholder="e.g. Lady in Blue" enterKeyHint="next" autoComplete="off" />
      </div>

      <div className="fld art-cat"><label htmlFor="art-category">Category</label>
        <select id="art-category" value={form.category} onChange={e => pickCategory(e.target.value)}>
          {data.categories.map(c => <option key={c} value={c}>{c}</option>)}
          {form.category && form.category !== NEW_CAT && !data.categories.includes(form.category) && <option value={form.category}>{form.category}</option>}
          <option value={NEW_CAT}>＋ New category…</option>
        </select>
        {form.category === NEW_CAT && (<>
          <div className="art-newcat">
            <input id="art-newcat" value={newCat} aria-label="New category name" placeholder="Category name…" autoFocus autoComplete="off" enterKeyHint="done"
              onChange={e => { setNewCat(e.target.value); if (catNote) put(() => ({ cat: null })); }}
              onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent?.isComposing) { e.preventDefault(); addCategory(); } }}
              aria-invalid={catNote?.kind === "failed" || catNote?.kind === "empty" || undefined} aria-describedby="art-cat-says"
              style={{flex:1,minWidth:0,border:"1px solid var(--border)",padding:"8px 12px"}} />
            <button type="button" className="btn-p" onClick={addCategory} disabled={addingCat}>{addingCat ? "Adding…" : "Add"}</button>
          </div>
          {!catNote && <p id="art-cat-says" className="art-hint">Press Add, or just save the piece: the new category is added with it.</p>}
        </>)}
        {catNote && (
          <p id="art-cat-says" className={catNote.kind === "failed" || catNote.kind === "empty" ? "admin-ask-err art-under" : `art-cat-note is-${catNote.kind}`}
            role={catNote.kind === "failed" || catNote.kind === "empty" ? "alert" : "status"}>{catWords}</p>
        )}
      </div>

      <div className="art-pair">
        <div className="fld"><label htmlFor="art-price">Price (USD)</label>
          <input id="art-price" type="number" inputMode="decimal" min="0" step="any" value={form.price} onChange={e=>f("price",e.target.value)} placeholder="350" enterKeyHint="next"
            aria-invalid={(!!problem && !badSale) || undefined} aria-describedby={problem ? "art-price-problem" : undefined} /></div>
        <div className="fld"><label htmlFor="art-sale">Sale Price</label>
          <input id="art-sale" type="number" inputMode="decimal" min="0" step="any" value={form.salePrice||""} onChange={e=>f("salePrice",e.target.value)} placeholder="Not on sale" enterKeyHint="next"
            aria-invalid={badSale || undefined} aria-describedby={problem ? "art-price-problem" : undefined} /></div>
      </div>
      {problem && <p id="art-price-problem" className="admin-ask-err art-under art-price-problem" role="alert">⚠ {problem}</p>}

      <div className="art-pair">
        <div className="fld"><label htmlFor="art-medium">Medium</label><input id="art-medium" value={form.medium||""} onChange={e=>f("medium",e.target.value)} placeholder="Oil on canvas" enterKeyHint="next" /></div>
        <div className="fld"><label htmlFor="art-size">Size</label><input id="art-size" value={form.dimensions||""} onChange={e=>f("dimensions",e.target.value)} placeholder="24 × 36 in." enterKeyHint="next" /></div>
      </div>

      <div className="fld"><label htmlFor="art-description">Description</label><textarea id="art-description" rows={3} value={form.description} onChange={e=>f("description",e.target.value)} placeholder="About this piece…" /></div>

      <fieldset className="art-switches">
        <legend>In the shop</legend>
        <div className="art-chips">
          {SWITCHES.map(([key, word]) => (
            <label key={key} htmlFor={key} className={`art-chip${form[key] ? " is-on" : ""}${key === "isCollectorsOnly" || key === "isEarlyAccess" ? " is-gold" : ""}`}>
              <input type="checkbox" id={key} checked={!!form[key]} onChange={e=>f(key,e.target.checked)} />
              <span>{word}</span>
            </label>
          ))}
        </div>
        {ticked.length > 0 && <ul className="art-switch-says">{ticked.map(([key, , says]) => <li key={key}>{says}</li>)}</ul>}
      </fieldset>

      <div className="fld"><label htmlFor="art-stripe">Stripe link <span className="art-label-note">(optional)</span></label>
        <input id="art-stripe" value={form.stripeLink} onChange={e=>f("stripeLink",e.target.value)} placeholder="https://buy.stripe.com/…" enterKeyHint="done" inputMode="url" autoComplete="off" /></div>

      {/* The Save bar: where things stand, said at the button. */}
      <div ref={barRef} className={`art-save${tone ? ` is-${tone}` : ""}`} aria-busy={saving || undefined}>
        <p className={trouble ? "admin-ask-err" : "art-save-words"} role={trouble ? "alert" : "status"}>
          {words}
          {done && note?.link && <> <a className="art-see" href={note.link} target="_blank" rel="noopener noreferrer">See it in the shop ↗</a></>}
        </p>
        <div className="art-save-btns">
          <button type="button" className="btn-p art-main" onClick={save} disabled={saving || !dirty || !!problem || catStop || uploading}>
            {saving && <span className="art-spin" aria-hidden="true" />}{mainWord}
          </button>
          {kind === "thrown" && thrown && <button type="button" className="art-undo" onClick={undoDiscard}>Undo</button>}
          {dirty
            ? <button type="button" className="art-btn-plain" onClick={discard} disabled={saving}>{editItem ? "Discard changes" : "Discard"}</button>
            : editItem ? <button type="button" className="art-btn-plain" onClick={close} disabled={saving}>Close</button>
            : kind === "added" && note?.piece ? <button type="button" className="art-btn-plain" onClick={() => setEditItem(note.piece)}>Edit it</button> : null}
        </div>
      </div>

      {leaving && (
        <div className="art-leave-bg">
          <div className="art-leave" role="alertdialog" aria-modal="true" aria-labelledby="art-leave-q" onKeyDown={e => { if (e.key === "Escape") stay(); }}>
            <p id="art-leave-q" className="art-leave-q">{!editItem ? `Your new piece${title ? ` “${title}”` : ""} is not in the gallery yet.`
              : changed.length ? `${changed.length > 1 ? `Your ${changed.length} changes` : "Your change"} to “${stored?.title || title || "Untitled"}” ${changed.length > 1 ? "are" : "is"} not saved yet.`
              : sending.length ? `A photo for “${stored?.title || title || "Untitled"}” is still uploading.`
              : `Your changes to “${stored?.title || title || "Untitled"}” are not saved yet.`}</p>
            <p className="art-leave-sub">{!editItem ? "If you go without adding it, what you typed is lost."
              : changed.length ? `Not saved: ${changed.join(", ")}. If you go without saving, ${changed.length > 1 ? "they are" : "it is"} lost.`
              : sending.length ? "If you go now, it is not added to the piece." : "If you go without saving, they are lost."}</p>
            <div className="art-leave-btns">
              <button type="button" className="btn-p" autoFocus onClick={saveAndGo} disabled={saving}>{saving ? (isNew ? "Adding…" : "Saving…") : editItem ? "Save and go" : "Add it and go"}</button>
              <button type="button" className="art-btn-plain" onClick={() => onGo?.()} disabled={saving}>{editItem ? "Go without saving" : "Go without adding"}</button>
              <button type="button" className="art-btn-plain" onClick={stay} disabled={saving}>Stay here</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
