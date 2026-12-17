// "The picture reading should be smarter!!" (Andy, 2026-12-16, after: "I had to clean a lot to make it make sense").
// What the reader is known to get wrong, mended (an O or an l inside a ZIP or a phone, "gmial", the @ read as a euro);
// names and towns written in mixed capitals set the usual way; a state read one letter off put right by its ZIP;
// Spanish labels and sign-offs; the boxes it was least sure of named; a photo's light evened out and, when the reader is
// unsure, read once more straightened.
//
// Measured on 28 made-up pictures (tests/fixtures/picture-reading/: chats light and dark, emails, notes, printed cards
// and handwriting on paper, tape, a sticky note and a dark table; every person, phone, email and address INVENTED;
// answers.json holds what each says). Each was read in a real browser by the real reader, before and after;
// reads.json keeps what it read, so the reading is checked here without tesseract. Before: 163 of 208 boxes right.
// After: 200 (the eight left are the reader's own: an accent it never saw, a digit it never read).
// Spanish first (2026-12-16: "¡Hola!" read "jHola!", "Solís" "Solis"): the reader asks Spanish first, then English, and
// each picture was read again (reads.json, "spanishFirst"): 205 of 208, every accent kept, every email's @ still read.
// Run: node --test tests/pictureSmarter.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { component, draw, load, part, read, settle } from "./parts/screen.js";
import { AI_OFF, ordersTab, readDetailsOn } from "./parts/adminScreens.js";

const DIR = "tests/fixtures/picture-reading/";
const pc = await load("src/lib/pasteContact.js");
const prep = await load("src/lib/picturePrep.js");
const { guessContact, tidyText } = pc;
const fromPicture = (text) => guessContact(tidyText(text), { picture: true }).fields;
const ANSWERS = JSON.parse(read(DIR + "answers.json"));
const READS = JSON.parse(read(DIR + "reads.json"));

// How a box is compared: a street without its commas and full stops, an email in lower case, a phone by its digits.
const SAME = {
  street: (s) => String(s || "").toLowerCase().replace(/[.,]/g, "").replace(/°/g, "º").replace(/\s+/g, " ").trim(),
  email: (s) => String(s || "").toLowerCase(),
  phone: (s) => String(s || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""),
};
const right = (k, got, want) => {
  if (k === "country" && /^(USA|United States)$/.test(want)) return /^(USA|United States|US)$/i.test(String(got || ""));
  const f = SAME[k] || ((x) => String(x ?? ""));
  return f(got) === f(want);
};
function score(which) {
  let got = 0, all = 0;
  const missed = {};
  for (const [name, want] of Object.entries(ANSWERS)) {
    const f = fromPicture(READS[name][which]);
    for (const k of Object.keys(want).filter((x) => x !== "kind")) {
      all++;
      if (right(k, f[k], want[k])) got++; else (missed[name] ||= []).push(k);
    }
  }
  return { got, all, missed };
}

// ── The made-up pictures ──
test("28 made-up pictures, each with what it says and what the reader read; small, and no real collector among them", () => {
  const pics = readdirSync(new URL("../" + DIR, import.meta.url)).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort();
  assert.ok(pics.length >= 25, `at least 25 pictures (${pics.length})`);
  assert.deepEqual(Object.keys(ANSWERS).sort(), pics, "an answer for every picture, a picture for every answer");
  assert.deepEqual(Object.keys(READS).sort(), pics, "what the reader read, for every picture");
  for (const p of pics) assert.ok(statSync(new URL("../" + DIR + p, import.meta.url)).size < 200_000, `${p} is under 200 KB`);
  const kinds = Object.values(ANSWERS).map((a) => a.kind).join(" ");
  for (const k of [/dark/i, /light/i, /Handwriting/, /Photo of a printed/, /Spanish/]) assert.match(kinds, k);
  for (const a of Object.values(ANSWERS)) if (a.email) assert.match(a.email, /@([a-z0-9-]+\.)*example\.(com|net|org|co\.uk)$/, "invented emails only");
  for (const a of Object.values(ANSWERS)) if (a.phone && /^1?\d{10}$/.test(a.phone)) assert.match(a.phone, /^1?\d{3}555\d{4}$/, "US phones from the 555 range only");
});

