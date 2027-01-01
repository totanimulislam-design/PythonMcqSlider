/// <reference types="vite/client" />
// harfbuzzjs 0.10 has no types. These cover what shaper.ts uses. Version 1 has
// types, but its top-level await would hold up the whole page.
declare module "harfbuzzjs/hb.js" {
  export default function createHarfBuzz(options: {
    locateFile: () => string;
  }): Promise<{ readonly harfbuzz: unique symbol }>;
}
declare module "harfbuzzjs/hbjs.js" {
  type Blob = { readonly blob: unique symbol };
  type Face = { upem: number; collectUnicodes(): Uint32Array };
  type Font = {
    glyphToPath(glyph: number): string;
    setVariations(axes: Record<string, number>): void;
  };
  type Buffer = {
    addText(text: string): void;
    guessSegmentProperties(): void;
    setDirection(direction: "ltr" | "rtl"): void;
    getGlyphInfosAndPositions(): {
      /** The glyph's id in the font, despite the name. */
      codepoint: number;
      x_advance: number;
      x_offset: number;
      y_offset: number;
    }[];
    destroy(): void;
  };
  export default function hbjs(instance: object): {
    createBlob(data: Uint8Array): Blob;
    createFace(blob: Blob, index: number): Face;
    createFont(face: Face): Font;
    createBuffer(): Buffer;
    shape(font: Font, buffer: Buffer): void;
  };
}
