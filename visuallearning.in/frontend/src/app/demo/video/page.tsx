"use client";

import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  GraduationCap,
  MonitorPlay,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import api from "@/lib/api";
import { DEMO_CHAPTER_ID } from "../_components/demo-resource-viewer";

type DemoVideo = {
  title: string;
  vimeoId: string;
  duration?: string | null;
};

const SAMPLE = { klass: "Class 12", subject: "Physics", chapter: "Electric Charges and Fields" };

// The new (Advanced) 3D lessons, in Hindi, of Class 12 Physics, Chapter 1: Electric Charges and Fields.
// The page loads the chapter's current Advanced list from the API (Chapter 1 is free, so no login is
// needed), so a re-published lesson shows up by itself; this copy (2026-11-30) shows until then, or if
// the list can't load.
const FALLBACK: DemoVideo[] = [
  { title: "Electric Charge", vimeoId: "1241989512", duration: "8:46" },
  { title: "Conductors and Insulators", vimeoId: "1241989663", duration: "5:23" },
  { title: "Basic Properties of Electric Charge", vimeoId: "1241989762", duration: "11:54" },
  { title: "Coulomb's Law", vimeoId: "1241989956", duration: "19:50" },
  { title: "Forces between Multiple Charges", vimeoId: "1241990226", duration: "12:18" },
  { title: "Electric Field", vimeoId: "1241990387", duration: "17:20" },
  { title: "Electric Field Lines", vimeoId: "1241990619", duration: "6:40" },
  { title: "Electric Flux", vimeoId: "1241990779", duration: "6:31" },
  { title: "Electric Dipole", vimeoId: "1241990952", duration: "11:30" },
  { title: "Dipole in a Uniform External Field", vimeoId: "1241991089", duration: "6:57" },
  { title: "Continuous Charge Distribution", vimeoId: "1241991245", duration: "5:39" },
  { title: "Gauss's Law", vimeoId: "1241991355", duration: "8:30" },
  { title: "Field due to an Infinitely Long Straight Wire", vimeoId: "1241991490", duration: "8:02" },
  { title: "Field due to a Uniformly Charged Infinite Plane Sheet", vimeoId: "1241991623", duration: "7:23" },
  { title: "Field due to a Uniformly Charged Thin Spherical Shell", vimeoId: "1241991764", duration: "6:52" },
];

type ApiVideo = { title: string; vimeoVideoId?: string | null; duration?: string | null; level?: string; type?: string; order?: number };

function embedUrl(vimeoId: string, autoplay: boolean) {
  const base = `https://player.vimeo.com/video/${vimeoId}`;
  const params = "badge=0&autopause=0&title=0&byline=0&portrait=0&dnt=1";
  return `${base}?${params}${autoplay ? "&autoplay=1" : ""}`;
}

