"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { BookOpen } from "lucide-react";
import { PageLoader } from "@/components/ui/loading";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import api from "@/lib/api";
import { AnimatedChapterCard } from "@/app/(dashboard)/courses/_components/animated-chapter-card";
import { examChapterCount, examChapterHref, examChapterPlace, examContentType, type ExamDetail } from "@/components/courses/exams";

// An exam subject's chapters for one way of learning, in syllabus order. Each chapter is a Class 11/12
// chapter and opens in the class viewers; parts of the syllabus not made yet show as "Coming soon".
export default function ExamChapterListPage() {
  const params = useParams();
  const examSlug = Array.isArray(params.examSlug) ? params.examSlug[0] : (params.examSlug as string);
  const subjectKey = Array.isArray(params.subjectKey) ? params.subjectKey[0] : (params.subjectKey as string);
  const requested = Array.isArray(params.contentType) ? params.contentType[0] : (params.contentType as string);
  const contentType = examContentType(requested).slug;
  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/courses/exams/${examSlug}`).then(({ data }) => setExam(data.data)).catch(() => setExam(null)).finally(() => setLoading(false));
  }, [examSlug]);

  if (loading) return <PageLoader />;
  const subject = exam?.subjects.find((s) => s.key === subjectKey);
  if (!exam || !subject) return <div className="learning-page physics-chapter-page"><Breadcrumb items={[{ label: "Exam" }]} /><div className="learn-empty"><BookOpen /><h3>We couldn’t find these chapters.</h3><p>Please go back to the courses and choose again.</p></div></div>;

  const label = examContentType(contentType).title;
  const returnTo = `/courses/exams/${exam.slug}/${subject.key}/type/${contentType}`;

  return <div className="learning-page physics-chapter-page">
    <Breadcrumb items={[{ label: exam.name, href: `/courses/exams/${exam.slug}` }, { label: subject.name, href: `/courses/exams/${exam.slug}/${subject.key}` }, { label }]} />
    <header className="learn-lesson-header"><div><span className="learn-eyebrow"><span /> {exam.name} / {subject.name}</span><h1>{label}</h1><p>{subject.chapterCount} chapters in {exam.name} syllabus order · Choose a chapter to start exploring.</p></div></header>
    {subject.chapters.length === 0 ? <div className="learn-empty"><BookOpen /><h3>Chapters are on the way.</h3><p>New learning resources will appear here as they become available.</p></div> : <div className="physics-chapter-grid">{subject.chapters.map((item, index) => {
      const place = examChapterPlace(item, subject);
      if (item.kind === "missing") return <AnimatedChapterCard key={`missing-${index}`} name={item.name} order={index + 1} description={place} href="#" disabled />;
      const count = examChapterCount(item, contentType);
      return <AnimatedChapterCard key={item.id} name={item.name} order={index + 1} description={place} href={examChapterHref(item, contentType, returnTo)} resourceLabel={`${count} ${contentType === "animation" ? "videos" : "resources"}`} disabled={count === 0} />;
    })}</div>}
  </div>;
}
