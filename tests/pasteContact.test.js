// "Paste the collector's details" (Admin -> Orders -> New Order -> + New client; Andy, 2026-12-14: "there should be
// an intuitive text box area where i can paste info and try to guess organize the info of the new client then i can
// save or fix it"). src/lib/pasteContact.js reads a pasted block into the form's boxes, all in the browser.
// Every name, email, phone and address here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guessContact } from "../src/lib/pasteContact.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const g = (text) => guessContact(text);
const fields = (text) => g(text).fields;

const SHAPES = [
  ["an address label, one item a line", `Jane Smith
123 Main St
Miami, FL 33101
USA
jane.smith@example.com
(305) 555-0100`, { first: "Jane", last: "Smith", email: "jane.smith@example.com", phone: "(305) 555-0100", street: "123 Main St", city: "Miami", state: "FL", zip: "33101", country: "USA" }],

  ["one line with commas, ZIP+4 and +1 (305)", "Jane Smith, 123 Main St, Apt 4B, Miami, FL 33101-1234, USA, jane@example.com, +1 (305) 555-0100",
    { first: "Jane", last: "Smith", email: "jane@example.com", phone: "+1 (305) 555-0100", street: "123 Main St, Apt 4B", city: "Miami", state: "FL", zip: "33101-1234", country: "USA" }],

  ["no commas on the city line, the state written out, a Suite line", `Marco Sample
4500 Biscayne Blvd
Suite 210
Miami Florida 33137
United States
305.555.0199`, { first: "Marco", last: "Sample", phone: "305.555.0199", street: "4500 Biscayne Blvd, Suite 210", city: "Miami", state: "FL", zip: "33137", country: "USA" }],

  ["an email signature with junk around it", `Hi Aliana,
Thanks so much! Here are my details:
Elena Demo
88 Ocean Dr Apt 4B
Coral Gables, fla 33134
elena.demo@example.com
Sent from my iPhone`, { first: "Elena", last: "Demo", email: "elena.demo@example.com", street: "88 Ocean Dr Apt 4B", city: "Coral Gables", state: "FL", zip: "33134", country: "USA" }],

  ["the name written last-name first", `Smith, Jane
12 Palm Way
Naples, FL 34102
US`, { first: "Jane", last: "Smith", street: "12 Palm Way", city: "Naples", state: "FL", zip: "34102", country: "USA" }],

  ["an email inside a sentence and a phone with dots", `You can reach me at nora.fake@example.com anytime, or call 843.555.0142.
Nora Fake
21 King Street
Charleston, SC 29401`, { first: "Nora", last: "Fake", email: "nora.fake@example.com", phone: "843.555.0142", street: "21 King Street", city: "Charleston", state: "SC", zip: "29401", country: "USA" }],

  ["Michigan written out, a two-word city", `Sam Sample
900 Woodward Ave
Grand Rapids, Michigan 49503
United States of America`, { first: "Sam", last: "Sample", street: "900 Woodward Ave", city: "Grand Rapids", state: "MI", zip: "49503", country: "USA" }],

  ["MI and a two-word state's city", `Ines Demo
5 Elm Ct
Ann Arbor MI 48104`, { first: "Ines", last: "Demo", street: "5 Elm Ct", city: "Ann Arbor", state: "MI", zip: "48104", country: "USA" }],

  ["a two-word state (New York, New York)", `Leo Test
350 5th Ave, Fl 34
New York, New York 10118
leo.test@example.com`, { first: "Leo", last: "Test", email: "leo.test@example.com", street: "350 5th Ave, Fl 34", city: "New York", state: "NY", zip: "10118", country: "USA" }],

  ["Costa Rica: landmarks, a postal code, +506", `María Rodríguez
Barrio Escalante
200 m norte de la iglesia Santa Teresita
San José, 10101
Costa Rica
+506 8888 1234
maria.r@example.com`, { first: "María", last: "Rodríguez", email: "maria.r@example.com", phone: "+506 8888 1234", street: "Barrio Escalante, 200 m norte de la iglesia Santa Teresita", city: "San José", zip: "10101", country: "Costa Rica" }],

  ["Canada with a province and a postal code", `Pia Partial
77 Queen St W
Toronto, ON M5H 2N2
Canada
+1 416 555 0123`, { first: "Pia", last: "Partial", phone: "+1 416 555 0123", street: "77 Queen St W", city: "Toronto", state: "ON", zip: "M5H 2N2", country: "Canada" }],

  ["the UK with an international phone", `Rita Demo
14 Kensington Road
London, SW7 2AR
United Kingdom
+44 20 7946 0958`, { first: "Rita", last: "Demo", phone: "+44 20 7946 0958", street: "14 Kensington Road", city: "London", zip: "SW7 2AR", country: "United Kingdom" }],

  ["a form's labels", `Name: Tom Sample
Email: tom.sample@example.com
Phone: 512-555-0100
Address: 701 Congress Ave
City: Austin
State: Texas
Zip: 78701
Country: US`, { first: "Tom", last: "Sample", email: "tom.sample@example.com", phone: "512-555-0100", street: "701 Congress Ave", city: "Austin", state: "TX", zip: "78701", country: "USA" }],

  ["a middle initial and a phone with 1-", `Jane Q. Public
1-305-555-0100
PO Box 1234
Key West FL 33040`, { first: "Jane Q.", last: "Public", phone: "1-305-555-0100", street: "PO Box 1234", city: "Key West", state: "FL", zip: "33040", country: "USA" }],

  ["a Miami five-digit house number is a street, not a ZIP", `Jules Test
12345 SW 88th St
Miami, FL 33186`, { first: "Jules", last: "Test", street: "12345 SW 88th St", city: "Miami", state: "FL", zip: "33186", country: "USA" }],

  ["only an email and a phone", "ana.demo@example.com / 305 555 0100", { email: "ana.demo@example.com", phone: "305 555 0100" }],

  ["DC, written Washington, D.C.", `Bo Demo
1600 Pennsylvania Ave NW
Washington, D.C. 20500`, { first: "Bo", last: "Demo", street: "1600 Pennsylvania Ave NW", city: "Washington", state: "DC", zip: "20500", country: "USA" }],

  ["one line with no commas at all", "Ana Demo 12 Main St Miami FL 33101", { first: "Ana", last: "Demo", street: "12 Main St", city: "Miami", state: "FL", zip: "33101", country: "USA" }],
];

