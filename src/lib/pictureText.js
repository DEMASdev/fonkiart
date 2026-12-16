// The one door to "From a picture" (Admin -> Orders and Clients; Andy, 2026-12-16): the reader (src/lib/readPicture.js
// and tesseract.js) is fetched only the first time a picture is read, so the shop never carries it.
//   readPictureText(file, onStep?, { detail }?) -> the text in the picture; with detail, { text, doubts }: the words the
//                                   reader was least sure of too (src/lib/readPicture.js)
//   shrinkPicture(file)             -> the photo made small for the handwriting reader (readPicture.js shrinkForAi)
//   pictureIn(dataTransfer)         -> the first picture in a paste or a drop, or null
//   textIn(dataTransfer)            -> the text in a paste or a drop, or ""
let loading = null;
export async function readPictureText(file, onStep, opts) {
  loading ||= import("./readPicture.js");
  try {
    const { readPicture } = await loading;
    return await readPicture(file, onStep, opts);
  } catch (e) {
    // A reader that could not be fetched (offline, a new version of the site) is fetched again next time.
    loading = null;
    throw e;
  }
}

export async function shrinkPicture(file) {
  loading ||= import("./readPicture.js");
  try {
    const { shrinkForAi } = await loading;
    return await shrinkForAi(file);
  } catch (e) {
    loading = null;
    throw e;
  }
}

const isPicture = (f) => !!f && typeof f.type === "string" && f.type.startsWith("image/");
export function pictureIn(dt) {
  if (!dt) return null;
  const files = [...(dt.files || [])];
  const fromFiles = files.find(isPicture);
  if (fromFiles) return fromFiles;
  for (const item of [...(dt.items || [])]) {
    if (item.kind === "file" && String(item.type || "").startsWith("image/")) { const f = item.getAsFile?.(); if (f) return f; }
  }
  return null;
}
export const textIn = (dt) => String(dt?.getData?.("text/plain") || dt?.getData?.("text") || "");
