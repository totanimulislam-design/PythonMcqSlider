import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Play,
  Plus,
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
  Eye,
  EyeOff,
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
import { append, banglaExample, example, parse, type Quiz } from "./quiz";
import { draw, exportDeck, fontsReady } from "./render";
import { inkOf, styles, themes } from "./themes";
import { exportPdf } from "./pdf";
import Atmosphere from "./Atmosphere";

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
const plural = (n: number) => `${n} slide${n === 1 ? "" : "s"}`;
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
    [showAll, setShowAll] = useState(false),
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
    count = list.length,
    // Slides that have an answer key; Reveal-all only applies to these.
    answerCount = list.filter((s) => s.answer >= 0).length;
  // The main slide shows its answer when either its own switch or
  // Reveal-all is on.
  const shown = showAll || show;
  const slide = <Slide q={q} i={i} t={theme} look={look} show={shown} />;
  const present = mode === "present",
    expanded = present || mode === "expand";
  function go(j: number) {
    index(Math.max(0, Math.min(j, count - 1)));
    // Reveal-all stays on while moving between slides; the single-slide
    // reveal resets, as before.
    if (!showAll) reveal(false);
  }
  function toggleAll() {
    if (showAll) {
      setShowAll(false);
      reveal(false);
      say("All answers hidden");
    } else {
      setShowAll(true);
      say(
        answerCount === 1
          ? "Answer revealed on all slides"
          : `${answerCount} answers revealed on all slides`,
      );
    }
  }
  function toggleCurrent() {
    // With Reveal-all on, the current-slide switch turns everything off.
    if (showAll) {
      setShowAll(false);
      reveal(false);
    } else reveal(!show);
  }
  function readable() {
    if (slides.length && !errors) return true;
    say("Check the format: each question needs at least two choices.");
    return false;
  }
  function showPreview() {
    if (window.innerWidth <= 820)
      strip.current?.parentElement?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
  }
  function generate() {
    if (!readable()) return;
    setDeck(raw);
    // A newly generated deck starts with every answer hidden.
    setShowAll(false);
    reveal(false);
    go(0);
    showPreview();
    say(`${plural(slides.length)} generated`);
  }
  function add() {
    if (raw.trim() && !readable()) return;
    const next = append(deck, raw);
    if (next.added < 0) {
      say("Could not add these. Number each question (1. 2. 3.) and try again.");
      return;
    }
    if (!next.added) {
      say("No new questions yet. Paste them in the box, then add them.");
      editor.current?.focus();
      return;
    }
    // The editor gets the whole deck, so generating again keeps every slide.
    setDeck(next.deck);
    setRaw(next.deck);
    backup("");
    index(count);
    // Added slides start hidden, even if Reveal-all was on.
    setShowAll(false);
    reveal(false);
    showPreview();
    say(
      `${plural(next.added)} added` +
        (next.skipped ? ` · ${next.skipped} already in the deck` : ""),
    );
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
        toggleCurrent();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function download(format: "pdf" | "pptx") {
    setBusy(true);
    try {
      // The PDF shows the same answers as the preview.
      if (format === "pdf")
        await exportPdf(list, theme, look, (j) => showAll || (show && j === i));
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
    // Keep Reveal-all: Present/Expand starts with every answer shown if
    // that is on; the single-slide reveal still resets, as before.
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
      <div className="answer-actions">
        <button
          className="all-answer"
          aria-pressed={showAll}
          disabled={!answerCount}
          onClick={toggleAll}
          title={
            showAll
              ? "Hide the answers on every slide"
              : "Show the correct answer on every slide, thumbnails included"
          }
        >
          {showAll ? <EyeOff /> : <Eye />}
          {showAll ? "Hide all answers" : "Reveal all answers"}
          {!showAll && answerCount > 0 && (
            <span className="all-count">({answerCount})</span>
          )}
        </button>
        <button
          className="answer"
          role="switch"
          aria-checked={shown}
          disabled={!q || q.answer < 0}
          onClick={toggleCurrent}
          title={
            showAll
              ? "All answers are shown — click to hide them"
              : "Show the answer on this slide only"
          }
        >
          {q && q.answer < 0 ? "No answer key" : "Show answer"}
          <span className="switch" />
        </button>
      </div>
    </div>
  );
  return (
    <>
      <Atmosphere />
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
            <div className="build">
              <button
                className="primary"
                disabled={!raw.trim()}
                onClick={generate}
                title="Make a new set of slides from this text"
              >
                <Sparkles />
                Generate Slides
              </button>
              {count > 0 && (
                <button
                  className="outline"
                  onClick={add}
                  title="Keep the current slides and add new questions after them"
                >
                  <Plus />
                  Add to Slides
                </button>
              )}
            </div>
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
                  className={
                    (j === i ? "current " : "") +
                    (showAll && item.answer >= 0 ? "revealed" : "")
                  }
                  key={j}
                  onClick={() => go(j)}
                  aria-label={
                    "Slide " +
                    (j + 1) +
                    (showAll && item.answer >= 0 ? " (answer shown)" : "")
                  }
                >
                  <Slide q={item} i={j} t={theme} look={look} small show={showAll} />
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
                  Select Reveal all answers to show the key on every slide at
                  once — thumbnails included — or Show answer to reveal only
                  the current slide.
                </p>
                <p>
                  Select Generate Slides after editing to update the preview.
                  To add questions later, clear the box or go to the end of it,
                  paste the new ones and select Add to Slides. Your current
                  slides stay, and questions they already have are skipped.
                </p>
                <p>
                  Export a PDF for crisp, zoom-friendly slides or a PPTX to
                  continue editing in presentation software. The PDF includes
                  the answers you have revealed.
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
