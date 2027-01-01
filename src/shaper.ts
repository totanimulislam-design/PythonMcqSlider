import hbjs from "harfbuzzjs/hbjs.js";
import createHarfBuzz from "harfbuzzjs/hb.js";
import wasmUrl from "harfbuzzjs/hb.wasm?url";
import decompress from "woff2-encoder/decompress";
import bidiFactory from "bidi-js";

/** A run of text in one font; `glyphs` is missing if none of ours has it. */
export type Run = {
  /** Original text passed to HarfBuzz; it applies RTL mirroring. */
  text: string;
  /** Original text, used by the bitmap fallback for color emoji. */
  source?: string;
  /** UTF-16 offsets in the complete input line. */
  start?: number;
  end?: number;
  /** Resolved bidi level; odd levels are right-to-left. */
  level?: number;
  /** Stable identity of the loaded face, used by the PDF text font manager. */
  fontKey?: string;
  glyphs?: {
    id: number;
    cluster: number;
    path: string;
    x: number;
    y: number;
    advance: number;
    /** Original Unicode represented by this glyph (for ToUnicode/ActualText). */
    unicode: string;
  }[];
  /** Outline units in one em. */
  unit: number;
  /** In ems. */
  width: number;
  /** The font has no bold, so the browser thickens its outlines. */
  thicken: boolean;
};
type Face = {
  id: number;
  family: string;
  weight: [number, number];
  codes: Set<number>;
  unit: number;
  font: HbFont;
  outlines: Map<string, string>;
};
type HbFont = ReturnType<ReturnType<typeof hbjs>["createFont"]>;
type Part = {
  text: string;
  source: string;
  start: number;
  end: number;
  level: number;
  face?: Face;
};

const bidi = bidiFactory();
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
let nextFace = 0;
// Keyed by the rule, so a second export does not unpack the fonts again.
const loaded = new Map<CSSFontFaceRule, Promise<Face>>();

/**
 * Shapes text into glyph outlines with HarfBuzz, the engine browsers use, so
 * Bangla conjuncts and Arabic joining come out as they do in the preview. The
 * fonts are the page's own @font-face rules; only those with characters from
 * `text` are loaded. Bidi levels are resolved before font fallback so a run is
 * never shaped with the wrong direction.
 */
