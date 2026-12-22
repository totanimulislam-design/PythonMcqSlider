import { stackOf, type Look } from "./fonts";
import { type Quiz } from "./quiz";
import {
  badge,
  badgeInk,
  panel,
  resetScenes,
  sans,
  scene,
  tick,
  type Box,
} from "./skins";
import { inkOf, textOn, themes, type Theme } from "./themes";
// Kalpurush only covers Bangla (see its unicode-range), so Latin text falls
// through to the second font.
const mono = 'Kalpurush, "JetBrains Mono", monospace';
let loading: Promise<void> | undefined;
// Scenes include the "Python Quiz" title, so any drawn before the fonts
// arrived are thrown away once.
export const fontsReady = () =>
  (loading ??= Promise.all([
    document.fonts.load("16px Kalpurush", "ক"),
    document.fonts.load("16px Lipishree", "ক"),
    document.fonts.load('650 39px "Inter Variable"'),
    document.fonts.load('16px "JetBrains Mono"'),
    document.fonts.ready,
  ]).then(resetScenes));
const darkSyntax = {
  call: "#70cfff",
  number: "#ffbc79",
  string: "#8cf3c4",
  operator: "#ef8dff",
  plain: "#f7f6ff",
};
const lightSyntax = {
  call: "#1a56b8",
  number: "#a3460b",
  string: "#0e6a4b",
  operator: "#93259f",
  plain: "#1b1e30",
};

/** Where everything goes on the 1600 x 900 slide. */
export function layout(q: Quiz, t: Theme) {
  const bento = t.style === "bento";
  const [top, bottom] = bento ? [298, 856] : [307, 830];
  const [left, leftWidth] = bento ? [44, 872] : [90, 826];
  const [right, rightWidth] = bento ? [940, 616] : [964, 546];
  const rows = q.options.length;
  const gap = rows > 5 ? 12 : bento ? 24 : 21;
  const h = Math.min(164, (bottom - top - gap * (rows - 1)) / rows);
  const code = 116 + 55 * (q.code.split("\n").length - 1);
  return {
    titleCard: bento ? ([44, 44, 1092, 230, 34] as Box) : null,
    title: bento ? [84, 64, 1012, 190] : [90, 140, 1420, 140],
    pill: (bento ? [1160, 174, 396, 100, 34] : [1228, 48, 282, 76, 38]) as Box,
    // The rest of the left side is deliberately left as plain background.
    code: q.code
      ? ([left, top, leftWidth, Math.min(bottom - top, code), 21] as Box)
      : null,
    options: q.options.map(
      (_, i): Box => [right, top + i * (h + gap), rightWidth, h, 24],
    ),
  };
}

/**
 * Draws a slide. `layer` limits it to the artwork (background, cards, letter
 * tiles) or to the text on a transparent canvas; the PDF stores them apart.
 * Returns the areas that contain text, as [x, y, width, height].
 */
