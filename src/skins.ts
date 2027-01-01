import { faPython } from "@fortawesome/free-brands-svg-icons";
import { trace, type Surface } from "./surface";
import { inkOf, textOn, type Theme } from "./themes";

// Slides are laid out on a 1600 x 900 grid. Canvas shadows ignore the current
// transform, so every shadow size is multiplied by the pixel scale `k`. It is 1
// for the PDF, which works in slide units.
type G = Surface;
export type Box = [x: number, y: number, w: number, h: number, r: number];
export type Kind = "card" | "option" | "code" | "pill";
export const sans =
  'Kalpurush, "Noto Sans Bengali Variable", "Noto Sans Arabic Variable", "Inter Variable", "Noto Sans Math", sans-serif';
export const GOOD = "#0b7d5e";

const path = (g: G, [x, y, w, h, r]: Box) => {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(r, h / 2));
};
function shadow(g: G, k: number, color: string, blur: number, x = 0, y = 0) {
  g.shadowColor = color;
  g.shadowBlur = blur * k;
  g.shadowOffsetX = x * k;
  g.shadowOffsetY = y * k;
}
const canvasOf = (w: number, h = (w * 9) / 16) => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
};

function brand(g: G, t: Theme, x: number, y: number) {
  g.save();
  g.translate(x, y);
  g.scale(0.148, 0.148);
  const paths = String(faPython.icon[4]).split("M").slice(1);
  [0, 2].forEach((i) => {
    g.fillStyle = t.light
      ? i
        ? "#2f6ea5"
        : "#e0a200"
      : i
        ? "#60aff0"
        : "#ffda4b";
    g.beginPath();
    trace(g, "M" + paths[i] + "M" + paths[i + 1]);
    g.fill("evenodd");
  });
  g.restore();
  g.fillStyle = inkOf(t);
  g.font = `650 39px ${sans}`;
  g.fillText("Python Quiz", x + 88, y + 53);
}

function glow(g: G, x: number, y: number, r: number, color: string) {
  const a = g.createRadialGradient(x, y, 0, x, y, r);
  a.addColorStop(0, color);
  a.addColorStop(1, color.slice(0, 7) + "00");
  g.fillStyle = a;
  g.fillRect(0, 0, 1600, 900);
}

function classicScene(g: G, { accent }: Theme) {
  glow(g, 1540, 480, 680, accent + "75");
  glow(g, 170, 1010, 480, accent + "40");
  for (let i = 0; i < 180; i++) {
    g.fillStyle = i % 4 ? "#ffffff45" : "#ffffff88";
    g.beginPath();
    g.arc(
      (i * 823.4) % 1610,
      450 + 445 * Math.sin(i * i),
      (i % 3) * 0.75 + 0.5,
      0,
      7,
    );
    g.fill();
  }
  g.globalCompositeOperation = "screen";
  for (let i = 0; i < 84; i++) {
    g.beginPath();
    g.moveTo(360, 1010 + i * 3);
    g.bezierCurveTo(940, 540 + i * 6, 1260, 1310 - i * 5, 1690, -40 + i * 9);
    g.lineWidth = 1.7;
    g.strokeStyle = accent + (i < 38 ? "83" : "49");
    g.stroke();
    g.beginPath();
    g.moveTo(-100, 720 + i * 4);
    g.bezierCurveTo(550, 1200 - i * 2, 1230, 590 + i * 7, 1700, 310 + i * 4);
    g.strokeStyle = accent + "48";
    g.stroke();
  }
  glow(g, 1550, 460, 200, accent + "78");
  glow(g, 1200, 814, 180, accent + "59");
  g.globalCompositeOperation = "source-over";
}

function glassScene(g: G, t: Theme) {
  const [a, b, c] = t.extra;
  const soft = t.light ? "a0" : "80";
  glow(g, 1500, 120, 620, b + soft);
  glow(g, 120, 860, 640, a + soft);
  glow(g, 860, 960, 520, c + soft);
  // Crisp spheres, so the frosted cards have something to blur.
  const orbs: [number, number, number, string, string][] = [
    [1490, 250, 175, c, b],
    [968, 806, 128, a, b],
    [250, 800, 190, b, a],
    [640, 118, 74, a, c],
  ];
  for (const [x, y, r, from, to] of orbs) {
    const fill = g.createLinearGradient(x - r, y - r, x + r * 0.7, y + r);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to + (t.light ? "66" : "30"));
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
}

