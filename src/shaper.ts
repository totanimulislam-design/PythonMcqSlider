import hbjs from "harfbuzzjs/hbjs.js";
import createHarfBuzz from "harfbuzzjs/hb.js";
import wasmUrl from "harfbuzzjs/hb.wasm?url";
import decompress from "woff2-encoder/decompress";

/** A run of text in one font; `glyphs` is missing if none of ours has it. */
export type Run = {
  text: string;
  glyphs?: { path: string; x: number; y: number }[];
  /** Outline units in one em. */
  unit: number;
  /** In ems. */
  width: number;
  /** The font has no bold, so the browser thickens its outlines. */
  thicken: boolean;
};
type Face = {
  family: string;
  weight: [number, number];
  codes: Set<number>;
  unit: number;
  font: HbFont;
  outlines: Map<string, string>;
};
type HbFont = ReturnType<ReturnType<typeof hbjs>["createFont"]>;

const mark = /^[\p{M}\u200c\u200d\ufe0e\ufe0f]$/u;
const name = (family: string) => family.trim().replace(/^["']|["']$/g, "");
const inRange = (range: string, code: number) =>
  !range ||
  range.split(",").some((part) => {
    const [from, to = from] = part.trim().slice(2).split("-");
    return (
      code >= parseInt(from.replace(/\?/g, "0"), 16) &&
      code <= parseInt(to.replace(/\?/g, "f"), 16)
    );
  });

let harfbuzz: Promise<ReturnType<typeof hbjs>> | undefined;
// Keyed by the rule, so a second export does not unpack the fonts again.
const loaded = new Map<CSSFontFaceRule, Promise<Face>>();

/**
 * Shapes text into glyph outlines with HarfBuzz, the engine browsers use, so
 * Bangla conjuncts come out as they do in the preview. The fonts are the page's
 * own @font-face rules; only those with characters from `text` are loaded.
 */
export async function loadShaper(text: string) {
  const hb = await (harfbuzz ??= createHarfBuzz({
    locateFile: () => wasmUrl,
  }).then(hbjs));
  const codes = [...new Set(text)].map((char) => char.codePointAt(0)!);
  const wanted: Promise<Face>[] = [];
  for (const sheet of document.styleSheets) {
    // Browser extensions can add style sheets that cannot be read.
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const get = (key: string) => rule.style.getPropertyValue(key);
      const range = get("unicode-range");
      const url = get("src").match(/url\(["']?([^"')]+)["']?\)/)?.[1];
      if (!url || !codes.some((code) => inRange(range, code))) continue;
      let face = loaded.get(rule);
      if (!face) {
        face = (async (): Promise<Face> => {
          const file = await fetch(
            new URL(url, sheet.href ?? document.baseURI),
          );
          const data = await decompress(await file.arrayBuffer());
          const made = hb.createFace(hb.createBlob(data), 0);
          const [low, high = low] = (get("font-weight") || "400")
            .replace("normal", "400")
            .split(" ")
            .map(Number);
          return {
            family: name(get("font-family")),
            weight: [low, high],
            codes: new Set(
              [...made.collectUnicodes()].filter((code) =>
                inRange(range, code),
              ),
            ),
            unit: made.upem,
            font: hb.createFont(made),
            outlines: new Map(),
          };
        })();
        loaded.set(rule, face);
        face.catch(() => loaded.delete(rule));
      }
      wanted.push(face);
    }
  }
  const faces = await Promise.all(wanted);

  /** Splits text by font as the browser would, then shapes each part. */
  return function shape(
    value: string,
    weight: number,
    families: string,
  ): Run[] {
    const stack = families
      .split(",")
      .flatMap((family) =>
        faces.filter((face) => face.family === name(family)),
      );
    const parts: { text: string; face?: Face }[] = [];
    for (const char of value) {
      const code = char.codePointAt(0)!;
      const last = parts[parts.length - 1];
      const joins = last && mark.test(char);
      const face =
        joins && (!last.face || last.face.codes.has(code))
          ? last.face
          : stack.find(({ codes }) => codes.has(code));
      if (last && last.face === face) last.text += char;
      else parts.push({ text: char, face });
    }
    return parts.map(({ text, face }) => {
      if (!face) return { text, unit: 1, width: 0, thicken: false };
      const [low, high] = face.weight;
      const wght = Math.min(high, Math.max(low, weight));
      if (high > low) face.font.setVariations({ wght });
      const buffer = hb.createBuffer();
      buffer.addText(text);
      buffer.guessSegmentProperties();
      hb.shape(face.font, buffer);
      let x = 0;
      const glyphs = buffer.getGlyphInfosAndPositions().map((glyph) => {
        const id = glyph.codepoint;
        const key = `${id} ${wght}`;
        let path = face.outlines.get(key);
        if (path === undefined)
          face.outlines.set(key, (path = face.font.glyphToPath(id)));
        const placed = { path, x: x + glyph.x_offset, y: glyph.y_offset };
        x += glyph.x_advance;
        return placed;
      });
      buffer.destroy();
      return {
        text,
        glyphs,
        unit: face.unit,
        width: x / face.unit,
        thicken: weight >= 600 && high < 600,
      };
    });
  };
}
export type Shape = Awaited<ReturnType<typeof loadShaper>>;
