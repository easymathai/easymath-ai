import Link from "next/link";
import type { CurriculumId, SyllabusChapter } from "@/lib/syllabus";
import SyllabusAccessSync from "./access-sync";

function askHref(title: string): string {
  return "/?ask=" + encodeURIComponent(title) + "#top";
}

/**
 * Shown when this chapter is Pro and the viewer is a guest or on the Free plan.
 * Lesson text is not rendered here.
 */
export default function LockedChapter({
  curriculum,
  grade,
  chapter,
  first,
  malayalam,
}: {
  curriculum: CurriculumId;
  grade: number;
  chapter: SyllabusChapter;
  first: SyllabusChapter;
  malayalam: boolean;
}) {
  const gradeHref = "/learn/" + curriculum + "/" + grade;
  const firstHref = gradeHref + "/" + first.slug;

  return (
    <>
      <SyllabusAccessSync />
      <h1 className="lr-title">{chapter.title}</h1>
      <div className="lr-lock">
        <span className="lr-pill is-pro">Pro</span>
        <h2 className="lr-lock-title">This chapter is part of Pro</h2>
        <p>
          The first chapter of Grade {grade} is free, so you can try one real chapter.
          Every chapter after that is for Pro students. The free chapter in this grade is {first.title}.
        </p>
        <p>Pro is not available to buy yet, so this chapter stays closed for now.</p>
        {malayalam && (
          <p className="lr-ml" lang="ml">
            ഈ അധ്യായം Pro-യുടെ ഭാഗമാണ്. ഈ ക്ലാസിലെ ആദ്യ അധ്യായം സൗജന്യമാണ്.
            പിന്നീടുള്ള അധ്യായങ്ങൾ Pro-യ്ക്ക് മാത്രമാണ്. Pro ഇപ്പോൾ വാങ്ങാൻ കഴിയില്ല,
            അതുകൊണ്ട് ഈ അധ്യായം ഇപ്പോൾ അടഞ്ഞിരിക്കും.
          </p>
        )}
        <div className="lr-actions">
          <Link href={firstHref} className="lr-btn lr-btn-primary">
            Open the free chapter
          </Link>
          <Link href={gradeHref} className="lr-btn lr-btn-ghost">
            All chapters
          </Link>
        </div>
        <p className="lr-note">
          You can still <Link href={askHref(chapter.title)}>ask the tutor a doubt</Link> about {chapter.title}.
        </p>
      </div>
    </>
  );
}
