/**
 * Syllabus (Learn) data: official chapter lists, in textbook order.
 * Chapter names are facts taken from the official textbooks. All lesson text
 * shown in the app is original (generated once per chapter, see
 * scripts/generate-learn-content.mjs) and never copied from a textbook.
 *
 * Sources (checked 14 Dec 2026):
 * - CBSE 6: NCERT Ganita Prakash, Grade 6 (2024 edition, reprint 2026-27)
 * - CBSE 7: NCERT Ganita Prakash, Grade 7 Part I (2025) and Part II (Oct 2025)
 * - CBSE 8: NCERT Ganita Prakash, Grade 8 Part I (2025) and Part II (Dec 2025)
 * - CBSE 9: NCERT Ganita Manjari, Grade 9 Part I and Part II (first edition 2026)
 * - CBSE 10-12: NCERT Mathematics, rationalised 2023+ edition (reprint 2026-27)
 * - Kerala 6: SCERT Kerala Mathematics Standard VI (revised edition 2025, Parts 1 and 2)
 * - Kerala 7: SCERT Kerala Mathematics Standard VII (revised edition 2024, Parts 1 and 2)
 * - Kerala 8: SCERT Kerala Mathematics Standard VIII (revised edition 2025, Parts 1 and 2)
 * - Kerala 9: SCERT Kerala Mathematics Standard IX (first edition 2024)
 * - Kerala 10: SCERT Kerala Mathematics Standard X (first edition 2025)
 * - Kerala 11-12: Kerala Higher Secondary uses the NCERT Mathematics textbooks
 */

export type CurriculumId = "cbse" | "kerala";

export type SyllabusChapter = {
  slug: string;
  number: number;
  title: string;
  part?: string;
};

export type SyllabusGrade = {
  grade: number;
  book: string;
  chapters: SyllabusChapter[];
  /** Load lessons from another curriculum (same official textbook). */
  contentFrom?: CurriculumId;
  /** Chapter list not verified yet, so the grade shows as coming soon. */
  pending?: boolean;
};

export type Curriculum = {
  id: CurriculumId;
  name: string;
  shortName: string;
  description: string;
  grades: SyllabusGrade[];
};

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function chapters(list: (string | [string, string])[]): SyllabusChapter[] {
  return list.map((item, index) => {
    const title = Array.isArray(item) ? item[0] : item;
    const part = Array.isArray(item) ? item[1] : undefined;
    return { slug: slugify(title), number: index + 1, title, ...(part ? { part } : {}) };
  });
}

const NCERT_11 = [
  "Sets",
  "Relations and Functions",
  "Trigonometric Functions",
  "Complex Numbers and Quadratic Equations",
  "Linear Inequalities",
  "Permutations and Combinations",
  "Binomial Theorem",
  "Sequences and Series",
  "Straight Lines",
  "Conic Sections",
  "Introduction to Three Dimensional Geometry",
  "Limits and Derivatives",
  "Statistics",
  "Probability",
];

const NCERT_12: [string, string][] = [
  ["Relations and Functions", "Part I"],
  ["Inverse Trigonometric Functions", "Part I"],
  ["Matrices", "Part I"],
  ["Determinants", "Part I"],
  ["Continuity and Differentiability", "Part I"],
  ["Application of Derivatives", "Part I"],
  ["Integrals", "Part II"],
  ["Application of Integrals", "Part II"],
  ["Differential Equations", "Part II"],
  ["Vector Algebra", "Part II"],
  ["Three Dimensional Geometry", "Part II"],
  ["Linear Programming", "Part II"],
  ["Probability", "Part II"],
];

