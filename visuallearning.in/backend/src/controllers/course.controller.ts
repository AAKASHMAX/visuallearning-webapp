import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { prisma } from "../config/prisma";
import { success, error } from "../utils/apiResponse";
import { cacheGet, cacheSet } from "../utils/cache";
import { DOC_KIND_LABELS, docKind } from "../utils/doc-kind";
import { attachmentHeader, stampForStudent, storedPdf, studentLabel } from "../services/note-download.service";
import { examPlanAccess } from "../services/plans.service";

const CACHE_TTL = 300; // 5 minutes for static content

// Real content rule: YouTube links are legitimate only for lecture videos.
// An animated video counts only if it has a real Vimeo source — either in
// vimeoVideoId, or as a numeric id in youtubeVideoId (legacy: some Vimeo ids
// were stored there). A non-numeric YouTube id on an animated video (e.g. the
// rickroll placeholder dQw4w9WgXcQ) is junk and treated as "no content".
export function animatedHasVimeo(v: { youtubeVideoId: string | null; vimeoVideoId: string | null }) {
  const yt = (v.youtubeVideoId || "").trim();
  const vm = (v.vimeoVideoId || "").trim();
  return !!vm || /^\d{7,}$/.test(yt);
}
function isRealVideo(v: { type: string; youtubeVideoId: string | null; vimeoVideoId: string | null }) {
  if (v.type === "LECTURE_VIDEO") return !!((v.youtubeVideoId || "").trim() || (v.vimeoVideoId || "").trim());
  return animatedHasVimeo(v);
}

// Per-chapter content counts by type, so the chapter lists can flag empty chapters as
// "Coming Soon" (used by the class and the exam chapter lists). One video fetch; animation
// counts require a real Vimeo source, lecture counts accept YouTube. Empty `in: []` returns nothing.
export async function chapterContentCounts(chapterIds: string[]) {
  const [videoRows, noteRows] = await Promise.all([
    prisma.video.findMany({ where: { chapterId: { in: chapterIds } }, select: { chapterId: true, type: true, youtubeVideoId: true, vimeoVideoId: true } }),
    prisma.note.findMany({ where: { chapterId: { in: chapterIds } }, select: { chapterId: true, title: true } }),
  ]);
  const vMap = new Map<string, { animation: number; lecture: number }>();
  const nMap = new Map<string, { notes: number; ncert: number; pyq: number; important: number }>();
  for (const cid of chapterIds) {
    vMap.set(cid, { animation: 0, lecture: 0 });
    nMap.set(cid, { notes: 0, ncert: 0, pyq: 0, important: 0 });
  }
  for (const v of videoRows) {
    const e = vMap.get(v.chapterId)!;
    if (v.type === "LECTURE_VIDEO") { if (isRealVideo(v)) e.lecture++; }
    else if (animatedHasVimeo(v)) e.animation++;
  }
  for (const n of noteRows) {
    const t = (n.title || "").toLowerCase();
    const e = nMap.get(n.chapterId)!;
    if (t.includes("ncert")) e.ncert++;
    else if (/pyq|previous year|board paper/.test(t)) e.pyq++;
    else if (t.includes("important")) e.important++;
    else e.notes++;
  }
  return { vMap, nMap };
}

export async function getClasses(_req: Request, res: Response) {
  try {
    const cached = cacheGet("classes");
    if (cached) return success(res, cached);

    const classes = await prisma.class.findMany({
      orderBy: { order: "asc" },
      include: { _count: { select: { subjects: true } } },
    });
    cacheSet("classes", classes, CACHE_TTL);
    return success(res, classes);
  } catch (e) {
    console.error("Get classes error:", e);
    return error(res, "Failed to fetch classes");
  }
}

export async function getSubjects(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const cacheKey = `subjects:${id}`;
    const cached = cacheGet(cacheKey);
    if (cached) return success(res, cached);

    const classData = await prisma.class.findUnique({ where: { id } });
    if (!classData) return error(res, "Class not found", 404);

    const subjects = await prisma.subject.findMany({
      where: { classId: id },
      include: { _count: { select: { chapters: true } } },
    });
    const result = { class: classData, subjects };
    cacheSet(cacheKey, result, CACHE_TTL);
    return success(res, result);
  } catch (e) {
    console.error("Get subjects error:", e);
    return error(res, "Failed to fetch subjects");
  }
}

