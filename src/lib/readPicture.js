// "From a picture" (Admin -> Orders and Clients; Andy, 2026-12-16: "take a screenshoot or picture etc etc recognize the
// information"): the words in a screenshot or a photo, read IN THIS BROWSER by tesseract.js (Apache-2.0). Nothing is
// uploaded by this reader, and nothing of the picture is kept. (Only a PHOTO it is unsure of may go once to the
// handwriting reader, when DEMAS's key is set: src/lib/aiReader.js. A screenshot never does.) Loaded only when a picture
// is first read (src/lib/pictureText.js imports this file on demand), never with the shop.
//
// Everything the reader needs comes from this site, never from an outside CDN (public/ocr/, licences beside them):
//   worker.min.js                        the reader's helper, from tesseract.js
//   tesseract-core-simd-lstm.js + .wasm  the reader itself, for browsers with SIMD (nearly all today); the .js
//                                        fetches the .wasm beside it (from the helper's own folder, /ocr/)
//   tesseract-core-lstm.js + .wasm       the same, for the few without
//   lang/eng.traineddata.gz, spa...gz    English and Spanish (collectors write from Costa Rica too), lang/SOURCE.txt
// The two languages are kept by the browser after the first read (its own store), so the next picture reads at once.
//
// Spanish first (2026-12-16: "¡Hola!" was read "jHola!", "Solís" "Solis", "Peña" "Pefia"). The reader reads each word
// in the language that read the last one, starting with the first one named, and asks the other only when it could
// not make the word out. English first, it never could fail on "Solís": English has no í, ñ or ¡, so it read the
// nearest English letters and was sure of them, and Spanish was never asked. Spanish has every English letter and
// every accent; an English word it cannot make out (an email's @) still goes to English. The same two files, so
// nothing more is downloaded. (After such a word the reader goes on in English until a word fails it, so a name just
// after an email can still lose its accent; when the name is written twice, the sorter keeps the one with its accents:
// src/lib/pasteContact.js.)
const LANGS = ["spa", "eng"];
//
// Smarter (Andy, 2026-12-16: "the picture reading should be smarter!!"), each step kept only because it raised the
// score on 28 made-up pictures (tests/fixtures/picture-reading/) without slowing a screenshot:
//   a screenshot is read exactly as before (one pass, dark mode turned light);
//   a photo has its light evened out first (shadows, tape and a busy table go white, the ink stays), and when the reader
//   is unsure of it, it is read once more straightened (a note photographed at a slant), keeping whichever it was surer of;
//   the lines it was nearly blind on are left out, and the words it was least sure of are handed on with the text.
import Tesseract from "tesseract.js/dist/tesseract.esm.min.js";
import { prepPlan, darkToLight, isPhoto, evenLight, wordsRead, aiPlan } from "./picturePrep.js";

// Raise when public/ocr/lang changes: a device that kept the old languages then fetches the new ones.
const KEPT_AS = "fonkiart-ocr-1";
// SIMD (the same 31 bytes wasm-feature-detect checks): the faster core, or the plain one where it is missing.
const SIMD = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];
const hasSimd = () => { try { return WebAssembly.validate(new Uint8Array(SIMD)); } catch { return false; } };

let started = null;   // the reader, once started: one for the whole visit
let idle = null;      // put away a minute after the last picture, so it holds no memory while she works
let step = null;      // who hears "how far along" for the picture being read now
function reader() {
  if (started) return started;
  const at = `${window.location.origin}/ocr`;
  started = Tesseract.createWorker(LANGS, Tesseract.OEM.LSTM_ONLY, {
    workerPath: `${at}/worker.min.js`,
    corePath: `${at}/${hasSimd() ? "tesseract-core-simd-lstm.js" : "tesseract-core-lstm.js"}`,
    langPath: `${at}/lang`,
    cachePath: KEPT_AS,
    workerBlobURL: false,
    logger: (m) => step?.(m),
  }).then(async (w) => {
    // Keep the spaces between words as they are on the screen; read the page as blocks of text.
    await w.setParameters({ preserve_interword_spaces: "1", tessedit_pageseg_mode: Tesseract.PSM.AUTO });
    return w;
  });
  // A reader that failed to start (offline, a file missing) is not kept: the next try starts afresh.
  started.catch(() => { started = null; });
  return started;
}
function putAwaySoon() {
  clearTimeout(idle);
  idle = setTimeout(async () => { const was = started; started = null; try { (await was)?.terminate(); } catch { /* gone */ } }, 60000);
}