for (const [what, text, want] of SHAPES) {
  test(`paste to fill: ${what}`, () => {
    const out = g(text);
    assert.deepEqual(out.fields, want);
    assert.deepEqual(out.guessed, Object.keys(want), "every filled box is marked as a guess, in the form's order");
  });
}

test("paste to fill: junk lines are dropped, never put in a box, and never shown as left over", () => {
  const out = g(`Thanks!
Best regards,
Sent from my iPhone
Get Outlook for iOS
--
Jane Smith
jane@example.com`);
  assert.deepEqual(out.fields, { first: "Jane", last: "Smith", email: "jane@example.com" });
  assert.deepEqual(out.left, []);
});

test("paste to fill: what it can't place stays in view, as written", () => {
  const out = g(`Jane Smith
123 Main St
Miami, FL 33101
Gate code 4417, leave with the doorman
ana@example.com
bo@example.com`);
  assert.equal(out.fields.email, "ana@example.com", "the first email goes in the box");
  assert.ok(out.left.includes("bo@example.com"), "the second email is kept in view");
  assert.ok(out.left.some((l) => /Gate code 4417/.test(l)), "a delivery note is kept in view");
});

test("paste to fill: nothing pasted, nothing guessed; it never throws on odd text", () => {
  for (const odd of ["", "   ", "\n\n", null, undefined, "!!!", "12345", "@@@", "a".repeat(5000)]) {
    const out = guessContact(odd);
    assert.ok(out && typeof out === "object" && Array.isArray(out.left) && Array.isArray(out.guessed), String(odd).slice(0, 10));
  }
  assert.deepEqual(guessContact("").fields, {});
});