export async function getChapters(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const contentType = req.query.contentType as string | undefined;

    const chapterCacheKey = `chapters:${id}:${contentType || "all"}`;
    const cachedChapters = cacheGet(chapterCacheKey);
    if (cachedChapters) return success(res, cachedChapters);

    const subject = await prisma.subject.findUnique({
      where: { id },
      include: { class: true },
    });
    if (!subject) return error(res, "Subject not found", 404);

    // Content-type filter. The animated filter is applied after counting, since
    // it needs the real-video check (a Vimeo source), not just any video row.
    const chapterWhere: any = { subjectId: id };
    if (contentType === "notes") {
      chapterWhere.notes = { some: {} };
    } else if (contentType === "quiz" || contentType === "question_bank") {
      chapterWhere.questions = { some: {} };
    }

    const chapters = await prisma.chapter.findMany({
      where: chapterWhere,
      orderBy: [{ order: "asc" }, { name: "asc" }],
      include: {
        _count: { select: { videos: true, notes: true, questions: true } },
      },
    });

    const { vMap, nMap } = await chapterContentCounts(chapters.map((ch) => ch.id));

    let chaptersWithCounts = chapters.map((ch: any) => ({
      ...ch,
      counts: {
        animation: vMap.get(ch.id)?.animation || 0,
        lecture: vMap.get(ch.id)?.lecture || 0,
        notes: nMap.get(ch.id)?.notes || 0,
        ncert: nMap.get(ch.id)?.ncert || 0,
        pyq: nMap.get(ch.id)?.pyq || 0,
        important: nMap.get(ch.id)?.important || 0,
        quiz: ch._count?.questions || 0,
      },
      contentCount:
        contentType === "animated_videos" ? (vMap.get(ch.id)?.animation || 0)
        : contentType === "notes" ? ch._count.notes
        : (contentType === "quiz" || contentType === "question_bank") ? ch._count.questions
        : undefined,
    }));
    // When filtering by animated videos, drop chapters with no real animation.
    if (contentType === "animated_videos") {
      chaptersWithCounts = chaptersWithCounts.filter((ch: any) => (ch.contentCount || 0) > 0);
    }

    const chapterResult = { subject, chapters: chaptersWithCounts };
    cacheSet(chapterCacheKey, chapterResult, CACHE_TTL);
    return success(res, chapterResult);
  } catch (e) {
    console.error("Get chapters error:", e);
    return error(res, "Failed to fetch chapters");
  }
}

// A yearly plan: PDF downloads come only with these. The billing cycle isn't stored, so it's read
// from the plan's length (yearly plans run 365 days; monthly 30, quarterly 90).
const YEARLY_MIN_DAYS = 300;
export function isYearlySubscription(sub: { plan: string; startDate: Date; expiryDate: Date }) {
  return sub.plan !== "TRIAL" && sub.expiryDate.getTime() - sub.startDate.getTime() >= YEARLY_MIN_DAYS * 86_400_000;
}

// Helper: check if user has access to a specific chapter/class/subject (cached for 60s).
// yearlyOnly: count only yearly plans (PDF downloads).
async function checkClassAccess(userId: string, classId: string, subjectId?: string, chapterId?: string, forNotes = false, yearlyOnly = false): Promise<{ hasAccess: boolean; subscription: any }> {
  const cacheKey = `access:${userId}:${classId}:${subjectId ?? ""}:${chapterId ?? ""}:${forNotes ? "n" : "a"}${yearlyOnly ? ":y" : ""}`;
  const cached = cacheGet<{ hasAccess: boolean; subscription: any }>(cacheKey);
  if (cached) return cached;

  const activeSubscriptions = (await prisma.subscription.findMany({
    where: { userId, status: "ACTIVE", expiryDate: { gt: new Date() } },
  })).filter((sub) => !yearlyOnly || isYearlySubscription(sub));

  if (activeSubscriptions.length === 0) {
    const result = { hasAccess: false, subscription: null };
    cacheSet(cacheKey, result, 60);
    return result;
  }

  // Check each active subscription for access
  for (const sub of activeSubscriptions) {
    // The Notes plan grants access to NOTES only — skip it for videos/quiz/etc.
    if (sub.plan === "NOTES_PLAN" && !forNotes) continue;
    const subjectsAccess = sub.subjectsAccess as string[];
    const classesAccess = sub.classesAccess as string[];
    // An exam plan (NEET, JEE Main) opens the subjects of its exam as they are now, not as stored.
    const exam = await examPlanAccess(sub.plan);

    let hasAccess = false;

    if (exam) {
      hasAccess = subjectId ? exam.subjectIds.includes(subjectId) : exam.classIds.includes(classId);
    } else if (subjectsAccess.length > 0) {
      hasAccess = subjectId ? subjectsAccess.includes(subjectId) : classesAccess.includes(classId);
    } else if (sub.courseId && chapterId) {
      const courseChapter = await prisma.courseChapter.findUnique({
        where: { courseId_chapterId: { courseId: sub.courseId, chapterId } },
      });
      hasAccess = !!courseChapter;
    } else if (sub.courseId) {
      const courseChapters = await prisma.courseChapter.findMany({
        where: { courseId: sub.courseId },
        include: { chapter: { select: { subjectId: true, subject: { select: { classId: true } } } } },
      });
      if (subjectId) {
        hasAccess = courseChapters.some((cc) => cc.chapter.subjectId === subjectId);
      } else {
        hasAccess = courseChapters.some((cc) => cc.chapter.subject.classId === classId);
      }
    } else {
      hasAccess = classesAccess.length === 0 || classesAccess.includes(classId);
    }

    if (hasAccess) {
      const result = { hasAccess: true, subscription: sub };
      cacheSet(cacheKey, result, 60);
      return result;
    }
  }

  const result = { hasAccess: false, subscription: null };
  cacheSet(cacheKey, result, 60);
  return result;
}

