// The course trailers and brochures on the course cards. Trailers are Vimeo videos (hidden on vimeo.com,
// embeddable; made by the course-trailer pipeline); brochures are PDFs in public/brochures. Exams are keyed by
// their slug ("jee-main", "neet"), classes as "class-<number>".

export interface CourseTrailer {
  slug: string;
  title: string;
  vimeoId: string;
  brochure: string;
}

const trailer = (slug: string, title: string, vimeoId: string): CourseTrailer => ({ slug, title, vimeoId, brochure: `/brochures/${slug}.pdf` });

const TRAILERS: Record<string, CourseTrailer> = {
  "jee-main": trailer("jee-main", "JEE Main", "1251324699"),
  neet: trailer("neet", "NEET", "1251324035"),
  "class-9": trailer("class-9", "Class 9", "1251325006"),
  "class-10": trailer("class-10", "Class 10", "1251325341"),
  "class-11": trailer("class-11", "Class 11", "1251326090"),
  "class-12": trailer("class-12", "Class 12", "1251326433"),
};

export function examTrailer(slug: string): CourseTrailer | null {
  return TRAILERS[slug] ?? null;
}

/** "Class 12" -> the Class 12 trailer. */
export function classTrailer(className: string): CourseTrailer | null {
  const n = className.match(/\d+/)?.[0];
  return n ? TRAILERS[`class-${n}`] ?? null : null;
}

export function trailerEmbedUrl(vimeoId: string) {
  return `https://player.vimeo.com/video/${vimeoId}?badge=0&autopause=0&title=0&byline=0&portrait=0&dnt=1&autoplay=1`;
}

/** The file name a downloaded brochure gets: "VisualLearning-Class-12-brochure.pdf". */
export function brochureFileName(t: CourseTrailer) {
  return `VisualLearning-${t.title.replace(/\s+/g, "-")}-brochure.pdf`;
}
