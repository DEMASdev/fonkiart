import { useEffect, useRef, useState } from "react";
import { adminAction } from "../lib/adminDb";
import "./telegram.css";
import "../seasons.css";

// Admin -> Settings -> Telegram (Andy, 2026-12-16: "a way through whatsapp or telegram ... only admin"). The shop's own
// Telegram bot takes a collector's details from Andy's or Aliana's chat and leaves them in Orders and Clients as a draft
// to check and save (api/_lib/telegram.js). Only Admin: Connect shows a 6-digit code for 15 minutes; the code sent to the
// bot pairs that chat. Three chats at most; Remove on each. No ids typed, no key ever shown: the bot's key lives only in
// Vercel (TELEGRAM_BOT_TOKEN), and until it is there this card says so calmly and does nothing.
const SIGNED_OUT = "Your Admin sign-in has ended. Sign in again in the box on the screen, then try again.";
const POLL_MS = 4000;
const time = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase() : ""; };
const since = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""; };
const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;

export default function TelegramSettings() {
  const [st, setSt] = useState(null);       // the server's answer (adminTelegram)
  const [readErr, setReadErr] = useState("");
  const [code, setCode] = useState(null);   // { code, until, link, bot } while a code shows
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState("");     // the chat asking "Remove it?"
  const [said, setSaid] = useState(null);   // { ok, text }
  const pairedBefore = useRef(0);
  const live = useRef(true);

  const read = async (quick = false) => {
    try {
      const r = await adminAction("telegram", quick ? { quick: true } : {});
      if (!live.current) return null;
      setSt((was) => (quick && was ? { ...was, ...r, bot: r.bot || was.bot, problem: was.problem } : r)); setReadErr("");
      return r;
    } catch (e) {
      if (live.current && !quick) setReadErr(e?.signedOut ? SIGNED_OUT : `Telegram's status couldn't be read just now (${e?.message || "unknown error"}). Reload the page, then try again.`);
      return null;
    }
  };
  useEffect(() => { live.current = true; read(); return () => { live.current = false; }; }, []);
  // While a code shows: a quick look every few seconds, so the new chat appears the moment it is paired.
  useEffect(() => {
    if (!code) return undefined;
    const t = setInterval(async () => {
      if (Date.parse(code.until) <= Date.now()) { setCode(null); setSaid({ ok: false, text: "That code has run out. Press Connect for a new one." }); return; }
      const r = await read(true);
      if (r && r.chats.length > pairedBefore.current) {
        const added = r.chats[r.chats.length - 1];
        setCode(null);
        setSaid({ ok: true, text: `✓ ${added?.name || "The chat"} is paired. Send the bot a collector's details to try it.` });
      }
    }, POLL_MS);
    return () => clearInterval(t);
  }, [code]);

  const connect = async () => {
    if (busy) return;
    setBusy(true); setSaid(null); setSure("");
    try {
      const r = await adminAction("telegram-connect");
      pairedBefore.current = r.chats?.length ?? st?.chats?.length ?? 0;
      setCode({ code: r.code, until: r.until, link: r.link, bot: r.bot });
      setSt((was) => ({ ...(was || {}), bot: r.bot || was?.bot, hooked: true, problem: null }));
    } catch (e) {
      setSaid({ ok: false, text: e?.signedOut ? SIGNED_OUT : e?.message || "That didn't connect just now. Please try again." });
    } finally { setBusy(false); }
  };
  const remove = async (id) => {
    if (busy) return;
    setBusy(true); setSaid(null);
    try {
      const r = await adminAction("telegram-remove", { id });
      setSt((was) => ({ ...was, chats: r.chats || [] })); setSure("");
      setSaid({ ok: true, text: "✓ Removed. That chat no longer reaches Admin." });
    } catch (e) {
      setSaid({ ok: false, text: e?.signedOut ? SIGNED_OUT : `That wasn't removed just now (${e?.message || "unknown error"}). Please try again.` });
    } finally { setBusy(false); }
  };

  const chats = st?.chats || [];
  const full = chats.length >= (st?.max || 3);
  const bot = code?.bot || st?.bot;
  return (
    <div className="settings-box tg-card">
      <h3>✈️ Telegram</h3>
      <p className="seasons-how tg-what">Send a collector&apos;s details to the shop&apos;s Telegram bot: they wait in Orders and Clients, ready to check and save.</p>
      {readErr && <p className="seasons-err" role="alert">{readErr}</p>}
      {!st && !readErr && <p className="seasons-how" role="status">Reading Telegram&apos;s status…</p>}
      {st && !st.connected && (
        <>
          <p className="tg-status"><span className="tg-dot" aria-hidden="true" /><span>Not connected yet.</span></p>
          <p className="seasons-how">The bot&apos;s key goes into Vercel first, as TELEGRAM_BOT_TOKEN. Then Connect works here.</p>
          <button type="button" className="btn-p tg-connect" disabled>Connect</button>
        </>
      )}
      {st?.connected && (
        <>
          <p className="tg-status"><span className="tg-dot is-on" aria-hidden="true" /><span>{bot ? <>Connected as <strong>@{bot}</strong>.</> : "Connected."}{" "}
            {chats.length ? `${chats.length} ${chats.length === 1 ? "chat" : "chats"} paired.` : "No chat paired yet."}</span></p>
          {st.problem && <p className="seasons-err" role="alert">{st.problem}</p>}
          {chats.length > 0 && (
            <ul className="tg-chats">
              {chats.map((c) => (
                <li key={c.id} className="tg-chat">
                  {sure === c.id ? (
                    <>
                      <span className="tg-chat-name">Remove {c.name}&apos;s chat? It stops reaching Admin.</span>
                      <span className="tg-btns">
                        <button type="button" className="btn-s tg-remove-yes" disabled={busy} onClick={() => remove(c.id)}>{busy ? "Removing…" : "Remove"}</button>
                        <button type="button" className="btn-s" disabled={busy} onClick={() => setSure("")}>Keep</button>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="tg-chat-name">{c.name}{since(c.at) ? <span className="tg-chat-since">, paired {since(c.at)}</span> : null}</span>
                      <button type="button" className="tap tg-discard" disabled={busy} onClick={() => setSure(c.id)}>Remove</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {code ? (
            <div className="tg-code" role="status">
              <p className="tg-code-say">Send this code to {bot ? <strong>@{bot}</strong> : "the shop's bot"} in Telegram:</p>
              <p className="tg-code-num" aria-label={`Code ${code.code.split("").join(" ")}`}>{spaced(code.code)}</p>
              <p className="seasons-how">e.g. /start {code.code} · good until {time(code.until)}, about 15 minutes.</p>
              {code.link && <a className="btn-p tg-open-bot" href={code.link} target="_blank" rel="noopener noreferrer">Open @{bot} in Telegram</a>}
              <p className="tg-waiting">Waiting for the code…</p>
            </div>
          ) : full ? (
            <p className="seasons-how">Three chats are paired, the most there can be. Remove one to pair another.</p>
          ) : (
            <button type="button" className="btn-p tg-connect" disabled={busy} onClick={connect}>{busy ? "Connecting…" : chats.length ? "Pair another chat" : "Connect"}</button>
          )}
        </>
      )}
      {said && <p className={said.ok ? "seasons-ok" : "seasons-err"} role={said.ok ? "status" : "alert"}>{said.text}</p>}
    </div>
  );
}
