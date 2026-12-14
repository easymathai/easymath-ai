#!/usr/bin/env node
/**
 * Translates saved English Learn lessons into Malayalam (Kerala SCERT
 * Malayalam-medium style) and checks that numbers, LaTeX, formulas and answers
 * still match the English version. Lessons are translated once and stored in
 * learn_chapters.content_ml; nothing is translated per student.
 *
 * Needs only OPENAI_API_KEY in the environment (plain fetch, no packages).
 *
 * File mode (no database secrets needed):
 *   OPENAI_API_KEY=... node scripts/translate-learn-malayalam.mjs --in-dir en --out-dir ml
 *     in-dir holds files kerala__<grade>__<slug>.json = { curriculum, grade, slug, title, content }
 *     out-dir receives the same names = { ..., titleMl, contentMl, model, checks }
 *
 * Supabase mode (reads English lessons and saves Malayalam):
 *   node --env-file=.env.local scripts/translate-learn-malayalam.mjs --save
 *     needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY
 *
 * Options: --grade 9|10  --chapter <slug>  --concurrency 4  --force  --no-verify
 * Model: SOLVER_MODEL or gpt-5.4-mini. Reasoning effort is "low" for the
 * translation and "medium" for the verify pass (never "minimal").
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf("--" + n); return i >= 0 ? args[i + 1] : undefined; };
const flag = (n) => args.includes("--" + n);
const inDir = opt("in-dir");
const outDir = opt("out-dir");
const save = flag("save");
const onlyGrade = opt("grade") ? Number(opt("grade")) : undefined;
const onlyChapter = opt("chapter");
const concurrency = Math.max(1, Number(opt("concurrency") || 4));
const force = flag("force");
const doVerify = !flag("no-verify");
const model = process.env.SOLVER_MODEL?.trim() || "gpt-5.4-mini";
const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey) { console.error("Missing OPENAI_API_KEY."); process.exit(1); }
if (!save && !(inDir && outDir)) { console.error("Use --in-dir and --out-dir, or --save."); process.exit(1); }

const str = { type: "string" };
const obj = (props) => ({ type: "object", additionalProperties: false, required: Object.keys(props), properties: props });
const arr = (items) => ({ type: "array", items });
const schema = obj({
  title: str,
  overview: str,
  keyIdeas: arr(obj({ title: str, text: str })),
  formulas: arr(obj({ name: str, latex: str })),
  examples: arr(obj({ title: str, problem: str, steps: arr(str), answer: str })),
  practice: arr(obj({ question: str, answer: str, hint: str })),
  test: arr(obj({ question: str, options: arr(str), answerIndex: { type: "integer" }, explanation: str })),
});

const TRANSLATE = [
  "You translate a school mathematics lesson (JSON) from English into Malayalam for students of Kerala State (SCERT) Malayalam-medium schools, Standard VI to X (the Standard is given with the lesson).",
  "Write natural, clear Kerala Malayalam as a good maths teacher would speak it. Do NOT translate word by word.",
  "Use the maths terminology of the SCERT Kerala Malayalam-medium textbooks (for example: arithmetic sequence = സമാന്തരശ്രേണി, common difference = പൊതുവ്യത്യാസം, circle = വൃത്തം, tangent = സ്പർശരേഖ, polynomial = ബഹുപദം, equation = സമവാക്യം, probability = സാധ്യത, trigonometry = ത്രികോണമിതി, coordinates = സൂചകസംഖ്യകൾ, statistics = സ്ഥിതിവിവരക്കണക്ക്, triangle = ത്രികോണം, parallel lines = സമാന്തരവരകൾ, solid = ഘനരൂപം, right triangle = മട്ടത്രികോണം, right angle = മട്ടകോൺ, acute angle = ന്യൂനകോൺ, hypotenuse = കർണം, radius = ആരം, diameter = വ്യാസം, chord = ഞാൺ, arc = ചാപം, perimeter = ചുറ്റളവ്, area = പരപ്പളവ്, volume = ഘനഫലം, mean = ശരാശരി, median = മധ്യമം, frequency = ആവൃത്തി, sequence = ശ്രേണി, ratio = അംശബന്ധം, similar = സദൃശം, algebra = ബീജഗണിതം, geometry = ജ്യാമിതി). Where unsure, use the standard Kerala textbook wording, not Sanskritised or literary words.",
  "Keep EXACTLY unchanged: every number and digit (use ordinary digits 0-9, not Malayalam numerals), every math expression written in LaTeX between $...$ or $$...$$, and the content of formulas[].latex. You may translate words inside \\text{...} but keep everything else in the math the same.",
  "Do not change the meaning, the order, the number of items, or any answer. Keep answerIndex and the order of the options identical to the English. Questions, steps and explanations must still be mathematically correct and say the same thing as the English.",
  "title: if the input gives a Malayalam title from the SCERT Malayalam textbook, use exactly that; otherwise the chapter title in Malayalam as used in the SCERT Malayalam textbook if you know it, or a natural Malayalam title.",
  "If a Malayalam textbook excerpt is given, use it to choose the same maths terms and phrasing the SCERT Malayalam textbook uses (the excerpt may contain small text-extraction glitches such as repeated letters; use it only for terminology and style, never copy sentences).",
  "For short answers such as Yes/No or a word, translate them naturally (for example അതെ / അല്ല). Keep units like cm as in the English unless the Malayalam textbook normally writes them differently.",
  "Return JSON in exactly the same structure as the input plus the title field.",
].join("\n");

const ROMAN = { 6: "VI", 7: "VII", 8: "VIII", 9: "IX", 10: "X" };
const VERIFY = [
  "You are a careful reviewer who is expert in both Malayalam and school mathematics (Kerala SCERT Std VI to X).",
  "You get an English lesson and its Malayalam translation (JSON). Check the Malayalam against the English item by item:",
  "- every number, every LaTeX expression, every formula and every answer must match the English and be mathematically correct;",
  "- answerIndex and option order must match the English, and the marked option must really be the correct one;",
  "- the Malayalam must be natural Kerala Malayalam that uses the maths terms of the SCERT Malayalam-medium textbooks, with no mistranslation, no leftover English sentences and no awkward word-by-word phrasing.",
  "Fix every problem you find and return the full corrected Malayalam lesson in the same JSON structure (including title). Keep everything that is already good unchanged. Do not change numbers or LaTeX unless the English lesson itself requires it.",
].join("\n");

let inputTokens = 0, outputTokens = 0;
async function callModel(instructions, input, effort, useSchema = schema, schemaName = "lesson_ml") {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const res = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
        body: JSON.stringify({
          model,
          reasoning: { effort },
          instructions,
          input,
          text: { format: { type: "json_schema", name: schemaName, schema: useSchema, strict: true } },
        }),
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
      const text = data.output_text ?? data.output?.flatMap((o) => o.content || []).map((c) => c.text || "").join("");
      return JSON.parse(text);
    } catch (error) {
      if (error.fatal || attempt === 4) throw error;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

function fieldPaths(c) {
  const p = [];
  p.push(["overview", c.overview]);
  c.keyIdeas.forEach((x, i) => { p.push(["keyIdeas." + i + ".title", x.title]); p.push(["keyIdeas." + i + ".text", x.text]); });
  c.examples.forEach((x, i) => {
    p.push(["examples." + i + ".title", x.title]); p.push(["examples." + i + ".problem", x.problem]); p.push(["examples." + i + ".answer", x.answer]);
    x.steps.forEach((s, j) => p.push(["examples." + i + ".steps." + j, s]));
  });
  c.practice.forEach((x, i) => { p.push(["practice." + i + ".question", x.question]); p.push(["practice." + i + ".answer", x.answer]); p.push(["practice." + i + ".hint", x.hint]); });
  c.test.forEach((x, i) => {
    p.push(["test." + i + ".question", x.question]); p.push(["test." + i + ".explanation", x.explanation]);
    x.options.forEach((o, j) => p.push(["test." + i + ".options." + j, o]));
  });
  return p;
}

function mathSegments(text) {
  const found = String(text).match(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g) || [];
  return found.map((m) => m.replace(/\\text\{[^{}]*\}/g, "\\text{}").replace(/\s+/g, "")).sort();
}

function digitsOk(enText, mlText) {
  const take = (t) => String(t).replace(/\$[^$]*\$/g, "").match(/\d+/g) || [];
  const have = take(mlText);
  return take(enText).every((d) => { const i = have.indexOf(d); if (i < 0) return false; have.splice(i, 1); return true; });
}
const fieldOk = (enText, mlText) => typeof mlText === "string" && mathSegments(enText).join("|") === mathSegments(mlText).join("|") && digitsOk(enText, mlText);
const getPath = (o, p) => p.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) { const ks = p.split("."); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; }
const structureOk = (en, ml) => !check(en, ml).some((x) => !/^(math differs|numbers differ)/.test(x) && !/not Malayalam/.test(x));

const textSchema = obj({ text: str });
async function repairField(enText, badText) {
  const r = await callModel("Translate this part of a Kerala SCERT maths lesson from English into natural Kerala Malayalam (SCERT Malayalam-medium maths terms). Keep every number and every $...$ LaTeX expression exactly as in the English, including every symbol and variable name. Return JSON {text}.", "English:\n" + enText + (badText ? "\n\nA previous Malayalam attempt (it lost or changed numbers or math symbols, do not repeat that):\n" + badText : ""), "low", textSchema, "part_ml");
  return r.text;
}

/** Returns a list of problems; an empty list means the Malayalam matches the English. */
function check(en, ml) {
  const problems = [];
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (const k of ["keyIdeas", "formulas", "examples", "practice", "test"]) {
    if (ml[k].length !== en[k].length) problems.push("count of " + k);
  }
  if (problems.length) return problems;
  en.examples.forEach((x, i) => { if (ml.examples[i].steps.length !== x.steps.length) problems.push("steps count in example " + i); });
  en.test.forEach((x, i) => {
    if (ml.test[i].options.length !== x.options.length) problems.push("options count in test " + i);
    if (ml.test[i].answerIndex !== x.answerIndex) problems.push("answerIndex in test " + i);
  });
  en.formulas.forEach((x, i) => { if (ml.formulas[i].latex.replace(/\s+/g, "") !== x.latex.replace(/\s+/g, "")) problems.push("formula latex " + i); });
  if (problems.length) return problems;
  const mp = Object.fromEntries(fieldPaths(ml));
  for (const [key, value] of fieldPaths(en)) {
    if (!same(mathSegments(value), mathSegments(mp[key]))) problems.push("math differs in " + key);
    if (!digitsOk(value, mp[key])) problems.push("numbers differ in " + key);
  }
  if (!/[\u0D00-\u0D7F]/.test(ml.overview)) problems.push("overview not Malayalam");
  if (!/[\u0D00-\u0D7F]/.test(ml.title)) problems.push("title not Malayalam");
  return problems;
}

