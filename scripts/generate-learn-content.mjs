#!/usr/bin/env node
/**
 * Pre-generates the saved Learn lessons (one per chapter) into Supabase
 * table public.learn_chapters. Lessons are written once and reused by every
 * student; nothing is generated per student.
 *
 * Usage (from the repo root, Node 23+):
 *   node --env-file=.env.local scripts/generate-learn-content.mjs [options]
 *
 * Options:
 *   --curriculum cbse|kerala   only this curriculum (default: all)
 *   --grade 10                 only this grade
 *   --chapter real-numbers     only this chapter slug
 *   --force                    regenerate chapters that already exist
 *   --concurrency 4            parallel requests (default 4)
 *   --dry-run                  list what would be generated
 *   --verify                   second pass: independently re-solve and fix every
 *                              example, practice and test answer (reasoning "medium")
 *
 * Needs OPENAI_API_KEY, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.
 * Model: SOLVER_MODEL or gpt-5.4-mini (reasoning effort "low").
 */
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { CURRICULA } from "../lib/syllabus.ts";
import { TOPIC_HINTS } from "./learn-topic-hints.mjs";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (name) => args.includes("--" + name);

const onlyCurriculum = opt("curriculum");
const onlyGrade = opt("grade") ? Number(opt("grade")) : undefined;
const onlyChapter = opt("chapter");
const force = flag("force");
const dryRun = flag("dry-run");
const verifyMode = flag("verify");
const concurrency = Math.max(1, Number(opt("concurrency") || 4));
const model = process.env.SOLVER_MODEL?.trim() || "gpt-5.4-mini";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !secret || !process.env.OPENAI_API_KEY) {
  console.error("Missing OPENAI_API_KEY, NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
  process.exit(1);
}

const supabase = createClient(url, secret, { auth: { persistSession: false } });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const str = { type: "string" };
const schema = {
  type: "object",
  additionalProperties: false,
  required: ["overview", "keyIdeas", "formulas", "examples", "practice", "test"],
  properties: {
    overview: str,
    keyIdeas: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["title", "text"], properties: { title: str, text: str } },
    },
    formulas: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["name", "latex"], properties: { name: str, latex: str } },
    },
    examples: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "problem", "steps", "answer"],
        properties: { title: str, problem: str, steps: { type: "array", items: str }, answer: str },
      },
    },
    practice: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["question", "answer", "hint"], properties: { question: str, answer: str, hint: str } },
    },
    test: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "options", "answerIndex", "explanation"],
        properties: { question: str, options: { type: "array", items: str }, answerIndex: { type: "integer" }, explanation: str },
      },
    },
  },
};

const INSTRUCTIONS = [
  "You are an expert Indian school mathematics teacher writing a short self-study lesson for the EasyMath Ai tutoring app.",
  "Write ORIGINAL text in your own words. Never copy or closely paraphrase sentences, examples or exercises from NCERT, SCERT or any textbook.",
  "Cover the core ideas a student must learn for the named chapter in the named textbook and grade, matching what that chapter teaches. Stay at that grade's level.",
  "Math formatting: write every mathematical expression in LaTeX wrapped in $...$ for inline math or $$...$$ for a display equation. Do not use \\( \\) or \\[ \\]. Write money as Rs. or ₹, never with a dollar sign.",
  "In formulas[].latex give bare LaTeX without dollar signs.",
  "Content:",
  "- overview: 2-3 friendly sentences on what the chapter is about and why it matters.",
  "- keyIdeas: 4-6 items, each a short title and 1-3 sentences explaining one idea clearly.",
  "- formulas: the key formulas, rules or facts as LaTeX (0-8 items; use an empty list if the chapter has none).",
  "- examples: 4 worked examples of increasing difficulty. Each has a problem, 2-6 short steps that explain why each step is done, and the final answer.",
  "- practice: 5 short-answer questions with a single exact final answer (a number, expression or short phrase) and a one-line hint that does not give away the answer.",
  "- test: 5 multiple-choice questions, exactly 4 options each, answerIndex 0-3 for the correct option, and a one-sentence explanation. Vary the position of the correct option.",
  "When topic hints are given, teach exactly those topics for this edition and nothing the hints say was removed. Without hints, cover the standard topics the chapter title points to at this grade.",
  "Double-check every calculation and every answer. Accuracy matters more than variety.",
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
  return problems;
}

const VERIFY_INSTRUCTIONS = [
  "You are a careful mathematics reviewer checking a saved school lesson (JSON) before students use it.",
  "Independently re-solve every worked example, every practice question and every test question yourself. Do not trust the given answers.",
  "Fix anything wrong: final answers, steps, answerIndex, options, explanations, hints and formulas. If a test question has no correct option or more than one, rewrite its options so exactly one is correct. If a practice question is ambiguous or has more than one acceptable answer, rewrite it so it has one exact answer.",
  "Keep everything that is already correct unchanged. Keep the same JSON structure, the same LaTeX conventions ($...$ inline, $...$ display, bare LaTeX in formulas[].latex) and the same number of items.",
  "Keep the content original (never copy textbook text) and at the stated grade level.",
].join("\n");

function answerKey(content) {
  return JSON.stringify({
    t: content.test.map((q) => [q.question, q.options, q.answerIndex]),
    p: content.practice.map((q) => [q.question, q.answer]),
    e: content.examples.map((q) => q.answer),
  });
}