test("English first, as the reader read until 2026-12-16: 200 of the 208 boxes right; the eight left are what it never saw", () => {
  const { got, all, missed } = score("after");
  assert.equal(all, 208);
  assert.ok(got >= 200, `${got} of ${all}`);
  assert.deepEqual(missed, {
    "wa-dark-cr-es.png": ["last"], "note-typed-cr.png": ["last"], "hand-spanish-cr.jpg": ["last"],
    "hand-mixed-caps.jpg": ["street"], "hand-blue-tilted.jpg": ["street", "zip"], "hand-five-lines.jpg": ["email"],
  });
  // Each of those is the reader's own: the accent, the digit, the line are not in what it read.
  assert.doesNotMatch(READS["wa-dark-cr-es.png"].after, /Solís/);
  assert.doesNotMatch(READS["note-typed-cr.png"].after, /Ramírez/);
  assert.doesNotMatch(READS["hand-spanish-cr.jpg"].after, /Jiménez/);
  assert.doesNotMatch(READS["hand-blue-tilted.jpg"].after, /640|60201/);
  assert.doesNotMatch(READS["hand-five-lines.jpg"].after, /@/);
});

test("SPANISH FIRST (2026-12-16): 205 of the 208 boxes right; Solís, Ramírez and Jiménez keep their accents, ¡Hola! its ¡", () => {
  const { got, all, missed } = score("spanishFirst");
  assert.equal(all, 208);
  assert.ok(got >= 205, `${got} of ${all}`);
  assert.deepEqual(missed, { "hand-mixed-caps.jpg": ["street"], "hand-blue-tilted.jpg": ["street"], "hand-five-lines.jpg": ["email"] });
  const cr = READS["wa-dark-cr-es.png"];
  assert.match(cr.spanishFirst, /^¡Hola! Me encantó la pieza del$/m);
  assert.match(cr.after, /^jHola! Me encant la pieza del$/m, "control: English first read it jHola!");
  assert.match(cr.spanishFirst, /^Nombre: Valeria Solís Araya$/m);
  assert.match(READS["note-typed-cr.png"].spanishFirst, /^Envío\n+José\n+Ramírez Quesada$/m);
  assert.match(READS["hand-spanish-cr.jpg"].spanishFirst, /^Mariana Jiménez$/m);
  assert.deepEqual([fromPicture(cr.spanishFirst).first, fromPicture(cr.spanishFirst).last], ["Valeria", "Solís Araya"]);
  for (const [name, r] of Object.entries(READS)) {
    if (/@/.test(r.after)) assert.match(r.spanishFirst, /@/, `${name}: the email's @ still read (English is still asked)`);
    assert.equal(r.spanishFirst, r.spanishFirst.normalize("NFC"), `${name}: one letter for each accent`);
  }
  // The box shows what was read as it was read: "¡Hola!" stays "¡Hola!".
  assert.equal(tidyText("¡Hola! Soy Marta Solís\n14 Calle Peña, Miami FL 33101"), "¡Hola! Soy Marta Solís\n14 Calle Peña, Miami FL 33101");
});

// The reader itself, started with a stand-in for tesseract.js: which languages it asks for, in what order, from where.
test("SPANISH FIRST: the reader is started with Spanish, then English: the same two files it always kept, nothing more to download", async () => {
  const asked = [];
  const worker = { setParameters: async () => {}, recognize: async () => ({ data: { text: "¡Hola! Soy Marta Solís", confidence: 91 } }), terminate: async () => {} };
  const Tesseract = { createWorker: async (...a) => { asked.push(a); return worker; }, OEM: { LSTM_ONLY: 1 }, PSM: { AUTO: "3" } };
  const ctx = { drawImage() {}, putImageData() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }) };
  const was = { window: globalThis.window, document: globalThis.document, createImageBitmap: globalThis.createImageBitmap, setTimeout: globalThis.setTimeout };
  Object.assign(globalThis, {
    window: { location: { origin: "https://fonkiart.example" } },
    document: { createElement: () => ({ getContext: () => ctx }) },
    createImageBitmap: async () => ({ width: 600, height: 200, close() {} }),
    // The reader is put away a minute after a picture: not a minute this test waits for.
    setTimeout: (f, ms) => { const t = was.setTimeout(f, ms); t.unref?.(); return t; },
  });
  try {
    const { readPicture } = await part("src/lib/readPicture.js", { "tesseract.js/dist/tesseract.esm.min.js": { default: Tesseract }, "./picturePrep.js": prep });
    assert.equal(await readPicture(new Blob(["made up"], { type: "image/png" })), "¡Hola! Soy Marta Solís", "control: the stand-in was read");
    assert.equal(asked.length, 1);
    const [langs, , opts] = asked[0];
    assert.deepEqual(langs, ["spa", "eng"], "Spanish first, then English");
    assert.equal(opts.langPath, "https://fonkiart.example/ocr/lang", "the site's own two files");
    assert.equal(opts.cachePath, "fonkiart-ocr-1", "kept under the same name: a device that has them fetches nothing again");
  } finally { for (const [k, v] of Object.entries(was)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
  const kept = readdirSync(new URL("../public/ocr/lang/", import.meta.url)).filter((f) => f.endsWith(".traineddata.gz")).sort();
  assert.deepEqual(kept, ["eng.traineddata.gz", "spa.traineddata.gz"], "the same two languages: nothing added");
});

