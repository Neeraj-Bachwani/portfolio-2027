import { audio } from "./engine";

/**
 * Development only. Open the site with ?sound-check, on a phone through the
 * computer's own address on the same Wi-Fi, and it prints what the audio
 * hardware says next to what the site believes. There is nothing a page can
 * read about a silent switch: if everything here moves and nothing is heard,
 * that is what it is.
 */
const box = document.createElement("pre");
box.setAttribute("aria-hidden", "true");
box.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99;margin:0;padding:10px 12px;max-width:calc(100vw - 16px);background:rgb(5 5 5/.86);color:#e8e6e1;font:500 11px/1.5 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none";
document.body.append(box);

const log: string[] = [];
const note = (s: string) => {
  log.unshift(`${(performance.now() / 1000).toFixed(1)}s ${s}`);
  log.length = Math.min(log.length, 7);
};
for (const e of ["pointerup", "touchend", "click", "keydown", "visibilitychange", "pageshow", "focus"])
  window.addEventListener(e, () => note(`${e}${navigator.userActivation?.isActive ? " (counts as a gesture)" : ""}`), { capture: true, passive: true });
audio.subscribe(() => note(`→ ${audio.state()}`));

let ctx: AudioContext | null = null;
let ear: AnalyserNode | null = null;
let clock = 0;
const wave = new Float32Array(2048);
window.setInterval(() => {
  if (audio["ctx"] !== ctx) {
    ctx = audio["ctx"];
    ear = ctx && ctx.createAnalyser();
    if (ctx && ear) {
      (window as unknown as { __audio: { tap: AudioNode } }).__audio.tap.connect(ear);
      const mine = ctx;
      mine.addEventListener("statechange", () => note(`context: ${mine.state}`));
    }
  }
  ear?.getFloatTimeDomainData(wave);
  const db = ear ? 10 * Math.log10(wave.reduce((s, v) => s + v * v, 0) / wave.length + 1e-12) : -120;
  const now = ctx?.currentTime ?? 0;
  const type = (navigator as Navigator & { audioSession?: { type: string } }).audioSession?.type;
  box.textContent = [
    `control      ${audio.state()}   remembered ${audio.wanted() ? "on" : "off"}`,
    `context      ${ctx ? `${ctx.state}, clock ${now > clock ? "moving" : "STANDING STILL"}` : "none yet"}`,
    `hardware     ${ctx ? `${ctx.sampleRate} Hz, delay ${Math.round(((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000)} ms` : "-"}`,
    `silent switch ${type === undefined ? "can't be overruled here" : type === "playback" ? "overruled" : "respected"}`,
    `level        ${db < -110 ? "silence" : `${db.toFixed(0)} dB`}`,
    `sounds       ${audio["buffers"].size} made${audio["making"] ? `, making ${audio["making"]}` : ""}`,
    `places       ${[...audio["entries"]].map((e) => `${e.score.sounds[0]} ${["far", "near", "HERE"][e.near]}`).join(", ")}`,
    ...log,
  ].join("\n");
  clock = now;
}, 250);
