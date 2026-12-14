import Link from "next/link";
import { CURRICULA } from "@/lib/syllabus";
import ContinueCard from "./continue-card";

export default function LearnHome() {
  return (
    <div className="lr-container">
      <span className="lr-eyebrow">📚 LEARN BY SYLLABUS</span>
      <h1 className="lr-title">
        Your whole maths syllabus, <span className="lr-gradient">chapter by chapter</span>
      </h1>
      <p className="lr-lead">
        Pick your board and grade. Every chapter has a short lesson, key formulas, worked examples,
        practice questions and a chapter test. Stuck? Ask the tutor a doubt anytime.
      </p>
      <ContinueCard />
      <div className="lr-grid">
        {CURRICULA.map((curriculum) => {
          const ready = curriculum.grades.filter((grade) => !grade.pending);
          const chapters = ready.reduce((sum, grade) => sum + grade.chapters.length, 0);
          return (
            <Link key={curriculum.id} href={"/learn/" + curriculum.id} className="lr-card">
              <div className="lr-card-icon" aria-hidden="true">{curriculum.id === "cbse" ? "C" : "K"}</div>
              <h2 className="lr-card-title">{curriculum.name}</h2>
              <p className="lr-card-text">{curriculum.description}</p>
              <div className="lr-card-meta">
                Grades {ready.map((grade) => grade.grade).join(", ")} · {chapters} chapters →
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
