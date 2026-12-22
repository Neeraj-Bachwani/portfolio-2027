import type { CSSProperties } from "react";
import { CONTACT } from "@/content/contact";

const DEV = process.env.NODE_ENV === "development";

/** The shop's menu: one paper strip per way of reaching the person who isn't there. */
const STRIPS = [
  { id: "email", jp: "手紙", label: "Email", detail: CONTACT.email, href: CONTACT.email && `mailto:${CONTACT.email}` },
  { id: "github", jp: "倉庫", label: "GitHub", detail: CONTACT.github?.replace(/^https?:\/\/(www\.)?github\.com\//, ""), href: CONTACT.github },
  { id: "linkedin", jp: "名刺", label: "LinkedIn", detail: CONTACT.linkedin?.replace(/^https?:\/\/(www\.)?linkedin\.com\/in\//, "").replace(/\/$/, ""), href: CONTACT.linkedin },
  { id: "resume", jp: "履歴書", label: "Résumé", detail: CONTACT.resume && "PDF", href: CONTACT.resume },
].filter((s) => DEV || s.href);

export function Contact({ onOrder }: { onOrder: () => void }) {
  return (
    <section id="contact" data-end="contact" aria-labelledby="contact-title" tabIndex={-1} className="end-contact relative z-10 outline-none">
      <div className="end-contact-in">
        <div>
          <h2 id="contact-title" className="display end-made text-bone">
            You made it to the other end.
          </h2>
          <p className="mt-5 max-w-[30ch] font-sans text-xl leading-snug text-bone md:text-2xl">All these things I&apos;ve built. And it still comes down to human connection.</p>
        </div>

        <div className="end-rail">
          <ul aria-label={`Contact ${CONTACT.name}`} className="end-strips">
            {STRIPS.map((s, i) => {
              const inner = (
                <>
                  <span aria-hidden lang="ja" className="end-strip-jp">
                    {s.jp}
                  </span>
                  <span className="end-strip-en display">{s.label}</span>
                  <span className="end-strip-id font-sans">{s.detail ?? "not set"}</span>
                </>
              );
              return (
                <li key={s.id} style={{ "--i": i } as CSSProperties} className="end-hang">
                  {s.href ? (
                    <a href={s.href} {...(s.id === "email" ? {} : { target: "_blank", rel: "noreferrer" })} className="end-strip">
                      {inner}
                      {s.id !== "email" && <span className="sr-only"> (opens in a new tab)</span>}
                    </a>
                  ) : (
                    <span className="end-strip opacity-45">{inner}</span>
                  )}
                </li>
              );
            })}
            <li style={{ "--i": STRIPS.length } as CSSProperties} className="end-hang">
              <button type="button" onClick={onOrder} className="end-strip end-strip-red">
                <span aria-hidden lang="ja" className="end-strip-jp">
                  注文
                </span>
                <span className="end-strip-en display">Write to me</span>
                <span className="end-strip-id font-sans">order slip</span>
              </button>
            </li>
          </ul>
        </div>

        <p className="font-sans text-base leading-snug text-bone/85">
          <strong className="font-semibold text-bone">{CONTACT.name}</strong>
          <br />
          {CONTACT.role}, {CONTACT.place}
          {(CONTACT.availability || DEV) && (
            <>
              <br />
              <span className="text-signal">{CONTACT.availability ?? "Availability: not set"}</span>
            </>
          )}
        </p>
      </div>
    </section>
  );
}
