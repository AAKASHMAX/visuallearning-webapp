"use client";

import { useEffect, useRef } from "react";
import { Download, Play, X } from "lucide-react";
import { brochureFileName, trailerEmbedUrl, type CourseTrailer } from "./trailers";

/** The footer of a course card: watch the course trailer, download the course brochure. */
export function CourseCardActions({ trailer, onPlay }: { trailer: CourseTrailer; onPlay: (t: CourseTrailer) => void }) {
  return (
    <div className="learn-card-actions">
      <button type="button" className="learn-card-action" onClick={() => onPlay(trailer)} aria-label={`Watch the ${trailer.title} course trailer`}>
        <Play size={14} />
        <span className="learn-card-action-wide">Watch trailer</span>
        <span className="learn-card-action-narrow">Trailer</span>
      </button>
      <a className="learn-card-action" href={trailer.brochure} download={brochureFileName(trailer)} aria-label={`Download the ${trailer.title} course brochure (PDF)`}>
        <Download size={14} />
        Brochure
      </a>
    </div>
  );
}

/** The trailer in a dialog (Vimeo player, starts playing); Esc, the close button or the backdrop closes it. */
export function CourseTrailerModal({ trailer, onClose }: { trailer: CourseTrailer | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!trailer) return;
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, [trailer, onClose]);

  if (!trailer) return null;
  return (
    <div className="trailer-modal" role="dialog" aria-modal="true" aria-label={`${trailer.title} course trailer`} onClick={onClose}>
      <div className="trailer-modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="trailer-modal-head">
          <div>
            <span>Course trailer</span>
            <h3>{trailer.title}</h3>
          </div>
          <button ref={closeRef} type="button" className="trailer-modal-close" onClick={onClose} aria-label="Close the trailer">
            <X size={20} />
          </button>
        </div>
        <div className="trailer-modal-frame">
          <iframe src={trailerEmbedUrl(trailer.vimeoId)} title={`${trailer.title} course trailer`} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen />
        </div>
        <div className="trailer-modal-foot">
          <p>See what the {trailer.title} course includes, chapter by chapter.</p>
          <a className="learn-button learn-button-outline" href={trailer.brochure} download={brochureFileName(trailer)}>
            <Download size={16} /> Download brochure
          </a>
        </div>
      </div>
    </div>
  );
}
