/**
 * §5 embedding: the Fourier spectrum of W_E (56 bars, key frequencies labelled) beside the 113 number
 * embeddings projected onto one key frequency's cos/sin directions (final-checkpoint directions and scale,
 * so the finished circle has radius 1). Follows the shared training-time cursor; plays once on first view.
 */
import { loader, DataUnavailable } from "../core/loader";
import { setupCanvas, showStatus, fmtStep } from "../core/figure";
import { timeStore, follow } from "../core/store";
import { scheduler } from "../core/scheduler";
import { prefersReducedMotion } from "../core/reducedMotion";
import { stepToFrame, easeInOut } from "../core/interp";
import { createSegmented } from "../core/segmented";
import { createStepScrubber } from "../core/stepScrub";
import { CAT_B, cyclicB, rgbCss } from "../core/palette";
import { createPlayOnce } from "../core/playOnce";

const FONT = `"Source Serif 4", "Source Serif Fallback", Georgia, serif`;
const INK = "#e9ecef", MUTED = "#8b939c";
const PLAY_MS = 7000, MORPH_MS = 500;

export interface EmbedState {
  ready: boolean; k: number; frame: number; frames: number; labelled: number[];
  /** plotted positions (data units) of the selected frequency at the displayed step: [x0, y0, x1, y1, …] */
  points: number[]; target: number;
}