// Fixed wording where the model used a Sanskritised or wrong term instead of the Kerala SCERT one.
const GLOSSARY = [
  ["ദ്വിഘാത", "രണ്ടാംകൃതി"],
  ["സമകോണ ത്രികോണ", "മട്ടത്രികോണ"],
  ["സമകോണത്രികോണ", "മട്ടത്രികോണ"],
  ["വലതുകോണ ത്രികോണ", "മട്ടത്രികോണ"],
  ["ലംബകോണം", "മട്ടകോൺ"],
  ["അദ്ധ്യായ", "അധ്യായ"],
];
function applyGlossary(value) {
  if (typeof value === "string") return GLOSSARY.reduce((text, [from, to]) => text.split(from).join(to), value);
  if (Array.isArray(value)) return value.map(applyGlossary);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "latex" ? v : applyGlossary(v)]));
  return value;
}

function enforce(en, ml) {
  // Keep the English formulas and answer positions exactly, whatever the model returned.
  const out = JSON.parse(JSON.stringify(ml));
  out.formulas = out.formulas.map((f, i) => ({ name: f.name, latex: en.formulas[i]?.latex ?? f.latex }));
  out.test = out.test.map((q, i) => ({ ...q, answerIndex: en.test[i]?.answerIndex ?? q.answerIndex }));
  return out;
}

