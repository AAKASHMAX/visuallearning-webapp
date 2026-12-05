"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Lock } from "lucide-react";
import { PageLoader } from "@/components/ui/loading";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ClassEmblem, SUBJECT_THEME, SubjectEmblem, subjectKind } from "@/components/courses/course-art";
import { examLook, type ExamDetail } from "@/components/courses/exams";
import "@/components/courses/course-cards.css";

// An entrance exam (JEE Main, NEET): its subjects, laid out like a class page.
export default function ExamSubjectsPage() {
  const params = useParams();
  const examSlug = Array.isArray(params.examSlug) ? params.examSlug[0] : (params.examSlug as string);
  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [loading, setLoading] = useState(true);
  // The exam's plan, while it is on sale and the student doesn't have it yet.
  const [plan, setPlan] = useState<{ id: string; yearlyPrice?: number } | null>(null);

  useEffect(() => {
    api.get(`/courses/exams/${examSlug}`).then(({ data }) => setExam(data.data)).catch(() => setExam(null)).finally(() => setLoading(false));
  }, [examSlug]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data } = await api.get("/subscription/plans");
        const found = ((data.data?.plans || []) as { id: string; exam?: string | null; yearlyPrice?: number }[]).find((p) => p.exam === examSlug);
        if (!found) return;
        useAuth.getState().hydrate();
        if (useAuth.getState().isAuthenticated) {
          const { data: mine } = await api.get("/subscription/my-subscription");
          const subs = (Array.isArray(mine.data) ? mine.data : []) as { plan: string }[];
          if (subs.some((s) => s.plan === found.id)) return;
        }
        if (live) setPlan(found);
      } catch {
        /* The page works without it. */
      }
    })();
    return () => {
      live = false;
    };
  }, [examSlug]);

  if (loading) return <PageLoader />;
  if (!exam) return <div className="cx-page"><Breadcrumb items={[{ label: "Exam" }]} /><div className="learn-empty"><BookOpen /><h3>We couldn’t find this exam.</h3><p>Please go back to the courses and choose it again.</p></div></div>;

  const look = examLook(exam.slug);
  return (
    <div className="cx-page" style={{ ["--cx-accent" as string]: look.accent }}>
      <Breadcrumb items={[{ label: exam.name }]} />

      <header className="cx-hero">
        <div>
          <p className="cx-eyebrow">
            <i />
            {exam.subjects.length} subjects · {exam.chapterCount} chapters
          </p>
          <h1 className="cx-title">{exam.name}</h1>
          <p className="cx-tagline">{exam.tagline}</p>
          <p className="cx-exam-note">Every chapter follows the official {exam.syllabus}, taught with the Class 11 and 12 lessons.</p>
          {plan && (
            <Link className="cx-exam-plan" href={`/pricing#${exam.slug}`}>
              Get the {exam.name} plan
              {(plan.yearlyPrice || 0) > 0 && <small>₹{(plan.yearlyPrice || 0).toLocaleString("en-IN")} / year</small>}
              <ArrowUpRight size={16} />
            </Link>
          )}
        </div>
        <div className="cx-hero-art">
          <ClassEmblem />
        </div>
      </header>

      <p className="cx-label">01 / <b>Choose a subject</b></p>
      <div className="cx-subjects">
        {exam.subjects.map((s) => {
          const kind = subjectKind(s.name);
          const theme = SUBJECT_THEME[kind];
          const locked = s.chapterCount === 0;
          const style = { ["--cx-accent" as string]: theme.accent };
          const face = (
            <>
              <div className="cx-subject-art">
                <SubjectEmblem kind={kind} />
              </div>
              <div className="cx-subject-body">
                <span className="cx-chip">
                  {locked ? (
                    <>
                      <Lock size={11} /> Coming soon
                    </>
                  ) : (
                    `${s.chapterCount} chapters`
                  )}
                </span>
                <h3>{s.name}</h3>
                <p>{theme.tagline}</p>
              </div>
              {!locked && (
                <span className="cx-go" aria-hidden="true">
                  <ArrowUpRight size={18} />
                </span>
              )}
            </>
          );
          return locked ? (
            <div key={s.key} className="cx-subject is-locked" style={style} aria-disabled="true">
              {face}
            </div>
          ) : (
            <Link key={s.key} href={`/courses/exams/${exam.slug}/${s.key}`} className="cx-subject" style={style}>
              {face}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
