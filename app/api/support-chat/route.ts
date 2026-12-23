import OpenAI from "openai";
import { NextResponse } from "next/server";
import { enforcePracticeRateLimit } from "@/lib/practice-rate-limit";
import { attachGuestCookie } from "@/lib/guest-identity";
import {
  OPENAI_REASONING_NONE,
  SUPPORT_MAX_OUTPUT_TOKENS,
  SUPPORT_MODEL,
} from "@/lib/ai-models";
import { SUPPORT_SYSTEM_PROMPT } from "@/lib/support-knowledge";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_MESSAGE_CHARS = 500;
const MAX_HISTORY = 6;
// Light, cheap model; override with SUPPORT_CHAT_MODEL if needed.
const MODEL = SUPPORT_MODEL;

const FALLBACK =
  "Sorry, I couldn't answer that just now. Please try again, or tap “Email support” and we'll help.";

type ChatTurn = { role: "user" | "assistant"; content: string };

function cleanTurns(value: unknown): ChatTurn[] {
  if (!Array.isArray(value)) return [];
  const turns: ChatTurn[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") continue;
    const text = content.trim().slice(0, MAX_MESSAGE_CHARS);
    if (text) turns.push({ role, content: text });
  }
  return turns.slice(-MAX_HISTORY);
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: FALLBACK }, { status: 503 });
    }

    let body: { messages?: unknown };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Please type a question." }, { status: 400 });
    }

    const rawLast = Array.isArray(body.messages)
      ? (body.messages[body.messages.length - 1] as { content?: unknown } | undefined)
      : undefined;
    if (typeof rawLast?.content === "string" && rawLast.content.trim().length > MAX_MESSAGE_CHARS) {
      return NextResponse.json(
        { error: `Please keep your message under ${MAX_MESSAGE_CHARS} characters.` },
        { status: 400 }
      );
    }

    const turns = cleanTurns(body.messages);
    if (turns.length === 0 || turns[turns.length - 1].role !== "user") {
      return NextResponse.json({ error: "Please type a question." }, { status: 400 });
    }

    // Per-user / per-guest / per-IP limits (shared with the other abuse caps).
    const limited = await enforcePracticeRateLimit(request, "support-chat");
    if (!limited.ok) {
      return limited.response;
    }

    const openai = new OpenAI({ apiKey });
    const response = await openai.responses.create(
      {
        model: MODEL,
        instructions: SUPPORT_SYSTEM_PROMPT,
        input: turns.map((turn) => ({ role: turn.role, content: turn.content })),
        // gpt-5.4-nano does not accept "minimal"; "none" is its lowest effort.
        reasoning: OPENAI_REASONING_NONE,
        max_output_tokens: SUPPORT_MAX_OUTPUT_TOKENS,
      },
      { timeout: 20_000 }
    );

    const reply = (response.output_text || "").trim();

    return attachGuestCookie(
      NextResponse.json({ reply: reply || FALLBACK }),
      limited.guestCookieToSet
    );
  } catch (error) {
    console.error("support-chat error:", error);
    return NextResponse.json({ error: FALLBACK }, { status: 500 });
  }
}
