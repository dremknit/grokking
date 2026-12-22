import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { logitWaves } from "./algo";

const DATA = join(__dirname, "../../../data");
const man = JSON.parse(readFileSync(join(DATA, "manifest.json"), "utf8"));
const idx = JSON.parse(readFileSync(join(DATA, man.main, "index.json"), "utf8"));
const alpha: Record<string, number> = idx.alpha, p: number = idx.p;

describe("logitWaves", () => {
  it("one wave per key frequency, each α_k cos(ω_k(a+b−c)) over c = 0…p−1", () => {
    const w = logitWaves(41, 90, alpha, p);
    expect(w.keys).toEqual(Object.keys(alpha).map(Number).sort((x, y) => x - y));
    expect(w.perK).toHaveLength(w.keys.length);
    w.perK.forEach((wave, j) => {
      const k = w.keys[j];
      expect(wave).toHaveLength(p);
      expect(wave[25]).toBeCloseTo(alpha[k] * Math.cos((2 * Math.PI * k * (41 + 90 - 25)) / p), 4);
    });
    for (let c = 0; c < p; c++) expect(w.sum[c]).toBeCloseTo(w.perK.reduce((s, x) => s + x[c], 0), 4);
  });
  it("with our run's α, argmax of the sum is (a+b) mod p for 200 random pairs", () => {
    let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 200; i++) {
      const a = Math.floor(rnd() * p), b = Math.floor(rnd() * p);
      const { sum } = logitWaves(a, b, alpha, p);
      let best = 0; for (let c = 1; c < p; c++) if (sum[c] > sum[best]) best = c;
      expect(best).toBe((a + b) % p);
    }
  });
});
