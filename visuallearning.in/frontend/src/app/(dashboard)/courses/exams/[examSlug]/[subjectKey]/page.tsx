"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, BookOpen } from "lucide-react";
import { PageLoader } from "@/components/ui/loading";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import api from "@/lib/api";
import { ContentArt, SUBJECT_THEME, SubjectEmblem, subjectKind } from "@/components/courses/course-art";
import { EXAM_CONTENT_TYPES, type ExamDetail } from "@/components/courses/exams";
import "@/components/courses/course-cards.css";

// An exam subject (e.g. NEET Physics): the ways to learn it, as on a class subject page.
export default function ExamSubjectPage() {
  const params = useParams();
  const examSlug = Array.isArray(params.examSlug) ? params.examSlug[0] : (params.examSlug as string);
  const subjectKey = Array.isArray(params.subjectKey) ? params.subjectKey[0] : (params.subjectKey as string);
  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/courses/exams/${examSlug}`).then(({ data }) => setExam(data.data)).catch(() => setExam(null)).finally(() => setLoading(false));
  }, [examSlug]);

  if (loading) return <PageLoader />;
  const subject = exam?.subjects.find((s) => s.key === subjectKey);
  if (!exam || !subject) return <div className="cx-page"><Breadcrumb items={exam ? [{ label: exam.name, href: `/courses/exams/${exam.slug}` }, { label: "Subject" }] : [{ label: "Exam" }]} /><div className="learn-empty"><BookOpen /><h3>We couldn’t find this subject.</h3><p>Please go back and choose a subject again.</p></div></div>;

  const kind = subjectKind(subject.name);
  const theme = SUBJECT_THEME[kind];
  const chapters = `${subject.chapterCount} ${subject.chapterCount === 1 ? "chapter" : "chapters"}`;

  return (
    <div className="cx-page" style={{ ["--cx-accent" as string]: theme.accent }}>
      <Breadcrumb items={[{ label: exam.name, href: `/courses/exams/${exam.slug}` }, { label: subject.name }]} />

      <header className="cx-hero">
        <div>
          <p className="cx-eyebrow"><i />{exam.name} · {chapters} · {subject.units.length} syllabus units</p>
          <h1 className="cx-title">{subject.name}</h1>
          <p className="cx-tagline">{theme.tagline}</p>
          {theme.formula && <p className="cx-formula" dangerouslySetInnerHTML={{ __html: theme.formula }} />}
        </div>
        <div className="cx-hero-art">
          <SubjectEmblem kind={kind} />
        </div>
      </header>

      {subject.chapterCount === 0 ? (
        <div className="learn-empty"><BookOpen /><h3>{subject.name} is on its way.</h3><p>Its chapters will appear here as soon as they are ready.</p></div>
      ) : (
        <>
          <p className="cx-label">01 / <b>Choose how to learn</b></p>
          <div className="cx-grid">
            {EXAM_CONTENT_TYPES.map((ct, i) => (
              <Link key={ct.slug} href={`/courses/exams/${exam.slug}/${subject.key}/type/${ct.slug}`} className={`cx-card${i === 0 ? " cx-card-feature" : ""}`}>
                <div className="cx-card-art">
                  <ContentArt slug={ct.art} />
                </div>
                <div className="cx-card-body">
                  <span className="cx-chip">{chapters}</span>
                  <h3>{ct.title}</h3>
                  <p>{ct.text}</p>
                  {i === 0 && (
                    <div className="cx-tags">
                      <span>Syllabus order</span>
                      <span>Watch anytime</span>
                    </div>
                  )}
                </div>
                <span className="cx-go" aria-hidden="true">
                  <ArrowUpRight size={18} />
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
