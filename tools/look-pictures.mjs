#!/usr/bin/env node
// Takes the pictures on the Giveaway's look buttons (src/components/GiveawayForm.jsx): public/looks/v1.webp, v2.webp
// and v3.webp. Each is the top of the home page in that look on a phone (390 wide): the header and the first part of
// Home (V1's pink welcome and its art, V2's piece hung large, V3's gold-framed words), from the line under the
// "Ships worldwide" strip (the same in all three, so left out) down 522 px, saved 360 x 482, sharp on a 3x phone.
// Take them again whenever a look's header or Home changes, so the button shows the look as it is.
//
//   1. A build that has the shop's art in it (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the environment, as
//      Vercel has them), served:   npx vite build && npx vite preview --port 4173
//   2. node tools/look-pictures.mjs http://localhost:4173
//      or, once the change is live: node tools/look-pictures.mjs https://fonkiart.com
//   On the Mac, a headless Chrome is a heavy job: ~/bin/heavy-run node tools/look-pictures.mjs <address>
//   Look at the three pictures before committing them.
//
// A fresh Chrome profile, nothing signed in, nothing sent: the visit is set as a returning visitor's (the cookie note
// answered, the welcome window seen, the welcome gift taken, Animations off so no snow falls on the picture).
// Each picture must stay under 25 KB (tests/lookvote.test.js checks): the quality steps down until it does.
// CHROME=<path> to use another Chrome; LOOK_PICS_OUT=<dir> to write somewhere other than public/looks.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.LOOK_PICS_OUT || path.join(ROOT, "public", "looks");
const BASE = (process.argv[2] || "http://localhost:4173").replace(/\/+$/, "");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LOOKS = ["v1", "v2", "v3"];
const PHONE = { width: 390, height: 844 };
const WINDOW = { height: 522 };        // the page, from under the strip: down to the end of each look's first part
const PIC_W = 360;                     // the picture's width; its height follows (482)
const CAP = 25 * 1024;                 // bytes, each
const QUALITIES = [84, 78, 72, 66, 60, 54];
// A returning visitor, as the shop keeps one (src/components/CookieBanner.jsx, src/lib/welcomeGift.js, src/lib/motion.js).
const KEPT = { "fonkiart-cookie-ok-2": "1", "fonkiart-welcome-gift": "claimed", "fonkiart-motion": "off", "fonkiart-page": "home" };
const TAB = { "fonkiart-welcome-seen": "1" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(path.join(os.tmpdir(), "look-pictures-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--use-mock-keychain",
  "--password-store=basic", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio", "--disable-extensions", "about:blank"], { stdio: "ignore" });
const finish = async (code, why) => {
  if (why) console.error(why);
  try { chrome.kill("SIGTERM"); } catch { /* already gone */ }
  await sleep(700);
  rmSync(profile, { recursive: true, force: true });
  process.exit(code);
};
const watchdog = setTimeout(() => finish(2, "look-pictures: no answer in 3 minutes"), 180000);

try {
  let port = null;
  for (let i = 0; i < 150 && !port; i++) { await sleep(100); if (existsSync(`${profile}/DevToolsActivePort`)) port = readFileSync(`${profile}/DevToolsActivePort`, "utf8").split("\n")[0]; }
  if (!port) throw new Error(`Chrome did not start (${CHROME})`);
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  let n = 0; const waiting = new Map(); const events = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waiting.has(d.id)) { const w = waiting.get(d.id); waiting.delete(d.id); d.error ? w.bad(new Error(JSON.stringify(d.error))) : w.ok(d.result); }
    else events.forEach((f) => f(d));
  };
  const send = (method, params = {}) => new Promise((ok, bad) => { const id = ++n; waiting.set(id, { ok, bad }); ws.send(JSON.stringify({ id, method, params })); });
  const value = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`in the page: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result?.value;
  };
  const loaded = () => new Promise((ok) => { const f = (d) => { if (d.method === "Page.loadEventFired") { events.splice(events.indexOf(f), 1); ok(); } }; events.push(f); });

  await send("Page.enable"); await send("Runtime.enable");
  const set = (store, pairs) => Object.entries(pairs).map(([k, v]) => `${store}.setItem(${JSON.stringify(k)},${JSON.stringify(v)});`).join("");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{${set("localStorage", KEPT)}${set("sessionStorage", TAB)}}catch(e){}` });
  await send("Emulation.setDeviceMetricsOverride", { ...PHONE, deviceScaleFactor: 1, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  mkdirSync(OUT, { recursive: true });

  for (const look of LOOKS) {
    const ready = loaded();
    await send("Page.navigate", { url: `${BASE}/?look=${look}` });
    await Promise.race([ready, sleep(30000)]);
    // Ready: the page is in this look, its fonts are in, and every picture in the window has arrived (the art too).
    let state = null;
    for (let i = 0; i < 60; i++) {
      state = await value(`(async () => {
        await document.fonts.ready;
        const top = Math.round(document.querySelector(".marquee-wrap")?.getBoundingClientRect().bottom ?? 0);
        const pics = [...document.images].filter((im) => { const r = im.getBoundingClientRect(); return r.bottom > top && r.top < top + ${WINDOW.height} && r.width > 0; });
        const art = [...document.images].filter((im) => { const src = im.currentSrc || im.src; return src.includes("/storage/v1/object/public/") || src.includes("/_vercel/image"); }).length;
        return { look: document.documentElement.dataset.look, top, art, pics: pics.length, waiting: pics.filter((im) => !im.complete || !im.naturalWidth).length };
      })()`);
      if (state?.look === look && state.art > 0 && state.waiting === 0) break;
      await sleep(500);
    }
    // No art on the page at all: the build has no VITE_SUPABASE_* (or the shop could not be read). Never a picture of empty frames.
    if (state?.look !== look || !state.art || state.waiting) throw new Error(`${look}: not ready (${JSON.stringify(state)})`);
    await sleep(1200); // the last paint after the art
    await value("window.scrollTo(0, 0)");
    const clip = { x: 0, y: state.top, width: PHONE.width, height: WINDOW.height, scale: PIC_W / PHONE.width };
    let kept = null;
    for (const quality of QUALITIES) {
      const { data } = await send("Page.captureScreenshot", { format: "webp", quality, clip });
      const bytes = Buffer.from(data, "base64");
      kept = { bytes, quality };
      if (bytes.length < CAP) break;
    }
    if (kept.bytes.length >= CAP) throw new Error(`${look}: ${kept.bytes.length} bytes even at quality ${kept.quality}`);
    const file = path.join(OUT, `${look}.webp`);
    writeFileSync(file, kept.bytes);
    console.log(`${path.relative(ROOT, file)}  ${(kept.bytes.length / 1024).toFixed(1)} KB  quality ${kept.quality}  (page from y=${state.top}, ${state.pics} pictures in the window)`);
  }
  ws.close();
  clearTimeout(watchdog);
  await finish(0);
} catch (e) {
  clearTimeout(watchdog);
  await finish(1, `look-pictures: ${e?.message || e}`);
}
