"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronRight, Play, Clock3 } from "lucide-react";
import { getChapterAnimation } from "@/components/chapter-animations";
import { notInCbseSyllabus } from "@/components/courses/syllabus";
import { SyllabusWarningDialog } from "@/components/courses/syllabus-warning";

interface AnimatedChapterCardProps {
  name: string;
  href: string;
  order: number;
  /** The chapter's id: a chapter that is not in the CBSE syllabus is marked, and opening it warns first. */
  chapterId?: string;
  animationKey?: string | null;
  description?: string;
  resourceLabel?: string;
  disabled?: boolean;
  preview?: boolean;
}

export function AnimatedChapterCard({ name, href, order, chapterId, animationKey, description, resourceLabel, disabled = false, preview = false }: AnimatedChapterCardProps) {
  const Animation = getChapterAnimation(name, animationKey);
  const visualRef = useRef<HTMLDivElement>(null);
  const offSyllabus = notInCbseSyllabus(chapterId);
  const [warning, setWarning] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => visualRef.current?.querySelectorAll("svg").forEach(svg => {
      if (media.matches) svg.pauseAnimations?.();
      else svg.unpauseAnimations?.();
    });
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [name, animationKey]);

  const contents = <>
    <span className="physics-chapter-number">{order}</span>
    <div ref={visualRef} className="physics-chapter-visual" aria-hidden="true">{Animation ? <Animation /> : <div className="physics-chapter-orbits"><span /><span /><span /><i /></div>}</div>
    <h3>{name}</h3>
    {description && <p className="physics-chapter-description">{description}</p>}
    {offSyllabus
      ? <span className="physics-chapter-count physics-chapter-syllabus"><AlertTriangle size={12} />Not in CBSE syllabus</span>
      : <span className="physics-chapter-count">{disabled ? <Clock3 size={12} /> : <Play size={12} />}{disabled ? "Coming soon" : resourceLabel || "Explore chapter"}</span>}
    {preview && !disabled && !offSyllabus && <span className="physics-chapter-preview">Free preview</span>}
    {!disabled && !offSyllabus && <ChevronRight className="physics-chapter-arrow" size={17} />}
  </>;

  // Not in the CBSE syllabus: the card opens a warning first ("Open anyway" when there is something to open).
  if (offSyllabus && chapterId) return <>
    <button type="button" className="physics-chapter-card is-off-syllabus" aria-haspopup="dialog" onClick={() => setWarning(true)}>{contents}</button>
    {warning && <SyllabusWarningDialog chapterId={chapterId} chapterName={name} course={offSyllabus} openHref={disabled ? undefined : href} onClose={() => setWarning(false)} />}
  </>;
  return disabled ? <div className="physics-chapter-card is-unavailable" aria-disabled="true">{contents}</div> : <Link href={href} className="physics-chapter-card">{contents}</Link>;
}
