import type { Metadata } from "next";
import type { ReactNode } from "react";
import LearnShell from "./learn-shell";
import "./learn.css";

export const metadata: Metadata = {
  title: "Learn by syllabus | EasyMath Ai",
  description:
    "Chapter-by-chapter maths lessons, worked examples, practice and chapter tests for CBSE (NCERT) and Kerala State (SCERT), Grades 6 to 12.",
};

export default function LearnLayout({ children }: { children: ReactNode }) {
  return <LearnShell>{children}</LearnShell>;
}
