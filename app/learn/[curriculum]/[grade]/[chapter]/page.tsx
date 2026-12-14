import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createSupabaseAnonClient } from "@/lib/supabase/server";
import { contentCurriculum, getChapter, type LessonContent } from "@/lib/syllabus";
import bundledLessons from "@/lib/learn-lessons.json";
import ChapterView from "../../../chapter-view";

export const revalidate = 300;

type Params = Promise<{ curriculum: string; grade: string; chapter: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { curriculum, grade, chapter } = await params;
  const found = getChapter(curriculum, grade, chapter);
  if (!found) return {};
  return {
    title: found.chapter.title + " · Grade " + found.grade.grade + " " + found.curriculum.shortName + " | EasyMath Ai",
  };
}

async function loadLesson(curriculum: string, grade: number, slug: string): Promise<LessonContent | null> {
  // Snapshot of the saved lessons, used when Supabase can't be reached. The
  // Supabase URL and public key are Production-only on Vercel, so previews
  // fall back to this copy.
  const bundled =
    ((bundledLessons as Record<string, unknown>)[curriculum + ":" + grade + ":" + slug] as
      | LessonContent
      | undefined) ?? null;
  const supabase = createSupabaseAnonClient();
  if (!supabase) return bundled;
  const { data, error } = await supabase
    .from("learn_chapters")
    .select("content")
    .eq("curriculum", curriculum)
    .eq("grade", grade)
    .eq("chapter_slug", slug)
    .maybeSingle();
  if (error) {
    console.error("learn lesson load error:", error);
    return bundled;
  }
  return (data?.content as LessonContent | undefined) ?? bundled;
}

export default async function ChapterPage({ params }: { params: Params }) {
  const { curriculum: id, grade: gradeParam, chapter: slug } = await params;
  const found = getChapter(id, gradeParam, slug);
  if (!found) notFound();
  const { curriculum, grade, chapter } = found;
  const lesson = await loadLesson(contentCurriculum(curriculum.id, grade), grade.grade, chapter.slug);
  const index = grade.chapters.findIndex((item) => item.slug === chapter.slug);
  const next = grade.chapters[index + 1] ?? null;

  return (
    <div className="lr-container">
      <div className="lr-crumbs">
        <Link href="/learn">Syllabus</Link> <span>›</span>
        <Link href={"/learn/" + curriculum.id}>{curriculum.shortName}</Link> <span>›</span>
        <Link href={"/learn/" + curriculum.id + "/" + grade.grade}>Grade {grade.grade}</Link> <span>›</span>
        <span>Chapter {chapter.number}</span>
      </div>
      <span className="lr-eyebrow">
        {curriculum.shortName} · GRADE {grade.grade} · CHAPTER {chapter.number}
        {chapter.part ? " · " + chapter.part.toUpperCase() : ""}
      </span>
      <h1 className="lr-title">{chapter.title}</h1>
      <ChapterView
        curriculum={curriculum.id}
        curriculumName={curriculum.shortName}
        grade={grade.grade}
        chapter={chapter}
        lesson={lesson}
        next={next}
      />
    </div>
  );
}
