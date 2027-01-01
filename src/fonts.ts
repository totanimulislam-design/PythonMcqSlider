/** Bangla fonts for the slides. Neither is used for Latin text. */
export const fonts = [
  { id: "lipishree", name: "Lipishree (লিপিশ্রী)", family: "Lipishree" },
  { id: "kalpurush", name: "Kalpurush (কালপুরুষ)", family: "Kalpurush" },
] as const;
export type FontId = (typeof fonts)[number]["id"];

/** An empty colour follows the theme. */
export type TextLook = { font: FontId; color: string };
/** The parts of a slide whose text can be styled. */
export type Look = { question: TextLook; options: TextLook };

export const defaultLook: Look = {
  question: { font: "lipishree", color: "" },
  options: { font: "kalpurush", color: "" },
};

/**
 * Font stack for a choice. The two authored Bangla faces stay first so their
 * existing appearance is preserved. The Noto faces are fallbacks for glyphs
 * those faces do not contain; Inter remains ahead of Math for Latin and Greek.
 */
const fallbacks =
  '"Noto Sans Bengali Variable", "Noto Sans Arabic Variable", "Inter Variable", "Noto Sans Math", sans-serif';
export const stackOf = (id: FontId) =>
  `${fonts.find((font) => font.id === id)!.family}, Kalpurush, ${fallbacks}`;

export const hasBangla = (text: string) => /[\u0980-\u09ff]/.test(text);

/** Reads a saved look, using the default for anything missing or invalid. */
export function readLook(saved: unknown): Look {
  const from = (saved ?? {}) as Partial<Record<keyof Look, Partial<TextLook>>>;
  const part = (key: keyof Look): TextLook => {
    const { font, color } = from[key] ?? {};
    return {
      font: fonts.find(({ id }) => id === font)?.id ?? defaultLook[key].font,
      color: /^#[0-9a-f]{6}$/i.test(String(color)) ? String(color) : "",
    };
  };
  return { question: part("question"), options: part("options") };
}
