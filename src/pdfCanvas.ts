import { zlibSync } from "fflate";
import { type Shape } from "./shaper";
import { trace, type ImageSource, type Surface } from "./surface";

/** Builds bytes from a function; much faster than Uint8Array.from. */
function bytes(length: number, at: (i: number) => number) {
  const data = new Uint8Array(length);
  for (let i = 0; i < length; i++) data[i] = at(i);
  return data;
}
const latin = (text: string) => bytes(text.length, (i) => text.charCodeAt(i));
const num = (v: number) => {
  if (!Number.isFinite(v)) return "0";
  const rounded = +v.toFixed(3);
  return String(Object.is(rounded, -0) ? 0 : rounded);
};
const nums = (...v: number[]) => v.map(num).join(" ");
// Font matrices can be smaller than 0.001 (notably 1/2048 font units).
const preciseNum = (v: number) => {
  if (!Number.isFinite(v)) return "0";
  const rounded = +v.toPrecision(12);
  return String(Object.is(rounded, -0) ? 0 : rounded);
};

/** UTF-16BE hex strings are used by PDF ActualText and ToUnicode CMaps. */
function unicodeHex(value: string, bom = false) {
  let result = bom ? "FEFF" : "";
  for (let i = 0; i < value.length; i++)
    result += value.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return result;
}

/**
 * Converts the SVG path emitted by HarfBuzz to PDF path operators. Font
 * outlines use M/L/Q/C/Z (and their relative forms); Q is converted to the
 * equivalent cubic so the same vector geometry can be used in a Type3 glyph.
 */
function glyphPath(d: string) {
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0;
  const out: string[] = [];
  for (const [, command, list] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const v = (
      list.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []
    ).map(Number);
    const line = (toX: number, toY: number) => {
      out.push(`${num(toX)} ${num(toY)} l`);
      [x, y] = [toX, toY];
    };
    const curve = (a: number[]) => {
      out.push(`${nums(...a)} c`);
      [x, y] = [a[4], a[5]];
    };
    const upper = command.toUpperCase();
    const relative = command !== upper;
    if (upper === "M") {
      for (let i = 0; i + 1 < v.length; i += 2) {
        const toX = v[i] + (relative && i ? x : relative ? x : 0);
        const toY = v[i + 1] + (relative ? y : 0);
        if (i === 0) {
          out.push(`${num(toX)} ${num(toY)} m`);
          [x, y, startX, startY] = [toX, toY, toX, toY];
        } else line(toX, toY);
      }
    } else if (upper === "L") {
      for (let i = 0; i + 1 < v.length; i += 2)
        line(v[i] + (relative ? x : 0), v[i + 1] + (relative ? y : 0));
    } else if (upper === "C") {
      for (let i = 0; i + 5 < v.length; i += 6) {
        const a = v.slice(i, i + 6);
        if (relative)
          for (let j = 0; j < 6; j += 2) {
            a[j] += x;
            a[j + 1] += y;
          }
        curve(a);
      }
    } else if (upper === "Q") {
      for (let i = 0; i + 3 < v.length; i += 4) {
        let cx = v[i],
          cy = v[i + 1],
          toX = v[i + 2],
          toY = v[i + 3];
        if (relative) {
          cx += x;
          cy += y;
          toX += x;
          toY += y;
        }
        curve([
          x + ((cx - x) * 2) / 3,
          y + ((cy - y) * 2) / 3,
          toX + ((cx - toX) * 2) / 3,
          toY + ((cy - toY) * 2) / 3,
          toX,
          toY,
        ]);
      }
    } else if (upper === "Z") {
      out.push("h");
      [x, y] = [startX, startY];
    }
    // HarfBuzz does not emit SVG arc/horizontal/vertical commands. Ignoring
    // an unknown command is safer than emitting malformed PDF path data.
  }
  return out.join("\n");
}

type Rgb = [r: number, g: number, b: number];
export type PdfColor = { rgb: Rgb; alpha: number };

/** Reads the CSS color forms used by slides and user-provided themes. */
export function colorOf(css: string): PdfColor {
  const value = css.trim().toLowerCase();
  if (value === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  if (value === "black") return { rgb: [0, 0, 0], alpha: 1 };
  if (value === "white") return { rgb: [1, 1, 1], alpha: 1 };
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    if (/^[\da-f]{3,4}$/.test(hex))
      return {
        rgb: [0, 2, 4].map((i) =>
          parseInt(hex[i] + hex[i], 16) / 255,
        ) as unknown as Rgb,
        alpha: hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1,
      };
    if (/^[\da-f]{6}([\da-f]{2})?$/.test(hex)) {
      const [r, g, b, a] = [0, 2, 4, 6].map((i) =>
        parseInt(hex.slice(i, i + 2) || "ff", 16),
      );
      return { rgb: [r / 255, g / 255, b / 255], alpha: a / 255 };
    }
  }
  const functional = value.match(/^rgba?\((.*)\)$/);
  if (functional) {
    const parts = functional[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length === 3 || parts.length === 4) {
      const channel = (part: string) => {
        const number = parseFloat(part);
        return Math.max(0, Math.min(255, part.endsWith("%") ? number * 2.55 : number)) / 255;
      };
      const alpha = (part?: string) => {
        if (!part) return 1;
        const number = parseFloat(part);
        return Math.max(0, Math.min(1, part.endsWith("%") ? number / 100 : number));
      };
      if (parts.slice(0, 3).every((part) => Number.isFinite(parseFloat(part))))
        return {
          rgb: parts.slice(0, 3).map(channel) as unknown as Rgb,
          alpha: alpha(parts[3]),
        };
    }
  }
  // Invalid CSS should never leak NaN into a PDF number. Black is the PDF
  // default and keeps a malformed custom style from corrupting the document.
  return { rgb: [0, 0, 0], alpha: 1 };
}

