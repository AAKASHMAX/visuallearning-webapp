// The competitive-exam courses (JEE Main, NEET): the shapes of the /courses/exams API and the helpers the
// exam pages share. An exam's chapters are the Class 11/12 chapters, opened in the class viewers.

export interface ExamChapterCounts { animation: number; notes: number; ncert: number; pyq: number; important: number; quiz: number }
export interface ExamChapterItem { kind: "chapter"; id: string; name: string; slug: string; classId: string; className: string; subjectId: string; units: number[]; counts: ExamChapterCounts }
/** A part of the syllabus with no chapter yet. */
export interface ExamMissingItem { kind: "missing"; name: string; units: number[] }
export type ExamItem = ExamChapterItem | ExamMissingItem;
export interface ExamSubject { key: string; name: string; units: { number: number; title: string }[]; chapters: ExamItem[]; chapterCount: number; missingCount: number }
export interface ExamDetail { slug: string; name: string; fullName: string; tagline: string; syllabus: string; chapterCount: number; subjects: ExamSubject[] }
export interface ExamSummary extends Omit<ExamDetail, "subjects"> { subjects: { key: string; name: string; chapterCount: number; missingCount: number }[] }

/** Each exam's colour and the short mark on its card: JEE amber, NEET green. */
export function examLook(slug: string) {
  if (slug === "jee-main") return { accent: "#f59e0b", mark: "JEE" };
  if (slug === "neet") return { accent: "#34d399", mark: "NEET" };
  return { accent: "#a78bfa", mark: slug.toUpperCase() };
}

/**
 * The ways to learn an exam subject, as on the class subject pages. "Practice questions" joins the board PYQs
 * of the Class 12 chapters and the important questions of the Class 11 chapters.
 */
export const EXAM_CONTENT_TYPES = [
  { slug: "animation", art: "animation", title: "3D Animated Videos", text: "Watch every concept come alive in 3D, the way a textbook never could." },
  { slug: "notes", art: "notes", title: "Notes", text: "Illustrated, chapter-wise notes for quick revision." },
  { slug: "ncert", art: "ncert", title: "NCERT Solutions", text: "Every textbook question, solved step by step." },
  { slug: "questions", art: "pyq", title: "Practice Questions", text: "Board-exam PYQs and important questions, chapter by chapter." },
  { slug: "quiz", art: "quiz", title: "Quiz", text: "Test yourself and find your gaps before the exam." },
] as const;

export function examContentType(slug: string) {
  return EXAM_CONTENT_TYPES.find((t) => t.slug === slug) || EXAM_CONTENT_TYPES[0];
}

/** How many resources of one kind a chapter has (0 shows the chapter as "Coming soon"). */
export function examChapterCount(item: ExamChapterItem, type: string) {
  const c = item.counts;
  if (type === "questions") return c.pyq + c.important;
  return c[type as keyof ExamChapterCounts] ?? 0;
}

/** The class viewer for a chapter; its back button returns to the exam's chapter list. */
export function examChapterHref(item: ExamChapterItem, type: string, returnTo: string) {
  const back = encodeURIComponent(returnTo);
  if (type === "animation") return `/courses/${item.classId}/${item.subjectId}/${item.id}?returnTo=${back}`;
  const kind = type === "questions" ? (item.counts.pyq > 0 ? "pyq" : "question-bank") : type;
  return `/courses/resource-viewer/${item.classId}/${item.subjectId}/${item.id}?type=${kind}&returnTo=${back}`;
}

/** "Class 11 · Unit 2 · Kinematics", or "Class 11 · Units 13 & 14" for a chapter that teaches two units. */
export function examChapterPlace(item: ExamItem, subject: ExamSubject) {
  const title = (n: number) => subject.units.find((u) => u.number === n)?.title || "";
  const units = item.units.length > 1 ? `Units ${item.units.join(" & ")}` : `Unit ${item.units[0]} · ${title(item.units[0])}`;
  if (item.kind === "missing") return item.units.length === 1 && title(item.units[0]) === item.name ? `Unit ${item.units[0]}` : units;
  return `${item.className} · ${units}`;
}
