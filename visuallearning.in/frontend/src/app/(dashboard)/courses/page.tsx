"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BookOpen, Sparkles } from "lucide-react";
import { DownloadAppBanner } from "@/components/home/download-app-banner";
import { ContentArt } from "@/components/courses/course-art";
import { examLook, type ExamSummary } from "@/components/courses/exams";
import { CourseCardActions, CourseTrailerModal } from "@/components/courses/course-trailer";
import { classTrailer, examTrailer, type CourseTrailer } from "@/components/courses/trailers";
import "@/components/courses/course-cards.css";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";

// Each format keeps its own colour; the artwork matches the subject pages.
const demos = [
  { slug: "animation", title: "3D Animations", desc: "See a concept come to life, in vivid 3D animation.", href: "/demo/video", accent: "#a78bfa" },
  { slug: "notes", title: "Visual notes", desc: "Make the big ideas stick.", href: "/demo/visual-notes", accent: "#34d399" },
  { slug: "ncert", title: "NCERT solutions", desc: "Work it out, step by step.", href: "/demo/ncert-solution", accent: "#22d3ee" },
  { slug: "pyq", title: "Past questions", desc: "Get familiar with exams.", href: "/demo/pyq", accent: "#fb7185" },
  { slug: "quiz", title: "Quick quizzes", desc: "Put your learning to the test.", href: "/demo/quiz", accent: "#f59e0b" },
];

interface ClassItem { id: string; name: string; order?: number; _count?: { subjects: number } }

