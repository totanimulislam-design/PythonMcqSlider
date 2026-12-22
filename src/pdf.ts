import { jsPDF } from "jspdf";
import { type Look } from "./fonts";
import { type Quiz } from "./quiz";
import { draw, fontsReady, layout } from "./render";
import { themes } from "./themes";

const PAGE = [960, 540];

/**
 * Exports one page per slide, drawn by the same code as the preview so every
 * theme matches it. The artwork is stored once for each slide layout and
 * shared between pages. The text goes on top as 360 dpi images, because jsPDF
 * cannot shape Bangla text.
 */
export async function exportPdf(slides: Quiz[], theme: number, look: Look) {
  await fontsReady();
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: PAGE,
    compress: true,
    putOnlyUsedFonts: true,
  });
  pdf.setProperties({ title: "Python Quiz", subject: "Quiz slides" });
  const canvas = document.createElement("canvas");
  const crop = document.createElement("canvas");
  const shared = new Set<string>();
  for (let i = 0; i < slides.length; i++) {
    // Let the browser repaint between pages.
    await new Promise((done) => setTimeout(done));
    if (i) pdf.addPage(PAGE, "landscape");
    const art = JSON.stringify(layout(slides[i], themes[theme]));
    let image = "";
    if (!shared.has(art)) {
      draw(canvas, slides[i], i, theme, look, { width: 3840, layer: "art" });
      image = canvas.toDataURL("image/jpeg", 0.93);
      shared.add(art);
    }
    // jsPDF reuses the stored image when the alias is already known.
    pdf.addImage(image, "JPEG", 0, 0, PAGE[0], PAGE[1], art);
    // 4800 pixels across the 1600-unit slide is 3 per unit, or 360 dpi. Only the
    // areas with text are stored, which keeps the export fast.
    const areas = draw(canvas, slides[i], i, theme, look, {
      width: 4800,
      layer: "text",
    });
    areas.forEach((area, n) => {
      const [x, y] = area.map((v) => Math.max(0, Math.floor(v * 3)));
      const w = (crop.width = Math.ceil(area[2] * 3));
      const h = (crop.height = Math.ceil(area[3] * 3));
      crop.getContext("2d")!.drawImage(canvas, -x, -y);
      const text = crop.toDataURL("image/png");
      pdf.addImage(text, "PNG", x / 5, y / 5, w / 5, h / 5, `${i}-${n}`, "FAST");
    });
  }
  pdf.save("Python Quiz.pdf");
}
