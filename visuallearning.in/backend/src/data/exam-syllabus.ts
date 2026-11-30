/**
 * The competitive-exam courses (JEE Main and NEET): each exam's official syllabus, unit by unit, with the
 * website's Class 11/12 chapters that teach each unit. A chapter is named by its public slug ("11-phy-2"),
 * which never changes, so renaming or reordering chapters can't break this list.
 *
 * - Only chapters of the current (rationalised) NCERT books are used. The old-syllabus chapters still listed
 *   under the classes (States of Matter, Hydrogen, the s- and p-Block chapters, Environmental Chemistry,
 *   Surface Chemistry, Isolation of Elements, Polymers, Chemistry in Everyday Life, Transport in Plants,
 *   Mineral Nutrition, Digestion and Absorption, and the duplicate "Cell Structure") are left out.
 * - A part of the syllabus with no chapter on the website yet is `{ missing: "<name>" }`. It shows as
 *   "Coming soon" and is the to-do list of chapters to make; when one is made, put its slug in its place.
 *
 * Sources, checked 2026-11-30:
 * - JEE (Main) 2027 syllabus, Paper 1 (B.E./B.Tech.), NTA, published with the information bulletin on
 *   24 Oct 2026 (unchanged from 2026).
 * - NEET (UG) syllabus finalised by the NMC Under Graduate Medical Education Board (notice
 *   U-14023/19/NEET (UG Exam)/UGMEB of 22 Dec 2025; NTA public notice of 8 Jan 2026). No NEET (UG) 2027
 *   syllabus had been notified.
 */

export type ExamChapterRef = string | { missing: string };

export interface ExamUnit {
  title: string;
  chapters: ExamChapterRef[];
}

export interface ExamSubjectDef {
  key: "physics" | "chemistry" | "biology" | "mathematics";
  name: string;
  units: ExamUnit[];
}

export interface ExamDef {
  slug: string;
  name: string;
  fullName: string;
  tagline: string;
  syllabus: string;
  subjects: ExamSubjectDef[];
}

// NEET and JEE Main share the same 20 Physics units; only the first unit's title differs.
const physicsUnits = (firstUnit: string): ExamUnit[] => [
  { title: firstUnit, chapters: ["11-phy-2"] },
  { title: "Kinematics", chapters: ["11-phy-3", "11-phy-4"] },
  { title: "Laws of Motion", chapters: ["11-phy-5"] },
  { title: "Work, Energy and Power", chapters: ["11-phy-6"] },
  { title: "Rotational Motion", chapters: ["11-phy-7"] },
  { title: "Gravitation", chapters: ["11-phy-8"] },
  // Includes heat, calorimetry and heat transfer (Thermal Properties of Matter).
  { title: "Properties of Solids and Liquids", chapters: ["11-phy-9", "11-phy-10", "11-phy-11"] },
  { title: "Thermodynamics", chapters: ["11-phy-12"] },
  { title: "Kinetic Theory of Gases", chapters: ["11-phy-13"] },
  { title: "Oscillations and Waves", chapters: ["11-phy-14", "11-phy-15"] },
  { title: "Electrostatics", chapters: ["12-phy-1", "12-phy-2"] },
  { title: "Current Electricity", chapters: ["12-phy-3"] },
  { title: "Magnetic Effects of Current and Magnetism", chapters: ["12-phy-4", "12-phy-5"] },
  { title: "Electromagnetic Induction and Alternating Currents", chapters: ["12-phy-6", "12-phy-7"] },
  { title: "Electromagnetic Waves", chapters: ["12-phy-8"] },
  { title: "Optics", chapters: ["12-phy-9", "12-phy-10"] },
  { title: "Dual Nature of Matter and Radiation", chapters: ["12-phy-11"] },
  { title: "Atoms and Nuclei", chapters: ["12-phy-12", "12-phy-13"] },
  { title: "Electronic Devices", chapters: ["12-phy-14"] },
  // The lab experiments (vernier calipers, screw gauge, metre bridge, diode curves, ...).
  { title: "Experimental Skills", chapters: [{ missing: "Experimental Skills" }] },
];

// The same 20 Chemistry units in both exams.
const chemistryUnits: ExamUnit[] = [
  { title: "Some Basic Concepts in Chemistry", chapters: ["11-chem-1"] },
  { title: "Atomic Structure", chapters: ["11-chem-2"] },
  { title: "Chemical Bonding and Molecular Structure", chapters: ["11-chem-4"] },
  { title: "Chemical Thermodynamics", chapters: ["11-chem-5"] },
  { title: "Solutions", chapters: ["12-chem-2"] },
  { title: "Equilibrium", chapters: ["11-chem-6"] },
  { title: "Redox Reactions and Electrochemistry", chapters: ["11-chem-7", "12-chem-3"] },
  { title: "Chemical Kinetics", chapters: ["12-chem-4"] },
  { title: "Classification of Elements and Periodicity in Properties", chapters: ["11-chem-3"] },
  // Not in the new NCERT books; the old-syllabus p-Block chapters on the website are left out.
  { title: "p-Block Elements", chapters: [{ missing: "p-Block Elements (Groups 13 to 18)" }] },
  { title: "d- and f-Block Elements", chapters: ["12-chem-8"] },
  { title: "Coordination Compounds", chapters: ["12-chem-9"] },
  // Purification and analysis are taught in "Organic Chemistry - Some Basic Principles and Techniques".
  { title: "Purification and Characterisation of Organic Compounds", chapters: ["11-chem-8"] },
  { title: "Some Basic Principles of Organic Chemistry", chapters: ["11-chem-8"] },
  { title: "Hydrocarbons", chapters: ["11-chem-9"] },
  { title: "Organic Compounds Containing Halogens", chapters: ["12-chem-10"] },
  { title: "Organic Compounds Containing Oxygen", chapters: ["12-chem-11", "12-chem-12"] },
  { title: "Organic Compounds Containing Nitrogen", chapters: ["12-chem-13"] },
  { title: "Biomolecules", chapters: ["12-chem-14"] },
  // Salt analysis, titrations, preparations, detection of elements and functional groups.
  { title: "Principles Related to Practical Chemistry", chapters: [{ missing: "Principles Related to Practical Chemistry" }] },
];

