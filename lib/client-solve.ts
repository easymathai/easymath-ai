/**
 * Web client helper for /api/solve.
 * Prefers a streamed response so the answer can appear before the full write-up
 * is finished. Falls back to the original JSON body for older deployments.
 */
export type SolveRequest = {
  question: string;
  level: string;
  mathFormat: "latex" | "plain";
  source: "text" | "photo";
};

export type SolveUsage = {
  used?: number;
  limit?: number | null;
  photoUsed?: number;
  photoLimit?: number | null;
};

export type SolveSuccess = {
  solution?: string;
  mathFormat?: string;
  usage?: SolveUsage | null;
  practiceQuestion?: string | null;
  practiceToken?: string | null;
};

export type SolveFailure = {
  error?: string;
  code?: string;
  usage?: SolveUsage | null;
};

async function readJson(response: Response): Promise<SolveSuccess & SolveFailure> {
  return (await response.json()) as SolveSuccess & SolveFailure;
}

export async function postSolveQuestion(
  headers: HeadersInit,
  body: SolveRequest,
  onDelta?: (text: string) => void
): Promise<{ ok: boolean; status: number; data: SolveSuccess & SolveFailure }> {
  const response = await fetch("/api/solve", {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
      Accept: "text/event-stream, application/json",
    },
    body: JSON.stringify({ ...body, stream: true }),
  });

  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("text/event-stream") || !response.body) {
    const data = await readJson(response);
    return { ok: response.ok, status: response.status, data };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let donePayload: (SolveSuccess & SolveFailure) | null = null;
  let streamError: string | null = null;

  const consume = (chunk: string) => {
    buffer += chunk;
    const parts = buffer.split("\n\n");
    buffer = parts.pop() || "";
    for (const part of parts) {
      let event = "message";
      const dataLines: string[] = [];
      for (const line of part.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) continue;
      try {
        const payload = JSON.parse(dataLines.join("\n")) as {
          delta?: string;
          solution?: string;
          error?: string;
        } & SolveSuccess;
        if (event === "delta" && payload.delta) {
          text += payload.delta;
          onDelta?.(text);
        } else if (event === "done") {
          donePayload = payload;
          if (payload.solution) {
            text = payload.solution;
            onDelta?.(text);
          }
        } else if (event === "error") {
          streamError = payload.error || "Unable to solve the question right now.";
        }
      } catch {
        // ignore malformed packets
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    consume(decoder.decode(value, { stream: true }));
  }
  consume(decoder.decode());

  if (streamError) {
    return {
      ok: false,
      status: response.ok ? 500 : response.status,
      data: { error: streamError },
    };
  }

  const data = donePayload || { solution: text };
  return { ok: Boolean(data.solution), status: response.status, data };
}
