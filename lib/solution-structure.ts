/**
 * Fast deterministic checks for EasyMath solver output, plus the
 * SOLVER_CHECKER_MODE switch that decides when the OpenAI checker runs.
 */

export const REQUIRED_SOLUTION_HEADINGS = [
  "FINAL ANSWER",
  "STEP-BY-STEP EXPLANATION",
  "WHY IT WORKS",
  "COMMON MISTAKE",
  "PRACTICE QUESTION",
] as const;

export const SOLUTION_CLOSING_LINE =
  "Great job! 🌟 Keep practising and you'll become stronger at maths.";

export type SolverCheckerMode = "conditional" | "always" | "off";

export function parseSolverCheckerMode(value: unknown): SolverCheckerMode {
  if (typeof value !== "string") {
    return "conditional";
  }

  const normalized = value.trim().toLowerCase();

  if (normalized === "always" || normalized === "off" || normalized === "conditional") {
    return normalized;
  }

  return "conditional";
}

export function getSolverCheckerMode(): SolverCheckerMode {
  return parseSolverCheckerMode(process.env.SOLVER_CHECKER_MODE);
}

function headingIndex(text: string, heading: string, from: number): number {
  return text.indexOf(heading, from);
}

function sectionBody(text: string, heading: string, nextHeading: string | null): string {
  const start = text.indexOf(heading);

  if (start === -1) {
    return "";
  }

  const bodyStart = start + heading.length;
  const end = nextHeading ? text.indexOf(nextHeading, bodyStart) : text.length;

  return text.slice(bodyStart, end === -1 ? text.length : end).trim();
}

function looksLikeNonMathAnswer(finalAnswer: string): boolean {
  return /not a math/i.test(finalAnswer);
}

function hasBalancedLatexDollars(text: string): boolean {
  let dollars = 0;

  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "\\") {
      i += 1;
      continue;
    }

    if (text[i] === "$") {
      dollars += 1;
    }
  }

  return dollars % 2 === 0;
}

/**
 * True when the first solver response already looks like a complete EasyMath
 * solution: non-empty, required headings in order, a final answer, a practice
 * question, the closing line, and (when LaTeX was requested) usable math markup.
 */
export function passesDeterministicSolutionChecks(
  text: string,
  mathFormat: "plain" | "latex" = "plain"
): boolean {
  const trimmed = text.trim();

  if (!trimmed) {
    return false;
  }

  let lastIndex = -1;

  for (const heading of REQUIRED_SOLUTION_HEADINGS) {
    const index = headingIndex(trimmed, heading, lastIndex + 1);

    if (index === -1 || index < lastIndex) {
      return false;
    }

    lastIndex = index;
  }

  if (!trimmed.includes(SOLUTION_CLOSING_LINE)) {
    return false;
  }

  const finalAnswer = sectionBody(trimmed, "FINAL ANSWER", "STEP-BY-STEP EXPLANATION");
  const steps = sectionBody(
    trimmed,
    "STEP-BY-STEP EXPLANATION",
    "WHY IT WORKS"
  );
  const practice = sectionBody(trimmed, "PRACTICE QUESTION", null).replace(
    /Great job![\s\S]*$/,
    ""
  ).trim();

  if (!finalAnswer || !steps || !practice) {
    return false;
  }

  if (mathFormat === "latex" && !looksLikeNonMathAnswer(finalAnswer)) {
    if (!trimmed.includes("$")) {
      return false;
    }

    if (!hasBalancedLatexDollars(trimmed)) {
      return false;
    }
  }

  return true;
}

/**
 * Whether the OpenAI checkSolution call should run for this first-pass output.
 */
export function shouldRunOpenAIChecker(
  solution: string,
  mathFormat: "plain" | "latex" = "plain",
  mode: SolverCheckerMode = getSolverCheckerMode()
): boolean {
  if (mode === "off") {
    return false;
  }

  if (mode === "always") {
    return true;
  }

  return !passesDeterministicSolutionChecks(solution, mathFormat);
}
