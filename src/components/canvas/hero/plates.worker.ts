import { cutPlates, type Surface } from "./plateCut";

onmessage = (e: MessageEvent<Surface>) => {
  const p = cutPlates(e.data);
  (self as unknown as Worker).postMessage(p, [p.position.buffer, p.normal.buffer, p.shard.buffer, p.index.buffer, p.centers.buffer] as ArrayBuffer[]);
};
