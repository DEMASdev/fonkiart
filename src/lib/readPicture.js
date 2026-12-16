// "From a picture" (Admin -> Orders and Clients; Andy, 2026-12-16: "take a screenshoot or picture etc etc recognize the
// information"): the words in a screenshot or a photo, read IN THIS BROWSER by tesseract.js (Apache-2.0). Nothing is
// uploaded: the picture never leaves the device, and nothing of it is kept. Loaded only when a picture is first read
// (src/lib/pictureText.js imports this file on demand), never with the shop.
//
// Everything the reader needs comes from this site, never from an outside CDN (public/ocr/, licences beside them):
//   worker.min.js                        the reader's helper, from tesseract.js
//   tesseract-core-simd-lstm.js + .wasm  the reader itself, for browsers with SIMD (nearly all today); the .js
//                                        fetches the .wasm beside it (from the helper's own folder, /ocr/)
//   tesseract-core-lstm.js + .wasm       the same, for the few without
//   lang/eng.traineddata.gz, spa...gz    English and Spanish (collectors write from Costa Rica too), lang/SOURCE.txt
// The two languages are kept by the browser after the first read (its own store), so the next picture reads at once.
import Tesseract from "tesseract.js/dist/tesseract.esm.min.js";
import { prepPlan, darkToLight } from "./picturePrep.js";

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
  started = Tesseract.createWorker(["eng", "spa"], Tesseract.OEM.LSTM_ONLY, {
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

// The picture, drawn the way the reader likes it: large enough, dark letters on light (src/lib/picturePrep.js).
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
  if (darkToLight(img.data).inverted) ctx.putImageData(img, 0, 0);
  return canvas;
}

// readPicture(blob, onStep?) -> the text in the picture, as read (lines kept). onStep({ status, progress }) hears how
// far along it is.
export async function readPicture(blob, onStep) {
  clearTimeout(idle);
  step = onStep || null;
  try {
    const [canvas, w] = await Promise.all([prepared(blob), reader()]);
    const { data } = await w.recognize(canvas);
    return String(data?.text || "");
  } finally {
    step = null;
    putAwaySoon();
  }
}
