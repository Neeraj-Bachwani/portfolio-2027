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

export const LIMITS = { name: 100, email: 254, role: 140, message: 4000 } as const;
export const STATUSES = ["new", "in_progress", "replied", "completed"] as const;

/**
 * The one status THE_ARCHIVE shows. It is made of three stored facts (read,
 * archived, status), so an archived slip still knows whether it was answered.
 */
export const STATES = [
  { id: "new", label: "New" },
  { id: "read", label: "Read" },
  { id: "replied", label: "Replied" },
  { id: "in_progress", label: "In progress" },
  { id: "completed", label: "Completed" },
  { id: "archived", label: "Archived" },
] as const;
export type State = (typeof STATES)[number]["id"];
type Facts = { read: boolean; archived: boolean; status: (typeof STATUSES)[number] };
export const stateOf = (f: Facts): State => (f.archived ? "archived" : f.status !== "new" ? f.status : f.read ? "read" : "new");
export const factsOf = (s: State): Partial<Facts> =>
  s === "archived" ? { archived: true, read: true } : s === "new" || s === "read" ? { archived: false, status: "new", read: s === "read" } : { archived: false, status: s, read: true };

export type Field = "name" | "email" | "role" | "projectType" | "message" | "budget" | "timeline";
export type Slip = { kind: Kind } & Record<Field, string>;
export const EMPTY: Slip = { kind: "project", name: "", email: "", role: "", projectType: "", message: "", budget: "", timeline: "" };

type Row = { field: Field; optional?: boolean };
/**
 * Which lines are printed on the slip for each kind of inquiry, in order.
 * Companies and links belong in the description now; older slips keep theirs (THE_ARCHIVE still shows both).
 */
export const LINES: Record<Kind, readonly Row[]> = {
  project: [{ field: "name" }, { field: "email" }, { field: "projectType" }, { field: "message" }, { field: "budget" }, { field: "timeline" }],
  job: [{ field: "name" }, { field: "email" }, { field: "role" }, { field: "message" }],
  collab: [{ field: "name" }, { field: "email" }, { field: "message" }, { field: "timeline", optional: true }],
  message: [{ field: "name" }, { field: "email" }, { field: "message" }],
};

const CHOICES: Partial<Record<Field, readonly string[]>> = { projectType: PROJECT_TYPES, budget: BUDGETS, timeline: TIMELINES };
const EMAIL = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@.<>(),;:"\\[\]]{2,}$/;
const ONE_LINE: readonly Field[] = ["name", "email", "role"];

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
  role: "Write the role.",
  projectType: "Circle the closest one.",
  message: "Write what this is about.",
  budget: "Circle one. “Not sure yet” is fine.",
  timeline: "Circle one. “Not sure yet” is fine.",
};
