"use client";

import { authHeaders, readAuthState } from "@/lib/client-auth";
import {
  CHAPTER_PASS_PERCENT,
  LEARN_TRACK_KEY,
  type ChapterStatus,
  type CurriculumId,
  type SyllabusChapter,
} from "@/lib/syllabus";

export type LearnProgressRow = {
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

export async function isSignedIn(): Promise<boolean> {
  try {
    const state = await readAuthState();
    return Boolean(state.user);
  } catch {
    return false;
  }
}

export async function fetchLearnProgress(
  curriculum?: string,
  grade?: number
): Promise<LearnProgressRow[] | null> {
  const params = new URLSearchParams();
  if (curriculum) params.set("curriculum", curriculum);
  if (grade) params.set("grade", String(grade));
  try {
    const response = await fetch("/api/learn/progress?" + params.toString(), {
      headers: await authHeaders(),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { progress?: LearnProgressRow[] };
    return data.progress ?? [];
  } catch {
    return null;
  }
}

export async function postLearnEvent(input: {
  curriculum: string;
  grade: number;
  chapter: string;
  kind: "open" | "practice" | "test";
  questions?: number;
  correct?: number;
  details?: { question: string; answer: string; correct: boolean }[];
}): Promise<LearnProgressRow | null> {
  try {
    const response = await fetch("/api/learn/progress", {
      method: "POST",
      headers: await authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(input),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { progress?: LearnProgressRow };
    return data.progress ?? null;
  } catch {
    return null;
  }
}

export function chapterStatus(row: LearnProgressRow | undefined): ChapterStatus {
  if (!row) return "not_started";
  if (row.status === "completed" || (row.best_test_percent ?? 0) >= CHAPTER_PASS_PERCENT) {
    return "completed";
  }
  return "in_progress";
}

export type Coverage = {
  total: number;
  completed: number;
  inProgress: number;
  percent: number;
  statuses: Record<string, ChapterStatus>;
};

export function computeCoverage(chapters: SyllabusChapter[], rows: LearnProgressRow[]): Coverage {
  const bySlug = new Map(rows.map((row) => [row.chapter_slug, row]));
  const statuses: Record<string, ChapterStatus> = {};
  let completed = 0;
  let inProgress = 0;
  for (const chapter of chapters) {
    const status = chapterStatus(bySlug.get(chapter.slug));
    statuses[chapter.slug] = status;
    if (status === "completed") completed += 1;
    if (status === "in_progress") inProgress += 1;
  }
  const total = chapters.length;
  return {
    total,
    completed,
    inProgress,
    percent: total ? Math.round((completed / total) * 100) : 0,
    statuses,
  };
}

export type LearnTrack = { curriculum: CurriculumId; grade: number };

export function readLearnTrack(): LearnTrack | null {
  try {
    const raw = localStorage.getItem(LEARN_TRACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LearnTrack;
    if ((parsed.curriculum === "cbse" || parsed.curriculum === "kerala") && parsed.grade >= 6 && parsed.grade <= 12) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveLearnTrack(track: LearnTrack) {
  try {
    localStorage.setItem(LEARN_TRACK_KEY, JSON.stringify(track));
  } catch {
    // ignore
  }
}
