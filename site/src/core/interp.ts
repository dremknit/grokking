export const logStep = (s: number) => Math.log10(Math.max(1, s));

/** Bracketing checkpoint indices for `step` and the blend t on a log-step scale. */
export function stepToFrame(steps: number[], step: number): { i0: number; i1: number; t: number } {
  const n = steps.length;
  if (step <= steps[0]) return { i0: 0, i1: 0, t: 0 };
  if (step >= steps[n - 1]) return { i0: n - 1, i1: n - 1, t: 0 };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; steps[m] <= step ? (lo = m) : (hi = m); }
  if (steps[lo] === step) return { i0: lo, i1: lo, t: 0 };
  const a = logStep(steps[lo]), b = logStep(steps[hi]);
  return { i0: lo, i1: hi, t: b === a ? 0 : (logStep(step) - a) / (b - a) };
}

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeInOut = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
