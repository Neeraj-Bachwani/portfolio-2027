import { SOUNDS, type SoundName, type Wave } from "./synth";

self.onmessage = (e: MessageEvent<{ name: SoundName; rate: number }>) => {
  const { name, rate } = e.data;
  const wave: Wave = SOUNDS[name](rate);
  self.postMessage({ name, wave }, { transfer: wave.channels.map((c) => c.buffer) });
};
