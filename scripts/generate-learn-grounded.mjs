#!/usr/bin/env node
/**
 * Generates saved Learn lessons grounded in the official SCERT textbook text
 * (Kerala Standard VI to VIII, current editions). The textbook text is only used
 * to pick topics, vocabulary and level: the lesson itself is original.
 * Lessons are written once and reused by every student.
 *
 * Needs only OPENAI_API_KEY (plain fetch, no packages). Works on files:
 *   OPENAI_API_KEY=... node scripts/generate-learn-grounded.mjs \
 *     --chapters grades-6-8-chapters.json --src-dir src --out-dir en [--grade 7] [--chapter slug] [--verify] [--force] [--concurrency 4]
 *
 *   --chapters  JSON with grades.<n>.chapters[] = { number, title, title_malayalam, part, topics[] }
 *   --src-dir   g<grade>_<slug>.en.txt (English textbook text) and g<grade>_<slug>.ml.txt (Malayalam textbook text, may be empty)
 *   --out-dir   receives kerala__<grade>__<slug>.json = { curriculum, grade, slug, title, titleMl, mlRef, content, model, verified, ... }
 *
 * Model: SOLVER_MODEL or gpt-5.4-mini. Reasoning effort "low" to write, "medium" to verify (never "minimal").
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf("--" + n); return i >= 0 ? args[i + 1] : undefined; };
const flag = (n) => args.includes("--" + n);
const chaptersFile = opt("chapters");
const srcDir = opt("src-dir");
const outDir = opt("out-dir");
const onlyGrade = opt("grade") ? Number(opt("grade")) : undefined;
const onlyChapter = opt("chapter");
const doVerify = flag("verify");
const force = flag("force");
const reverify = flag("reverify"); // run the verify pass again on lessons already in --out-dir
const concurrency = Math.max(1, Number(opt("concurrency") || 4));
const model = process.env.SOLVER_MODEL?.trim() || "gpt-5.4-mini";
const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) { console.error("Missing OPENAI_API_KEY."); process.exit(1); }
if (!chaptersFile || !srcDir || !outDir) { console.error("Need --chapters, --src-dir and --out-dir."); process.exit(1); }

const slugify = (title) => title.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const ROMAN = { 6: "VI", 7: "VII", 8: "VIII" };

const str = { type: "string" };
const obj = (props) => ({ type: "object", additionalProperties: false, required: Object.keys(props), properties: props });
const arr = (items) => ({ type: "array", items });
const schema = obj({
  overview: str,
  keyIdeas: arr(obj({ title: str, text: str })),
  formulas: arr(obj({ name: str, latex: str })),
  examples: arr(obj({ title: str, problem: str, steps: arr(str), answer: str })),
  practice: arr(obj({ question: str, answer: str, hint: str })),
  test: arr(obj({ question: str, options: arr(str), answerIndex: { type: "integer" }, explanation: str })),
});

const INSTRUCTIONS = [
  "You are an expert Kerala school mathematics teacher writing a short self-study lesson for the EasyMath Ai tutoring app.",
  "You get the chapter's topic list and an excerpt of the official SCERT Kerala textbook for this chapter. Use them to decide WHAT to teach, the vocabulary, the order of ideas and the level.",
  "Write ORIGINAL text in your own words. Never copy or closely paraphrase sentences, examples, numbers or exercises from the textbook excerpt. Make new examples and new questions.",
  "Stay at this grade's level and teach what this edition of the chapter teaches. Do not teach topics from later grades.",
  "Every example, practice question and test question must be fully self-contained: never refer to a figure, picture, table, activity or page of the book, and describe any diagram in words. Questions must not need drawing or measuring with instruments; use computation, reasoning and described shapes.",
  "Math formatting: write every mathematical expression in LaTeX wrapped in $...$ for inline math or $$...$$ for a display equation. Do not use \\( \\) or \\[ \\]. Every $ must have a matching closing $. Write money as Rs. or ₹, never with a dollar sign.",
  "In formulas[].latex give bare LaTeX without dollar signs.",
  "Content:",
  "- overview: 2-3 friendly sentences on what the chapter is about and why it matters.",
  "- keyIdeas: 4-6 items, each a short title and 1-3 sentences explaining one idea clearly.",
  "- formulas: the key formulas, rules or facts as LaTeX (0-8 items; use an empty list if the chapter has none).",
  "- examples: 4 worked examples of increasing difficulty. Each has a problem, 2-6 short steps that explain why each step is done, and the final answer.",
  "- practice: 5 short-answer questions with a single exact final answer (a number, expression or short phrase; write fractions as $\\frac{a}{b}$ or a/b consistently) and a one-line hint that does not give away the answer.",
  "- test: 5 multiple-choice questions, exactly 4 options each, answerIndex 0-3 for the correct option, and a one-sentence explanation. Vary the position of the correct option.",
  "Titles of key ideas and examples are short descriptive phrases with no numbering (no '1.' prefixes).",
  "Double-check every calculation and every answer. Accuracy matters more than variety.",
].join("\n");

const VERIFY_INSTRUCTIONS = [
  "You are a careful mathematics reviewer checking a saved school lesson (JSON) before students use it.",
  "Independently re-solve every worked example, every practice question and every test question yourself. Do not trust the given answers.",
  "Fix anything wrong: final answers, steps, answerIndex, options, explanations, hints and formulas. If a test question has no correct option or more than one, rewrite its options so exactly one is correct. If a practice question is ambiguous or has more than one acceptable answer, rewrite it so it has one exact answer. If a question refers to a figure, picture or table that is not described in the text, rewrite it so it is self-contained.",
  "Check that every $ opens and closes a math expression.",
  "Keep everything that is already correct unchanged. Keep the same JSON structure, the same LaTeX conventions ($...$ inline, $$...$$ display, bare LaTeX in formulas[].latex) and the same number of items.",
  "Keep the content original and at the stated grade level.",
].join("\n");

function validate(content) {
  const problems = [];
  if (!content.overview) problems.push("overview");
  if (content.keyIdeas.length < 3) problems.push("keyIdeas");
  if (content.examples.length < 3) problems.push("examples");
  if (content.practice.length < 3) problems.push("practice");
  if (content.test.length < 3) problems.push("test");
  content.test.forEach((q, i) => {
    if (q.options.length !== 4 || q.answerIndex < 0 || q.answerIndex > 3) problems.push("test[" + i + "]");
  });
  const texts = [];
  const walk = (v) => { if (typeof v === "string") texts.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => { if (k !== "latex") walk(x); }); };
  walk(content);
  texts.forEach((t) => { if ((t.replace(/\\\$/g, "").match(/\$/g) || []).length % 2) problems.push("unbalanced $: " + t.slice(0, 40)); });
  return problems;
}

const answerKey = (c) => JSON.stringify({ t: c.test.map((q) => [q.question, q.options, q.answerIndex]), p: c.practice.map((q) => [q.question, q.answer]), e: c.examples.map((q) => q.answer) });

let inputTokens = 0, outputTokens = 0;
async function callModel(instructions, input, effort) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const res = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
        body: JSON.stringify({ model, reasoning: { effort }, instructions, input, text: { format: { type: "json_schema", name: "lesson", schema, strict: true } } }),
      });
      if (res.status === 429 || res.status >= 500) {
        const body = await res.text();
        if (/insufficient_quota|no credits/i.test(body)) throw Object.assign(new Error("OpenAI credits exhausted"), { fatal: true });
        throw new Error("HTTP " + res.status);
      }
      if (!res.ok) throw Object.assign(new Error("HTTP " + res.status + " " + (await res.text()).slice(0, 200)), { fatal: res.status === 401 });
      const data = await res.json();
      inputTokens += data.usage?.input_tokens || 0;
      outputTokens += data.usage?.output_tokens || 0;
      return JSON.parse(data.output_text ?? data.output.flatMap((o) => o.content || []).map((c) => c.text || "").join(""));
    } catch (error) {
      if (error.fatal || attempt === 4) throw error;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

const chapterData = JSON.parse(fs.readFileSync(chaptersFile, "utf8")).grades;
const jobs = [];
for (const [g, v] of Object.entries(chapterData)) {
  const grade = Number(g);
  if (onlyGrade && grade !== onlyGrade) continue;
  for (const c of v.chapters) {
    const slug = slugify(c.title);
    if (onlyChapter && slug !== onlyChapter) continue;
    jobs.push({ grade, slug, chapter: c, all: v.chapters, edition: v.edition_years?.part1 });
  }
}
fs.mkdirSync(outDir, { recursive: true });
const outFile = (j) => path.join(outDir, "kerala__" + j.grade + "__" + j.slug + ".json");
const todo = reverify ? jobs.filter((j) => fs.existsSync(outFile(j))) : jobs.filter((j) => force || !fs.existsSync(outFile(j)));
console.log("Chapters: " + jobs.length + ", to generate: " + todo.length + ", model: " + model + ", verify: " + doVerify);

async function run(job) {
  const base = "g" + job.grade + "_" + job.slug;
  const en = fs.readFileSync(path.join(srcDir, base + ".en.txt"), "utf8");
  const mlRaw = fs.existsSync(path.join(srcDir, base + ".ml.txt")) ? fs.readFileSync(path.join(srcDir, base + ".ml.txt"), "utf8") : "";
  const excerpt = en.replace(/\s+\n/g, "\n").slice(0, 14000);
  const input = [
    "Curriculum: Kerala State (SCERT)",
    "Textbook: SCERT Kerala Mathematics, Standard " + ROMAN[job.grade] + " (" + job.edition + " edition)",
    "Grade: " + job.grade,
    "Chapter " + job.chapter.number + " (Part " + job.chapter.part + "): " + job.chapter.title,
    "Topics in this chapter: " + job.chapter.topics.join("; "),
    "Other chapters in this book (for context, do not cover them): " + job.all.filter((c) => c.number !== job.chapter.number).map((c) => c.title).join("; "),
    "",
    "Textbook excerpt (use it only for topics, vocabulary and level; do not copy it):",
    excerpt,
  ].join("\n");
  let content = null;
  const previous = reverify ? JSON.parse(fs.readFileSync(outFile(job), "utf8")) : null;
  if (previous) content = previous.content;
  for (let attempt = 1; attempt <= 3 && !content; attempt += 1) {
    const c = await callModel(INSTRUCTIONS, input, "low");
    const problems = validate(c);
    if (!problems.length) content = c; else console.warn("  retry " + attempt + " " + base + ": " + problems.slice(0, 3).join("; "));
  }
  if (!content) throw new Error("no valid lesson after 3 attempts");
  let verified = false, changed = false, note = "";
  if (doVerify) {
    const vin = ["Curriculum: Kerala State (SCERT)", "Textbook: SCERT Kerala Mathematics, Standard " + ROMAN[job.grade], "Grade: " + job.grade, "Chapter " + job.chapter.number + ": " + job.chapter.title, "Lesson JSON:", JSON.stringify(content)].join("\n");
    for (let attempt = 1; attempt <= 3 && !verified; attempt += 1) {
      const fixed = await callModel(VERIFY_INSTRUCTIONS, vin, "medium");
      const problems = validate(fixed);
      if (!problems.length) { changed = answerKey(fixed) !== answerKey(content); content = fixed; verified = true; }
      else note = "verify rejected: " + problems.slice(0, 2).join("; ");
    }
  }
  const mlRef = mlRaw.slice(0, 3500);
  if (previous) changed = changed || previous.answersChangedByVerify;
  fs.writeFileSync(path.join(outDir, "kerala__" + job.grade + "__" + job.slug + ".json"), JSON.stringify({ curriculum: "kerala", grade: job.grade, slug: job.slug, title: job.chapter.title, titleMl: job.chapter.title_malayalam, mlRef, content, model, verified, answersChangedByVerify: changed }));
  return { verified, changed, note };
}

let done = 0, failed = 0, fixedCount = 0;
const queue = [...todo];
async function worker() {
  while (queue.length) {
    const job = queue.shift();
    const label = job.grade + " " + job.slug;
    try {
      const r = await run(job);
      done += 1; if (r.changed) fixedCount += 1;
      console.log("ok   " + label + " (" + done + "/" + todo.length + ") " + (doVerify ? (r.verified ? "verified" + (r.changed ? " [answers fixed]" : "") : "NOT verified " + r.note) : ""));
    } catch (error) {
      failed += 1;
      console.error("FAIL " + label + ": " + (error?.message || error));
      if (error?.fatal) queue.length = 0;
    }
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
console.log("Done: " + done + " saved, " + failed + " failed, " + fixedCount + " with answers fixed by verify. Tokens: input " + inputTokens + ", output " + outputTokens);
