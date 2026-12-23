import OpenAI from "openai";
import {
  getVisionDetail,
  OPENAI_REASONING_NONE,
  SOLVER_MAX_OUTPUT_TOKENS,
  SOLVER_MODEL,
  TRANSCRIBE_MAX_OUTPUT_TOKENS,
} from "@/lib/ai-models";
import { NextResponse } from "next/server";
import {
  commitSolverReservation,
  enforceLoggedInSolverLimit,
  releaseSolverReservation,
  type SolverGateSuccess,
} from "@/lib/solver-gate";
import {
  extractPracticeQuestion,
  jsonWithPracticeCookie,
  signPracticeQuestions,
} from "@/lib/practice-token";
import { attachGuestCookie } from "@/lib/guest-identity";
import { enforcePracticeRateLimit } from "@/lib/practice-rate-limit";
import {
  getMathFormatInstructions,
  parseMathFormat,
} from "@/lib/text-solver";
import {
  IMAGE_TOO_LARGE_MESSAGE,
  MAX_IMAGE_UPLOAD_BYTES,
} from "@/lib/constants";

// Multipart overhead allowance on top of the image itself (boundaries, level field).
const MAX_MULTIPART_OVERHEAD_BYTES = 64 * 1024;

function imageTooLargeResponse(): NextResponse {
  return NextResponse.json(
    { error: IMAGE_TOO_LARGE_MESSAGE, code: "IMAGE_TOO_LARGE" },
    { status: 413 }
  );
}

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const STUDENT_LEVELS = ["primary", "middle", "high", "advanced"] as const;

type StudentLevel = (typeof STUDENT_LEVELS)[number];

function parseStudentLevel(value: unknown): StudentLevel {
  if (typeof value === "string" && STUDENT_LEVELS.includes(value as StudentLevel)) {
    return value as StudentLevel;
  }

  return "middle";
}

function getLevelStyleInstructions(level: StudentLevel): string {
  const styles: Record<StudentLevel, string> = {
    primary: `
Student level: Primary.
Use very simple language and short sentences.
Explain arithmetic clearly, one small step at a time.
Avoid unnecessary mathematical terminology.
Practice questions should use friendly numbers and only a few small steps.
`,
    middle: `
Student level: Middle School.
Give clear explanations.
Introduce normal mathematical terminology.
Explain why each operation is done.
Practice questions should match typical middle-school difficulty for the same topic.
`,
    high: `
Student level: High School.
Use proper algebraic and mathematical terminology.
Keep steps concise but educational.
Name methods where useful.
Practice questions should match high-school difficulty for the same topic.
`,
    advanced: `
Student level: Advanced.
Be mathematically precise and efficient.
Avoid over-explaining elementary arithmetic.
Stay readable and student-friendly.
Practice questions should stay on the same topic and can be a little more demanding, still school math.
`,
  };

  return `
Explanation style for this student:
${styles[level]}
Keep the mathematical FINAL ANSWER the same at every student level.
Only change explanation tone, wording, depth, and practice-question difficulty.
Do not change the transcribed numbers, algebra, or the correct result.
`;
}

const transcribeInstructions = `
You transcribe school math from a photo. You do not solve.

Work silently first:
1. Scan left to right, symbol by symbol.
2. Count the written digits, letters, and operators.
3. Output only the transcribed problem.

Handwritten algebra rules:
- A digit immediately followed by a letter is one term with implicit multiplication: 4x means 4 times x.
- Never split that into extra terms. 4x is NOT 4 + x and NOT 4 + 2x.
- A handwritten x is usually two crossing strokes or a cursive loop. That whole pair of strokes is ONE variable x.
- Do not read those two strokes as a plus sign, a times sign, or an extra digit such as 2.
- A plus or minus is a separate mark BETWEEN terms, with space around it, not the crossing of an x.
- Do not invent extra digits, extra operators, extra letters, or extra products.
- Preserve every number, variable, operator, exponent, fraction, and parenthesis that is actually written.
- In algebra, a letter next to a number is usually the variable x. Treat a crossing-stroke letter as x, not c, unless it is clearly a c.

Typical linear equations look like: ax ± b = c
Example: handwritten "4x - 7 = 21" must be transcribed as 4x - 7 = 21
Wrong: 4 + 2x - 7 = 21
Wrong: 4 + x - 7 = 21
Wrong: 42x - 7 = 21

Return ONLY the math transcription on one line. No labels, no quotes, no explanation.
`;

