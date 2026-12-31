import { zlibSync } from "fflate";
import { type Shape } from "./shaper";
import { trace, type Surface } from "./surface";

/** Builds bytes from a function; much faster than Uint8Array.from. */
function bytes(length: number, at: (i: number) => number) {
  const data = new Uint8Array(length);
  for (let i = 0; i < length; i++) data[i] = at(i);
  return data;
}
const latin = (text: string) => bytes(text.length, (i) => text.charCodeAt(i));
const num = (v: number) => String(+v.toFixed(3));
const nums = (...v: number[]) => v.map(num).join(" ");

/** Collects numbered PDF objects and joins them into a file. */
export class PdfFile {
  private objects: Uint8Array<ArrayBuffer>[][] = [];
  private known = new Map<string, number>();
  private pages: number[] = [];
  private tree = this.add("");
  private info: number;

  constructor(title: string) {
    this.info = this.add(`<</Title(${title})/Creator(PySlides)>>`);
  }
  private set(id: number, dict: string, data?: Uint8Array) {
    this.objects[id - 1] = data
      ? [
          latin(`${dict.slice(0, -2)}/Length ${data.length}>>\nstream\n`),
          data as Uint8Array<ArrayBuffer>,
          latin("\nendstream"),
        ]
      : [latin(dict)];
  }
  /** Adds an object. Objects without data are shared when they are equal. */
  add(dict: string, data?: Uint8Array) {
    const old = data ? undefined : this.known.get(dict);
    if (old) return old;
    const id = this.objects.push([]);
    this.set(id, dict, data);
    if (!data) this.known.set(dict, id);
    return id;
  }
  /** Adds a compressed stream. */
  deflate(dict: string, data: Uint8Array) {
    return this.add(
      `${dict.slice(0, -2)}/Filter/FlateDecode>>`,
      zlibSync(data),
    );
  }
  /** Returns the result of `make`, calling it only once for each key. */
  once(key: string, make: () => number) {
    let id = this.known.get(key);
    if (!id) this.known.set(key, (id = make()));
    return id;
  }
  /** Adds a page that shows the 1600 x 900 slide at 960 x 540 points. */
  page(canvas: PdfCanvas) {
    const [dict, ops] = canvas.finish();
    const body = this.deflate("<<>>", latin(`.6 0 0 -.6 0 540 cm\n${ops}`));
    this.pages.push(
      this.add(
        `<</Type/Page/Parent ${this.tree} 0 R/MediaBox[0 0 960 540]` +
          `/Group<</S/Transparency/CS/DeviceRGB>>` +
          `/Resources${dict}/Contents ${body} 0 R>>`,
      ),
    );
  }
  save() {
    const kids = this.pages.map((id) => `${id} 0 R`).join(" ");
    this.set(
      this.tree,
      `<</Type/Pages/Count ${this.pages.length}/Kids[${kids}]>>`,
    );
    const root = this.add(`<</Type/Catalog/Pages ${this.tree} 0 R>>`);
    // The four high bytes mark the file as binary.
    const parts = [latin("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")];
    let size = parts[0].length;
    const push = (part: Uint8Array<ArrayBuffer>) => {
      parts.push(part);
      size += part.length;
    };
    const table = this.objects.map((object, i) => {
      const at = size;
      push(latin(`${i + 1} 0 obj\n`));
      object.forEach(push);
      push(latin("\nendobj\n"));
      return `${String(at).padStart(10, "0")} 00000 n \n`;
    });
    const count = table.length + 1;
    const start = size;
    push(
      latin(
        `xref\n0 ${count}\n0000000000 65535 f \n${table.join("")}` +
          `trailer\n<</Size ${count}/Root ${root} 0 R/Info ${this.info} 0 R>>\n` +
          `startxref\n${start}\n%%EOF\n`,
      ),
    );
    return new Blob(parts, { type: "application/pdf" });
  }
}