async function verify(curriculum, grade, chapter, content) {
  const input = [
    "Curriculum: " + curriculum.name,
    "Textbook: " + grade.book,
    "Grade: " + grade.grade,
    "Chapter " + chapter.number + ": " + chapter.title,
    "Lesson JSON:",
    JSON.stringify(content),
  ].join("\n");
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await openai.responses.create({
        model,
        reasoning: { effort: "medium" },
        instructions: VERIFY_INSTRUCTIONS,
        input,
        text: { format: { type: "json_schema", name: "lesson", schema, strict: true } },
      });
      inputTokens += response.usage?.input_tokens || 0;
      outputTokens += response.usage?.output_tokens || 0;
      const fixed = JSON.parse(response.output_text);
      const problems = validate(fixed);
      if (problems.length) throw new Error("invalid: " + problems.join(", "));
      return { content: fixed, changed: answerKey(fixed) !== answerKey(content) };
    } catch (error) {
      console.warn("  retry " + attempt + " " + chapter.slug + ": " + (error?.message || error));
      if (attempt === 3) throw error;
    }
  }
}

let inputTokens = 0;
let outputTokens = 0;

async function generate(curriculum, grade, chapter) {
  const input = [
    "Curriculum: " + curriculum.name,
    "Textbook: " + grade.book,
    "Grade: " + grade.grade,
    "Chapter " + chapter.number + (chapter.part ? " (" + chapter.part + ")" : "") + ": " + chapter.title,
    "Topic hints from the official table of contents: " + (TOPIC_HINTS[curriculum.id + ":" + grade.grade + ":" + chapter.slug] || "(none)"),
    "Other chapters in this book (for context, do not cover them): " +
      grade.chapters.filter((c) => c.slug !== chapter.slug).map((c) => c.title).join("; "),
  ].join("\n");

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await openai.responses.create({
        model,
        reasoning: { effort: "low" },
        instructions: INSTRUCTIONS,
        input,
        text: { format: { type: "json_schema", name: "lesson", schema, strict: true } },
      });
      inputTokens += response.usage?.input_tokens || 0;
      outputTokens += response.usage?.output_tokens || 0;
      const content = JSON.parse(response.output_text);
      const problems = validate(content);
      if (problems.length) throw new Error("invalid: " + problems.join(", "));
      return content;
    } catch (error) {
      console.warn("  retry " + attempt + " " + chapter.slug + ": " + (error?.message || error));
      if (attempt === 3) throw error;
    }
  }
}

const jobs = [];
for (const curriculum of CURRICULA) {
  if (onlyCurriculum && curriculum.id !== onlyCurriculum) continue;
  for (const grade of curriculum.grades) {
    if (onlyGrade && grade.grade !== onlyGrade) continue;
    if (grade.contentFrom || grade.pending) continue;
    for (const chapter of grade.chapters) {
      if (onlyChapter && chapter.slug !== onlyChapter) continue;
      jobs.push({ curriculum, grade, chapter });
    }
  }
}

const { data: existing, error: existingError } = await supabase
  .from("learn_chapters")
  .select("curriculum, grade, chapter_slug, model, content");
if (existingError) {
  console.error("Could not read learn_chapters:", existingError.message);
  process.exit(1);
}
const rowsByKey = new Map((existing || []).map((r) => [r.curriculum + ":" + r.grade + ":" + r.chapter_slug, r]));
const have = new Set(rowsByKey.keys());
const keyOf = (j) => j.curriculum.id + ":" + j.grade.grade + ":" + j.chapter.slug;
const todo = verifyMode
  ? jobs.filter((j) => have.has(keyOf(j)) && (force || !String(rowsByKey.get(keyOf(j)).model || "").endsWith("+verified")))
  : jobs.filter((j) => force || !have.has(keyOf(j)));
let changedCount = 0;

console.log("Chapters selected: " + jobs.length + ", to generate: " + todo.length + ", model: " + model);
if (dryRun) {
  for (const j of todo) console.log("  " + j.curriculum.id + " " + j.grade.grade + " " + j.chapter.slug);
  process.exit(0);
}

let done = 0;
let failed = 0;
const queue = [...todo];
async function worker() {
  while (queue.length) {
    const job = queue.shift();
    const label = job.curriculum.id + " " + job.grade.grade + " " + job.chapter.slug;
    try {
      let content;
      let note = "";
      if (verifyMode) {
        const result = await verify(job.curriculum, job.grade, job.chapter, rowsByKey.get(keyOf(job)).content);
        content = result.content;
        if (result.changed) {
          changedCount += 1;
          note = " [answers fixed]";
        }
      } else {
        content = await generate(job.curriculum, job.grade, job.chapter);
      }
      const { error } = await supabase.from("learn_chapters").upsert({
        curriculum: job.curriculum.id,
        grade: job.grade.grade,
        chapter_slug: job.chapter.slug,
        title: job.chapter.title,
        content,
        model: verifyMode ? model + "+verified" : model,
        generated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      done += 1;
      console.log("ok   " + label + " (" + done + "/" + todo.length + ")" + note);
    } catch (error) {
      failed += 1;
      console.error("FAIL " + label + ": " + (error?.message || error));
    }
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
console.log("Done: " + done + " saved, " + failed + " failed" + (verifyMode ? ", " + changedCount + " with fixed answers" : "") + ". Tokens: input " + inputTokens + ", output " + outputTokens);
