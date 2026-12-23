import { NextResponse } from "next/server";
import {
  parseMathFormat,
  parseStudentLevel,
  solveTextQuestion,
} from "@/lib/text-solver";
import { verifyPracticeToken } from "@/lib/practice-token";
import {
  enforcePracticeRateLimit,
  withPracticeGuestCookie,
} from "@/lib/practice-rate-limit";
import {
  readPracticeTokenMemoryCache,
  readSolutionCache,
  solutionCacheInputFromRequest,
  writePracticeTokenMemoryCache,
  writeSolutionCache,
} from "@/lib/solution-cache";

/**
 * Practice Mode "Show Solution" — dedicated route, never counts toward the
 * Free daily solver limit. Exemption is by this endpoint, not a client flag.
 * A signed practice token from generate-practice (or a solver PRACTICE QUESTION)
 * is required so arbitrary questions cannot be solved for free here.
 *
 * Abuse controls:
 * - enforcePracticeRateLimit("practice-solution")
 * - solution cache + per-token memory cache so a reused 4-hour token does not
 *   trigger another OpenAI call for the same question.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const question = body.question;
    const level = parseStudentLevel(body.level);
    const mathFormat = parseMathFormat(body.mathFormat);
    const verified = await verifyPracticeToken(
      request,
      question,
      body.practiceToken
    );

    if (!verified.ok) {
      return NextResponse.json(
        { error: verified.error },
        { status: verified.status }
      );
    }

    const limited = await enforcePracticeRateLimit(request, "practice-solution");

    if (!limited.ok) {
      return limited.response;
    }

    const practiceToken =
      typeof body.practiceToken === "string" ? body.practiceToken : "";
    const cacheInput = solutionCacheInputFromRequest({
      question: typeof question === "string" ? question : "",
      level,
      mathFormat,
      source: "text",
      language: body.lang,
      grade: body.grade,
    });

    try {
      const cached =
        (practiceToken ? readPracticeTokenMemoryCache(practiceToken) : null) ||
        (await readSolutionCache(cacheInput));

      if (cached?.trim()) {
        if (practiceToken) {
          writePracticeTokenMemoryCache(practiceToken, cached);
        }

        return withPracticeGuestCookie(
          NextResponse.json({ solution: cached }),
          limited.guestCookieToSet
        );
      }

      const solution = await solveTextQuestion(question, level, {
        mathFormat,
      });

      if (!solution.trim()) {
        return withPracticeGuestCookie(
          NextResponse.json(
            { error: "Unable to solve the question right now." },
            { status: 500 }
          ),
          limited.guestCookieToSet
        );
      }

      await writeSolutionCache(cacheInput, solution);

      if (practiceToken) {
        writePracticeTokenMemoryCache(practiceToken, solution);
      }

      return withPracticeGuestCookie(
        NextResponse.json({ solution }),
        limited.guestCookieToSet
      );
    } catch (error) {
      console.error("EasyMath Ai practice solution error:", error);

      return withPracticeGuestCookie(
        NextResponse.json(
          { error: "Unable to solve the question right now." },
          { status: 500 }
        ),
        limited.guestCookieToSet
      );
    }
  } catch (error) {
    console.error("EasyMath Ai practice solution error:", error);

    return NextResponse.json(
      { error: "Unable to solve the question right now." },
      { status: 500 }
    );
  }
}
