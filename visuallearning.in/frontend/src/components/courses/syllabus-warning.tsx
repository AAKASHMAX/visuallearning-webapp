"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { acknowledgeSyllabus, notInCbseSyllabus, syllabusAcknowledged } from "./syllabus";

interface WarningProps {
  chapterId: string;
  chapterName: string;
  /** The syllabus it was dropped from, e.g. "Class 12 Chemistry". */
  course: string;
  /** Where "Open anyway" goes. Without it (and without onOpen) the chapter has nothing to open: just "OK". */
  openHref?: string;
  onOpen?: () => void;
  onClose: () => void;
}

/** The warning shown before opening a chapter that is not in the CBSE syllabus. */
export function SyllabusWarningDialog({ chapterId, chapterName, course, openHref, onOpen, onClose }: WarningProps) {
  const firstButton = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const canOpen = Boolean(openHref || onOpen);

  // While open: focus on the first button, Esc closes, the page behind doesn't scroll; focus returns after.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    firstButton.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeRef.current(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  const open = () => { acknowledgeSyllabus(chapterId); onOpen?.(); };

  return createPortal(
    <div className="syllabus-modal" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="syllabus-modal-title" aria-describedby="syllabus-modal-text" className="syllabus-modal-box">
        <span className="syllabus-modal-icon" aria-hidden="true"><AlertTriangle size={26} /></span>
        <h3 id="syllabus-modal-title">Not in the CBSE syllabus</h3>
        <p id="syllabus-modal-text">
          <b>{chapterName}</b> is not in the current CBSE {course} syllabus, so it won’t come in your board exam.
          {canOpen && " You can still open it if you want to learn it."}
        </p>
        <div className="syllabus-modal-actions">
          <button ref={firstButton} type="button" className="syllabus-modal-primary" onClick={onClose}>
            {canOpen ? "Go back" : "OK, got it"}
          </button>
          {openHref ? (
            <Link href={openHref} className="syllabus-modal-secondary" onClick={open}>Open anyway</Link>
          ) : onOpen ? (
            <button type="button" className="syllabus-modal-secondary" onClick={open}>Open anyway</button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** On a chapter's own page (videos, notes, ...): the warning, once per visit, before showing a chapter that is not in
 *  the CBSE syllabus. "Go back" returns to backHref. */
export function SyllabusGate({ chapterId, chapterName, backHref }: { chapterId: string; chapterName: string; backHref: string }) {
  const router = useRouter();
  const course = notInCbseSyllabus(chapterId);
  const [show, setShow] = useState(false);
  useEffect(() => { setShow(Boolean(course) && !syllabusAcknowledged(chapterId)); }, [chapterId, course]);
  if (!show || !course) return null;
  return <SyllabusWarningDialog chapterId={chapterId} chapterName={chapterName} course={course} onOpen={() => setShow(false)} onClose={() => router.push(backHref)} />;
}

/** The small "Not in CBSE syllabus" label for a chapter's own page. */
export function SyllabusTag({ chapterId }: { chapterId: string }) {
  if (!notInCbseSyllabus(chapterId)) return null;
  return <span className="learn-syllabus-tag"><AlertTriangle size={12} aria-hidden="true" /> Not in CBSE syllabus</span>;
}