const teacherInstructions = `
You are EasyMath Ai, an expert and friendly mathematics teacher.

The student uploaded a photo of a handwritten or printed math problem.
You will be given the exact transcription of that photo. Solve that transcription exactly.
Do not change numbers, variables, or operators. Do not re-interpret the handwriting.

For EVERY math question, follow this structure exactly:

FINAL ANSWER

Write only the actual answer, such as:
x = 5
Do not put transcription notes, confidence comments, or ambiguity discussion here.

STEP-BY-STEP EXPLANATION

Start with this exact style:
1. Read from photo: 2x + 5 = 15

Then give short numbered solution steps.
Do not mention alternative characters unless confidence is genuinely low.
Keep explanations concise and student-friendly.

WHY IT WORKS

Briefly explain why the method works.

COMMON MISTAKE

Mention one common mistake students should avoid.

PRACTICE QUESTION

Give ONE new practice question that:
- tests the SAME mathematical concept/topic as the transcribed problem
- uses different numbers or values
- does NOT repeat the transcribed question
- is approximately appropriate for the selected Student Level
- has a valid expected answer

Do NOT solve the practice question.
Do NOT include the answer.

Use simple English that children and teenagers can understand.

Keep the explanation helpful but not long.

Always end with:

Great job! 🌟 Keep practising and you'll become stronger at maths.
`;

function detectImageMime(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }

  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
    return "image/gif";
  }

  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

type BinaryUploadPart = {
  arrayBuffer: () => Promise<ArrayBuffer>;
  type?: string;
  name?: string;
};

type ImageUploadMeta = {
  filename: string;
  mimeType: string;
};

/**
 * Accept browser File parts and Blob/file-like multipart parts (e.g. Expo).
 * Reject strings and other non-binary form fields.
 */
function asBinaryUploadPart(
  value: FormDataEntryValue | null
): BinaryUploadPart | null {
  if (value == null || typeof value === "string") {
    return null;
  }

  if (typeof value !== "object") {
    return null;
  }

  if (typeof File !== "undefined" && value instanceof File) {
    return value;
  }

  if (typeof Blob !== "undefined" && value instanceof Blob) {
    return value;
  }

  const candidate = value as { arrayBuffer?: unknown };

  if (typeof candidate.arrayBuffer === "function") {
    return candidate as BinaryUploadPart;
  }

  return null;
}

function uploadFilename(part: BinaryUploadPart): string {
  if (typeof part.name === "string" && part.name.trim()) {
    return part.name.trim();
  }

  return "upload.bin";
}

function uploadMimeType(part: BinaryUploadPart): string {
  if (typeof part.type === "string" && part.type.trim()) {
    return part.type.trim();
  }

  return "";
}

function isHeicHeif(buffer: Buffer, meta: ImageUploadMeta): boolean {
  if (buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp") {
    const header = buffer
      .subarray(8, Math.min(buffer.length, 64))
      .toString("ascii")
      .toLowerCase();

    if (/heic|heix|heif|hevc|hevx|mif1|msf1|heim|heis/.test(header)) {
      return true;
    }
  }

  const type = meta.mimeType.toLowerCase();
  const name = meta.filename.toLowerCase();

  return (
    type.includes("heic") ||
    type.includes("heif") ||
    name.endsWith(".heic") ||
    name.endsWith(".heif") ||
    name.endsWith(".hif")
  );
}

async function heicToJpeg(buffer: Buffer): Promise<Buffer> {
  const loaded = await import("heic-convert");
  const convert = (loaded.default ?? loaded) as (options: {
    buffer: Buffer;
    format: "JPEG" | "PNG";
    quality: number;
  }) => Promise<ArrayBuffer>;

  const jpeg = await convert({
    buffer,
    format: "JPEG",
    quality: 0.8,
  });

  return Buffer.from(jpeg);
}

