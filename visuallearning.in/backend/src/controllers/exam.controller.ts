import { Request, Response } from "express";
import { prisma } from "../config/prisma";
import { success, error } from "../utils/apiResponse";
import { cacheGet, cacheSet } from "../utils/cache";
import { EXAMS, ExamDef } from "../data/exam-syllabus";
import { chapterContentCounts } from "./course.controller";

const CACHE_TTL = 300; // 5 minutes, like the class lists

/** A Class 11/12 chapter that teaches part of the exam syllabus; it opens in the class's own viewers. */
interface ExamChapterItem {
  kind: "chapter";
  id: string;
  name: string;
  slug: string;
  classId: string;
  className: string;
  subjectId: string;
  /** The syllabus unit numbers (1-based) this chapter teaches. */
  units: number[];
  counts: { animation: number; notes: number; ncert: number; pyq: number; important: number; quiz: number };
}

/** A part of the syllabus with no chapter on the website yet ("Coming soon"). */
interface ExamMissingItem {
  kind: "missing";
  name: string;
  units: number[];
}

type ExamItem = ExamChapterItem | ExamMissingItem;

/** The exam with each subject's chapters in syllabus order, resolved from the chapter slugs in exam-syllabus.ts. */
async function buildExam(exam: ExamDef) {
  const cacheKey = `exam:${exam.slug}`;
  const cached = cacheGet<Awaited<ReturnType<typeof resolveExam>>>(cacheKey);
  if (cached) return cached;
  const result = await resolveExam(exam);
  cacheSet(cacheKey, result, CACHE_TTL);
  return result;
}

async function resolveExam(exam: ExamDef) {
  const slugs = [...new Set(exam.subjects.flatMap((s) => s.units.flatMap((u) => u.chapters.filter((c): c is string => typeof c === "string"))))];
  const rows = await prisma.chapter.findMany({
    where: { slug: { in: slugs } },
    select: {
      id: true,
      name: true,
      slug: true,
      subjectId: true,
      subject: { select: { classId: true, class: { select: { name: true } } } },
      _count: { select: { questions: true } },
    },
  });
  const { vMap, nMap } = await chapterContentCounts(rows.map((r) => r.id));
  const bySlug = new Map(rows.map((r) => [r.slug as string, r]));

  const subjects = exam.subjects.map((s) => {
    const items: ExamItem[] = [];
    const placed = new Map<string, ExamChapterItem>();
    s.units.forEach((unit, index) => {
      const number = index + 1;
      for (const ref of unit.chapters) {
        if (typeof ref !== "string") {
          items.push({ kind: "missing", name: ref.missing, units: [number] });
          continue;
        }
        // A chapter that teaches several units is listed once, at its first unit.
        const already = placed.get(ref);
        if (already) { if (!already.units.includes(number)) already.units.push(number); continue; }
        const row = bySlug.get(ref);
        if (!row) { console.warn(`[exams] ${exam.slug}/${s.key}: no chapter with slug "${ref}"`); continue; }
        const item: ExamChapterItem = {
          kind: "chapter",
          id: row.id,
          name: row.name,
          slug: ref,
          classId: row.subject.classId,
          className: row.subject.class.name,
          subjectId: row.subjectId,
          units: [number],
          counts: {
            animation: vMap.get(row.id)?.animation || 0,
            notes: nMap.get(row.id)?.notes || 0,
            ncert: nMap.get(row.id)?.ncert || 0,
            pyq: nMap.get(row.id)?.pyq || 0,
            important: nMap.get(row.id)?.important || 0,
            quiz: row._count.questions,
          },
        };
        placed.set(ref, item);
        items.push(item);
      }
    });
    return {
      key: s.key,
      name: s.name,
      units: s.units.map((u, i) => ({ number: i + 1, title: u.title })),
      chapters: items,
      chapterCount: placed.size,
      missingCount: items.length - placed.size,
    };
  });

  return {
    slug: exam.slug,
    name: exam.name,
    fullName: exam.fullName,
    tagline: exam.tagline,
    syllabus: exam.syllabus,
    chapterCount: subjects.reduce((n, s) => n + s.chapterCount, 0),
    subjects,
  };
}

/** GET /courses/exams: the competitive-exam courses for the course page (no chapter lists). */
export async function getExams(_req: Request, res: Response) {
  try {
    const exams = await Promise.all(EXAMS.map(buildExam));
    return success(res, exams.map(({ subjects, ...exam }) => ({
      ...exam,
      subjects: subjects.map(({ key, name, chapterCount, missingCount }) => ({ key, name, chapterCount, missingCount })),
    })));
  } catch (e) {
    console.error("Get exams error:", e);
    return error(res, "Failed to fetch exams");
  }
}

/** GET /courses/exams/:slug: one exam with every subject's chapters in syllabus order. */
export async function getExam(req: Request, res: Response) {
  try {
    const exam = EXAMS.find((x) => x.slug === req.params.slug);
    if (!exam) return error(res, "Exam not found", 404);
    return success(res, await buildExam(exam));
  } catch (e) {
    console.error("Get exam error:", e);
    return error(res, "Failed to fetch exam");
  }
}