test("a state's I read as a bar before its ZIP (\"Evanston, |L 60201\") is the I; a bar anywhere else is left as it is", () => {
  assert.equal(tidyText("Evanston, |L 60201"), "Evanston, IL 60201");
  assert.equal(tidyText("Boise,|D 83702"), "Boise,ID 83702");
  for (const keep of ["Name | Phone", "a |A c", "Tel: | 305 555 0100"]) assert.equal(tidyText(keep), keep);
  assert.match(READS["hand-blue-tilted.jpg"].spanishFirst, /\|L 60201/, "control: what the reader read");
  assert.deepEqual([fromPicture(READS["hand-blue-tilted.jpg"].spanishFirst).state, fromPicture(READS["hand-blue-tilted.jpg"].spanishFirst).zip], ["IL", "60201"]);
});

test("even what the reader read before is placed better: 190 of 208, where it was 163", () => {
  assert.ok(score("before").got >= 190, `${score("before").got} of 208`);
});

test("read again, the kept text is the same: the mends never mend twice", () => {
  for (const r of Object.values(READS)) for (const t of [r.before, r.after, r.spanishFirst]) assert.equal(tidyText(tidyText(t)), tidyText(t));
});

// ── What the reader gets wrong, mended ──
test("an O, an l, an S, a ! or a ] inside a ZIP or a phone becomes its digit; words and street numbers are left alone", () => {
  assert.equal(tidyText("Miami, FL 331O1"), "Miami, FL 33101");
  assert.equal(tidyText("305 555 Ollg"), "305 555 0119");
  assert.equal(tidyText("802-555-013]"), "802-555-0131");
  assert.equal(tidyText("8899-221!"), "8899-2211");
  assert.equal(tidyText("Heredia, 4olol"), "Heredia, 40101");
  for (const keep of ["I-95 Exit 4", "Room 12B", "APT 4S", "Suite 1210", "Oslo Lisboa Sol", "Lot 5 Sol Rd", "Calle 5, Avenida 3"]) assert.equal(tidyText(keep), keep);
  const five = "Camila\nOrtiz\n230 Bayview Ave, Tavernier, FL 33O70\n305 555 Ollg";
  assert.equal(fromPicture(five).zip, "33070");
  assert.equal(fromPicture(five).phone, "305 555 0119");
  assert.notEqual(guessContact(five).fields.zip, "33070", "typed or pasted text is taken as written");
});

test("an email the reader broke: gmial, .con, the @ read as a euro, an E or a bracket; real domains are kept", () => {
  assert.equal(tidyText("ana@gmial.com"), "ana@gmail.com");
  assert.equal(tidyText("bob@gmai1.con"), "bob@gmail.com");
  assert.equal(tidyText("cy@hotmial.com"), "cy@hotmail.com");
  assert.equal(tidyText("Correo: esteban.vargas € example.com"), "Correo: esteban.vargas@example.com");
  assert.equal(tidyText("priya E ramandesign.example.com"), "priya@ramandesign.example.com");
  assert.equal(tidyText("ana (Q example.com"), "ana@example.com");
  for (const keep of ["carl@email.com", "yo@hotmail.es", "x@ymail.com", "me@yahoo.co.uk", "It was 50€ amazon.com"]) assert.equal(tidyText(keep), keep);
  assert.equal(fromPicture("Priya Raman\n600 Brickell Ave\nMiami, FL 33131\npriya E ramandesign.example.com").email, "priya@ramandesign.example.com");
});