async function translateOne(job) {
  const base = { title: job.title, ...job.content };
  let feedback = "";
  let best = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const ml = await callModel(TRANSLATE, "Chapter: " + job.title + " (Kerala Std " + ROMAN[job.grade] + ")" + (job.titleMl ? "\nMalayalam title in the SCERT textbook: " + job.titleMl : "") + (job.mlRef ? "\n\nMalayalam textbook excerpt (terminology and style only):\n" + job.mlRef : "") + "\n\nEnglish lesson JSON:\n" + JSON.stringify(base) + feedback, "low");
    const fixed = enforce(job.content, ml);
    const problems = check(job.content, fixed);
    if (!best || problems.length < best.problems.length) best = { ml: fixed, problems };
    if (!problems.length) break;
    feedback = "\n\nYour previous translation had these problems, fix them: " + problems.slice(0, 12).join("; ");
  }
  let final = best.ml;
  let verified = false;
  let verifyNote = "";
  if (doVerify) {
    const v = await callModel(VERIFY, "Chapter: " + job.title + (job.mlRef ? "\n\nMalayalam textbook excerpt (terminology and style only):\n" + job.mlRef : "") + "\n\nEnglish lesson JSON:\n" + JSON.stringify(base) + "\n\nMalayalam translation JSON:\n" + JSON.stringify(final), "medium");
    const ver = enforce(job.content, v);
    if (structureOk(job.content, ver)) {
      // Field by field: take the reviewed text where it still matches the English math, else the first draft.
      const merged = JSON.parse(JSON.stringify(final));
      let taken = 0, kept = 0;
      for (const [key, enVal] of fieldPaths(job.content)) {
        const fromVer = getPath(ver, key), fromPre = getPath(final, key);
        if (fieldOk(enVal, fromVer)) { setPath(merged, key, fromVer); if (fromVer !== fromPre) taken += 1; }
        else { setPath(merged, key, fromPre); kept += 1; }
      }
      merged.title = ver.title || merged.title;
      merged.formulas = ver.formulas.map((f, i) => ({ name: f.name, latex: job.content.formulas[i].latex }));
      final = merged; verified = true;
      verifyNote = "reviewed, " + taken + " fields edited, " + kept + " kept from draft";
    } else verifyNote = "verify output had wrong structure (" + check(job.content, ver).filter((x) => !/^(math differs|numbers differ)/.test(x)).slice(0, 3).join("; ") + "); draft kept";
  }
  // Any field that still loses numbers or math symbols is re-translated on its own.
  for (let round = 0; round < 2; round += 1) {
    const bad = fieldPaths(job.content).filter(([key, enVal]) => !fieldOk(enVal, getPath(final, key)));
    if (!bad.length) break;
    for (const [key, enVal] of bad) setPath(final, key, await repairField(enVal, getPath(final, key)));
    verifyNote += "; repaired " + bad.length;
  }
  final = applyGlossary(final);
  if (job.titleMl) final = { ...final, title: job.titleMl };
  const remaining = check(job.content, final);
  return { ml: final, verified, verifyNote, problems: remaining };
}

