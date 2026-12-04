"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookMarked,
  Brain,
  CheckCircle2,
  ChevronRight,
  Clock3,
  ClipboardList,
  Download,
  FileCheck,
  FileQuestion,
  FileText,
  Gift,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Plus,
  Presentation,
  RotateCcw,
  Sun,
  X,
} from "lucide-react";
import api from "@/lib/api";
import { DownloadPdfButton } from "@/components/notes/download-pdf";
import { SyllabusGate, SyllabusTag } from "@/components/courses/syllabus-warning";
import { Button } from "@/components/ui/button";
import { PageLoader } from "@/components/ui/loading";
import { cn } from "@/lib/utils";
import type { Question } from "@/types";

type ResourceKind = "notes" | "ncert" | "quiz" | "question-bank" | "pyq" | "ppts" | "test-series";

type ViewerDocument = {
  id: string;
  title: string;
  pdfUrl: string | null;
  htmlContent?: string | null;
  cssContent?: string | null;
  locked?: boolean;
  meta?: string;
  /** A downloadable PDF exists (Notes / NCERT / PYQ / Important Questions). */
  hasPdf?: boolean;
};

type ChapterInfo = {
  chapterName: string;
  subjectName: string;
  className: string;
};

const resourceMeta: Record<ResourceKind, { title: string; eyebrow: string; description: string; icon: any; accent: string }> = {
  notes: {
    title: "Notes Viewer",
    eyebrow: "Study Material",
    description: "Read chapter notes in a focused viewer with zoom controls and smooth scrolling.",
    icon: FileText,
    accent: "from-emerald-500 to-lime-400",
  },
  quiz: {
    title: "Quiz Viewer",
    eyebrow: "Practice",
    description: "Attempt chapter questions in a dedicated quiz page without opening the video lesson screen.",
    icon: Brain,
    accent: "from-violet-500 to-fuchsia-400",
  },
  ncert: {
    title: "NCERT Solutions",
    eyebrow: "NCERT",
    description: "Step-by-step NCERT textbook questions and solutions in a clean viewer.",
    icon: BookMarked,
    accent: "from-sky-500 to-cyan-400",
  },
  "question-bank": {
    title: "Important Questions",
    eyebrow: "Questions",
    description: "Review the most important chapter questions and their solutions.",
    icon: FileQuestion,
    accent: "from-amber-500 to-orange-400",
  },
  pyq: {
    title: "PYQ Solutions",
    eyebrow: "Previous Year Questions",
    description: "Review previous year board exam questions with detailed solutions.",
    icon: FileCheck,
    accent: "from-rose-500 to-orange-400",
  },
  ppts: {
    title: "PPT Viewer",
    eyebrow: "Slides",
    description: "Open presentation files in a dedicated viewer when PPT or slide PDFs are uploaded.",
    icon: Presentation,
    accent: "from-indigo-500 to-blue-400",
  },
  "test-series": {
    title: "Test Series Viewer",
    eyebrow: "Assessment",
    description: "Open available test papers in a focused viewer with zoom and scroll controls.",
    icon: ClipboardList,
    accent: "from-rose-500 to-orange-400",
  },
};

const comingSoonResourceKinds = new Set<ResourceKind>(["test-series"]);

function normalizeResourceKind(value?: string | string[]): ResourceKind {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "ncert" || raw === "quiz" || raw === "question-bank" || raw === "pyq" || raw === "ppts" || raw === "test-series") return raw;
  return "notes";
}

function safeDecode(value?: string | string[] | null) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function scopeCSS(css: string): string {
  // Extract :root variables so they remain global, scope everything else under .notes-html-viewer
  const rootMatch = css.match(/:root\s*\{([^}]+)\}/);
  const rootVars = rootMatch ? `:root{${rootMatch[1]}}` : "";
  const rest = rootMatch ? css.replace(/:root\s*\{[^}]+\}/, "") : css;
  return `${rootVars}\n.notes-html-viewer{${rest}}`;
}

