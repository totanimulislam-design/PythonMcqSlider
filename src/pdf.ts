import { type Look } from "./fonts";
import { type Quiz } from "./quiz";
import { fontsReady, layout, paint } from "./render";
import { PdfCanvas, PdfFile } from "./pdfCanvas";
import { loadShaper } from "./shaper";
import { themes } from "./themes";

/**
 * Exports one page per slide, drawn by the same code as the preview so every
 * theme matches it. Text, cards and borders are vector shapes, which stay sharp
 * however far the reader zooms in. The backdrop is stored once, and the cards
 * once for each slide layout and revealed answer. `revealed` tells which slides
 * show their answer.
 */
export async function exportPdf(
  slides: Quiz[],
  theme: number,
  look: Look,
  revealed: (i: number) => boolean,
) {
  await fontsReady();
  const text = slides.flatMap((q) => [q.title, q.code, q.labels, ...q.options]);
  const shape = await loadShaper(
    `Python Quiz Question 0123456789${text.join("")}`,
  );
  const file = new PdfFile("Python Quiz");
  const stored = (key: string, i: number, layer: "backdrop" | "cards") =>
    file.once(key, () => {
      const canvas = new PdfCanvas(file, shape);
      paint(canvas, slides[i], i, theme, look, { layer, reveal: revealed(i) });
      return canvas.store();
    });
  for (let i = 0; i < slides.length; i++) {
    // Let the browser repaint between pages.
    await new Promise((done) => setTimeout(done));
    const page = new PdfCanvas(file, shape);
    page.show(stored("backdrop", i, "backdrop"));
    const reveal = revealed(i);
    const cards = JSON.stringify([
      layout(slides[i], themes[theme]),
      reveal ? slides[i].answer : -1,
    ]);
    page.show(stored(cards, i, "cards"));
    paint(page, slides[i], i, theme, look, { layer: "text", reveal });
    file.page(page);
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file.save());
  link.download = "Python Quiz.pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
