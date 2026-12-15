import Link from "next/link";
import { notFound } from "next/navigation";
import { CURRICULA, getCurriculum } from "@/lib/syllabus";

export function generateStaticParams() {
  return CURRICULA.map((curriculum) => ({ curriculum: curriculum.id }));
}

export default async function CurriculumPage({ params }: { params: Promise<{ curriculum: string }> }) {
  const { curriculum: id } = await params;
  const curriculum = getCurriculum(id);
  if (!curriculum) notFound();

  return (
    <div className="lr-container">
      <div className="lr-crumbs">
        <Link href="/learn">Syllabus</Link> <span>›</span> <span>{curriculum.shortName}</span>
      </div>
      <span className="lr-eyebrow">{curriculum.name}</span>
      <h1 className="lr-title">Choose your grade</h1>
      <p className="lr-lead">
        {curriculum.description} The first chapter of each grade is free to try. Later chapters are part of Pro.
      </p>
      <div className="lr-grid is-grades">
        {curriculum.grades.map((grade) =>
          grade.pending ? (
            <div key={grade.grade} className="lr-card is-disabled">
              <div className="lr-card-icon" aria-hidden="true">{grade.grade}</div>
              <h2 className="lr-card-title">Grade {grade.grade}</h2>
              <p className="lr-card-text">{grade.book}</p>
              <div className="lr-card-meta">Coming soon</div>
            </div>
          ) : (
            <Link key={grade.grade} href={"/learn/" + curriculum.id + "/" + grade.grade} className="lr-card">
              <div className="lr-card-icon" aria-hidden="true">{grade.grade}</div>
              <h2 className="lr-card-title">Grade {grade.grade}</h2>
              <p className="lr-card-text">{grade.book}</p>
              <div className="lr-card-meta">{grade.chapters.length} chapters →</div>
            </Link>
          )
        )}
      </div>
    </div>
  );
}
