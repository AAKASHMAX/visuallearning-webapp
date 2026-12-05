import { prisma } from "../config/prisma";
import { cacheGet, cacheSet } from "../utils/cache";
import { EXAMS } from "../data/exam-syllabus";

/**
 * The subscription plans on sale. The values here are defaults: the admin's Subscription Plans page saves its
 * own (the plans_config Setting), which win. Amounts are in paise, durations in days.
 *
 * - The class plans: the student picks `classSelection` classes (Single = 1, Dual = 2), or gets them all (0).
 * - The exam plans: one exam course (exam-syllabus.ts), at one price, with no classes to pick. They start
 *   switched off, so they go on sale only once the admin has set their prices.
 */
export const PLAN_DEFAULTS: Record<string, Record<string, any>> = {
  SINGLE_CLASS: {
    monthlyAmount: 19900,
    quarterlyAmount: 219900,
    yearlyAmount: 149900,
    label: "Single Class",
    durationMonthly: 30,
    durationQuarterly: 90,
    durationYearly: 365,
    enabled: true,
    classSelection: 1,
    unitType: "fixed",
  },
  DUAL_CLASS: {
    monthlyAmount: 34900,
    quarterlyAmount: 279900,
    yearlyAmount: 249900,
    label: "Dual Class",
    durationMonthly: 30,
    durationQuarterly: 90,
    durationYearly: 365,
    enabled: true,
    classSelection: 2,
    unitType: "fixed",
  },
  FULL_ACCESS: {
    monthlyAmount: 49900,
    quarterlyAmount: 399900,
    yearlyAmount: 349900,
    label: "Full Access",
    durationMonthly: 30,
    durationQuarterly: 90,
    durationYearly: 365,
    enabled: true,
    classSelection: 0,
    unitType: "fixed",
  },
  JEE_MAIN: {
    monthlyAmount: 159900,
    quarterlyAmount: 299900,
    yearlyAmount: 799900,
    label: "JEE Main",
    durationMonthly: 30,
    durationQuarterly: 90,
    durationYearly: 365,
    enabled: false,
    classSelection: 0,
    unitType: "fixed",
    exam: "jee-main",
  },
  NEET: {
    monthlyAmount: 159900,
    quarterlyAmount: 299900,
    yearlyAmount: 799900,
    label: "NEET",
    durationMonthly: 30,
    durationQuarterly: 90,
    durationYearly: 365,
    enabled: false,
    classSelection: 0,
    unitType: "fixed",
    exam: "neet",
  },
};

/** The plan keys, in the order they are offered. Any other key in plans_config is dropped at startup. */
export const PLAN_KEYS = Object.keys(PLAN_DEFAULTS);

/** The plans that sell an exam course (JEE_MAIN, NEET). */
export const EXAM_PLAN_KEYS = PLAN_KEYS.filter((key) => PLAN_DEFAULTS[key].exam);

export function isPlanKey(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(PLAN_DEFAULTS, key);
}

/** The exam (its exam-syllabus.ts slug) an exam plan sells; undefined for any other plan. */
export function examOfPlan(key: string): string | undefined {
  return isPlanKey(key) ? PLAN_DEFAULTS[key].exam : undefined;
}

/** The admin's saved plan settings over the defaults. An exam plan always sells its own exam, at one fixed
 *  price, with no classes to pick, whatever was saved. */
export function mergePlanDefaults(saved: Record<string, any> = {}): Record<string, any> {
  const merged: Record<string, any> = { ...PLAN_DEFAULTS, ...saved };
  for (const key of EXAM_PLAN_KEYS) {
    merged[key] = { ...PLAN_DEFAULTS[key], ...(saved[key] || {}), exam: PLAN_DEFAULTS[key].exam, unitType: "fixed", classSelection: 0 };
  }
  return merged;
}

/** Every plan's settings as they are now (saved settings over the defaults). */
export async function loadPlans(): Promise<Record<string, any>> {
  const setting = await prisma.setting.findUnique({ where: { key: "plans_config" } });
  let saved: Record<string, any> = {};
  if (setting) {
    try { saved = JSON.parse(setting.value) || {}; } catch { saved = {}; }
  }
  return mergePlanDefaults(saved);
}

/** The chapter slugs an exam's syllabus lists (the parts with a chapter on the website). */
function examChapterSlugs(slug: string): string[] {
  const exam = EXAMS.find((x) => x.slug === slug);
  if (!exam) return [];
  return [...new Set(exam.subjects.flatMap((s) => s.units.flatMap((u) => u.chapters.filter((c): c is string => typeof c === "string"))))];
}

/**
 * What an exam plan unlocks: every Class 11/12 subject with a chapter in the exam's syllabus (NEET: Physics,
 * Chemistry and Biology; JEE Main: Physics and Chemistry, and Mathematics once it has chapters). It is worked
 * out from exam-syllabus.ts each time it's needed (cached for 5 minutes) rather than stored, so a subject added
 * to an exam later opens for everyone who already has the plan. null for a plan that isn't an exam plan.
 */
export async function examPlanAccess(planKey: string): Promise<{ subjectIds: string[]; classIds: string[] } | null> {
  const slug = examOfPlan(planKey);
  if (!slug) return null;
  const cacheKey = `exam-access:${slug}`;
  const cached = cacheGet<{ subjectIds: string[]; classIds: string[] }>(cacheKey);
  if (cached) return cached;
  const slugs = examChapterSlugs(slug);
  const chapters = slugs.length
    ? await prisma.chapter.findMany({ where: { slug: { in: slugs } }, select: { subjectId: true, subject: { select: { classId: true } } } })
    : [];
  const result = {
    subjectIds: [...new Set(chapters.map((c) => c.subjectId))],
    classIds: [...new Set(chapters.map((c) => c.subject.classId))],
  };
  cacheSet(cacheKey, result, 300);
  return result;
}

/** "Physics, Chemistry & Biology". */
function joinNames(names: string[]) {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}` : names[0] || "";
}

/** What an exam plan includes, for the pricing page: its subjects (those with no chapters yet as "coming soon"). */
export function examPlanFeatures(planKey: string): string[] {
  const exam = EXAMS.find((x) => x.slug === examOfPlan(planKey));
  if (!exam) return [];
  const hasChapters = (s: (typeof exam.subjects)[number]) => s.units.some((u) => u.chapters.some((c) => typeof c === "string"));
  const ready = exam.subjects.filter(hasChapters).map((s) => s.name);
  const soon = exam.subjects.filter((s) => !hasChapters(s)).map((s) => s.name);
  return [
    `Class 11 + 12 ${joinNames(ready)}`,
    `Chapters arranged by the ${exam.name} syllabus`,
    "3D animated videos",
    "Notes & NCERT solutions",
    "PYQs / Important questions",
    "Quizzes",
    ...soon.map((name) => `${name} coming soon`),
  ];
}