async function isFirstChapterForSubject(chapterId: string, subjectId: string) {
  const firstChapter = await prisma.chapter.findFirst({
    where: { subjectId },
    orderBy: [{ order: "asc" }, { name: "asc" }],
    select: { id: true },
  });

  return firstChapter?.id === chapterId;
}

/**
 * PDF downloads of Notes / NCERT / PYQ: free in the first chapter of every subject for anyone signed
 * in; everywhere else only with an active yearly plan that covers the chapter.
 */
async function canDownloadChapterPdfs(
  user: { id: string; role: string } | undefined,
  chapter: { id: string; subject: { id: string; class: { id: string } } },
  isFirstChapter: boolean,
) {
  if (!user) return false;
  if (user.role === "ADMIN" || isFirstChapter) return true;
  const { hasAccess } = await checkClassAccess(user.id, chapter.subject.class.id, chapter.subject.id, chapter.id, true, true);
  return hasAccess;
}

export async function getVideos(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const language = (req.query.language as string) || "ENGLISH";
    const type = req.query.type as string | undefined;

    const chapter = await prisma.chapter.findUnique({
      where: { id },
      include: { subject: { include: { class: true } } },
    });
    if (!chapter) return error(res, "Chapter not found", 404);

    const chapterVideos = await prisma.video.findMany({
      where: { chapterId: id, ...(type ? { type } : {}) },
      orderBy: { order: "asc" },
    });
    // Real content rule: YouTube is legitimate only for lecture videos. An
    // animated video counts only if it has a Vimeo source — YouTube-only
    // animated rows are placeholders, so the chapter shows "Coming soon".
    const allChapterVideos = chapterVideos.filter((v) => isRealVideo(v));

    let videos = [];
    let usingFallback = false;

    if (language === "all") {
      videos = allChapterVideos;
    } else {
      videos = allChapterVideos.filter((v) => v.language === language);
      if (videos.length === 0 && language !== "ENGLISH") {
        videos = allChapterVideos.filter((v) => v.language === "ENGLISH");
        usingFallback = true;
      }
    }

    // The first chapter of every subject is a free preview — unlocked for everyone.
    const isAdmin = req.user?.role === "ADMIN";
    const isFirstChapter = await isFirstChapterForSubject(chapter.id, chapter.subject.id);
    let hasAccess = false;
    if (isAdmin) {
      hasAccess = true;
    } else if (req.user) {
      const classId = chapter.subject.class.id;
      const result = await checkClassAccess(req.user.id, classId, chapter.subject.id, chapter.id);
      hasAccess = result.hasAccess;
    }

    const videosWithAccess = videos.map((v) => {
      const exists = !!(v.youtubeVideoId || v.vimeoVideoId);
      // Free for everyone when: it's the first (preview) chapter, or a lecture
      // video individually flagged isFree (e.g. Class 12 Physics Ch-1). Non-first
      // animated videos are never free-previewed.
      const free = isFirstChapter || (v.isFree === true && v.type === "LECTURE_VIDEO");
      const canWatch = hasAccess || free;
      return {
        ...v,
        hasVideo: exists,
        locked: !canWatch,
        isFree: free,
      };
    });

    const availableLanguages = [...new Set(allChapterVideos.map((v) => v.language))];

    return success(res, {
      chapter,
      videos: videosWithAccess,
      language,
      usingFallback,
      availableLanguages,
    });
  } catch (e) {
    console.error("Get videos error:", e);
    return error(res, "Failed to fetch videos");
  }
}

