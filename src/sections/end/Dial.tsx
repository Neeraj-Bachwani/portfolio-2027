import type { CSSProperties, Ref, ButtonHTMLAttributes } from "react";

const C = 120;
const on = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [(C + Math.cos(a) * r).toFixed(2), (C + Math.sin(a) * r).toFixed(2)];
};
const line = (deg: number, a: number, b: number) => `M${on(deg, a).join(" ")}L${on(deg, b).join(" ")}`;
/** Where a finger stops on a real dial: about four o'clock. The circle is open there, like the letter in it. */
const STOP = 120;
const GAP = 24;
const arc = (r: number) => `M${on(STOP + GAP, r).join(" ")}A${r} ${r} 0 1 1 ${on(STOP, r).join(" ")}`;

const FINE = Array.from({ length: 72 }, (_, i) => i * 5).filter((d) => d < STOP || d > STOP + GAP);
/** Ten finger holes, thirty degrees apart, counted the way a dial counts. */
const HOLES = Array.from({ length: 10 }, (_, i) => STOP + 45 + i * 30);
const ticks = FINE.map((d) => line(d, 98, d % 30 ? 101.5 : 104.5)).join("");

/**
 * A rotary dial reduced to lines, with what to do in the middle: the key to
 * press, or, where the finger is the pointer and there is no such key, the word.
 * Everything follows one number, --hold (0 → 1), set on the section.
 */
export function Dial({ down, done, ref, ...rest }: { down: boolean; done: boolean; ref?: Ref<HTMLButtonElement> } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button ref={ref} type="button" data-down={down} data-done={done} className="dial" {...rest}>
      <svg aria-hidden viewBox="0 0 240 240" className="dial-lines">
        <path d={arc(114)} className="dial-rim" />
        <path d={arc(114)} pathLength={1} className="dial-arc" />
        <circle cx={C} cy={C} r="114" className="dial-out" />
        <path d={line(STOP + GAP / 2, 86, 119)} className="dial-stop" />
        <g className="dial-plate">
          {HOLES.map((d, i) => {
            const [x, y] = on(d, 84);
            return <circle key={d} cx={x} cy={y} r="3" className="dial-hole" style={{ "--k": i } as CSSProperties} />;
          })}
        </g>
      </svg>
      <svg aria-hidden viewBox="0 0 240 240" className="dial-lines">
        <path d={ticks} className="dial-ticks" />
      </svg>
      <span aria-hidden className="dial-lit">
        <svg viewBox="0 0 240 240" className="dial-lines">
          <path d={ticks} className="dial-ticks" />
        </svg>
      </span>
      <span aria-hidden className="dial-e by-key">
        E
      </span>
      <span aria-hidden className="dial-e dial-word by-touch">
        HOLD
      </span>
    </button>
  );
}