function neonScene(g: G, t: Theme, k: number) {
  const [second] = t.extra;
  glow(g, 1600, 60, 760, t.accent + "38");
  glow(g, 60, 900, 760, second + "30");
  g.lineWidth = 1;
  g.strokeStyle = t.accent + "17";
  g.beginPath();
  for (let i = 50; i < 1600; i += 50) {
    g.moveTo(i, 0);
    g.lineTo(i, 900);
    g.moveTo(0, i);
    g.lineTo(1600, i);
  }
  g.stroke();
  for (const [x, y, r, color] of [
    [150, 850, 250, second],
    [150, 850, 190, t.accent],
    [1590, 40, 190, t.accent],
  ] as const) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    tube(g, k, color, 0.75);
  }
}

type Stop = [at: number, color: string];
/** A one-pixel-wide strip of light, used by the original canvas renderer. */
function strip(...stops: Stop[]) {
  const canvas = canvasOf(1, 256);
  const g = canvas.getContext("2d")!;
  const fade = g.createLinearGradient(0, 0, 0, 256);
  for (const [at, color] of stops) fade.addColorStop(at, color);
  g.fillStyle = fade;
  g.fillRect(0, 0, 1, 256);
  return canvas;
}
/** Hanging curtains of rays with a bright lower hem (canvas preview). */
function curtains(g: CanvasRenderingContext2D, { extra: [a, b, c] }: Theme) {
  const all: [number, number, string, string, number][] = [
    [520, 390, b, c, 0.4],
    [900, 420, c, b, 0.4],
    [735, 500, a, b, 0.62],
  ];
  all.forEach(([base, height, low, high, strength], n) => {
    const ray = strip(
      [0, high + "00"],
      [0.5, high + "70"],
      [0.86, low + "f0"],
      [1, low + "00"],
    );
    for (let x = -20; x < 1620; x += 4) {
      const u = x / 1600 + n * 0.37;
      const foot =
        base + 105 * Math.sin(u * 5.1 + n) + 38 * Math.sin(u * 13.7 + n * 2);
      const top = height * (0.78 + 0.22 * Math.sin(u * 23 + n));
      const folds =
        0.62 + 0.24 * Math.sin(u * 41 + n) + 0.14 * Math.sin(u * 97 + n * 3);
      g.globalAlpha = strength * folds * 0.5;
      g.drawImage(ray, x, foot - top, 9, top);
    }
  });
}
/** Silky bands that swell and narrow as they sweep up to the right (canvas). */
function ribbons(g: CanvasRenderingContext2D, { extra: [a, b, c] }: Theme) {
  const all: [number, number, string, string, number][] = [
    [560, 300, b, a, 0.42],
    [860, 330, c, b, 0.4],
    [720, 250, a, b, 0.62],
    [790, 120, c, a, 0.5],
  ];
  all.forEach(([base, height, low, high, strength], n) => {
    const band = strip(
      [0, high + "00"],
      [0.45, high + "80"],
      [0.8, low + "f0"],
      [0.88, low + "b0"],
      [1, low + "00"],
    );
    for (let x = -20; x < 1620; x += 4) {
      const u = x / 1600;
      const middle =
        base -
        230 * u * u +
        120 * Math.sin(u * 5.4 + n * 1.3) +
        26 * Math.sin(u * 12 + n * 2.1);
      const tall = height * (0.62 + 0.38 * Math.sin(u * 7.3 + n * 1.9));
      g.globalAlpha = strength * (0.7 + 0.3 * Math.sin(u * 9 + n * 2.7)) * 0.55;
      g.drawImage(band, x, middle - tall / 2, 9, tall);
    }
  });
}
/** Rays that fan out from a point above the slide (canvas preview). */
function corona(g: CanvasRenderingContext2D, { extra: [a, b, c] }: Theme) {
  const all: [number, number, string, string, number][] = [
    [780, 420, b, c, 0.4],
    [1120, 520, c, b, 0.34],
    [980, 560, a, b, 0.55],
  ];
  all.forEach(([reach, height, low, high, strength], n) => {
    const ray = strip(
      [0, high + "00"],
      [0.45, high + "60"],
      [0.84, low + "f0"],
      [1, low + "00"],
    );
    for (let turn = -1.35; turn < 1.35; turn += 0.005) {
      const u = turn + n * 0.61;
      const far =
        reach + 110 * Math.sin(u * 4.3 + n) + 45 * Math.sin(u * 11 + n * 2);
      const long = height * (0.8 + 0.2 * Math.sin(u * 19 + n));
      const folds =
        0.6 + 0.25 * Math.sin(u * 37 + n) + 0.15 * Math.sin(u * 83 + n * 3);
      g.save();
      g.translate(1080, -190);
      g.rotate(turn);
      g.globalAlpha = strength * folds * 0.2;
      g.drawImage(ray, -16, far - long, 32, long);
      g.restore();
    }
  });
  const dim = g.createLinearGradient(0, 120, 0, 420);
  dim.addColorStop(0, "#000000a0");
  dim.addColorStop(1, "#00000000");
  g.globalAlpha = 1;
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = dim;
  g.fillRect(0, 0, 1600, 900);
}

