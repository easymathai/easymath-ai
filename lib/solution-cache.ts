import { createSupabaseAdminClient } from "./supabase/admin";
import {
  buildSolutionCacheKey,
  hashPracticeToken,
  normalizeQuestionForCache,
  type SolutionCacheKeyInput,
} from "./solution-cache-key";
import { passesDeterministicSolutionChecks } from "./solution-structure";

/**
 * Server-side solution cache for repeated syllabus / textbook / practice
 * questions. Reads and writes fail open: a missing table, missing secret, or
 * any Supabase error logs a warning and the caller proceeds to OpenAI.
 */

const DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60;
const TABLE = "solution_cache";

type CacheRow = {
  cache_key?: unknown;
  solution?: unknown;
  hit_count?: unknown;
  expires_at?: unknown;
};

let cacheUnavailableUntil = 0;
let lastFailOpenWarnAt = 0;

const practiceTokenMemory = new Map<string, { solution: string; expiresAt: number }>();

function ttlSeconds(): number {
  const raw = Number(process.env.SOLUTION_CACHE_TTL_SECONDS);
  if (Number.isFinite(raw) && raw >= 60) {
    return Math.floor(raw);
  }

  return DEFAULT_TTL_SECONDS;
}

function warnFailOpen(action: string, detail: unknown): void {
  const now = Date.now();

  if (now - lastFailOpenWarnAt < 30_000) {
    return;
  }

  lastFailOpenWarnAt = now;
  const message =
    detail instanceof Error
      ? detail.message
      : typeof detail === "string"
        ? detail
        : JSON.stringify(detail);

  console.warn(
    `solution-cache ${action} failed open; continuing without cache:`,
    message
  );
}

function markUnavailable(ms: number): void {
  cacheUnavailableUntil = Date.now() + ms;
}

function cacheLanguage(value: unknown): string {
  return value === "ml" ? "ml" : "en";
}

function cacheGrade(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  if (typeof value === "string") {
    return value.trim().slice(0, 32);
  }

  return "";
}

export function solutionCacheInputFromRequest(options: {
  question: string;
  level: string;
  mathFormat: string;
  source?: string;
  language?: unknown;
  grade?: unknown;
}): SolutionCacheKeyInput {
  return {
    question: options.question,
    level: options.level,
    mathFormat: options.mathFormat,
    language: cacheLanguage(options.language),
    source: options.source || "text",
    grade: cacheGrade(options.grade),
  };
}

export async function readSolutionCache(
  input: SolutionCacheKeyInput
): Promise<string | null> {
  if (Date.now() < cacheUnavailableUntil) {
    return null;
  }

  const admin = createSupabaseAdminClient();

  if (!admin) {
    warnFailOpen("read", "SUPABASE_SECRET_KEY is unavailable");
    return null;
  }

  const cacheKey = buildSolutionCacheKey(input);

  try {
    const { data, error } = await admin
      .from(TABLE)
      .select("cache_key, solution, hit_count, expires_at")
      .eq("cache_key", cacheKey)
      .maybeSingle();

    if (error) {
      warnFailOpen("read", error.message);
      markUnavailable(5 * 60 * 1000);
      return null;
    }

    const row = data as CacheRow | null;

    if (!row || typeof row.solution !== "string" || !row.solution.trim()) {
      return null;
    }

    const expiresAt =
      typeof row.expires_at === "string" ? Date.parse(row.expires_at) : NaN;

    if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
      void admin.from(TABLE).delete().eq("cache_key", cacheKey);
      return null;
    }

    const hitCount = typeof row.hit_count === "number" ? row.hit_count : 0;

    void admin
      .from(TABLE)
      .update({ hit_count: hitCount + 1 })
      .eq("cache_key", cacheKey);

    return row.solution;
  } catch (error) {
    warnFailOpen("read", error);
    markUnavailable(60 * 1000);
    return null;
  }
}

export async function writeSolutionCache(
  input: SolutionCacheKeyInput,
  solution: string
): Promise<void> {
  const mathFormat = input.mathFormat === "latex" ? "latex" : "plain";

  if (!passesDeterministicSolutionChecks(solution, mathFormat)) {
    return;
  }

  if (Date.now() < cacheUnavailableUntil) {
    return;
  }

  const admin = createSupabaseAdminClient();

  if (!admin) {
    warnFailOpen("write", "SUPABASE_SECRET_KEY is unavailable");
    return;
  }

  const cacheKey = buildSolutionCacheKey(input);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds() * 1000);
  const source =
    input.source === "photo" || input.source === "practice" ? input.source : "text";

  try {
    const { error } = await admin.from(TABLE).upsert(
      {
        cache_key: cacheKey,
        question_normalized: normalizeQuestionForCache(input.question).slice(0, 2000),
        level: input.level,
        math_format: mathFormat,
        language: (input.language || "en").slice(0, 16),
        source,
        options: {
          grade: input.grade || "",
        },
        solution: solution.slice(0, 20000),
        expires_at: expiresAt.toISOString(),
      },
      { onConflict: "cache_key" }
    );

    if (error) {
      warnFailOpen("write", error.message);
      markUnavailable(5 * 60 * 1000);
    }
  } catch (error) {
    warnFailOpen("write", error);
    markUnavailable(60 * 1000);
  }
}

/** Best-effort per-instance cache so a reused practice token skips OpenAI. */
export function readPracticeTokenMemoryCache(token: string): string | null {
  const key = hashPracticeToken(token);
  const entry = practiceTokenMemory.get(key);

  if (!entry) {
    return null;
  }

  if (entry.expiresAt <= Date.now()) {
    practiceTokenMemory.delete(key);
    return null;
  }

  return entry.solution;
}

export function writePracticeTokenMemoryCache(token: string, solution: string): void {
  if (!token.trim() || !solution.trim()) {
    return;
  }

  if (practiceTokenMemory.size > 5_000) {
    const now = Date.now();
    for (const [key, entry] of practiceTokenMemory) {
      if (entry.expiresAt <= now) {
        practiceTokenMemory.delete(key);
      }
    }
  }

  practiceTokenMemory.set(hashPracticeToken(token), {
    solution,
    expiresAt: Date.now() + 4 * 60 * 60 * 1000,
  });
}
