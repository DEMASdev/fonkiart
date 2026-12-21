// The picture guard for test browsers (tools/test-browser/pictures.mjs; Andy, 2026-12-21): a test browser never
// downloads a full-size picture from the shop's store. Nothing here touches the network: the shop's resizer is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pictureGuard, STORE } from "../tools/test-browser/pictures.mjs";

const ART = (n) => `https://${STORE}/storage/v1/object/public/art/${n}.jpg`;
const rig = async ({ refuse = false } = {}) => {
  const sent = []; const on = []; const asked = [];
  const send = async (method, params) => { sent.push({ method, params }); return {}; };
  const fetchImpl = async (url) => { asked.push(String(url)); return refuse ? new Response("no", { status: 403 }) : new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/webp" } }); };
  const said = [];
  const pics = await pictureGuard(send, on, { small: mkdtempSync(join(tmpdir(), "small-copies-")), fetchImpl, gapMs: 0, log: (line) => said.push(line), atExit: false });
  const answers = (id) => sent.filter((c) => c.params?.requestId === id);
  const fire = async (d) => { on.forEach((f) => f(d)); await new Promise((r) => setImmediate(r)); };
  // A paused request is done when the guard has answered it: wait for the answer itself, never for a length of time.
  const paused = async (id, url, method = "GET") => {
    await fire({ method: "Fetch.requestPaused", params: { requestId: id, networkId: `n-${id}`, request: { url, method } } });
    for (let i = 0; i < 1000 && !answers(id).length; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(answers(id).length, 1, `the guard answers request ${id}, once`);
  };
  const typeOf = (c) => c.params.responseHeaders.find((h) => h.name === "content-type").value;
  return { sent, asked, said, pics, fire, paused, answers, typeOf };
};

test("PICTURE GUARD: a picture asked from the store is answered here with a small copy, fetched once", async () => {
  const r = await rig();
  assert.ok(r.sent.some((c) => c.method === "Fetch.enable" && c.params.patterns.some((p) => p.urlPattern.includes(`${STORE}/storage/`))), "the store's pictures are caught");
  await r.paused("a", ART("one"));
  const [a] = r.answers("a");
  assert.equal(a.method, "Fetch.fulfillRequest");
  assert.equal(r.typeOf(a), "image/webp");
  assert.equal(r.asked.length, 1);
  assert.ok(r.asked[0].startsWith("https://fonkiart.com/_vercel/image?url=") && r.asked[0].includes(encodeURIComponent(ART("one"))), "the small copy comes from the shop's own resizer");
  await r.paused("b", ART("one"));
  assert.equal(r.answers("b")[0].method, "Fetch.fulfillRequest");
  assert.equal(r.asked.length, 1, "the second time it comes from disk");
  assert.equal(r.pics.counts.disk, 1);
  assert.equal(r.pics.owns(ART("one")), true);
  assert.equal(r.pics.owns("http://localhost:4699/api/admin"), false);
});

test("PICTURE GUARD: the resizer's own address is answered at the width the page asked for", async () => {
  const r = await rig();
  await r.paused("a", `http://localhost:4699/_vercel/image?url=${encodeURIComponent(ART("two"))}&w=320&q=75`);
  assert.equal(r.answers("a")[0].method, "Fetch.fulfillRequest");
  assert.ok(r.asked[0].endsWith("&w=320&q=75"));
});

test("PICTURE GUARD: a resizer request for a picture that is not the store's is let through", async () => {
  const r = await rig();
  await r.paused("a", `http://localhost:4699/_vercel/image?url=${encodeURIComponent("http://localhost:4699/walk-art/note.jpg")}&w=640&q=75`);
  assert.equal(r.answers("a")[0].method, "Fetch.continueRequest");
  assert.equal(r.asked.length, 0);
});

test("PICTURE GUARD: when the shop refuses, a stand-in is shown and the shop is not asked again", async () => {
  const r = await rig({ refuse: true });
  await r.paused("a", ART("three"));
  await r.paused("b", ART("four"));
  assert.equal(r.typeOf(r.answers("a")[0]), "image/svg+xml");
  assert.equal(r.typeOf(r.answers("b")[0]), "image/svg+xml");
  assert.equal(r.asked.length, 1, "one refusal ends the asking for this run");
  assert.equal(r.pics.counts.standIn, 2);
});

test("PICTURE GUARD: an upload to the store is stopped", async () => {
  const r = await rig();
  await r.paused("a", `https://${STORE}/storage/v1/object/upload/sign/art/new.jpg`, "PUT");
  assert.equal(r.answers("a")[0].method, "Fetch.fulfillRequest");
  assert.equal(r.typeOf(r.answers("a")[0]), "application/json");
  assert.equal(r.asked.length, 0);
  assert.equal(r.pics.counts.uploads, 1);
});

test("PICTURE GUARD: the count passes when every picture was answered here, and fails when one got through", async () => {
  const ok = await rig();
  await ok.paused("a", ART("five"));
  await ok.fire({ method: "Network.requestWillBeSent", params: { requestId: "n-a", request: { url: ART("five") } } });
  await ok.fire({ method: "Network.loadingFinished", params: { requestId: "n-a", encodedDataLength: 3 } });
  await ok.fire({ method: "Network.requestWillBeSent", params: { requestId: "n-data", request: { url: `https://${STORE}/rest/v1/Artworks?select=*` } } });
  await ok.fire({ method: "Network.loadingFinished", params: { requestId: "n-data", encodedDataLength: 900 } });
  assert.equal(ok.pics.report(), true, "the catalogue is data, not a picture");
  const bad = await rig();
  await bad.fire({ method: "Network.requestWillBeSent", params: { requestId: "n-x", request: { url: ART("six") } } });
  await bad.fire({ method: "Network.loadingFinished", params: { requestId: "n-x", encodedDataLength: 5000000 } });
  assert.equal(bad.pics.tally().bytes, 5000000);
  assert.equal(bad.pics.report(), false);
  assert.ok(bad.said.some((line) => line.includes("FULL-SIZE PICTURE WAS DOWNLOADED")), "and it says so in plain words");
});
