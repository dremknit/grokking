import { describe, it, expect } from "vitest";
import { logGrid, resampleLog, morphSeries } from "./morph";

const xs = [0, 1, 10, 100, 1000, 10000, 40000], ys = [0.01, 0.02, 0.1, 1, 1, 0.5, 0.2];
describe("log-x resampling and morph", () => {
  it("grid spans the domain on a log scale, endpoints exact", () => {
    const g = logGrid(1, 40000, 256);
    expect(g.length).toBe(256); expect(g[0]).toBe(1); expect(g[255]).toBe(40000);
    expect(Math.log10(g[128]) - Math.log10(g[127])).toBeCloseTo(Math.log10(g[1]) - Math.log10(g[0]), 9);
  });
  it("resampling hits the data at the endpoints and interpolates linearly in log x", () => {
    const r = resampleLog({ xs, ys }, logGrid(1, 40000, 256));
    expect(r.ys[0]).toBeCloseTo(0.02, 12); expect(r.ys[255]).toBeCloseTo(0.2, 12);
    const r2 = resampleLog({ xs, ys }, [Math.sqrt(10)]);   // halfway between 1 and 10 in log
    expect(r2.ys[0]).toBeCloseTo(0.06, 12);
  });
  it("morphSeries(a, a, t) equals a", () => {
    const g = logGrid(1, 40000, 256), a = resampleLog({ xs, ys }, g);
    const m = morphSeries(a, a, 0.37);
    expect(Array.from(m.ys)).toEqual(Array.from(a.ys));
  });
  it("morphSeries(a, b, 1) equals b resampled, and t = 0 equals a resampled", () => {
    const b = { xs: [1, 100, 40000], ys: [1, 0, 1] };
    const g = logGrid(1, 40000, 256);
    const m1 = morphSeries({ xs, ys }, b, 1), m0 = morphSeries({ xs, ys }, b, 0);
    Array.from(resampleLog(b, g).ys).forEach((v, i) => expect(m1.ys[i]).toBeCloseTo(v, 12));
    Array.from(resampleLog({ xs, ys }, g).ys).forEach((v, i) => expect(m0.ys[i]).toBeCloseTo(v, 12));
  });
});
