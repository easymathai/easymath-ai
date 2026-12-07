import { NextResponse } from "next/server";
import {
  commitSolverReservation,
  enforceLoggedInSolverLimit,
  releaseSolverReservation,
  type SolverGateSuccess,
} from "@/lib/solver-gate";
import {
  parseMathFormat,
  parseStudentLevel,
  solveTextQuestion,
  streamSolveTextQuestion,
} from "@/lib/text-solver";
import {
  extractPracticeQuestion,
  jsonWithPracticeCookie,
  signPracticeQuestions,
} from "@/lib/practice-token";
import { attachGuestCookie } from "@/lib/guest-identity";

export const maxDuration = 60;

function wantsStream(request: Request, body: { stream?: unknown }): boolean {
  if (body.stream === true) return true;
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/event-stream");
}

function sse(data: unknown, event = "message"): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const question = body.question;
    const level = parseStudentLevel(body.level);
    // New clients opt in to LaTeX math; older clients keep plain text.
    const mathFormat = parseMathFormat(body.mathFormat);
    // "photo" = text the student confirmed/edited after the free photo read step.
    const source = body.source === "photo" ? "photo" : "text";

    if (!question || typeof question !== "string" || !question.trim()) {
      return NextResponse.json(
        { error: "Please enter a math question." },
        { status: 400 }
      );
    }

    if (question.length > 2000) {
      return NextResponse.json(
        { error: "That question is too long. Please shorten it and try again." },
        { status: 400 }
      );
    }

    // Always enforce the Free daily solver limit. Client fields such as
    // usageMode, plan, or unlimited are ignored and cannot bypass billing.
    const enforced = await enforceLoggedInSolverLimit(request, {
      isPhoto: source === "photo",
    });

    if (!enforced.ok) {
      return enforced.response;
    }

    const gate: SolverGateSuccess = enforced;

    if (wantsStream(request, body)) {
      const encoder = new TextEncoder();
      let closed = false;
      const stream = new ReadableStream({
        async start(controller) {
          const send = (event: string, data: unknown) => {
            if (closed) return;
            controller.enqueue(encoder.encode(sse(data, event)));
          };
          try {
            let solution = "";
            for await (const delta of streamSolveTextQuestion(question, level, {
              mathFormat,
              source,
            })) {
              solution += delta;
              send("delta", { delta });
            }
            solution = solution.trim();
            if (!solution) {
              await releaseSolverReservation(gate);
              send("error", { error: "Unable to solve the question right now." });
              controller.close();
              closed = true;
              return;
            }
            await commitSolverReservation(gate);
            let practiceQuestion = "";
            let practiceToken: string | null = null;
            let practiceGuestSid: string | null = null;
            try {
              practiceQuestion = extractPracticeQuestion(solution);
              const issued = await signPracticeQuestions(
                request,
                practiceQuestion ? [practiceQuestion] : []
              );
              if (issued.ok) {
                practiceToken = issued.tokens[0] || null;
                practiceGuestSid = issued.guestSidToSet;
              }
            } catch (error) {
              console.error("EasyMath Ai practice token error:", error);
            }
            send("done", {
              solution,
              mathFormat,
              usage: gate.usage ?? null,
              practiceQuestion: practiceQuestion || null,
              practiceToken,
            });
            controller.close();
            closed = true;
            void practiceGuestSid;
          } catch (error) {
            await releaseSolverReservation(gate);
            console.error("EasyMath Ai API error:", error);
            send("error", { error: "Unable to solve the question right now." });
            try {
              controller.close();
            } catch {
              // already closed
            }
            closed = true;
          }
        },
      });

      const response = new NextResponse(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
      return attachGuestCookie(response, gate.guestCookieToSet);
    }

    let solution = "";

    try {
      solution = await solveTextQuestion(question, level, { mathFormat, source });

      if (!solution.trim()) {
        await releaseSolverReservation(gate);

        return attachGuestCookie(
          NextResponse.json(
            { error: "Unable to solve the question right now." },
            { status: 500 }
          ),
          gate.guestCookieToSet
        );
      }
    } catch (error) {
      await releaseSolverReservation(gate);

      console.error("EasyMath Ai API error:", error);

      return attachGuestCookie(
        NextResponse.json(
          { error: "Unable to solve the question right now." },
          { status: 500 }
        ),
        gate.guestCookieToSet
      );
    }

    // Valid solution: credit stays consumed. Never release after this point.
    await commitSolverReservation(gate);

    let practiceQuestion = "";
    let practiceToken: string | null = null;
    let practiceGuestSid: string | null = null;

    try {
      practiceQuestion = extractPracticeQuestion(solution);
      const issued = await signPracticeQuestions(
        request,
        practiceQuestion ? [practiceQuestion] : []
      );

      if (issued.ok) {
        practiceToken = issued.tokens[0] || null;
        practiceGuestSid = issued.guestSidToSet;
      }
    } catch (error) {
      console.error("EasyMath Ai practice token error:", error);
    }

    return attachGuestCookie(
      jsonWithPracticeCookie(
        {
          solution,
          mathFormat,
          usage: gate.usage ?? null,
          practiceQuestion: practiceQuestion || null,
          practiceToken,
        },
        practiceGuestSid
      ),
      gate.guestCookieToSet
    );
  } catch (error) {
    console.error("EasyMath Ai API error:", error);

    return NextResponse.json(
      { error: "Unable to solve the question right now." },
      { status: 500 }
    );
  }
}
