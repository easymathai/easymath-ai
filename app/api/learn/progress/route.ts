import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { syllabusTierForUser } from "@/lib/syllabus-access";
import { CHAPTER_PASS_PERCENT, canOpenChapter, getChapter, getCurriculum } from "@/lib/syllabus";

const PROGRESS_COLUMNS =
  "curriculum, grade, chapter_slug, status, practice_attempted, practice_correct, test_attempts, best_test_percent, last_test_percent, completed_at, updated_at";

type ProgressRow = {
  curriculum: string;
  grade: number;
  chapter_slug: string;
  status: "in_progress" | "completed";
  practice_attempted: number;
  practice_correct: number;
  test_attempts: number;
  best_test_percent: number | null;
  last_test_percent: number | null;
  completed_at: string | null;
  updated_at: string;
};

function count(value: unknown, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const n = Math.floor(value);
  return n >= 0 && n <= max ? n : null;
}

function cleanDetails(value: unknown): unknown[] | null {
  if (!Array.isArray(value)) return null;
  return value.slice(0, 20).map((item) => {
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : "");
    return { question: text(row.question), answer: text(row.answer), correct: row.correct === true };
  });
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Cloud accounts are not configured yet." }, { status: 503 });
  }

  const auth = await getRequestUser(request);
  if (!auth) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }

  const url = new URL(request.url);
  const curriculum = url.searchParams.get("curriculum");
  const grade = Number.parseInt(url.searchParams.get("grade") || "", 10);

  let query = auth.supabase.from("learn_progress").select(PROGRESS_COLUMNS).eq("user_id", auth.user.id);
  if (curriculum && getCurriculum(curriculum)) query = query.eq("curriculum", curriculum);
  if (Number.isFinite(grade)) query = query.eq("grade", grade);

  const { data, error } = await query.order("updated_at", { ascending: false }).limit(500);
  if (error) {
    console.error("learn progress GET error:", error);
    return NextResponse.json({ error: "Unable to load your progress right now." }, { status: 500 });
  }

  return NextResponse.json({ progress: data ?? [] });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const found = getChapter(String(body.curriculum || ""), String(body.grade || ""), String(body.chapter || ""));
  const kind = body.kind;
  if (!found || (kind !== "open" && kind !== "practice" && kind !== "test")) {
    return NextResponse.json({ error: "Unknown chapter." }, { status: 400 });
  }

  const auth = await getRequestUser(request);
  const tier = await syllabusTierForUser(auth);
  if (!canOpenChapter(found.grade.chapters, found.chapter, tier)) {
    return NextResponse.json(
      { error: "This chapter is part of Pro." },
      {
        status: 403,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Cloud accounts are not configured yet." }, { status: 503 });
  }

  if (!auth) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }

  const curriculum = found.curriculum.id;
  const grade = found.grade.grade;
  const chapterSlug = found.chapter.slug;
  const questions = kind === "open" ? 0 : count(body.questions, 50);
  const correct = kind === "open" ? 0 : count(body.correct, 50);

  if (kind !== "open" && (!questions || correct === null || correct > questions)) {
    return NextResponse.json({ error: "Invalid score." }, { status: 400 });
  }

  const { data: existing, error: readError } = await auth.supabase
    .from("learn_progress")
    .select(PROGRESS_COLUMNS)
    .eq("user_id", auth.user.id)
    .eq("curriculum", curriculum)
    .eq("grade", grade)
    .eq("chapter_slug", chapterSlug)
    .maybeSingle<ProgressRow>();

  if (readError) {
    console.error("learn progress read error:", readError);
    return NextResponse.json({ error: "Unable to save your progress right now." }, { status: 500 });
  }

  const now = new Date().toISOString();

  if (kind !== "open") {
    const { error: attemptError } = await auth.supabase.from("learn_attempts").insert({
      user_id: auth.user.id,
      curriculum,
      grade,
      chapter_slug: chapterSlug,
      kind,
      questions,
      correct,
      details: cleanDetails(body.details),
    });
    if (attemptError) {
      console.error("learn attempt insert error:", attemptError);
      return NextResponse.json({ error: "Unable to save your progress right now." }, { status: 500 });
    }
  } else if (existing) {
    return NextResponse.json({ progress: existing });
  }

  const next = {
    user_id: auth.user.id,
    curriculum,
    grade,
    chapter_slug: chapterSlug,
    status: existing?.status ?? "in_progress",
    practice_attempted: existing?.practice_attempted ?? 0,
    practice_correct: existing?.practice_correct ?? 0,
    test_attempts: existing?.test_attempts ?? 0,
    best_test_percent: existing?.best_test_percent ?? null,
    last_test_percent: existing?.last_test_percent ?? null,
    completed_at: existing?.completed_at ?? null,
    updated_at: now,
  };

  if (kind === "practice" && questions) {
    next.practice_attempted += questions;
    next.practice_correct += correct ?? 0;
  }

  if (kind === "test" && questions) {
    const percent = Math.round(((correct ?? 0) / questions) * 100);
    next.test_attempts += 1;
    next.last_test_percent = percent;
    next.best_test_percent = Math.max(percent, next.best_test_percent ?? 0);
    if (percent >= CHAPTER_PASS_PERCENT && next.status !== "completed") {
      next.status = "completed";
      next.completed_at = now;
    }
  }

  const { data, error } = await auth.supabase
    .from("learn_progress")
    .upsert(next, { onConflict: "user_id,curriculum,grade,chapter_slug" })
    .select(PROGRESS_COLUMNS)
    .single();

  if (error) {
    console.error("learn progress upsert error:", error);
    return NextResponse.json({ error: "Unable to save your progress right now." }, { status: 500 });
  }

  return NextResponse.json({ progress: data });
}
