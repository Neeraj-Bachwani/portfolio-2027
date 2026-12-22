"use client";

import { useEffect, useRef, type MouseEvent } from "react";

/** Home. The set switches over first, for half a second; without script it is a plain link. */
export function Reconnect({ children = "Re-establish connection", className = "da-dial" }: { children?: string; className?: string }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // coming back with the browser's back button finds the page as it was left
    const back = () => link.current?.closest("main")?.removeAttribute("data-tuning");
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    link.current!.closest("main")!.setAttribute("data-tuning", "");
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a new document is what is wanted
    window.setTimeout(() => window.location.assign("/"), 480);
  };
  // A plain link on purpose: home has its own document (a different root layout), and after an error a fresh start is wanted.
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a ref={link} href="/" onClick={go} className={className}>
      {children}
    </a>
  );
}
