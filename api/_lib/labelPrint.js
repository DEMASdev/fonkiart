import { PDFDocument, degrees } from "pdf-lib";

// The label, printed smaller. Andy, 2026-12-21: "when printing the shipping label it should be 20% smaller than the
// actual size it has plz". Each page keeps its own size and turn; what is drawn on it is redrawn at PRINT_SCALE of its
// size, centred. So it prints 80% of the size it printed before, whether the printer fits the page or prints it as it
// is (a smaller PAGE would be stretched back up by "fit to page"). Text and barcodes stay vector: as sharp as before.
export const PRINT_SCALE = 0.8;

export async function smallerLabel(bytes, scale = PRINT_SCALE) {
  if (!(scale > 0 && scale <= 1)) throw new Error("The label's scale must be above 0 and at most 1.");
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create({ updateMetadata: false });
  const pages = await out.embedPdf(src, src.getPageIndices());
  pages.forEach((p, i) => {
    const { width, height } = p;
    const page = out.addPage([width, height]);
    page.setRotation(degrees(src.getPage(i).getRotation().angle));
    page.drawPage(p, { x: (width * (1 - scale)) / 2, y: (height * (1 - scale)) / 2, xScale: scale, yScale: scale });
  });
  return out.save();
}
