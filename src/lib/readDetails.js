import { readPictureText } from "./pictureText";
import { smarterRead } from "./aiReader";

// How Admin reads a collector's details from a picture, the one way for every door that brings one (Andy, 2026-12-16:
// "the picture reading should be smarter!!"; 2026-12-17: a Telegram picture is read exactly as "From a picture" reads
// it): "From a picture" (PictureIntake.jsx), the Picture in "Paste the collector's details" (PasteToFill.jsx) and
// "From Telegram" (TelegramDrafts.jsx).
//   1. This device's free reader (src/lib/pictureText.js), asked for the words it was least sure of too.
//   2. A PHOTO it is unsure of, when DEMAS's key is set: the handwriting reader, Claude (src/lib/aiReader.js smarterRead,
//      which never throws). A screenshot never goes out.
// readDetails(file, { onStep, onSend, wanted }) -> { text, doubts, ai?, failed? }, or null when wanted() said no after
// step 1 (a window closed meanwhile: nothing more is read, and nothing is sent).
//   onStep(m): the free reader's progress ({ status, progress }); onSend(): told just before the photo goes to Claude.
//   text: what the free reader read, as it read it; doubts: its least-sure words (the form names the boxes they fill);
//   ai: Claude's { fields, unsure, text, tokens, cost }; failed: the one calm line when Claude couldn't help.
// A picture the free reader could not read at all throws, as it always has: each door says so in its own words.
export async function readDetails(file, { onStep, onSend, wanted } = {}) {
  const got = await readPictureText(file, onStep, { detail: true });
  const text = typeof got === "string" ? got : String(got?.text || "");
  const doubts = typeof got === "string" ? [] : Array.isArray(got?.doubts) ? got.doubts : [];
  if (wanted && !wanted()) return null;
  const more = await smarterRead(file, { text, doubts, photo: typeof got === "object" && got?.photo === true }, { onSend });
  return { text, doubts, ...(more?.ai ? { ai: more.ai } : {}), ...(more?.failed ? { failed: more.failed } : {}) };
}