type Type3Glyph = {
  id: number;
  path: string;
  advance: number;
  unicode: string;
  /** Complete CharProc body for a shaped run, instead of one SVG path. */
  charProc?: string;
  /** Stable identity used to reuse a glyph or run procedure. */
  signature?: string;
};
type Type3Entry = Type3Glyph & {
  code: number;
  thicken: boolean;
  signature: string;
};
type Type3Record = {
  key: string;
  font: number;
  cmap: number;
  unit: number;
  thicken: boolean;
  entries: Type3Entry[];
  procs: Map<string, number>;
  maxAdvance: number;
};
export type Type3Placement = { id: number; codes: number[] };

/** Collects numbered PDF objects and joins them into a file. */
export class PdfFile {
  private objects: Uint8Array<ArrayBuffer>[][] = [];
  private known = new Map<string, number>();
  private reusable = new Map<string, number>();
  private type3Records: Type3Record[] = [];
  private type3Placeholder = 0;
  private pages: number[] = [];
  private tree = this.add("");
  private info: number;

  constructor(title: string) {
    this.info = this.add(`<</Title(${title.replace(/([()\\])/g, "\\$1")})/Creator(PySlides)>>`);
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
    let id = this.reusable.get(key);
    if (!id) this.reusable.set(key, (id = make()));
    return id;
  }
  /** Rebuilds a Type3 font's encoding and Unicode map after new glyphs arrive. */
  private refreshType3(record: Type3Record) {
    const count = record.entries.length;
    const charProcs = record.entries
      .map((entry) => {
        const proc = record.procs.get(entry.signature)!;
        return `/G${entry.code} ${proc} 0 R`;
      })
      .join(" ");
    const differences = record.entries
      .map((entry) => `/G${entry.code}`)
      .join(" ");
    // Type3 widths are expressed in glyph space. The font's FontMatrix
    // converts them to text space (and pypdf applies that scale as well).
    // Normalizing here as well makes 2048-unit fonts advance only half as far
    // during extraction, which creates spurious spaces between runs.
    const widths = record.entries
      .map((entry) => num(entry.advance))
      .join(" ");
    const mappings = record.entries
      .filter((entry) => entry.unicode)
      .map(
        (entry) =>
          `<${entry.code.toString(16).padStart(2, "0").toUpperCase()}> <${unicodeHex(entry.unicode)}>`,
      );
    let unicodeMaps = "";
    for (let i = 0; i < mappings.length; i += 100) {
      const part = mappings.slice(i, i + 100);
      unicodeMaps += `${part.length} beginbfchar\n${part.join("\n")}\nendbfchar\n`;
    }
    const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo<</Registry(Adobe)/Ordering(UCS)/Supplement 0>> def\n/CMapName/Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n${unicodeMaps}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
    this.set(
      record.cmap,
      `<</Filter/FlateDecode>>`,
      zlibSync(latin(cmap)),
    );
    const box = [
      -2 * record.unit,
      -2 * record.unit,
      Math.max(3 * record.unit, record.maxAdvance + 2 * record.unit),
      3 * record.unit,
    ];
    this.set(
      record.font,
      `<</Type/Font/Subtype/Type3/Name/F${record.font}` +
        `/FontBBox[${nums(...box)}]/FontMatrix[${preciseNum(1 / record.unit)} 0 0 ${preciseNum(1 / record.unit)} 0 0]` +
        `/CharProcs<<${charProcs}>>/Encoding<</Type/Encoding/Differences[0 ${differences}]>>` +
        `/FirstChar 0/LastChar ${Math.max(0, count - 1)}/Widths[${widths}]` +
        `/Resources<<>>/ToUnicode ${record.cmap} 0 R>>`,
    );
  }

