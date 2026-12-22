"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

// Register plugins once, client-side only. Import gsap from here everywhere.
if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);
  // Parts of a transmission are optional (links, a second title line): an empty selection is not a mistake.
  gsap.config({ nullTargetWarn: false });
}

export { gsap, ScrollTrigger, SplitText, useGSAP };