/** Northern lights over a black, starry sky. */
function auroraScene(g: G, t: Theme) {
  for (let i = 0; i < 150; i++) {
    g.fillStyle = i % 5 ? "#ffffff3d" : "#ffffff94";
    g.beginPath();
    g.arc((i * 523.7) % 1600, (i * i * 37.3) % 900, 0.7 + (i % 3) * 0.5, 0, 7);
    g.fill();
  }
  // The soft lights intentionally use the same small offscreen canvas as the
  // preview. Only this effect is rasterized; slide text and cards stay vector.
  const sky = canvasOf(400);
  const p = sky.getContext("2d")!;
  p.scale(0.25, 0.25);
  p.globalCompositeOperation = "screen";
  if (t.sky === "ribbons") ribbons(p, t);
  else if (t.sky === "corona") corona(p, t);
  else curtains(p, t);
  g.save();
  g.globalCompositeOperation = "screen";
  g.imageSmoothingQuality = "high";
  g.drawImage(sky, 0, 0, 1600, 900);
  g.restore();
}

/**
 * A soft elliptical bloom: a radial gradient squashed into an ellipse and
 * tilted by `turn`. `color` carries its own alpha suffix (e.g. "#4f46e559"
 * for 35% indigo). The small effect canvas applies the same rotation and
 * elliptical scaling before it is placed on the slide.
 */
function bloom(
  g: G,
  x: number,
  y: number,
  rx: number,
  ry: number,
  turn: number,
  color: string,
) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(1, ry / rx);
  const a = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  a.addColorStop(0, color);
  a.addColorStop(1, color.slice(0, 7) + "00");
  g.fillStyle = a;
  g.beginPath();
  g.arc(0, 0, rx, 0, 7);
  g.fill();
  g.restore();
}

/**
 * OLED Aurora & Starfield: pure pitch-black with blurred aurora ribbons and
 * a three-tier starfield, frozen as a still frame of the animated page
 * atmosphere (drifting ribbons and twinkle cannot move on a slide). The
 * pseudo-random star field is seeded, so every size and export agrees.
 */
