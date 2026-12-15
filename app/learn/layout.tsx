import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Noto_Sans_Malayalam } from "next/font/google";
import LearnShell from "./learn-shell";
import "./learn.css";

export const metadata: Metadata = {
  title: "Syllabus Tuition | EasyMath Ai",
  description:
    "Syllabus tuition for CBSE and Kerala State, grades 6 to 12. The first chapter of each grade is free to try. Later chapters are part of Pro.",
};

// Malayalam text uses Noto Sans Malayalam; the font file is only fetched when Malayalam glyphs are shown.
const notoMalayalam = Noto_Sans_Malayalam({
  subsets: ["malayalam"],
  display: "swap",
  variable: "--lr-font-ml",
});

export default function LearnLayout({ children }: { children: ReactNode }) {
  return (
    <div className={notoMalayalam.variable}>
      <LearnShell>{children}</LearnShell>
    </div>
  );
}