  /**
   * Registers shaped glyphs as a vector Type3 font. A Type3 CharProc is real
   * PDF text with vector drawing procedures, not a rasterized text run. Up to
   * 256 single-byte codes are used per font; longer runs are split across
   * fonts. The returned codes correspond to the input glyph order.
   */
  type3Font(
    key: string,
    unit: number,
    glyphs: Type3Glyph[],
    thicken: boolean,
  ): Type3Placement[] {
    const placements: Type3Placement[] = [];
    let offset = 0;
    while (offset < glyphs.length) {
      let record = this.type3Records.find(
        (item) =>
          item.key === key &&
          item.thicken === thicken &&
          item.entries.length < 256,
      );
      if (!record) {
        const font = this.add(
          `<</Type/Placeholder/${++this.type3Placeholder}>>`,
        );
        const cmap = this.add(
          `<</Type/Placeholder/${++this.type3Placeholder}>>`,
        );
        record = {
          key,
          font,
          cmap,
          unit,
          thicken,
          entries: [],
          procs: new Map(),
          maxAdvance: 0,
        };
        this.type3Records.push(record);
      }
      const codes: number[] = [];
      while (offset < glyphs.length && record.entries.length < 256) {
        const glyph = glyphs[offset++];
        const signature =
          glyph.signature ??
          `${glyph.id}|${glyph.unicode}|${glyph.advance}|${glyph.path}|${thicken ? 1 : 0}`;
        let entry = record.entries.find((item) => item.signature === signature);
        if (!entry) {
          let proc = record.procs.get(signature);
          if (proc === undefined) {
            const body =
              glyph.charProc ??
              (glyph.path
                ? `${glyphPath(glyph.path)}\n${thicken ? "B" : "f"}`
                : "");
            proc = this.deflate(
              "<<>>",
              latin(`${num(glyph.advance)} 0 d0\n${body}`),
            );
            record.procs.set(signature, proc);
          }
          entry = {
            ...glyph,
            code: record.entries.length,
            thicken,
            signature,
          };
          record.entries.push(entry);
          record.maxAdvance = Math.max(record.maxAdvance, glyph.advance);
        } else entry.advance = glyph.advance;
        codes.push(entry.code);
      }
      this.refreshType3(record);
      placements.push({ id: record.font, codes });
    }
    return placements;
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

type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
const identity = (): Matrix => [1, 0, 0, 1, 0, 0];
/** PDF/Canvas matrix multiplication: apply `right`, then `left`. */
function multiply(left: Matrix, right: Matrix): Matrix {
  const [a, b, c, d, e, f] = left;
  const [g, h, i, j, k, l] = right;
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ];
}
const point = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

class Gradient implements CanvasGradient {
  private stops: [at: number, css: string][] = [];
  constructor(
    private type: 2 | 3,
    private coords: number[],
    readonly matrix: Matrix,
  ) {}
  addColorStop(at: number, css: string) {
    if (!Number.isFinite(at) || at < 0 || at > 1)
      throw new DOMException(
        "Gradient stop offset must be between 0 and 1",
        "IndexSizeError",
      );
    this.stops.push([at, css]);
    this.stops.sort((a, b) => a[0] - b[0]);
  }
  /** The most opaque stop; the soft mask is relative to it. */
  get alpha() {
    return this.stops.length
      ? Math.max(...this.stops.map(([, css]) => colorOf(css).alpha))
      : 0;
  }
  private normalizedStops() {
    // Canvas extends the first and last colours beyond their offsets. Add
    // those endpoint stops explicitly so the PDF stitching function has the
    // same Domain[0 1] semantics, including gradients whose first stop is
    // not zero or whose last stop is not one.
    const result: [number, string][] = [];
    for (const stop of this.stops) {
      const last = result[result.length - 1];
      if (last && last[0] === stop[0]) last[1] = stop[1];
      else result.push([...stop]);
    }
    if (!result.length) return [[0, "#00000000"] as [number, string]];
    if (result[0][0] > 0) result.unshift([0, result[0][1]]);
    if (result[result.length - 1][0] < 1)
      result.push([1, result[result.length - 1][1]]);
    return result;
  }
  shading(file: PdfFile, space: string, of: (css: string) => number[]) {
    const stops = this.normalizedStops();
    if (
      stops.length === 1 ||
      stops.every(([, css]) => JSON.stringify(of(css)) === JSON.stringify(of(stops[0][1])))
    ) {
      const color = nums(...of(stops[0][1]));
      return file.add(
        `<</ShadingType ${this.type}/ColorSpace/${space}` +
          `/Coords[${nums(...this.coords)}]/Extend[true true]` +
          `/Function<</FunctionType 2/Domain[0 1]/N 1/C0[${color}]/C1[${color}]>>>>`,
      );
    }
    // Functions should be indirect objects in a stitching function's
    // Functions array. Keeping them as objects also lets identical gradients
    // share resources through PdfFile's dictionary deduplication.
    const parts = stops.slice(1).map(([, css], i) => {
      const [from, to] = [of(stops[i][1]), of(css)];
      return file.add(
        `<</FunctionType 2/Domain[0 1]/N 1/C0[${nums(...from)}]/C1[${nums(...to)}]>>`,
      );
    });
    const bounds = nums(...stops.slice(1, -1).map(([at]) => at));
    const encode = parts.map(() => "0 1").join(" ");
    return file.add(
      `<</ShadingType ${this.type}/ColorSpace/${space}` +
        `/Coords[${nums(...this.coords)}]/Extend[true true]` +
        `/Function<</FunctionType 3/Domain[0 1]/Functions[${parts.map((id) => `${id} 0 R`).join(" ")}]` +
        `/Bounds[${bounds}]/Encode[${encode}]>>>>`,
    );
  }
  pattern(file: PdfFile) {
    const colors = this.shading(file, "DeviceRGB", (css) => colorOf(css).rgb);
    return file.add(
      `<</PatternType 2/Shading ${colors} 0 R/Matrix[${nums(...this.matrix)}]>>`,
    );
  }
  /** A soft mask holding the opacity of the stops, relative to the maximum. */
  mask(file: PdfFile) {
    const { alpha } = this;
    const stops = this.normalizedStops();
    if (!alpha || stops.every(([, css]) => colorOf(css).alpha === alpha))
      return "";
    const levels = this.shading(file, "DeviceGray", (css) => [
      colorOf(css).alpha / alpha,
    ]);
    // The mask form has the same affine matrix as the gradient. Its BBox is
    // in form space, so use the inverse-transformed slide rectangle rather
    // than a slide-sized box (which clips rotated gradients) or an enormous
    // box (which makes viewers allocate needless mask surfaces).
    const [a, b, c, d, e, f] = this.matrix;
    const determinant = a * d - b * c;
    let box = "-10000 -10000 10000 10000";
    if (Math.abs(determinant) > 1e-9) {
      const inverse: Matrix = [
        d / determinant,
        -b / determinant,
        -c / determinant,
        a / determinant,
        (c * f - d * e) / determinant,
        (b * e - a * f) / determinant,
      ];
      const corners = [
        point(inverse, 0, 0),
        point(inverse, 1600, 0),
        point(inverse, 0, 900),
        point(inverse, 1600, 900),
      ];
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      const pad = 2;
      box = nums(
        Math.min(...xs) - pad,
        Math.min(...ys) - pad,
        Math.max(...xs) + pad,
        Math.max(...ys) + pad,
      );
    }
    const matrix = `/Matrix[${nums(...this.matrix)}]`;
    const group = file.once(
      `mask ${levels} ${nums(...this.matrix)} ${box}`,
      () =>
        file.deflate(
          `<</Type/XObject/Subtype/Form/BBox[${box}] ${matrix}` +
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
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return canvas.getContext("2d", { willReadFrequently: true })!;
};
const sourceSize = (source: ImageSource) => {
  const image = source as HTMLCanvasElement & HTMLImageElement;
  return {
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
  };
};
const hash = (data: Uint8ClampedArray) => {
  let value = 2166136261;
  for (let i = 0; i < data.length; i++) {
    value ^= data[i];
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(16);
};

/**
 * A 1600 x 900 canvas that records PDF drawing commands. Shapes, gradients and
 * supported text stay vector. Blur is approximated with vector paint layers;
 * only real bitmap sources and color-emoji fallback remain raster images.
 */
export class PdfCanvas implements Surface {
  readonly vector = true;
  fillStyle: Surface["fillStyle"] = "#000000";
  strokeStyle: Surface["strokeStyle"] = "#000000";
  lineWidth = 1;
  lineCap: CanvasLineCap = "butt";
  lineJoin: CanvasLineJoin = "miter";
  lineDashOffset = 0;
  globalAlpha = 1;
  globalCompositeOperation: GlobalCompositeOperation = "source-over";
  imageSmoothingQuality: ImageSmoothingQuality = "high";
  shadowColor = "#00000000";
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;
  font = "400 16px sans-serif";
  textAlign: CanvasTextAlign = "start";
  textBaseline: CanvasTextBaseline = "alphabetic";
  direction: CanvasDirection = "inherit";
  letterSpacing = "0px";
  private lineDash: number[] = [];
  // Affine current transform. Paths are baked into slide coordinates; gradient
  // matrices and image placement retain the same transform information.
  private view: Matrix = identity();
  private stack: Record<string, unknown>[] = [];
  private path: Step[] = [];
  private cachedPath?: Step[];
  private cachedOutline = "";
  private ops: string[] = [];
  // Bitmap-only glyphs are drawn after the text operators. Besides preserving
  // their appearance, this keeps image cm/Do operators from making text
  // extractors insert line breaks in the middle of a line.
  private deferredImages: string[] = [];
  private used = new Map<string, Set<number>>();
  private ruler = scratch(1, 1);

  constructor(
    private file: PdfFile,
    private shape: Shape,
    private textMode: "type3" | "outline" = "type3",
  ) {}

  /** The resource dictionary and the drawing commands. */
  finish(): [string, string] {
    if (this.deferredImages.length) {
      this.ops.push(...this.deferredImages);
      this.deferredImages = [];
    }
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
      `<</Type/XObject/Subtype/Form/BBox[0 0 1600 900]` +
        `/Group<</S/Transparency/CS/DeviceRGB>>/Resources${dict}>>`,
      latin(ops),
    );
  }
  show(form: number) {
    const name = this.use("XObject", form);
    if (this.view.every((v, i) => v === identity()[i]))
      this.ops.push(`${name} Do`);
    else this.ops.push(`q ${nums(...this.view)} cm ${name} Do Q`);
  }
  private use(kind: string, id: number) {
    if (!this.used.has(kind)) this.used.set(kind, new Set());
    this.used.get(kind)!.add(id);
    return `/R${id}`;
  }

  save() {
    this.stack.push({
      view: [...this.view],
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth,
      lineCap: this.lineCap,
      lineJoin: this.lineJoin,
      lineDash: [...this.lineDash],
      lineDashOffset: this.lineDashOffset,
      globalAlpha: this.globalAlpha,
      globalCompositeOperation: this.globalCompositeOperation,
      imageSmoothingQuality: this.imageSmoothingQuality,
      shadowColor: this.shadowColor,
      shadowBlur: this.shadowBlur,
      shadowOffsetX: this.shadowOffsetX,
      shadowOffsetY: this.shadowOffsetY,
      font: this.font,
      textAlign: this.textAlign,
      textBaseline: this.textBaseline,
      direction: this.direction,
      letterSpacing: this.letterSpacing,
    });
    this.ops.push("q");
  }
  restore() {
    // The current path is not part of the saved canvas state.
    const state = this.stack.pop();
    if (state) {
      const view = state.view as Matrix;
      Object.assign(this, state, { view: [...view] as Matrix });
      this.lineDash = [...(state.lineDash as number[])];
    }
    this.ops.push("Q");
  }
  translate(x: number, y: number) {
    this.view = multiply(this.view, [1, 0, 0, 1, x, y]);
  }
  scale(x: number, y: number) {
    this.view = multiply(this.view, [x, 0, 0, y, 0, 0]);
  }
  rotate(angle: number) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    this.view = multiply(this.view, [c, s, -s, c, 0, 0]);
  }
  private scaleFactor() {
    const [a, b, c, d] = this.view;
    return Math.sqrt(Math.abs(a * d - b * c)) || 1;
  }

  private step(op: Step[0], ...points: number[]) {
    this.cachedPath = undefined;
    // Map explicit x/y pairs so rotations and skew are exact.
    const xy: number[] = [];
    for (let i = 0; i < points.length; i += 2) {
      const [x, y] = point(this.view, points[i], points[i + 1]);
      xy.push(x, y);
    }
    this.path.push([op, ...xy]);
  }
  beginPath() {
    this.path = [];
    this.cachedPath = undefined;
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
    let sweep = to - from;
    sweep = Math.max(-Math.PI * 2, Math.min(Math.PI * 2, sweep));
    const parts = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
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
    if (Math.abs(sweep) === Math.PI * 2) this.closePath();
  }
  rect(x: number, y: number, w: number, h: number) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    if (!r) return this.rect(x, y, w, h);
    const turn = Math.PI / 2;
    this.moveTo(x + r, y);
    this.arc(x + w - r, y + r, r, -turn, 0);
    this.arc(x + w - r, y + h - r, r, 0, turn);
    this.arc(x + r, y + h - r, r, turn, 2 * turn);
    this.arc(x + r, y + r, r, 2 * turn, 3 * turn);
    this.closePath();
  }

  private outline(dx = 0, dy = 0) {
    if (!dx && !dy && this.cachedPath === this.path) return this.cachedOutline;
    const place = (v: number) => Math.round(v * 100) / 100;
    const value = this.path
      .map(([op, ...p]) =>
        [
          ...p.map((v, i) => place(v + (i % 2 ? dy : dx))),
          op,
        ].join(" "),
      )
      .join("\n");
    if (!dx && !dy) {
      this.cachedPath = this.path;
      this.cachedOutline = value;
    }
    return value;
  }
  private opacity(alpha: number, mask = "") {
    const modes: Partial<Record<GlobalCompositeOperation, string>> = {
      "source-over": "Normal",
      multiply: "Multiply",
      screen: "Screen",
      overlay: "Overlay",
      darken: "Darken",
      lighten: "Lighten",
      "color-dodge": "ColorDodge",
      "color-burn": "ColorBurn",
      "hard-light": "HardLight",
      "soft-light": "SoftLight",
      difference: "Difference",
      exclusion: "Exclusion",
    };
    const mode = this.globalCompositeOperation;
    const blend = modes[mode] || "Normal";
    const softMask = mask || "/None";
    const id = this.file.add(
      `<</ca ${num(Math.max(0, Math.min(1, alpha)))}/CA ${num(Math.max(0, Math.min(1, alpha)))}/BM/${blend}/SMask${softMask}>>`,
    );
    this.ops.push(`${this.use("ExtGState", id)} gs`);
  }
  private paint(
    style: Surface["fillStyle"],
    stroke: boolean,
    alphaScale = 1,
    both = false,
  ) {
    if (style instanceof Gradient) {
      this.opacity(style.alpha * this.globalAlpha * alphaScale, style.mask(this.file));
      const pattern = this.use("Pattern", style.pattern(this.file));
      this.ops.push(
        stroke || both
          ? `/Pattern CS ${pattern} SCN`
          : `/Pattern cs ${pattern} scn`,
      );
      return;
    }
    const { rgb, alpha } = colorOf(String(style));
    this.opacity(alpha * this.globalAlpha * alphaScale);
    this.ops.push(`${nums(...rgb)} ${stroke || both ? "RG" : "rg"}`);
    if (both) this.ops.push(`${nums(...rgb)} rg`);
  }
  private fillGradient(rule?: CanvasFillRule) {
    const style = this.fillStyle as Gradient;
    const shading = style.shading(
      this.file,
      "DeviceRGB",
      (css) => colorOf(css).rgb,
    );
    // Paint the colour in a form with its own transform. The outer soft mask
    // is then resolved in slide space, rather than being resolved again in a
    // pattern's or shading's transformed coordinate system.
    const form = this.file.deflate(
      `<</Type/XObject/Subtype/Form/BBox[0 0 1600 900]/Resources<</Shading<</S${shading} ${shading} 0 R>>>>>>`,
      latin(
        `q\n${this.outline()} W${rule === "evenodd" ? "*" : ""} n\n${nums(...style.matrix)} cm\n/S${shading} sh\nQ`,
      ),
    );
    this.ops.push("q");
    this.opacity(style.alpha * this.globalAlpha, style.mask(this.file));
    this.ops.push(`${this.use("XObject", form)} Do`, "Q");
  }
  fill(rule?: CanvasFillRule) {
    if (!this.path.length) return;
    this.shadow(false, rule);
    if (this.fillStyle instanceof Gradient) this.fillGradient(rule);
    else {
      this.paint(this.fillStyle, false);
      this.ops.push(`${this.outline()} f${rule === "evenodd" ? "*" : ""}`);
    }
  }
  stroke() {
    if (!this.path.length) return;
    this.shadow(true);
    this.paint(this.strokeStyle, true);
    const cap = ["butt", "round", "square"].indexOf(this.lineCap);
    const join = ["miter", "round", "bevel"].indexOf(this.lineJoin);
    const width = num(this.lineWidth * this.scaleFactor());
    const dash = this.lineDash.length
      ? `[${this.lineDash.map((v) => num(v * this.scaleFactor())).join(" ")}] ${num(this.lineDashOffset * this.scaleFactor())} d`
      : "[] 0 d";
    this.ops.push(`${width} w ${cap} J ${join} j ${dash}\n${this.outline()} S`);
  }
  clip(rule?: CanvasFillRule) {
    this.ops.push(`${this.outline()} W${rule === "evenodd" ? "*" : ""} n`);
  }
  setLineDash(segments: number[]) {
    this.lineDash = segments.map((v) => Math.max(0, v));
  }
  fillRect(x: number, y: number, w: number, h: number) {
    const { path } = this;
    this.path = [];
    this.cachedPath = undefined;
    this.rect(x, y, w, h);
    this.fill();
    this.path = path;
    this.cachedPath = undefined;
  }
  createLinearGradient(...coords: number[]) {
    return new Gradient(2, coords, [...this.view]);
  }
  createRadialGradient(...coords: number[]) {
    return new Gradient(3, coords, [...this.view]);
  }

  /**
   * Renders just the shadow's local bounds with the browser's native canvas
   * blur. The source silhouette is moved outside the tile, so only its shadow
   * is embedded; the visible card, border, or text remains vector.
   */
  private rasterShadow(stroke: boolean, rule?: CanvasFillRule): boolean {
    const { alpha } = colorOf(this.shadowColor);
    const blur = this.shadowBlur;
    const ox = this.shadowOffsetX;
    const oy = this.shadowOffsetY;
    const base = alpha * this.globalAlpha;
    if (!base || !(blur || ox || oy) || !this.path.length) return false;

    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const [, ...points] of this.path)
      for (let i = 0; i + 1 < points.length; i += 2) {
        minX = Math.min(minX, points[i]);
        minY = Math.min(minY, points[i + 1]);
        maxX = Math.max(maxX, points[i]);
        maxY = Math.max(maxY, points[i + 1]);
      }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return false;
    const width = this.lineWidth * this.scaleFactor();
    const pad = blur * 2 + width + 8;
    const left = minX + Math.min(0, ox) - pad;
    const top = minY + Math.min(0, oy) - pad;
    const right = maxX + Math.max(0, ox) + pad;
    const bottom = maxY + Math.max(0, oy) + pad;
    const k = 1;
    const w = Math.ceil((right - left) * k);
    const h = Math.ceil((bottom - top) * k);
    if (w < 1 || h < 1 || w > 4096 || h > 4096) return false;
    const c = scratch(w, h);
    const away = w + (maxX - minX) * k + 32;
    const drawPath = () => {
      for (const [op, ...points] of this.path) {
        const xy = (i: number) => [
          (points[i] - left) * k + away,
          (points[i + 1] - top) * k,
        ];
        if (op === "m") {
          const [x, y] = xy(0);
          c.moveTo(x, y);
        } else if (op === "l") {
          const [x, y] = xy(0);
          c.lineTo(x, y);
        } else if (op === "c") {
          const a: number[] = [];
          for (let i = 0; i < 6; i += 2) a.push(...xy(i));
          c.bezierCurveTo(...(a as [number, number, number, number, number, number]));
        } else c.closePath();
      }
    };
    const style = stroke ? this.strokeStyle : this.fillStyle;
    const sourceAlpha =
      style instanceof Gradient ? style.alpha : colorOf(String(style)).alpha;
    c.globalAlpha = Math.max(0, Math.min(1, sourceAlpha * this.globalAlpha));
    c.shadowColor = this.shadowColor;
    c.shadowBlur = blur * k;
    c.shadowOffsetX = ox * k - away;
    c.shadowOffsetY = oy * k;
    c.lineWidth = width * k;
    c.lineCap = this.lineCap;
    c.lineJoin = this.lineJoin;
    c.setLineDash(this.lineDash.map((v) => v * k));
    c.lineDashOffset = this.lineDashOffset * k;
    c.fillStyle = "#000";
    c.strokeStyle = "#000";
    drawPath();
    if (stroke) c.stroke();
    else c.fill(rule);
    const image = this.embed(c.getImageData(0, 0, w, h));
    if (!image) return true;
    const oldAlpha = this.globalAlpha;
    const view = this.view;
    this.globalAlpha = 1;
    this.opacity(1);
    this.globalAlpha = oldAlpha;
    this.view = identity();
    this.place(image, left, top, w / k, h / k);
    this.view = view;
    return true;
  }

