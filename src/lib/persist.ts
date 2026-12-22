/**
 * Does `work` until it succeeds: again after 10, 20, 40 and 80 seconds, and
 * whenever the browser says it is back online. Returns a way to stop.
 */
export function persist<T>(work: () => Promise<T>, done: (value: T) => void, failed?: () => void) {
  let over = false;
  let busy = false;
  let wait = 10_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    over = true;
    clearTimeout(timer);
    window.removeEventListener("online", go);
  };
  const go = () => {
    if (over || busy) return;
    clearTimeout(timer);
    busy = true;
    work().then(
      (value) => {
        if (over) return;
        stop();
        done(value);
      },
      () => {
        busy = false;
        if (over) return;
        failed?.();
        if (wait > 80_000) return;
        timer = setTimeout(go, wait);
        wait *= 2;
      },
    );
  };
  window.addEventListener("online", go);
  go();
  return stop;
}
