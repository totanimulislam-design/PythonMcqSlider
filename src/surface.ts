/**
 * The part of the canvas API the slides are drawn with. A real 2D context is a
 * Surface, and so is PdfCanvas, so one set of drawing code makes both the
 * preview and a vector PDF.
 */
export type ImageSource = HTMLCanvasElement | HTMLImageElement | ImageBitmap;

export interface Surface {
  /** Set when shapes are kept as shapes rather than turned into pixels. */
  readonly vector?: true;
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  lineDashOffset: number;
  globalAlpha: number;
  globalCompositeOperation: GlobalCompositeOperation;
  imageSmoothingQuality: ImageSmoothingQuality;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  direction: CanvasDirection;
  letterSpacing: string;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(angle: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x: number,
    y: number,
  ): void;
  arc(x: number, y: number, r: number, from: number, to: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  roundRect(x: number, y: number, w: number, h: number, r: number): void;
  fill(rule?: CanvasFillRule): void;
  stroke(): void;
  clip(rule?: CanvasFillRule): void;
  setLineDash(segments: number[]): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  createLinearGradient(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): CanvasGradient;
  createRadialGradient(
    x1: number,
    y1: number,
    r1: number,
    x2: number,
    y2: number,
    r2: number,
  ): CanvasGradient;
  drawImage(
    image: ImageSource,
    x: number,
    y: number,
    w: number,
    h: number,
    sourceX?: number,
    sourceY?: number,
    sourceWidth?: number,
    sourceHeight?: number,
  ): void;
  measureText(text: string): TextMetrics;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
}

/**
 * Adds an SVG path to the current path. It knows the commands used by font
 * outlines (M L Q C Z) and by the Python logo (M l h v c a z), whose only arcs
 * are clockwise half circles.
 */
export function trace(g: Surface, d: string) {
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0;
  for (const [, command, list] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const v = (list.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(
      Number,
    );
    const curve = (a: number[]) => {
      g.bezierCurveTo(a[0], a[1], a[2], a[3], a[4], a[5]);
      [x, y] = [a[4], a[5]];
    };
    const line = (toX: number, toY: number) => g.lineTo((x = toX), (y = toY));
    if (command === "M") {
      g.moveTo((startX = x = v[0]), (startY = y = v[1]));
      // SVG permits subsequent coordinate pairs after M to be implicit lines.
      for (let i = 2; i + 1 < v.length; i += 2) line(v[i], v[i + 1]);
    } else if (command === "L") {
      for (let i = 0; i + 1 < v.length; i += 2) line(v[i], v[i + 1]);
    } else if (command === "C") {
      for (let i = 0; i + 5 < v.length; i += 6) curve(v.slice(i, i + 6));
    } else if (command === "Q") {
      for (let i = 0; i + 3 < v.length; i += 4) {
        const [cx, cy, toX, toY] = v.slice(i, i + 4);
        curve([
          x + ((cx - x) * 2) / 3,
          y + ((cy - y) * 2) / 3,
          toX + ((cx - toX) * 2) / 3,
          toY + ((cy - toY) * 2) / 3,
          toX,
          toY,
        ]);
      }
    } else if (command === "l")
      for (let i = 0; i + 1 < v.length; i += 2) line(x + v[i], y + v[i + 1]);
    else if (command === "h") for (const dx of v) line(x + dx, y);
    else if (command === "v") for (const dy of v) line(x, y + dy);
    else if (command === "c")
      for (let i = 0; i + 5 < v.length; i += 6)
        curve(v.slice(i, i + 6).map((n, j) => n + (j % 2 ? y : x)));
    else if (command === "a")
      for (let i = 0; i + 6 < v.length; i += 7) {
        const [dx, dy] = [v[i + 5], v[i + 6]];
        const from = Math.atan2(-dy, -dx);
        g.arc(x + dx / 2, y + dy / 2, v[i], from, from + Math.PI);
        x += dx;
        y += dy;
      }
    else {
      g.closePath();
      [x, y] = [startX, startY];
    }
  }
}