function hasSignal(document: ViewerDocument, terms: string[]) {
  const text = `${document.title} ${document.pdfUrl || ""}`.toLowerCase();
  return terms.some((term) => text.includes(term));
}

function filterDocuments(kind: ResourceKind, documents: ViewerDocument[]) {
  if (kind === "ppts") {
    return documents.filter((doc) => hasSignal(doc, ["ppt", "pptx", "presentation", "slide"]));
  }

  if (kind === "ncert") {
    return documents.filter((doc) => hasSignal(doc, ["ncert"]));
  }

  if (kind === "question-bank") {
    // Important Questions — exclude NCERT (it has its own section now).
    return documents.filter(
      (doc) => hasSignal(doc, ["important", "question bank", "worksheet"]) && !hasSignal(doc, ["ncert"])
    );
  }

  if (kind === "pyq") {
    return documents.filter((doc) => hasSignal(doc, ["pyq", "previous year", "board paper", "past paper", "solved paper"]));
  }

  if (kind === "notes") {
    const cleanNotes = documents.filter(
      (doc) => !hasSignal(doc, ["ppt", "pptx", "presentation", "slide", "question bank", "important question", "test paper", "pyq", "previous year", "ncert"])
    );
    return cleanNotes.length > 0 ? cleanNotes : documents;
  }

  return documents;
}

function normalizeOption(value: string) {
  return (value || "").replace(/^option/i, "").trim().toUpperCase();
}

function pdfViewerUrl(url: string) {
  const separator = url.includes("#") ? "&" : "#";
  return `${url}${separator}toolbar=0&navpanes=0&pagemode=none&scrollbar=1&view=Fit`;
}

// Force a file download (instead of opening in-browser) by adding Cloudinary's
// fl_attachment flag, with a clean filename derived from the document title.
function downloadUrl(url: string, title: string) {
  if (!url || !url.includes("/upload/")) return url;
  const name = (title || "document").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "document";
  return url.replace("/upload/", `/upload/fl_attachment:${name}/`);
}

