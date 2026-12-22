/**
 * §9 robustness: small multiples of train/test accuracy for seeds 0–2 at 30% training data and seed 0 at
 * 50%, each with a strip of the Figure 1 table at a few moments, placed at their steps under the axis.
 */
import { loader, DataUnavailable, type RunIndex } from "../core/loader";
import { setupCanvas, showStatus, fmtStep, fmtPct } from "../core/figure";
import { CAT_A, cyclicB, STAGE } from "../core/palette";
import { mountChart, type ChartSpec, type ChartLayout } from "./chart/lineChart";
import { chartCursor, onCursor } from "./chart/cursor";

const PANELS: [number, number][] = [[0.3, 0], [0.3, 1], [0.3, 2], [0.5, 0]];
const THUMB = 24, FOOT = 32;

export interface RobustState { ready: boolean; panels: { name: string; grok: number | null; bands: number; thumbs: number }[] }

/** One small table image per exported frame: correct cells in their answer's colour, wrong cells dimmed. */
function thumbs(idx: RunIndex, pred: Uint8Array, mask: Uint8Array): HTMLCanvasElement[] {
  const p = idx.p, cell = p * p, [sr, sg, sb] = [0x0f, 0x12, 0x17];
  const pal = Array.from({ length: p }, (_, c) => cyclicB(c / p));
  return idx.steps.map((_, f) => {
    const c = document.createElement("canvas"); c.width = p; c.height = p;
    const ctx = c.getContext("2d")!, img = ctx.createImageData(p, p), d = img.data;
    for (let i = 0; i < cell; i++) {
      const a = Math.floor(i / p), b = i % p, v = pred[f * cell + i], ok = v === (a + b) % p;
      const k = ok ? 1 : mask[i] ? 0.5 : 0.18, [r, g, bl] = pal[v % p];
      d[i * 4] = sr + (r - sr) * k; d[i * 4 + 1] = sg + (g - sg) * k; d[i * 4 + 2] = sb + (bl - sb) * k; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  });
}

export async function mount(fig: HTMLElement): Promise<{ state: RobustState }> {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const state: RobustState = { ready: false, panels: [] };
  try {
    const man = await loader.manifest();
    const runs = PANELS.map(([f, s]) => man.runs.find(r => r.wd === 1 && r.frac === f && r.seed === s)).filter(r => r != null);
    if (!runs.length) throw new DataUnavailable("no robustness runs");
    host.classList.add("robust-grid");
    const legend = document.createElement("p");
    legend.className = "robust-legend";
    legend.innerHTML = `<span><i style="background:${CAT_A.train}"></i>train</span><span><i style="background:${CAT_A.test}"></i>test</span><span class="robust-legend-note">Below each chart: the table of Figure 1 at the step above it.</span>`;
    host.before(legend);

    const panels = await Promise.all(runs.map(async r => {
      const idx = await loader.run(r.name);
      const [t, pred, mask] = await Promise.all([loader.table(idx, "metrics"), loader.blob(idx, "hero_pred") as Promise<Uint8Array>, loader.blob(idx, "train_mask") as Promise<Uint8Array>]);
      return { r, idx, t, imgs: thumbs(idx, pred, mask) };
    }));

    for (const { r, idx, t, imgs } of panels) {
      const cell = document.createElement("div"); cell.className = "robust-cell";
      const h = document.createElement("p"); h.className = "robust-h";
      h.innerHTML = `seed ${r.seed}, ${Math.round(r.frac * 100)}% training data<br><span>${idx.grok_step == null ? "never groks" : `groks at step ${fmtStep(idx.grok_step)}`}</span>`;
      const ch = document.createElement("div"); ch.className = "robust-chart";
      cell.append(h, ch); host.append(cell);
      const xs = t.col("step"), last = xs[xs.length - 1];
      const spec = (): ChartSpec => ({
        x: [1, last], cursor: chartCursor(), compact: true, footer: FOOT,
        bands: idx.phases ? [] : undefined,   // light runs carry no phase analysis; draw none
        markers: [{ step: idx.grok_step, label: "grokked" }],
        panels: [{ y: "lin", domain: [0, 1], ticks: [0, 1], fmt: v => `${Math.round(v * 100)}%`, vfmt: fmtPct,
          series: [{ id: "train", label: "train", color: CAT_A.train, xs, ys: t.col("train_acc") }, { id: "test", label: "test", color: CAT_A.test, xs, ys: t.col("test_acc") }] }],
      });
      let placed = 0;
      const after = (ctx: CanvasRenderingContext2D, lay: ChartLayout) => {
        // thumbnails at their steps, skipping any that would overlap; always keep the last
        const xsT = idx.steps.map(s => lay.sx(Math.max(1, s)));
        const keep: number[] = [];
        for (let i = xsT.length - 1; i >= 0; i--) if (!keep.length || xsT[keep[keep.length - 1]] - xsT[i] >= THUMB + 4) keep.push(i);
        const y = lay.plot.y1 + 22;
        ctx.imageSmoothingEnabled = true;
        for (const i of keep) {
          const x = Math.min(lay.plot.x1 - THUMB, Math.max(lay.plot.x0, xsT[i] - THUMB / 2));
          ctx.fillStyle = STAGE; ctx.fillRect(x - 1, y - 1, THUMB + 2, THUMB + 2);
          ctx.drawImage(imgs[i], x, y, THUMB, THUMB);
        }
        placed = keep.length;
        rec.thumbs = placed;
      };
      const rec = { name: r.name, grok: idx.grok_step, bands: 0, thumbs: 0 };
      state.panels.push(rec);
      const chart = mountChart(ch, spec, setupCanvas, fmtStep, after);
      onCursor(() => chart.redraw());
    }
    // ready once every panel has painted its thumbnails
    const check = () => (state.panels.every(p => p.thumbs > 0) ? (state.ready = true) : requestAnimationFrame(check));
    check();
  } catch (e) {
    showStatus(host, e instanceof DataUnavailable ? "The training data for this figure could not be loaded." : "This figure could not be drawn.");
    console.error(e);
  }
  return { state };
}
