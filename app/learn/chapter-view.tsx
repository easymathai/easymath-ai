"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import MathText from "../math-text";
import { authHeaders } from "@/lib/client-auth";
import { CHAPTER_PASS_PERCENT, type CurriculumId, type LessonContent, type MalayalamLesson, type SyllabusChapter } from "@/lib/syllabus";
import { chapterStatus, isSignedIn, postLearnEvent, saveLearnTrack, type LearnProgressRow } from "@/lib/learn-client";
import { StatusPill } from "./chapter-list";

type PracticeState = {
  answer: string;
  checking: boolean;
  result: null | { correct: boolean; feedback: string; hint: string };
  revealed: boolean;
  error: string;
};

function normalizeAnswer(value: string): string {
  return value
    .toLowerCase()
    .replace(/\\dfrac|\\tfrac/g, "\\frac")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)")
    .replace(/\\left|\\right|\\,|\\;|\\!/g, "")
    .replace(/\\times|\\cdot/g, "*")
    .replace(/[$\s{}]/g, "")
    .replace(/^[a-z]=(?=[^=]+$)/, "")
    .replace(/\((\d+)\)\/\((\d+)\)/g, "$1/$2")
    .replace(/[.。]+$/, "")
    .replace(/(units?|cm|m|degrees?|°)$/g, "");
}

function levelForGrade(grade: number): string {
  if (grade <= 8) return "middle";
  if (grade <= 10) return "high";
  return "advanced";
}

type Lang = "en" | "ml";
const LANG_KEY = "easymath-learn-lang";
const langListeners = new Set<() => void>();
let chosenLang: Lang | null = null; // keeps the choice for this visit even if storage is blocked