export const CURRICULA: Curriculum[] = [
  {
    id: "cbse",
    name: "CBSE (NCERT)",
    shortName: "CBSE",
    description: "NCERT Mathematics textbooks used in CBSE schools, Grades 6 to 12.",
    grades: [
      {
        grade: 6,
        book: "NCERT Ganita Prakash, Grade 6",
        chapters: chapters([
          "Patterns in Mathematics",
          "Lines and Angles",
          "Number Play",
          "Data Handling and Presentation",
          "Prime Time",
          "Perimeter and Area",
          "Fractions",
          "Playing with Constructions",
          "Symmetry",
          "The Other Side of Zero",
        ]),
      },
      {
        grade: 7,
        book: "NCERT Ganita Prakash, Grade 7 (Part I and Part II)",
        chapters: chapters([
          ["Large Numbers Around Us", "Part I"],
          ["Arithmetic Expressions", "Part I"],
          ["A Peek Beyond the Point", "Part I"],
          ["Expressions using Letter-Numbers", "Part I"],
          ["Parallel and Intersecting Lines", "Part I"],
          ["Number Play", "Part I"],
          ["A Tale of Three Intersecting Lines", "Part I"],
          ["Working with Fractions", "Part I"],
          ["Geometric Twins", "Part II"],
          ["Operations with Integers", "Part II"],
          ["Finding Common Ground", "Part II"],
          ["Another Peek Beyond the Point", "Part II"],
          ["Connecting the Dots", "Part II"],
          ["Constructions and Tilings", "Part II"],
          ["Finding the Unknown", "Part II"],
        ]),
      },
      {
        grade: 8,
        book: "NCERT Ganita Prakash, Grade 8 (Part I and Part II)",
        chapters: chapters([
          ["A Square and A Cube", "Part I"],
          ["Power Play", "Part I"],
          ["A Story of Numbers", "Part I"],
          ["Quadrilaterals", "Part I"],
          ["Number Play", "Part I"],
          ["We Distribute, Yet Things Multiply", "Part I"],
          ["Proportional Reasoning-1", "Part I"],
          ["Fractions in Disguise", "Part II"],
          ["The Baudhayana-Pythagoras Theorem", "Part II"],
          ["Proportional Reasoning-2", "Part II"],
          ["Exploring Some Geometric Themes", "Part II"],
          ["Tales by Dots and Lines", "Part II"],
          ["Algebra Play", "Part II"],
          ["Area", "Part II"],
        ]),
      },
      {
        grade: 9,
        book: "NCERT Ganita Manjari, Grade 9 (Part I and Part II)",
        chapters: chapters([
          ["Orienting Yourself: The Use of Coordinates", "Part I"],
          ["Introduction to Linear Polynomials", "Part I"],
          ["The World of Numbers", "Part I"],
          ["Exploring Algebraic Identities", "Part I"],
          ["I’m Up and Down, and Round and Round", "Part I"],
          ["Measuring Space: Perimeter and Area", "Part I"],
          ["The Mathematics of Maybe: Introduction to Probability", "Part I"],
          ["Predicting What Comes Next: Exploring Sequences and Progressions", "Part I"],
          ["Propositions and their Converses", "Part II"],
          ["How Quantities Combine: Understanding Data", "Part II"],
          ["The World of Algorithms", "Part II"],
          ["Quadrilaterals", "Part II"],
          ["Two Variables, One Line", "Part II"],
          ["Math of Space: Surface Area and Volume", "Part II"],
        ]),
      },
      {
        grade: 10,
        book: "NCERT Mathematics, Class X (rationalised edition)",
        chapters: chapters([
          "Real Numbers",
          "Polynomials",
          "Pair of Linear Equations in Two Variables",
          "Quadratic Equations",
          "Arithmetic Progressions",
          "Triangles",
          "Coordinate Geometry",
          "Introduction to Trigonometry",
          "Some Applications of Trigonometry",
          "Circles",
          "Areas Related to Circles",
          "Surface Areas and Volumes",
          "Statistics",
          "Probability",
        ]),
      },
      {
        grade: 11,
        book: "NCERT Mathematics, Class XI (rationalised edition)",
        chapters: chapters(NCERT_11),
      },
      {
        grade: 12,
        book: "NCERT Mathematics, Class XII Part I and Part II (rationalised edition)",
        chapters: chapters(NCERT_12),
      },
    ],
  },
  {
    id: "kerala",
    name: "Kerala State (SCERT)",
    shortName: "Kerala",
    description: "SCERT Kerala Mathematics textbooks, Standard 6 to 12 (Plus One and Plus Two).",
    grades: [
      {
        grade: 6,
        book: "SCERT Kerala Mathematics, Standard VI (2025 edition)",
        chapters: chapters([
          ["Angles", "Part 1"],
          ["One Fraction Many Forms", "Part 1"],
          ["Volume", "Part 1"],
          ["Arithmetic of Parts", "Part 1"],
          ["Decimal Forms", "Part 1"],
          ["Multiples and Factors", "Part 1"],
          ["Money Math", "Part 2"],
          ["Unchanging Relations", "Part 2"],
          ["Lines and Angles", "Part 2"],
          ["Number Relations", "Part 2"],
          ["Letter Math", "Part 2"],
          ["Data Pictures", "Part 2"],
        ]),
      },
      {
        grade: 7,
        book: "SCERT Kerala Mathematics, Standard VII (2024 edition)",
        chapters: chapters([
          ["Parallel Lines", "Part 1"],
          ["Fractions", "Part 1"],
          ["Triangles", "Part 1"],
          ["Reciprocals", "Part 1"],
          ["Decimal Methods", "Part 1"],
          ["Ratio", "Part 1"],
          ["Shorthand Math", "Part 1"],
          ["Repeated Multiplication", "Part 2"],
          ["Number Relations", "Part 2"],
          ["Area of Triangles", "Part 2"],
          ["Squares and Right Triangles", "Part 2"],
          ["Algebra", "Part 2"],
          ["Percents", "Part 2"],
          ["Data Pictures", "Part 2"],
        ]),
      },
      {
        grade: 8,
        book: "SCERT Kerala Mathematics, Standard VIII (2025 edition)",
        chapters: chapters([
          ["Squares", "Part 1"],
          ["Equal Triangles", "Part 1"],
          ["Square Identities", "Part 1"],
          ["Polygons", "Part 1"],
          ["Solutions of Equations", "Part 1"],
          ["New Numbers", "Part 1"],
          ["Bisectors", "Part 1"],
          ["Ratio", "Part 2"],
          ["Circles", "Part 2"],
          ["Decimal Forms", "Part 2"],
          ["Parallelograms", "Part 2"],
          ["Trapeziums", "Part 2"],
          ["Statistics", "Part 2"],
        ]),
      },
      {
        grade: 9,
        book: "SCERT Kerala Mathematics, Standard IX (2024 edition)",
        chapters: chapters([
          ["Pairs of Equations", "Part 1"],
          ["New Numbers", "Part 1"],
          ["Parallel Lines", "Part 1"],
          ["Multiplication Identities", "Part 1"],
          ["Irrational Multiplication", "Part 1"],
          ["Similar Triangles", "Part 1"],
          ["Negative Numbers", "Part 1"],
          ["Circle Measures", "Part 2"],
          ["Real Numbers", "Part 2"],
          ["Polynomials", "Part 2"],
          ["Parts of Circles", "Part 2"],
          ["Prisms", "Part 2"],
          ["Polynomial Pictures", "Part 2"],
          ["Proportion", "Part 2"],
          ["Statistics", "Part 2"],
        ]),
      },
      {
        grade: 10,
        book: "SCERT Kerala Mathematics, Standard X (2025 edition)",
        chapters: chapters([
          ["Arithmetic Sequences", "Part 1"],
          ["Circles and Angles", "Part 1"],
          ["Arithmetic Sequences and Algebra", "Part 1"],
          ["Mathematics of Chance", "Part 1"],
          ["Second Degree Equations", "Part 1"],
          ["Trigonometry", "Part 1"],
          ["Coordinates", "Part 1"],
          ["Tangents", "Part 2"],
          ["Polynomials and Equations", "Part 2"],
          ["Circles and Lines", "Part 2"],
          ["Geometry and Algebra", "Part 2"],
          ["Solids", "Part 2"],
          ["Statistics", "Part 2"],
        ]),
      },
      {
        grade: 11,
        book: "NCERT Mathematics, Class XI (used by Kerala Plus One)",
        chapters: chapters(NCERT_11),
        contentFrom: "cbse",
      },
      {
        grade: 12,
        book: "NCERT Mathematics, Class XII (used by Kerala Plus Two)",
        chapters: chapters(NCERT_12),
        contentFrom: "cbse",
      },
    ],
  },
];