export async function getVideoById(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const video = await prisma.video.findUnique({
      where: { id },
      include: { chapter: { include: { subject: { include: { class: true } } } } },
    });
    if (!video) return error(res, "Video not found", 404);

    const isFirstChapter = await isFirstChapterForSubject(video.chapter.id, video.chapter.subject.id);

    if (!isFirstChapter) {
      if (!req.user) return error(res, "Login required", 401);
      const isAdmin = req.user.role === "ADMIN";
      if (!isAdmin) {
        const classId = video.chapter.subject.class.id;
        const { hasAccess } = await checkClassAccess(req.user.id, classId, video.chapter.subject.id, video.chapter.id);
        if (!hasAccess) return error(res, "Active subscription required for this class", 403);
      }
    }

    let progress = null;
    if (req.user) {
      progress = await prisma.watchProgress.findUnique({
        where: { userId_videoId: { userId: req.user.id, videoId: id } },
      });
    }

    return success(res, { video, progress });
  } catch (e) {
    console.error("Get video error:", e);
    return error(res, "Failed to fetch video");
  }
}

export async function getNotes(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const chapter = await prisma.chapter.findUnique({
      where: { id },
      include: { subject: { include: { class: true } } },
    });
    if (!chapter) return error(res, "Chapter not found", 404);

    const notes = await prisma.note.findMany({ where: { chapterId: id } });

    const isFirstChapter = await isFirstChapterForSubject(chapter.id, chapter.subject.id);
    const isAdmin = req.user?.role === "ADMIN";

    // A signed-up user can read Notes / NCERT / PYQ for free. PPT presentations
    // stay premium (subscription or the first-chapter preview only).
    const isPpt = (n: { title: string; pdfUrl: string | null }) => {
      const t = `${n.title} ${n.pdfUrl || ""}`.toLowerCase();
      return ["ppt", "pptx", "presentation", "slide"].some((k) => t.includes(k));
    };

    // Subscription check drives premium (PPT) viewing.
    let subAccess = false;
    if (req.user && !isAdmin) {
      const result = await checkClassAccess(req.user.id, chapter.subject.class.id, chapter.subject.id, chapter.id, true);
      subAccess = result.hasAccess;
    }
    // PDF downloads: chapter 1 free for anyone signed in, otherwise a yearly plan.
    const canDownload = await canDownloadChapterPdfs(req.user, chapter, isFirstChapter);
    const withPdf = new Set(
      (await prisma.noteDownload.findMany({ where: { noteId: { in: notes.map((n) => n.id) } }, select: { noteId: true } })).map((d) => d.noteId),
    );

    const notesWithAccess = notes.map((n) => {
      const freeDoc = !isPpt(n);
      // Free docs (notes/NCERT/PYQ) are viewable by any signed-up user; PPTs need
      // a subscription or the first-chapter preview.
      const canView = isAdmin || subAccess || isFirstChapter || (!!req.user && freeDoc);
      return {
        ...n,
        pdfUrl: canView ? n.pdfUrl : null,
        htmlContent: canView ? n.htmlContent : null,
        cssContent: canView ? n.cssContent : null,
        locked: !canView,
        // A downloadable PDF exists (Notes / NCERT / PYQ; PPTs keep their own file).
        hasPdf: freeDoc && withPdf.has(n.id),
      };
    });

    const hasAccess = isAdmin || subAccess || isFirstChapter || !!req.user;
    return success(res, { notes: notesWithAccess, hasAccess, canDownload, chapter: { name: chapter.name } });
  } catch (e) {
    console.error("Get notes error:", e);
    return error(res, "Failed to fetch notes");
  }
}

