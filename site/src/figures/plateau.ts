/** §4 the long plateau: squared weights and accuracy for weight decay 1.0, 0.3 and 0, morphing between runs. */
import { loader as defaultLoader, DataUnavailable, type Loader } from "../core/loader";
import { setupCanvas, showStatus, fmtStep, fmtPct } from "../core/figure";
import { CAT_A } from "../core/palette";
import { createSegmented } from "../core/segmented";
import { prefersReducedMotion } from "../core/reducedMotion";
import { easeInOut } from "../core/interp";
import { mountChart, type ChartSpec, type Series } from "./chart/lineChart";
import { morphSeries, type XY } from "./chart/morph";
import { chartCursor, onCursor } from "./chart/cursor";

const WDS = [1, 0.3, 0] as const;
/** Colour follows the run, never its rank. */
export const WD_COLOR: Record<number, string> = { 1: CAT_A.test, 0.3: CAT_A.teal, 0: CAT_A.plum };
const wdLabel = (wd: number) => (wd === 0 ? "0" : wd.toFixed(1));

export interface PlateauRun { name: string; wd: number; grok_step: number | null; mem: number | null; train: XY; test: XY; sqw: XY }

export async function plateauRuns(L: Loader = defaultLoader): Promise<PlateauRun[]> {
  const man = await L.manifest();
  const pick = WDS.map(wd => man.runs.find(r => r.wd === wd && r.frac === 0.3 && r.seed === 0)).filter(r => r != null);
  return Promise.all(pick.map(async r => {
    const idx = await L.run(r.name), t = await L.table(idx, "metrics");
    const xs = t.col("step"), tr = t.col("train_acc");
    return { name: r.name, wd: r.wd, grok_step: idx.grok_step, mem: xs[tr.findIndex(a => a >= 0.99)] ?? null,
      train: { xs, ys: tr }, test: { xs, ys: t.col("test_acc") }, sqw: { xs, ys: t.col("sq_weights") } };
  }));
}

export interface PlateauState { ready: boolean; wd: number; markers: string[] }

export async function mount(fig: HTMLElement): Promise<{ state: PlateauState }> {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const state: PlateauState = { ready: false, wd: 1, markers: [] };
  const reduced = prefersReducedMotion();
  try {
    const runs = await plateauRuns();
    const byWd = (wd: number) => runs.find(r => r.wd === wd)!;
    let from = byWd(1), to = byWd(1), t0 = 0, u = 1;
    const MORPH_MS = 650;
    const xMax = Math.max(...runs.map(r => r.test.xs[r.test.xs.length - 1]));

    const cur = (k: "train" | "test" | "sqw"): XY => (u >= 1 ? to[k] : morphSeries(from[k], to[k], easeInOut(u)));
    const ghosts = (k: "test" | "sqw"): Series[] => runs.filter(r => r !== to).map(r => ({ id: `${r.name}-${k}`, label: "", color: "", ghost: true, ...r[k] }));
    const spec = (): ChartSpec => ({
      x: [1, xMax],
      cursor: chartCursor(),
      markers: [{ step: to.mem, label: "memorized" }, { step: to.grok_step, label: "grokked" }],
      panels: [
        { title: "sum of squared weights", y: "log", domain: [700, 7000], ticks: [1000, 2000, 5000], fmt: v => v.toLocaleString("en-US"), vfmt: v => Math.round(v).toLocaleString("en-US"),
          series: [...ghosts("sqw"), { id: "sqw", label: `wd ${wdLabel(to.wd)}`, color: WD_COLOR[to.wd], ...cur("sqw") }] },
        { title: "accuracy", y: "lin", domain: [0, 1], ticks: [0, 0.5, 1], fmt: v => `${Math.round(v * 100)}%`, vfmt: fmtPct,
          series: [...ghosts("test"), { id: "train", label: "train", color: CAT_A.train, ...cur("train") }, { id: "test", label: "test", color: WD_COLOR[to.wd], ...cur("test") }] },
      ],
    });
    const chart = mountChart(host, spec, setupCanvas, fmtStep);
    onCursor(() => chart.redraw());

    const animate = (now: number) => {
      u = Math.min(1, (now - t0) / MORPH_MS);
      chart.redraw();
      if (u < 1) requestAnimationFrame(animate);
    };
    const ctl = fig.querySelector<HTMLElement>('.ctl[data-ctl="wd"]');
    if (ctl) createSegmented(ctl, {
      label: "Weight decay", value: "1",
      options: WDS.filter(wd => runs.some(r => r.wd === wd)).map(wd => ({ value: String(wd), label: wdLabel(wd) })),
      onChange: v => {
        const next = byWd(Number(v));
        from = { ...to, ...{ train: cur("train"), test: cur("test"), sqw: cur("sqw") } };   // morph from what is on screen
        to = next; state.wd = next.wd;
        state.markers = spec().markers.filter(m => m.step != null).map(m => m.label);
        if (reduced) { u = 1; chart.redraw(); } else { t0 = performance.now(); u = 0; requestAnimationFrame(animate); }
      },
    });
    Object.assign(state, { ready: true, markers: spec().markers.filter(m => m.step != null).map(m => m.label) });
  } catch (e) {
    showStatus(host, e instanceof DataUnavailable ? "The training data for this figure could not be loaded." : "This figure could not be drawn.");
    console.error(e);
  }
  return { state };
}
