"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Experience } from "@/lib/experience";
import { ROOMS } from "./rooms";

const OPTIONS: { id: Experience; name: string; about: string }[] = [
  { id: "cinematic", name: "Cinematic", about: "Everything moves." },
  { id: "calm", name: "Reduced motion", about: "The same 3D place, held still. The camera only moves when you scroll." },
  { id: "static", name: "Static", about: "Photographs of the walk. No 3D." },
];

type Props = {
  value: Experience;
  onChange: (e: Experience) => void;
  onRoom: (i: number) => void;
  /** Set when 3D can't run here, whatever the visitor prefers. */
  blocked: boolean;
  /** The 3D is running, but far below a watchable rate. */
  slow: boolean;
  quiet: boolean;
  /** The places the menu can go to. */
  rooms?: readonly { id: string; name: string }[];
};

/**
 * A small switch in the corner of the shrine. It also lists the rooms, so
 * nobody has to travel by scrolling: each link fades straight to its room.
 */
export function ExperienceSetting({ value, onChange, onRoom, blocked, slow, quiet, rooms = ROOMS }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  const shown = blocked ? "static" : value;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus({ preventScroll: true });
    };
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <div ref={root} data-experience-setting className={`${quiet ? "max-md:hidden" : ""} absolute right-(--grid-gutter) bottom-(--grid-gutter) font-sans text-bone`}>
      {open && (
        <div id={id} className="pointer-events-auto absolute right-0 bottom-full mb-2 w-[min(21rem,calc(100vw-2*var(--grid-gutter)))] bg-void p-5">
          <fieldset>
            <legend className="text-base font-semibold">Experience</legend>
            <div className="mt-2">
              {OPTIONS.map((o) => {
                const off = blocked && o.id !== "static";
                return (
                  <label key={o.id} className={`group flex gap-3 py-2 ${off ? "opacity-45" : "cursor-pointer"}`}>
                    <input
                      type="radio"
                      name={`${id}-experience`}
                      value={o.id}
                      checked={shown === o.id}
                      disabled={off}
                      onChange={() => onChange(o.id)}
                      className="peer sr-only"
                    />
                    {/* a small tube: lit when this is the channel you are on */}
                    <span aria-hidden className="mt-0.5 h-4 w-5 shrink-0 rounded-[5px] border border-bone/50 peer-checked:border-signal peer-checked:bg-signal peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-bone" />
                    <span className="text-base leading-snug">
                      {o.name}
                      <span className="block text-sm leading-snug text-bone/70">{o.about}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          {blocked && <p className="mt-1 text-sm leading-snug text-bone/70">3D couldn&apos;t start in this browser, so you are seeing the photographs.</p>}
          {!blocked && slow && value !== "static" && <p className="mt-1 text-sm leading-snug text-bone/70">3D is running slowly on this device. Static shows the same rooms.</p>}
          <nav aria-label="Rooms" className="mt-3 border-t border-ash pt-3">
            <ul className="flex flex-wrap gap-x-5">
              {rooms.map((r, i) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onRoom(i);
                      toggle.current?.focus({ preventScroll: true });
                    }}
                    className="py-2 text-base outline-none hover:text-signal focus-visible:text-signal focus-visible:underline"
                  >
                    {r.name}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      )}
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Experience: ${OPTIONS.find((o) => o.id === shown)!.name}`}
        onClick={() => setOpen((o) => !o)}
        className="pointer-events-auto -mr-3 -mb-2 flex min-h-11 items-center gap-2.5 bg-void/75 px-3 text-base outline-none hover:text-signal focus-visible:outline-2 focus-visible:outline-signal"
      >
        <span aria-hidden className={`h-3 w-4 rounded-[4px] border ${slow && !blocked && value !== "static" ? "border-signal" : "border-current"} ${shown === "cinematic" ? "bg-signal" : shown === "calm" ? "bg-signal/45" : ""}`} />
        {slow && !blocked && value !== "static" ? "Running slowly?" : OPTIONS.find((o) => o.id === shown)!.name}
      </button>
    </div>
  );
}
