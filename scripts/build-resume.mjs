/**
 * docs/resume/content.mjs -> a one-page PDF with real text, printed by the
 * Chrome (or Edge) already installed on this computer. `npm run resume`
 *
 * One column, system font, plain headings in reading order: what applicant
 * tracking systems parse reliably. CHROME_PATH overrides the browser.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { draft, resume as r } from "../docs/resume/content.mjs";

const NAME = "Neeraj_Bachwani_Resume";
const out = resolve(import.meta.dirname, "..", draft ? `docs/resume/${NAME}_DRAFT.pdf` : `public/${NAME}.pdf`);
const e = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (text, href) => (href ? `<a href="${e(href)}">${e(text)}</a>` : e(text));
const section = (title, body) => (body ? `<section><h2>${title}</h2>${body}</section>` : "");
const points = (list) => (list?.length ? `<ul>${list.map((p) => `<li>${e(p)}</li>`).join("")}</ul>` : "");

const html = `<!doctype html><html lang="en-CA"><head><meta charset="utf-8"><title>${e(r.name)}, résumé</title><meta name="author" content="${e(r.name)}">
<style>
@page { size: Letter; margin: 0.6in 0.7in; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font: 9.7pt/1.4 Arial, Helvetica, sans-serif; color: #111; }
a { color: inherit; text-decoration: none; }
h1 { font-size: 22pt; line-height: 1.1; letter-spacing: -0.3pt; }
.title { font-size: 11pt; margin-top: 2pt; }
.contact { margin-top: 5pt; font-size: 9pt; line-height: 1.5; }
.contact span { white-space: nowrap; margin-right: 13pt; }
section { margin-top: 11.5pt; }
h2 { font-size: 11pt; line-height: 1.2; border-bottom: 0.75pt solid #111; padding-bottom: 2.5pt; margin-bottom: 5pt; }
.row { display: flex; justify-content: space-between; gap: 14pt; }
.row span { white-space: nowrap; }
.entry { break-inside: avoid; }
.entry + .entry { margin-top: 6pt; }
h3 { font-size: 9.7pt; display: inline; }
.stack { color: #444; font-size: 9pt; }
ul { padding-left: 11pt; }
li { margin-top: 1pt; }
.skill + .skill { margin-top: 1.5pt; }
</style></head><body>
<header><h1>${e(r.name)}</h1><p class="title">${e(r.title)}, ${e(r.place)}</p>
<p class="contact">${r.contact.map((c) => `<span>${link(c.text, c.href)}</span>`).join(" ")}</p></header>
${section("Professional summary", `<p>${e(r.summary)}</p>`)}
${section("Technical skills", r.skills.map(([k, v]) => `<p class="skill"><strong>${e(k)}:</strong> ${e(v)}</p>`).join(""))}
${section("Experience", r.experience.map((x) => `<div class="entry"><div class="row"><div><h3>${e(x.role)}</h3>, ${e(x.employer)}${x.place ? `, ${e(x.place)}` : ""}</div><span>${e(x.dates)}</span></div>${points(x.points)}</div>`).join(""))}
${section("Selected projects", r.projects.map((p) => `<div class="entry"><div class="row"><div><h3>${e(p.name)}</h3>, ${e(p.what)}</div>${p.href ? `<span>${link(p.href.replace(/^https:\/\//, ""), p.href)}</span>` : ""}</div><p class="stack">${e(p.stack)}</p>${points(p.points)}</div>`).join(""))}
${section("Education", r.education.map((x) => `<div class="entry row"><div><h3>${e(x.school)}</h3><p>${e(x.detail)}</p></div><span>${e(x.dates)}</span></div>`).join(""))}
</body></html>`;

const browser = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => p && existsSync(p));
if (!browser) throw new Error("No Chrome or Edge found. Set CHROME_PATH.");

const tmp = mkdtempSync(join(tmpdir(), "resume-"));
try {
  const page = join(tmp, "resume.html");
  writeFileSync(page, html);
  execFileSync(browser, ["--headless", "--disable-gpu", "--no-pdf-header-footer", `--user-data-dir=${join(tmp, "profile")}`, `--print-to-pdf=${out}`, pathToFileURL(page).href], { stdio: "ignore", timeout: 60_000 });
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(`${draft ? "Draft" : "Résumé"} written to ${out}`);