export async function getQuestions(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const chapter = await prisma.chapter.findUnique({
      where: { id },
      include: { subject: { include: { class: true } } },
    });
    if (!chapter) return error(res, "Chapter not found", 404);

    const isFirstChapter = await isFirstChapterForSubject(chapter.id, chapter.subject.id);
    const isAdmin = req.user?.role === "ADMIN";
    // Quiz & important questions are free for any signed-up user.
    const hasAccess = isAdmin || isFirstChapter || !!req.user;

    if (!hasAccess) {
      return success(res, { questions: [], hasAccess: false, locked: true });
    }

    const questions = await prisma.question.findMany({ where: { chapterId: id } });
    return success(res, { questions, hasAccess: true, locked: false });
  } catch (e) {
    console.error("Get questions error:", e);
    return error(res, "Failed to fetch questions");
  }
}

export async function getSubjectContentCounts(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const cacheKey = `content-counts:${id}`;
    const cached = cacheGet(cacheKey);
    if (cached) return success(res, cached);

    const subject = await prisma.subject.findUnique({ where: { id } });
    if (!subject) return error(res, "Subject not found", 404);

    const [animatedRows, notes, quiz, boardPapers] = await Promise.all([
      prisma.video.findMany({ where: { chapter: { subjectId: id }, type: "ANIMATED_VIDEO" }, select: { youtubeVideoId: true, vimeoVideoId: true } }),
      prisma.note.count({ where: { chapter: { subjectId: id } } }),
      prisma.question.count({ where: { chapter: { subjectId: id } } }),
      prisma.boardPaper.count({ where: { subjectId: id } }),
    ]);
    const animatedVideos = animatedRows.filter(animatedHasVimeo).length;

    const result = { animatedVideos, notes, quiz, boardPapers };
    cacheSet(cacheKey, result, CACHE_TTL);
    return success(res, result);
  } catch (e) {
    console.error("Get content counts error:", e);
    return error(res, "Failed to fetch content counts");
  }
}

export async function getBoardPapers(req: Request, res: Response) {
  try {
    const { id } = req.params;

    const subject = await prisma.subject.findUnique({
      where: { id },
      include: { class: true },
    });
    if (!subject) return error(res, "Subject not found", 404);

    const isAdmin = req.user?.role === "ADMIN";
    let hasAccess = false;
    if (isAdmin) {
      hasAccess = true;
    } else if (req.user) {
      // By subject: board papers belong to one subject (an exam plan opens only its exam's subjects).
      const result = await checkClassAccess(req.user.id, subject.class.id, subject.id);
      hasAccess = result.hasAccess;
    }

    const papers = await prisma.boardPaper.findMany({
      where: { subjectId: id },
      orderBy: [{ year: "desc" }, { order: "asc" }],
    });

    const grouped: Record<number, any[]> = {};
    const years = [...new Set(papers.map((p) => p.year))].sort((a, b) => b - a);

    papers.forEach((p) => {
      if (!grouped[p.year]) grouped[p.year] = [];
      const isFirstYear = p.year === years[years.length - 1];
      const canView = hasAccess || isFirstYear;
      grouped[p.year].push({
        ...p,
        pdfUrl: canView ? p.pdfUrl : (p.pdfUrl ? "locked" : p.pdfUrl),
        locked: !canView,
      });
    });

    return success(res, { subject, papers: grouped, hasAccess });
  } catch (e) {
    console.error("Get board papers error:", e);
    return error(res, "Failed to fetch board papers");
  }
}

