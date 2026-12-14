/**
 * OpenAI model names, overridable with server-only env vars so a future
 * deprecation can be handled without a code change.
 * gpt-5-mini and gpt-5-nano were deprecated (Dec 2026).
 */
export const SOLVER_MODEL = process.env.SOLVER_MODEL?.trim() || "gpt-5.4-mini";

export const SUPPORT_MODEL =
  process.env.SUPPORT_CHAT_MODEL?.trim() || "gpt-5.4-nano";
