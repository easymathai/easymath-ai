"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import MathText from "../math-text";
import { authHeaders } from "@/lib/client-auth";
import { CHAPTER_PASS_PERCENT, type CurriculumId, type LessonContent, type SyllabusChapter } from "@/lib/syllabus";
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

function askHref(text: string): string {
  return "/?ask=" + encodeURIComponent(text) + "#top";
}

export default function ChapterView({
  curriculum,
  curriculumName,
  grade,
  chapter,
  lesson,
  next,
}: {
  curriculum: CurriculumId;
  curriculumName: string;
  grade: number;
  chapter: SyllabusChapter;
  lesson: LessonContent | null;
  next: SyllabusChapter | null;
}) {
  const [signedIn, setSignedIn] = useState(false);
  const [progress, setProgress] = useState<LearnProgressRow | null>(null);
  const [practice, setPractice] = useState<PracticeState[]>(() =>
    (lesson?.practice ?? []).map(() => ({ answer: "", checking: false, result: null, revealed: false, error: "" }))
  );
  const [picks, setPicks] = useState<(number | null)[]>(() => (lesson?.test ?? []).map(() => null));
  const [submitted, setSubmitted] = useState(false);
  const [saveNote, setSaveNote] = useState("");

  useEffect(() => {
    saveLearnTrack({ curriculum, grade });
    let cancelled = false;
    void (async () => {
      const yes = await isSignedIn();
      if (cancelled) return;
      setSignedIn(yes);
      if (yes && lesson) {
        const row = await postLearnEvent({ curriculum, grade, chapter: chapter.slug, kind: "open" });
        if (!cancelled && row) setProgress(row);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [curriculum, grade, chapter.slug, lesson]);

  const context = curriculumName + " Grade " + grade + ", " + chapter.title + ": ";
  const score = useMemo(() => {
    if (!lesson) return 0;
    return lesson.test.reduce((sum, q, i) => sum + (picks[i] === q.answerIndex ? 1 : 0), 0);
  }, [lesson, picks]);

  if (!lesson) {
    return (
      <div className="lr-empty">
        This lesson is being prepared and will be ready soon. Meanwhile you can{" "}
        <Link href={askHref(context)}>ask the tutor a doubt about {chapter.title}</Link>.
      </div>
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
      setSaveNote("Saved to your progress.");
    } else {
      setSaveNote("Could not save your progress right now.");
    }
  }

  async function checkPractice(index: number) {
    const item = lesson!.practice[index];
    const answer = practice[index].answer.trim();
    if (!answer) return;
    updatePractice(index, { checking: true, error: "" });

    let result: PracticeState["result"] = null;
    if (normalizeAnswer(answer) === normalizeAnswer(item.answer)) {
      result = { correct: true, feedback: "Correct! Well done.", hint: "" };
    } else {
      try {
        const response = await fetch("/api/check-practice", {
          method: "POST",
          headers: await authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            practiceQuestion: (item.question + "\n(Reference answer: " + item.answer + ")").slice(0, 600),
            studentAnswer: answer.slice(0, 200),
            level: levelForGrade(grade),
          }),
        });
        const data = (await response.json()) as { correct?: boolean; feedback?: string; hint?: string; error?: string };
        if (!response.ok || typeof data.correct !== "boolean") {
          updatePractice(index, { checking: false, error: data.error || "Couldn't check that answer right now." });
          return;
        }
        result = { correct: data.correct, feedback: data.feedback || "", hint: data.hint || item.hint };
      } catch {
        updatePractice(index, { checking: false, error: "Couldn't check that answer right now." });
        return;
      }
    }

    updatePractice(index, { checking: false, result });
    void record("practice", 1, result.correct ? 1 : 0, [{ question: item.question, answer, correct: result.correct }]);
  }

  function submitTest() {
    setSubmitted(true);
    const details = lesson!.test.map((q, i) => ({
      question: q.question,
      answer: picks[i] === null ? "" : q.options[picks[i] as number],
      correct: picks[i] === q.answerIndex,
    }));
    void record("test", lesson!.test.length, score, details);
  }

  function retakeTest() {
    setSubmitted(false);
    setPicks(lesson!.test.map(() => null));
  }

  const percent = lesson.test.length ? Math.round((score / lesson.test.length) * 100) : 0;
  const status = chapterStatus(progress ?? undefined);

  return (
    <>
      <div className="lr-actions">
        <Link href={askHref(context)} className="lr-btn lr-btn-primary">💬 Ask a doubt</Link>
        {signedIn ? <StatusPill status={status} /> : <span className="lr-note"><Link href="/?auth=login">Log in</Link> to save practice and test scores.</span>}
      </div>
      <nav className="lr-tabs" aria-label="Chapter sections">
        <a href="#lesson">Lesson</a>
        <a href="#examples">Examples</a>
        <a href="#practice">Practice</a>
        <a href="#test">Chapter test</a>
      </nav>

      <section id="lesson" className="lr-section">
        <h2 className="lr-h2">📖 Lesson</h2>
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
            <h2 className="lr-h2">🧮 Key formulas</h2>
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
        <h2 className="lr-h2">✍️ Worked examples</h2>
        {lesson.examples.map((example, i) => (
          <div key={i} className="lr-example">
            <div className="lr-example-title">
              Example {i + 1}: <MathText block={false} text={example.title} />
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
              Answer: <MathText block={false} text={example.answer} />
            </div>
          </div>
        ))}
      </section>

      <section id="practice" className="lr-section">
        <h2 className="lr-h2">📝 Practice</h2>
        <p className="lr-note" style={{ marginTop: -4 }}>Type just the final answer. Practice doesn&apos;t use your daily solver questions.</p>
        {lesson.practice.map((item, i) => {
          const state = practice[i];
          return (
            <div key={i} className="lr-q">
              <div style={{ fontWeight: 800, marginBottom: 4 }}>Question {i + 1}</div>
              <MathText className="lr-body" text={item.question} />
              <div className="lr-q-row">
                <input
                  className="lr-input"
                  value={state.answer}
                  placeholder="Your answer"
                  aria-label={"Answer to practice question " + (i + 1)}
                  onChange={(event) => updatePractice(i, { answer: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void checkPractice(i);
                  }}
                />
                <button type="button" className="lr-btn lr-btn-primary lr-btn-sm" disabled={state.checking || !state.answer.trim()} onClick={() => void checkPractice(i)}>
                  {state.checking ? "Checking…" : "Check"}
                </button>
                {state.result && !state.result.correct && (
                  <button type="button" className="lr-btn lr-btn-ghost lr-btn-sm" onClick={() => updatePractice(i, { revealed: true })}>
                    Show answer
                  </button>
                )}
              </div>
              {state.error && <div className="lr-feedback is-bad">{state.error}</div>}
              {state.result && (
                <div className={"lr-feedback " + (state.result.correct ? "is-ok" : "is-bad")}>
                  {state.result.correct ? "✓ " : "✗ "}
                  <MathText block={false} text={state.result.feedback} />
                  {!state.result.correct && state.result.hint && (
                    <div style={{ marginTop: 6 }}>Hint: <MathText block={false} text={state.result.hint} /></div>
                  )}
                  {!state.result.correct && (
                    <div style={{ marginTop: 6 }}>
                      <Link href={askHref(item.question)} style={{ fontWeight: 800, color: "inherit" }}>Ask the tutor to explain →</Link>
                    </div>
                  )}
                </div>
              )}
              {state.revealed && (
                <div className="lr-answer">Answer: <MathText block={false} text={item.answer} /></div>
              )}
            </div>
          );
        })}
      </section>

      <section id="test" className="lr-section">
        <h2 className="lr-h2">🏁 Chapter test</h2>
        <p className="lr-note" style={{ marginTop: -4 }}>
          {lesson.test.length} questions. Score {CHAPTER_PASS_PERCENT}% or more to complete the chapter.
        </p>
        {submitted && (
          <div className="lr-score">
            <span className="lr-score-big">{score}/{lesson.test.length}</span>
            <span>{percent}% · {percent >= CHAPTER_PASS_PERCENT ? "Chapter completed 🎉" : "Review the lesson and try again"}</span>
            <button type="button" className="lr-btn lr-btn-ghost lr-btn-sm" onClick={retakeTest} style={{ marginLeft: "auto" }}>Retake test</button>
          </div>
        )}
        {saveNote && signedIn && <p className="lr-note">{saveNote}</p>}
        {lesson.test.map((q, i) => (
          <div key={i} className="lr-q">
            <div style={{ fontWeight: 800, marginBottom: 4 }}>Q{i + 1}.</div>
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
            Submit test
          </button>
        )}
      </section>

      <div className="lr-section lr-actions">
        <Link href={"/learn/" + curriculum + "/" + grade} className="lr-btn lr-btn-ghost">← All chapters</Link>
        {next && (
          <Link href={"/learn/" + curriculum + "/" + grade + "/" + next.slug} className="lr-btn lr-btn-ghost">
            Next: {next.title} →
          </Link>
        )}
        <Link href={askHref(context)} className="lr-btn lr-btn-primary">💬 Ask a doubt</Link>
      </div>
    </>
  );
}