type Rgb = [r: number, g: number, b: number];
/** Reads #rgb, #rrggbb and #rrggbbaa, the only forms the slides use. */
function colorOf(css: string): { rgb: Rgb; alpha: number } {
  const hex = css.length === 4 ? css.replace(/[^#]/g, "$&$&") : css;
  const [r, g, b, a] = [1, 3, 5, 7].map(
    (i) => parseInt(hex.slice(i, i + 2) || "ff", 16) / 255,
  );
  return { rgb: [r, g, b], alpha: a };
}

class Gradient implements CanvasGradient {
  private stops: [at: number, css: string][] = [];
  constructor(
    private type: 2 | 3,
    private coords: number[],
  ) {}
  addColorStop(at: number, css: string) {
    this.stops.push([at, css]);
  }
  /** The most opaque stop; the soft mask is relative to it. */
  get alpha() {
    return Math.max(...this.stops.map(([, css]) => colorOf(css).alpha));
  }
  private shading(file: PdfFile, space: string, of: (css: string) => number[]) {
    const { stops } = this;
    const parts = stops.slice(1).map(([, css], i) => {
      const [from, to] = [of(stops[i][1]), of(css)];
      return `<</FunctionType 2/Domain[0 1]/N 1/C0[${nums(...from)}]/C1[${nums(...to)}]>>`;
    });
    const bounds = nums(...stops.slice(1, -1).map(([at]) => at));
    const encode = parts.map(() => "0 1").join(" ");
    return file.add(
      `<</ShadingType ${this.type}/ColorSpace/${space}` +
        `/Coords[${nums(...this.coords)}]/Extend[true true]` +
        `/Function<</FunctionType 3/Domain[0 1]/Functions[${parts.join("")}]` +
        `/Bounds[${bounds}]/Encode[${encode}]>>>>`,
    );
  }
  pattern(file: PdfFile) {
    const colors = this.shading(file, "DeviceRGB", (css) => colorOf(css).rgb);
    return file.add(`<</PatternType 2/Shading ${colors} 0 R>>`);
  }
  /** A soft mask holding the opacity of the stops, if they differ. */
  mask(file: PdfFile) {
    const { alpha } = this;
    if (this.stops.every(([, css]) => colorOf(css).alpha === alpha)) return "";
    const levels = this.shading(file, "DeviceGray", (css) => [
      colorOf(css).alpha / alpha,
    ]);
    const group = file.once(`mask ${levels}`, () =>
      file.deflate(
        `<</Type/XObject/Subtype/Form/BBox[0 0 1600 900]` +
          `/Group<</S/Transparency/CS/DeviceGray>>` +
          `/Resources<</Shading<</S${levels} ${levels} 0 R>>>>>>`,
        latin(`/S${levels} sh`),
      ),
    );
    return `<</S/Luminosity/G ${group} 0 R>>`;
  }
}

type Step = [op: "m" | "l" | "c" | "h", ...points: number[]];
const scratch = (w: number, h: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  return canvas.getContext("2d", { willReadFrequently: true })!;
};

/**
 * A 1600 x 900 canvas that records PDF drawing commands. Shapes, gradients and
 * text stay vector, so they are sharp at any zoom. Only blurred shadows, the
 * images passed to drawImage and characters missing from the slide fonts, such
 * as emoji, are stored as pixels.
 */
export class PdfCanvas implements Surface {
  readonly vector = true;
  fillStyle: Surface["fillStyle"] = "#000000";
  strokeStyle: Surface["strokeStyle"] = "#000000";
  lineWidth = 1;
  lineCap: CanvasLineCap = "butt";
  lineJoin: CanvasLineJoin = "miter";
  globalAlpha = 1;
  globalCompositeOperation: GlobalCompositeOperation = "source-over";
  imageSmoothingQuality: ImageSmoothingQuality = "high";
  shadowColor = "#00000000";
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;
  font = "400 16px sans-serif";
  textAlign: CanvasTextAlign = "left";
  textBaseline: CanvasTextBaseline = "alphabetic";
  // The current scale and offset. Nothing on a slide is rotated.
  private view: [sx: number, sy: number, dx: number, dy: number] = [1, 1, 0, 0];
  private stack: object[] = [];
  private path: Step[] = [];
  private ops: string[] = [];
  private used = new Map<string, Set<number>>();
  private ruler = scratch(1, 1);

  constructor(
    private file: PdfFile,
    private shape: Shape,
  ) {}

  /** The resource dictionary and the drawing commands. */
  finish(): [string, string] {
    const dict = [...this.used].map(
      ([kind, ids]) =>
        `/${kind}<<${[...ids].map((id) => `/R${id} ${id} 0 R`).join("")}>>`,
    );
    return [`<<${dict.join("")}>>`, this.ops.join("\n")];
  }
  /** Stores the drawing once, to be shown on several pages with `show`. */
  store() {
    const [dict, ops] = this.finish();
    return this.file.deflate(
      `<</Type/XObject/Subtype/Form/BBox[0 0 1600 900]/Resources${dict}>>`,
      latin(ops),
    );
  }
  show(form: number) {
    this.ops.push(`${this.use("XObject", form)} Do`);
  }
  private use(kind: string, id: number) {
    if (!this.used.has(kind)) this.used.set(kind, new Set());
    this.used.get(kind)!.add(id);
    return `/R${id}`;
  }

  save() {
    this.stack.push({ ...this });
    this.ops.push("q");
  }
  restore() {
    // The current path is not part of the saved state.
    const { path } = this;
    Object.assign(this, this.stack.pop(), { path });
    this.ops.push("Q");
  }
  translate(x: number, y: number) {
    const [sx, sy, dx, dy] = this.view;
    this.view = [sx, sy, dx + x * sx, dy + y * sy];
  }
  scale(x: number, y: number) {
    const [sx, sy, dx, dy] = this.view;
    this.view = [sx * x, sy * y, dx, dy];
  }

  private step(op: Step[0], ...points: number[]) {
    const [sx, sy, dx, dy] = this.view;
    this.path.push([
      op,
      ...points.map((v, i) => (i % 2 ? v * sy + dy : v * sx + dx)),
    ]);
  }
  beginPath() {
    this.path = [];
  }
  closePath() {
    if (this.path.length) this.step("h");
  }
  moveTo(x: number, y: number) {
    this.step("m", x, y);
  }
  lineTo(x: number, y: number) {
    this.step(this.path.length ? "l" : "m", x, y);
  }
  bezierCurveTo(...points: [number, number, number, number, number, number]) {
    this.step("c", ...points);
  }
  arc(x: number, y: number, r: number, from: number, to: number) {
    const sweep = Math.min(to - from, Math.PI * 2);
    const parts = Math.ceil(sweep / (Math.PI / 2));
    const turn = sweep / parts;
    const pull = (4 / 3) * Math.tan(turn / 4) * r;
    this.lineTo(x + r * Math.cos(from), y + r * Math.sin(from));
    for (let i = 0; i < parts; i++) {
      const [a, b] = [from + i * turn, from + (i + 1) * turn];
      const [ax, ay, bx, by] = [a, b].flatMap((v) => [
        Math.cos(v),
        Math.sin(v),
      ]);
      this.bezierCurveTo(
        x + r * ax - pull * ay,
        y + r * ay + pull * ax,
        x + r * bx + pull * by,
        y + r * by - pull * bx,
        x + r * bx,
        y + r * by,
      );
    }
    if (sweep === Math.PI * 2) this.closePath();
  }
  rect(x: number, y: number, w: number, h: number) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    const turn = Math.PI / 2;
    this.moveTo(x + r, y);
    this.arc(x + w - r, y + r, r, -turn, 0);
    this.arc(x + w - r, y + h - r, r, 0, turn);
    this.arc(x + r, y + h - r, r, turn, 2 * turn);
    this.arc(x + r, y + r, r, 2 * turn, 3 * turn);
    this.closePath();
  }

  private outline() {
    // Two decimals are within half a pixel even at 6400%.
    const place = (v: number) => Math.round(v * 100) / 100;
    return this.path
      .map(([op, ...p]) => [...p.map(place), op].join(" "))
      .join("\n");
  }
  /** Sets the opacity and blending. The style is reset by every paint. */
  private opacity(alpha: number, mask = "") {
    const mode = this.globalCompositeOperation;
    const blend = mode === "screen" ? "Screen" : "Normal";
    const id = this.file.add(
      `<</ca ${num(alpha)}/CA ${num(alpha)}/BM/${blend}/SMask${mask || "/None"}>>`,
    );
    this.ops.push(`${this.use("ExtGState", id)} gs`);
  }
  private paint(style: Surface["fillStyle"], stroke: boolean) {
    if (style instanceof Gradient) {
      this.opacity(style.alpha * this.globalAlpha, style.mask(this.file));
      const pattern = this.use("Pattern", style.pattern(this.file));
      this.ops.push(
        stroke ? `/Pattern CS ${pattern} SCN` : `/Pattern cs ${pattern} scn`,
      );
      return;
    }
    const { rgb, alpha } = colorOf(String(style));
    this.opacity(alpha * this.globalAlpha);
    this.ops.push(`${nums(...rgb)} ${stroke ? "RG" : "rg"}`);
  }
  fill(rule?: CanvasFillRule) {
    if (!this.path.length) return;
    const star = rule === "evenodd" ? "*" : "";
    this.shadow(false, rule);
    this.paint(this.fillStyle, false);
    this.ops.push(`${this.outline()} f${star}`);
  }
  stroke() {
    if (!this.path.length) return;
    this.shadow(true);
    this.paint(this.strokeStyle, true);
    const cap = ["butt", "round", "square"].indexOf(this.lineCap);
    const join = ["miter", "round", "bevel"].indexOf(this.lineJoin);
    const width = num(this.lineWidth * this.view[0]);
    this.ops.push(`${width} w ${cap} J ${join} j\n${this.outline()} S`);
  }
  clip(rule?: CanvasFillRule) {
    this.ops.push(`${this.outline()} W${rule === "evenodd" ? "*" : ""} n`);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    const { path } = this;
    this.path = [];
    this.rect(x, y, w, h);
    this.fill();
    this.path = path;
  }
  createLinearGradient(...coords: number[]) {
    return new Gradient(2, coords);
  }
  createRadialGradient(...coords: number[]) {
    return new Gradient(3, coords);
  }

  /**
   * PDF has no blur, so shadows are images. They hold only the opacity, at a
   * resolution chosen to suit the blur; there is no detail to lose.
   */
  private shadow(stroke: boolean, rule?: CanvasFillRule) {
    const { rgb, alpha } = colorOf(this.shadowColor);
    const { shadowBlur: blur, shadowOffsetX: ox, shadowOffsetY: oy } = this;
    if (!alpha || !(blur || ox || oy)) return;
    const width = stroke ? this.lineWidth * this.view[0] : 0;
    const pad = blur * 1.5 + width + 2;
    const xs = this.path.flatMap(([, ...p]) => p.filter((_, i) => !(i % 2)));
    const ys = this.path.flatMap(([, ...p]) => p.filter((_, i) => i % 2));
    const x = Math.max(0, Math.floor(Math.min(...xs) + ox - pad));
    const y = Math.max(0, Math.floor(Math.min(...ys) + oy - pad));
    const w = Math.min(1600, Math.ceil(Math.max(...xs) + ox + pad)) - x;
    const h = Math.min(900, Math.ceil(Math.max(...ys) + oy + pad)) - y;
    if (w <= 0 || h <= 0) return;
    const key = JSON.stringify([this.path, stroke, rule, width, blur, ox, oy]);
    const k = Math.min(3, Math.max(1, 40 / (blur || 1)));
    const mask = this.file.once(`shadow ${key}`, () => {
      const c = scratch(w * k, h * k);
      // The shape itself is drawn far outside the image.
      const away = 4000;
      c.scale(k, k);
      c.translate(-x - away, -y);
      c.shadowColor = "#000";
      c.shadowBlur = blur * k;
      c.shadowOffsetX = (away + ox) * k;
      c.shadowOffsetY = oy * k;
      c.beginPath();
      for (const [op, ...p] of this.path) {
        if (op === "m") c.moveTo(p[0], p[1]);
        else if (op === "l") c.lineTo(p[0], p[1]);
        else if (op === "c")
          c.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
        else c.closePath();
      }
      c.lineWidth = width;
      if (stroke) c.stroke();
      else c.fill(rule);
      return this.alphaOf(c);
    });
    const [iw, ih] = [Math.ceil(w * k), Math.ceil(h * k)];
    // One flat colour: every pixel is entry 0 of a one-colour palette.
    const hex = rgb.map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, "0"),
    );
    const image = this.file.once(`tint ${mask} ${hex.join("")}`, () =>
      this.file.deflate(
        `<</Type/XObject/Subtype/Image/Width ${iw}/Height ${ih}` +
          `/ColorSpace[/Indexed/DeviceRGB 0<${hex.join("")}>]` +
          `/BitsPerComponent 1/Interpolate true/SMask ${mask} 0 R>>`,
        new Uint8Array(Math.ceil(iw / 8) * ih),
      ),
    );
    this.opacity(alpha * this.globalAlpha);
    this.place(image, x, y, w, h);
  }
  private alphaOf(c: CanvasRenderingContext2D) {
    const { width, height } = c.canvas;
    const { data } = c.getImageData(0, 0, width, height);
    return this.file.deflate(
      `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}` +
        `/ColorSpace/DeviceGray/BitsPerComponent 8/Interpolate true>>`,
      bytes(width * height, (i) => data[i * 4 + 3]),
    );
  }
  private place(image: number, x: number, y: number, w: number, h: number) {
    // Images are stored upright, but the page is flipped to count downwards.
    this.ops.push(
      `q ${nums(w, 0, 0, -h, x, y + h)} cm ${this.use("XObject", image)} Do Q`,
    );
  }
  /** Draws an opaque image, or one that is being screened onto the slide. */
  drawImage(
    source: HTMLCanvasElement,
    x: number,
    y: number,
    w: number,
    h: number,
  ) {
    // Small, soft images are enlarged here, because some viewers show their
    // pixels as blocks. Screening with black changes nothing, so black can
    // stand in for transparent.
    const c = scratch(
      Math.max(source.width, w * 1.2),
      Math.max(source.height, h * 1.2),
    );
    const { width, height } = c.canvas;
    c.fillRect(0, 0, width, height);
    c.imageSmoothingQuality = "high";
    c.drawImage(source, 0, 0, width, height);
    const jpeg = c.canvas.toDataURL("image/jpeg", 1).split(",")[1];
    const image = this.file.once(jpeg, () =>
      this.file.add(
        `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}` +
          `/ColorSpace/DeviceRGB/BitsPerComponent 8/Interpolate true` +
          `/Filter/DCTDecode>>`,
        latin(atob(jpeg)),
      ),
    );
    this.opacity(this.globalAlpha);
    const [sx, sy, dx, dy] = this.view;
    this.place(image, x * sx + dx, y * sy + dy, w * sx, h * sy);
  }

  measureText(text: string) {
    this.ruler.font = this.font;
    this.ruler.textAlign = this.textAlign;
    this.ruler.textBaseline = this.textBaseline;
    return this.ruler.measureText(text);
  }
  fillText(text: string, x: number, y: number, maxWidth = Infinity) {
    const [, weight, px, families] = this.font.match(
      /^(\d+) ([\d.]+)px (.+)$/,
    )!;
    const size = Number(px);
    // Widths come from the browser, so lines sit exactly as in the preview.
    const full = this.measureText(text).width;
    if (!full) return;
    const squeeze = Math.min(1, maxWidth / full);
    const start = this.textAlign === "center" ? x - (full * squeeze) / 2 : x;
    // How far the alphabetic baseline is below the one asked for.
    const ascent = this.measureText("x").actualBoundingBoxAscent;
    this.ruler.textBaseline = "alphabetic";
    const drop = this.ruler.measureText("x").actualBoundingBoxAscent - ascent;
    const { path, view } = this;
    let at = start;
    for (const run of this.shape(text, Number(weight), families)) {
      if (!run.glyphs) {
        at += this.pixels(run.text, at, y + drop, squeeze);
        continue;
      }
      const em = size / run.unit;
      this.path = [];
      for (const glyph of run.glyphs) {
        this.translate(at + glyph.x * em * squeeze, y + drop - glyph.y * em);
        this.scale(em * squeeze, -em);
        trace(this, glyph.path);
        this.view = view;
      }
      at += run.width * size * squeeze;
      this.paint(this.fillStyle, false);
      if (run.thicken) {
        // Browsers imitate bold by widening the outlines by 1/32 em.
        this.paint(this.fillStyle, true);
        this.ops.push(`${num(size / 32)} w 0 J 0 j`);
      }
      this.ops.push(`${this.outline()} ${run.thicken ? "B" : "f"}`);
    }
    this.path = path;
  }
  /** Draws text that the slide fonts lack as an image. Returns its width. */
  private pixels(text: string, x: number, y: number, squeeze: number) {
    // Emoji and other glyphs the fonts lack are the only sharp pixels in the
    // PDF, so they are stored dense enough to stay crisp when zoomed.
    const k = 16;
    this.ruler.font = this.font;
    this.ruler.textAlign = "left";
    this.ruler.textBaseline = "alphabetic";
    const m = this.ruler.measureText(text);
    const pad = 4;
    const left = Math.max(0, m.actualBoundingBoxLeft) + pad;
    const up = Math.max(0, m.actualBoundingBoxAscent) + pad;
    const w = left + Math.max(0, m.actualBoundingBoxRight) + pad;
    const h = up + Math.max(0, m.actualBoundingBoxDescent) + pad;
    if (!text.trim()) return m.width * squeeze;
    const c = scratch(w * k, h * k);
    const { width, height } = c.canvas;
    c.scale(width / w, height / h);
    c.font = this.font;
    c.fillStyle = this.fillStyle;
    c.fillText(text, left, up);
    const { data } = c.getImageData(0, 0, width, height);
    const mask = this.alphaOf(c);
    const image = this.file.deflate(
      `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}` +
        `/ColorSpace/DeviceRGB/BitsPerComponent 8/Interpolate true` +
        `/SMask ${mask} 0 R>>`,
      bytes(width * height * 3, (i) => data[Math.floor(i / 3) * 4 + (i % 3)]),
    );
    this.opacity(this.globalAlpha);
    this.place(image, x - left * squeeze, y - up, w * squeeze, h);
    return m.width * squeeze;
  }
}
