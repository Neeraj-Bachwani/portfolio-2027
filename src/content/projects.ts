import type { Channel } from "@/components/canvas/built/channels/channel";

/**
 * Every project on the site, in channel order. This is the only file to edit
 * when a project is replaced.
 *
 * Entry 1 is broadcast on television 1, entry 2 on television 2, and so on.
 * The televisions themselves (position, size, camera) live in
 * components/canvas/built/televisions.ts and know nothing about projects, so
 * swapping two entries here swaps what the two sets show.
 *
 * To replace a project, change its entry. Give it:
 *   lead + description   one sentence; `lead` opens it large, `description` goes on from there
 *   transmission         the typographic style that suits it, and its name broken into lines
 *   stack                one entry per technology; any number works in any style
 * and a `screen`:
 *   { still }                                   a picture
 *   { still, motion: { kind: "video", src } }   a short silent loop, 4:3
 *   { still, motion: { kind: "program", load } } a drawing in code (see canvas/built/channels)
 * The name is lettered on to pictures and videos automatically; set
 * `lettered: true` when the artwork already contains it.
 */
export type Project = {
  id: string;
  name: string;
  /** How its information is set when the television is watched from close by. */
  transmission: Transmission;
  /** The description is one sentence in two sizes: `lead` opens it large, `description` continues it. */
  lead: string;
  description: string;
  stack: readonly string[];
  screen: ProjectScreen;
  links: readonly { label: string; href: string }[];
  /** Filled in when the case study is written. Nothing is shown while it is null. */
  caseStudy: CaseStudy | null;
};

export type Transmission = {
  /**
   * sync    one strong line in three strips that fall into step; numbered parts
   * pixel   dot matrix against solid type; parts as a departures board
   * draft   outline first, then solid, with measured dimensions; parts as rooms on a plan
   * pair    two halves that come from opposite sides and overlap; parts in facing pairs
   * survey  wide map lettering over contours; parts as marked places on a route
   */
  style: "sync" | "pixel" | "draft" | "pair" | "survey";
  /** The name, broken into the lines it is set in. */
  title: readonly string[];
};

export type ProjectScreen = {
  /** 4:3, at least 1024 x 768. Shown in the static version and if the motion can't load. */
  still: string;
  motion?: { kind: "program"; load: () => Promise<{ default: Channel }> } | { kind: "video"; src: string };
  lettered?: boolean;
};

export type CaseStudy = {
  intro: string;
  sections: readonly { heading: string; body: string; image?: { src: string; alt: string; width: number; height: number } }[];
};

export const PROJECTS: readonly [Project, Project, Project, Project, Project] = [
  {
    id: "venturers",
    name: "Venturers",
    transmission: { style: "sync", title: ["Venturers"] },
    lead: "An employee management platform",
    description: "that centralizes job assignments, attendance, worksite operations and employee records, with secure authentication and offline synchronization.",
    stack: ["React Native", "Expo", "Python", "Flask", "SQLite", "PostgreSQL", "SQLAlchemy", "Docker", "NGINX", "REST API"],
    screen: { still: "/images/projects/venturers.webp", lettered: true, motion: { kind: "program", load: () => import("@/components/canvas/built/channels/venturers") } },
    links: [],
    caseStudy: null,
  },
  {
    id: "night-city",
    name: "Night City",
    transmission: { style: "pixel", title: ["Night", "City"] },
    lead: "A cyberpunk-inspired interactive dashboard",
    description: "combining live weather, location services, mini-games and music within a futuristic desktop interface.",
    stack: ["React", "JavaScript", "Tailwind CSS", "Weather API", "Geolocation API"],
    screen: { still: "/images/projects/night-city.webp", lettered: true, motion: { kind: "program", load: () => import("@/components/canvas/built/channels/night-city") } },
    links: [],
    caseStudy: null,
  },
  {
    id: "brick-developments",
    name: "Brick Developments",
    transmission: { style: "draft", title: ["Brick", "Developments"] },
    lead: "A real estate platform concept",
    description: "bringing property discovery, listing management, contractor coordination and mortgage calculations into a unified experience.",
    stack: ["Next.js", "React", "JavaScript", "CSS", "Supabase", "PostgreSQL"],
    screen: { still: "/images/projects/brick-developments.webp", lettered: true, motion: { kind: "program", load: () => import("@/components/canvas/built/channels/brick-developments") } },
    links: [],
    caseStudy: null,
  },
  {
    id: "rinder",
    name: "Rinder",
    transmission: { style: "pair", title: ["Rin", "der"] },
    lead: "A shared-housing concept",
    description: "designed to simplify roommate discovery, rental searches and connections between prospective tenants.",
    stack: ["CSS", "Framer Motion", "Figma", "UI/UX Design"],
    screen: { still: "/images/projects/rinder.webp", lettered: true, motion: { kind: "program", load: () => import("@/components/canvas/built/channels/rinder") } },
    links: [],
    caseStudy: null,
  },
  {
    id: "hidden-gems",
    name: "Hidden Gems",
    transmission: { style: "survey", title: ["Hidden", "Gems"] },
    lead: "A location-sharing application",
    description: "designed to help users discover, bookmark and share overlooked places through an interactive map.",
    stack: ["React Native", "Expo", "TypeScript", "Supabase", "Maps API"],
    screen: { still: "/images/projects/hidden-gems.webp", lettered: true, motion: { kind: "program", load: () => import("@/components/canvas/built/channels/hidden-gems") } },
    links: [],
    caseStudy: null,
  },
];