export const GRADES = [6, 7, 8, 9, 10, 11, 12];

export function getCurriculum(id: string): Curriculum | null {
  return CURRICULA.find((item) => item.id === id) ?? null;
}

export function getGrade(curriculum: string, grade: number | string): SyllabusGrade | null {
  const found = getCurriculum(curriculum);
  const value = typeof grade === "string" ? Number.parseInt(grade, 10) : grade;
  return found?.grades.find((item) => item.grade === value) ?? null;
}

export function getChapter(
  curriculum: string,
  grade: number | string,
  slug: string
): { curriculum: Curriculum; grade: SyllabusGrade; chapter: SyllabusChapter } | null {
  const found = getCurriculum(curriculum);
  const gradeInfo = getGrade(curriculum, grade);
  const chapter = gradeInfo?.chapters.find((item) => item.slug === slug);

  if (!found || !gradeInfo || !chapter) {
    return null;
  }

  return { curriculum: found, grade: gradeInfo, chapter };
}

/** The curriculum whose saved lesson a chapter uses. */
export function contentCurriculum(curriculum: CurriculumId, grade: SyllabusGrade): CurriculumId {
  return grade.contentFrom ?? curriculum;
}

export function chapterKey(curriculum: string, grade: number, slug: string): string {
  return curriculum + ":" + grade + ":" + slug;
}