export default function DemoVideoPage() {
  const [videos, setVideos] = useState<DemoVideo[]>(FALLBACK);
  const [activeIndex, setActiveIndex] = useState(0);
  // Don't autoplay on first paint; only after the user picks a lesson.
  const [started, setStarted] = useState(false);
  const active = videos[Math.min(activeIndex, videos.length - 1)];

  useEffect(() => {
    let alive = true;
    api.get(`/courses/chapters/${DEMO_CHAPTER_ID}/videos`, { params: { language: "all" } }).then(({ data }) => {
      const list: DemoVideo[] = ((data?.data?.videos || []) as ApiVideo[])
        .filter((v) => v.level === "ADVANCED" && v.type !== "LECTURE_VIDEO" && /^\d{6,}$/.test(String(v.vimeoVideoId || "")))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((v) => ({ title: v.title, vimeoId: String(v.vimeoVideoId), duration: v.duration }));
      if (alive && list.length > 0) setVideos(list);
    }).catch(() => { /* keep the built-in list */ });
    return () => { alive = false; };
  }, []);

  const selectVideo = (index: number) => {
    setActiveIndex(index);
    setStarted(true);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <div className="mb-6 flex items-center gap-2 text-sm text-text-muted">
        <Link href="/demo" className="hover:text-accent">Demo</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="font-semibold text-heading">3D Animated Videos</span>
      </div>

      {/* Hero badge */}
      <div className="mb-6 flex flex-col gap-3">
        <div className="inline-flex w-fit items-center gap-2 rounded-full bg-gradient-to-r from-violet-500/10 to-fuchsia-500/10 px-4 py-1.5 text-xs font-black uppercase tracking-wider text-violet-600">
          <Sparkles className="h-3.5 w-3.5" />
          Demo Preview
        </div>
        <h1 className="text-3xl font-black tracking-tight text-heading sm:text-4xl">
          3D Animated Video Lessons
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-text-muted sm:text-base">
          Experience science like never before with immersive 3D animations that make complex concepts crystal clear.
        </p>
        <span className="text-xs font-bold text-violet-400">Sample: {SAMPLE.klass} {SAMPLE.subject} · {SAMPLE.chapter} · our new Advanced lessons</span>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Video Player Area */}
        <div className="flex-1">
          <div className="overflow-hidden rounded-2xl bg-gray-900 shadow-2xl shadow-black/20">
            <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
              <iframe
                key={active.vimeoId}
                src={embedUrl(active.vimeoId, started)}
                title={active.title}
                className="absolute inset-0 h-full w-full"
                allow="autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media"
                allowFullScreen
              />
            </div>
          </div>

          {/* Now playing */}
          <div className="mt-5 rounded-xl border border-card-border bg-card p-5 shadow-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-violet-300">
              <MonitorPlay className="h-3 w-3" />
              Now Playing
            </span>
            <h2 className="mt-2 text-lg font-black text-heading sm:text-xl">
              {activeIndex + 1}. {active.title}
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-text-muted">
              <GraduationCap className="h-3.5 w-3.5" />
              {SAMPLE.klass} · {SAMPLE.subject} · {SAMPLE.chapter}{active.duration ? ` · ${active.duration}` : ""}
            </p>
          </div>
        </div>

        {/* Playlist sidebar */}
        <div className="w-full lg:w-80">
          <div className="rounded-2xl border border-card-border bg-card shadow-sm">
            <div className="border-b border-card-border px-5 py-4">
              <h3 className="flex items-center gap-2 text-sm font-black text-heading">
                <BookOpen className="h-4 w-4 text-violet-400" />
                Sample Lessons
              </h3>
              <p className="mt-1 text-xs text-text-muted">{videos.length} new Advanced 3D lessons · Hindi</p>
            </div>
            <div className="flex max-h-[60vh] flex-col divide-y divide-card-border overflow-y-auto">
              {videos.map((v, i) => {
                const isActive = i === activeIndex;
                return (
                  <button
                    key={v.vimeoId}
                    onClick={() => selectVideo(i)}
                    className={`flex items-center gap-3 px-5 py-3.5 text-left transition-all hover:bg-card-hover ${
                      isActive ? "bg-violet-500/10" : ""
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black ${
                        isActive
                          ? "bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-md"
                          : "bg-surface-light text-text-muted"
                      }`}
                    >
                      {isActive ? <MonitorPlay className="h-4 w-4" /> : i + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm ${isActive ? "font-bold text-heading" : "font-medium text-text-muted"}`}>
                        {v.title}
                      </p>
                      <p className="truncate text-[11px] text-text-muted">
                        {SAMPLE.klass} · {SAMPLE.subject}{v.duration ? ` · ${v.duration}` : ""}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CTA card */}
          <div className="mt-4 overflow-hidden rounded-2xl bg-gradient-to-br from-violet-600 via-purple-600 to-fuchsia-500 p-5 text-white shadow-lg shadow-violet-500/20">
            <h4 className="text-lg font-black">Unlock All Chapters</h4>
            <p className="mt-1.5 text-xs leading-relaxed text-white/70">
              Get full access to 3D animated videos for every chapter across Class 9-12.
            </p>
            <Link
              href="/courses"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-violet-600 shadow-md transition-all hover:gap-3 hover:shadow-lg"
            >
              View Plans
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
