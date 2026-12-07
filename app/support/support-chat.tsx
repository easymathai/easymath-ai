"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { authHeaders, readAuthState } from "@/lib/client-auth";
import { DEFAULT_SUPPORT_EMAIL } from "@/lib/support";

type Turn = { role: "user" | "assistant"; content: string };

const MAX_CHARS = 500;
const SUGGESTIONS = [
  "How many free solves do I get?",
  "I forgot my password",
  "How do I delete my account?",
  "Is there an iPhone app?",
];

const WELCOME =
  "Hi! I'm EasyMath Ai Support. Ask me about plans, signing in, scanning or typing a problem, privacy, or the apps. For math problems, use the Solve tab.";

function linkify(text: string): ReactNode[] {
  return text.split(/(https?:\/\/[^\s)]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" style={{ color: "#93c5fd", fontWeight: 700 }}>
        {part}
      </a>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

export default function SupportChat({ supportEmail = DEFAULT_SUPPORT_EMAIL }: { supportEmail?: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    let alive = true;
    readAuthState()
      .then((state) => {
        if (alive) setUserEmail(state.user?.email ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [turns, busy]);

  async function send(raw: string) {
    const text = raw.trim().slice(0, MAX_CHARS);
    if (!text || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const next: Turn[] = [...turns, { role: "user", content: text }];
    setTurns(next);
    setInput("");
    try {
      const headers = await authHeaders({ "Content-Type": "application/json" });
      const response = await fetch("/api/support-chat", {
        method: "POST",
        headers,
        body: JSON.stringify({ messages: next.slice(-6) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.reply !== "string") {
        setError(typeof data.error === "string" ? data.error : "Something went wrong. Please try again.");
      } else {
        setTurns([...next, { role: "assistant", content: data.reply }]);
      }
    } catch {
      setError("We couldn't reach support chat. Check your connection, or tap “Email support”.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function emailSupport() {
    const lastQuestion = [...turns].reverse().find((t) => t.role === "user")?.content || input.trim();
    const lines = [
      "Hi EasyMath Ai Support,",
      "",
      lastQuestion ? `My question: ${lastQuestion}` : "My question:",
      "",
      userEmail ? `Account email: ${userEmail}` : "Signed in: no (guest)",
    ];
    const href = `mailto:${supportEmail}?subject=${encodeURIComponent("EasyMath Ai support")}&body=${encodeURIComponent(lines.join("\n"))}`;
    window.location.href = href;
  }

  return (
    <section
      aria-label="EasyMath Ai Support chat"
      style={{
        border: "1px solid #334155",
        borderRadius: "20px",
        background: "linear-gradient(160deg, rgba(76,29,149,0.35), rgba(30,41,59,0.9))",
        padding: "18px",
        margin: "4px 0 22px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18, letterSpacing: "-0.02em", color: "#f8fafc" }}>EasyMath Ai Support</div>
          <div style={{ color: "#94a3b8", fontSize: 13, fontWeight: 600 }}>
            AI help for EasyMath questions. Not for math problems — use the Solve tab.
          </div>
        </div>
        <button
          type="button"
          onClick={emailSupport}
          style={{
            border: "1px solid #7c3aed",
            background: "linear-gradient(135deg,#7C3AED,#2563EB)",
            color: "#fff",
            fontWeight: 800,
            fontSize: 14,
            padding: "10px 16px",
            borderRadius: 999,
            cursor: "pointer",
          }}
        >
          ✉️ Email support
        </button>
      </div>

      <div
        role="log"
        aria-live="polite"
        style={{
          marginTop: 14,
          maxHeight: 340,
          minHeight: 120,
          overflowY: "auto",
          display: "grid",
          gap: 10,
          paddingRight: 4,
        }}
      >
        <Bubble role="assistant">{WELCOME}</Bubble>
        {turns.map((turn, i) => (
          <Bubble key={i} role={turn.role}>
            {turn.role === "assistant" ? linkify(turn.content) : turn.content}
          </Bubble>
        ))}
        {busy && <Bubble role="assistant">Typing…</Bubble>}
        <div ref={endRef} />
      </div>

      {turns.length === 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void send(s)}
              disabled={busy}
              style={{
                border: "1px solid #475569",
                background: "#1e293b",
                color: "#e2e8f0",
                fontSize: 14,
                fontWeight: 700,
                padding: "8px 12px",
                borderRadius: 999,
                cursor: "pointer",
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" style={{ marginTop: 10, color: "#fca5a5", fontSize: 14, fontWeight: 600 }}>
          {error}
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
        style={{ display: "flex", gap: 8, marginTop: 12 }}
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value.slice(0, MAX_CHARS))}
          placeholder="Ask about plans, sign-in, photos, privacy…"
          aria-label="Your support question"
          maxLength={MAX_CHARS}
          style={{
            flex: 1,
            minWidth: 0,
            border: "1px solid #475569",
            background: "#0f172a",
            color: "#f8fafc",
            borderRadius: 12,
            padding: "12px 14px",
            fontSize: 16,
          }}
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          style={{
            border: "none",
            background: busy || !input.trim() ? "#475569" : "linear-gradient(135deg,#7C3AED,#2563EB)",
            color: "#fff",
            fontWeight: 800,
            fontSize: 15,
            padding: "0 18px",
            borderRadius: 12,
            cursor: busy || !input.trim() ? "not-allowed" : "pointer",
          }}
        >
          Send
        </button>
      </form>
      <div style={{ color: "#64748b", fontSize: 13, marginTop: 8 }}>
        AI replies can be wrong. Please don&apos;t share passwords or card numbers.
      </div>
    </section>
  );
}

function Bubble({ role, children }: { role: "user" | "assistant"; children: ReactNode }) {
  const mine = role === "user";
  return (
    <div style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
      <div
        style={{
          maxWidth: "88%",
          padding: "10px 14px",
          borderRadius: mine ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
          background: mine ? "linear-gradient(135deg,#7C3AED,#2563EB)" : "#1e293b",
          border: mine ? "none" : "1px solid #334155",
          color: mine ? "#fff" : "#e2e8f0",
          fontSize: 15,
          lineHeight: 1.55,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
        }}
      >
        {children}
      </div>
    </div>
  );
}
