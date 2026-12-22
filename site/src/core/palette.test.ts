import { describe, expect, it } from "vitest";
import { cyclicB, seqB, divB, divA, lut, deltaE, oklabOf, CAT_A } from "./palette";

describe("palette", () => {
  it("cyclic map is periodic", () => {
    expect(cyclicB(0)).toEqual(cyclicB(1));
    expect(cyclicB(0.25)).toEqual(cyclicB(1.25));
  });
  it("cyclic map steps are roughly even across 113 residues", () => {
    const d = Array.from({ length: 113 }, (_, i) => deltaE(cyclicB(i / 113), cyclicB((i + 1) / 113)));
    expect(Math.max(...d) / Math.min(...d)).toBeLessThan(2.5);
  });
  it("sequential map rises monotonically in lightness (dark stage)", () => {
    const L = Array.from({ length: 33 }, (_, i) => oklabOf(seqB(i / 32))[0]);
    L.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(L[i]));
  });
  it("diverging maps are neutral at 0 and distinct at the poles", () => {
    for (const div of [divA, divB]) {
      const [, a, b] = oklabOf(div(0));
      expect(Math.hypot(a, b)).toBeLessThan(0.02);
      expect(deltaE(div(-1), div(1))).toBeGreaterThan(20);
    }
  });
  it("lut packs RGBA bytes", () => {
    const t = lut(seqB, 256);
    expect(t.length).toBe(1024);
    expect(t[3]).toBe(255);
  });
  it("categorical A keeps the validated hexes", () => {
    expect(CAT_A).toEqual({ train: "#2561ce", test: "#e15d18", teal: "#05a388", plum: "#961770" });
  });
});
