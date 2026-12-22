import { PROJECTS } from "@/content/projects";

/**
 * What the televisions say, in words. They are drawn on a canvas, so without
 * this a screen reader (or a search engine) would find five names and nothing else.
 */
export function ProjectIndex() {
  return (
    <div className="sr-only">
      {PROJECTS.map((p) => (
        <article key={p.id}>
          <h3>{p.name}</h3>
          <p>
            {p.lead} {p.description}
          </p>
          <p>Built with {p.stack.join(", ")}.</p>
        </article>
      ))}
    </div>
  );
}