function oledScene(g: G, t: Theme) {
  const [indigo, cyan, emerald] = t.extra;
  // 1. Drifting aurora ribbons use the same small-canvas softening pass as
  // the preview. The text, cards, stars, and shooting star remain vector.
  const sky = canvasOf(400);
  const p = sky.getContext("2d")!;
  p.scale(0.25, 0.25);
  p.globalCompositeOperation = "screen";
  bloom(p, 460, 10, 760, 300, -0.24, indigo + "59");
  bloom(p, 720, 120, 520, 210, -0.24, t.accent + "2e");
  bloom(p, 1400, 290, 680, 270, 0.28, cyan + "4d");
  bloom(p, 1220, 430, 470, 190, 0.28, emerald + "2e");
  bloom(p, 560, 930, 640, 250, -0.07, indigo + "33");
  bloom(p, 760, 870, 430, 170, -0.07, cyan + "26");
  g.save();
  g.globalCompositeOperation = "screen";
  g.imageSmoothingQuality = "high";
  g.drawImage(sky, 0, 0, 1600, 900);
  g.restore();
  // The cursor-reactive ambient glow of the page, resting upper-right here.
  glow(g, 1100, 300, 520, t.accent + "24");
  // 2. Starfield in three depth tiers (distant dust, mid-field, bright
  //    accents), each frozen at a random point of its twinkle cycle.
  let seed = 0x9e3779b9;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = seed;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const tiers = [
    { count: 200, minR: 0.6, maxR: 1.1, tint: "226,232,240", halo: false },
    { count: 95, minR: 1.0, maxR: 1.6, tint: "199,210,254", halo: false },
    { count: 34, minR: 1.4, maxR: 2.2, tint: "165,243,252", halo: true },
  ];
  for (const tier of tiers) {
    for (let i = 0; i < tier.count; i++) {
      const x = rand() * 1600;
      const y = rand() * 900;
      const r = tier.minR + rand() * (tier.maxR - tier.minR);
      const twinkle = 0.55 + 0.45 * Math.sin(rand() * Math.PI * 2);
      const alpha = Math.min(1, (0.3 + rand() * 0.6) * twinkle);
      g.fillStyle = `rgba(${tier.tint},${alpha.toFixed(3)})`;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      // Optical halo on the brightest foreground stars.
      if (tier.halo && rand() < 0.35 && twinkle > 0.78) {
        g.fillStyle = `rgba(${tier.tint},${(alpha * 0.14).toFixed(3)})`;
        g.beginPath();
        g.arc(x, y, r * 2.8, 0, 7);
        g.fill();
      }
    }
  }
  // 3. One occasional shooting star, caught mid-flight above the title.
  const [hx, hy] = [1030, 158];
  const [tx, ty] = [1190, 74];
  const streak = g.createLinearGradient(hx, hy, tx, ty);
  streak.addColorStop(0, "rgba(224,242,254,0.55)");
  streak.addColorStop(0.35, "rgba(129,140,248,0.25)");
  streak.addColorStop(1, "rgba(129,140,248,0)");
  g.save();
  g.globalCompositeOperation = "screen";
  g.beginPath();
  g.moveTo(hx, hy);
  g.lineTo(tx, ty);
  g.strokeStyle = streak;
  g.lineWidth = 1.6;
  g.lineCap = "round";
  g.stroke();
  g.fillStyle = "rgba(224,242,254,0.8)";
  g.beginPath();
  g.arc(hx, hy, 2, 0, 7);
  g.fill();
  g.restore();
}

function neuScene(g: G, t: Theme, k: number) {
  // Nested dishes pressed out of the bottom left corner.
  for (const r of [330, 235, 140])
    raised(g, t, k, [120 - r, 860 - r, r * 2, r * 2, r], 1);
}

/** Strokes the current path as a lit neon tube. */
function tube(g: G, k: number, color: string, strength = 1) {
  g.save();
  g.globalAlpha = strength;
  g.strokeStyle = color;
  g.lineWidth = 3.5;
  shadow(g, k, color, 38);
  g.stroke();
  shadow(g, k, color, 14);
  g.stroke();
  g.restore();
  g.save();
  g.globalAlpha = strength * 0.65;
  g.strokeStyle = "#ffffff";
  g.lineWidth = 1.2;
  g.stroke();
  g.restore();
}

const relief = (t: Theme) =>
  t.light
    ? { hi: "#ffffff", lo: "#1f264638" }
    : { hi: "#ffffff24", lo: "#000000a8" };
function raised(g: G, t: Theme, k: number, b: Box, depth = 1, fill = t.base) {
  const { hi, lo } = relief(t);
  g.save();
  g.fillStyle = fill;
  path(g, b);
  shadow(g, k, hi, 22 * depth, -9 * depth, -9 * depth);
  g.fill();
  shadow(g, k, lo, 24 * depth, 10 * depth, 10 * depth);
  g.fill();
  g.restore();
}
function pressed(g: G, t: Theme, k: number, b: Box) {
  const { hi, lo } = relief(t);
  const [x, y, w, h, r] = b;
  // The shading is built on its own canvas and then cut to shape.
  const d = g.vector ? 2 : k;
  const tile = canvasOf(Math.ceil(w * d), Math.ceil(h * d));
  const p = tile.getContext("2d")!;
  p.scale(d, d);
  p.fillStyle = t.base;
  p.fillRect(0, 0, w, h);
  p.fillStyle = t.light ? "#1f26460a" : "#0000001f";
  p.fillRect(0, 0, w, h);
  // The shadows are cast inwards by an outline around the shape. It is drawn
  // far to the left, so that only its shadows land on the tile.
  const edge = 30;
  const away = 4000;
  const round = Math.min(r, h / 2) + edge / 2;
  path(p, [-edge / 2 - away, -edge / 2, w + edge, h + edge, round]);
  p.lineWidth = edge;
  shadow(p, d, lo, 16, 7 + away, 7);
  p.stroke();
  shadow(p, d, hi, 14, -6 + away, -6);
  p.stroke();
  g.save();
  if (g.vector) {
    path(g, b);
    g.clip();
  } else {
    // Clipping the slide makes Chromium drop everything drawn before.
    shadow(p, d, "#0000", 0);
    p.globalCompositeOperation = "destination-in";
    path(p, [0, 0, w, h, r]);
    p.fillStyle = "#000";
    p.fill();
  }
  g.drawImage(tile, x, y, tile.width / d, tile.height / d);
  g.restore();
}