async function loadJobs() {
  if (inDir) {
    return fs.readdirSync(inDir).filter((f) => f.endsWith(".json")).map((f) => {
      const d = JSON.parse(fs.readFileSync(path.join(inDir, f), "utf8"));
      return { file: f, curriculum: d.curriculum, grade: d.grade, slug: d.slug, title: d.title, titleMl: d.titleMl, mlRef: d.mlRef, content: d.content };
    });
  }
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.from("learn_chapters").select("curriculum, grade, chapter_slug, title, content, content_ml").eq("curriculum", "kerala").in("grade", [9, 10]);
  if (error) throw new Error(error.message);
  return data.map((r) => ({ file: "kerala__" + r.grade + "__" + r.chapter_slug + ".json", curriculum: r.curriculum, grade: r.grade, slug: r.chapter_slug, title: r.title, content: r.content, hasMl: Boolean(r.content_ml) }));
}

let jobs = (await loadJobs()).filter((j) => j.curriculum === "kerala" && (j.grade >= 6 && j.grade <= 10));
if (onlyGrade) jobs = jobs.filter((j) => j.grade === onlyGrade);
if (onlyChapter) jobs = jobs.filter((j) => j.slug === onlyChapter);
if (outDir) { fs.mkdirSync(outDir, { recursive: true }); if (!force) jobs = jobs.filter((j) => !fs.existsSync(path.join(outDir, j.file))); }
else if (!force) jobs = jobs.filter((j) => !j.hasMl);
console.log("Chapters to translate: " + jobs.length + ", model: " + model + ", verify: " + doVerify);

let sbClient = null;
if (save) {
  const { createClient } = await import("@supabase/supabase-js");
  sbClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
}

let done = 0, failed = 0, flagged = 0;
const queue = [...jobs];
async function worker() {
  while (queue.length) {
    const job = queue.shift();
    const label = job.grade + " " + job.slug;
    try {
      const r = await translateOne(job);
      if (r.problems.length) { flagged += 1; console.warn("WARN " + label + ": " + r.problems.slice(0, 4).join("; ")); }
      const { title, ...content } = r.ml;
      if (outDir) {
        fs.writeFileSync(path.join(outDir, job.file), JSON.stringify({ curriculum: job.curriculum, grade: job.grade, slug: job.slug, titleMl: title, contentMl: { title, ...content }, model, verified: r.verified, verifyNote: r.verifyNote, problems: r.problems }));
      }
      if (sbClient) {
        const { error } = await sbClient.from("learn_chapters").update({ content_ml: { title, ...content }, ml_model: model + (r.verified ? "+verified" : ""), ml_generated_at: new Date().toISOString() }).eq("curriculum", job.curriculum).eq("grade", job.grade).eq("chapter_slug", job.slug);
        if (error) throw new Error(error.message);
      }
      done += 1;
      console.log("ok   " + label + " (" + done + "/" + jobs.length + ") " + (r.verified ? "verified:" + r.verifyNote : "NOT verified " + r.verifyNote));
    } catch (error) {
      failed += 1;
      console.error("FAIL " + label + ": " + (error?.message || error));
      if (error?.fatal) { queue.length = 0; }
    }
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
console.log("Done: " + done + " translated, " + flagged + " with remaining warnings, " + failed + " failed. Tokens: input " + inputTokens + ", output " + outputTokens);
