/** §8 three phases: train/test/restricted/excluded loss with the phase bands, and the Figure 1 table as an inset. */
import { loader, DataUnavailable } from "../core/loader";
import { setupCanvas, showStatus, fmtStep } from "../core/figure";
import { CAT_A } from "../core/palette";
import { scheduler } from "../core/scheduler";
import { prefersReducedMotion } from "../core/reducedMotion";
import { createStepScrubber } from "../core/stepScrub";
import { createPlayOnce } from "../core/playOnce";
import { mountChart, fmtPow10, type ChartSpec } from "./chart/lineChart";
import { chartCursor, onCursor } from "./chart/cursor";
import type { HeroState } from "./hero/hero";

export interface PhasesState { ready: boolean; bands: [number, number][]; markers: string[]; series: string[]; inset: HeroState | null }

export async function mount(fig: HTMLElement): Promise<{ state: PhasesState }> {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const state: PhasesState = { ready: false, bands: [], markers: [], series: [], inset: null };
  try {
    const man = await loader.manifest(), idx = await loader.run(man.main);
    const [t, pr] = await Promise.all([loader.table(idx, "metrics"), loader.table(idx, "progress")]);
    const xs = t.col("step"), last = xs[xs.length - 1], pxs = pr.col("step");
    const ph = idx.phases;
    const bands = ph ? [
      { from: ph.memorization[0], to: ph.memorization[1], label: "memorization" },
      { from: ph.circuit[0], to: ph.circuit[1], label: "circuit formation" },
      { from: ph.cleanup[0], to: ph.cleanup[1], label: "cleanup" },
    ] : [];
    const spec = (): ChartSpec => ({
      x: [1, last], cursor: chartCursor(), bands, gutter: 86,
      markers: [{ step: idx.grok_step, label: "grokked" }],
      panels: [{
        y: "log", domain: [1e-8, 100], ticks: [1e-8, 1e-5, 1e-2, 10], fmt: fmtPow10, vfmt: v => v.toPrecision(2),
        series: [
          { id: "train", label: "train", color: CAT_A.train, xs, ys: t.col("train_loss") },
          { id: "test", label: "test", color: CAT_A.test, xs, ys: t.col("test_loss") },
          { id: "restricted", label: "restricted", color: CAT_A.teal, xs: pxs, ys: pr.col("restricted_loss") },
          { id: "excluded", label: "excluded", color: CAT_A.plum, xs: pxs, ys: pr.col("excluded_loss") },
        ],
      }],
    });
    const chart = mountChart(host, spec, setupCanvas, fmtStep);
    onCursor(() => chart.redraw());

    // the shared time: a scrubber on this figure, and one play-through on first view
    const play = createPlayOnce(fig, last, "phases-auto", 8000, prefersReducedMotion());
    createStepScrubber(fig, last, "phases", () => play.stop());
    scheduler.register("phases-play", fig, (dt) => { play.tick(dt); });

    // inset: the Figure 1 table, unpinned, following the shared time
    const inset = document.createElement("div");
    inset.className = "fig-inset"; inset.setAttribute("aria-hidden", "true");
    inset.innerHTML = `<div class="fig-canvas" style="aspect-ratio: 1 / 1"></div>`;
    host.append(inset);
    import("./hero/hero").then(async ({ mountHero }) => {
      const h = await mountHero(inset, { pinned: false, id: "phases-hero" });
      state.inset = h.state;
    });

    const s0 = spec();
    Object.assign(state, { ready: true, bands: bands.map(b => [b.from, b.to]), markers: s0.markers.filter(m => m.step != null).map(m => m.label), series: s0.panels[0].series.map(s => s.id) });
  } catch (e) {
    showStatus(host, e instanceof DataUnavailable ? "The training data for this figure could not be loaded." : "This figure could not be drawn.");
    console.error(e);
  }
  return { state };
}
