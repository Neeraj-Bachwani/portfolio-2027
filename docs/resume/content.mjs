/**
 * Everything on the résumé. Edit this file, then run `npm run resume`.
 *
 * The command writes public/Neeraj_Bachwani_Resume.pdf, which the résumé strip
 * on the site opens (`resume` in src/content/contact.ts). With `draft` set to
 * true it writes a copy beside this file instead and leaves the public one alone.
 *
 * An empty list leaves its whole section out. Only put here what can be backed up.
 */
export const draft = false;

export const resume = {
  name: "Neeraj Bachwani",
  title: "Software Developer",
  place: "Alberta, Canada",
  contact: [
    { text: "specimen.nb.studio@gmail.com", href: "mailto:specimen.nb.studio@gmail.com" },
    { text: "github.com/Neeraj-Bachwani", href: "https://github.com/Neeraj-Bachwani" },
    { text: "linkedin.com/in/neeraj-bachwani-320b7229b", href: "https://www.linkedin.com/in/neeraj-bachwani-320b7229b/" },
    { text: "specimen-nb.vercel.app", href: "https://specimen-nb.vercel.app" },
  ],

  summary:
    "Software developer and SAIT graduate based in Alberta, Canada. Builds full-stack web and mobile applications, from REST APIs and relational databases to the interfaces people use, plus interactive 3D experiences for the web. Designed and built most of the projects below independently. Most interested in work where engineering and design meet.",

  skills: [
    ["Languages", "Python, TypeScript, JavaScript, C#, SQL, CSS"],
    ["Web and mobile", "React, Next.js, React Native, Expo, Tailwind CSS"],
    ["3D and motion", "Three.js, WebGL, React Three Fiber, GSAP, Framer Motion"],
    ["Back end and data", "Flask, SQLAlchemy, REST APIs, PostgreSQL, SQLite, Supabase"],
    ["Tools", "Docker, NGINX, Git, Vercel, Figma"],
  ],

  /** { role, employer, place, dates, points: ["…", "…"] }, newest first. */
  experience: [],

  projects: [
    {
      name: "SPECIMEN",
      what: "Interactive 3D portfolio",
      href: "https://specimen-nb.vercel.app",
      stack: "Next.js, React, TypeScript, Three.js, React Three Fiber, GSAP, Supabase, PostgreSQL",
      points: [
        "Scroll-driven site with real-time 3D scenes, custom shaders and a generated soundtrack, with calm and static modes for visitors who prefer less motion or have no 3D support.",
        "Contact form and anonymous notebook stored in PostgreSQL behind row-level security, server-side validation and rate limiting, with a private dashboard to manage them.",
      ],
    },
    {
      name: "Venturers",
      what: "Employee management platform",
      stack: "React Native, Expo, Python, Flask, PostgreSQL, SQLite, SQLAlchemy, Docker, NGINX",
      points: ["Brings job assignments, attendance, worksite operations and employee records into one system, with secure authentication and offline synchronization."],
    },
    {
      name: "Brick Developments",
      what: "Real estate platform concept",
      stack: "Next.js, React, JavaScript, Supabase, PostgreSQL",
      points: ["Combines property discovery, listing management, contractor coordination and mortgage calculations."],
    },
    {
      name: "Hidden Gems",
      what: "Location-sharing app",
      stack: "React Native, Expo, TypeScript, Supabase, Maps API",
      points: ["Lets people discover, bookmark and share overlooked places on an interactive map."],
    },
    {
      name: "Night City",
      what: "Interactive dashboard",
      href: "https://night-city-companion.vercel.app",
      stack: "React, JavaScript, Tailwind CSS, Weather and Geolocation APIs",
      points: ["Futuristic desktop-style interface with live weather, location services, mini-games and music."],
    },
    {
      name: "Rinder",
      what: "Shared-housing concept",
      stack: "Figma, UI/UX design, CSS, Framer Motion",
      points: ["Designed to simplify roommate discovery, rental searches and contact between prospective tenants."],
    },
  ],

  education: [{ school: "Southern Alberta Institute of Technology (SAIT)", detail: "Software Development, GPA: 4.0", dates: "Graduated 2025" }],
};