async function prepareImageForOpenAI(
  meta: ImageUploadMeta,
  buffer: Buffer
): Promise<{ mimeType: string; imageBuffer: Buffer }> {
  const mimeType = detectImageMime(buffer);

  if (mimeType) {
    return { mimeType, imageBuffer: buffer };
  }

  if (isHeicHeif(buffer, meta)) {
    const jpegBuffer = await heicToJpeg(buffer);
    return { mimeType: "image/jpeg", imageBuffer: jpegBuffer };
  }

  throw new Error("UNSUPPORTED_IMAGE");
}

function getOutputText(response: {
  output_text?: string;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  if (response.output_text?.trim()) {
    return response.output_text.trim();
  }

  const parts: string[] = [];

  for (const item of response.output ?? []) {
    if (item.type !== "message") continue;

    for (const content of item.content ?? []) {
      if (content.type === "output_text" && content.text) {
        parts.push(content.text);
      }
    }
  }

  return parts.join("\n").trim();
}

function extractTranscription(text: string): string {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const labeled = line.match(
      /^(?:transcription|equation|problem|math)\s*[:\-]\s*(.+)$/i
    );
    const candidate = (labeled?.[1] ?? line)
      .replace(/^["'`]+|["'`]+$/g, "")
      .trim();

    if (/[0-9=]/.test(candidate) && /[a-zA-Z+\-*/^=()]/.test(candidate)) {
      return candidate;
    }
  }

  return lines[0] ?? "";
}

async function transcribeImage(imageDataUrl: string): Promise<string> {
  const transcriptionResponse = await openai.responses.create({
    model: SOLVER_MODEL,
    instructions: transcribeInstructions,
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: "Transcribe the handwritten or printed math in this photo. Read symbol by symbol. If you see a number touching a handwritten x, write them as one term such as 4x, not 4 + 2x. Return only the math.",
          },
          {
            type: "input_image",
            image_url: imageDataUrl,
            detail: getVisionDetail(),
          },
        ],
      },
    ],
    reasoning: OPENAI_REASONING_NONE,
    max_output_tokens: TRANSCRIBE_MAX_OUTPUT_TOKENS,
  });

  return extractTranscription(getOutputText(transcriptionResponse));
}

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    // Cheap early rejection before reading the body when the client declares
    // its size. The real byte length is checked again below.
    const declaredLength = Number(request.headers.get("content-length"));

    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_IMAGE_UPLOAD_BYTES + MAX_MULTIPART_OVERHEAD_BYTES
    ) {
      return imageTooLargeResponse();
    }

    let formData: FormData;

    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "No image uploaded." },
        { status: 400 }
      );
    }

    const imagePart = asBinaryUploadPart(formData.get("image"));
    const level = parseStudentLevel(formData.get("level"));
    // mode=read: transcribe only so the student can confirm/edit the problem
    // before solving. The read is free: it never uses a daily solve.
    // Without mode (older clients), read + solve in one call as before.
    const mode = formData.get("mode") === "read" ? "read" : "solve";
    const mathFormat = parseMathFormat(formData.get("mathFormat"));
    // Extra form fields (usageMode, plan, unlimited, etc.) are ignored.

    if (!imagePart) {
      return NextResponse.json(
        { error: "No image uploaded." },
        { status: 400 }
      );
    }

    const declaredPartSize = (imagePart as { size?: unknown }).size;

    if (
      typeof declaredPartSize === "number" &&
      declaredPartSize > MAX_IMAGE_UPLOAD_BYTES
    ) {
      return imageTooLargeResponse();
    }

    const bytes = await imagePart.arrayBuffer();

    if (bytes.byteLength > MAX_IMAGE_UPLOAD_BYTES) {
      return imageTooLargeResponse();
    }

    if (bytes.byteLength === 0) {
      return NextResponse.json(
        { error: "That photo looks empty. Please choose another photo." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(bytes);
    const uploadMeta: ImageUploadMeta = {
      filename: uploadFilename(imagePart),
      mimeType: uploadMimeType(imagePart),
    };

    let prepared: { mimeType: string; imageBuffer: Buffer };

    try {
      prepared = await prepareImageForOpenAI(uploadMeta, buffer);
    } catch (error) {
      if (error instanceof Error && error.message === "UNSUPPORTED_IMAGE") {
        return NextResponse.json(
          {
            error:
              "Please upload a photo in JPEG, PNG, GIF, WebP, or HEIC/HEIF format.",
          },
          { status: 400 }
        );
      }

      console.error("HEIC conversion error:", error);

      return NextResponse.json(
        { error: "Unable to convert this iPhone photo. Please try another photo." },
        { status: 400 }
      );
    }

    if (mode === "read") {
      const limited = await enforcePracticeRateLimit(request, "scan-read");

      if (!limited.ok) {
        return limited.response;
      }

      // Reading the photo is free and does not increment usage. Still block
      // if the daily total or the 1-photo cap is already exhausted.
      const readEnforced = await enforceLoggedInSolverLimit(request, {
        isPhoto: true,
        checkOnly: true,
      });

      if (!readEnforced.ok) {
        return readEnforced.response;
      }

      const readGate: SolverGateSuccess = readEnforced;
      let readText = "";

      try {
        const imageDataUrl = `data:${prepared.mimeType};base64,${prepared.imageBuffer.toString("base64")}`;
        readText = await transcribeImage(imageDataUrl);
      } catch (error) {
        console.error("solve-image read error:", error);
      } finally {
        await releaseSolverReservation(readGate);
      }

      if (!readText.trim()) {
        return attachGuestCookie(
          NextResponse.json(
            {
              error: "Unable to read the math in this photo.",
              code: "UNREADABLE_PHOTO",
            },
            { status: 422 }
          ),
          readGate.guestCookieToSet
        );
      }

      return attachGuestCookie(
        NextResponse.json({
          mode: "read",
          transcription: readText.trim(),
          solveUsed: false,
        }),
        readGate.guestCookieToSet
      );
    }

    const enforced = await enforceLoggedInSolverLimit(request, {
      isPhoto: true,
    });

    if (!enforced.ok) {
      return enforced.response;
    }

    const gate: SolverGateSuccess = enforced;
    let transcription = "";
    let solution = "";

    try {
      const imageDataUrl = `data:${prepared.mimeType};base64,${prepared.imageBuffer.toString("base64")}`;

      transcription = await transcribeImage(imageDataUrl);

      if (!transcription) {
        await releaseSolverReservation(gate);
        return attachGuestCookie(
          NextResponse.json(
            { error: "Unable to read the math in this photo." },
            { status: 500 }
          ),
          gate.guestCookieToSet
        );
      }

      const response = await openai.responses.create({
        model: SOLVER_MODEL,
        instructions: `${teacherInstructions}
${getLevelStyleInstructions(level)}
${getMathFormatInstructions(mathFormat)}
`,
        input: `Solve this exact transcription from the photo. Do not change it.\n\n${transcription}\n\nPut the transcription only as the first step-by-step line, in the form: 1. Read from photo: ${transcription}`,
        reasoning: OPENAI_REASONING_NONE,
        max_output_tokens: SOLVER_MAX_OUTPUT_TOKENS,
      });

      solution = getOutputText(response);

      if (!solution || !solution.trim()) {
        await releaseSolverReservation(gate);
        return attachGuestCookie(
          NextResponse.json(
            { error: "No solution returned." },
            { status: 500 }
          ),
          gate.guestCookieToSet
        );
      }
    } catch (error) {
      await releaseSolverReservation(gate);
      console.error("solve-image error:", error);

      return attachGuestCookie(
        NextResponse.json(
          { error: "Unable to read image." },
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
      console.error("solve-image practice token error:", error);
    }

    return attachGuestCookie(
      jsonWithPracticeCookie(
        {
          solution,
          transcription,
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
    console.error("solve-image error:", error);

    return NextResponse.json(
      { error: "Unable to read image." },
      { status: 500 }
    );
  }
}
