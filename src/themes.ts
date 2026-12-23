export type Style =
  | "aurora"
  | "classic"
  | "glass"
  | "bento"
  | "neon"
  | "neu"
  | "oled";
export type Theme = {
  name: string;
  style: Style;
  /** Dark text on a pale background. */
  light?: boolean;
  /** Slide background. */
  base: string;
  /** Second background stop, or the card colour for flat styles. */
  mid: string;
  accent: string;
  /** Supporting colours: aurora curtains, glass orbs, the second neon tube. */
  extra: string[];
  /** The shape of the lights in an aurora theme; curtains if left out. */
  sky?: "ribbons" | "corona";
};

// The saved deck stores a theme by its position, so add new themes at the end
// of the list. The picker groups them by style.
export const themes: Theme[] = [
  classic("Cosmic Violet", "#06060f", "#150c3a", "#9864ff"),
  classic("Ocean Blue", "#02080f", "#04213f", "#36cafe"),
  classic("Emerald", "#020b0c", "#052a29", "#34efbb"),
  classic("Rose", "#0d050f", "#330f2d", "#ff77ad"),
  {
    name: "Aurora Glass",
    style: "glass",
    base: "#04060f",
    mid: "#0e0b26",
    accent: "#6ff0dc",
    extra: ["#1fd1c1", "#7a5cff", "#ff5fa8"],
  },
  {
    name: "Sunset Glass",
    style: "glass",
    base: "#0c0510",
    mid: "#260c1c",
    accent: "#ffbd7a",
    extra: ["#ff8a4c", "#ff4778", "#8f5cff"],
  },
  {
    name: "Lagoon Glass",
    style: "glass",
    base: "#020a10",
    mid: "#052029",
    accent: "#7be6ff",
    extra: ["#22c7b0", "#2f7dff", "#9be15d"],
  },
  {
    name: "Obsidian Glass",
    style: "glass",
    base: "#050507",
    mid: "#111218",
    accent: "#b9c6ff",
    extra: ["#5b6b9c", "#8088a8", "#4b5270"],
  },
  {
    name: "Midnight Bento",
    style: "bento",
    base: "#050507",
    mid: "#16181e",
    accent: "#c8f04f",
    extra: [],
  },
  {
    name: "Plum Bento",
    style: "bento",
    base: "#0a060d",
    mid: "#20142a",
    accent: "#ffb0cf",
    extra: [],
  },
  {
    name: "Paper Bento",
    style: "bento",
    light: true,
    base: "#efebe3",
    mid: "#fffefb",
    accent: "#c2401c",
    extra: [],
  },
  {
    name: "Forest Bento",
    style: "bento",
    base: "#040806",
    mid: "#11201a",
    accent: "#7ee0a8",
    extra: [],
  },
  {
    name: "Cyberpunk Neon",
    style: "neon",
    base: "#050309",
    mid: "#12071d",
    accent: "#ff3ddb",
    extra: ["#1fe5ff"],
  },
  {
    name: "Matrix Neon",
    style: "neon",
    base: "#010503",
    mid: "#04160a",
    accent: "#3dff8b",
    extra: ["#c4ff3d"],
  },
  {
    name: "Electric Neon",
    style: "neon",
    base: "#02040b",
    mid: "#070f2a",
    accent: "#3db4ff",
    extra: ["#a07dff"],
  },
  {
    name: "Inferno Neon",
    style: "neon",
    base: "#080302",
    mid: "#1f0a04",
    accent: "#ff6a2b",
    extra: ["#ffc733"],
  },
  {
    name: "Cloud Soft",
    style: "neu",
    light: true,
    base: "#e3e8f1",
    mid: "#e3e8f1",
    accent: "#3f51d6",
    extra: [],
  },
  {
    name: "Espresso Soft",
    style: "neu",
    base: "#1b1613",
    mid: "#1b1613",
    accent: "#ffb27a",
    extra: [],
  },
  {
    name: "Mulberry Soft",
    style: "neu",
    base: "#1c141a",
    mid: "#1c141a",
    accent: "#ff9cc4",
    extra: [],
  },
  {
    name: "Graphite Soft",
    style: "neu",
    base: "#17191e",
    mid: "#17191e",
    accent: "#83c9ff",
    extra: [],
  },
  {
    name: "Northern Lights",
    style: "aurora",
    base: "#020507",
    mid: "#040b12",
    accent: "#4df5b0",
    extra: ["#22e39a", "#19b8d8", "#7a4dff"],
  },
  {
    name: "Violet Aurora",
    style: "aurora",
    base: "#040308",
    mid: "#0b0716",
    accent: "#c09bff",
    extra: ["#8f5bff", "#e04fd0", "#2f7bff"],
  },
  {
    name: "Crimson Aurora",
    style: "aurora",
    base: "#070304",
    mid: "#12060b",
    accent: "#ff8fa3",
    extra: ["#ff3d6e", "#b23dff", "#ff8a3d"],
  },
  {
    name: "Polar Aurora",
    style: "aurora",
    base: "#020409",
    mid: "#050a18",
    accent: "#79d8ff",
    extra: ["#2fb4ff", "#25e0c0", "#5a5cff"],
  },
  {
    name: "Golden Aurora",
    style: "aurora",
    base: "#070502",
    mid: "#140c05",
    accent: "#ffc861",
    extra: ["#ffb02e", "#ff6b4a", "#b04dff"],
  },
  {
    name: "Sakura Aurora",
    style: "aurora",
    sky: "ribbons",
    base: "#080308",
    mid: "#160815",
    accent: "#ff9fd2",
    extra: ["#ff5fae", "#a45cff", "#ff9a76"],
  },
  {
    name: "Cosmic Aurora",
    style: "aurora",
    sky: "ribbons",
    base: "#030310",
    mid: "#0a0722",
    accent: "#8fb4ff",
    extra: ["#4d6bff", "#d13dff", "#1fe0e6"],
  },
  {
    name: "Lagoon Aurora",
    style: "aurora",
    sky: "ribbons",
    base: "#01070a",
    mid: "#04141a",
    accent: "#5ff0e0",
    extra: ["#14d9c4", "#2b7bff", "#7dff9a"],
  },
  {
    name: "Emerald Corona",
    style: "aurora",
    sky: "corona",
    base: "#010604",
    mid: "#04120c",
    accent: "#8dff9e",
    extra: ["#2fe86b", "#11c9a5", "#c6ff4d"],
  },
  {
    name: "Magenta Corona",
    style: "aurora",
    sky: "corona",
    base: "#060208",
    mid: "#120618",
    accent: "#f29bff",
    extra: ["#e23dff", "#ff3d8b", "#4d7dff"],
  },
  // OLED Aurora & Starfield: pure pitch-black slides with drifting indigo /
  // cyan aurora ribbons and a three-tier twinkling starfield (see skins.ts).
  // `extra` is [indigo ribbon, cyan ribbon, emerald sweep].
  {
    name: "OLED Aurora",
    style: "oled",
    base: "#000000",
    mid: "#020208",
    accent: "#6366f1",
    extra: ["#4f46e5", "#06b6d4", "#10b981"],
  },
  {
    name: "OLED Violet",
    style: "oled",
    base: "#000000",
    mid: "#050208",
    accent: "#8b5cf6",
    extra: ["#7c3aed", "#2563eb", "#06b6d4"],
  },
  {
    name: "OLED Lagoon",
    style: "oled",
    base: "#000000",
    mid: "#010608",
    accent: "#22d3ee",
    extra: ["#0891b2", "#10b981", "#6366f1"],
  },
];
function classic(
  name: string,
  base: string,
  mid: string,
  accent: string,
): Theme {
  return { name, style: "classic", base, mid, accent, extra: [] };
}

export const styles: [Style, string][] = [
  ["oled", "OLED Aurora"],
  ["aurora", "Aurora"],
  ["glass", "Glassmorphism"],
  ["bento", "Bento grid"],
  ["neon", "Dark neon glow"],
  ["neu", "Neumorphism"],
  ["classic", "Classic"],
];

export const inkOf = (t: Theme) => (t.light ? "#1b1e30" : "#ffffff");

/** Black or white, whichever reads better on the given #rrggbb colour. */
export function textOn(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "#10121c" : "#ffffff";
}
