import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSolutionCacheKey,
  hashPracticeToken,
  normalizeQuestionForCache,
} from "../lib/solution-cache-key.ts";

describe("normalizeQuestionForCache", () => {
  it("trims, collapses whitespace, and folds case", () => {
    assert.equal(
      normalizeQuestionForCache("  2X  +  5 = 15  "),
      "2x + 5 = 15"
    );
  });

  it("normalizes compatibility characters", () => {
    assert.equal(normalizeQuestionForCache("２＋２"), "2+2");
  });
});

describe("buildSolutionCacheKey", () => {
  it("returns a stable 64-char SHA-256 hex key", () => {
    const key = buildSolutionCacheKey({
      question: "2x + 5 = 15",
      level: "middle",
      mathFormat: "latex",
    });

    assert.equal(key.length, 64);
    assert.match(key, /^[a-f0-9]{64}$/);
    assert.equal(
      key,
      buildSolutionCacheKey({
        question: "  2X + 5 = 15 ",
        level: "Middle",
        mathFormat: "LATEX",
      })
    );
  });

  it("changes when level, format, language, source, or grade change", () => {
    const base = {
      question: "2x + 5 = 15",
      level: "middle",
      mathFormat: "plain",
    };
    const original = buildSolutionCacheKey(base);

    assert.notEqual(original, buildSolutionCacheKey({ ...base, level: "high" }));
    assert.notEqual(
      original,
      buildSolutionCacheKey({ ...base, mathFormat: "latex" })
    );
    assert.notEqual(
      original,
      buildSolutionCacheKey({ ...base, language: "ml" })
    );
    assert.notEqual(
      original,
      buildSolutionCacheKey({ ...base, source: "photo" })
    );
    assert.notEqual(original, buildSolutionCacheKey({ ...base, grade: "8" }));
  });
});

describe("hashPracticeToken", () => {
  it("hashes the trimmed token", () => {
    assert.equal(hashPracticeToken(" abc "), hashPracticeToken("abc"));
    assert.equal(hashPracticeToken("abc").length, 64);
  });
});
