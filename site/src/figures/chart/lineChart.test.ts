import { describe, it, expect } from "vitest";
import { layoutChart, type ChartSpec } from "./lineChart";

const run = (final: number) => ({ xs: [0, 10, 100, 1000, 40000], ys: [0.01, 0.02, 1, 1, final] });
const spec = (markers: ChartSpec["markers"]): ChartSpec => ({
  x: [1, 40000],
  panels: [
    { y: "lin", domain: [0, 1], ticks: [0, 0.5, 1], fmt: v => `${v * 100}%`,
      series: [{ id: "train", label: "train", color: "#2561ce", ...run(1) }, { id: "test", label: "test", color: "#e15d18", ...run(0.03) }] },
    { y: "log", domain: [1e-8, 100], ticks: [1e-8, 1e-4, 1], fmt: v => String(v),
      series: [{ id: "train", label: "train", color: "#2561ce", xs: [0, 40000], ys: [4.7, 1e-7] }] },
  ],
  markers, cursor: null,
});

describe("layoutChart", () => {
  it("a run that never groks has no grok marker and finite label positions", () => {
    const L = layoutChart(spec([{ step: 140, label: "memorized" }, { step: null, label: "grokked" }]), 900, 400);
    expect(L.markers.map(m => m.label)).toEqual(["memorized"]);
    for (const p of L.panels) for (const l of p.labels) { expect(Number.isFinite(l.y)).toBe(true); expect(Number.isFinite(l.x)).toBe(true); }
  });
  it("dodges labels that would collide", () => {
    const s = spec([]); s.panels[0].series[1] = { ...s.panels[0].series[1], ...run(0.995) };
    const L = layoutChart(s, 900, 400);
    const [l0, l1] = [...L.panels[0].labels].sort((a, b) => a.y - b.y);
    expect(l1.y - l0.y).toBeGreaterThanOrEqual(13);
  });
  it("maps x on a log scale and the log y panel on a log scale", () => {
    const L = layoutChart(spec([]), 900, 400);
    const p = L.panels[1];
    expect(L.sx(1)).toBeCloseTo(L.plot.x0, 6); expect(L.sx(40000)).toBeCloseTo(L.plot.x1, 6);
    expect(p.sy(1e-8)).toBeCloseTo(p.y1, 6); expect(p.sy(100)).toBeCloseTo(p.y0, 6);
    expect(p.sy(1e-3)).toBeCloseTo((p.y0 + p.y1) / 2, 6);
  });
  it("clamps step 0 and non-positive log values instead of producing NaN", () => {
    const L = layoutChart(spec([]), 900, 400);
    expect(Number.isFinite(L.sx(0))).toBe(true);
    expect(Number.isFinite(L.panels[1].sy(0))).toBe(true);
  });
});

describe("layoutChart: phase bands and compact mode", () => {
  it("bands map to x positions in order and are absent when the spec has none", () => {
    const s = spec([]);
    expect(layoutChart(s, 900, 400).bands).toEqual([]);
    s.bands = [{ from: 0, to: 140, label: "memorization" }, { from: 140, to: 6530, label: "circuit formation" }, { from: 6530, to: 9440, label: "cleanup" }];
    const L = layoutChart(s, 900, 400);
    expect(L.bands.map(b => b.label)).toEqual(["memorization", "circuit formation", "cleanup"]);
    expect(L.bands[0].x0).toBeCloseTo(L.sx(1), 6);          // step 0 clamps to the axis start
    expect(L.bands[1].x0).toBeCloseTo(L.sx(140), 6); expect(L.bands[2].x1).toBeCloseTo(L.sx(9440), 6);
    expect(L.bands.every(b => Number.isFinite(b.x0) && Number.isFinite(b.x1) && b.x1 >= b.x0)).toBe(true);
  });
  it("compact mode uses tight margins and puts no labels in a gutter", () => {
    const s = spec([]); s.compact = true;
    const L = layoutChart(s, 240, 160);
    expect(L.plot.x1).toBeGreaterThan(240 - 20);
    expect(L.panels.every(p => p.labels.length === 0)).toBe(true);
  });
});
