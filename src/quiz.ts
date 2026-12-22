export const example = `1. What is the output of this code?
print(2 ** 3)

A) 6
B) 8
C) 9
D) 5
Answer: B

2. Which of these is a mutable data type in Python?

A) Tuple
B) String
C) List
D) Integer
Answer: C

3. What is the output of this code?
print(len("Python"))

A) 5
B) 6
C) 7
D) Error
Answer: B

4. Which keyword is used to define a function in Python?

A) func
B) define
C) function
D) def
Answer: D

5. What is the output of this code?
print(10 // 3)

A) 3
B) 3.33
C) 4
D) 1
Answer: A`;
export const banglaExample = `১. নিচের কোডের আউটপুট কী?
print(2 ** 3)

ক) ৬
খ) ৮
গ) ৯
ঘ) ৫
উত্তর: খ`;
export type Quiz = {
  title: string;
  code: string;
  options: string[];
  answer: number;
  labels: string;
  /** The input lines this question was read from. */
  source: string;
};
const letters = "ABCDEFGH";
const banglaLetters = "কখগঘঙচছজ";
const labelIndex = (letter: string) =>
  Math.max(
    letters.indexOf(letter.toUpperCase()),
    banglaLetters.indexOf(letter),
  );
const toNumber = (digits: string) =>
  Number(
    digits.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - "০".charCodeAt(0))),
  );
// Bangla needs a separator or a lone option letter after the word, so that
// questions such as "উত্তর মেরু কোথায়?" are not read as an answer line.
const answerLine = [
  /^(?:correct\s*)?(?:answer|ans|key|option)(?:\s*(?:is|option))?\s*[:.=-]?\s*\(?(.+)$/i,
  /^(?:সঠিক\s*)?(?:উত্তর|উ)(?:\s*[:ঃ.=\-–।]+\s*|\s+(?=\(?[a-hকখগঘঙচছজ](?![\p{L}\p{M}])))\(?(.+)$/iu,
];
const choiceLine =
  /^\(?([a-hকখগঘঙচছজ])\s*(?:[)।ঃ]|[.:\-](?![a-z_]\w*\())\s*(.*)$/i;
const questionLine =
  /^(?:(?:question|q|প্রশ্ন)\s*\.?\s*(?:নং\s*)?)?([\d০-৯]+)\s*[).:\-।ঃ]\s*(.*)$/i;
const answerLabel = /^[a-hকখগঘঙচছজ](?![\p{L}\p{M}\p{N}_])/iu;
const normal = (s: string) => s.trim().normalize("NFC").toLowerCase();
export function parse(text: string) {
  const slides: Quiz[] = [];
  let lines: string[] = [],
    source: string[] = [],
    options: string[] = [],
    answer = -1,
    labels = letters,
    numbered = false,
    fence = false,
    errors = 0;
  function finish() {
    if (!lines.length && !options.length) return;
    let title = lines.shift() || "";
    if (
      !title ||
      options.length < 2 ||
      options.length > 8 ||
      options.some((o) => !o.trim())
    )
      errors++;
    else
      slides.push({
        title,
        code: lines.join("\n").replace(/^\n+/, "").trimEnd(),
        options,
        answer: answer < options.length ? answer : -1,
        labels,
        source: source.join("\n").trim(),
      });
    lines = [];
    source = [];
    options = [];
    answer = -1;
    labels = letters;
    numbered = false;
  }
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const s = raw.trim();
    if (s.startsWith("```")) {
      fence = !fence;
      source.push(raw);
      continue;
    }
    if (fence) {
      lines.push(raw);
      source.push(raw);
      continue;
    }
    if (!s || /^-{3,}$/.test(s)) {
      // After a rule, a number starts a new question, not another choice.
      if (s && options.length) numbered = false;
      if (source.length) source.push(raw);
      continue;
    }
    const key = s.match(answerLine[0]) ?? s.match(answerLine[1]);
    const choice = s.match(choiceLine);
    const q = s.match(questionLine);
    if (key && options.length) {
      source.push(raw);
      const val = key[1].trim();
      answer = answerLabel.test(val)
        ? labelIndex(val[0])
        : options.findIndex((o) => normal(o) === normal(val));
      finish();
    } else if (
      choice &&
      (lines.length || options.length) &&
      labelIndex(choice[1]) === options.length
    ) {
      if (!options.length && banglaLetters.includes(choice[1]))
        labels = banglaLetters;
      options.push(choice[2]);
      source.push(raw);
    } else if (
      q &&
      lines.length &&
      toNumber(q[1]) === options.length + 1 &&
      (numbered || !options.length) &&
      /^[\d০-৯]/.test(s)
    ) {
      if (!options.length) {
        numbered = true;
        if (/[০-৯]/.test(q[1])) labels = banglaLetters;
      }
      options.push(q[2]);
      source.push(raw);
    } else if (options.length || (q && !lines.length)) {
      finish();
      lines.push(q ? q[2] : s);
      source.push(raw);
    } else {
      lines.push(lines.length ? raw : s);
      source.push(raw);
    }
  }
  finish();
  return { slides, errors };
}

const same = (a: Quiz, b: Quiz) =>
  a.title === b.title &&
  a.code === b.code &&
  a.options.join("\n") === b.options.join("\n");

/**
 * Adds the questions in `text` to the end of `deck`, leaving out any the deck
 * already has. `added` is -1 when the joined text would not read back as the
 * same questions, in which case the deck must be left alone.
 */
export function append(deck: string, text: string) {
  const old = parse(deck).slides;
  const incoming = parse(text).slides;
  const fresh = incoming.filter((q) => !old.some((o) => same(o, q)));
  const skipped = incoming.length - fresh.length;
  if (!fresh.length) return { deck, added: 0, skipped };
  const joined = [deck.trim(), fresh.map((q) => q.source).join("\n\n")]
    .filter(Boolean)
    .join("\n\n---\n\n");
  const expected = [...old, ...fresh];
  const result = parse(joined);
  const intact =
    !result.errors &&
    result.slides.length === expected.length &&
    result.slides.every(
      (q, i) => same(q, expected[i]) && q.answer === expected[i].answer,
    );
  return intact
    ? { deck: joined, added: fresh.length, skipped }
    : { deck, added: -1, skipped };
}