// The picture, drawn the way the reader likes it: large enough, dark letters on light, a photo's light evened out
// (src/lib/picturePrep.js). Says whether it is a photo.
async function prepared(blob) {
  const bitmap = await createImageBitmap(blob);
  const plan = prepPlan({ width: bitmap.width, height: bitmap.height });
  const canvas = document.createElement("canvas");
  canvas.width = plan.width; canvas.height = plan.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = plan.scale !== 1; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, plan.width, plan.height);
  bitmap.close?.();
  const img = ctx.getImageData(0, 0, plan.width, plan.height);
  const photo = isPhoto(img.data, plan.width, plan.height);
  if (photo) { evenLight(img.data, plan.width, plan.height); ctx.putImageData(img, 0, 0); }
  else if (darkToLight(img.data).inverted) ctx.putImageData(img, 0, 0);
  return { canvas, photo };
}

// One reading: the text line by line, the words it doubted, and how sure it was in all (0-100).
async function once(w, canvas, straighten) {
  const { data } = await w.recognize(canvas, straighten ? { rotateAuto: true } : {}, { text: true, blocks: true });
  const read = data?.blocks ? wordsRead(data.blocks) : { text: String(data?.text || ""), doubts: [] };
  return { ...read, sure: Number(data?.confidence) || 0 };
}
// A photo read with at least this confidence is not read a second time.
const SURE = 80;

// readPicture(blob, onStep?, { detail }?) -> the text in the picture, as read (lines kept); with detail, { text, doubts,
// photo }: photo says it was a photo (a note, a card), not a screenshot, for the handwriting reader (src/lib/aiReader.js).
// onStep({ status, progress }) hears how far along it is (a photo's two readings share the one bar).
export async function readPicture(blob, onStep, opts) {
  const detail = !!opts?.detail;
  clearTimeout(idle);
  const part = (lo, hi) => { step = onStep ? (m) => onStep(m?.status === "recognizing text" ? { ...m, progress: lo + (hi - lo) * (m.progress || 0) } : m) : null; };
  part(0, 1);
  try {
    const [{ canvas, photo }, w] = await Promise.all([prepared(blob), reader()]);
    if (photo) part(0, 0.7);
    let best = await once(w, canvas, false);
    if (photo && best.sure < SURE) {
      part(0.7, 1);
      const again = await once(w, canvas, true);
      if (again.sure > best.sure) best = again;
    }
    return detail ? { text: best.text, doubts: best.doubts, photo } : best.text;
  } finally {
    step = null;
    putAwaySoon();
  }
}

// The photo made ready for the handwriting reader (src/lib/aiReader.js): at most 1568 px on its long side (aiPlan), as a
// JPEG on white, its quality lowered only if it would pass what the server takes. Never kept: only the letters go back.
//   shrinkForAi(blob) -> { data (base64, no "data:" prefix), media: "image/jpeg", width, height, tokens }
const MOST_CHARS = 2_900_000;
export async function shrinkForAi(blob) {
  const bitmap = await createImageBitmap(blob);
  const plan = aiPlan({ width: bitmap.width, height: bitmap.height });
  const canvas = document.createElement("canvas");
  canvas.width = plan.width; canvas.height = plan.height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, plan.width, plan.height);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, plan.width, plan.height);
  bitmap.close?.();
  let quality = 0.85, data = "";
  for (;;) {
    data = canvas.toDataURL("image/jpeg", quality).split(",")[1] || "";
    if (data.length <= MOST_CHARS || quality < 0.5) break;
    quality -= 0.15;
  }
  canvas.width = canvas.height = 0;
  return { data, media: "image/jpeg", width: plan.width, height: plan.height, tokens: plan.tokens };
}
