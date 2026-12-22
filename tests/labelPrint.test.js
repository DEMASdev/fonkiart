// "Print label", 20% smaller. Andy, 2026-12-21: "when printing the shipping label it should be 20% smaller than the
// actual size it has plz". The server redraws the label at 80% of its size, centred on a page of the SAME size and
// turn (api/_lib/labelPrint.js), so it prints 80% of before whether the printer fits the page or prints it as it is,
// and keeps it, private, as the label to print (api/_lib/shipping.js shipLabelPrint), opened by a two-minute link.
// MADE-UP labels only (made here with pdf-lib: "DEMO COLLECTOR, 1 EXAMPLE WAY"); no label is bought, no server reached.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFArray, PDFDocument, StandardFonts, decodePDFRawStream, degrees, rgb } from "pdf-lib";
import { load, read } from "./parts/screen.js";

async function madeUpLabel({ size = [288, 432], turn = 0, pages = 1 } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage(size);
    page.setRotation(degrees(turn));
    page.drawRectangle({ x: 4, y: 4, width: size[0] - 8, height: size[1] - 8, borderColor: rgb(0, 0, 0), borderWidth: 2 });
    page.drawText(`DEMO COLLECTOR ${i + 1}`, { x: 20, y: size[1] - 60, size: 18, font });
  }
  return doc.save();
}
// What a page draws, its streams decoded.
async function drawn(bytes) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const ops = streams.map((s) => new TextDecoder().decode(decodePDFRawStream(s).decode())).join("\n");
    return { size: [p.getWidth(), p.getHeight()], turn: p.getRotation().angle, ops };
  });
}
// Where and how big the label is drawn: the cm steps multiplied out.
const placed = (ops) => {
  let [a, d, e, f] = [1, 1, 0, 0];
  for (const m of ops.matchAll(/(-?[\d.]+) 0 0 (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) cm/g)) {
    const [sa, sd, se, sf] = m.slice(1).map(Number);
    [e, f] = [e + a * se, f + d * sf];
    [a, d] = [a * sa, d * sd];
  }
  return { scale: [a, d], at: [e, f], draws: /\/\S+ Do/.test(ops) };
};
const near = (x, y) => Math.abs(x - y) < 1e-6;

test("the label is redrawn at 80%, centred, on a page of the same size and turn, every page", async () => {
  const { smallerLabel, PRINT_SCALE } = await load("api/_lib/labelPrint.js");
  assert.equal(PRINT_SCALE, 0.8, "20% smaller");
  for (const [size, turn, pages] of [[[288, 432], 0, 1], [[612, 792], 90, 2], [[288, 432], 270, 1]]) {
    const before = await madeUpLabel({ size, turn, pages });
    const after = await drawn(await smallerLabel(before));
    assert.equal(after.length, pages, `${pages} page(s) in, ${pages} out`);
    for (const p of after) {
      assert.deepEqual([p.size, p.turn], [size, turn], "the page keeps its size and turn: \"fit to page\" can't stretch it back up");
      const { scale, at, draws } = placed(p.ops);
      assert.ok(draws, "the label itself is drawn");
      assert.ok(near(scale[0], 0.8) && near(scale[1], 0.8), `at 80%: ${scale}`);
      assert.ok(near(at[0], size[0] * 0.1) && near(at[1], size[1] * 0.1), `centred: ${at}`);
    }
  }
  // Control: the label as bought is drawn at full size, so the measure above reads a real change.
  const plain = (await drawn(await madeUpLabel()))[0];
  assert.deepEqual(placed(plain.ops).scale, [1, 1]);
  assert.match(plain.ops, /DEMO|Tj/, "control: the original's own drawing");
  await assert.rejects(smallerLabel(await madeUpLabel(), 0), /scale/);
  await assert.rejects(smallerLabel(new TextEncoder().encode("not a pdf")));
});

// The shop's private files, as supabase-js answers them, keeping bytes as bytes.
function fakeStore(files = {}) {
  const log = [];
  const db = {
    files, log,
    storage: {
      async createBucket() { return { data: {}, error: null }; },
      from: () => ({
        async download(p) { log.push(["download", p]); return files[p] == null ? { data: null, error: { message: "Object not found", statusCode: "404" } } : { data: new Blob([files[p]]), error: null }; },
        async upload(p, blob) { log.push(["upload", p]); files[p] = new Uint8Array(await blob.arrayBuffer()); return { data: { path: p }, error: null }; },
        async remove(paths) { log.push(["remove", ...paths]); for (const p of paths) delete files[p]; return { data: [], error: null }; },
        async list(dir) { return { data: Object.keys(files).filter((f) => f.startsWith(`${dir}/`)).map((f) => ({ name: f.slice(dir.length + 1) })), error: null }; },
        async createSignedUrl(p, seconds) { return files[p] == null ? { data: null, error: { message: "Object not found" } } : { data: { signedUrl: `https://store.example.test/sign/${p}?for=${seconds}` }, error: null }; },
      }),
    },
  };
  return db;
}
const note = (id, more = {}) => JSON.stringify({ state: "bought", orderId: String(id), carrier: "usps", trackingNumber: "9400100000000000000000", labelUrl: `https://deliver.example.test/label-${id}.pdf`, ...more });
const fakeShippo = (pdf) => { const asked = []; return { asked, async labelPdf(url) { asked.push(url); return pdf; } }; };