function subscribeLang(listener: () => void) {
  langListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    langListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readLang(): Lang {
  if (chosenLang) return chosenLang;
  try {
    return window.localStorage.getItem(LANG_KEY) === "ml" ? "ml" : "en";
  } catch {
    return "en";
  }
}

/** Screen labels. English is the default; Malayalam is used when the student picks it. */
const LABELS = {
  askDoubt: ["💬 Ask a doubt", "💬 സംശയം ചോദിക്കൂ"],
  logIn: ["Log in", "ലോഗിൻ ചെയ്യുക"],
  logInRest: [" to save practice and test scores.", " – പരിശീലനവും പരീക്ഷാ സ്കോറും സേവ് ചെയ്യാൻ."],
  sections: ["Chapter sections", "അധ്യായ വിഭാഗങ്ങൾ"],
  lesson: ["Lesson", "പാഠം"],
  examples: ["Examples", "ഉദാഹരണങ്ങൾ"],
  practice: ["Practice", "പരിശീലനം"],
  test: ["Chapter test", "അധ്യായ പരീക്ഷ"],
  keyFormulas: ["Key formulas", "പ്രധാന സൂത്രവാക്യങ്ങൾ"],
  workedExamples: ["Worked examples", "വിശദീകരിച്ച ഉദാഹരണങ്ങൾ"],
  example: ["Example", "ഉദാഹരണം"],
  answer: ["Answer", "ഉത്തരം"],
  practiceNote: [
    "Type just the final answer. Practice doesn't use your daily solver questions.",
    "അവസാന ഉത്തരം മാത്രം ടൈപ്പ് ചെയ്യുക. പരിശീലനം നിങ്ങളുടെ ദിവസേനയുള്ള സോൾവർ ചോദ്യങ്ങളിൽ കണക്കാക്കില്ല.",
  ],
  question: ["Question", "ചോദ്യം"],
  yourAnswer: ["Your answer", "നിങ്ങളുടെ ഉത്തരം"],
  check: ["Check", "പരിശോധിക്കുക"],
  checking: ["Checking…", "പരിശോധിക്കുന്നു…"],
  showAnswer: ["Show answer", "ഉത്തരം കാണിക്കുക"],
  hint: ["Hint", "സൂചന"],
  askTutor: ["Ask the tutor to explain →", "ട്യൂട്ടറോട് വിശദീകരിക്കാൻ ചോദിക്കൂ →"],
  correct: ["Correct! Well done.", "ശരിയാണ്! നന്നായി."],
  checkFailed: ["Couldn't check that answer right now.", "ഇപ്പോൾ ഉത്തരം പരിശോധിക്കാൻ കഴിഞ്ഞില്ല."],
  saved: ["Saved to your progress.", "നിങ്ങളുടെ പുരോഗതി സേവ് ചെയ്തു."],
  saveFailed: ["Could not save your progress right now.", "ഇപ്പോൾ പുരോഗതി സേവ് ചെയ്യാൻ കഴിഞ്ഞില്ല."],
  completed: ["Chapter completed 🎉", "അധ്യായം പൂർത്തിയായി 🎉"],
  tryAgain: ["Review the lesson and try again", "പാഠം ഒന്നുകൂടി വായിച്ച് വീണ്ടും ശ്രമിക്കുക"],
  retake: ["Retake test", "വീണ്ടും എഴുതുക"],
  submit: ["Submit test", "പരീക്ഷ സമർപ്പിക്കുക"],
  allChapters: ["← All chapters", "← എല്ലാ അധ്യായങ്ങളും"],
  next: ["Next", "അടുത്തത്"],
} as const;
type LabelKey = keyof typeof LABELS;

function askHref(text: string): string {
  return "/?ask=" + encodeURIComponent(text) + "#top";
}

export default function ChapterView({
  curriculum,
  curriculumName,
  grade,
  chapter,
  lesson: lessonEn,
  lessonMl,
  next,
}: {
  curriculum: CurriculumId;
  curriculumName: string;
  grade: number;
  chapter: SyllabusChapter;
  lesson: LessonContent | null;
  lessonMl?: MalayalamLesson | null;
  next: SyllabusChapter | null;
}) {
  // The saved choice is read after hydration, so the server and first client render both show English.
  const lang = useSyncExternalStore(subscribeLang, readLang, () => "en" as Lang);
  const canMalayalam = Boolean(lessonMl && lessonEn);
  const ml = canMalayalam && lang === "ml";
  const lesson: LessonContent | null = ml ? (lessonMl as MalayalamLesson) : lessonEn;
  const t = (key: LabelKey) => LABELS[key][ml ? 1 : 0];
  function chooseLang(choice: Lang) {
    chosenLang = choice;
    try {
      window.localStorage.setItem(LANG_KEY, choice);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
    langListeners.forEach((listener) => listener());
  }

  const [signedIn, setSignedIn] = useState(false);
  const [progress, setProgress] = useState<LearnProgressRow | null>(null);
  const [practice, setPractice] = useState<PracticeState[]>(() =>
    (lessonEn?.practice ?? []).map(() => ({ answer: "", checking: false, result: null, revealed: false, error: "" }))
  );
  const [picks, setPicks] = useState<(number | null)[]>(() => (lessonEn?.test ?? []).map(() => null));
  const [submitted, setSubmitted] = useState(false);
  const [saveNote, setSaveNote] = useState("");

  useEffect(() => {
    saveLearnTrack({ curriculum, grade });
    let cancelled = false;
    void (async () => {
      const yes = await isSignedIn();
      if (cancelled) return;
      setSignedIn(yes);
      if (yes && lessonEn) {
        const row = await postLearnEvent({ curriculum, grade, chapter: chapter.slug, kind: "open" });
        if (!cancelled && row) setProgress(row);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [curriculum, grade, chapter.slug, lessonEn]);

  const context = curriculumName + " Grade " + grade + ", " + chapter.title + ": ";
  // The answer key always comes from the English lesson, so scoring is identical in both languages.
  const score = useMemo(() => {
    if (!lessonEn) return 0;
    return lessonEn.test.reduce((sum, q, i) => sum + (picks[i] === q.answerIndex ? 1 : 0), 0);
  }, [lessonEn, picks]);

  if (!lesson || !lessonEn) {
    return (
      <>
      <h1 className="lr-title">{chapter.title}</h1>
      <div className="lr-empty">
        This lesson is being prepared and will be ready soon. Meanwhile you can{" "}
        <Link href={askHref(context)}>ask the tutor a doubt about {chapter.title}</Link>.
      </div>
      </>
    );
  }

  function updatePractice(index: number, patch: Partial<PracticeState>) {
    setPractice((items) => items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  async function record(kind: "practice" | "test", questions: number, correct: number, details: { question: string; answer: string; correct: boolean }[]) {
    if (!signedIn) return;
    const row = await postLearnEvent({ curriculum, grade, chapter: chapter.slug, kind, questions, correct, details });
    if (row) {
      setProgress(row);
      setSaveNote(t("saved"));
    } else {
      setSaveNote(t("saveFailed"));
    }
  }

  async function checkPractice(index: number) {
    const item = lessonEn!.practice[index];
    const shown = lesson!.practice[index];
    const answer = practice[index].answer.trim();
    if (!answer) return;
    updatePractice(index, { checking: true, error: "" });

    let result: PracticeState["result"] = null;
    const typed = normalizeAnswer(answer);
    const knownAnswers = [item.answer, lessonMl?.practice[index]?.answer ?? ""].filter(Boolean).map(normalizeAnswer);
    if (knownAnswers.includes(typed)) {
      result = { correct: true, feedback: t("correct"), hint: "" };
    } else {
      try {
        const response = await fetch("/api/check-practice", {
          method: "POST",
          headers: await authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            practiceQuestion: (item.question + "\n(Reference answer: " + item.answer + ")").slice(0, 600),
            studentAnswer: answer.slice(0, 200),
            level: levelForGrade(grade),
            lang: ml ? "ml" : "en",
          }),
        });
        const data = (await response.json()) as { correct?: boolean; feedback?: string; hint?: string; error?: string };
        if (!response.ok || typeof data.correct !== "boolean") {
          // Server error messages are English; in Malayalam mode show the Malayalam message instead.
          updatePractice(index, { checking: false, error: ml ? t("checkFailed") : data.error || t("checkFailed") });
          return;
        }
        result = { correct: data.correct, feedback: data.feedback || "", hint: data.hint || shown.hint };
      } catch {
        updatePractice(index, { checking: false, error: t("checkFailed") });
        return;
      }
    }

    updatePractice(index, { checking: false, result });
    void record("practice", 1, result.correct ? 1 : 0, [{ question: item.question, answer, correct: result.correct }]);
  }

  function submitTest() {
    setSubmitted(true);
    const details = lessonEn!.test.map((q, i) => ({
      question: q.question,
      answer: picks[i] === null ? "" : q.options[picks[i] as number],
      correct: picks[i] === q.answerIndex,
    }));
    void record("test", lessonEn!.test.length, score, details);
  }

  function retakeTest() {
    setSubmitted(false);
    setPicks(lessonEn!.test.map(() => null));
  }

  const percent = lesson.test.length ? Math.round((score / lesson.test.length) * 100) : 0;
  const status = chapterStatus(progress ?? undefined);

  return (
    <div className={ml ? "lr-chview lr-ml" : "lr-chview"} lang={ml ? "ml" : "en"}>
      <h1 className="lr-title">{ml && lessonMl ? lessonMl.title : chapter.title}</h1>
      {canMalayalam && (
        <div className="lr-lang" role="group" aria-label="Language / ഭാഷ">
          <button type="button" lang="en" className={"lr-lang-btn" + (!ml ? " is-on" : "")} aria-pressed={!ml} onClick={() => chooseLang("en")}>
            English
          </button>
          <button type="button" lang="ml" className={"lr-lang-btn" + (ml ? " is-on" : "")} aria-pressed={ml} onClick={() => chooseLang("ml")}>
            മലയാളം
          </button>
        </div>
      )}
      <div className="lr-actions">
        <Link href={askHref(context)} className="lr-btn lr-btn-primary">{t("askDoubt")}</Link>
        {signedIn ? <StatusPill status={status} /> : <span className="lr-note"><Link href="/?auth=login">{t("logIn")}</Link>{t("logInRest")}</span>}
      </div>
      <nav className="lr-tabs" aria-label={t("sections")}>
        <a href="#lesson">{t("lesson")}</a>
        <a href="#examples">{t("examples")}</a>
        <a href="#practice">{t("practice")}</a>
        <a href="#test">{t("test")}</a>
      </nav>

      <section id="lesson" className="lr-section">
        <h2 className="lr-h2">📖 {t("lesson")}</h2>
        <MathText className="lr-body" text={lesson.overview} />
        <div className="lr-ideas" style={{ marginTop: 16 }}>
          {lesson.keyIdeas.map((idea, i) => (
            <div key={i} className="lr-idea">
              <h3><MathText block={false} text={idea.title} /></h3>
              <MathText text={idea.text} />
            </div>
          ))}
        </div>
        {lesson.formulas.length > 0 && (
          <div className="lr-section">
            <h2 className="lr-h2">🧮 {t("keyFormulas")}</h2>
            <div className="lr-formulas">
              {lesson.formulas.map((formula, i) => (
                <div key={i} className="lr-formula">
                  <div className="lr-formula-name">{formula.name}</div>
                  <MathText text={"$$" + formula.latex + "$$"} />
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section id="examples" className="lr-section">
        <h2 className="lr-h2">✍️ {t("workedExamples")}</h2>
        {lesson.examples.map((example, i) => (
          <div key={i} className="lr-example">
            <div className="lr-example-title">
              {t("example")} {i + 1}: <MathText block={false} text={example.title} />
            </div>
            <MathText className="lr-body" text={example.problem} />
            <ol className="lr-steps">
              {example.steps.map((step, j) => (
                <li key={j} className="lr-step">
                  <span className="lr-step-num">{j + 1}</span>
                  <MathText text={step} />
                </li>
              ))}
            </ol>
            <div className="lr-answer">
              {t("answer")}: <MathText block={false} text={example.answer} />
            </div>
          </div>
        ))}
      </section>

      <section id="practice" className="lr-section">
        <h2 className="lr-h2">📝 {t("practice")}</h2>
        <p className="lr-note" style={{ marginTop: -4 }}>{t("practiceNote")}</p>
        {lesson.practice.map((item, i) => {
          const state = practice[i];
          return (
            <div key={i} className="lr-q">
              <div style={{ fontWeight: 800, marginBottom: 4 }}>{t("question")} {i + 1}</div>
              <MathText className="lr-body" text={item.question} />
              <div className="lr-q-row">
                <input
                  className="lr-input"
                  value={state.answer}
                  placeholder={t("yourAnswer")}
                  aria-label={"Answer to practice question " + (i + 1)}
                  onChange={(event) => updatePractice(i, { answer: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void checkPractice(i);
                  }}
                />
                <button type="button" className="lr-btn lr-btn-primary lr-btn-sm" disabled={state.checking || !state.answer.trim()} onClick={() => void checkPractice(i)}>
                  {state.checking ? t("checking") : t("check")}
                </button>
                {state.result && !state.result.correct && (
                  <button type="button" className="lr-btn lr-btn-ghost lr-btn-sm" onClick={() => updatePractice(i, { revealed: true })}>
                    {t("showAnswer")}
                  </button>
                )}
              </div>
              {state.error && <div className="lr-feedback is-bad">{state.error}</div>}
              {state.result && (
                <div className={"lr-feedback " + (state.result.correct ? "is-ok" : "is-bad")}>
                  {state.result.correct ? "✓ " : "✗ "}
                  <MathText block={false} text={state.result.feedback} />
                  {!state.result.correct && state.result.hint && (
                    <div style={{ marginTop: 6 }}>{t("hint")}: <MathText block={false} text={state.result.hint} /></div>
                  )}
                  {!state.result.correct && (
                    <div style={{ marginTop: 6 }}>
                      <Link href={askHref(item.question)} style={{ fontWeight: 800, color: "inherit" }}>{t("askTutor")}</Link>
                    </div>
                  )}
                </div>
              )}
              {state.revealed && (
                <div className="lr-answer">{t("answer")}: <MathText block={false} text={item.answer} /></div>
              )}
            </div>
          );
        })}
      </section>

      <section id="test" className="lr-section">
        <h2 className="lr-h2">🏁 {t("test")}</h2>
        <p className="lr-note" style={{ marginTop: -4 }}>
          {ml
            ? lesson.test.length + " ചോദ്യങ്ങൾ. അധ്യായം പൂർത്തിയാക്കാൻ " + CHAPTER_PASS_PERCENT + "% അല്ലെങ്കിൽ കൂടുതൽ നേടുക."
            : lesson.test.length + " questions. Score " + CHAPTER_PASS_PERCENT + "% or more to complete the chapter."}
        </p>
        {submitted && (
          <div className="lr-score">
            <span className="lr-score-big">{score}/{lesson.test.length}</span>
            <span>{percent}% · {percent >= CHAPTER_PASS_PERCENT ? t("completed") : t("tryAgain")}</span>
            <button type="button" className="lr-btn lr-btn-ghost lr-btn-sm" onClick={retakeTest} style={{ marginLeft: "auto" }}>{t("retake")}</button>
          </div>
        )}
        {saveNote && signedIn && <p className="lr-note">{saveNote}</p>}
        {lesson.test.map((q, i) => (
          <div key={i} className="lr-q">
            <div style={{ fontWeight: 800, marginBottom: 4 }}>{ml ? "ചോ." : "Q"}{i + 1}.</div>
            <MathText className="lr-body" text={q.question} />
            <div className="lr-options">
              {q.options.map((option, j) => {
                const picked = picks[i] === j;
                const cls = submitted
                  ? j === q.answerIndex
                    ? " is-right"
                    : picked
                      ? " is-wrong"
                      : ""
                  : picked
                    ? " is-picked"
                    : "";
                return (
                  <button
                    key={j}
                    type="button"
                    className={"lr-option" + cls}
                    disabled={submitted}
                    aria-pressed={picked}
                    onClick={() => setPicks((items) => items.map((value, k) => (k === i ? j : value)))}
                  >
                    <span className="lr-letter">{String.fromCharCode(65 + j)}</span>
                    <MathText block={false} text={option} />
                  </button>
                );
              })}
            </div>
            {submitted && (
              <div className={"lr-feedback " + (picks[i] === q.answerIndex ? "is-ok" : "is-bad")}>
                <MathText block={false} text={q.explanation} />
              </div>
            )}
          </div>
        ))}
        {!submitted && (
          <button type="button" className="lr-btn lr-btn-primary" disabled={picks.some((value) => value === null)} onClick={submitTest}>
            {t("submit")}
          </button>
        )}
      </section>

      <div className="lr-section lr-actions">
        <Link href={"/learn/" + curriculum + "/" + grade} className="lr-btn lr-btn-ghost">{t("allChapters")}</Link>
        {next && (
          <Link href={"/learn/" + curriculum + "/" + grade + "/" + next.slug} className="lr-btn lr-btn-ghost">
            {t("next")}: {next.title} →
          </Link>
        )}
        <Link href={askHref(context)} className="lr-btn lr-btn-primary">{t("askDoubt")}</Link>
      </div>
    </div>
  );
}