export default function CoursesClassGridPage() {
  const { isAuthenticated } = useAuth();
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [playing, setPlaying] = useState<CourseTrailer | null>(null);
  const closeTrailer = useCallback(() => setPlaying(null), []);
  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      // The exam row is extra: if it can't load, the classes still show.
      const [classRes, examRes] = await Promise.all([api.get("/courses/classes"), api.get("/courses/exams").catch(() => null)]);
      setClasses(Array.isArray(classRes.data.data) ? classRes.data.data : []);
      setExams(Array.isArray(examRes?.data?.data) ? examRes.data.data : []);
    } catch { setError(true); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="learning-page course-library">
      <header className="learn-page-header">
        <div>
          <span className="learn-eyebrow"><span /> THE LEARNING LIBRARY</span>
          <h1>Big ideas.<br /><em>Made beautifully clear.</em></h1>
          <p>Discover the science behind your everyday world. Choose your entrance exam or your class, follow your curiosity, and start connecting the dots.</p>
        </div>
        <div className="learn-header-note"><BookOpen size={20} /><strong>Your next discovery<br />starts here.</strong><span>JEE · NEET · CLASS 9 — 12</span></div>
      </header>
      {(loading || exams.length > 0) && <section className="learn-section" aria-labelledby="choose-exam">
        <div className="learn-section-heading"><div><span className="learn-step">01 / COMPETITIVE EXAMS</span><h2 id="choose-exam">Preparing for JEE or NEET?</h2></div></div>
        {loading ? <div className="learn-exam-grid" role="status" aria-label="Loading exams">{[0, 1].map(i => <div key={i} className="learn-class-card learn-exam-card learn-skeleton" />)}</div>
          : <div className="learn-exam-grid">{exams.map((exam) => {
            const look = examLook(exam.slug);
            const trailer = examTrailer(exam.slug);
            const card = <Link key={exam.slug} href={`/courses/exams/${exam.slug}`} className="learn-class-card learn-exam-card" style={{ ["--exam-accent" as string]: look.accent }}>
              <div className="learn-class-art" aria-hidden="true"><span className="learn-orbit learn-orbit-one" /><span className="learn-orbit learn-orbit-two" /><span className="learn-orbit learn-orbit-three" /><span className="learn-orbit-core" /><span className="learn-exam-full">{exam.fullName}</span><span className="learn-class-number learn-exam-mark">{look.mark}</span></div>
              <div className="learn-class-info"><div><h3>{exam.name}</h3><p>{exam.subjects.map((s) => s.name).join(" · ")} · {exam.chapterCount} chapters</p></div><span className="learn-arrow-circle"><ArrowUpRight size={19} /></span></div>
            </Link>;
            // With a trailer, the card and its footer (Watch trailer · Brochure) share one frame.
            return trailer ? <div key={exam.slug} className="learn-card-wrap learn-exam-wrap" style={{ ["--exam-accent" as string]: look.accent }}>{card}<CourseCardActions trailer={trailer} onPlay={setPlaying} /></div> : card;
          })}</div>}
      </section>}
      <section className="learn-section" aria-labelledby="choose-class">
        <div className="learn-section-heading"><div><span className="learn-step">{exams.length > 0 || loading ? "02" : "01"} / SCHOOL BOARD EDUCATION</span><h2 id="choose-class">Which class are you in?</h2></div><Link className="learn-text-link" href="/pricing">Explore plans <ArrowUpRight size={17} /></Link></div>
        {loading ? <div className="learn-class-grid" role="status" aria-label="Loading classes">{[0, 1, 2, 3].map(i => <div key={i} className="learn-class-card learn-skeleton" />)}</div>
          : error ? <div className="learn-empty" role="alert"><BookOpen /><h3>Let’s try that again.</h3><p>We couldn’t load the classes. Please check your connection and try again.</p><button className="learn-button" onClick={() => void load()}>Reload classes <ArrowRight size={16} /></button></div>
          : classes.length === 0 ? <div className="learn-empty"><BookOpen /><h3>A new chapter is on its way.</h3><p>Classes will appear here as they become available. Explore a free demo below.</p></div>
          : <div className="learn-class-grid">{classes.map((cls, i) => {
            const number = cls.name.match(/\d+/)?.[0];
            const trailer = classTrailer(cls.name);
            const card = <Link key={cls.id} href={`/courses/${cls.id}`} className={`learn-class-card learn-tone-${i % 4}`}>
              <div className="learn-class-art" aria-hidden="true"><span className="learn-orbit learn-orbit-one" /><span className="learn-orbit learn-orbit-two" /><span className="learn-orbit learn-orbit-three" /><span className="learn-orbit-core" /><span className="learn-class-number">{number?.padStart(2, "0") || String(i + 1).padStart(2, "0")}</span></div>
              <div className="learn-class-info"><div><h3>{cls.name}</h3><p>{cls._count?.subjects ?? 0} subjects to explore</p></div><span className="learn-arrow-circle"><ArrowUpRight size={19} /></span></div>
            </Link>;
            return trailer ? <div key={cls.id} className="learn-card-wrap">{card}<CourseCardActions trailer={trailer} onPlay={setPlaying} /></div> : card;
          })}</div>}
      </section>
      <section className="learn-section" aria-labelledby="sample-resources">
        <div className="learn-section-heading"><div><span className="learn-step">{exams.length > 0 || loading ? "03" : "02"} / A TASTE OF WHAT’S INSIDE</span><h2 id="sample-resources">A different way to understand.</h2></div><Link className="learn-text-link" href="/demo">All free demos <ArrowUpRight size={17} /></Link></div>
        <div className={`cx-grid${demos.length === 6 ? " cx-grid-6" : ""}`}>
          {demos.map((d, i) => (
            <Link key={d.href} href={d.href} className={`cx-card${i === 0 ? " cx-card-feature" : ""}`} style={{ ["--cx-accent" as string]: d.accent }}>
              <div className="cx-card-art"><ContentArt slug={d.slug} /></div>
              <div className="cx-card-body">
                <span className="cx-chip">Free demo</span>
                <h3>{d.title}</h3>
                <p>{d.desc}</p>
              </div>
              <span className="cx-go" aria-hidden="true"><ArrowUpRight size={18} /></span>
            </Link>
          ))}
        </div>
      </section>
      <div className="learn-discovery-banner"><span className="learn-banner-icon"><Sparkles size={25} /></span><div><h2>Small steps. Real understanding.</h2><p>{isAuthenticated ? "Find your active classes and keep your learning journey going." : "Create a free account to read notes, practise questions, and discover more."}</p></div><Link href={isAuthenticated ? "/dashboard" : "/auth/signup"} className="learn-button learn-button-light">{isAuthenticated ? "Your learning space" : "Start learning"} <ArrowUpRight size={17} /></Link></div>
      <div className="learn-app-banner"><DownloadAppBanner /></div>
      <CourseTrailerModal trailer={playing} onClose={closeTrailer} />
    </div>
  );
}
