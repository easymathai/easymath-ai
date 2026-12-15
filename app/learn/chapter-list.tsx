"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CHAPTER_PASS_PERCENT,
  CHAPTER_STATUS_LABELS,
  isFreePreviewChapter,
  type CurriculumId,
  type SyllabusChapter,
} from "@/lib/syllabus";
import {
  computeCoverage,
  fetchLearnProgress,
  isSignedIn,
  saveLearnTrack,
  type LearnProgressRow,
} from "@/lib/learn-client";

export function StatusPill({ status }: { status: keyof typeof CHAPTER_STATUS_LABELS }) {
  const icon = status === "completed" ? "✓" : status === "in_progress" ? "◐" : "○";
  return (
    <span className={"lr-pill is-" + status}>
      <span aria-hidden="true">{icon}</span>
      {CHAPTER_STATUS_LABELS[status]}
    </span>
  );
}

export function CoverageSummary({
  title,
  coverage,
  signedIn,
}: {
  title: string;
  coverage: ReturnType<typeof computeCoverage>;
  signedIn: boolean;
}) {
  return (
    <div className="lr-coverage">
      <div className="lr-coverage-head">
        <div>
          <div className="lr-note" style={{ fontWeight: 800 }}>{title}</div>
          <div className="lr-coverage-num">
            {coverage.completed} of {coverage.total} chapters · {coverage.percent}%
          </div>
        </div>
        {!signedIn && (
          <div className="lr-note">
            <Link href="/?auth=login">Log in</Link> to save your progress.
          </div>
        )}
      </div>
      <div className="lr-bar" aria-label={coverage.percent + "% of the syllabus completed"}>
        <span style={{ width: Math.max(coverage.percent, coverage.completed ? 3 : 0) + "%" }} />
      </div>
      <div className="lr-legend">
        <span>✓ {coverage.completed} completed</span>
        <span>◐ {coverage.inProgress} in progress</span>
        <span>○ {coverage.total - coverage.completed - coverage.inProgress} not started</span>
        <span>A chapter is completed when you score {CHAPTER_PASS_PERCENT}%+ in its test.</span>
      </div>
    </div>
  );
}

export default function ChapterList({
  curriculum,
  grade,
  chapters,
  opensAll,
}: {
  curriculum: CurriculumId;
  grade: number;
  chapters: SyllabusChapter[];
  opensAll: boolean;
}) {
  const [rows, setRows] = useState<LearnProgressRow[]>([]);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    saveLearnTrack({ curriculum, grade });
    let cancelled = false;
    void (async () => {
      const yes = await isSignedIn();
      if (cancelled) return;
      setSignedIn(yes);
      if (!yes) return;
      const data = await fetchLearnProgress(curriculum, grade);
      if (!cancelled && data) setRows(data);
    })();
    return () => {
      cancelled = true;
    };
  }, [curriculum, grade]);

  const coverage = computeCoverage(chapters, rows);
  const byslug = new Map(rows.map((row) => [row.chapter_slug, row]));

  return (
    <>
      <CoverageSummary title="Syllabus coverage" coverage={coverage} signedIn={signedIn} />
      <div className="lr-chapters">
        {chapters.map((chapter) => {
          const row = byslug.get(chapter.slug);
          const locked = !opensAll && !isFreePreviewChapter(chapters, chapter);
          const sub = [
            !opensAll && !locked ? "Free to try" : null,
            chapter.part,
            row?.best_test_percent != null ? "Best test " + row.best_test_percent + "%" : null,
            row && row.practice_attempted ? "Practice " + row.practice_correct + "/" + row.practice_attempted : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Link
              key={chapter.slug}
              href={"/learn/" + curriculum + "/" + grade + "/" + chapter.slug}
              className={"lr-chapter" + (locked ? " is-pro" : "")}
              aria-label={locked ? chapter.title + ", part of Pro" : undefined}
            >
              <span className="lr-chapter-num">{chapter.number}</span>
              <span>
                <span className="lr-chapter-title">{chapter.title}</span>
                {sub && <span className="lr-chapter-sub" style={{ display: "block" }}>{sub}</span>}
              </span>
              {locked ? <span className="lr-pill is-pro">Pro</span> : <StatusPill status={coverage.statuses[chapter.slug]} />}
            </Link>
          );
        })}
      </div>
    </>
  );
}
