/**
 * §6 neurons: activation maps of the selected MLP neurons over all (a, b), a down and b across,
 * on the sequential dark-stage scale (per neuron, 0 → its max over training). Follows the shared time,
 * driven here by an always-visible scrubber rather than an autoplay.
 */
import { loader, DataUnavailable } from "../core/loader";
import { setupCanvas, showStatus, fmtStep } from "../core/figure";
import { timeStore, follow } from "../core/store";
import { scheduler } from "../core/scheduler";
import { prefersReducedMotion } from "../core/reducedMotion";
import { stepToFrame } from "../core/interp";
import { createStepScrubber } from "../core/stepScrub";
import { seqB, lut } from "../core/palette";

const FONT = `"Source Serif 4", "Source Serif Fallback", Georgia, serif`;
const INK = "#e9ecef", MUTED = "#8b939c";

export interface NeuronsState { ready: boolean; tiles: number; labels: string[]; renderer: "canvas2d"; frame: number; frames: number }

export async function mount(fig: HTMLElement): Promise<{ state: NeuronsState }> {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const state: NeuronsState = { ready: false, tiles: 0, labels: [], renderer: "canvas2d", frame: 0, frames: 0 };
  const reduced = prefersReducedMotion();
  try {
    const man = await loader.manifest(), idx = await loader.run(man.main);
    const meta = idx.blobs.neurons;
    const data = await loader.blob(idx, "neurons") as Uint8Array;
    const [T, N, p] = meta.shape, steps = meta.steps!, ids = meta.ids!, dom = meta.dominant!, his = meta.hi as number[];
    const cell = p * p, last = steps[T - 1];
    const LUT = lut(seqB, 256);

    // one offscreen 113×113 canvas per tile, scaled up crisply
    const tileCanvases = Array.from({ length: Math.min(9, N) }, () => {
      const c = document.createElement("canvas"); c.width = p; c.height = p;
      return { c, ctx: c.getContext("2d")!, img: new ImageData(p, p) };
    });
    let nTiles = 0, dirty = true, lastFrameKey = "";
    const follower = follow(timeStore, 120);
    // manual only: the reader drives this figure with the scrubber (no play-through on first view)
    createStepScrubber(fig, last, "neurons");
    const { canvas, state: cs } = setupCanvas(host, () => (dirty = true));
    const ctx = canvas.getContext("2d")!;

    const grid = (w: number) => (w < 600 ? 2 : 3);
    const layout = (w: number, h: number) => {
      const g = grid(w), gap = g === 3 ? 14 : 10, top = 6, labH = 20, side = Math.min((w - gap * (g - 1)) / g, (h - top - g * labH - gap * (g - 1)) / g);
      const x0 = (w - (side * g + gap * (g - 1))) / 2;
      return { g, gap, side, x0, top, labH };
    };

    function fill(j: number, f: { i0: number; i1: number; t: number }) {
      const { ctx: tctx, img, c } = tileCanvases[j], d = img.data;
      const o0 = (f.i0 * N + j) * cell, o1 = (f.i1 * N + j) * cell, t = f.t;
      // each tile is scaled to its own current maximum: the figure is about shape (noise → grid); hover shows true values
      let mx = 1;
      for (let i = 0; i < cell; i++) mx = Math.max(mx, data[o0 + i] + (data[o1 + i] - data[o0 + i]) * t);
      const k = 255 / mx;
      for (let i = 0; i < cell; i++) {
        const v = Math.round((data[o0 + i] + (data[o1 + i] - data[o0 + i]) * t) * k), q = v * 4, o = i * 4;
        d[o] = LUT[q]; d[o + 1] = LUT[q + 1]; d[o + 2] = LUT[q + 2]; d[o + 3] = 255;
      }
      tctx.putImageData(img, 0, 0);
      return c;
    }

    function draw(s: number) {
      const w = cs.w / cs.dpr, h = cs.h / cs.dpr, L = layout(w, h), f = stepToFrame(steps, s);
      nTiles = Math.min(L.g * L.g, N);
      ctx.setTransform(cs.dpr, 0, 0, cs.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = false;
      const labels: string[] = [];
      for (let j = 0; j < nTiles; j++) {
        const r = Math.floor(j / L.g), col = j % L.g;
        const x = L.x0 + col * (L.side + L.gap), y = L.top + r * (L.side + L.gap + L.labH);
        ctx.drawImage(fill(j, f), x, y, L.side, L.side);
        const label = `k = ${dom[j]}`;
        labels.push(label);
        ctx.font = `400 12px ${FONT}`; ctx.textBaseline = "top";
        ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.fillText(label, x, y + L.side + 4);
        ctx.fillStyle = MUTED; ctx.textAlign = "right"; ctx.fillText(`neuron ${ids[j]}`, x + L.side, y + L.side + 4);
      }
      Object.assign(state, { ready: true, tiles: nTiles, labels, frame: f.t >= 0.5 ? f.i1 : f.i0, frames: T });
      readout.textContent = `step ${fmtStep(s)}`;
      lastLayout = L;
    }
    let lastLayout: ReturnType<typeof layout> | null = null;
    const readout = document.createElement("span");
    readout.className = "fig-step"; readout.setAttribute("aria-hidden", "true");
    fig.querySelector(".caption")?.append(" ", readout);

    // hover: which pair and how active
    const tip = document.createElement("div"); tip.className = "chart-tip"; tip.hidden = true; tip.setAttribute("aria-hidden", "true"); host.append(tip);
    host.addEventListener("pointermove", (e) => {
      const L = lastLayout; if (!L) return;
      const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const col = Math.floor((x - L.x0) / (L.side + L.gap)), row = Math.floor((y - L.top) / (L.side + L.gap + L.labH));
      const j = row * L.g + col, lx = x - L.x0 - col * (L.side + L.gap), ly = y - L.top - row * (L.side + L.gap + L.labH);
      if (col < 0 || col >= L.g || row < 0 || j >= nTiles || lx > L.side || ly > L.side) { tip.hidden = true; return; }
      const a = Math.min(p - 1, Math.floor((ly / L.side) * p)), b = Math.min(p - 1, Math.floor((lx / L.side) * p));
      const f = stepToFrame(steps, follower.value), i = a * p + b;
      const v = (data[(f.i0 * N + j) * cell + i] * (1 - f.t) + data[(f.i1 * N + j) * cell + i] * f.t) / 255 * his[j];
      tip.textContent = `a = ${a}, b = ${b}: activation ${v.toFixed(2)}`;
      tip.hidden = false;
      tip.style.transform = `translate(${Math.min(x + 12, r.width - tip.offsetWidth - 4)}px, ${Math.max(4, y - 34)}px)`;
    });
    host.addEventListener("pointerleave", () => (tip.hidden = true));

    scheduler.register("neurons", fig, (dt) => {
      const s = reduced ? (follower.snap(), follower.value) : follower.tick(dt);
      const key = `${s.toFixed(3)}|${cs.w}x${cs.h}`;
      if (dirty || key !== lastFrameKey) { draw(s); lastFrameKey = key; dirty = false; }
    });
  } catch (e) {
    showStatus(host, e instanceof DataUnavailable ? "The training data for this figure could not be loaded." : "This figure could not be drawn.");
    console.error(e);
  }
  return { state };
}
