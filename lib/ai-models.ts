/**
 * OpenAI model names, overridable with server-only env vars so a future
 * deprecation can be handled without a code change.
 * gpt-5-mini and gpt-5-nano were deprecated (Dec 2026).
 */
export const SOLVER_MODEL = process.env.SOLVER_MODEL?.trim() || "gpt-5.4-mini";

export const SUPPORT_MODEL =
  process.env.SUPPORT_CHAT_MODEL?.trim() || "gpt-5.4-nano";

/** Practice generate/check — cheaper nano model; override with PRACTICE_MODEL. */
export const PRACTICE_MODEL =
  process.env.PRACTICE_MODEL?.trim() || "gpt-5.4-nano";

/** Lowest reasoning effort accepted by gpt-5.4-mini / gpt-5.4-nano. */
export const OPENAI_REASONING_NONE = { effort: "none" as const };

/**
 * Output-token caps. Generous enough that a full EasyMath explanation never
 * truncates, but bounded so a runaway completion cannot burn extra tokens.
 */
export const SOLVER_MAX_OUTPUT_TOKENS = 2500;
export const CHECKER_MAX_OUTPUT_TOKENS = 2500;
export const TRANSCRIBE_MAX_OUTPUT_TOKENS = 256;
export const PRACTICE_GENERATE_MAX_OUTPUT_TOKENS = 800;
export const PRACTICE_CHECK_MAX_OUTPUT_TOKENS = 400;
export const SUPPORT_MAX_OUTPUT_TOKENS = 500;

export type VisionDetail = "low" | "high" | "auto";

export function parseVisionDetail(value: unknown): VisionDetail {
  if (value === "low" || value === "high" || value === "auto") {
    return value;
  }

  return "auto";
}

/** OpenAI vision `detail` for photo transcription. Default "auto". */
export function getVisionDetail(): VisionDetail {
  return parseVisionDetail(process.env.VISION_DETAIL?.trim().toLowerCase());
}
