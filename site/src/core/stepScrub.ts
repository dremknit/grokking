/** A figure's training-step scrubber: log-scaled slider over [0, last] that writes the shared time store. */
import { createScrubber } from "./scrub";
import { timeStore } from "./store";
import { fmtStep } from "./figure";

export function createStepScrubber(fig: HTMLElement, last: number, source: string, onUser?: () => void) {
  const maxLog = Math.log10(last);
  const fromUnit = (u: number) => (u <= 0 ? 0 : Math.pow(10, u * maxLog));
  const toUnit = (s: number) => (s <= 1 ? 0 : Math.min(1, Math.log10(s) / maxLog));
  const scrub = createScrubber(fig, {
    min: 0, max: 1000, value: Math.round(toUnit(timeStore.get().step) * 1000), label: "Training step",
    format: v => `step ${fmtStep(fromUnit(v / 1000))}`,
    onInput: v => { onUser?.(); timeStore.set(fromUnit(v / 1000), source); },
  });
  const unsub = timeStore.subscribe(v => { if (v.source !== source) scrub.set(Math.round(toUnit(v.step) * 1000)); });
  return { set: (step: number) => scrub.set(Math.round(toUnit(step) * 1000)), dispose: unsub, fromUnit, toUnit };
}
