export interface TimeValue { step: number; source: string }
export interface TimeStore {
  get(): TimeValue;
  set(step: number, source: string): void;
  subscribe(fn: (v: TimeValue) => void): () => void;
}

export function createTimeStore(step = 0): TimeStore {
  let v: TimeValue = { step, source: "init" };
  const subs = new Set<(v: TimeValue) => void>();
  return {
    get: () => v,
    set(step, source) { v = { step, source }; subs.forEach(f => f(v)); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

/** Eased follower in log-step space: catches up with the store with time constant tauMs. */
export function follow(store: TimeStore, tauMs: number) {
  const L = (s: number) => Math.log10(Math.max(1, s));
  let cur = L(store.get().step);
  const f = {
    value: store.get().step,
    tick(dtMs: number) {
      const target = L(store.get().step);
      cur += (target - cur) * (1 - Math.exp(-dtMs / tauMs));
      if (Math.abs(target - cur) < 1e-4) cur = target;
      f.value = store.get().step === 0 && cur < 1e-4 ? 0 : Math.pow(10, cur);
      return f.value;
    },
    snap() { cur = L(store.get().step); f.value = store.get().step; },
  };
  return f;
}

/** The page-wide training-time cursor. */
export const timeStore = createTimeStore(0);
