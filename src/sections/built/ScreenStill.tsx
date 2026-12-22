import Image from "next/image";
import type { Project } from "@/content/projects";

/** A project's still, with its name lettered over a darker foot when the artwork doesn't carry it (as Broadcast.ts does in 3D). */
export function ScreenStill({ project: { name, screen }, sizes, className }: { project: Project; sizes: string; className?: string }) {
  return (
    <span aria-hidden className={`absolute inset-0 block ${className ?? ""}`}>
      <Image src={screen.still} alt="" fill sizes={sizes} className="object-cover" />
      {!screen.lettered && (
        <svg viewBox="0 0 400 300" preserveAspectRatio="none" className="absolute inset-0 size-full bg-linear-to-b from-void/0 from-55% to-void/80 to-95%">
          <text x="22" y="274" className="fill-bone font-display font-bold" fontSize={Math.min(76, 640 / name.length)}>
            {name.toUpperCase()}
          </text>
        </svg>
      )}
    </span>
  );
}
