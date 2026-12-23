import { createHash } from "crypto";

export type SolutionCacheKeyInput = {
  question: string;
  level: string;
  mathFormat: string;
  language?: string | null;
  source?: string | null;
  grade?: string | null;
};

/**
 * Normalize a question so equivalent student input shares one cache row.
 * Whitespace, compatibility characters, and letter case are folded; the
 * mathematical content is otherwise preserved.
 */
export function normalizeQuestionForCache(question: string): string {
  return question.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeCachePart(value: string | null | undefined, fallback: string): string {
  const trimmed = (value ?? "").normalize("NFKC").trim().toLowerCase();
  return trimmed || fallback;
}

/** Stable SHA-256 hex key for a cached solution. */
export function buildSolutionCacheKey(input: SolutionCacheKeyInput): string {
  const payload = [
    normalizeQuestionForCache(input.question),
    normalizeCachePart(input.level, "middle"),
    normalizeCachePart(input.mathFormat, "plain"),
    normalizeCachePart(input.language, "en"),
    normalizeCachePart(input.source, "text"),
    normalizeCachePart(input.grade, ""),
  ].join("\n");

  return createHash("sha256").update(payload, "utf8").digest("hex");
}

export function hashPracticeToken(token: string): string {
  return createHash("sha256").update(token.trim(), "utf8").digest("hex");
}
