import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import { SEASONS, seasonFor, nextWindow, windowWords, keepSeasons } from "../lib/seasons";
import "../seasons.css";

// Admin -> Settings -> Seasons (the owner, 2026-12-09: "Also i want to add seasonal feelings.... Put aome Xmas snow and
// gifts falling / New year,St Patrick, easter, etc etc / V1 for now will be official"; and of the Admin: "Aliana should
// be able to select A or B or All"). One switch for all of it, one for each season, and a Preview that opens the
// shop in a new tab with that season falling (?season=<key>). Each switch saves the moment it is tapped, on the
// server (api/_lib/seasons.js), never in this browser; with nothing saved every season is on. Which season falls
// when: src/lib/seasons.js.
const SIGNED_OUT = "Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then switch it again.";
const NOT_SAVED = "That wasn't saved just now, so nothing changed. Please try again.";
const UNREAD = "The seasons couldn't be read just now, so nothing can be changed yet.";
const nameOf = (key) => SEASONS.find((x) => x.key === key)?.name || key;

export default function SeasonsSettings() {
  const [s, setS] = useState(null); // { on, off } once read
  const [readErr, setReadErr] = useState(false);
  const [asks, setAsks] = useState(0); // "Try again" asks once more
  const [saving, setSaving] = useState(""); // "master" or a season's key
  const [said, setSaid] = useState(null); // { ok, text, at }
  const going = useRef(false);

  useEffect(() => {
    let on = true;
    adminAction("seasons")
      .then((r) => { if (on) { setS(r.seasons || { on: true, off: [] }); setReadErr(false); } })
      .catch((e) => { console.error("Seasons:", e?.message || e); if (on) setReadErr(true); });
    return () => { on = false; };
  }, [asks]);

  // One switch: season null is the master switch.
  const save = async (season, on) => {
    if (going.current) return;
    going.current = true;
    const at = season || "master";
    setSaving(at); setSaid(null);
    try {
      const r = await adminAction("seasons-set", season ? { season, on } : { on });
      const next = r.seasons || { on: true, off: [] };
      setS(next);
      keepSeasons(next);
      setSaid({ ok: true, at, text: !season
        ? (on ? "✓ Seasonal touches are on. Each season arrives on its own dates." : "✓ Seasonal touches are off. Nothing falls on the shop.")
        : `✓ ${nameOf(season)} is ${on ? "on" : "off"}.` });
    } catch (e) {
      console.error("Seasons save:", e?.message || e);
      setSaid({ ok: false, at, text: e?.signedOut ? SIGNED_OUT : NOT_SAVED });
    } finally {
      going.current = false;
      setSaving("");
    }
  };

  const now = s ? seasonFor(new Date(), s) : null;
  const note = (at) => said && said.at === at && <p className={said.ok ? "seasons-ok" : "seasons-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>;
  return (
    <div className="settings-box seasons-box">
      <h3>✨ Seasons</h3>
      <p className="seasons-intro">A light touch of each holiday falls gently across the shop: soft snow and a few gifts at Christmas, gold for the New Year, hearts for Valentine&apos;s Day. Each season arrives and leaves on its own dates, by each visitor&apos;s calendar. It never falls over a piece&apos;s window, the cart or the checkout, and a visitor whose device asks for less motion never sees it.</p>
      {readErr && (
        <div className="seasons-note">
          <p className="seasons-err" role="alert">{UNREAD}</p>
          <button type="button" className="btn-s seasons-btn" onClick={() => { setReadErr(false); setAsks((n) => n + 1); }}>Try again</button>
        </div>
      )}
      {!s && !readErr && <p className="seasons-how" role="status">Reading the seasons…</p>}

      <div className={`seasons-master${s?.on ? " is-on" : ""}`}>
        <div className="seasons-master-words">
          <div className="seasons-master-name">Seasonal touches</div>
          {s && <div className="seasons-how">{s.on ? "On: each season below falls on its own dates." : "Off: nothing falls on the shop. Each season keeps its own switch for when you turn this back on."}</div>}
        </div>
        <Switch on={!!s?.on} label="Seasonal touches" disabled={!s || !!saving} saving={saving === "master"} onClick={() => save(null, !s.on)} />
      </div>
      {note("master")}

      <ul className={`seasons-list${s && !s.on ? " is-resting" : ""}`}>
        {SEASONS.map((x) => {
          const on = !!s && !s.off.includes(x.key);
          const next = x.moves ? nextWindow(x.key) : null;
          return (
            <li key={x.key} className={`seasons-row${now === x.key ? " is-now" : ""}`}>
              <div className="seasons-info">
                <div className="seasons-name">{x.name}{now === x.key && <span className="seasons-now">Showing now</span>}</div>
                <div className="seasons-when">{x.when}</div>
                {next && <div className="seasons-how">Next: {windowWords(next)}</div>}
                <div className="seasons-what">{x.what}</div>
                {note(x.key)}
              </div>
              <div className="seasons-acts">
                <a className="seasons-preview" href={`/?season=${x.key}`} target="_blank" rel="noopener noreferrer" aria-label={`Preview ${x.name} on the shop, in a new tab`}>Preview</a>
                <Switch on={on} label={x.name} disabled={!s || !!saving} saving={saving === x.key} onClick={() => save(x.key, !on)} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// An On/Off switch a finger can hit, that says its state in words too (also Settings -> Zelle, Venmo, Cash App:
// PayOnSwitch.jsx).
export function Switch({ on, label, disabled, saving, onClick }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`seasons-switch${on ? " is-on" : ""}`} disabled={disabled} onClick={onClick}>
      <span className="seasons-track" aria-hidden="true"><span className="seasons-knob" /></span>
      <span className="seasons-word">{saving ? "Saving…" : on ? "On" : "Off"}</span>
    </button>
  );
}