  /** PDF has no blur operator. Native local tiles are used first; layered
   * vector paint remains a fallback for unusually large paths. */
  private shadow(stroke: boolean, rule?: CanvasFillRule) {
    if (this.rasterShadow(stroke, rule)) return;
    const { alpha } = colorOf(this.shadowColor);
    const { shadowBlur: blur, shadowOffsetX: ox, shadowOffsetY: oy } = this;
    const base = alpha * this.globalAlpha;
    if (!base || !(blur || ox || oy)) return;
    const width = this.lineWidth * this.scaleFactor();
    const layers = blur ? Math.min(12, Math.max(5, Math.ceil(blur / 4))) : 0;
    const soft = Math.min(base, 0.85);
    // A blurred silhouette spreads its ink over a wider area. Treating each
    // layer as a nearly opaque expanded fill makes neon cards look like solid
    // tubes; keep the combined peak modest and use outlines for the soft part.
    const target = layers ? soft * (stroke ? 0.42 : 0.5) : 0;
    const layerAlpha = layers ? 1 - (1 - target) ** (1 / layers) : 0;
    const layer = (spread: number, opacity: number) => {
      this.paint(this.shadowColor, stroke, opacity, !stroke && spread > 0);
      const cap = ["butt", "round", "square"].indexOf(this.lineCap);
      const join = ["miter", "round", "bevel"].indexOf(this.lineJoin);
      const outline = this.outline(ox, oy);
      if (stroke)
        this.ops.push(
          `${num(width + spread * 2)} w ${cap} J ${join} j\n${outline} S`,
        );
      else if (spread)
        // Stroke the silhouette rather than filling an expanded copy. The
        // card/text painted afterwards covers the interior, while the outline
        // supplies the blurred edge without a large opaque halo.
        this.ops.push(
          `${num(spread * 2)} w ${cap} J ${join} j\n${outline} S`,
        );
      else this.ops.push(`${outline} f${rule === "evenodd" ? "*" : ""}`);
    };
    for (let i = layers; i >= 1; i--)
      layer((blur * 0.75 * i) / layers, layerAlpha);
    const core = layers ? Math.max(0, (base - target) / (1 - target)) : base;
    if (core > 0) layer(0, core);
  }