/** Draws everything behind the cards, including the "Python Quiz" title. */
export function backdrop(g: G, t: Theme, k: number) {
  const flat = t.style === "bento" || t.style === "neu";
  const grad = g.createLinearGradient(0, 0, 1490, 540);
  grad.addColorStop(0, t.base);
  grad.addColorStop(1, flat ? t.base : t.mid);
  g.fillStyle = grad;
  g.fillRect(0, 0, 1600, 900);
  if (t.style === "classic") classicScene(g, t);
  if (t.style === "glass") glassScene(g, t);
  if (t.style === "aurora") auroraScene(g, t);
  if (t.style === "oled") oledScene(g, t);
  if (t.style === "neon") neonScene(g, t, k);
  if (t.style === "neu") neuScene(g, t, k);
  if (t.style === "bento") {
    panel(g, t, undefined, k, "card", [1160, 44, 396, 106, 34]);
    brand(g, t, 1198, 60);
  } else brand(g, t, 88, 50);
}

/** `frost` is a blurred copy that shows through glass cards. */
export type Scene = { image: HTMLCanvasElement; frost?: HTMLCanvasElement };
const scenes = new Map<Theme, Map<number, Scene>>();
export const resetScenes = () => scenes.clear();
export function scene(t: Theme, w: number): Scene {
  // Full-size scenes take about 8 MB each, so keep only the theme in use.
  if (w > 400)
    for (const [other, sizes] of scenes) if (other !== t) sizes.delete(w);
  let sizes = scenes.get(t);
  if (!sizes) scenes.set(t, (sizes = new Map()));
  const saved = sizes.get(w);
  if (saved) return saved;
  const image = canvasOf(w);
  const g = image.getContext("2d")!;
  const k = w / 1600;
  g.scale(k, k);
  backdrop(g, t, k);
  const made: Scene = { image };
  if (t.style === "glass") made.frost = blurred(image);
  sizes.set(w, made);
  return made;
}
// Scaling down and back up is a blur that works in every browser; Safari has
// no canvas filter.
function blurred(image: HTMLCanvasElement) {
  let from = image;
  for (const w of [400, 100, 50, 100, 400]) {
    const to = canvasOf(w, Math.round((w * 9) / 16));
    const g = to.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(from, 0, 0, to.width, to.height);
    from = to;
  }
  return from;
}