// ── The ZIP knows its state ──
test("a US ZIP knows its state, offline; a state read one letter off its ZIP is put right", () => {
  assert.deepEqual(["33101", "05401", "00901", "99501", "10001", "90210", "60201"].map(pc.zipState), ["FL", "VT", "PR", "AK", "NY", "CA", "IL"]);
  assert.equal(pc.zipState("34000"), null, "a range with no state");
  assert.equal(pc.zipState("1234"), null);
  assert.equal(fromPicture("Ana Demo\n5 Elm Ct\nMiami, EL 33101").state, "FL");
  assert.equal(guessContact("Ana Demo\n5 Elm Ct\nMiami, EL 33101").fields.state, "FL", "\"EL\" is no state: the ZIP's own");
  assert.equal(fromPicture("Sam Whitaker\n52 Elm Street\nBurlington, UT 05401").state, "VT", "UT over a Vermont ZIP: Vermont");
  assert.equal(guessContact("Sam Whitaker\n52 Elm Street\nBurlington, UT 05401").fields.state, "UT", "typed, it is taken as written");
  assert.equal(fromPicture("Ana Demo\n5 Elm Ct\nMiami, CA 33101").state, "CA", "two letters apart is a real choice, not a slip");
});

// ── Names and towns, set the usual way ──
test("from a picture, names and towns in mixed capitals are set the usual way; Mc, O', van der, IslaMorada and III kept", () => {
  const f = fromPicture("GRACE MiLLeR\n917 W Harbor Dr\nBig PINE Key, FL 33043");
  assert.deepEqual([f.first, f.last, f.city], ["Grace", "Miller", "Big Pine Key"]);
  assert.equal(fromPicture("Lena Park\n23 Bay Rd\nSaUsalito, CA 94965").city, "Sausalito");
  assert.equal(fromPicture("Mary O'BRIEN\n12 Main St\nIslaMorada, FL 33036").last, "O'Brien");
  assert.equal(fromPicture("Mary O'BRIEN\n12 Main St\nIslaMorada, FL 33036").city, "IslaMorada");
  assert.equal(fromPicture("Tom McAllister\n9 Bay Rd\nMiami, FL 33101").last, "McAllister");
  assert.equal(fromPicture("Ludwig van der Rohe\n12 Main St\nla jolla, CA 92037").last, "van der Rohe");
  assert.equal(fromPicture("Ludwig van der Rohe\n12 Main St\nla jolla, CA 92037").city, "La Jolla");
  assert.equal(fromPicture("Ana-maria SMITH-JONES III\n5 Elm Ct\nMiami, FL 33101").last, "Smith-Jones III");
  assert.equal(guessContact("GRACE MiLLeR\n917 W Harbor Dr\nBig PINE Key, FL 33043").fields.last, "MiLLeR", "typed, as written");
});

test("a name is not a sentence, a subject line, a username or a title; the one written with its accents wins", () => {
  const mail = fromPicture("The coral reef triptych\nPriya Raman to me - Dec 12, 2026, 9:31 AM\nHello Aliana,\nBest,\nPriya Raman\n600 Brickell Ave, Suite 1210\nMiami, FL 33131");
  assert.deepEqual([mail.first, mail.last], ["Priya", "Raman"]);
  const ig = fromPicture("andres.gtz\nActivo ahora\nAndrés Gutiérrez\nCalle Morelos 45\nGuadalajara, Jalisco 44100\nMéxico");
  assert.deepEqual([ig.first, ig.last], ["Andrés", "Gutiérrez"]);
  const wa = fromPicture("Sofia Herrera\nen linea\n¡Hola! Te paso mis datos:\nSofía Herrera\nCalle 50, Torre Global, Piso 12\nCiudad de Panamá\nPanamá");
  assert.equal(wa.first, "Sofía");
  const sig = guessContact("Ing. Esteban Vargas Mora\nCalle 7, San Pedro\nCosta Rica").fields;
  assert.deepEqual([sig.first, sig.last], ["Esteban", "Vargas Mora"]);
  assert.deepEqual(guessContact("Ludwig van der Rohe\n12 Main St\nChicago, IL 60601").fields.last, "van der Rohe", "van der is part of the name");
});