  /** Places an image using the current affine transform, without resampling. */
  private place(image: number, x: number, y: number, w: number, h: number) {
    const [a, b, c, d, e, f] = this.view;
    this.ops.push(
      `q ${nums(a * w, b * w, -c * h, -d * h, a * x + c * (y + h) + e, b * x + d * (y + h) + f)} cm ${this.use("XObject", image)} Do Q`,
    );
  }
  private embed(data: ImageData) {
    let visible = false;
    let opaque = true;
    for (let i = 3; i < data.data.length; i += 4) {
      if (data.data[i]) visible = true;
      if (data.data[i] !== 255) opaque = false;
    }
    if (!visible) return 0;
    const { width, height } = data;
    const key = `rgba ${width}x${height} ${hash(data.data)}`;
    return this.file.once(key, () => {
      let mask = 0;
      if (!opaque)
        mask = this.file.deflate(
          `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceGray/BitsPerComponent 8/Interpolate true>>`,
          bytes(width * height, (i) => data.data[i * 4 + 3]),
        );
      return this.file.deflate(
        `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}` +
          `/ColorSpace/DeviceRGB/BitsPerComponent 8/Interpolate true` +
          (mask ? `/SMask ${mask} 0 R` : "") +
          `>>`,
        bytes(width * height * 3, (i) =>
          data.data[Math.floor(i / 3) * 4 + (i % 3)],
        ),
      );
    });
  }
  /** Embeds native source pixels as lossless RGB plus an optional alpha mask. */
  drawImage(
    source: ImageSource,
    x: number,
    y: number,
    w: number,
    h: number,
    sourceX = 0,
    sourceY = 0,
    sourceWidth?: number,
    sourceHeight?: number,
  ) {
    const size = sourceSize(source);
    const sx = Math.max(0, Math.min(size.width - 1, sourceX));
    const sy = Math.max(0, Math.min(size.height - 1, sourceY));
    const sw = Math.max(
      1,
      Math.min(size.width - sx, Math.round(sourceWidth ?? size.width - sx)),
    );
    const sh = Math.max(
      1,
      Math.min(size.height - sy, Math.round(sourceHeight ?? size.height - sy)),
    );
    let pixels: ImageData;
    const canvas =
      typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement
        ? source
        : undefined;
    if (canvas && sx === 0 && sy === 0 && sw === canvas.width && sh === canvas.height)
      pixels = canvas.getContext("2d")!.getImageData(0, 0, sw, sh);
    else {
      const c = scratch(sw, sh);
      c.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
      pixels = c.getImageData(0, 0, sw, sh);
    }
    const image = this.embed(pixels);
    if (!image) return;
    this.opacity(this.globalAlpha);
    this.place(image, x, y, w, h);
  }