export function panel(
  g: G,
  t: Theme,
  frost: HTMLCanvasElement | undefined,
  k: number,
  kind: Kind,
  b: Box,
  correct = false,
) {
  const [x, y, w, h, r] = b;
  if (t.style === "classic") {
    const [fill, line] = correct
      ? ["#08795c", "#5effc6"]
      : {
          card: ["#ffffff18", "#ffffff52"],
          option: ["#ffffff18", "#ffffff52"],
          code: ["#080b22ed", "#ffffff32"],
          pill: ["#ffffff16", "#ffffff42"],
        }[kind];
    path(g, b);
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = line;
    g.lineWidth = 2;
    g.stroke();
  }
  if (t.style === "aurora") {
    path(g, b);
    g.fillStyle = correct ? GOOD : t.base + (kind === "code" ? "e0" : "b8");
    g.fill();
    g.strokeStyle = correct ? "#7dffd4" : t.accent + "80";
    g.lineWidth = 2;
    g.stroke();
  }
  if (t.style === "bento") {
    path(g, b);
    g.fillStyle = correct ? GOOD : kind === "pill" ? t.accent : t.mid;
    g.fill();
  }
  if (t.style === "oled") {
    // Pitch-black cards the sky sits behind, edged with a ribbon gradient
    // that runs from the accent into the second aurora colour.
    path(g, b);
    g.fillStyle = correct
      ? GOOD
      : kind === "code"
        ? "#000000e6"
        : "#000000b3";
    g.fill();
    const edge = g.createLinearGradient(x, y, x + w, y + h);
    if (correct) {
      edge.addColorStop(0, "#7dffd4");
      edge.addColorStop(1, "#7dffd4");
    } else {
      edge.addColorStop(0, t.accent + "b3");
      edge.addColorStop(1, t.extra[1] + "73");
    }
    g.strokeStyle = edge;
    g.lineWidth = 2;
    g.stroke();
  }
  if (t.style === "glass") {
    // Cast the shadow outside the card only; the card itself is see-through.
    g.save();
    g.beginPath();
    g.rect(0, 0, 1600, 900);
    g.roundRect(x, y, w, h, Math.min(r, h / 2));
    g.clip("evenodd");
    path(g, b);
    g.fillStyle = "#000";
    shadow(g, k, t.light ? "#39408030" : "#00000060", 40, 0, 14);
    g.fill();
    g.restore();
    g.save();
    path(g, b);
    g.clip();
    g.imageSmoothingQuality = "high";
    if (frost) {
      // Crop the frost to this card before embedding. PDF then contains only
      // a card-sized blur tile, never a full-slide raster behind the card.
      g.drawImage(
        frost,
        x,
        y,
        w,
        h,
        (x * frost.width) / 1600,
        (y * frost.height) / 900,
        (w * frost.width) / 1600,
        (h * frost.height) / 900,
      );
    }
    const sheen = g.createLinearGradient(x, y, x + w * 0.6, y + h);
    const [from, to] = correct
      ? [GOOD + "f2", GOOD + "d9"]
      : kind === "code"
        ? t.light
          ? ["#ffffffb8", "#ffffff94"]
          : ["#050716b8", "#0507168c"]
        : t.light
          ? ["#ffffffa8", "#ffffff66"]
          : ["#ffffff30", "#ffffff12"];
    sheen.addColorStop(0, from);
    sheen.addColorStop(1, to);
    g.fillStyle = sheen;
    g.fillRect(x, y, w, h);
    g.restore();
    const edge = g.createLinearGradient(x, y, x + w, y + h);
    edge.addColorStop(0, t.light ? "#ffffff" : "#ffffffa8");
    edge.addColorStop(0.5, t.light ? "#ffffff80" : "#ffffff26");
    edge.addColorStop(1, t.light ? "#ffffffd0" : "#ffffff5c");
    path(g, b);
    g.strokeStyle = correct ? "#7dffd4" : edge;
    g.lineWidth = 2;
    g.stroke();
  }
  if (t.style === "neon") {
    path(g, b);
    g.fillStyle = correct ? GOOD : t.base + "d9";
    g.fill();
    tube(
      g,
      k,
      correct ? "#7dffd4" : kind === "code" ? t.extra[0] : t.accent,
      correct ? 1 : 0.9,
    );
  }
  if (t.style === "neu") {
    if (kind === "code" || kind === "pill") pressed(g, t, k, b);
    else raised(g, t, k, b, 1, correct ? GOOD : t.base);
  }
}

/** Draws the tile behind an option letter: the same colour for every option. */
export function badge(g: G, t: Theme, k: number, b: Box, correct: boolean) {
  if (t.style === "neu" && !correct) return pressed(g, t, k, b);
  const classic = t.style === "classic";
  path(g, b);
  g.fillStyle = correct
    ? classic
      ? "#19af80"
      : "#ffffff"
    : t.accent + (classic ? "9c" : "");
  g.fill();
  if (!classic) return;
  g.strokeStyle = "#ffffff14";
  g.lineWidth = 2;
  g.stroke();
}
export function badgeInk(t: Theme, correct: boolean) {
  if (t.style === "classic") return "#ffffff";
  if (correct) return GOOD;
  return t.style === "neu" ? t.accent : textOn(t.accent);
}

/** Marks the correct option with a tick on its corner. */
export function tick(g: G, x: number, y: number) {
  g.save();
  g.beginPath();
  g.arc(x, y, 24, 0, 7);
  g.fillStyle = "#ffffff";
  g.fill();
  g.beginPath();
  g.moveTo(x - 10, y + 1);
  g.lineTo(x - 3, y + 8);
  g.lineTo(x + 11, y - 7);
  g.lineWidth = 5;
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = GOOD;
  g.stroke();
  g.restore();
}
