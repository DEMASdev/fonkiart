// "Paste the collector's details" in Admin -> Orders -> New Order (Andy, 2026-12-14: "there should be an intuitive
// text box area where i can paste info and try to guess organize the info of the new client then i can save or fix
// it"). A block copied from an email, a message, a signature or an address label, on one line or many, in any order,
// read into the form's boxes. All in this browser: no outside service, no AI, nothing sent anywhere, nothing saved
// until the order is. Pure (tests/pasteContact.test.js).
// Also the words read from a picture (Andy, 2026-12-16, "From a picture": a screenshot of a chat, an email or a note):
// the phone's status bar, the chat's own words, each message's time and the reader's stray marks are set aside first,
// and his five lines (first name / last name / address / phone / email) are read exactly as he sends them.
//
// guessContact(text) -> { fields, guessed, left }      tidyText(text) -> the text read from a picture, tidied
//   fields:  { first, last, email, phone, street, city, state, zip, country } (only what was found)
//   guessed: the keys of fields, in form order
//   left:    the lines it could not place, as written, so nothing is lost without a word
import { isUsCountry, stateCode } from "./usStates.js";

const KEYS = ["first", "last", "email", "phone", "street", "city", "state", "zip", "country"];

// Lines that carry nothing to keep: greetings, sign-offs, the phone's own footer.
const JUNK = [
  /^(hi|hello|hey|hola|dear|good (morning|afternoon|evening))\b.{0,40}$/i,
  /^(thanks?|thank you|thx|ty|cheers|best|all the best|best wishes|regards|kind regards|warm regards|warmly|sincerely|love|xoxo|xo|gracias|saludos|un abrazo|blessings)\b[\s\S]{0,30}$/i,
  /^sent from my\b/i, /^(get|download) outlook for\b/i, /^enviado desde mi\b/i, /^sent via\b/i,
  /^(on .+ wrote:|-{2,}.*|_{2,}.*|={2,}.*|>+)$/i,
  /^(my|the|here('s| is| are)?( my)?|please (send|ship)( it)?( to)?|ship(ping)? (it )?to|send (it )?to|address|details|info|information)\s*(address|details|info|information)?\s*:?$/i,
];
const isJunk = (line) => JUNK.some((re) => re.test(line));

// "Name: Jane Smith", "E-mail - jane@x.com", "Ship to: …": the label says where it goes.
const LABELS = [
  [/^(full\s*name|name|nombre|recipient|attn|attention|ship\s*to|deliver\s*to|customer|client)$/i, "name"],
  [/^(first\s*name|given\s*name)$/i, "first"], [/^(last\s*name|surname|family\s*name|apellidos?)$/i, "last"],
  [/^(e-?mail(\s*address)?|correo)$/i, "email"],
  [/^(phone(\s*number)?|tel(ephone)?|mobile|cell(\s*phone)?|whats\s*app|celular|tel[eé]fono|m)$/i, "phone"],
  [/^(address(\s*(line\s*)?1)?|street(\s*address)?|shipping\s*address|mailing\s*address|direcci[oó]n|addr)$/i, "street"],
  [/^(address\s*(line\s*)?2|apt|apartment|suite|unit)$/i, "unit"],
  [/^(city|town|ciudad)$/i, "city"], [/^(state|province|region|state\s*\/\s*province|provincia|estado)$/i, "state"],
  [/^(zip(\s*code)?|postal\s*code|post\s*code|postcode|c[oó]digo\s*postal|cp)$/i, "zip"],
  [/^(country|pa[ií]s|nation)$/i, "country"],
];
const labelOf = (key) => LABELS.find(([re]) => re.test(key.trim()))?.[1] || null;

const EMAIL = /(?:mailto:)?([A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
// A phone as people write it: +1 (305) 555-0100 · 305.555.0100 · 1-305-555-0100 · +506 8888 8888 · +44 20 7946 0958
const PHONES = [
  /(?<![\w+])\+\d{1,3}(?:[\s.-]*\(?\d{1,5}\)?){2,5}(?!\d)/,
  /(?<!\d)(?:1[\s.-]?)?\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/,
  /(?<!\d)(?:1[\s.-])?\d{3}[\s.-]\d{3}[\s.-]\d{4}(?!\d)/,
  /(?<![\d-])\d{10}(?!\d)/,
  /(?<![\d-])\d{4}[\s-]\d{4}(?![\d-])/,
];
const digits = (s) => s.replace(/\D/g, "").length;
function takePhone(text) {
  for (const re of PHONES) {
    const m = text.match(re);
    if (m && digits(m[0]) >= 8 && digits(m[0]) <= 15) return m[0].trim();
  }
  return null;
}

const ZIP = /^\d{5}(?:-\d{4})?$/;
// The countries collectors write from most, and the US however it is written.
const COUNTRIES = ["United States of America", "United States", "USA", "U.S.A.", "U.S.A", "US", "U.S.", "America", "Costa Rica",
  "Canada", "Mexico", "México", "Puerto Rico", "United Kingdom", "UK", "U.K.", "England", "Scotland", "Ireland", "Spain", "España",
  "France", "Germany", "Italy", "Portugal", "Netherlands", "Belgium", "Switzerland", "Austria", "Sweden", "Norway", "Denmark",
  "Colombia", "Panama", "Panamá", "Nicaragua", "Honduras", "Guatemala", "El Salvador", "Belize", "Dominican Republic",
  "República Dominicana", "Venezuela", "Ecuador", "Peru", "Perú", "Chile", "Argentina", "Uruguay", "Paraguay", "Bolivia", "Brazil",
  "Brasil", "Cuba", "Jamaica", "Bahamas", "Aruba", "Curaçao", "Australia", "New Zealand", "Japan", "Israel", "Greece", "Poland",
  "Estados Unidos", "EEUU", "EE.UU."];
const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.\s]+/g, " ").trim();
const COUNTRY_BY = new Map(COUNTRIES.map((c) => [fold(c), c]));
// The country as it is best kept: the US always as "USA" (the form's own way), any other as written, tidied.
function countryOf(text) {
  const t = text.trim().replace(/[,;]+$/, "");
  const known = COUNTRY_BY.get(fold(t));
  if (!known) return null;
  if (isUsCountry(t)) return "USA";
  return known;
}

const UNIT = /^(apt\.?|apartment|suite|ste\.?|unit|#\s*\d|floor|fl\.?\s*\d|bldg\.?|building|piso|depto\.?|dept\.?|room|rm\.?|casa|torre|lote)\b/i;
const STREET_WORDS = /\b(st|street|ave|avenue|av|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pl|place|ter|terrace|trl|trail|hwy|highway|pkwy|parkway|cir|circle|sq|square|loop|row|plaza|pike|run|path|crossing|xing|alley|calle|avenida|carrera|barrio|residencial|condominio|urbanizaci[oó]n|urb|apartado|de la iglesia|metros|norte|sur|este|oeste)\b\.?/i;
const isStreet = (s) => /^\d+[A-Za-z]?(-\d+)?\s+\S/.test(s) || /\bp\.?\s?o\.?\s*box\b/i.test(s) || /\bapartado\b/i.test(s) || STREET_WORDS.test(s);
// The words around an email or phone in a sentence ("You can reach me at …, or call …"): nothing to keep.
const FILLER = new Set(["you", "can", "could", "reach", "me", "us", "at", "on", "or", "and", "call", "text", "email", "mail", "e", "my",
  "is", "it's", "its", "please", "thanks", "thank", "the", "number", "phone", "cell", "mobile", "here", "i", "i'm", "am", "write", "contact",
  "whatsapp", "to", "by", "any", "anytime", "time", "best", "also", "just", "via", "or", "and", "this", "that", "for", "if", "need", "anything"]);
// Words of a chat or a note that never make a name, whatever the case ("send it", "IslaMorada print").
const CHAT = new Set(["send", "sending", "sent", "it", "yes", "no", "ok", "okay", "sure", "where", "what", "when", "how", "will", "would",
  "like", "love", "take", "want", "get", "got", "buy", "a", "an", "of", "in", "with", "from", "your", "you're", "i'll", "i'd", "we",
  "here's", "there", "still", "available", "print", "piece", "painting", "art", "info", "details", "hi", "hello", "hola", "so", "much",
  "very", "great", "perfect", "done", "seen", "now", "today", "message", "the", "online", "typing", "see", "show", "gallery"]);
const everyday = (w) => w === w.toLowerCase() && (FILLER.has(w) || CHAT.has(w));
const NAME_WORD = /^[\p{L}][\p{L}'’.-]*$/u;
const TITLES = /^(mr|mrs|ms|miss|mx|dr|prof|sr|sra|srta|don|doña)\.?\s+/i;
function looksLikeName(s) {
  const t = s.replace(TITLES, "").trim();
  if (!t || /\d|@/.test(t) || countryOf(t) || stateCode(t)) return false;
  const parts = t.includes(",") ? t.split(",").map((x) => x.trim()) : [t];
  if (parts.length > 2) return false;
  const words = parts.join(" ").split(/\s+/);
  // "see you at the show" is a sentence, not a name: small everyday words written in lower case never are.
  if (words.some(everyday)) return false;
  return words.length >= 2 && words.length <= 5 && words.every((w) => NAME_WORD.test(w)) && !isStreet(t) && !UNIT.test(t);
}
// "Smith, Jane" -> Jane / Smith · "Jane Q. Smith" -> Jane Q. / Smith · "María José Rodríguez Mora" -> María / José Rodríguez Mora
function splitName(s) {
  const t = s.replace(TITLES, "").trim().replace(/\s+/g, " ");
  if (t.includes(",")) {
    const [last, first] = t.split(",").map((x) => x.trim());
    if (first && last) return { first, last };
  }
  const w = t.split(" ");
  if (w.length === 1) return { first: w[0], last: "" };
  if (w.length >= 3 && /^[A-Za-z]\.?$/.test(w[1])) return { first: w.slice(0, 2).join(" "), last: w.slice(2).join(" ") };
  return { first: w[0], last: w.slice(1).join(" ") };
}

// "Jane Smith 123 Main St": a name, then the street, on one line.
function nameThenStreet(s) {
  const m = s.match(/^(\D+?)\s+(\d.*)$/);
  return m && looksLikeName(m[1]) && isStreet(m[2]) ? { name: m[1], street: m[2] } : null;
}

// The end of a line as "[city,] State ZIP [, country]": "Miami, FL 33101" · "Coral Gables FL 33134-1234" ·
// "New York, New York 10001, USA" · "fla 33036". Earlier comma parts come back as `before` (a one-line paste).
function cityStateZip(line) {
  let text = line.trim().replace(/[,;]+$/, "");
  let country = null;
  const tail = text.match(/^(.*\d{5}(?:-\d{4})?)\s*,?\s*([A-Za-z .]+)$/);
  if (tail && countryOf(tail[2])) { country = countryOf(tail[2]); text = tail[1]; }
  const m = text.match(/^(.*?)[\s,]*(?<!\d)(\d{5}(?:-\d{4})?)$/);
  if (!m) return null;
  const pre = m[1].trim().replace(/[,;]+$/, "").trim();
  const zip = m[2];
  if (!pre) return country ? { zip, country, before: [] } : null;
  const parts = pre.split(",").map((x) => x.trim()).filter(Boolean);
  const last = parts.pop();
  // The state at the end of the last part: the longest run of 1-3 words that is a state for certain.
  const words = last.split(/\s+/);
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    const code = stateCode(words.slice(-n).join(" "));
    if (!code) continue;
    const rest = words.slice(0, -n).join(" ");
    let city = rest || parts.pop() || "";
    const before = [...parts];
    // No commas at all ("Jane Smith 12 Main St Miami FL 33101"): the city is what comes after the street.
    if (/\d/.test(city)) {
      const at = city.match(new RegExp(`^(.*${STREET_WORDS.source})\\s+(.+)$`, "i"));
      if (at) { before.push(at[1].trim()); city = at[at.length - 1].trim(); } else { before.push(city); city = ""; }
    }
    return { city, state: code, zip, country: country || "USA", before };
  }
  return null;
}

// "San José, 10101" · "Toronto, ON M5V 2T6" · "San José, Costa Rica": a city with a postal code or a country, for an
// address outside the US.
function cityAbroad(line) {
  const parts = line.split(",").map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2 || /\d/.test(parts[0]) || isStreet(parts[0]) || parts[0].split(/\s+/).length > 4) return null;
  const out = { city: parts[0] };
  for (const p of parts.slice(1)) {
    const c = countryOf(p);
    if (c) { out.country = c; continue; }
    const words = p.split(/\s+/);
    const code = words.filter((w) => /\d/.test(w));
    if (code.length) {
      out.zip = code.join(" ");
      const rest = words.filter((w) => !/\d/.test(w)).join(" ");
      if (rest) out.state = rest;
      continue;
    }
    if (!out.state && words.length <= 3) { out.state = p; continue; }
    return null;
  }
  // A city and a region with no postal code or country ("Escazú, San José") are written as names, capitalised: a
  // sentence with one comma ("yes I'll take it, here's where to") is not an address.
  if (!out.zip && !out.country && !placeWords(`${out.city} ${out.state || ""}`)) return null;
  return out.zip || out.country || out.state ? out : null;
}
const LINKS = new Set(["de", "del", "la", "las", "los", "el", "y", "of", "the", "on", "upon", "sur", "do", "da", "das", "dos", "di", "du", "le", "les", "en"]);
const placeWords = (s) => s.trim().split(/\s+/).every((w) => LINKS.has(w) || /^[\p{Lu}\d]/u.test(w));

// ── Text read from a picture ──
// The time a message was sent, as a chat shows it and as the reader reads it ("10:42 AM", "8:56 p.m.", "5.45 Am").
const TIME = String.raw`(?:\d{1,2}:\d{2}(?:\s*[ap]\.?\s?m\.?)?|\d{1,2}\.\d{2}\s*[ap]\.?\s?m\.?)`;
const TIME_ONLY = new RegExp(`^${TIME}\\s*[✓✔√]*$`, "i");
const TIME_AT_END = new RegExp(`\\s+${TIME}\\s*(?:[✓✔√]+|vv|w|j|//)?$`, "i");
const MONTH = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|ene|abr|ago|dic)[a-z]*\.?`;
// Real day words only, short or whole. Any letters after "mar", "mon" or "fri" used to count, so a first name alone
// on its line (Maria, Mark, Marco, Monica, Frida, Sunil) was read as a weekday and dropped (found 2026-12-16).
const DAY = String.raw`(?:mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs?)?(?:day)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|lun(?:es)?|mar(?:tes)?|mi[eé](?:rc(?:oles)?)?|jue(?:ves)?|vie(?:rnes)?|s[aá]b(?:ado)?|dom(?:ingo)?)\.?`;
const DATES = [
  new RegExp(`^(?:${DAY},?\\s+)?${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?(?:,?\\s+(?:at|a las)?\\s*${TIME})?$`, "i"),
  new RegExp(`^(?:${DAY},?\\s+)?\\d{1,2}\\s+(?:de\\s+)?${MONTH}(?:,?\\s+(?:de\\s+)?\\d{4})?(?:,?\\s+${TIME})?$`, "i"),
  new RegExp(`^\\d{1,2}/\\d{1,2}/\\d{2,4}(?:,?\\s+${TIME})?$`, "i"),
  new RegExp(`^(?:today|yesterday|hoy|ayer|${DAY})(?:,?\\s+(?:at\\s+)?${TIME})?$`, "i"),
];
// The phone's own top line: the time, the signal, the battery ("10:44 5G 82%", "LTE 64%").
const STATUS_WORD = /^(\d{1,2}:\d{2}|\d{1,3}\s?%|5g\+?|5ge|4g\+?|3g|lte\+?|e|h\+?|wi-?fi|vpn|sos|edge)$/i;
const isStatusBar = (l) => { const w = l.split(/\s+/); return w.every((x) => STATUS_WORD.test(x)) && w.some((x) => /[:%]/.test(x)); };
// The chat's or the mail's own words: who is online, the box to type in, the buttons, the encryption note.
const SCREEN = [
  /^(online|en l[ií]nea|typing[.…]*|escribiendo[.…]*|recording audio[.…]*|grabando audio[.…]*|now|just now|ahora)$/i,
  /^(last seen|[uú]lt\.? vez|visto por [uú]ltima vez)\b/i,
  /\bactive (now|today|yesterday|\d+\s*(m|h|d|min|mins|hr|hrs|hours?|minutes?|days?) ago)$/i,
  /^(seen|delivered|read|sent|visto|entregado|le[ií]do|enviado)(\s+(just now|by\b.*|today\b.*|yesterday\b.*|\d.*))?$/i,
  /^(type a message|message[.…]*|mensaje[.…]*|send a message|imessage|text message|write a message|escribe un mensaje)$/i,
  /end-to-end encrypted|de extremo a extremo/i,
  /^(done|edit|back|notes|folders|cancel|search|chats?|calls|updates|settings|contacts?|reply|forward|archive|inbox|listo|editar|atr[aá]s|notas|buscar)$/i,
  /\bto me\b.*\d/i,
];
const isScreen = (l) => TIME_ONLY.test(l) || isStatusBar(l) || DATES.some((re) => re.test(l)) || SCREEN.some((re) => re.test(l));
// A line as the reader gave it, tidied: the "|" it reads for an "l", a stray mark where an avatar or a tick was, an
// email it broke ("grace @studio.com", "carlos. mendoza@…", ".corn"), the time at the end of a message.
function tidyRead(l) {
  let t = l.replace(/(?<=(?:^|[.!?])\s*)\|(?=\s+\p{Ll})/gu, "I").replace(/(?<=[\p{L}\d])\|(?=[\p{L}\d._@-])/gu, "l").replace(/(?<=^|\s)\|(?=\p{Ll})/gu, "l").replace(/(?<=\p{Ll})\|(?=\s|$)/gu, "l");
  t = t.replace(/^[©®°«»‹›<>~*|¢]+\s*/, "").replace(/^[^\d\s]\s{2,}/, "");
  t = t.replace(/([A-Za-z0-9._%+-])\s+@\s*(?=[A-Za-z0-9-]+\.)/g, "$1@").replace(/([A-Za-z0-9._%+-])@\s+(?=[A-Za-z0-9-]+\.)/g, "$1@")
    .replace(/([A-Za-z0-9._%+-])[©®](?=[A-Za-z0-9-]+\.[A-Za-z])/g, "$1@")
    .replace(/(@[A-Za-z0-9.-]+)\.(?:corn|c0m)\b/gi, "$1.com").replace(/(@[A-Za-z0-9-]+),(com|net|org|edu|co)\b/gi, "$1.$2")
    .replace(/^([a-z0-9._%+-]+)\.\s+([a-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})$/, "$1.$2");
  return t.replace(TIME_AT_END, "");
}
// Each line of what was pasted or read: wide gaps (the reader's columns: a message and its time) split it, and what
// is only the screen's own is set aside. An address the reader wrapped ("77 Coral Way Apt 4B, Miami," then "FL
// 33145") is put back on one line.
function linesOf(text) {
  const out = [];
  for (const line of String(text || "").replace(/\r/g, "").replace(/\t/g, " ").split("\n")) {
    for (const col of line.split(/\s{3,}/)) {
      const as = col.replace(/^[\s>*•·-]+/, "").replace(/\s+/g, " ").trim();
      const l = tidyRead(as).replace(/\s+/g, " ").trim();
      if (l.length < 2 || isScreen(as) || isScreen(l) || isJunk(l)) continue;
      const was = out[out.length - 1];
      if (was && /,$/.test(was) && (/\d/.test(was) || isStreet(was)) && !/@/.test(l) && !takePhoneOnly(l)) out[out.length - 1] = `${was} ${l}`;
      else out.push(l);
    }
  }
  return out;
}
const takePhoneOnly = (l) => { const p = takePhone(l); return !!p && l.replace(p, "").replace(/[\s,;:.-]+/g, "") === ""; };

// Andy's five lines (2026-12-16: "i msg x number with structure / name / lastname / address / phone / email"): a
// first name on its own line, the last name on the next, then the address, phone or email. Found anywhere in the
// text (a chat around it, a header above it), before any street; the two name lines are read as first and last.
const COMPANY = /\b(inc|llc|ltd|corp|co|company|group|studios?|designs?|designer|interiors?|gallery|galleries|arts?|foundation|realty|hotel|restaurant|caf[eé]|shop|store|associates|partners|consulting|properties|team|official)\b\.?/i;
function nameLine(s) {
  if (/[\d@:,;!?()]/.test(s) || COMPANY.test(s) || isStreet(s) || UNIT.test(s) || countryOf(s) || labelOf(s)) return false;
  const words = s.replace(TITLES, "").trim().split(/\s+/);
  return words.length >= 1 && words.length <= 3 && words.every((w) => NAME_WORD.test(w) && !everyday(w));
}
const anchorLine = (s) => isStreet(s) || /^\d/.test(s) || !!takePhone(s) || /@/.test(s) || /^(address|street|direcci[oó]n|phone|tel[eé]fono|e-?mail|correo)\b/i.test(s);
function fiveLines(lines) {
  for (let i = 0; i + 2 < lines.length; i++) {
    const [a, b, c] = lines.slice(i, i + 3);
    if (lines.slice(0, i).some((l) => /\d/.test(l) && isStreet(l) && !takePhone(l))) return -1;
    if (!nameLine(a) || !nameLine(b) || !anchorLine(c)) continue;
    // One of the two is a single word ("Hannah" / "McAllister", "Carlos" / "Mendoza Ruiz"): two full names in a row
    // are a name and a company, or a header and a name, never a first and a last.
    if (a.split(/\s+/).length > 1 && b.split(/\s+/).length > 1) continue;
    // "Austin" / "Texas" before a phone is a city and a state, not a person.
    if ((stateCode(a) || stateCode(b)) && !isStreet(c)) continue;
    return i;
  }
  return -1;
}

export function guessContact(text) {
  const fields = {};
  const left = [];
  const put = (k, v) => { const s = String(v ?? "").trim(); if (s && !fields[k]) fields[k] = s; };
  const streets = [], units = [];
  let name = null;
  // Each line, tidied: quote marks, bullets and outer spaces off; empty, junk and the screen's own lines dropped.
  const raw = linesOf(text);
  // His five lines, when they are there: the first and last name, exactly as written.
  const five = fiveLines(raw);
  if (five >= 0) { put("first", raw[five]); put("last", raw[five + 1]); raw.splice(five, 2); }
  const lines = [];
  for (const l of raw) {
    if (isJunk(l)) continue;
    // A label first: it says what the line is.
    const lab = l.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .\/#-]{0,24}?)\s*[:：]\s*(.*)$/);
    const key = lab && labelOf(lab[1]);
    if (key) {
      const v = lab[2].trim();
      if (!v) continue;
      if (key === "name") { if (!name) name = v; else left.push(l); }
      else if (key === "first" || key === "last") put(key, v);
      else if (key === "email") { const e = v.match(EMAIL); put("email", e ? e[0].replace(/^mailto:/i, "") : v); }
      else if (key === "phone") put("phone", takePhone(v) || v);
      else if (key === "street") lines.push(v); // the street line may carry the city too: read it with the others
      else if (key === "unit") units.push(v);
      else if (key === "state") put("state", stateCode(v) || v);
      else if (key === "country") put("country", countryOf(v) || v);
      else put(key, v);
      continue;
    }
    lines.push(l);
  }
  // The email and phone, wherever they sit (in a sentence, beside the name); the rest of the line is read on.
  const rest = [];
  for (let l of lines) {
    let took = false;
    l = l.replace(EMAIL, (all, e) => { if (!fields.email) put("email", e); else left.push(e); took = true; return " "; });
    const p = takePhone(l);
    if (p && !ZIP.test(p.replace(/\s/g, ""))) {
      if (!fields.phone) put("phone", p); else left.push(p);
      l = l.replace(p, " "); took = true;
    }
    l = l.replace(/\b(e-?mail|tel|phone|cell|mobile|whatsapp|m|t|e)\s*[:.]?\s*$/i, "").replace(/\s*[|/·•]\s*/g, ", ").replace(/\s+/g, " ").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").trim();
    if (!l) continue;
    // What is left of a sentence the email or phone sat in ("You can reach me at"): nothing to keep.
    if (took && l.toLowerCase().split(/[^a-z']+/).filter(Boolean).every((w) => FILLER.has(w))) continue;
    rest.push(l);
  }
  // A one-line paste ("Jane Smith, 12 Main St, Miami, FL 33101, USA"): its comma parts read like lines.
  const pieces = [];
  for (const l of rest) {
    const csz = cityStateZip(l);
    if (csz) { pieces.push({ csz }); continue; }
    const parts = l.split(",").map((x) => x.trim()).filter(Boolean);
    if (parts.length >= 3 && !cityAbroad(l)) parts.forEach((p) => pieces.push({ text: p, split: true }));
    else pieces.push({ text: l });
  }
  // Read in order: name, street, city, country, as an address is written.
  let seenStreet = false;
  pieces.forEach((piece, i) => {
    if (piece.csz) {
      const { city, state, zip, country, before } = piece.csz;
      for (const b of before) {
        const ns = !name && !seenStreet && nameThenStreet(b);
        if (ns) { name = ns.name; streets.push(ns.street); seenStreet = true; }
        else if (!name && looksLikeName(b) && !seenStreet) name = b;
        else if (isStreet(b) || UNIT.test(b)) { (UNIT.test(b) && streets.length ? units : streets).push(b); seenStreet = true; }
        else left.push(b);
      }
      if (city) put("city", city);
      put("state", state); put("zip", zip); put("country", country);
      return;
    }
    const t = piece.text;
    const next = pieces[i + 1];
    const c = countryOf(t);
    if (c) { put("country", c); return; }
    if (UNIT.test(t) && (streets.length || seenStreet)) { units.push(t); return; }
    const ns = !name && !seenStreet && nameThenStreet(t);
    if (ns) { name = ns.name; streets.push(ns.street); seenStreet = true; return; }
    if (isStreet(t)) { streets.push(t); seenStreet = true; return; }
    if (UNIT.test(t)) { units.push(t); return; }
    if (ZIP.test(t)) { put("zip", t); return; }
    const sz = t.match(/^([A-Za-z .]+?)\s+(\d{5}(?:-\d{4})?)$/);
    if (sz && stateCode(sz[1])) { put("state", stateCode(sz[1])); put("zip", sz[2]); return; }
    // "San José 10201" after the street: a region (or the city, when there is none yet) and its postal code.
    const pz = t.match(/^(\p{L}[\p{L}\s.'’-]*?)\s+(\d{4,6})$/u);
    if (pz && seenStreet && !stateCode(pz[1]) && placeWords(pz[1])) { put(fields.city ? "state" : "city", pz[1]); put("zip", pz[2]); return; }
    const code = stateCode(t);
    if (code && (seenStreet || fields.city || name)) { put("state", code); return; }
    // "Austin, Texas" · "Austin TX"
    const cs = t.match(/^([^,\d]+?)[,\s]+([A-Za-z .]+)$/);
    if (cs && !looksLikeName(t) || cs && seenStreet) {
      const words = t.replace(/,/g, " ").split(/\s+/);
      for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
        const sc = stateCode(words.slice(-n).join(" "));
        if (sc) { put("city", words.slice(0, -n).join(" ")); put("state", sc); return; }
      }
    }
    const abroad = cityAbroad(t);
    if (abroad && (seenStreet || !looksLikeName(t))) {
      put("city", abroad.city); if (abroad.state) put("state", abroad.state); if (abroad.zip) put("zip", abroad.zip); if (abroad.country) put("country", abroad.country);
      return;
    }
    if (!name && !seenStreet && looksLikeName(t)) { name = t; return; }
    // A word or two after the street, before the state, ZIP or country: the city.
    const before = next && (next.csz || countryOf(next.text || "") || stateCode(next.text || "") || ZIP.test(next.text || "") || /^[A-Za-z .]+\s+\d{5}/.test(next.text || ""));
    if (!fields.city && seenStreet && !/\d/.test(t) && t.split(/\s+/).length <= 4 && (before || piece.split || i === pieces.length - 1)) { put("city", t); return; }
    if (!name && looksLikeName(t)) { name = t; return; }
    left.push(t);
  });
  if (streets.length || units.length) put("street", [...streets, ...units].join(", "));
  if (name && !fields.first) {
    const { first, last } = splitName(name);
    put("first", first); if (!fields.last) put("last", last);
  }
  if (fields.state && !fields.country && stateCode(fields.state) && fields.zip && /^\d{5}/.test(fields.zip)) fields.country = "USA";
  const out = {};
  for (const k of KEYS) if (fields[k]) out[k] = fields[k];
  // The same name, phone or email a second time (a chat's header and the message under it): already placed, so not
  // left to check.
  const same = (x) => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}@.]+/gu, "");
  const digitsOf = (x) => String(x || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const placed = new Set([same([out.first, out.last].filter(Boolean).join(" ")), same(out.email)].filter(Boolean));
  const kept = left.filter((l) => !placed.has(same(l)) && !(out.phone && takePhoneOnly(l) && digitsOf(l) === digitsOf(out.phone)));
  return { fields: out, guessed: KEYS.filter((k) => out[k]), left: kept };
}

// The text read from a picture, as it is worth keeping in the box: the phone's status bar, the chat's own words and
// each message's time set aside, the reader's stray marks mended, one line each. Reading it again gives the same.
export const tidyText = (text) => linesOf(text).join("\n");