/** Who is looking at the syllabus. Guest and free open the same chapters. */
export type SyllabusTier = "guest" | "free" | "pro";

/**
 * First chapter in textbook order for this grade.
 * Guests and free accounts can open it. Later chapters are Pro.
 * Each board and grade has its own first chapter.
 */
export function isFreePreviewChapter(
  chapters: SyllabusChapter[],
  chapter: { slug: string }
): boolean {
  const first = chapters[0];
  return Boolean(first && first.slug === chapter.slug);
}

/**
 * Map a signed-in plan to a syllabus tier.
 * Owner and developer accounts are passed as `owner` and can open every chapter.
 * Expired Pro must already be resolved to "free" before this is called.
 */
export function syllabusTier(input: {
  signedIn: boolean;
  owner: boolean;
  plan: "free" | "pro";
}): SyllabusTier {
  if (input.owner || (input.signedIn && input.plan === "pro")) {
    return "pro";
  }

  if (!input.signedIn) {
    return "guest";
  }

  return "free";
}

/** True when this viewer may read the chapter lesson, practice and test. */
export function canOpenChapter(
  chapters: SyllabusChapter[],
  chapter: { slug: string },
  tier: SyllabusTier
): boolean {
  if (isFreePreviewChapter(chapters, chapter)) {
    return true;
  }

  return tier === "pro";
}

export type ChapterStatus = "not_started" | "in_progress" | "completed";

export const CHAPTER_STATUS_LABELS: Record<ChapterStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
};

/** A chapter test at or above this percentage completes the chapter. */
export const CHAPTER_PASS_PERCENT = 60;

export type LessonContent = {
  overview: string;
  keyIdeas: { title: string; text: string }[];
  formulas: { name: string; latex: string }[];
  examples: { title: string; problem: string; steps: string[]; answer: string }[];
  practice: { question: string; answer: string; hint: string }[];
  test: { question: string; options: string[]; answerIndex: number; explanation: string }[];
};

/** Malayalam version of a lesson (Kerala grades 6 to 10): the same shape plus the chapter title. */
export type MalayalamLesson = LessonContent & { title: string };

export const LEARN_TRACK_KEY = "easymath-learn-track";