// ── Spanish, Britain, Canada, Costa Rica ──
test("Spanish labels and sign-offs: Nombre completo, Dirección de envío, Correo electrónico, Tel., Cel; Un saludo goes", () => {
  const f = guessContact("Un saludo,\nNombre completo: Lucía Navarro Gil\nDirección de envío: Calle Mayor 5\nCiudad: Madrid\nCódigo postal: 28013\nPaís: España\nCorreo electrónico: lucia@example.com\nTel.: +34 600 555 019").fields;
  assert.deepEqual(f, { first: "Lucía", last: "Navarro Gil", email: "lucia@example.com", phone: "+34 600 555 019", street: "Calle Mayor 5", city: "Madrid", zip: "28013", country: "España" });
  assert.equal(guessContact("Cel: 8899 2211").fields.phone, "8899 2211");
  assert.deepEqual(guessContact("Para: Isabel Cordero\nAvenida Central 455\nCartago, 30101\nCosta Rica").fields.first, "Isabel");
  assert.equal(guessContact("Atentamente,\nAna Demo\n5 Elm Ct\nMiami, FL 33101").left.length, 0);
});

test("the postcode before the town (28001 Madrid), London W2 4BH, Toronto ON M5V 2T6, and a Costa Rican province", () => {
  const es = guessContact("Lucía Navarro Gil\nCalle de Velázquez 27, 3º B\n28001 Madrid\nEspaña").fields;
  assert.deepEqual([es.street, es.zip, es.city], ["Calle de Velázquez 27, 3º B", "28001", "Madrid"]);
  const uk = guessContact("Harriet Ashford\n14 Kensington Gardens Sq\nLondon W2 4BH\nUnited Kingdom").fields;
  assert.deepEqual([uk.city, uk.zip, uk.country], ["London", "W2 4BH", "United Kingdom"]);
  const ca = guessContact("Mia Tremblay\n88 King St W\nToronto ON M5V 2T6\nCanada").fields;
  assert.deepEqual([ca.city, ca.state, ca.zip], ["Toronto", "ON", "M5V 2T6"]);
  const cr = guessContact("José Ramírez Quesada\n150 m sur del parque, Santa Ana, San José\n10901, Costa Rica").fields;
  assert.deepEqual([cr.street, cr.city, cr.state, cr.zip], ["150 m sur del parque", "Santa Ana", "San José", "10901"]);
});

// ── The boxes to check first ──
test("the boxes holding the words the reader was least sure of are named, and a value that cannot be right is too", () => {
  const f = { first: "Grace", last: "Miller", street: "917 W Harbor Dr", city: "Big Pine Key", state: "FL", zip: "33043", phone: "305 555 0119", country: "USA" };
  assert.deepEqual(pc.doubtfulKeys(f, ["MiLLeR", "Harbor"]), ["last", "street"]);
  assert.deepEqual(pc.doubtfulKeys(f, ["Ollg"]), ["phone"], "a doubted word is found again once mended");
  assert.deepEqual(pc.doubtfulKeys(f, []), []);
  assert.deepEqual(pc.doubtfulKeys({ first: "Ma", state: "EL", zip: "331392" }, []), ["state", "zip"], "no such state; six digits");
  assert.deepEqual(pc.doubtfulKeys({ city: "Guadalajara", state: "Jalisco", zip: "44100" }, []), [], "a state written out is no slip");
  assert.deepEqual(pc.doubtfulKeys({ city: "Toronto", state: "ON", zip: "M5V 2T6" }, []), []);
  assert.deepEqual(pc.doubtfulKeys({ phone: "305 55" }, []), ["phone"]);
});