export async function getCourseBySlug(req: Request, res: Response) {
  try {
    const { slug } = req.params;
    const course = await prisma.course.findUnique({
      where: { slug },
      include: {
        chapters: {
          include: {
            chapter: {
              include: {
                subject: true,
                _count: { select: { videos: true, notes: true, questions: true } }
              }
            }
          },
          orderBy: { order: "asc" }
        }
      }
    });

    if (!course) return error(res, "Course not found", 404);

    let planConfig: any = null;
    if (course.planKey) {
      const setting = await prisma.setting.findUnique({ where: { key: "plans_config" } });
      if (setting) {
        const plans = JSON.parse(setting.value);
        const config = plans[course.planKey] || null;
        if (config) {
          planConfig = {
            monthlyPrice: ((config.monthlyAmount !== undefined ? config.monthlyAmount : (config.amount || 0) / 10) / 100),
            yearlyPrice: ((config.yearlyAmount !== undefined ? config.yearlyAmount : (config.amount || 0)) / 100),
            durationMonthly: config.durationMonthly !== undefined ? config.durationMonthly : 30,
            durationYearly: config.durationYearly !== undefined ? config.durationYearly : (config.duration || 365),
          };
        }
      }
    }

    const subjectsMap: Record<string, any> = {};
    course.chapters.forEach(({ chapter }) => {
      const subjectName = chapter.subject.name;
      if (!subjectsMap[subjectName]) {
        subjectsMap[subjectName] = {
          name: subjectName,
          icon: chapter.subject.icon || "Atom",
          color: subjectName === "Physics" ? "from-blue-500 to-blue-700" :
                 subjectName === "Chemistry" ? "from-emerald-500 to-emerald-700" :
                 "from-rose-500 to-rose-700",
          chapters: []
        };
      }
      subjectsMap[subjectName].chapters.push({
        id: chapter.id,
        subjectId: chapter.subjectId,
        classId: chapter.subject.classId,
        title: chapter.name,
        desc: `Comprehensive lessons for ${chapter.name}`,
        icon: chapter.subject.icon || "Atom",
        gradient: subjectsMap[subjectName].color,
        contentCount: chapter._count
      });
    });

    let userHasAccess = false;
    if (req.user) {
      const isAdmin = req.user.role === "ADMIN";
      if (isAdmin) {
        userHasAccess = true;
      } else {
        const activeSubs = await prisma.subscription.findMany({
          where: { userId: req.user.id, status: "ACTIVE", expiryDate: { gt: new Date() } },
        });
        
        for (const sub of activeSubs) {
          if (sub.courseId === course.id) {
            userHasAccess = true;
            break;
          }
        }
      }
    }

    return success(res, {
      ...course,
      subjects: Object.values(subjectsMap),
      planConfig,
      userHasAccess,
    });
  } catch (e) {
    console.error("Get course by slug error:", e);
    return error(res, "Failed to fetch course content");
  }
}

export async function getCourses(_req: Request, res: Response) {
  try {
    const cached = cacheGet("courses-list");
    if (cached) return success(res, cached);

    const courses = await prisma.course.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        _count: { select: { chapters: true } },
      },
    });

    const setting = await prisma.setting.findUnique({ where: { key: "plans_config" } });
    let plansConfig: Record<string, any> = {};
    if (setting) {
      plansConfig = JSON.parse(setting.value);
    }

    const featureMap: Record<string, string[]> = {
      FOUNDATION_PASS: ["Selected chapters (9-12 PCB)", "Animated concept videos", "Beginner-friendly path", "Progress tracking", "Mobile & desktop access"],
      ACADEMIC_PLUS: ["Full Class 9-10 (PCB)", "Selected 11-12 Physics & Chemistry", "Chapter notes (PDF)", "MCQ quizzes + solutions", "Performance analytics", "Email support (24hr)"],
      ELITE_LEARNING: ["Full 9-12 Physics + Chemistry + Biology", "3D Visual Learning", "Board exam practice", "Notes + formula sheets", "Priority WhatsApp support", "Deep concept tools"],
      CLASS_9: ["Full 9th Grade Curriculum", "3D Animated Videos", "Board exam prep", "Chapter notes", "Expert support"],
      CLASS_10: ["Full 10th Grade Curriculum", "3D Animated Videos", "Board exam prep", "Chapter notes", "Expert support"],
      CLASS_11: ["Full 11th Grade Curriculum", "Advanced 3D Visuals", "Complex Simulations", "Competitive exam base", "Formula sheets", "Priority support"],
      CLASS_12: ["Full 12th Grade Curriculum", "Advanced 3D Visuals", "Complex Simulations", "Board & Competitive prep", "Formula sheets", "Priority support"],
      FLEXI_PLAN: ["Choose your own subjects", "3D Animated Videos", "Chapter notes (PDF)", "MCQ quizzes", "Flexible pricing per subject"],
    };

    const result = courses.map((c) => {
      const planConfig = c.planKey ? plansConfig[c.planKey] : null;
      return {
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        accentColor: c.accentColor,
        icon: c.icon,
        planKey: c.planKey,
        chapterCount: c._count.chapters,
        monthlyPrice: planConfig ? ((planConfig.monthlyAmount !== undefined ? planConfig.monthlyAmount : (planConfig.amount || 0) / 10) / 100) : 0,
        yearlyPrice: planConfig ? ((planConfig.yearlyAmount !== undefined ? planConfig.yearlyAmount : (planConfig.amount || 0)) / 100) : 0,
        durationMonthly: planConfig ? (planConfig.durationMonthly !== undefined ? planConfig.durationMonthly : 30) : 30,
        durationYearly: planConfig ? (planConfig.durationYearly !== undefined ? planConfig.durationYearly : (planConfig.duration || 365)) : 365,
        features: c.planKey ? (featureMap[c.planKey] || []) : [],
        enabled: planConfig ? planConfig.enabled : true,
      };
    });

    cacheSet("courses-list", result, 60); // Reduced to 60s for faster updates
    return success(res, result);
  } catch (e) {
    console.error("Get courses error:", e);
    return error(res, "Failed to fetch courses");
  }
}

