import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { adminAction } from "../lib/adminDb";
import { collectionPhotos, coverFor, keepCovers } from "../lib/collectionCovers";
import { useDialog } from "../lib/a11y";
import Pic from "../components/Pic";
import "../covers.css";

// Admin -> Settings -> Collection Covers (Andy, 2026-12-09: "Please add an option for admin to be able to choose a
// cover foto for each category . Like this photo of many key lime pies instead of random or the last picture").
// Every collection with the cover it shows today. "Choose cover" opens every photo of every piece in that
// collection, sold pieces included (his example, the six key lime pies, is a sold piece's photo); a tap saves it
// at once, and the Collections page shows it. "Back to automatic" returns the collection to its newest piece.
// Saved on the server (api/_lib/collectionCovers.js), never in this browser; the shop's own rule for which
// picture shows: src/lib/collectionCovers.js.
const SIGNED_OUT = "Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then choose again.";
const NOT_SAVED = "The cover wasn't saved just now, so nothing changed. Please try again.";
const UNREAD = "The covers couldn't be read just now, so nothing can be changed yet.";
const nameOf = (item) => item?.title || "Untitled";

export default function CollectionCovers({ data }) {
  const [covers, setCovers] = useState(null); // { collection: photo } once read
  const [readErr, setReadErr] = useState(false);
  const [picking, setPicking] = useState(null); // the collection whose picker is open
  const [saving, setSaving] = useState(""); // the photo being saved, or "auto"
  const [said, setSaid] = useState(null); // { ok, text, cat }
  const going = useRef(false);

  const [asks, setAsks] = useState(0); // "Try again" asks once more
  useEffect(() => {
    let on = true;
    adminAction("covers")
      .then((r) => { if (on) { setCovers(r.covers || {}); setReadErr(false); } })
      .catch((e) => { console.error("Collection covers:", e?.message || e); if (on) setReadErr(true); });
    return () => { on = false; };
  }, [asks]);

  const save = async (cat, image) => {
    if (going.current) return;
    going.current = true;
    setSaving(image ?? "auto"); setSaid(null);
    try {
      const r = await adminAction("cover-set", { category: cat, image });
      const next = r.covers || {};
      setCovers(next);
      keepCovers(next);
      setSaid({ ok: true, cat, text: image === null
        ? `✓ ${cat} is back to automatic: its newest piece is the cover.`
        : `✓ Saved. This is now the cover of ${cat} on the Collections page.` });
    } catch (e) {
      console.error("Collection cover save:", e?.message || e);
      setSaid({ ok: false, cat, text: e?.signedOut ? SIGNED_OUT : NOT_SAVED });
    } finally {
      going.current = false;
      setSaving("");
    }
  };

  const cats = data.categories || [];
  return (
    <div className="settings-box covers-box">
      <h3>🖼 Collection Covers</h3>
      <p className="covers-intro">The picture each collection shows on the Collections page. Choose any photo of its pieces, sold ones too, or leave it automatic: its newest piece.</p>
      {readErr && (
        <div className="covers-note is-failed">
          <p className="covers-err" role="alert">{UNREAD}</p>
          <button type="button" className="btn-s covers-btn" onClick={() => { setReadErr(false); setAsks((n) => n + 1); }}>Try again</button>
        </div>
      )}
      {!covers && !readErr && <p className="covers-how" role="status">Reading the covers…</p>}
      {cats.length === 0 && <p className="covers-how">No collections yet. Add one in Categories.</p>}
      <ul className="covers-list">
        {cats.map((cat) => {
          const cover = coverFor(data.items, cat, covers || {});
          const stored = !!covers?.[cat];
          const count = collectionPhotos(data.items, cat).length;
          const how = !covers ? "" : cover?.chosen ? "Your choice"
            : stored ? "Automatic: the photo you chose is no longer in this collection"
            : count ? "Automatic: its newest piece" : "No photos in this collection yet";
          return (
            <li key={cat} className="covers-row">
              <span className="covers-thumb">
                {covers && cover
                  ? <Pic src={cover.src} w={320} alt={`The cover of ${cat}: ${nameOf(cover.item)}`} loading="lazy" />
                  : <span className="covers-thumb-none" aria-hidden="true"><ImageIcon size={26} strokeWidth={1.25} /></span>}
              </span>
              <div className="covers-info">
                <div className="covers-name">{cat}</div>
                {how && <div className={`covers-how${cover?.chosen ? " is-chosen" : ""}`}>{how}</div>}
                <div className="covers-acts">
                  <button type="button" className="btn-s covers-btn" aria-label={`Choose cover for ${cat}`} disabled={!covers || !count || !!saving} onClick={() => { setSaid(null); setPicking(cat); }}>Choose cover</button>
                  {stored && <button type="button" className="covers-auto" aria-label={`Back to automatic for ${cat}`} disabled={!!saving} onClick={() => save(cat, null)}>{saving === "auto" ? "Saving…" : "Back to automatic"}</button>}
                </div>
                {said && said.cat === cat && !picking && <p className={said.ok ? "covers-ok" : "covers-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {picking && <CoverPicker cat={picking} items={data.items} covers={covers || {}} saving={saving} said={said && said.cat === picking ? said : null}
        onChoose={(src) => save(picking, src)} onClose={() => { if (!going.current) { setPicking(null); setSaid(null); } }} />}
    </div>
  );
}

// The picker: every photo of the collection, its cover marked. A tap saves; Done, Escape or a tap outside close it.
function CoverPicker({ cat, items, covers, saving, said, onChoose, onClose }) {
  const box = useDialog(onClose);
  const photos = collectionPhotos(items, cat);
  const cover = coverFor(items, cat, covers);
  return (
    <div className="covers-bg" onClick={onClose}>
      <div ref={box} className="covers-panel" role="dialog" aria-modal="true" aria-labelledby="covers-title" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h3 id="covers-title">Choose the cover for {cat}</h3>
        <p className="covers-line">Every photo of every piece in this collection, sold pieces too. Tap one and it becomes the cover.</p>
        {said && <p className={said.ok ? "covers-ok" : "covers-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>}
        <div className="covers-grid">
          {photos.map((p) => {
            const on = !!cover && cover.src === p.src;
            const chosen = on && cover.chosen;
            const label = `${nameOf(p.item)}${p.of > 1 ? `, photo ${p.n} of ${p.of}` : ""}`;
            return (
              <button type="button" key={p.src} className={`covers-pick${chosen ? " is-chosen" : on ? " is-now" : ""}`} aria-pressed={chosen}
                aria-label={`${label}${p.item.isSold ? ", sold" : ""}${on && !chosen ? ", showing now" : ""}`} disabled={!!saving} onClick={() => onChoose(p.src)}>
                <span className="covers-pick-pic"><Pic src={p.src} w={320} alt={label} loading="lazy" /></span>
                <span className="covers-pick-name">{nameOf(p.item)}{p.of > 1 && <span className="covers-pick-n"> · {p.n} of {p.of}</span>}</span>
                {(p.item.isSold || on) && (
                  <span className="covers-tags">
                    {p.item.isSold && <span className="covers-sold">Sold</span>}
                    {chosen && <span className="covers-badge">✓ Cover</span>}
                    {on && !chosen && <span className="covers-badge is-now">Showing now</span>}
                  </span>
                )}
                {saving === p.src && <span className="covers-saving" role="status">Saving…</span>}
              </button>
            );
          })}
        </div>
        <div className="covers-done">
          <button type="button" className="btn-p" onClick={onClose} disabled={!!saving}>Done</button>
        </div>
      </div>
    </div>
  );
}
