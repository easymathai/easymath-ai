import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseSolverCheckerMode,
  passesDeterministicSolutionChecks,
  shouldRunOpenAIChecker,
} from "../lib/solution-structure.ts";

const VALID_PLAIN = `
FINAL ANSWER

x = 5

STEP-BY-STEP EXPLANATION

1. Subtract 5 from both sides.
2. Divide by 2.

WHY IT WORKS

Doing the same operation on both sides keeps the equation balanced.

COMMON MISTAKE

Forgetting to divide both sides by 2.

PRACTICE QUESTION

Solve 3x + 4 = 19.

Great job! 🌟 Keep practising and you'll become stronger at maths.
`.trim();

const VALID_LATEX = `
FINAL ANSWER

$x = 5$

STEP-BY-STEP EXPLANATION

1. Subtract 5 from both sides: $2x = 10$
Why: subtraction keeps both sides equal.

WHY IT WORKS

Inverse operations undo each other.

COMMON MISTAKE

Dividing only one side by 2.

PRACTICE QUESTION

Solve $3x + 4 = 19$.

Great job! 🌟 Keep practising and you'll become stronger at maths.
`.trim();

describe("passesDeterministicSolutionChecks", () => {
  it("accepts a complete plain solution", () => {
    assert.equal(passesDeterministicSolutionChecks(VALID_PLAIN, "plain"), true);
  });

  it("accepts a complete latex solution", () => {
    assert.equal(passesDeterministicSolutionChecks(VALID_LATEX, "latex"), true);
  });

  it("rejects empty, missing headings, or a missing final answer", () => {
    assert.equal(passesDeterministicSolutionChecks("", "plain"), false);
    assert.equal(
      passesDeterministicSolutionChecks("FINAL ANSWER\n\nx = 5", "plain"),
      false
    );
    assert.equal(
      passesDeterministicSolutionChecks(
        VALID_PLAIN.replace("x = 5", "   "),
        "plain"
      ),
      false
    );
  });

  it("rejects latex output that has no math markup", () => {
    assert.equal(passesDeterministicSolutionChecks(VALID_PLAIN, "latex"), false);
  });
});

describe("shouldRunOpenAIChecker", () => {
  it("defaults to conditional: skip checker when structure is valid", () => {
    assert.equal(parseSolverCheckerMode(undefined), "conditional");
    assert.equal(parseSolverCheckerMode("conditional"), "conditional");
    assert.equal(
      shouldRunOpenAIChecker(VALID_PLAIN, "plain", "conditional"),
      false
    );
    assert.equal(
      shouldRunOpenAIChecker("incomplete", "plain", "conditional"),
      true
    );
  });

  it("always runs the checker in always mode and never in off mode", () => {
    assert.equal(parseSolverCheckerMode("always"), "always");
    assert.equal(parseSolverCheckerMode("off"), "off");
    assert.equal(shouldRunOpenAIChecker(VALID_PLAIN, "plain", "always"), true);
    assert.equal(shouldRunOpenAIChecker("incomplete", "plain", "off"), false);
  });
});