export function draw(
  canvas: HTMLCanvasElement,
  q: Quiz,
  n: number,
  theme: number,
  look: Look,
  {
    reveal = false,
    width: w = 1920,
    layer,
  }: { reveal?: boolean; width?: number; layer?: "art" | "text" } = {},
) {
  const t = themes[theme];
  const k = w / 1600;
  canvas.width = w;
  canvas.height = (w * 9) / 16;
  const c = canvas.getContext("2d")!;
  c.scale(k, k);
  const at = layout(q, t);
  const tile = ([x, y, , h]: Box): Box => {
    const b = Math.min(68, h * 0.72);
    return [x + 30, y + (h - b) / 2, b, b, 17];
  };
  const isCorrect = (i: number) => reveal && i === q.answer;

  if (layer !== "text") {
    const s = scene(t, w);
    c.drawImage(s.image, 0, 0, 1600, 900);
    if (at.titleCard) panel(c, t, s, k, "card", at.titleCard);
    panel(c, t, s, k, "pill", at.pill);
    if (at.code) panel(c, t, s, k, "code", at.code);
    at.options.forEach((box, i) => {
      panel(c, t, s, k, "option", box, isCorrect(i));
      badge(c, t, k, tile(box), isCorrect(i));
      if (isCorrect(i) && t.style !== "classic")
        tick(c, box[0] + box[2] - 14, box[1] + 10);
    });
  }
  const areas: [number, number, number, number][] = [];
  if (layer === "art") return areas;

  const syntax = t.light ? lightSyntax : darkSyntax;
  function text(
    value: string,
    x: number,
    y: number,
    width: number,
    height: number,
    size: number,
    bold: number,
    ink = inkOf(t),
    font = sans,
  ) {
    const code = font === mono;
    let lines: string[] = [];
    do {
      c.font = `${bold} ${size}px ${font}`;
      lines = [];
      for (const row of value.split("\n")) {
        let line = "";
        for (const word of row.split(/(\s+)/)) {
          if (c.measureText(line + word).width > width && line.trim()) {
            lines.push(line.trimEnd());
            line = word.trimStart();
          } else line += word;
        }
        lines.push(line);
      }
      if (lines.length * size * 1.25 <= height) break;
      size -= 2;
    } while (size > 6);
    c.fillStyle = ink;
    c.textBaseline = "middle";
    const middle = (i: number) =>
      y + height / 2 + (i - (lines.length - 1) / 2) * size * 1.25;
    // Bangla marks and swashes can reach well outside the text's own box, so
    // the area is measured from the ink.
    const metrics = lines.map((line) => c.measureText(line));
    const most = (of: (m: TextMetrics, i: number) => number) =>
      Math.max(...metrics.map(of));
    const x1 = x - most((m) => m.actualBoundingBoxLeft) - 10;
    const x2 = x + most((m) => m.actualBoundingBoxRight) + 10;
    const y1 = -most((m, i) => m.actualBoundingBoxAscent - middle(i)) - 10;
    const y2 = most((m, i) => m.actualBoundingBoxDescent + middle(i)) + 10;
    areas.push([x1, y1, x2 - x1, y2 - y1]);
    lines.forEach((line, i) => {
      const cy = middle(i);
      if (code && c.measureText(line).width <= width) {
        let dx = x;
        for (const token of line.split(
          /(\bprint\b|\b\d+\b|".*?"|'.*?'|\*\*|\/\/|[+\-*%=])/g,
        )) {
          c.fillStyle =
            token === "print"
              ? syntax.call
              : /^\d/.test(token)
                ? syntax.number
                : /^["']/.test(token)
                  ? syntax.string
                  : /^[+\-*%=/]/.test(token)
                    ? syntax.operator
                    : syntax.plain;
          c.fillText(token, dx, cy);
          dx += c.measureText(token).width;
        }
      } else c.fillText(line, x, cy, width);
    });
  }
  const { question, options } = look;
  const optionFont = stackOf(options.font);
  const [tx, ty, tw, th] = at.title;
  text(
    q.title,
    tx,
    ty,
    tw,
    th,
    60,
    720,
    question.color || inkOf(t),
    stackOf(question.font),
  );
  if (at.code) {
    const [x, y, width, height] = at.code;
    text(q.code, x + 36, y + 20, width - 72, height - 40, 44, 500, undefined, mono);
  }
  const [px, py, pw, ph] = at.pill;
  c.textAlign = "center";
  text(
    "Question " + String(n + 1).padStart(2, "0"),
    px + pw / 2,
    py,
    pw - 20,
    ph,
    33,
    600,
    t.style === "bento" ? textOn(t.accent) : inkOf(t),
  );
  at.options.forEach((box, i) => {
    const [x, y, width, h] = box;
    const [bx, , b] = tile(box);
    c.textAlign = "center";
    text(
      q.labels[i],
      bx + b / 2,
      y,
      b,
      h,
      b * 0.6,
      700,
      badgeInk(t, isCorrect(i)),
      optionFont,
    );
    c.textAlign = "left";
    text(
      q.options[i],
      x + 58 + b,
      y + 6,
      width - 90 - b,
      h - 12,
      43,
      550,
      // The revealed answer sits on green, so it is always white.
      isCorrect(i) ? "#ffffff" : options.color || inkOf(t),
      optionFont,
    );
  });
  return areas;
}
export async function exportDeck(slides: Quiz[], theme: number, look: Look) {
  await fontsReady();
  const { default: PowerPoint } = await import("pptxgenjs");
  const deck = new PowerPoint();
  deck.layout = "LAYOUT_WIDE";
  deck.title = "Python Quiz";
  const canvas = document.createElement("canvas");
  slides.forEach((q, i) => {
    draw(canvas, q, i, theme, look);
    const page = deck.addSlide();
    page.addImage({
      data: canvas.toDataURL("image/jpeg", 0.95),
      x: 0,
      y: 0,
      w: 13.3333,
      h: 7.5,
    });
    if (q.answer >= 0)
      page.addNotes(`Answer: ${q.labels[q.answer]}) ${q.options[q.answer]}`);
  });
  await deck.writeFile({ fileName: "Python Quiz.pptx" });
}