  measureText(text: string) {
    this.ruler.font = this.font;
    this.ruler.textAlign = this.textAlign;
    this.ruler.textBaseline = this.textBaseline;
    this.ruler.direction = this.direction;
    this.ruler.letterSpacing = this.letterSpacing;
    return this.ruler.measureText(text);
  }
  fillText(text: string, x: number, y: number, maxWidth = Infinity) {
    const [, weight, px, families] = this.font.match(
      /^(\d+(?:\.\d+)?) ([\d.]+)px (.+)$/,
    )!;
    const size = Number(px);
    const full = this.measureText(text).width;
    if (!full || maxWidth <= 0) return;
    const squeeze = Math.min(1, maxWidth / full);
    const rtl = this.direction === "rtl";
    const alignRight =
      this.textAlign === "right" ||
      (this.textAlign === "start" && rtl) ||
      (this.textAlign === "end" && !rtl);
    const start =
      this.textAlign === "center"
        ? x - (full * squeeze) / 2
        : alignRight
          ? x - full * squeeze
          : x;
    const baseline = this.ruler.textBaseline;
    this.ruler.textBaseline = this.textBaseline;
    const ascent = this.ruler.measureText("x").actualBoundingBoxAscent;
    this.ruler.textBaseline = "alphabetic";
    const drop = this.ruler.measureText("x").actualBoundingBoxAscent - ascent;
    this.ruler.textBaseline = baseline;
    if (this.textMode === "type3") {
      this.type3Text(
        text,
        start,
        y + drop,
        squeeze,
        size,
        Number(weight),
        families,
      );
      return;
    }
    const { path, view } = this;
    let at = start;
    const direction = this.direction === "rtl" ? "rtl" : "ltr";
    for (const run of this.shape(text, Number(weight), families, direction)) {
      if (!run.glyphs?.length || !run.fontKey) {
        at += this.pixels(
          run.source ?? run.text,
          at,
          y + drop,
          squeeze,
          run.level ?? 0,
          size,
        );
        continue;
      }
      const em = size / run.unit;
      this.path = [];
      this.cachedPath = undefined;
      for (const glyph of run.glyphs) {
        this.translate(at + glyph.x * em * squeeze, y + drop - glyph.y * em);
        this.scale(em * squeeze, -em);
        trace(this, glyph.path);
        this.view = view;
      }
      at += run.width * size * squeeze;
      this.paint(this.fillStyle, false);
      if (run.thicken) {
        this.paint(this.fillStyle, true);
        this.ops.push(`${num((size / 32) * squeeze * this.scaleFactor())} w 0 J 0 j`);
      }
      this.ops.push(`${this.outline()} ${run.thicken ? "B" : "f"}`);
    }
    this.path = path;
    this.view = view;
    this.cachedPath = undefined;
  }
  /** Draws shaped runs as vector Type3 text with searchable Unicode metadata. */
  private type3Text(
    text: string,
    x: number,
    y: number,
    squeeze: number,
    size: number,
    weight: number,
    families: string,
  ) {
    const direction = this.direction === "rtl" ? "rtl" : "ltr";
    const visualRuns = this.shape(text, weight, families, direction);
    const positioned: { run: (typeof visualRuns)[number]; at: number; order: number }[] = [];
    let at = x;
    visualRuns.forEach((run, order) => {
      positioned.push({ run, at, order });
      if (run.glyphs?.length && run.fontKey) at += run.width * size * squeeze;
      else {
        // Bitmap fallback has no shaped width. Measure it with the same
        // context settings used by pixels() so later runs do not overlap.
        this.ruler.font = this.font;
        this.ruler.textAlign = "left";
        this.ruler.textBaseline = "alphabetic";
        this.ruler.direction = (run.level ?? 0) & 1 ? "rtl" : "ltr";
        this.ruler.letterSpacing = this.letterSpacing;
        at += this.ruler.measureText(run.source ?? run.text).width * squeeze;
      }
    });

    // Canvas lays out runs in visual order, but PDF extractors generally use
    // content-stream order. Lay out first, then emit in logical source order:
    // Arabic remains readable without changing the vector glyph positions.
    positioned.sort(
      (a, b) =>
        (a.run.start ?? 0) - (b.run.start ?? 0) || a.order - b.order,
    );
    for (const { run, at } of positioned) {
      if (!run.glyphs?.length || !run.fontKey) {
        this.pixels(
          run.source ?? run.text,
          at,
          y,
          squeeze,
          run.level ?? 0,
          size,
        );
        continue;
      }
      const source = run.source ?? run.text;
      const signature = `${run.fontKey}|${run.thicken ? 1 : 0}|${source}|${run.glyphs
        .map((glyph) => `${glyph.id}:${glyph.x}:${glyph.y}:${glyph.advance}`)
        .join(",")}`;
      const charProc = run.glyphs
        .map((glyph) => {
          const path = glyphPath(glyph.path);
          if (!path) return "";
          const paint = run.thicken
            ? `${num(run.unit / 32)} w 0 J 0 j\nB`
            : "f";
          return `q 1 0 0 1 ${num(glyph.x)} ${num(glyph.y)} cm\n${path}\n${paint}\nQ`;
        })
        .filter(Boolean)
        .join("\n");
      const runPlacements = this.file.type3Font(
        run.fontKey,
        run.unit,
        [
          {
            id: 0,
            path: "",
            advance: run.width * run.unit,
            unicode: source,
            charProc,
            signature,
          },
        ],
        run.thicken,
      );
      // Type3 CharProcs inherit the current colour. Set both fill and stroke
      // so synthesized-bold glyphs can use the same fill-and-stroke procedure.
      this.paint(this.fillStyle, false, 1, true);
      const actual = unicodeHex(source, true);
      this.ops.push(`/Span<</ActualText<${actual}>>>BDC`);
      for (const placement of runPlacements) {
        const font = this.use("Font", placement.id);
        for (const value of placement.codes) {
          const code = value.toString(16).padStart(2, "0").toUpperCase();
          this.ops.push(
            "q",
            "BT",
            `${font} ${num(size)} Tf`,
            `${nums(squeeze, 0, 0, -1, at, y)} Tm`,
            `<${code}> Tj`,
            "ET",
            "Q",
          );
        }
      }
      this.ops.push("EMC");
    }
  }