test("Orders: a picture read with slips fills the boxes mended, and the message names the boxes to check first", async () => {
  const slips = "GRACE MiLLeR\n917 W Harbor Dr\nBig PINE Key, EL 33O43\n3O5-555-O142\ngrace.miller@gmial.com";
  const { screen } = await ordersTab({ Orders: [], Clients: [] }, { readPicture: async () => ({ text: slips, doubts: ["MiLLeR", "Harbor"] }) });
  screen.find((n) => n.props["aria-label"] === "From a picture")[0].props.onClick(); await settle();
  const dialog = screen.find((n) => n.props.role === "dialog")[0];
  const input = screen.find((n) => n.type === "input" && n.props.type === "file" && !n.props.capture, dialog)[0];
  input.props.onChange({ target: { files: [new File([new Uint8Array([137, 80, 78, 71])], "note.jpg", { type: "image/jpeg" })], value: "x" } }); await settle();
  const box = (ph) => screen.find((n) => n.type === "input" && n.props.placeholder === ph)[0].props.value;
  assert.deepEqual(["e.g. Jane", "e.g. Smith", "e.g. 123 Main St", "e.g. Miami", "e.g. 33101", "e.g. +1 305 000 0000", "e.g. jane@email.com"].map(box),
    ["Grace", "Miller", "917 W Harbor Dr", "Big Pine Key", "33043", "305-555-0142", "grace.miller@gmail.com"]);
  assert.equal(box("e.g. FL"), "Florida", "EL over a Florida ZIP");
  assert.match(screen.text(), /Marked in pink; check them against the picture, then save\. Hardest to read: last name and street\. Check those first\./);
  screen.close();
});

test("the window asks the reader for its doubts and hands them on; a reader that gives only text still works", async () => {
  const pictureIn = (await load("src/lib/pictureText.js")).pictureIn, textIn = (await load("src/lib/pictureText.js")).textIn;
  for (const gives of [{ text: "Ana Demo", doubts: ["Demo"] }, "Ana Demo"]) {
    const asked = [], got = [];
    const pictureText = { readPictureText: async (f, step, opts) => { asked.push(opts); return gives; }, pictureIn, textIn };
    const Intake = await component("src/admin/PictureIntake.jsx", { "../lib/pictureText": pictureText, "../lib/aiReader": AI_OFF, "../lib/readDetails": await readDetailsOn(pictureText) });
    const screen = draw(Intake, { what: "order", onRead: (r) => got.push(r) });
    await settle();
    screen.find((n) => n.props["aria-label"] === "From a picture")[0].props.onClick(); await settle();
    const input = screen.find((n) => n.type === "input" && n.props.type === "file" && !n.props.capture)[0];
    input.props.onChange({ target: { files: [new File([new Uint8Array([1])], "a.png", { type: "image/png" })], value: "x" } }); await settle();
    assert.deepEqual(asked, [{ detail: true }]);
    assert.equal(got[0].text, "Ana Demo");
    assert.deepEqual(got[0].doubts, typeof gives === "string" ? [] : ["Demo"]);
    screen.close();
  }
  assert.match(read("src/lib/pictureText.js"), /readPicture\(file, onStep, opts\)/, "the wish is passed on to the reader");
});

