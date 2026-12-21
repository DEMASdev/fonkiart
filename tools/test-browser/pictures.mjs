// THE PICTURE GUARD for every test browser. Andy, 2026-12-21: "send FonkiARTMAC the small-copies fix now".
//
// Why: off Vercel the shop's resizer (/_vercel/image) does not exist, so the shop falls back to the stored ORIGINAL
// (up to 25 MB each), and a fresh Chrome profile downloads them all again on every run. That is what put the shop over
// Supabase's free limit (measured 12-21: old test profiles held 20 MB and 6.7 MB originals pulled by localhost pages).
//
// What it does, over the DevTools protocol of ONE page:
//   - a request to the store's storage  -> answered here with a small copy from disk, never the original
//   - a request to /_vercel/image       -> answered here with the small copy at the width asked, as the live shop serves
//   - an upload to the store            -> stopped (a test never writes to the real store)
// A small copy is fetched ONCE, from the live shop's own resizer, one at a time, at most MAX_NEW per run, and kept in
// ~/.cache/fonkiart-small-copies. If the shop does not answer, or its guard challenges us, no more are asked for in that run and the picture
// shows as a grey stand-in: never keep asking. It also counts every byte that still came from the store:
// report() prints the count and returns false if a picture got through.
//
// Use, in a tool that already has send(method, params) and an `on` list of event listeners:
//   import { pictureGuard } from "<the repo>/tools/test-browser/pictures.mjs";
//   const pics = await pictureGuard(send, on, { patterns: [{ urlPattern: "*/api/*" }] });  // it calls Fetch.enable for you
//   ...in your own Fetch.requestPaused listener, first line:  if (pics.owns(d.params.request.url)) return;
//   The count prints by itself when the tool ends, and the run fails (exit 1) if a full-size picture got through.
//   A tool that calls Fetch.enable itself must pass the guard's patterns too: { patterns: [...pics.patterns, ...its own] }.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const STORE = "aynesillxtejdvxucxdr.supabase.co";
export const SHOP = "https://fonkiart.com";
export const WIDTHS = [320, 640, 1080, 1600];        // vercel.json -> images.sizes
export const MAX_NEW = 8;                            // small copies fetched in one run, at most
const GAP_MS = 700;                                  // between two fetches from the shop's resizer
const ORIGINAL_W = Number(process.env.GUARD_ORIGINAL_W) || 640;   // the copy shown where a page asks for the original
// Small copies are kept once per computer, outside the repo, for every worktree and tool to share.
const SMALL = process.env.FONKIART_SMALL_COPIES || join(homedir(), ".cache", "fonkiart-small-copies");
const STAND_IN = {
  type: "image/svg+xml",
  body: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ececf1"/><stop offset="1" stop-color="#d6d6e0"/></linearGradient></defs><rect width="800" height="1000" fill="url(#g)"/><text x="400" y="510" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="34" fill="#7a7a8c">picture stand-in</text></svg>`),
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isStorage = (u) => u.hostname === STORE && u.pathname.startsWith("/storage/");
const isResizer = (u) => u.pathname === "/_vercel/image";
const parse = (url) => { try { return new URL(url); } catch { return null; } };
const widthFor = (w) => WIDTHS.find((x) => x >= w) || WIDTHS[WIDTHS.length - 1];

// Every guard of this run. When the tool ends, each one that has not reported yet does so by itself, and the run
// ends with exit code 1 if a full-size picture got through: a tool cannot forget to check.
const guards = [];
let hooked = false;
const hookExit = () => { if (hooked) return; hooked = true; process.on("exit", () => { let ok = true; for (const g of guards) if (!g.said) ok = g.report() && ok; if (!ok) process.exitCode = 1; }); };

// off: true = count only, answer nothing (the proof's positive control: what an unguarded test browser downloads).
// small, fetchImpl, gapMs, log, atExit: for the tests (tests/pictureGuard.test.js), which never touch the network.
export async function pictureGuard(send, on, { patterns = [], off = false, onStoreBytes, small = SMALL, fetchImpl = globalThis.fetch, gapMs = GAP_MS, log = console.log, atExit = true } = {}) {
  mkdirSync(small, { recursive: true });
  const counts = { disk: 0, kept: 0, standIn: 0, uploads: 0, refused: "" };
  const mine = new Set();                 // network ids of the requests answered here
  const seen = new Map();                 // network id -> { store, storage, bytes }
  const flying = new Map();               // key -> promise of a small copy
  let line = Promise.resolve();           // one fetch from the shop at a time
  let closed = false;                     // the shop refused once: ask no more in this run

  const fetchSmall = async (original, w, q) => {
    if (closed || counts.kept >= MAX_NEW) return null;
    try {
      const r = await fetchImpl(`${SHOP}/_vercel/image?url=${encodeURIComponent(original)}&w=${w}&q=${q}`, { headers: { accept: "image/webp,image/*" }, signal: AbortSignal.timeout(12000) });
      const type = String(r.headers.get("content-type") || "");
      if (!r.ok || !type.startsWith("image/")) { closed = true; counts.refused = `HTTP ${r.status}`; return null; }
      return { type, body: Buffer.from(await r.arrayBuffer()) };
    } catch (e) { closed = true; counts.refused = e?.name === "TimeoutError" ? "no answer in time" : "not reachable"; return null; }
  };

  const smallCopy = (original, wAsked, q) => {
    const w = widthFor(wAsked);
    const key = createHash("sha1").update(`${original}|${w}|${q}`).digest("hex");
    const file = join(small, key);
    if (existsSync(file) && existsSync(`${file}.type`)) { counts.disk++; return Promise.resolve({ type: readFileSync(`${file}.type`, "utf8"), body: readFileSync(file) }); }
    if (flying.has(key)) return flying.get(key);
    const job = (line = line.then(async () => {
      const got = await fetchSmall(original, w, q);
      if (!got) { counts.standIn++; return STAND_IN; }
      writeFileSync(file, got.body); writeFileSync(`${file}.type`, got.type); counts.kept++;
      await sleep(gapMs);
      return got;
    }));
    flying.set(key, job);
    return job;
  };

  // Is this request the guard's to answer? (Tools ask this first in their own listener.)
  const owns = (url) => { if (off) return false; const u = parse(url); return !!u && (isStorage(u) || isResizer(u)); };

  const answer = async (p) => {
    const u = parse(p.request.url);
    if (p.networkId) mine.add(p.networkId);
    const fulfil = (pic, code = 200) => send("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: code,
      responseHeaders: [{ name: "content-type", value: pic.type }, { name: "cache-control", value: "no-store" }, { name: "access-control-allow-origin", value: "*" }],
      body: pic.body.toString("base64") });
    if (isStorage(u)) {
      if (!/^(GET|HEAD)$/i.test(p.request.method)) { counts.uploads++; return fulfil({ type: "application/json", body: Buffer.from("{}") }); }
      return fulfil(await smallCopy(u.href, ORIGINAL_W, 75));
    }
    const inner = parse(new URL(u.searchParams.get("url") || "", u).href);
    if (!inner || !isStorage(inner)) { mine.delete(p.networkId); return send("Fetch.continueRequest", { requestId: p.requestId }); }
    return fulfil(await smallCopy(inner.href, Number(u.searchParams.get("w")) || 640, Number(u.searchParams.get("q")) || 75));
  };

  on.push((d) => {
    if (d.method === "Fetch.requestPaused" && owns(d.params.request.url)) { answer(d.params).catch((e) => console.error("picture guard:", e?.message || e)); return; }
    if (d.method === "Network.requestWillBeSent") { const u = parse(d.params.request.url); seen.set(d.params.requestId, { store: !!u && u.hostname === STORE, storage: !!u && isStorage(u), bytes: 0 }); return; }
    if (d.method === "Network.dataReceived" || d.method === "Network.loadingFinished") {
      const r = seen.get(d.params.requestId); if (!r || !r.store) return;
      const n = Number(d.params.encodedDataLength) || 0;
      r.bytes = d.method === "Network.loadingFinished" ? Math.max(r.bytes, n) : r.bytes + n;
      if (r.storage && !mine.has(d.params.requestId)) onStoreBytes?.(tally().bytes);
    }
  });
  const tally = () => {
    let n = 0, bytes = 0, dataN = 0, dataBytes = 0;
    for (const [id, r] of seen) { if (!r.store || mine.has(id)) continue; if (r.storage) { n++; bytes += r.bytes; } else { dataN++; dataBytes += r.bytes; } }
    return { n, bytes, dataN, dataBytes };
  };

  await send("Network.enable");
  const all = off ? patterns : [...patterns, { urlPattern: `*://${STORE}/storage/*` }, { urlPattern: "*/_vercel/image*" }];
  if (all.length) await send("Fetch.enable", { patterns: all });

  const report = () => {
    const t = tally();
    const mb = (b) => (b / 1048576).toFixed(2);
    log(`picture guard ${off ? "OFF (control)" : "on"}: full-size pictures downloaded from the store: ${t.n} (${t.bytes} bytes, ${mb(t.bytes)} MB)`
      + ` · catalogue data: ${t.dataN} requests, ${t.dataBytes} bytes`
      + (off ? "" : ` · small copies: ${counts.disk} from disk, ${counts.kept} newly kept, ${counts.standIn} stand-ins`
        + (counts.uploads ? ` · uploads stopped: ${counts.uploads}` : "")
        + (counts.refused ? ` · the shop's resizer did not answer (${counts.refused}); stand-ins shown, nothing retried` : "")));
    me.said = true;
    if (!off && t.bytes > 0) log("⛔ A FULL-SIZE PICTURE WAS DOWNLOADED FROM THE STORE. This tool is not guarded on every page: fix it before the next run.");
    return off || t.bytes === 0;
  };
  const me = { patterns: all, owns, report, tally, counts, said: false };
  if (atExit) { guards.push(me); hookExit(); }
  return me;
}
