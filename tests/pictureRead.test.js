// "From a picture" (Andy, 2026-12-16: "take a screenshoot or picture etc etc recognize the information"): the words the
// browser reads from a screenshot or a photo, sorted into the collector's boxes by src/lib/pasteContact.js. The texts
// below are what the reader gave for made-up pictures (tools: a WhatsApp-style chat light and dark, an email signature,
// an Instagram-style message, a phone note, a photo of a card), kept with their noise: the phone's status bar, the
// chat's own words, each message's time, the reader's stray marks. And his five lines exactly:
//   name / lastname / address / phone / email
// Every name, email, phone and address here is made up. Each test fails on the parser before 2026-12-16 (0e1a480).
import { test } from "node:test";
import assert from "node:assert/strict";
import { guessContact, tidyText } from "../src/lib/pasteContact.js";

const READ = [
  ["a WhatsApp-style chat, light: status bar, header, Today, a time misread at the end of the message", `10:44

Daniel Brooks
online

Today

Hi Aliana! I'd love the blue heron piece.
Here are my details for shipping

Daniel Brooks

418 Harbor View Dr

Sarasota, FL 34236

(941) 555-0142
daniel.brooks@example.com 5.45 Am

Thank you so much!                 10:42 AM

5G 82%
`, { first: "Daniel", last: "Brooks", email: "daniel.brooks@example.com", phone: "(941) 555-0142", street: "418 Harbor View Dr", city: "Sarasota", state: "FL", zip: "34236", country: "USA" }],

  ["a WhatsApp-style chat, dark, with labels: last seen, Yesterday, the address wrapped after Miami,", `9:02                                                 LTE 64%

Lucia Fernandez
last seen today at 8:57 AM

Yesterday

Hola! Sending my info for the
IslaMorada print                        8:55 PM

Name: Lucia Fernandez

Address: 77 Coral Way Apt 4B, Miami,
FL 33145

Phone: +1 305 555 0187

Email: lucia.fernandez@example.com

8:56 PM

Message
`, { first: "Lucia", last: "Fernandez", email: "lucia.fernandez@example.com", phone: "+1 305 555 0187", street: "77 Coral Way Apt 4B", city: "Miami", state: "FL", zip: "33145", country: "USA" }],

  ["an email signature: the avatar read as an O, \"to me\" and the date, the email broken by a space", `Commission inquiry: the hummingbird series

O   Grace Whitfield to me - Dec 15, 2026, 4:18 PM

Hello Aliana,

We met at the Coral Gables fair last weekend. | would like to buy the medium hummingbird
canvas for a client's living room. Please send the invoice to the address below.

Warm regards,

Grace Whitfield

Principal Designer, Whitfield Interiors
2200 Pine Street, Suite 310

San Francisco, CA 94115

M: 415.555.0119

grace @whitfield-interiors.example.com
`, { first: "Grace", last: "Whitfield", email: "grace@whitfield-interiors.example.com", phone: "415.555.0119", street: "2200 Pine Street, Suite 310", city: "San Francisco", state: "CA", zip: "94115", country: "USA" }],

  ["an Instagram-style message, one bubble a line: Active now, the date, a sentence with a comma, Seen", `2:17                                                                 5G 71%

Tomas Rivera
tomas.r.art - Active now

Dec 15, 2:09 PM

hi!! is the IslaMorada sunset still
available?

yes I'll take it, here's where to
send it

Tomas Rivera
1520 Ocean Ave Apt 12
Santa Monica CA 90401
310 555 0163

tomas.rivera@example.com

Seen just now

Message...
`, { first: "Tomas", last: "Rivera", email: "tomas.rivera@example.com", phone: "310 555 0163", street: "1520 Ocean Ave Apt 12", city: "Santa Monica", state: "CA", zip: "90401", country: "USA" }],

  ["his five lines, as a phone note read: the note's date above", `11:05                                                    5G 90%

December 16, 2026 at 11:04 AM

Hannah

McAllister

92 Birch Hollow Rd, Ann Arbor, MI 48104
734-555-0175
hannah.mca@example.com
`, { first: "Hannah", last: "McAllister", email: "hannah.mca@example.com", phone: "734-555-0175", street: "92 Birch Hollow Rd", city: "Ann Arbor", state: "MI", zip: "48104", country: "USA" }],

  ["his five lines in a chat from a number: the number as the header, typing..., the time and ticks after the email", `9:16                                                       5G 77%

+1 (512) 555-0128
typing...

Today

Jordan

Lee

2804 Rio Grande St, Austin, TX 78705
512-555-0128
jordan.lee@example.com             9:15 PM ✓✓
`, { first: "Jordan", last: "Lee", email: "jordan.lee@example.com", phone: "+1 (512) 555-0128", street: "2804 Rio Grande St", city: "Austin", state: "TX", zip: "78705", country: "USA" }],

  ["his five lines on a card, photographed: Costa Rica, the address wrapped, the email split at its dot", `Carlos
Mendoza Ruiz
305 Calle Sol,  Escazú, San José 10201,

Costa Rica
+506 8855 0123
carlos. mendoza@example.com
`, { first: "Carlos", last: "Mendoza Ruiz", email: "carlos.mendoza@example.com", phone: "+506 8855 0123", street: "305 Calle Sol", city: "Escazú", state: "San José", zip: "10201", country: "Costa Rica" }],
];
for (const [what, text, want] of READ) {
  test(`from a picture: ${what}`, () => {
    const out = guessContact(text);
    assert.deepEqual(out.fields, want);
    for (const l of out.left) assert.doesNotMatch(l, /^(\d{1,2}:\d{2}|online|today|yesterday|typing|seen|message|5G|LTE)\b/i, `the screen's own words are never left to check: ${l}`);
  });
}