export async function loadShaper(text: string) {
  const hb = await (harfbuzz ??= createHarfBuzz({
    locateFile: () => wasmUrl,
  }).then(hbjs));
  const codes = new Set([...new Set(text)].map((char) => char.codePointAt(0)!));
  // HarfBuzz can select a mirrored bracket glyph in an RTL run. Load both
  // members of each pair so a single source bracket cannot miss its fallback.
  for (const code of [40, 41, 91, 93, 123, 125, 60, 62]) codes.add(code);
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
      if (!url || ![...codes].some((code) => inRange(range, code))) continue;
      let face = loaded.get(rule);
      if (!face) {
        face = (async (): Promise<Face> => {
          const file = await fetch(new URL(url, sheet.href ?? document.baseURI));
          const data = await decompress(await file.arrayBuffer());
          const made = hb.createFace(hb.createBlob(data), 0);
          const [low, high = low] = (get("font-weight") || "400")
            .replace("normal", "400")
            .split(" ")
            .map(Number);
          return {
            id: nextFace++,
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

  /** Splits text by direction and font, shapes each part, then orders runs. */
  return function shape(
    value: string,
    weight: number,
    families: string,
    direction: "ltr" | "rtl" = "ltr",
  ): Run[] {
    if (!value) return [];
    const stack = families
      .split(",")
      .flatMap((family) =>
        faces.filter((face) => face.family === name(family)),
      );
    // Canvas's inherited direction is LTR for these slides. bidi-js otherwise
    // auto-detects an RTL paragraph from the first Arabic character, which
    // reverses a wrapped mixed-direction line relative to fillText.
    const embedding = bidi.getEmbeddingLevels(value, direction);
    const visualIndices = bidi.getReorderedIndices(value, embedding);
    const visualAt = new Map<number, number>();
    visualIndices.forEach((index, visual) => visualAt.set(index, visual));

    const parts: Part[] = [];
    let offset = 0;
    for (const original of value) {
      // Do not pre-mirror brackets here. HarfBuzz's RTL shaping applies the
      // mirroring itself; doing both would turn the brackets around twice.
      const code = original.codePointAt(0)!;
      const last = parts[parts.length - 1];
      const joins = last && mark.test(original);
      const level = joins ? last.level : (embedding.levels[offset] ?? 0);
      const face =
        joins && (!last.face || last.face.codes.has(code))
          ? last.face
          : stack.find(({ codes }) => codes.has(code));
      if (
        last &&
        last.face === face &&
        (last.level === level || joins)
      ) {
        last.text += original;
        last.source += original;
        last.end = offset + original.length;
      } else
        parts.push({
          text: original,
          source: original,
          start: offset,
          end: offset + original.length,
          level,
          face,
        });
      offset += original.length;
    }

    const runs = parts.map(({ text, source, start, end, level, face }): Run => {
      if (!face)
        return {
          text,
          source,
          start,
          end,
          level,
          unit: 1,
          width: 0,
          thicken: false,
        };
      const [low, high] = face.weight;
      const wght = Math.min(high, Math.max(low, weight));
      if (high > low) face.font.setVariations({ wght });
      const buffer = hb.createBuffer();
      buffer.addText(text);
      buffer.guessSegmentProperties();
      buffer.setDirection(level & 1 ? "rtl" : "ltr");
      hb.shape(face.font, buffer);
      let x = 0;
      const infos = buffer.getGlyphInfosAndPositions();
      const clusters = [
        ...new Set(
          infos.map(
            (glyph) =>
              (glyph as typeof glyph & { cluster: number }).cluster,
          ),
        ),
      ].sort((a, b) => a - b);
      const glyphs = infos.map((glyph) => {
        const id = glyph.codepoint;
        const cluster = (glyph as typeof glyph & { cluster: number }).cluster;
        const key = `${id} ${high > low ? wght : low}`;
        let path = face.outlines.get(key);
        if (path === undefined)
          face.outlines.set(key, (path = face.font.glyphToPath(id)));
        // HarfBuzz clusters are UTF-16 offsets in the run passed to it. Use
        // the next logical cluster as the end of this glyph's source range;
        // ligatures and conjuncts consequently map to their complete source.
        const next = clusters.find((value) => value > cluster) ?? text.length;
        const unicode =
          source.slice(cluster, next) || source.slice(cluster, cluster + 1);
        const placed = {
          id,
          cluster,
          path,
          x: x + glyph.x_offset,
          y: glyph.y_offset,
          advance: glyph.x_advance,
          unicode,
        };
        x += glyph.x_advance;
        return placed;
      });
      buffer.destroy();
      return {
        text,
        source,
        start,
        end,
        level,
        fontKey: String(face.id),
        glyphs,
        unit: face.unit,
        width: x / face.unit,
        thicken: weight >= 600 && high < 600,
      };
    });

    // HarfBuzz returns glyphs in visual order within a run. Order the runs by
    // their first visual character as well; this is what makes mixed RTL/LTR
    // lines agree with canvas fillText instead of merely shaping each run.
    return runs
      .map((run, index) => {
        let key = Infinity;
        for (let i = run.start!; i < run.end!; i++) {
          const visual = visualAt.get(i);
          if (visual !== undefined) key = Math.min(key, visual);
        }
        return { run, key, index };
      })
      .sort((a, b) => a.key - b.key || a.index - b.index)
      .map(({ run }) => run);
  };
}
export type Shape = Awaited<ReturnType<typeof loadShaper>>;
