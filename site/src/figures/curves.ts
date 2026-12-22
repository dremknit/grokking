/** §3 memorization: train/test accuracy and loss for the main run, with memorized/grokked markers. */
import { loader, DataUnavailable } from "../core/loader";
import { setupCanvas, showStatus, fmtStep, fmtPct } from "../core/figure";
import { CAT_A } from "../core/palette";
import { mountChart, fmtPow10, type ChartSpec } from "./chart/lineChart";
import { chartCursor, onCursor } from "./chart/cursor";

export interface CurvesState { ready: boolean; markers: string[]; series: string[] }

export async function mount(fig: HTMLElement): Promise<{ state: CurvesState }> {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const state: CurvesState = { ready: false, markers: [], series: [] };
  try {
    const man = await loader.manifest(), idx = await loader.run(man.main), t = await loader.table(idx, "metrics");
    const xs = t.col("step"), p = idx.p;
    const trainAcc = t.col("train_acc"), mem = xs[trainAcc.findIndex(a => a >= 0.99)] ?? null;
    const S = (id: string, label: string, color: string, col: string) => ({ id, label, color, xs, ys: t.col(col) });
    const spec = (): ChartSpec => ({
      x: [1, xs[xs.length - 1]],
      cursor: chartCursor(),
      markers: [{ step: mem, label: "memorized" }, { step: idx.grok_step, label: "grokked" }],
      panels: [
        { title: "accuracy", y: "lin", domain: [0, 1], ticks: [0, 0.5, 1], fmt: v => `${Math.round(v * 100)}%`, vfmt: fmtPct, refLine: 1 / p,
          series: [S("train", "train", CAT_A.train, "train_acc"), S("test", "test", CAT_A.test, "test_acc")] },
        { title: "loss", y: "log", domain: [1e-8, 100], ticks: [1e-8, 1e-5, 1e-2, 10], fmt: fmtPow10, vfmt: v => v.toPrecision(2),
          series: [S("train", "train", CAT_A.train, "train_loss"), S("test", "test", CAT_A.test, "test_loss")] },
      ],
    });
    const chart = mountChart(host, spec, setupCanvas, fmtStep);
    onCursor(() => chart.redraw());
    const s0 = spec();
    Object.assign(state, { ready: true, markers: s0.markers.filter(m => m.step != null).map(m => m.label), series: s0.panels[0].series.map(s => s.id) });
  } catch (e) {
    showStatus(host, e instanceof DataUnavailable ? "The training data for this figure could not be loaded." : "This figure could not be drawn.");
    console.error(e);
  }
  return { state };
}