export async function mount(fig: HTMLElement): Promise<{ state: EmbedState }> {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const state: EmbedState = { ready: false, k: 0, frame: 0, frames: 0, labelled: [], points: [], target: 0 };
  const reduced = prefersReducedMotion();
  try {
    const man = await loader.manifest(), idx = await loader.run(man.main);
    const [fn, circ] = await Promise.all([loader.blob(idx, "freq_norms"), loader.blob(idx, "circles")]) as Float32Array[];
    const p = idx.p, steps = idx.steps, T = steps.length, last = steps[T - 1];
    const keys = idx.key_freqs, K = keys.length, NF = idx.blobs.freq_norms.shape[1];   // NF = 57: k = 0..56
    if (!K) throw new DataUnavailable("no key frequencies");
    let fnMax = 0;
    for (let t = 0; t < T; t++) for (let k = 1; k < NF; k++) fnMax = Math.max(fnMax, fn[t * NF + k]);
    const colors = Array.from({ length: p }, (_, a) => rgbCss(cyclicB(a / p)));

    let sel = 0, prevSel = 0, morphT0 = -1, dirty = true;
    const follower = follow(timeStore, 120);
    const { canvas, state: cs } = setupCanvas(host, () => (dirty = true));
    const ctx = canvas.getContext("2d")!;
    const play = createPlayOnce(fig, last, "embed-auto", PLAY_MS, reduced);
    createStepScrubber(fig, last, "embed", () => play.stop());

    const ctl = fig.querySelector<HTMLElement>('.ctl[data-ctl="k"]');
    if (ctl) createSegmented(ctl, {
      label: "Key frequency", value: String(keys[0]), options: keys.map(k => ({ value: String(k), label: String(k) })),
      onChange: v => { prevSel = sel; sel = keys.indexOf(Number(v)); morphT0 = reduced ? -1 : performance.now(); dirty = true; },
    });

    /** Positions of frequency index j at the displayed step (lerped between exported checkpoints). */
    const pointsAt = (j: number, f: { i0: number; i1: number; t: number }) => {
      const out = new Float64Array(2 * p);
      const o0 = (f.i0 * K + j) * p * 2, o1 = (f.i1 * K + j) * p * 2;
      for (let i = 0; i < 2 * p; i++) out[i] = circ[o0 + i] + (circ[o1 + i] - circ[o0 + i]) * f.t;
      return out;
    };

    // layout (css px), recomputed per draw
    const layout = (w: number, h: number) => {
      if (w >= 560) {
        const R = Math.min(0.17 * w, (h - 84) / 2);
        return { spec: { x0: 44, x1: 0.56 * w, y0: 46, y1: h - 40 }, cx: 0.79 * w, cy: h / 2 + 8, R, tx: 0.79 * w - R - 18, ty: 24 };
      }
      const y1 = 0.3 * h, top = y1 + 74, R = Math.min(0.38 * w, (h - top - 34) / 2);   // stacked: spectrum, then circle
      return { spec: { x0: 20, x1: w - 16, y0: 44, y1 }, cx: w / 2, cy: top + R, R, tx: 20, ty: y1 + 56 };
    };

    let hoverTip: HTMLDivElement | null = null;
    let lastPts: Float64Array | null = null, lastLay: ReturnType<typeof layout> | null = null, lastBars: number[] = [];

    function draw(now: number, s: number) {
      const w = cs.w / cs.dpr, h = cs.h / cs.dpr, L = layout(w, h);
      lastLay = L;
      const f = stepToFrame(steps, s);
      ctx.setTransform(cs.dpr, 0, 0, cs.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // spectrum
      const { x0, x1, y0, y1 } = L.spec, n = NF - 1, bw = (x1 - x0) / n;
      ctx.font = `italic 400 12px ${FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText("size of each frequency in the embedding", x0, 24);
      ctx.strokeStyle = MUTED; ctx.globalAlpha = 0.45; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, Math.round(y1) + 0.5); ctx.lineTo(x1, Math.round(y1) + 0.5); ctx.stroke(); ctx.globalAlpha = 1;
      lastBars = [];
      for (let k = 1; k < NF; k++) {
        const v = fn[f.i0 * NF + k] + (fn[f.i1 * NF + k] - fn[f.i0 * NF + k]) * f.t;
        lastBars.push(v);
        const bh = (v / fnMax) * (y1 - y0), x = x0 + (k - 1) * bw;
        const ki = keys.indexOf(k);
        ctx.fillStyle = ki === sel ? CAT_B.sky : ki >= 0 ? INK : MUTED;
        ctx.globalAlpha = ki >= 0 ? 1 : 0.55;
        ctx.fillRect(x + bw * 0.18, y1 - bh, Math.max(1, bw * 0.64), bh);
        ctx.globalAlpha = 1;
        if (ki >= 0) {
          ctx.font = `${ki === sel ? 600 : 400} 12px ${FONT}`; ctx.fillStyle = INK; ctx.textAlign = "center";
          ctx.fillText(String(k), x + bw / 2, y1 - bh - 6);
        }
      }
      ctx.font = `400 11px ${FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = "center"; ctx.textBaseline = "top";
      for (const k of [1, 10, 20, 30, 40, 50, 56]) ctx.fillText(String(k), x0 + (k - 0.5) * bw, y1 + 6);
      ctx.textAlign = "left"; ctx.fillText("frequency k", x0, y1 + 22);

      // circle
      const pts = pointsAt(sel, f);
      lastPts = pts;
      let shown = pts;
      if (morphT0 >= 0) {
        const u = Math.min(1, (now - morphT0) / MORPH_MS), e = easeInOut(u), from = pointsAt(prevSel, f);
        shown = new Float64Array(2 * p);
        for (let i = 0; i < 2 * p; i++) shown[i] = from[i] + (pts[i] - from[i]) * e;
        if (u >= 1) morphT0 = -1;
      }
      const { cx, cy, R } = L, X = (i: number) => cx + shown[2 * i] * R, Y = (i: number) => cy - shown[2 * i + 1] * R;
      ctx.font = `italic 400 12px ${FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText(`numbers 0–${p - 1} projected onto k = ${keys[sel]}`, L.tx, L.ty);
      ctx.strokeStyle = MUTED; ctx.globalAlpha = 0.35; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 0.13; ctx.strokeStyle = INK; ctx.beginPath();          // a → a + 1: how far the hand turns per unit
      for (let i = 0; i <= p; i++) { const a = i % p; i ? ctx.lineTo(X(a), Y(a)) : ctx.moveTo(X(a), Y(a)); }
      ctx.stroke(); ctx.globalAlpha = 1;
      for (let a = 0; a < p; a++) {
        const r = 3.4 * (reduced ? 1 : 1 + 0.18 * Math.sin(now / 900 - (2 * Math.PI * a) / p));
        ctx.fillStyle = colors[a]; ctx.beginPath(); ctx.arc(X(a), Y(a), r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.font = `400 12px ${FONT}`; ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const placed: [number, number][] = [];   // 0, 1, 2: how far one unit turns the hand; skip labels that would collide
      for (const a of [0, 1, 2]) {
        const dx = X(a) - cx, dy = Y(a) - cy, d = Math.hypot(dx, dy) || 1;
        const lx = X(a) + (dx / d) * 18, ly = Y(a) + (dy / d) * 18;
        if (placed.some(([qx, qy]) => Math.hypot(qx - lx, qy - ly) < 16)) continue;
        placed.push([lx, ly]); ctx.fillText(String(a), lx, ly);
      }
      ctx.font = `400 11px ${FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
      ctx.fillText(`step ${fmtStep(s)}`, w - 12, h - 12);

      Object.assign(state, { ready: true, k: keys[sel], frame: f.t >= 0.5 ? f.i1 : f.i0, frames: T, labelled: [...keys],
        points: Array.from(pts), target: timeStore.get().step });
    }

    // hover: a number on the circle, or a bar of the spectrum
    host.addEventListener("pointermove", (e) => {
      if (!lastLay || !lastPts) return;
      const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, L = lastLay;
      let text = "";
      let best = 10, hit = -1;
      for (let a = 0; a < p; a++) { const d = Math.hypot(L.cx + lastPts[2 * a] * L.R - x, L.cy - lastPts[2 * a + 1] * L.R - y); if (d < best) { best = d; hit = a; } }
      if (hit >= 0) text = `a = ${hit}`;
      else if (x >= L.spec.x0 && x <= L.spec.x1 && y >= L.spec.y0 - 20 && y <= L.spec.y1) {
        const k = 1 + Math.floor(((x - L.spec.x0) / (L.spec.x1 - L.spec.x0)) * (NF - 1));
        if (k >= 1 && k < NF) text = `k = ${k}, size ${lastBars[k - 1].toFixed(2)}`;
      }
      if (!hoverTip) { hoverTip = document.createElement("div"); hoverTip.className = "chart-tip"; hoverTip.setAttribute("aria-hidden", "true"); host.append(hoverTip); }
      hoverTip.hidden = !text;
      if (text) { hoverTip.textContent = text; hoverTip.style.transform = `translate(${Math.min(x + 12, r.width - hoverTip.offsetWidth - 4)}px, ${Math.max(4, y - 34)}px)`; }
    });
    host.addEventListener("pointerleave", () => { if (hoverTip) hoverTip.hidden = true; });

    scheduler.register("embed", fig, (dt, now) => {
      play.tick(dt);   // first time well in view: play the run once, cloud → circles
      const before = follower.value;
      const s = reduced ? (follower.snap(), follower.value) : follower.tick(dt);
      if (!reduced || dirty || s !== before || morphT0 >= 0) draw(now, s);
      dirty = false;
    });
    timeStore.subscribe(() => (dirty = true));
  } catch (e) {
    showStatus(host, e instanceof DataUnavailable ? "The training data for this figure could not be loaded." : "This figure could not be drawn.");
    console.error(e);
  }
  return { state };
}