test("his five lines, typed: first name, last name, address, phone, email, exactly", () => {
  assert.deepEqual(guessContact("Hannah\nMcAllister\n92 Birch Hollow Rd, Ann Arbor, MI 48104\n734-555-0175\nhannah.mca@example.com").fields,
    { first: "Hannah", last: "McAllister", email: "hannah.mca@example.com", phone: "734-555-0175", street: "92 Birch Hollow Rd", city: "Ann Arbor", state: "MI", zip: "48104", country: "USA" });
  assert.deepEqual(guessContact("jordan\nlee\n2804 Rio Grande St Austin TX 78705\n5125550128\njordan.lee@example.com").fields,
    { first: "jordan", last: "lee", email: "jordan.lee@example.com", phone: "5125550128", street: "2804 Rio Grande St", city: "Austin", state: "TX", zip: "78705", country: "USA" }, "typed in lower case, no commas");
  assert.deepEqual(guessContact("María José\nRodríguez\n88 Ocean Dr Apt 4B\nMiami Beach, FL 33139\n305 555 0101\nmaria.jose@example.com").fields,
    { first: "María José", last: "Rodríguez", email: "maria.jose@example.com", phone: "305 555 0101", street: "88 Ocean Dr Apt 4B", city: "Miami Beach", state: "FL", zip: "33139", country: "USA" }, "a two-word first name, the address on two lines");
  assert.deepEqual(guessContact("Georgia\nSmith\n12 Peach St\nAtlanta, GA 30303\n404-555-0100\ngeorgia@example.com").fields,
    { first: "Georgia", last: "Smith", email: "georgia@example.com", phone: "404-555-0100", street: "12 Peach St", city: "Atlanta", state: "GA", zip: "30303", country: "USA" }, "a first name that is also a state");
});

test("his five lines with labels still read by their labels", () => {
  assert.deepEqual(guessContact("Name: Ana\nLastname: Demo\nAddress: 5 Elm Ct, Ann Arbor MI 48104\nPhone: 734 555 0102\nEmail: ana.demo@example.com").fields,
    { first: "Ana", last: "Demo", email: "ana.demo@example.com", phone: "734 555 0102", street: "5 Elm Ct", city: "Ann Arbor", state: "MI", zip: "48104", country: "USA" });
});

