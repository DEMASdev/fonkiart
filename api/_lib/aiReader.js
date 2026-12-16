// The handwriting reader (Andy, 2026-12-16, 291a: "build it for handwritten notes only. Screenshots and typed text stay
// on the free reader"; "It's going to be a service given by Demas"). When the free reader in Admin's browser is unsure
// of a PHOTO of a collector's note (src/lib/aiReader.js decides), the photo, already made small there, comes here once
// and goes to Claude Haiku 5.5, Anthropic's AI, over its Messages API. What it read goes straight back to the form.
// Admin only: api/admin.js checks the sign-in before anything here runs.
//
// Private by design: the photo holds a collector's name and address. It is sent only for this one read, never stored
// here, and neither the picture nor the text read from it is ever written to the server's log (only why a read failed,
// e.g. "Anthropic answered 529", never what was in it). Nothing is invented: the model copies only what is written,
// leaves a field it cannot read empty, and says which fields it is unsure of.
//
// The key is DEMAS's own (ANTHROPIC_API_KEY, set in Vercel by Andy, never shown or sent anywhere but Anthropic). With no
// key the reader is simply off: aiStatus says so, and aiRead does nothing.
//   aiStatus()                 -> { on }: the key is there or not. Never the key.
//   aiRead({ image, media })   -> { ok: true, fields, unsure, lines, tokens: { in, out }, cost } or { ok: false, why }:
//                                 why is "off", "picture", "late", "refused", "unclear" or "failed". It never throws.
export const MODEL = "claude-haiku-5-5";
const API = "https://api.anthropic.com/v1/messages";
const VERSION = "2026-10-21";
// Claude Haiku 5.5, US dollars per million tokens (Anthropic's price, checked 2026-12-16).
export const PRICE = { in: 0.1, out: 0.5 };
// About 200 tokens of answer for a full note; room to spare, never a long bill.
export const MAX_TOKENS = 1024;
// One picture answers in a few seconds; this stops a stuck one well inside the function's own time (the router's
// other outside calls, Shippo's, already wait up to 25 s in this same function).
export const WAIT_MS = 25000;
// The browser sends a JPEG at most 1568 px on its long side (a few hundred KB); anything far larger is refused unsent.
export const MAX_IMAGE_CHARS = 3_000_000;
const MEDIA = new Set(["image/jpeg", "image/png", "image/webp"]);
export const KEYS = ["first", "last", "email", "phone", "street", "city", "state", "zip", "country"];

const PROMPT = [
  "You read a photo of a handwritten note that a collector gave an art gallery. It holds the details for sending them a piece: a name, an address, perhaps a phone number or an email.",
  "Copy only what is written. Never guess, complete or correct a word or a number you cannot read: leave that field empty and list it in unsure. List in unsure any field you filled but are not certain of.",
  "Fields: first and last (the person's name), email, phone (as written), street (house number, street, apartment or unit), city, state (as written), zip, country (only if it is written). A field that is not on the note is an empty string and is not listed in unsure.",
  "lines: the note's words, line by line, exactly as written.",
].join("\n");
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [...KEYS, "unsure", "lines"],
  properties: {
    ...Object.fromEntries(KEYS.map((k) => [k, { type: "string" }])),
    unsure: { type: "array", items: { type: "string", enum: KEYS } },
    lines: { type: "array", items: { type: "string" } },
  },
};

const keyOf = (env) => String(env?.ANTHROPIC_API_KEY || "").trim();
export function aiStatus({ env = process.env } = {}) {
  return { on: !!keyOf(env) };
}

// What a read cost, in US dollars, from the tokens Anthropic counted.
export const costOf = ({ in: i = 0, out: o = 0 } = {}) => (i * PRICE.in + o * PRICE.out) / 1e6;

// The request, exactly as it goes (the tests read it back).
export function request(image, media) {
  return {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    // Reading a note needs no long thought: kept short and its cost steady.
    thinking: { type: "disabled" },
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: PROMPT,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: media, data: image } },
        { type: "text", text: "Read this note." },
      ],
    }],
  };
}

const short = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
// The answer, checked: only the fields asked for, as short text; anything else and it is "unclear".
export function tidyAnswer(raw) {
  let got;
  try { got = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return null; }
  if (!got || typeof got !== "object" || Array.isArray(got)) return null;
  if (!KEYS.every((k) => typeof got[k] === "string")) return null;
  const fields = Object.fromEntries(KEYS.map((k) => [k, short(got[k], 160)]));
  const unsure = [...new Set((Array.isArray(got.unsure) ? got.unsure : []).filter((k) => KEYS.includes(k)))];
  const lines = (Array.isArray(got.lines) ? got.lines : []).map((l) => short(l, 200)).filter(Boolean).slice(0, 24);
  return { fields, unsure, lines };
}

export async function aiRead(body, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const key = keyOf(env);
  if (!key) return { ok: false, why: "off" };
  const image = typeof body?.image === "string" ? body.image : "";
  const media = String(body?.media || "");
  if (!image || image.length > MAX_IMAGE_CHARS || !MEDIA.has(media) || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return { ok: false, why: "picture" };
  let res;
  try {
    res = await fetchImpl(API, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": VERSION },
      body: JSON.stringify(request(image, media)),
      signal: typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(WAIT_MS) : undefined,
    });
  } catch (e) {
    const late = e?.name === "TimeoutError" || e?.name === "AbortError";
    console.warn(`ai-read: ${late ? "no answer in time" : "Anthropic could not be reached"}`);
    return { ok: false, why: late ? "late" : "failed" };
  }
  let answer = null;
  try { answer = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    // Why, in Anthropic's own words for the kind of failure (e.g. "overloaded_error"): never the picture or the text.
    console.warn(`ai-read: Anthropic answered ${res.status}${answer?.error?.type ? ` (${short(answer.error.type, 40).replace(/[^\w-]/g, "")})` : ""}`);
    return { ok: false, why: "failed" };
  }
  if (answer?.stop_reason === "refusal") return { ok: false, why: "refused" };
  const text = (Array.isArray(answer?.content) ? answer.content : []).find((b) => b?.type === "text")?.text;
  const read = answer?.stop_reason === "max_tokens" ? null : tidyAnswer(text);
  if (!read) return { ok: false, why: "unclear" };
  const tokens = { in: Number(answer?.usage?.input_tokens) || 0, out: Number(answer?.usage?.output_tokens) || 0 };
  return { ok: true, ...read, tokens, cost: costOf(tokens) };
}
