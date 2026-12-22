import { describe, it, expect } from "vitest";
import { waveShares } from "../../plugins/neuronFourier";

const p = 113, w = (k: number) => (2 * Math.PI * k) / p;
const map = (f: (a: number, b: number) => number) => { const m = new Float64Array(p * p); for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) m[a * p + b] = f(a, b); return m; };

describe("waveShares (share of a map's variance per 2D Fourier direction at frequency k)", () => {
  it("cos(ωa) + cos(ωb) is half a-only, half b-only", () => {
    const s = waveShares(map((a, b) => Math.cos(w(8) * a) + Math.cos(w(8) * b)), p, 8);
    expect(s.a).toBeCloseTo(0.5, 9); expect(s.b).toBeCloseTo(0.5, 9); expect(s.sum).toBeCloseTo(0, 9); expect(s.diff).toBeCloseTo(0, 9);
  });
  it("cos(ω(a+b)) is all a+b; a product of waves splits evenly into a+b and a−b", () => {
    expect(waveShares(map((a, b) => Math.cos(w(21) * (a + b) + 0.3)), p, 21).sum).toBeCloseTo(1, 9);
    const s = waveShares(map((a, b) => Math.cos(w(1) * a) * Math.cos(w(1) * b)), p, 1);
    expect(s.sum).toBeCloseTo(0.5, 9); expect(s.diff).toBeCloseTo(0.5, 9);
  });
  it("ignores the constant and other frequencies", () => {
    const s = waveShares(map((a) => 5 + Math.cos(w(3) * a)), p, 8);
    expect(s.a + s.b + s.sum + s.diff).toBeCloseTo(0, 9);
  });
});