test("paste to fill: all in this browser: no network, no outside service, no AI", () => {
  const code = read("src/lib/pasteContact.js").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\/|import\(|adminAction|supabase|anthropic|openai/i);
  assert.deepEqual([...code.matchAll(/^import .+ from "([^"]+)";/gm)].map((m) => m[1]), ["./usStates.js"]);
});

test("paste to fill: a sentence is not a name, while a name written in lower case still is", () => {
  for (const line of ["see you at the show", "ring the bell twice", "this is for the gallery"]) {
    const out = guessContact(line);
    assert.equal(out.fields.first, undefined, line);
    assert.deepEqual(out.left, [line], `${line}: kept in view`);
  }
  assert.deepEqual(guessContact("jane smith\njane@example.com").fields, { first: "jane", last: "smith", email: "jane@example.com" });
  assert.deepEqual(guessContact("Mary Best\nmary@example.com").fields, { first: "Mary", last: "Best", email: "mary@example.com" }, "a capitalised surname that is also a word");
});

// ── Accents and a greeting (2026-12-16: "¡Hola! Soy Marta Solís" left no name, "Soy" was taken for a first name, and a
// name written with its accent as two code points was refused). Each test fails on b6a8f30. Invented people only.
const nameOf = (text, opts) => { const f = guessContact(text, opts).fields; return [f.first, f.last]; };
test("accents: a name comes into the name boxes exactly as written, Solís, Muñoz, Peña, José, Ramírez, however it was typed", () => {
  assert.deepEqual(nameOf("Marta Solís\n14 Calle Peña, Miami FL 33101"), ["Marta", "Solís"]);
  assert.deepEqual(nameOf("Elena Muñoz Peña\n200 Calle Ocho\nMiami, FL 33135"), ["Elena", "Muñoz Peña"]);
  assert.deepEqual(nameOf("José\nRamírez Quesada\n150 m sur del parque, Santa Ana, San José\n10901, Costa Rica"), ["José", "Ramírez Quesada"]);
  // The same name with each accent written as a letter and its mark (some apps and PDFs copy it so): the same boxes.
  const apart = "Marta Solís\n14 Calle Peña, Miami FL 33101";
  assert.notEqual(apart, "Marta Solís\n14 Calle Peña, Miami FL 33101", "control: written apart, it is other characters");
  const out = guessContact(apart).fields;
  assert.deepEqual([out.first, out.last, out.street], ["Marta", "Solís", "14 Calle Peña"]);
  assert.equal(out.last, "Solís", "one letter í, as the shop keeps it");
});

test("a greeting: \"¡Hola! Soy Marta Solís, 14 Calle Peña, Miami FL 33101\" fills Marta / Solís and the address, ¡Hola! and all", () => {
  for (const [text, opts] of [["¡Hola! Soy Marta Solís, 14 Calle Peña, Miami FL 33101"], ["¡Hola! Soy Marta Solís\n14 Calle Peña, Miami FL 33101", { picture: true }]]) {
    const out = guessContact(text, opts);
    assert.deepEqual(out.fields, { first: "Marta", last: "Solís", street: "14 Calle Peña", city: "Miami", state: "FL", zip: "33101", country: "USA" }, text);
    assert.deepEqual(out.left, [], `${text}: nothing left to check`);
  }
  for (const [text, name] of [["Hi Aliana, I'm Marta Solís. Please ship to 14 Calle Peña, Miami FL 33101", ["Marta", "Solís"]],
    ["Me llamo José Ramírez Quesada\n150 m sur del parque, Santa Ana, San José\n10901, Costa Rica", ["José", "Ramírez Quesada"]],
    ["My name is Marta Solís and I live at 14 Calle Peña, Miami FL 33101", ["Marta", "Solís"]],
    ["This is Marta Solís\n14 Calle Peña, Miami FL 33101", ["Marta", "Solís"]]]) {
    const out = guessContact(text).fields;
    assert.deepEqual([out.first, out.last, out.street, out.zip], [...name, name[0] === "José" ? "150 m sur del parque" : "14 Calle Peña", name[0] === "José" ? "10901" : "33101"], text);
  }
  // A greeting written to Aliana, with its ¡ or without: set aside, as "Hi Aliana!" always was. A thanks the same.
  for (const hi of ["¡Hola Aliana!", "Hola Aliana!", "¡Muchas gracias!"]) {
    const out = guessContact(`${hi}\nMarta Solís\n14 Calle Peña, Miami FL 33101`);
    assert.deepEqual([out.fields.first, out.fields.last, out.left], ["Marta", "Solís", []], hi);
  }
});

test("a greeting: \"Soy\" (I am) is never a first name, and Aliana, the one written to, is never the collector", () => {
  const out = guessContact("Soy de Costa Rica\nMarta Solís\n14 Calle Peña, Miami FL 33101");
  assert.deepEqual([out.fields.first, out.fields.last, out.left], ["Marta", "Solís", ["Soy de Costa Rica"]]);
  assert.deepEqual(nameOf("Hola Aliana! Soy Marta\n14 Calle Peña, Miami FL 33101"), [undefined, undefined], "one word is not a whole name");
  assert.deepEqual(nameOf("Hola, soy yo otra vez\nMarta Solís\n14 Calle Peña, Miami FL 33101"), ["Marta", "Solís"]);
  for (const line of ["I'm in Miami this week", "I am sending you my address", "this is for the gallery"]) {
    const g2 = guessContact(`${line}\nMarta Solís\n14 Calle Peña, Miami FL 33101`);
    assert.deepEqual([g2.fields.first, g2.fields.last, g2.left], ["Marta", "Solís", [line]], `${line}: kept in view, never a name`);
  }
});

test("a chat: the name in her message, written with its accents, wins over the phone's saved name without them", () => {
  const chat = "Marta Solis\nen linea\n¡Hola! Soy Marta Solís\n14 Calle Peña, Miami FL 33101";
  assert.deepEqual(nameOf(chat, { picture: true }), ["Marta", "Solís"]);
  const label = "Valeria Solis\nen linea\n¡Hola! Soy Valeria Solís\nNombre: Valeria Solis Araya\nSan José, 10101\nCosta Rica";
  assert.deepEqual(nameOf(label, { picture: true }), ["Valeria", "Solís Araya"], "her own spelling, word by word, over a label's");
});
