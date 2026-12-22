import { meshStrength } from "./mesh";
import { loader, DataUnavailable, type RunIndex, type Table } from "../../core/loader";
import { timeStore, follow } from "../../core/store";
import { stepToFrame } from "../../core/interp";
import { scheduler } from "../../core/scheduler";
import { scrollProgress } from "../../core/scroll";
import { createScrubber } from "../../core/scrub";
import { prefersReducedMotion } from "../../core/reducedMotion";
import { setupCanvas, showStatus, fmtStep, fmtPct } from "../../core/figure";
import { createWebGL, createCanvas2D, type HeroRenderer } from "./renderer";

export interface HeroState { mesh: number; ready: boolean; step: number; frameIndex: number; frames: number; renderer: string; grokStep: number | null }

const AUTOPLAY_IDLE_MS = 2000, AUTOPLAY_SPAN_MS = 12000;

export async function mountHero(fig: HTMLElement, opts: { pinned: boolean; id?: string } = { pinned: true }) {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const state: HeroState = { mesh: 1, ready: false, step: 0, frameIndex: 0, frames: 0, renderer: "", grokStep: null };
  showStatus(host, "Loading the training run…");
  let idx: RunIndex, pred: Uint8Array, pc: Uint8Array, mask: Uint8Array, metrics: Table;
  try {
    const man = await loader.manifest();
    idx = await loader.run(man.main);
    [pred, pc, mask, metrics] = await Promise.all([
      loader.blob(idx, "hero_pred") as Promise<Uint8Array>, loader.blob(idx, "hero_pc") as Promise<Uint8Array>,
      loader.blob(idx, "train_mask") as Promise<Uint8Array>, loader.table(idx, "metrics")]);
  } catch (e) {
    showStatus(host, e instanceof DataUnavailable ? "The data for this figure could not be loaded." : "This figure failed to start.");
    console.warn(e);
    return { state };
  }
  showStatus(host, null);

  const p = idx.p, steps = idx.steps, T = steps.length, last = steps[T - 1];
  const maxLog = Math.log10(last);
  const data = { p, T, pred, pc, mask };
  let lastScrollAt = performance.now(), autoplay = false, dirty = true, lastShown = -1;
  let renderer: HeroRenderer | null = null;
  const { canvas, state: cs } = setupCanvas(host, () => { dirty = true; });
  if (!new URLSearchParams(location.search).has("nogl")) {
    try { renderer = createWebGL(canvas, data); } catch (e) { console.warn("hero: WebGL2 failed", e); }
  }
  if (!renderer) renderer = createCanvas2D(canvas, data);
  Object.assign(state, { frames: T, renderer: renderer.kind, grokStep: idx.grok_step });

  const reduced = prefersReducedMotion();
  const keyMoments = [0, metrics.col("step")[metrics.col("train_acc").findIndex(a => a >= 0.99)],
    idx.grok_step ? Math.sqrt(Math.max(1, steps[1]) * idx.grok_step) : last / 10, idx.grok_step ?? last, last];
  const snap = (s: number) => keyMoments.reduce((a, k) => Math.abs(Math.log10(Math.max(1, k)) - Math.log10(Math.max(1, s))) <
    Math.abs(Math.log10(Math.max(1, a)) - Math.log10(Math.max(1, s))) ? k : a);
  const fromUnit = (u: number) => (u <= 0 ? 0 : Math.pow(10, u * maxLog));
  const toUnit = (s: number) => (s <= 1 ? 0 : Math.log10(s) / maxLog);

  const readout = fig.querySelector<HTMLElement>("[data-step-readout]");
  const word = fig.querySelector<HTMLElement>(".hero-word");
  const mstep = metrics.col("step"), mtr = metrics.col("train_acc"), mte = metrics.col("test_acc");
  const metricAt = (s: number) => { let lo = 0, hi = mstep.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; mstep[m] <= s ? (lo = m) : (hi = m); } return lo; };

  const follower = follow(timeStore, 140);
  const track = fig.closest<HTMLElement>(".hero-track");

  const scrub = createScrubber(fig, {
    min: 0, max: 1000, value: 0, label: "Training step", format: v => `step ${fmtStep(fromUnit(v / 1000))}`,
    onInput: v => { autoplay = false; timeStore.set(fromUnit(v / 1000), "scrub"); },
  });

  if (opts.pinned && track) {
    let lastPr = -1;
    const onScroll = () => {
      const pr = scrollProgress(track);
      const inside = track.getBoundingClientRect().top <= 0 && track.getBoundingClientRect().bottom >= innerHeight;
      lastScrollAt = performance.now(); autoplay = false;
      // Outside its track the hero only sets the shared time when crossing an end, so scrolling
      // past it never overrides a step another figure has chosen.
      const crossed = pr !== lastPr; lastPr = pr;
      if (inside || ((pr === 0 || pr === 1) && crossed)) {
        const s = fromUnit(pr);
        timeStore.set(reduced ? snap(s) : s, "hero");
      }
    };
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  scheduler.register(opts.id ?? "hero", fig, (dt, now) => {
    if (opts.pinned && track && !reduced) {
      const r = track.getBoundingClientRect();
      const inside = r.top <= 0 && r.bottom >= innerHeight;
      if (inside && !autoplay && now - lastScrollAt > AUTOPLAY_IDLE_MS && timeStore.get().step < last) autoplay = true;
      if (autoplay) {
        const next = Math.pow(10, Math.min(maxLog, Math.log10(Math.max(1, timeStore.get().step)) + (maxLog * dt) / AUTOPLAY_SPAN_MS));
        timeStore.set(next, "autoplay");
        if (next >= last) autoplay = false;
      }
    }
    const s = reduced ? (follower.snap(), follower.value) : follower.tick(dt);
    const f = stepToFrame(steps, s);
    const moving = !reduced;
    const mesh = meshStrength(mte[metricAt(s)]);
    if (moving || dirty || s !== state.step) {
      renderer!.draw({ ...f, time: now, shimmer: reduced ? 0 : 0.015, cellPx: cs.w / p, mesh }, cs.w, cs.h);
      dirty = false;
    }
    Object.assign(state, { mesh, step: s, frameIndex: f.t >= 0.5 ? f.i1 : f.i0, ready: true });
    if (Math.round(s) !== lastShown) {
      lastShown = Math.round(s);
      const i = metricAt(s);
      if (readout) readout.textContent = `step ${fmtStep(s)} · train ${fmtPct(mtr[i])} · test ${fmtPct(mte[i])}`;
      if (timeStore.get().source !== "scrub") scrub.set(toUnit(s) * 1000);
      word?.classList.toggle("written", idx.grok_step != null && s >= idx.grok_step);
    }
  });
  return { state };
}