  /** Color emoji and other genuinely bitmap-only fallback stay isolated. */
  private pixels(
    text: string,
    x: number,
    y: number,
    squeeze: number,
    level: number,
    size: number,
  ) {
    this.ruler.font = this.font;
    this.ruler.textAlign = "left";
    this.ruler.textBaseline = "alphabetic";
    this.ruler.direction = level & 1 ? "rtl" : "ltr";
    this.ruler.letterSpacing = this.letterSpacing;
    const m = this.ruler.measureText(text);
    const pad = 4;
    const left = Math.max(0, -m.actualBoundingBoxLeft) + pad;
    const up = Math.max(0, m.actualBoundingBoxAscent) + pad;
    const w = left + Math.max(0, m.actualBoundingBoxRight) + pad;
    const h = up + Math.max(0, m.actualBoundingBoxDescent) + pad;
    if (!text.trim()) return m.width * squeeze;
    const k = 6;
    const c = scratch(w * k, h * k);
    const { width, height } = c.canvas;
    c.scale(width / w, height / h);
    c.font = this.font;
    c.direction = level & 1 ? "rtl" : "ltr";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.letterSpacing = this.letterSpacing;
    c.fillStyle = typeof this.fillStyle === "string" ? this.fillStyle : "#000";
    c.fillText(text, left, up);
    const imageStart = this.ops.length;
    this.drawImage(c.canvas, x - left * squeeze, y - up, w * squeeze, h);
    const imageOps = this.ops.splice(imageStart);
    if (imageOps.length) {
      // drawImage has already baked the current transform and alpha into these
      // operators. The outer q/Q makes moving them harmless to later state.
      this.deferredImages.push(`q\n${imageOps.join("\n")}\nQ`);
    }

    // Keep a invisible, selectable text run for bitmap-only glyphs such as
    // color emoji. The image remains the visible representation; the empty
    // CharProc and text render mode 3 add no pixels.
    const unit = 1000;
    const advance = (m.width * unit) / Math.max(size, 0.001);
    const signature = `pixels|${text}|${advance}`;
    const placements = this.file.type3Font(
      "pixels",
      unit,
      [
        {
          id: 0,
          path: "",
          advance,
          unicode: text,
          charProc: "",
          signature,
        },
      ],
      false,
    );
    for (const placement of placements) {
      const font = this.use("Font", placement.id);
      for (const value of placement.codes) {
        const code = value.toString(16).padStart(2, "0").toUpperCase();
        this.ops.push(
          "q",
          "BT",
          `${font} ${num(size)} Tf`,
          `${nums(squeeze, 0, 0, -1, x, y)} Tm`,
          "3 Tr",
          `<${code}> Tj`,
          "ET",
          "Q",
        );
      }
    }
    return m.width * squeeze;
  }
}
