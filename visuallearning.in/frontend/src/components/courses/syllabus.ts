// Chapters still on the website that the current CBSE syllabus no longer has (NCERT's rationalised books, since
// 2023-24). They stay listed, marked "Not in CBSE syllabus", and opening one shows a warning first. Keyed by chapter
// id; the value names the syllabus for the warning. Add a chapter here to mark it.
const NOT_IN_CBSE: Record<string, string> = {
  // Class 12 Chemistry
  cmo2fklpk0003uusss94iv57l: "Class 12 Chemistry", // Surface Chemistry
  cmo2fklrq0005uuss53bewbtw: "Class 12 Chemistry", // General Principles and Processes of Isolation of Elements
  cmo2fkltx0007uuss881abs0k: "Class 12 Chemistry", // The p-Block Elements
  cmo2fklw40009uuss9r5dqqeo: "Class 12 Chemistry", // Polymers
  cmo2fklyc000buussm43tjfet: "Class 12 Chemistry", // Chemistry in Everyday Life
};

/** The syllabus a chapter has been dropped from ("Class 12 Chemistry"), or null when it is in the syllabus. */
export function notInCbseSyllabus(chapterId?: string | null): string | null {
  return (chapterId && NOT_IN_CBSE[chapterId]) || null;
}

// A student who chose "Open anyway" isn't asked again for that chapter during the visit.
const ackKey = (chapterId: string) => `vl_syllabus_ok:${chapterId}`;

export function syllabusAcknowledged(chapterId: string) {
  try { return sessionStorage.getItem(ackKey(chapterId)) === "1"; } catch { return false; }
}

export function acknowledgeSyllabus(chapterId: string) {
  try { sessionStorage.setItem(ackKey(chapterId), "1"); } catch { /* private mode: they'll just be asked again */ }
}
