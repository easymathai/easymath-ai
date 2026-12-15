import Link from "next/link";
import { notFound } from "next/navigation";
import { CURRICULA, getCurriculum, getGrade } from "@/lib/syllabus";
import { readSyllabusTier } from "@/lib/syllabus-access";
import SyllabusAccessSync from "../../access-sync";
import ChapterList from "../../chapter-list";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return CURRICULA.flatMap((curriculum) =>
    curriculum.grades.map((grade) => ({ curriculum: curriculum.id, grade: String(grade.grade) }))
  );
}

export default async function GradePage({ params }: { params: Promise<{ curriculum: string; grade: string }> }) {
  const { curriculum: id, grade: gradeParam } = await params;
  const curriculum = getCurriculum(id);
  const grade = getGrade(id, gradeParam);
  if (!curriculum || !grade) notFound();
  const opensAll = (await readSyllabusTier()) === "pro";

  return (
    <div className="lr-container">
      <div className="lr-crumbs">
        <Link href="/learn">Syllabus</Link> <span>›</span>
        <Link href={"/learn/" + curriculum.id}>{curriculum.shortName}</Link> <span>›</span>
        <span>Grade {grade.grade}</span>
      </div>
      <span className="lr-eyebrow">{curriculum.shortName} · GRADE {grade.grade}</span>
      <h1 className="lr-title">Grade {grade.grade} Mathematics</h1>
      <p className="lr-lead">
        {grade.book}. {grade.chapters.length ? grade.chapters.length + " chapters in textbook order. " : ""}
        {opensAll
          ? "You can open every chapter in this grade."
          : "The first chapter is free to try. Later chapters are part of Pro, which is not available to buy yet."}
      </p>
      {!opensAll && <SyllabusAccessSync />}
      {grade.pending ? (
        <div className="lr-empty">
          The Grade {grade.grade} chapter list is being checked against the latest SCERT Kerala textbook. It will appear
          here soon. Meanwhile you can <Link href="/">ask the tutor any question</Link>.
        </div>
      ) : (
        <ChapterList
          curriculum={curriculum.id}
          grade={grade.grade}
          chapters={grade.chapters}
          opensAll={opensAll}
        />
      )}
    </div>
  );
}
