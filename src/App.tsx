import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Play,
  Download,
  Upload,
  Trash2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Maximize,
  Monitor,
  FileText,
  X,
  Check,
  CheckCircle2,
  CodeXml,
  CloudCheck,
  Undo2,
  RotateCcw,
} from "lucide-react";
import {
  fonts,
  hasBangla,
  readLook,
  stackOf,
  type FontId,
  type Look,
  type TextLook,
} from "./fonts";
import { banglaExample, example, parse, type Quiz } from "./quiz";
import { draw, exportDeck, fontsReady } from "./render";
import { inkOf, styles, themes } from "./themes";
import { exportPdf } from "./pdf";

function Slide({
  q,
  i,
  t,
  look,
  show = false,
  small = false,
}: {
  q: Quiz;
  i: number;
  t: number;
  look: Look;
  show?: boolean;
  small?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    function paint() {
      if (active && ref.current)
        draw(ref.current, q, i, t, look, {
          reveal: show,
          width: small ? 400 : 1920,
        });
    }
    paint();
    fontsReady().then(paint, paint);
    return () => {
      active = false;
    };
  }, [q, i, t, look, show, small]);
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={`${i + 1}. ${q.title} ${q.code} ${q.options.join(", ")}`}
    />
  );
}
const sample = parse(example).slides[0];
const saved = () => {
  try {
    return JSON.parse(localStorage.getItem("pyslides-v1") || "null");
  } catch {
    return null;
  }
};
export default function App() {
  const [init] = useState(saved),
    [raw, setRaw] = useState<string>(init?.raw ?? example),
    [deck, setDeck] = useState<string>(init?.deck ?? example),
    [theme, setTheme] = useState<number>(themes[init?.theme] ? init.theme : 0),
    [look, setLook] = useState<Look>(() => readLook(init?.look));
  const [i, index] = useState(0),
    [show, reveal] = useState(false),
    [mode, setMode] = useState(""),
    [menu, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, say] = useState(""),
    [undo, backup] = useState(""),
    [stored, save] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    editor = useRef<HTMLTextAreaElement>(null),
    strip = useRef<HTMLDivElement>(null),
    picker = useRef<HTMLDivElement>(null);
  const { slides, errors } = useMemo(() => parse(raw), [raw]),
    list = useMemo(() => parse(deck).slides, [deck]),
    q = list[i],
    count = list.length;
  const slide = <Slide q={q} i={i} t={theme} look={look} show={show} />;
  const present = mode === "present",
    expanded = present || mode === "expand";
  function go(j: number) {
    index(Math.max(0, Math.min(j, count - 1)));
    reveal(false);
  }
  function generate() {
    if (!slides.length || errors) {
      say("Check the format: each question needs at least two choices.");
      return;
    }
    setDeck(raw);
    go(0);
    if (window.innerWidth <= 820)
      strip.current?.parentElement?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    say(`${slides.length} slide${slides.length === 1 ? "" : "s"} generated`);
  }
  useEffect(() => {
    try {
      localStorage.setItem(
        "pyslides-v1",
        JSON.stringify({ raw, deck, theme, look }),
      );
      save(true);
    } catch {
      save(false);
    }
  }, [raw, deck, theme, look]);
  useEffect(() => {
    if (!menu) return;
    function outside(e: PointerEvent) {
      if (!picker.current?.contains(e.target as Node)) toggle(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menu]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => say(""), 3200);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  useEffect(() => {
    const el = strip.current?.children[i] as HTMLElement;
    if (el && strip.current)
      strip.current.scrollLeft =
        el.offsetLeft - (strip.current.clientWidth - el.clientWidth) / 2;
  }, [i, deck]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMode("");
        toggle(false);
      }
      if (!expanded || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft") go(i - 1);
      if (e.key === "ArrowRight") go(i + 1);
      if (e.code === "Space" && q?.answer >= 0) {
        e.preventDefault();
        reveal(!show);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function download(format: "pdf" | "pptx") {
    setBusy(true);
    try {
      if (format === "pdf") await exportPdf(list, theme, look);
      else await exportDeck(list, theme, look);
      say(`${format.toUpperCase()} exported successfully`);
    } catch (error) {
      console.error("Export failed", error);
      say(`${format.toUpperCase()} export failed. Please try again.`);
    } finally {
      setBusy(false);
    }
  }
  function restyle(part: keyof Look, change: Partial<TextLook>) {
    setLook((old) => ({ ...old, [part]: { ...old[part], ...change } }));
  }
  function open(view: string) {
    reveal(false);
    setMode(view);
  }
  const navigation = (
    <div className="navigation">
      <div className="step">
        <button
          aria-label="Previous slide"
          disabled={!i}
          onClick={() => go(i - 1)}
        >
          <ChevronLeft />
        </button>
        <span>
          Slide {count ? i + 1 : 0} <em>of</em> {count}
        </span>
        <button
          aria-label="Next slide"
          disabled={i >= count - 1}
          onClick={() => go(i + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      <button
        className="answer"
        role="switch"
        aria-checked={show}
        disabled={!q || q.answer < 0}
        onClick={() => reveal(!show)}
      >
        {q && q.answer < 0 ? "No answer key" : "Show answer"}
        <span className="switch" />
      </button>
    </div>
  );
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="brand">
            <span>
              <CodeXml />
            </span>
            PySlides
          </div>
          <div className="actions">
            <button
              className="guide"
              onClick={() => open("guide")}
              aria-label="Format guide"
            >
              <BookOpen />
              <b>Format guide</b>
            </button>
            <div className="divider" />
            <button
              className="outline"
              disabled={!q}
              onClick={() => open("present")}
            >
              <Play />
              Present
            </button>
            <button
              className="outline"
              disabled={!q || busy}
              onClick={() => download("pdf")}
              title="Download a zoom-friendly, high-quality PDF"
            >
              <FileText />
              {busy ? "Exporting…" : "Export PDF"}
            </button>
            <button
              className="primary"
              disabled={!q || busy}
              onClick={() => download("pptx")}
            >
              <Download />
              {busy ? "Exporting…" : "Export PPTX"}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="intro">
          <div>
            <h1>Python MCQ Slide Maker</h1>
            <p>Paste your MCQs in bulk and turn each question into a slide.</p>
          </div>
          {stored && (
            <small>
              <CloudCheck />
              Saved locally
            </small>
          )}
        </div>
        <div className="workspace">
          <section className="panel left">
            <div className="heading">
              <h2>
                <FileText />
                MCQ Input
              </h2>
              <button className="import" onClick={() => input.current?.click()}>
                <Upload />
                Import .txt
              </button>
              <input
                type="file"
                hidden
                accept=".txt,text/plain"
                ref={input}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file)
                    try {
                      setRaw(await file.text());
                      backup("");
                    } catch {
                      say("Could not read this file");
                    }
                }}
              />
            </div>
            <div className="edit">
              <textarea
                ref={editor}
                aria-label="Bulk MCQ input"
                placeholder={
                  "Paste your MCQs here…\n\n" + example.split("\n\n2.")[0]
                }
                spellCheck={false}
                value={raw}
                onChange={(e) => {
                  setRaw(e.target.value);
                  backup("");
                }}
              />
            </div>
            <div className="status">
              <span className={errors ? "warning" : ""}>
                {slides.length > 0 && <CheckCircle2 />}
                {slides.length} MCQ{slides.length === 1 ? "" : "s"} detected
                {errors ? ` · ${errors} incomplete` : ""}
              </span>
              {undo ? (
                <button
                  onClick={() => {
                    setRaw(undo);
                    backup("");
                  }}
                >
                  <Undo2 />
                  Undo
                </button>
              ) : (
                <button
                  disabled={!raw}
                  onClick={() => {
                    backup(raw);
                    setRaw("");
                    editor.current?.focus();
                  }}
                >
                  <Trash2 />
                  Clear
                </button>
              )}
            </div>
            <button
              className="primary generate"
              disabled={!raw.trim()}
              onClick={generate}
            >
              <Sparkles />
              Generate Slides
            </button>
          </section>
          <section className="panel right">
            <div className="heading">
              <h2>
                <Monitor />
                Slide Preview
              </h2>
              <div className="themes" ref={picker}>
                <button
                  className="outline"
                  onClick={() => toggle(!menu)}
                  aria-expanded={menu}
                  title={themes[theme].name}
                >
                  <i style={{ background: themes[theme].accent }} />
                  Theme
                  <ChevronDown />
                </button>
                {menu && (
                  <div className="gallery">
                    {styles.map(([style, label]) => (
                      <section key={style} aria-label={label}>
                        <h3>{label}</h3>
                        <div>
                          {themes.map(
                            (item, j) =>
                              item.style === style && (
                                <button
                                  key={item.name}
                                  aria-label={item.name}
                                  aria-pressed={j === theme}
                                  onClick={() => setTheme(j)}
                                >
                                  <Slide
                                    q={q ?? sample}
                                    i={i}
                                    t={j}
                                    look={look}
                                    small
                                  />
                                  <span>
                                    {item.name}
                                    {j === theme && <Check />}
                                  </span>
                                </button>
                              ),
                          )}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
              </div>
              <button
                aria-label="Expand preview"
                className="expand"
                onClick={() => open("expand")}
              >
                <Maximize />
              </button>
            </div>
            <div className="look">
              {(
                [
                  ["question", "Question"],
                  ["options", "Options"],
                ] as const
              ).map(([part, label]) => (
                <div key={part} role="group" aria-label={`${label} text`}>
                  <b>{label}</b>
                  <select
                    aria-label={`${label} font`}
                    value={look[part].font}
                    style={{ fontFamily: stackOf(look[part].font) }}
                    onChange={(e) =>
                      restyle(part, { font: e.target.value as FontId })
                    }
                  >
                    {fonts.map((font) => (
                      <option
                        key={font.id}
                        value={font.id}
                        style={{ fontFamily: stackOf(font.id) }}
                      >
                        {font.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="color"
                    aria-label={`${label} color`}
                    title={`${label} color`}
                    value={look[part].color || inkOf(themes[theme])}
                    onChange={(e) => restyle(part, { color: e.target.value })}
                  />
                  <button
                    aria-label={`Use theme color for ${label.toLowerCase()}`}
                    title="Use theme color"
                    disabled={!look[part].color}
                    onClick={() => restyle(part, { color: "" })}
                  >
                    <RotateCcw />
                  </button>
                </div>
              ))}
              {!hasBangla(deck) && (
                <p>These fonts apply to Bangla text. English text uses Inter.</p>
              )}
            </div>
            {slide}
            {navigation}
            <div ref={strip} className="strip">
              {list.map((item, j) => (
                <button
                  className={j === i ? "current" : ""}
                  key={j}
                  onClick={() => go(j)}
                  aria-label={"Slide " + (j + 1)}
                >
                  <Slide q={item} i={j} t={theme} look={look} small />
                  <span>{j + 1}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </main>
      {mode && (
        <div className={"overlay " + mode} onClick={() => setMode("")}>
          <div
            className="dialog"
            role="dialog"
            aria-modal
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close"
              aria-label="Close"
              onClick={() => setMode("")}
            >
              <X />
            </button>
            {expanded ? (
              <>
                {slide}
                {navigation}
              </>
            ) : (
              <>
                <h2>
                  <BookOpen />
                  Format guide
                </h2>
                <p>
                  Start each question on a new line. Put Python code below the
                  question, then list 2–8 choices, one per line. Label them A,
                  B, C, D or ক, খ, গ, ঘ, as A) or A.
                </p>
                <div className="samples">
                  <pre>{example.split("\n\n2.")[0]}</pre>
                  <pre lang="bn">{banglaExample}</pre>
                </div>
                <p>
                  Repeat for each MCQ. An optional Answer or উত্তর line enables
                  answer reveal and adds the key to PowerPoint speaker notes.
                </p>
                <p>
                  Select Generate Slides after editing to update the preview.
                  Export a PDF for crisp, zoom-friendly slides or a PPTX to
                  continue editing in presentation software.
                </p>
                <button
                  className="primary"
                  onClick={() => {
                    setMode("");
                    editor.current?.focus();
                  }}
                >
                  Got it
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </>
  );
}