const biologyUnits: ExamUnit[] = [
  { title: "Diversity in Living World", chapters: ["11-bio-1", "11-bio-2", "11-bio-3", "11-bio-4"] },
  { title: "Structural Organisation in Animals and Plants", chapters: [{ missing: "Morphology of Flowering Plants" }, "11-bio-6", "11-bio-7"] },
  { title: "Cell Structure and Function", chapters: ["11-bio-8", "11-bio-9", "11-bio-10"] },
  { title: "Plant Physiology", chapters: ["11-bio-11", "11-bio-12", "11-bio-13"] },
  { title: "Human Physiology", chapters: ["11-bio-14", "11-bio-15", "11-bio-16", "11-bio-17", "11-bio-18", "11-bio-19"] },
  { title: "Reproduction", chapters: ["12-bio-1", "12-bio-2", "12-bio-3"] },
  { title: "Genetics and Evolution", chapters: ["12-bio-4", "12-bio-5", "12-bio-6"] },
  { title: "Biology and Human Welfare", chapters: ["12-bio-7", "12-bio-8"] },
  { title: "Biotechnology and Its Applications", chapters: ["12-bio-9", "12-bio-10"] },
  { title: "Ecology and Environment", chapters: ["12-bio-11", "12-bio-12", "12-bio-13"] },
];

// The website has no Mathematics yet. These are the NCERT Class 11/12 chapters that teach each unit
// (all of them except Linear Inequalities and Linear Programming, which JEE Main doesn't ask).
const mathematicsUnits: ExamUnit[] = [
  { title: "Sets, Relations and Functions", chapters: [{ missing: "Sets" }, { missing: "Relations and Functions" }] },
  { title: "Complex Numbers and Quadratic Equations", chapters: [{ missing: "Complex Numbers and Quadratic Equations" }] },
  { title: "Matrices and Determinants", chapters: [{ missing: "Matrices" }, { missing: "Determinants" }] },
  { title: "Permutations and Combinations", chapters: [{ missing: "Permutations and Combinations" }] },
  { title: "Binomial Theorem and its Simple Applications", chapters: [{ missing: "Binomial Theorem" }] },
  { title: "Sequence and Series", chapters: [{ missing: "Sequences and Series" }] },
  { title: "Limit, Continuity and Differentiability", chapters: [{ missing: "Limits and Derivatives" }, { missing: "Continuity and Differentiability" }, { missing: "Application of Derivatives" }] },
  { title: "Integral Calculus", chapters: [{ missing: "Integrals" }, { missing: "Application of Integrals" }] },
  { title: "Differential Equations", chapters: [{ missing: "Differential Equations" }] },
  { title: "Co-ordinate Geometry", chapters: [{ missing: "Straight Lines" }, { missing: "Conic Sections" }] },
  { title: "Three Dimensional Geometry", chapters: [{ missing: "Introduction to Three Dimensional Geometry" }, { missing: "Three Dimensional Geometry" }] },
  { title: "Vector Algebra", chapters: [{ missing: "Vector Algebra" }] },
  { title: "Statistics and Probability", chapters: [{ missing: "Statistics" }, { missing: "Probability" }] },
  { title: "Trigonometry", chapters: [{ missing: "Trigonometric Functions" }, { missing: "Inverse Trigonometric Functions" }] },
];

export const EXAMS: ExamDef[] = [
  {
    slug: "jee-main",
    name: "JEE Main",
    fullName: "Joint Entrance Examination (Main)",
    tagline: "Physics, Chemistry and Mathematics for engineering entrance.",
    syllabus: "JEE (Main) 2027 syllabus, NTA",
    subjects: [
      { key: "physics", name: "Physics", units: physicsUnits("Units and Measurements") },
      { key: "chemistry", name: "Chemistry", units: chemistryUnits },
      { key: "mathematics", name: "Mathematics", units: mathematicsUnits },
    ],
  },
  {
    slug: "neet",
    name: "NEET",
    fullName: "National Eligibility cum Entrance Test (UG)",
    tagline: "Physics, Chemistry and Biology for medical entrance.",
    syllabus: "NEET (UG) syllabus, NMC",
    subjects: [
      { key: "physics", name: "Physics", units: physicsUnits("Physics and Measurement") },
      { key: "chemistry", name: "Chemistry", units: chemistryUnits },
      { key: "biology", name: "Biology", units: biologyUnits },
    ],
  },
];
