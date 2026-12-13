import { useEffect, useMemo, useState } from "react";
import CollectorsSection from "../components/CollectorsSection";
import { mouseHover } from "../utils/hover";
import Pic from "../components/Pic";
import { keyPress } from "../lib/a11y";
import { sizedImage } from "../lib/img";
import { heroShow, heroFrames, heroTurn, HERO_STEP_MS } from "../lib/heroShow";

// The next piece's picture, fetched (the same copy <Pic w={1080}> asks for, or the original it falls back to) and
// decoded before its frame turns, so a frame is never blank. Resolves either way: a picture that cannot be had
// must not stop the window.
function preload(src) {
  if (!src || typeof Image === "undefined") return Promise.resolve();
  return new Promise((done) => {
    const img = new Image();
    let fellBack = false;
    img.decoding = "async";
    img.onload = () => Promise.resolve(img.decode?.()).catch(() => {}).then(done);
    img.onerror = () => { if (fellBack) return done(); fellBack = true; img.src = src; };
    img.src = sizedImage(src, 1080);
  });
}

// motion: the one switch for the window's turning (a site-wide "Animations off" sets it false). Off, the window
// simply hangs three still pieces. Not tied to the device's Reduce Motion (Andy, 2026-12-10: "bypass the reduce
// motion just leave it active").
export default function HomePage({ setPage, data, onView, motion = true }) {
  const items = data?.items;
  // The window's pieces (src/lib/heroShow.js): one number drawn once per visit, in the useState initializer (the
  // one place a render-path function is allowed to be impure; Math.random() inside useMemo is what React's
  // rules-of-react lint flags), and the pieces for sale ordered from it and the art that HAS arrived. Chosen once
  // from the list at the first draw, a first visit got none: the art comes after the settings.
  const [seed] = useState(() => Math.floor(Math.random() * 0x100000000));
  const show = useMemo(() => heroShow(items, seed), [items, seed]);
  // The turning (Andy, 2026-12-10, "some nice elegant slides"): one frame at a time, every HERO_STEP_MS, its new
  // piece rising softly into place as the one before fades. It rests while the mouse or a finger is on the hero,
  // or the keyboard is in it (Andy, 2026-12-08, of what moves: "stops when mouse over it").
  const [step, setStep] = useState(0);
  const [lit, setLit] = useState(0);        // the last turn whose new picture has come in: until then the old one stays
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const turning = motion && show.turns && !hover && !focus;
  const slides = heroFrames(show.pieces, step);
  const last = step > 0 ? heroTurn(show.pieces, step - 1) : null;
  const shape = slides.length === 1 ? " is-one" : slides.length === 2 ? " is-two" : "";

  useEffect(() => {
    if (!turning) return undefined;
    const next = heroTurn(show.pieces, step);
    let gone = false;
    const ready = preload(next?.coming?.image);
    const timer = setTimeout(() => { ready.then(() => { if (!gone) setStep((s) => s + 1); }); }, HERO_STEP_MS);
    return () => { gone = true; clearTimeout(timer); };
  }, [turning, show, step]);

  const open = onView ? (item) => onView(item) : null;
  const came = (at) => () => setLit((l) => Math.max(l, at));
  const picture = (item, extra) => (
    <Pic key={item.id} src={item.image} w={1080} alt={item.title} {...extra}
      {...(open ? { onClick: () => open(item), ...keyPress(() => open(item)) } : {})} />
  );

  return (
    <div>
      <div className="hero"
        onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
        onFocus={() => setFocus(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false); }}>
        <div className="hero-left">
          <p className="hero-eyebrow">Original Art & Fine Art Prints</p>
          <h1 className="hero-title">Where <em>art</em><br />meets the soul</h1>
          <p className="hero-sub">Curated works available for purchase, shipped worldwide.</p>
          <div className="hero-buttons" style={{ display:"flex", gap:10, marginTop:20, flexWrap:"wrap" }}>
            <button className="btn-p" onClick={() => setPage("catalog")} style={{ background:"var(--gold)" }}>Shop Now →</button>
            <button className="btn-s" onClick={() => setPage("catalog")} style={{ color:"rgba(255,255,255,.6)", borderColor:"rgba(255,255,255,.25)" }}>Shop the Collection</button>
          </div>
        </div>
        <div className={`hero-right${shape}`}>
          {slides.length === 0
            ? [1, 2, 3].map((n) => <div key={n} className="hero-panel hero-rest" aria-hidden="true" />)
            : slides.map((item, i) => (
                <div key={i} className="hero-panel">
                  {last && last.frame === i && last.coming === item
                    ? [
                        <Pic key={last.going.id} src={last.going.image} w={1080} alt="" aria-hidden="true" className={`hero-was${lit >= step ? " is-going" : ""}`} />,
                        picture(item, { className: lit >= step ? "is-in" : "is-coming", onLoad: came(step), onError: came(step) }),
                      ]
                    : picture(item)}
                </div>
              ))
          }
          <button className="hero-shop-btn" onClick={() => setPage("catalog")}>Shop the Collection →</button>
        </div>
      </div>

      <div className="home-quicklinks" style={{ borderTop:"2px solid var(--border)", borderBottom:"1px solid var(--border)", display:"grid", gridTemplateColumns:"repeat(4,1fr)" }}>
        {[
          { label:"Original Art",     desc:"One-of-a-kind pieces",  page:"catalog" },
          { label:"Fine Art Prints",  desc:"Art prints & editions",  page:"artprints" },
          { label:"Special Orders",   desc:"Custom commissions",     page:"special" },
          { label:"Children Benefit", desc:"Art for a cause",        page:"children" },
        ].map((c, i) => (
          <div key={c.label} onClick={() => setPage(c.page)} {...keyPress(() => setPage(c.page))} className="quicklink-item"
            style={{ borderLeft: i > 0 ? "1px solid var(--border)" : "none" }}
            {...mouseHover({ background:"#f7f7f7" }, { background:"transparent" })}
          >
            <div className="quicklink-label">{c.label}</div>
            <div className="quicklink-desc">{c.desc}</div>
            <div className="quicklink-cta">Explore →</div>
          </div>
        ))}
      </div>

      <CollectorsSection />
    </div>
  );
}