export async function getSubjectPricing(_req: Request, res: Response) {
  try {
    const classes = await prisma.class.findMany({
      orderBy: { order: "asc" },
      include: {
        subjects: {
          select: { id: true, name: true, icon: true, price: true, enabled: true },
        },
      },
    });
    return success(res, classes);
  } catch (e) {
    console.error("Get subject pricing error:", e);
    return error(res, "Failed to fetch pricing information");
  }
}

// ---- PDF downloads ---------------------------------------------------------------------------

const DOWNLOAD_PURPOSE = "note-pdf";

/** POST /courses/notes/:id/download: checks the download rule, then hands out a 3-minute link to the file. */
export async function requestNoteDownload(req: Request, res: Response) {
  try {
    const note = await prisma.note.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        title: true,
        pdfUrl: true,
        download: { select: { noteId: true } },
        chapter: { select: { id: true, subject: { select: { id: true, class: { select: { id: true } } } } } },
      },
    });
    if (!note || docKind(note.title, note.pdfUrl) === "ppt") return error(res, "This document can't be downloaded", 404, { reason: "not_downloadable" });
    if (!note.download) return error(res, "The PDF of this document is being prepared", 404, { reason: "not_ready" });
    const isFirstChapter = await isFirstChapterForSubject(note.chapter.id, note.chapter.subject.id);
    if (!(await canDownloadChapterPdfs(req.user, note.chapter, isFirstChapter))) {
      return error(res, "PDF download is available only on the yearly subscription", 403, { reason: "yearly_required" });
    }
    // A link (not the file) so phones hand the download to their own download manager.
    const token = jwt.sign({ purpose: DOWNLOAD_PURPOSE, noteId: note.id, userId: req.user!.id }, config.jwt.secret, { expiresIn: "3m" });
    return success(res, { url: `/courses/notes/${note.id}/file?token=${encodeURIComponent(token)}` });
  } catch (e) {
    console.error("Request download error:", e);
    return error(res, "Couldn't start the download");
  }
}

/** GET /courses/notes/:id/file?token=...: the PDF, stamped with the student's name and phone. */
export async function sendNoteDownload(req: Request, res: Response) {
  // Opened by the browser itself, so answer in plain words rather than JSON.
  const plain = (status: number, message: string) => res.status(status).type("text/plain; charset=utf-8").send(message);
  let payload: any;
  try {
    payload = jwt.verify(String(req.query.token || ""), config.jwt.secret);
  } catch {
    return plain(410, "This download link has expired. Go back and press Download PDF again.");
  }
  if (payload?.purpose !== DOWNLOAD_PURPOSE || payload.noteId !== req.params.id) return plain(400, "This download link isn't valid.");
  try {
    const [note, user] = await Promise.all([
      prisma.note.findUnique({
        where: { id: req.params.id },
        select: {
          title: true,
          pdfUrl: true,
          download: { select: { key: true } },
          chapter: { select: { name: true, order: true, subject: { select: { name: true, class: { select: { name: true } } } } } },
        },
      }),
      prisma.user.findUnique({ where: { id: payload.userId }, select: { name: true, phone: true, email: true } }),
    ]);
    if (!note?.download || !user) return plain(404, "This PDF isn't available right now.");
    const { chapter } = note;
    const title = `${chapter.subject.class.name} ${chapter.subject.name} - Ch ${chapter.order} ${chapter.name} - ${DOC_KIND_LABELS[docKind(note.title, note.pdfUrl)]}`.replace(/[\/:*?"<>|]+/g, "-");
    const stamped = await stampForStudent(await storedPdf(note.download.key), studentLabel(user), title);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", attachmentHeader(`${title}.pdf`));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Length", String(stamped.length));
    return res.end(Buffer.from(stamped));
  } catch (e) {
    console.error("Send download error:", e);
    return plain(500, "Couldn't prepare this PDF. Please try again.");
  }
}