test("ship-label-print: the shop's copy (or Shippo's label without one), 20% smaller, kept private, a two-minute link", async () => {
  const { shipLabelPrint, labelPrintFile, LABEL_PRINTS_DIR } = await load("api/_lib/shipping.js");
  assert.deepEqual([LABEL_PRINTS_DIR, labelPrintFile(41)], ["ship-label-prints", "ship-label-prints/41.pdf"]);
  const label = await madeUpLabel();
  // A kept copy: it is the one used; Shippo is never asked.
  const db = fakeStore({ "ship-labels/41.json": note(41, { copy: "kept" }), "ship-label-pdfs/41.pdf": label, "ship-labels/42.json": note(42) });
  const shippo = fakeShippo(label);
  assert.deepEqual(await shipLabelPrint(db, { orderId: 41 }, { shippo }), { url: "https://store.example.test/sign/ship-label-prints/41.pdf?for=120", scale: 0.8 });
  assert.deepEqual(shippo.asked, []);
  assert.ok(near(placed((await drawn(db.files["ship-label-prints/41.pdf"]))[0].ops).scale[0], 0.8), "the kept print is the smaller one");
  assert.deepEqual(db.files["ship-label-pdfs/41.pdf"], label, "the copy itself is never changed");
  // No copy: Shippo's own label, once.
  assert.deepEqual(await shipLabelPrint(db, { orderId: 42 }, { shippo }), { url: "https://store.example.test/sign/ship-label-prints/42.pdf?for=120", scale: 0.8 });
  assert.deepEqual(shippo.asked, ["https://deliver.example.test/label-42.pdf"]);
  // Erased by Admin -> Privacy: never made again, Shippo never asked; nothing bought, nothing to print.
  db.files["ship-labels/43.json"] = note(43, { copy: "erased" });
  await assert.rejects(shipLabelPrint(db, { orderId: 43 }, { shippo }), (e) => e.status === 404 && /erased/.test(e.message));
  await assert.rejects(shipLabelPrint(db, { orderId: 44 }, { shippo }), (e) => e.status === 404 && /^No label was bought for this order\.$/.test(e.message));
  db.files["ship-labels/45.json"] = note(45, { labelUrl: null });
  await assert.rejects(shipLabelPrint(db, { orderId: 45 }, { shippo }), (e) => e.status === 404 && /Print it from your Shippo account/.test(e.message));
  assert.deepEqual([shippo.asked.length, Object.keys(db.files).filter((f) => f.startsWith("ship-label-prints/")).sort()], [1, ["ship-label-prints/41.pdf", "ship-label-prints/42.pdf"]]);
});

test("erased while it was made: the smaller label goes at once; Privacy's erase takes the smaller label with the copy", async () => {
  const { shipLabelPrint, eraseLabelCopies } = await load("api/_lib/shipping.js");
  const label = await madeUpLabel();
  const db = fakeStore({ "ship-labels/51.json": note(51, { copy: "kept" }), "ship-label-pdfs/51.pdf": label });
  // The erase lands between the label read and its print being kept.
  const shippo = fakeShippo(label);
  const download = db.storage.from().download;
  let reads = 0;
  db.storage.from = () => ({ ...fakeStore(db.files).storage.from(), download: async (p) => { if (p === "ship-labels/51.json" && ++reads === 2) db.files[p] = note(51, { copy: "erased" }); return download(p); } });
  await assert.rejects(shipLabelPrint(db, { orderId: 51 }, { shippo }), /erased/);
  assert.equal(db.files["ship-label-prints/51.pdf"], undefined, "not left behind");
  // The erase: both of a person's files go; nobody else's.
  const two = fakeStore({
    "ship-labels/61.json": note(61, { copy: "kept" }), "ship-label-pdfs/61.pdf": label, "ship-label-prints/61.pdf": label,
    "ship-labels/62.json": note(62, { copy: "kept" }), "ship-label-pdfs/62.pdf": label, "ship-label-prints/62.pdf": label,
  });
  assert.equal(await eraseLabelCopies(two, [61]), 2);
  assert.deepEqual(Object.keys(two.files).filter((f) => f.endsWith(".pdf")).sort(), ["ship-label-pdfs/62.pdf", "ship-label-prints/62.pdf"]);
  assert.equal(JSON.parse(new TextDecoder().decode(two.files["ship-labels/61.json"])).copy, "erased");
  assert.match(read("api/_lib/erasePerson.js"), /"ship-label-prints\/": "the same label made 20% smaller to print[^"]*NAME and ADDRESS; DELETED by the erase/);
});

test("Admin's Print label asks for the smaller label first; the full-size one (then Shippo's) only if it isn't made", () => {
  const panel = read("src/admin/ShipPanel.jsx");
  assert.match(panel, /adminAction\("ship-label-print", \{ orderId: order\.id \}\)\n\s*\.then\(\(r\) => go\(r\) \|\| fullSize\(\)\)\n\s*\.catch\(\(x\) => \{ console\.error\("Print label, 20% smaller:", x\?\.message \|\| x\); fullSize\(\); \}\);/);
  assert.match(panel, /const fullSize = \(\) => \(label\.kept \? adminAction\("ship-label-link", \{ orderId: order\.id \}\) : Promise\.resolve\(null\)\)/);
  assert.match(panel, /if \(\(!label\.kept && !label\.labelUrl\) \|\| typeof window === "undefined"/, "a label with only Shippo's link is made smaller too");
  const admin = read("api/admin.js");
  assert.ok(admin.indexOf('body.kind === "ship-label-print"') > admin.indexOf("Admin login required"), "after Admin's sign-in");
  assert.match(read("package.json"), /"pdf-lib": "1\.17\.1"/, "the one new library, pinned");
});