export function ResourceViewerPage({
  classId,
  subjectId,
  chapterId,
  type,
  returnTo,
}: {
  classId: string;
  subjectId: string;
  chapterId: string;
  type?: string | string[];
  returnTo?: string | string[] | null;
}) {
  const kind = normalizeResourceKind(type);
  const meta = resourceMeta[kind];
  const isComingSoonResource = comingSoonResourceKinds.has(kind);
  const [loading, setLoading] = useState(true);
  const [chapterInfo, setChapterInfo] = useState<ChapterInfo>({ chapterName: "Chapter", subjectName: "Subject", className: "Class" });
  const [documents, setDocuments] = useState<ViewerDocument[]>([]);
  const [activeDocumentId, setActiveDocumentId] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [locked, setLocked] = useState(false);
  const [canDownload, setCanDownload] = useState(false);
  const [loadError, setLoadError] = useState("");
  // Documents open at 100%; the zoom buttons step through ZOOM_LEVELS (75%–150%).
  const [zoom, setZoom] = useState(1);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [showResults, setShowResults] = useState(false);
  const [showQuestionAnswers, setShowQuestionAnswers] = useState(false);

  const backHref = safeDecode(returnTo) || `/courses/${classId}/${subjectId}`;
  const activeDocument = useMemo(
    () => documents.find((doc) => doc.id === activeDocumentId) || documents[0] || null,
    [activeDocumentId, documents]
  );
  const heroTitle = activeDocument?.title || meta.title;
  const heroDescription = activeDocument
    ? `${meta.title} - ${activeDocument.meta || "PDF Viewer"}`
    : meta.description;

  useEffect(() => {
    let mounted = true;

    async function loadViewer() {
      setLoading(true);
      setLoadError("");
      setDocuments([]);
      setActiveDocumentId("");
      setQuestions([]);
      setLocked(false);
      setSelectedAnswers({});
      setShowResults(false);
      setShowQuestionAnswers(false);

      try {
        const subjectRes = await api.get(`/courses/subjects/${subjectId}/chapters`);
        const subjectData = subjectRes.data.data;
        const currentChapter = (subjectData.chapters || []).find((chapter: any) => chapter.id === chapterId);

        if (!mounted) return;
        setChapterInfo({
          chapterName: currentChapter?.name || "Chapter",
          subjectName: subjectData.subject?.name || "Subject",
          className: subjectData.subject?.class?.name || "Class",
        });

        if (isComingSoonResource) {
          return;
        }

        if (kind === "quiz") {
          const quizRes = await api.get(`/courses/chapters/${chapterId}/questions`);
          const quizData = quizRes.data.data || {};
          if (!mounted) return;
          setQuestions((quizData.questions || quizData || []) as Question[]);
          setLocked(Boolean(quizData.locked));
          return;
        }

        if (kind === "question-bank") {
          const [notesRes, questionsRes] = await Promise.all([
            api.get(`/courses/chapters/${chapterId}/notes`),
            api.get(`/courses/chapters/${chapterId}/questions`),
          ]);
          const noteDocuments = ((notesRes.data.data?.notes || []) as any[]).map((note) => ({
            id: note.id,
            title: note.title,
            pdfUrl: note.pdfUrl || null,
            htmlContent: note.htmlContent || null,
            cssContent: note.cssContent || null,
            locked: Boolean(note.locked),
            meta: note.htmlContent ? "HTML Questions" : "Question PDF",
            hasPdf: Boolean(note.hasPdf),
          }));
          const questionBankDocuments = filterDocuments(kind, noteDocuments);
          const questionData = questionsRes.data.data || {};

          if (!mounted) return;
          setDocuments(questionBankDocuments);
          setActiveDocumentId(questionBankDocuments[0]?.id || "");
          setQuestions((questionData.questions || questionData || []) as Question[]);
          setLocked(Boolean(questionData.locked) && questionBankDocuments.length === 0);
          return;
        }

        if (kind === "test-series") {
          const papersRes = await api.get(`/courses/subjects/${subjectId}/board-papers`);
          const groupedPapers = papersRes.data.data?.papers || {};
          const testDocuments = Object.entries(groupedPapers).flatMap(([year, papers]) =>
            ((papers as any[]) || []).map((paper) => ({
              id: paper.id,
              title: paper.title,
              pdfUrl: paper.pdfUrl === "locked" ? null : paper.pdfUrl || null,
              locked: Boolean(paper.locked),
              meta: `${year} Test Paper`,
            }))
          );

          if (!mounted) return;
          setDocuments(testDocuments);
          setActiveDocumentId(testDocuments[0]?.id || "");
          setLocked(testDocuments.length > 0 && testDocuments.every((doc) => doc.locked));
          return;
        }

        const notesRes = await api.get(`/courses/chapters/${chapterId}/notes`);
        const noteDocuments = ((notesRes.data.data?.notes || []) as any[]).map((note) => ({
          id: note.id,
          title: note.title,
          pdfUrl: note.pdfUrl || null,
          htmlContent: note.htmlContent || null,
          cssContent: note.cssContent || null,
          locked: Boolean(note.locked),
          meta: kind === "ppts" ? "Presentation PDF" : kind === "pyq" ? "PYQ Solution" : note.htmlContent ? "HTML Notes" : "PDF Notes",
          hasPdf: Boolean(note.hasPdf),
        }));
        const filteredDocuments = filterDocuments(kind, noteDocuments);

        if (!mounted) return;
        setDocuments(filteredDocuments);
        setActiveDocumentId(filteredDocuments[0]?.id || "");
        setCanDownload(Boolean(notesRes.data.data?.canDownload));
        setLocked(Boolean(notesRes.data.data?.hasAccess === false) && filteredDocuments.length > 0);
      } catch (error) {
        if (!mounted) return;
        setLoadError("Unable to load this resource right now.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadViewer();

    return () => {
      mounted = false;
    };
  }, [chapterId, isComingSoonResource, kind, subjectId]);

  if (loading) return <PageLoader />;

  const Icon = meta.icon;

  const isDocumentViewer = !isComingSoonResource && !loadError && kind !== "quiz" && !(kind === "question-bank" && documents.length === 0);

  return (
    <div className="learn-resource-viewer mx-auto max-w-7xl px-3 py-6 sm:px-6 lg:px-8">
      <div className="learn-viewer-breadcrumb mb-3 flex items-center gap-3">
        <Link href={backHref} className="inline-flex items-center gap-2 text-sm font-bold text-text-muted hover:text-primary">
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>
        <span className="text-gray-300">|</span>
        <h1 className="min-w-0 truncate text-sm font-black text-heading">{chapterInfo.chapterName}</h1>
        <SyllabusTag chapterId={chapterId} />
      </div>
      {/* A chapter that is not in the CBSE syllabus warns first (once per visit). */}
      <SyllabusGate chapterId={chapterId} chapterName={chapterInfo.chapterName} backHref={backHref} />

      {isComingSoonResource ? (
        <ComingSoonResourcePanel meta={meta} />
      ) : loadError ? (
        <EmptyPanel title="Could not load resource" message={loadError} icon={Icon} />
      ) : kind === "quiz" ? (
        <QuestionViewer
          kind="quiz"
          questions={questions}
          locked={locked}
          zoom={zoom}
          selectedAnswers={selectedAnswers}
          setSelectedAnswers={setSelectedAnswers}
          showResults={showResults}
          setShowResults={setShowResults}
        />
      ) : kind === "question-bank" && documents.length === 0 ? (
        <QuestionViewer
          kind="question-bank"
          questions={questions}
          locked={locked}
          zoom={zoom}
          showQuestionAnswers={showQuestionAnswers}
          setShowQuestionAnswers={setShowQuestionAnswers}
        />
      ) : (
        <DocumentViewer
          kind={kind}
          documents={documents}
          activeDocument={activeDocument}
          activeDocumentId={activeDocumentId}
          setActiveDocumentId={setActiveDocumentId}
          zoom={zoom}
          setZoom={setZoom}
          locked={locked}
          canDownload={canDownload}
        />
      )}
    </div>
  );
}

function ComingSoonResourcePanel({
  meta,
}: {
  meta: { title: string; icon: any; accent: string };
}) {
  const Icon = meta.icon;

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-10 text-center shadow-sm">
      <div className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-lg bg-gradient-to-br ${meta.accent} text-white shadow-lg shadow-amber-200`}>
        <Icon className="h-8 w-8" />
      </div>
      <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-white px-3 py-1 text-xs font-black uppercase tracking-wider text-amber-700">
        <Clock3 className="h-4 w-4" />
        Coming soon
      </div>
      <h2 className="text-xl font-black text-heading">{meta.title.replace(" Viewer", "")} is coming soon</h2>
      <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-text-muted">
        This resource is visible in every course now and will become available here when the content is ready.
      </p>
    </div>
  );
}

/** Zoom steps, like a browser's: from 75% up to 150%, opening at 100%. */
const ZOOM_LEVELS = [0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5];

// Download buttons on the dark viewer toolbar. learning.css gives every toolbar button light text,
// so the colours are set with "!" and the backgrounds are dark tints (a light fill made the text vanish).
const DOWNLOAD_READY = "border-emerald-400/50 bg-emerald-500/15 text-emerald-200! hover:bg-emerald-500/25";
const DOWNLOAD_LOCKED = "border-white/15 bg-white/5 text-slate-200! hover:bg-white/10";

function ZoomControls({
  zoom,
  setZoom,
}: {
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
}) {
  const step = (direction: 1 | -1) =>
    setZoom((value) => {
      const next = direction > 0
        ? ZOOM_LEVELS.find((level) => level > value + 0.001)
        : [...ZOOM_LEVELS].reverse().find((level) => level < value - 0.001);
      return next ?? value;
    });
  const atMin = zoom <= ZOOM_LEVELS[0] + 0.001;
  const atMax = zoom >= ZOOM_LEVELS[ZOOM_LEVELS.length - 1] - 0.001;
  const buttonClass = "flex h-7 w-7 items-center justify-center rounded text-heading hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent";

  return (
    <div className="flex shrink-0 items-center gap-1 rounded-md border border-gray-200 bg-surface p-0.5">
      <button type="button" onClick={() => step(-1)} disabled={atMin} className={buttonClass} aria-label="Zoom out">
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-10 text-center text-[11px] font-bold text-heading">{Math.round(zoom * 100)}%</span>
      <button type="button" onClick={() => step(1)} disabled={atMax} className={buttonClass} aria-label="Zoom in">
        <Plus className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => setZoom(1)}
        className={buttonClass}
        aria-label="Reset zoom"
      >
        <RotateCcw className="h-3 w-3" />
      </button>
    </div>
  );
}

function DocumentViewer({
  kind,
  documents,
  activeDocument,
  activeDocumentId,
  setActiveDocumentId,
  zoom,
  setZoom,
  locked,
  canDownload,
}: {
  kind: ResourceKind;
  documents: ViewerDocument[];
  activeDocument: ViewerDocument | null;
  activeDocumentId: string;
  setActiveDocumentId: (id: string) => void;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  locked: boolean;
  canDownload: boolean;
}) {
  const viewerRef = useRef<HTMLElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  // PPTs ship as a light + dark PDF (dark URL carried in cssContent). Toggle between them.
  const [pptDark, setPptDark] = useState(false);
  const pptDarkUrl = kind === "ppts" ? activeDocument?.cssContent || null : null;

  const notesContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === viewerRef.current);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  // Load KaTeX auto-render for notes with raw LaTeX ($...$, $$...$$)
  useEffect(() => {
    const html = activeDocument?.htmlContent;
    if (!html || !notesContainerRef.current) return;
    // Only run if raw LaTeX delimiters are present
    if (!html.includes('$') && !html.includes('\\(') && !html.includes('\\[')) return;

    const container = notesContainerRef.current;
    let cancelled = false;

    async function renderMath() {
      // Load KaTeX + auto-render if not already loaded
      if (!(window as any).katex) {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js';
        document.head.appendChild(script);
        await new Promise<void>((resolve) => { script.onload = () => resolve(); });
      }
      if (!(window as any).renderMathInElement) {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js';
        document.head.appendChild(script);
        await new Promise<void>((resolve) => { script.onload = () => resolve(); });
      }
      if (cancelled) return;
      try {
        (window as any).renderMathInElement(container, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false },
            { left: '\\[', right: '\\]', display: true },
          ],
          throwOnError: false,
        });
      } catch {}
    }
    renderMath();
    return () => { cancelled = true; };
  }, [activeDocument?.htmlContent, isFullscreen, zoom]);

  const toggleFullscreen = async () => {
    if (!viewerRef.current) return;

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await viewerRef.current.requestFullscreen();
      }
    } catch {
      setIsFullscreen((value) => !value);
    }
  };

  if (documents.length === 0) {
    return <ComingSoonResourcePanel meta={resourceMeta[kind]} />;
  }

  return (
    <section
      ref={viewerRef}
      className={cn(
        "learn-viewer-document min-w-0 rounded-2xl border border-gray-200 bg-white",
        isFullscreen && "fixed inset-0 z-[80] overflow-hidden rounded-none border-0"
      )}
    >
      {documents.length > 1 && (
        <div className="learn-viewer-toolbar border-b border-border px-4 py-3">
          <label className="sr-only" htmlFor="active-learning-document">Choose a resource</label>
          <select id="active-learning-document" className="learn-document-select" value={activeDocumentId} onChange={(event) => setActiveDocumentId(event.target.value)}>
            {documents.map((document) => <option key={document.id} value={document.id}>{document.title}</option>)}
          </select>
        </div>
      )}
      <div>
        {locked || activeDocument?.locked || (!activeDocument?.pdfUrl && !activeDocument?.htmlContent) ? (
          activeDocument?.locked || locked ? (
            <LockedPanel />
          ) : (
            <ComingSoonResourcePanel meta={resourceMeta[kind]} />
          )
        ) : (
          <>
            {/* Compact toolbar: controls only */}
            <div className="learn-viewer-toolbar flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-white px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-heading">{activeDocument.title}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {pptDarkUrl && (
                  <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-gray-200 bg-surface p-0.5">
                    <button type="button" onClick={() => setPptDark(false)} aria-label="Light document theme" aria-pressed={!pptDark} className={cn("flex h-7 items-center gap-1 rounded px-2 text-[11px] font-bold", !pptDark ? "bg-white text-heading shadow-sm" : "text-gray-400 hover:text-heading")}>
                      <Sun className="h-3.5 w-3.5" /><span className="hidden sm:inline">Light</span>
                    </button>
                    <button type="button" onClick={() => setPptDark(true)} aria-label="Dark document theme" aria-pressed={pptDark} className={cn("flex h-7 items-center gap-1 rounded px-2 text-[11px] font-bold", pptDark ? "bg-[#1c2252] text-white shadow-sm" : "text-gray-400 hover:text-heading")}>
                      <Moon className="h-3.5 w-3.5" /><span className="hidden sm:inline">Dark</span>
                    </button>
                  </div>
                )}
                <ZoomControls zoom={zoom} setZoom={setZoom} />
                {/* Notes / NCERT / PYQ: the watermarked PDF (chapter 1 free, otherwise the yearly plan). */}
                {kind !== "ppts" && activeDocument.hasPdf ? (
                  <DownloadPdfButton
                    noteId={activeDocument.id}
                    canDownload={canDownload}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-60 [&>span]:hidden sm:[&>span]:inline",
                      // The toolbar is dark (learning.css forces light text on its buttons), so these are dark-surface styles.
                      canDownload ? DOWNLOAD_READY : DOWNLOAD_LOCKED
                    )}
                  />
                ) : kind === "ppts" && activeDocument.pdfUrl && activeDocument.pdfUrl !== "pending" && (
                  canDownload ? (
                    <a
                      href={downloadUrl(activeDocument.pdfUrl, activeDocument.title)}
                      download
                      aria-label="Download document"
                      rel="noopener noreferrer"
                      className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-bold", DOWNLOAD_READY)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Download</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowDownloadModal(true)}
                      aria-label="Download document"
                      className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-bold", DOWNLOAD_LOCKED)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Download</span>
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-gray-200 px-2.5 py-1.5 text-[11px] font-bold text-heading hover:border-primary/30 hover:text-primary"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{isFullscreen ? "Exit" : "Fullscreen"}</span>
                </button>
              </div>
            </div>
            {activeDocument.htmlContent ? (
              <div
                className={cn(
                  "relative overflow-auto bg-slate-100",
                  isFullscreen ? (documents.length > 1 ? "h-[calc(100vh-132px)]" : "h-[calc(100vh-64px)]") : "h-[76vh]"
                )}
                style={{ userSelect: "none", WebkitUserSelect: "none" } as React.CSSProperties}
                onContextMenu={(e) => e.preventDefault()}
              >
                <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
                {activeDocument.cssContent && (
                  <style dangerouslySetInnerHTML={{ __html: scopeCSS(activeDocument.cssContent) }} />
                )}
                <style dangerouslySetInnerHTML={{ __html: `.notes-html-viewer .page { width: min(calc(100% - 8px), 220.5mm) !important; max-width: 220.5mm !important; margin-left: auto !important; margin-right: auto !important; }` }} />
                <div
                  ref={notesContainerRef}
                  className="notes-html-viewer"
                  style={{ zoom } as React.CSSProperties}
                  dangerouslySetInnerHTML={{ __html: activeDocument.htmlContent }}
                />
              </div>
            ) : (
              <div
                className={cn(
                  "overflow-auto bg-slate-100 py-4",
                  isFullscreen
                    ? "h-[calc(100vh-64px)] px-1 sm:px-10 lg:px-24"
                    : "h-[76vh] px-1 sm:px-10 lg:px-20 xl:px-28"
                )}
              >
                <div
                  className="mx-auto origin-top overflow-hidden rounded-lg bg-white shadow-sm"
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: "top center",
                    width: `${100 / zoom}%`,
                    maxWidth: `${980 / zoom}px`,
                    height: isFullscreen ? `${100 / zoom}%` : `${80 / zoom}vh`,
                    minHeight: isFullscreen ? `${720 / zoom}px` : `${760 / zoom}px`,
                  }}
                >
                  <iframe
                    src={pdfViewerUrl((pptDark && pptDarkUrl) ? pptDarkUrl : activeDocument.pdfUrl!)}
                    title={activeDocument.title}
                    className="h-full w-full border-0"
                  />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {showDownloadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={() => setShowDownloadModal(false)}>
          <div className="mx-4 w-full max-w-sm rounded-xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600 mx-auto">
              <Lock className="h-7 w-7" />
            </div>
            <h3 className="text-center text-lg font-black text-heading">Download on the yearly plan</h3>
            <p className="mt-2 text-center text-sm leading-6 text-text-muted">
              PDF download is available only on the yearly subscription. Chapter 1 PDFs of every subject are free to download.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setShowDownloadModal(false)}
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-black text-heading hover:bg-gray-50"
              >
                Cancel
              </button>
              <Link
                href="/subscription"
                className="flex-1 rounded-lg bg-heading px-4 py-2.5 text-center text-sm font-black text-white hover:bg-primary"
              >
                View Plans
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function QuestionViewer({
  kind,
  questions,
  locked,
  zoom,
  selectedAnswers,
  setSelectedAnswers,
  showResults,
  setShowResults,
  showQuestionAnswers,
  setShowQuestionAnswers,
}: {
  kind: "quiz" | "question-bank";
  questions: Question[];
  locked: boolean;
  zoom: number;
  selectedAnswers?: Record<string, string>;
  setSelectedAnswers?: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  showResults?: boolean;
  setShowResults?: React.Dispatch<React.SetStateAction<boolean>>;
  showQuestionAnswers?: boolean;
  setShowQuestionAnswers?: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  if (locked) return <LockedPanel />;

  if (questions.length === 0) {
    return <ComingSoonResourcePanel meta={resourceMeta[kind === "quiz" ? "quiz" : "question-bank"]} />;
  }

  const score = questions.filter((question) => selectedAnswers?.[question.id] === normalizeOption(question.correctOption)).length;

  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-black text-heading">
            {kind === "quiz" ? "Chapter Quiz" : "NCERT Questions and Solutions"}
          </h2>
          <p className="text-sm text-text-muted">{questions.length} questions available</p>
        </div>
        {kind === "question-bank" ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setShowQuestionAnswers?.((value) => !value)}>
            {showQuestionAnswers ? "Hide Answers" : "Show Answers"}
          </Button>
        ) : showResults ? (
          <div className="rounded-lg bg-emerald-50 px-4 py-2 text-sm font-black text-emerald-700">
            Score: {score} / {questions.length}
          </div>
        ) : null}
      </div>

      <div className="h-[72vh] overflow-auto bg-slate-50 p-4">
        <div className="space-y-4" style={{ zoom } as React.CSSProperties}>
          {questions.map((question, index) => (
            <div key={question.id} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
              <p className="mb-4 text-sm font-black leading-6 text-heading">
                Q{index + 1}. {question.questionText}
              </p>
              <div className="grid gap-2">
                {(["A", "B", "C", "D"] as const).map((option) => {
                  const optionKey = `option${option}` as keyof Question;
                  const selected = selectedAnswers?.[question.id] === option;
                  const correct = normalizeOption(question.correctOption) === option;
                  const reveal = kind === "question-bank" ? showQuestionAnswers : showResults;
                  const wrong = Boolean(reveal && selected && !correct);

                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={kind === "question-bank" || Boolean(showResults)}
                      onClick={() => setSelectedAnswers?.((answers) => ({ ...answers, [question.id]: option }))}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-all",
                        reveal && correct
                          ? "border-emerald-400 bg-emerald-50 text-emerald-700"
                          : wrong
                            ? "border-red-400 bg-red-50 text-red-600"
                            : selected
                              ? "border-accent bg-accent/5 text-accent"
                              : "border-gray-200 bg-white text-heading hover:border-accent/40"
                      )}
                    >
                      <span>
                        <span className="mr-2 font-black">{option}.</span>
                        {String(question[optionKey] || "")}
                      </span>
                      {reveal && correct && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                      {wrong && <X className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {(kind === "question-bank" ? showQuestionAnswers : showResults) && question.solution && (
                <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm leading-6 text-blue-800">
                  <span className="font-black">Solution:</span> {question.solution}
                </div>
              )}
            </div>
          ))}

          {kind === "quiz" && (
            <div className="sticky bottom-0 rounded-lg border border-gray-200 bg-white/95 p-4 shadow-lg backdrop-blur">
              {!showResults ? (
                <Button type="button" className="w-full font-black" onClick={() => setShowResults?.(true)}>
                  Submit Quiz
                </Button>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm font-black text-heading">Score: {score} / {questions.length}</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowResults?.(false);
                      setSelectedAnswers?.({});
                    }}
                  >
                    Retry
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function LockedPanel() {
  const [loggedIn, setLoggedIn] = useState(false);
  useEffect(() => {
    setLoggedIn(typeof window !== "undefined" && !!localStorage.getItem("vl_token"));
  }, []);

  return (
    <div className="flex min-h-[420px] items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-accent/10 text-accent">
          <Gift className="h-8 w-8" />
        </div>
        {loggedIn ? (
          <>
            <h2 className="text-xl font-black text-heading">Subscribe to unlock</h2>
            <p className="mt-3 text-sm leading-6 text-text-muted">
              This is premium content. Subscribe to a plan to unlock it &mdash; and to download
              Notes, NCERT &amp; PYQ as protected PDFs.
            </p>
            <div className="mt-6">
              <Link
                href="/pricing"
                className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-primary py-2.5 text-sm font-bold text-white hover:bg-primary-dark"
              >
                View plans <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-xl font-black text-heading">Read free — just sign up</h2>
            <p className="mt-3 text-sm leading-6 text-text-muted">
              Create a <span className="font-bold text-heading">free account</span> to read all
              Notes, NCERT &amp; PYQ solutions and take quizzes &mdash; no payment required.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <Link
                href="/auth/signup?redirect=/courses"
                className="inline-flex w-full items-center justify-center rounded-lg bg-accent py-2.5 text-sm font-bold text-[#050815] hover:bg-accent-light"
              >
                Sign Up Free
              </Link>
              <Link
                href="/pricing"
                className="inline-flex items-center justify-center gap-1 py-1.5 text-sm font-semibold text-primary hover:text-primary-dark"
              >
                View all plans <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function EmptyPanel({
  title,
  message,
  icon: Icon,
  compact,
}: {
  title: string;
  message: string;
  icon: any;
  compact?: boolean;
}) {
  return (
    <div className={cn("rounded-lg border border-dashed border-gray-200 bg-white p-10 text-center shadow-sm", compact && "m-4 shadow-none")}>
      <Icon className="mx-auto mb-4 h-10 w-10 text-primary/40" />
      <h2 className="text-lg font-black text-heading">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-text-muted">{message}</p>
    </div>
  );
}
