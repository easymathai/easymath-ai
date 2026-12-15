"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { authHeaders } from "@/lib/client-auth";
import { CHAPTER_STATUS_LABELS, getCurriculum, getGrade, isFreePreviewChapter, type ChapterStatus } from "@/lib/syllabus";
import {
  computeCoverage,
  fetchLearnProgress,
  readLearnTrack,
  type LearnProgressRow,
  type LearnTrack,
} from "@/lib/learn-client";

type Theme = { text: string; muted: string; border: string };

const STATUS_COLORS: Record<ChapterStatus, { light: [string, string]; dark: [string, string] }> = {
  completed: { light: ["#047857", "#ecfdf5"], dark: ["#86EFAC", "rgba(16,185,129,0.12)"] },
  in_progress: { light: ["#b45309", "#fffbeb"], dark: ["#FCD34D", "rgba(245,158,11,0.12)"] },
  not_started: { light: ["#64748b", "transparent"], dark: ["#94a3b8", "transparent"] },
};

/** Syllabus coverage for the student's current grade, shown on the Progress section. */
export default function LearnCoverageCard({
  darkMode,
  theme,
  signedIn,
  style,
}: {
  darkMode: boolean;
  theme: Theme;
  signedIn: boolean;
  style?: CSSProperties;
}) {
  const [track, setTrack] = useState<LearnTrack | null>(null);
  const [rows, setRows] = useState<LearnProgressRow[] | null>(null);
  const [opensAll, setOpensAll] = useState(false);

  useEffect(() => {
    const saved = readLearnTrack();
    // localStorage is only available after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTrack(saved);
    if (!signedIn || !saved) return;
    let cancelled = false;
    void fetchLearnProgress(saved.curriculum, saved.grade).then((data) => {
      if (!cancelled) setRows(data ?? []);
    });
    void (async () => {
      try {
        const response = await fetch("/api/learn/access", {
          headers: await authHeaders(),
          cache: "no-store",
        });
        if (!response.ok || cancelled) return;
        const data = (await response.json()) as { opensAll?: boolean };
        if (!cancelled) setOpensAll(data.opensAll === true);
      } catch {
        // Leave later chapters marked Pro.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const curriculum = track ? getCurriculum(track.curriculum) : null;
  const grade = track ? getGrade(track.curriculum, track.grade) : null;
  const link: CSSProperties = { color: darkMode ? "#a78bfa" : "#7C3AED", fontWeight: 800, textDecoration: "none" };
  const heading: CSSProperties = { fontSize: "13px", fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color: theme.muted };

  if (!curriculum || !grade || grade.pending) {
    return (
      <div className="em-card" style={style}>
        <div style={heading}>Syllabus coverage</div>
        <p style={{ margin: "10px 0 12px", color: theme.muted, fontWeight: 600, lineHeight: 1.5 }}>
          Pick your board and grade in Syllabus to track how much of your syllabus you have covered.
        </p>
        <Link href="/learn" style={link}>Open Syllabus →</Link>
      </div>
    );
  }

  const coverage = computeCoverage(grade.chapters, rows ?? []);

  return (
    <div className="em-card" style={style}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
        <div style={heading}>Syllabus coverage · {curriculum.shortName} Grade {grade.grade}</div>
        <Link href={"/learn/" + curriculum.id + "/" + grade.grade} style={link}>Open chapters →</Link>
      </div>
      {signedIn ? (
        <>
          <div style={{ marginTop: 8, fontSize: "26px", fontWeight: 900, color: theme.text }}>
            {coverage.completed} of {coverage.total} chapters · {coverage.percent}%
          </div>
          <div style={{ marginTop: 10, height: 10, borderRadius: 999, background: darkMode ? "#1e293b" : "#e9e5ff", overflow: "hidden" }}>
            <div style={{ width: coverage.percent + "%", height: "100%", background: "linear-gradient(90deg,#7C3AED,#2563EB)" }} />
          </div>
          <div style={{ marginTop: 8, color: theme.muted, fontSize: "13.5px", fontWeight: 700 }}>
            ✓ {coverage.completed} completed · ◐ {coverage.inProgress} in progress · ○ {coverage.total - coverage.completed - coverage.inProgress} not started
          </div>
          <div style={{ marginTop: 14, display: "grid", gap: 6, maxHeight: 320, overflowY: "auto" }}>
            {grade.chapters.map((chapter) => {
              const status = coverage.statuses[chapter.slug];
              const locked = !opensAll && !isFreePreviewChapter(grade.chapters, chapter);
              const [color, bg] = STATUS_COLORS[status][darkMode ? "dark" : "light"];
              const row = rows?.find((item) => item.chapter_slug === chapter.slug);
              return (
                <Link
                  key={chapter.slug}
                  href={"/learn/" + curriculum.id + "/" + grade.grade + "/" + chapter.slug}
                  aria-label={locked ? chapter.title + ", part of Pro" : undefined}
                  style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", padding: "8px 10px", border: "1px solid " + (locked ? (darkMode ? "rgba(124,58,237,0.45)" : "#e4dbff") : theme.border), borderRadius: 12, color: theme.text, textDecoration: "none", fontSize: "14px", fontWeight: 700 }}
                >
                  <span style={{ minWidth: 0 }}>
                    {chapter.number}. {chapter.title}
                    {!opensAll && !locked && (
                      <span style={{ color: theme.muted, fontWeight: 600 }}> · Free to try</span>
                    )}
                    {row?.best_test_percent != null && (
                      <span style={{ color: theme.muted, fontWeight: 600 }}> · best test {row.best_test_percent}%</span>
                    )}
                  </span>
                  <span style={{ flexShrink: 0, color: locked ? (darkMode ? "#c4b5fd" : "#6d28d9") : color, background: locked ? (darkMode ? "rgba(124,58,237,0.18)" : "#f5f3ff") : bg, border: locked || status === "not_started" ? "1px solid " + (locked ? (darkMode ? "rgba(124,58,237,0.45)" : "#e4dbff") : theme.border) : "none", borderRadius: 999, padding: "3px 9px", fontSize: "12px", fontWeight: 800 }}>
                    {locked ? "Pro" : CHAPTER_STATUS_LABELS[status]}
                  </span>
                </Link>
              );
            })}
          </div>
        </>
      ) : (
        <p style={{ margin: "10px 0 0", color: theme.muted, fontWeight: 600, lineHeight: 1.5 }}>
          Log in to save chapter tests and practice. The first chapter of this grade is free to try. Later chapters are part of Pro.
        </p>
      )}
    </div>
  );
}