// ── A photo, made ready ──
const flat = (w, h) => { const d = new Uint8ClampedArray(w * h * 4).fill(255); for (let i = 0; i < w * h; i += 37) d.fill(20, i * 4, i * 4 + 3); return d; };
const grainy = (w, h, light = (x) => 200) => {
  const d = new Uint8ClampedArray(w * h * 4); let s = 7;
  for (let i = 0; i < w * h; i++) { s = (s * 16807) % 2147483647; const v = Math.max(0, Math.min(255, light(i % w) + (s % 31) - 15)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  return d;
};
test("a screenshot is told from a photo by its flat colour", () => {
  assert.equal(prep.isPhoto(flat(300, 200), 300, 200), false);
  assert.equal(prep.isPhoto(grainy(300, 200), 300, 200), true);
});

test("a photo's light is evened out: paper in shadow goes white, the ink stays dark", () => {
  const w = 360, h = 240;
  // Paper lit from the left (230) into shadow on the right (110), with a dark stroke of ink across it.
  const d = grainy(w, h, (x) => 230 - (120 * x) / w);
  for (let y = 118; y < 122; y++) for (let x = 20; x < 340; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = (230 - (120 * x) / w) * 0.25; }
  prep.evenLight(d, w, h);
  const at = (x, y) => d[(y * w + x) * 4];
  assert.ok(at(30, 40) > 220 && at(330, 40) > 220, `paper white in light and in shadow (${at(30, 40)}, ${at(330, 40)})`);
  assert.ok(at(30, 120) < 40 && at(330, 120) < 40, `ink dark in light and in shadow (${at(30, 120)}, ${at(330, 120)})`);
});

test("lines the reader was nearly blind on are left out; the words it doubted are listed", () => {
  const word = (text, confidence) => ({ text, confidence });
  const line = (words, confidence) => ({ text: words.map((w) => w.text).join(" ") + "\n", confidence, words });
  const blocks = [{ paragraphs: [{ lines: [line([word("Ana", 95), word("Demo", 52)], 80), line([word("~", 10), word("|:", 12)], 11)] }] },
    { paragraphs: [{ lines: [line([word("5", 90), word("Elm", 91), word("Ct", 61)], 85)] }] }];
  assert.deepEqual(prep.wordsRead(blocks), { text: "Ana Demo\n\n5 Elm Ct", doubts: ["Demo", "Ct"] });
  assert.deepEqual(prep.wordsRead([]), { text: "", doubts: [] });
});

// ── The reader: a screenshot read once; a photo evened, and read again straightened only when unsure ──
async function reader(confs) {
  const calls = [], drawn = [];
  const fake = {
    OEM: { LSTM_ONLY: 1 }, PSM: { AUTO: "3" },
    createWorker: async () => ({
      setParameters: async () => {},
      terminate: async () => {},
      recognize: async (canvas, opts, out) => {
        calls.push({ opts, out });
        const c = confs[calls.length - 1];
        return { data: { confidence: c, text: `read ${calls.length}`, blocks: [{ paragraphs: [{ lines: [{ text: `read ${calls.length}\n`, confidence: c, words: [{ text: "read", confidence: 95 }, { text: String(calls.length), confidence: c }] }] }] }] } };
      },
    }),
  };
  globalThis.window = { ...(globalThis.window || {}), location: { origin: "https://shop.example" } };
  globalThis.createImageBitmap = async (blob) => ({ width: 300, height: 200, kind: blob.kind, close() {} });
  globalThis.document = { ...(globalThis.document || {}), createElement: () => {
    let kind = null;
    const ctx = { drawImage: (b) => { kind = b.kind; }, getImageData: (x, y, w, h) => ({ data: kind === "photo" ? grainy(w, h) : flat(w, h) }), putImageData: () => drawn.push(kind) };
    return { getContext: () => ctx };
  } };
  const mod = await part("src/lib/readPicture.js", { "tesseract.js/dist/tesseract.esm.min.js": { default: fake }, "./picturePrep.js": prep });
  // The reader is put away a minute after the last picture: that timer must not hold the tests open.
  const was = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms, ...a) => { const t = was(f, ms, ...a); t?.unref?.(); return t; };
  return { mod, calls, drawn, done: () => { globalThis.setTimeout = was; } };
}

test("the reader: a screenshot is read once, as before; with detail asked, the doubted words come too", async () => {
  const { mod, calls, drawn, done } = await reader([60]);
  try {
    assert.equal(await mod.readPicture({ kind: "screen" }), "read 1", "a string, as before, when nothing more is asked");
    assert.equal(calls.length, 1, "unsure or not, a screenshot is read once");
    assert.deepEqual(calls[0].opts, {});
    assert.deepEqual(calls[0].out, { text: true, blocks: true });
    assert.deepEqual(drawn, [], "a light screenshot is drawn as it is");
  } finally { done(); }
  const again = await reader([90]);
  // photo: false (2026-12-16): a screenshot never goes on to the handwriting reader (src/lib/aiReader.js).
  try { assert.deepEqual(await again.mod.readPicture({ kind: "screen" }, undefined, { detail: true }), { text: "read 1", doubts: [], photo: false }); } finally { again.done(); }
});

test("the reader: a photo is evened out; read sure, once; read unsure, once more straightened, keeping the surer", async () => {
  const sure = await reader([90]);
  try {
    assert.equal(await sure.mod.readPicture({ kind: "photo" }), "read 1");
    assert.equal(sure.calls.length, 1);
    assert.deepEqual(sure.drawn, ["photo"], "its light evened out before it is read");
  } finally { sure.done(); }
  const better = await reader([62, 84]);
  try {
    assert.deepEqual(await better.mod.readPicture({ kind: "photo" }, undefined, { detail: true }), { text: "read 2", doubts: [], photo: true });
    assert.deepEqual(better.calls.map((c) => c.opts), [{}, { rotateAuto: true }], "the second reading straightened");
  } finally { better.done(); }
  const worse = await reader([62, 40]);
  try {
    assert.deepEqual(await worse.mod.readPicture({ kind: "photo" }, undefined, { detail: true }), { text: "read 1", doubts: ["1"], photo: true });
  } finally { worse.done(); }
});
