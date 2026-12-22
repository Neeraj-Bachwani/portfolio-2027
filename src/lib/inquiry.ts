/**
 * The order slip: what can be asked for, and what counts as filled in.
 * Shared by the form and by the server route, so both judge a slip the same way.
 */
export const KINDS = [
  { id: "project", label: "Project inquiry", jp: "制作" },
  { id: "job", label: "Job opportunity", jp: "採用" },
  { id: "collab", label: "Creative collaboration", jp: "共作" },
  { id: "message", label: "General message", jp: "伝言" },
] as const;
export type Kind = (typeof KINDS)[number]["id"];

export const PROJECT_TYPES = ["Creative website or web experience", "Mobile application", "Full-stack platform", "Backend development or automation", "UI/UX design", "Something unconventional"] as const;
export const BUDGETS = ["Under $1,000", "$1,000–$3,000", "$3,000–$5,000", "$5,000–$10,000", "$10,000+", "Not sure yet"] as const;
export const TIMELINES = ["As soon as possible", "Within a month", "Within 1–3 months", "Flexible", "Not sure yet"] as const;

export const LIMITS = { name: 100, email: 254, company: 120, role: 140, message: 4000, links: 1000 } as const;
export const STATUSES = ["new", "in_progress", "replied", "closed"] as const;

export type Field = "name" | "email" | "company" | "role" | "projectType" | "message" | "budget" | "timeline" | "links";
export type Slip = { kind: Kind } & Record<Field, string>;
export const EMPTY: Slip = { kind: "project", name: "", email: "", company: "", role: "", projectType: "", message: "", budget: "", timeline: "", links: "" };

type Row = { field: Field; optional?: boolean };
/** Which lines are printed on the slip for each kind of inquiry, in order. */
export const LINES: Record<Kind, readonly Row[]> = {
  project: [{ field: "name" }, { field: "email" }, { field: "company", optional: true }, { field: "projectType" }, { field: "message" }, { field: "budget" }, { field: "timeline" }, { field: "links", optional: true }],
  job: [{ field: "name" }, { field: "email" }, { field: "company" }, { field: "role" }, { field: "message" }, { field: "links", optional: true }],
  collab: [{ field: "name" }, { field: "email" }, { field: "message" }, { field: "timeline", optional: true }, { field: "links", optional: true }],
  message: [{ field: "name" }, { field: "email" }, { field: "message" }],
};

const CHOICES: Partial<Record<Field, readonly string[]>> = { projectType: PROJECT_TYPES, budget: BUDGETS, timeline: TIMELINES };
const EMAIL = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@.<>(),;:"\\[\]]{2,}$/;
const ONE_LINE: readonly Field[] = ["name", "email", "company", "role"];

/** Keeps line breaks; drops control and invisible formatting characters. */
export const clean = (s: string) =>
  s
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();

export type Errors = Partial<Record<Field, string>>;

/** Cleans the fields this kind of slip has, drops the others, and says what is wrong in words a visitor can act on. */
export function readSlip(raw: Slip): { slip: Slip; errors: Errors } {
  const slip: Slip = { ...EMPTY, kind: raw.kind };
  const errors: Errors = {};
  for (const { field, optional } of LINES[raw.kind]) {
    let v = clean(raw[field] ?? "");
    if (ONE_LINE.includes(field)) v = v.replace(/\s+/g, " ");
    slip[field] = v;
    const choices = CHOICES[field];
    if (!v) {
      if (!optional) errors[field] = MISSING[field];
    } else if (choices) {
      if (!choices.includes(v)) errors[field] = MISSING[field];
    } else if (v.length > LIMITS[field as keyof typeof LIMITS]) {
      errors[field] = `Keep this under ${LIMITS[field as keyof typeof LIMITS].toLocaleString("en-CA")} characters.`;
    } else if (field === "email" && !EMAIL.test(v)) {
      errors.email = "That address looks incomplete. It needs the form name@example.com.";
    } else if (field === "message" && v.length < 10) {
      errors.message = "Add a little more: a sentence is enough.";
    }
  }
  return { slip, errors };
}
const MISSING: Record<Field, string> = {
  name: "Write your name.",
  email: "Write an address for the reply.",
  company: "Write the company's name.",
  role: "Write the role.",
  projectType: "Circle the closest one.",
  message: "Write what this is about.",
  budget: "Circle one. “Not sure yet” is fine.",
  timeline: "Circle one. “Not sure yet” is fine.",
  links: "Add a link, or leave it empty.",
};