test("what is not his five lines is not read as them", () => {
  // Two full names in a row: the person, then someone else. The first is the name.
  const two = guessContact("Grace Whitfield\nMarco Polo\n2200 Pine St\nSan Francisco, CA 94115");
  assert.equal(two.fields.first, "Grace"); assert.equal(two.fields.last, "Whitfield");
  assert.ok(two.left.includes("Marco Polo"), "the other name stays in view");
  // A city and a state, each on its own line, after the street: an address, not a person.
  assert.deepEqual(guessContact("Jane Smith\n12 Main St\nAustin\nTexas\n512-555-0100").fields,
    { first: "Jane", last: "Smith", phone: "512-555-0100", street: "12 Main St", city: "Austin", state: "TX" });
  // A chat sentence with one comma is never a city and a region.
  const chat = guessContact("yes I'll take it, here's where to\nsend it\nTomas Rivera\n1520 Ocean Ave Apt 12\nSanta Monica CA 90401");
  assert.equal(chat.fields.city, "Santa Monica");
  assert.equal(chat.fields.state, "CA");
  assert.equal(chat.fields.first, "Tomas");
});

test("the reader's stray marks: | for l, © for @, .corn for .com, a split email", () => {
  assert.deepEqual(guessContact("Danie| Brooks\ndanie|.brooks©example.corn").fields, { first: "Daniel", last: "Brooks", email: "daniel.brooks@example.com" });
  assert.equal(guessContact("ana @ example.com").fields.email, "ana@example.com");
  assert.equal(guessContact("ana.demo@example,com").fields.email, "ana.demo@example.com");
});

test("the time a message was sent never lands in a box, nor the phone's top line", () => {
  const out = guessContact("9:41 5G 82%\nAna Demo 10:42 AM ✓✓\n5 Elm Ct 10:42 AM\nAnn Arbor, MI 48104 10:43 a.m.\n10:44 PM");
  assert.deepEqual(out.fields, { first: "Ana", last: "Demo", street: "5 Elm Ct", city: "Ann Arbor", state: "MI", zip: "48104", country: "USA" });
  assert.deepEqual(out.left, []);
});

test("the same name, phone or email a second time (a chat's header and the message) is not left to check", () => {
  assert.deepEqual(guessContact("+1 (512) 555-0128\ntyping...\nJordan\nLee\n2804 Rio Grande St, Austin, TX 78705\n512-555-0128\njordan.lee@example.com").left, []);
  assert.deepEqual(guessContact("Daniel Brooks\nonline\nHere are my details for shipping\nDaniel Brooks\n418 Harbor View Dr\nSarasota, FL 34236").left, ["Here are my details for shipping"]);
  assert.deepEqual(guessContact("Ana Demo\nana@example.com\n(305) 555-0100\n(786) 555-0199").left, ["(786) 555-0199"], "a second, different phone stays in view");
});

test("what is kept in the box from a picture: the screen's own words set aside, the rest as read; read again, the same", () => {
  const read = "9:16 5G 77%\nToday\n\nJordan\n\nLee\n2804 Rio Grande St, Austin,\nTX 78705\njordan.lee@example.com             9:15 PM ✓✓\nMessage";
  assert.equal(tidyText(read), "Jordan\nLee\n2804 Rio Grande St, Austin, TX 78705\njordan.lee@example.com");
  assert.deepEqual(guessContact(tidyText(read)), guessContact(read));
});

test("a first name alone on its line is kept, never read as a weekday; real day words still go", () => {
  const rest = "\nLee\n2804 Rio Grande St, Austin, TX 78705";
  for (const name of ["Maria", "Mark", "Marco", "Monica", "Frida", "Sunil", "Thurston", "Wednesday Addams"]) {
    assert.ok(tidyText(name + rest).startsWith(name), name);
  }
  for (const day of ["Tuesday", "Tues", "Thurs", "Mon 10:42 AM", "Hoy", "Martes", "Miércoles", "Sáb", "Fri, 8:56 p.m."]) {
    assert.ok(!tidyText(day + rest).includes(day), day);
  }
});
