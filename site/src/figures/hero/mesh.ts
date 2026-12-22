/** Strength of the 1px inset that marks held-out cells: full through the plateau, fading out as held-out accuracy goes from 95% to 100%, so the grokked table reads as solid colour. */
export const meshStrength = (testAcc: number): number => {
  const x = Math.min(1, Math.max(0, (1 - testAcc) / 0.05));
  return x * x * (3 - 2 * x);
};
