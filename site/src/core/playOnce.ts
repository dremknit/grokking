/**
 * Play the shared training time from step 1 to `last` once (log time), the first time a figure is
 * well in view. Only one figure plays at a time, so neighbours never both drive the shared clock,
 * and none plays after the reader has scrubbed any figure.
 */
import { timeStore } from "./store";

let active: object | null = null;
/** Set once the reader scrubs any figure: from then on the reader owns the timeline and nothing autoplays. */
let readerOwnsTime = false;

export function createPlayOnce(fig: HTMLElement, last: number, source: string, durationMs: number, reduced: boolean) {
  let started = reduced, playing = false;
  const me = {};
  const ml = Math.log10(last);
  const visible = () => {
    const r = fig.getBoundingClientRect(), h = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
    return h / Math.min(r.height || 1, innerHeight) >= 0.4;
  };
  const release = () => { playing = false; if (active === me) active = null; };
  return {
    /** call every frame; returns true while playing */
    tick(dt: number) {
      if (!started && !readerOwnsTime && active === null && visible()) { started = true; playing = true; active = me; timeStore.set(1, source); }
      if (!playing) return false;
      const cur = Math.log10(Math.max(1, timeStore.get().step));
      const next = Math.pow(10, Math.min(ml, cur + (ml * dt) / durationMs));
      timeStore.set(next, source);
      if (next >= last) release();
      return playing;
    },
    /** the reader scrubbed this figure */
    stop() { started = true; readerOwnsTime = true; release(); },
  };
}
