import { gsap } from "@/lib/gsap";

/**
 * ASCII text-scramble reveal. Walks the element's text nodes (so nested
 * <span>s and their colours survive), types the text in left to right with a
 * short run of random ASCII glyphs at the leading edge. Characters not yet
 * reached are blank spaces, which keeps the line width fixed in the monospace
 * face (nothing reflows while it plays).
 *
 * Returns a GSAP tween, so it can be placed on any timeline.
 */

const CHARS = "01<>/\\|_-+=*#%:;[]";
const HEAD = 5; // length of the scrambling run at the leading edge

// Original strings, cached per text node so an interrupted run (e.g. React
// StrictMode remount, hover re-trigger) never captures scrambled text.
const ORIGINAL = new WeakMap<Text, string>();

function textNodes(el: HTMLElement) {
  const out: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode as Text;
    if (!ORIGINAL.has(n)) ORIGINAL.set(n, n.data);
    if (ORIGINAL.get(n)!.trim()) out.push(n);
  }
  return out;
}

/** Put every text node under `root` back to its original string. */
export function restoreScramble(root: HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode as Text;
    const o = ORIGINAL.get(n);
    if (o !== undefined) n.data = o;
  }
}

export function scrambleIn(el: HTMLElement, { duration, delay = 0 }: { duration?: number; delay?: number } = {}) {
  const nodes = textNodes(el);
  const originals = nodes.map((n) => ORIGINAL.get(n)!);
  const total = originals.reduce((s, t) => s + t.length, 0);
  const state = { p: 0 };
  let tick = 0;

  const render = (force = false) => {
    // Re-roll the glyphs at ~30fps; faster reads as noise, not scramble.
    if (!force && tick++ % 2) return;
    const head = state.p * (total + HEAD);
    let offset = 0;
    nodes.forEach((node, ni) => {
      const text = originals[ni];
      let out = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const k = offset + i;
        if (ch === " " || k < head - HEAD) out += ch;
        else if (k < head) out += CHARS[(Math.random() * CHARS.length) | 0];
        else out += "\u00a0";
      }
      node.data = out;
      offset += text.length;
    });
  };
  const restore = () => nodes.forEach((n, i) => (n.data = originals[i]));

  return gsap.to(state, {
    p: 1,
    duration: duration ?? gsap.utils.clamp(0.45, 1.1, total * 0.028),
    delay,
    ease: "none",
    onStart: () => render(true),
    onUpdate: () => render(),
    onComplete: restore,
    onInterrupt: restore,
  });
}
