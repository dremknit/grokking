/**
 * §7 the algorithm: for inputs a, b, each key frequency k contributes α_k cos(ω_k(a+b−c)) to the logit of
 * every candidate answer c (α_k fitted to our network's final logits). One small dial per k shows the
 * a+b hand and the c hand; below, the per-k waves over c and their sum. The reader picks c on the chart.
 */
import { loader, DataUnavailable } from "../core/loader";
import { setupCanvas, showStatus } from "../core/figure";
import { scheduler } from "../core/scheduler";
import { prefersReducedMotion } from "../core/reducedMotion";
import { easeInOut } from "../core/interp";
import { CAT_A } from "../core/palette";
import { valueAngle, polar } from "./clock/geom";

export interface Waves { keys: number[]; perK: Float32Array[]; sum: Float32Array }

/** α_k cos(ω_k(s − c)) for c = 0…p−1, per key frequency (ascending k), and their sum. s = a + b (may be fractional while animating). */
export function logitWaves(a: number, b: number, alpha: Record<string, number>, p: number): Waves {
  return wavesAt(a + b, alpha, p);
}
function wavesAt(s: number, alpha: Record<string, number>, p: number): Waves {
  const keys = Object.keys(alpha).map(Number).sort((x, y) => x - y);
  const sum = new Float32Array(p);
  const perK = keys.map(k => {
    const w = new Float32Array(p), A = alpha[String(k)];
    for (let c = 0; c < p; c++) { w[c] = A * Math.cos((2 * Math.PI * k * (s - c)) / p); sum[c] += w[c]; }
    return w;
  });
  return { keys, perK, sum };
}

const FONT = `"Source Serif 4", "Source Serif Fallback", Georgia, serif`;
const INK = "#161616", INK2 = "#4a4a4a", INK3 = "#8a8a8a", RULE = "#ececec";
const KEY_COLORS = [CAT_A.train, CAT_A.test, CAT_A.teal, CAT_A.plum];   // fixed order, by ascending k
const SHIFT_MS = 380;

export interface AlgoState { ready: boolean; a: number; b: number; answer: number; c: number; argmax: number; alignment: number[] }

export async function mount(fig: HTMLElement): Promise<{ state: AlgoState }> {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const state: AlgoState = { ready: false, a: 41, b: 90, answer: 18, c: 30, argmax: 18, alignment: [] };
  const reduced = prefersReducedMotion();
  try {
    const man = await loader.manifest(), idx = await loader.run(man.main);
    const alpha = idx.alpha as Record<string, number>, p = idx.p;
    const keys = Object.keys(alpha).map(Number).sort((x, y) => x - y).slice(0, KEY_COLORS.length);
    if (!keys.length) throw new DataUnavailable("no fitted α");
    const S = keys.reduce((t, k) => t + Math.abs(alpha[String(k)]), 0);
    let a = 41, b = 90, c = (a + b + 12) % p, shown = a + b, tw = { from: shown, to: shown, t0: -1 }, dirty = true;

    // controls: a and b (native ranges) in the caption; c on the chart
    const ctl = fig.querySelector<HTMLElement>('.ctl[data-ctl="ab"]');
    const readout = document.createElement("span"); readout.className = "algo-readout";
    const range = (name: "a" | "b", v: number) => {
      const lab = document.createElement("label"); lab.className = "algo-range";
      const i = document.createElement("input"); i.type = "range"; i.min = "0"; i.max = String(p - 1); i.step = "1"; i.value = String(v);
      i.setAttribute("aria-label", name);
      const out = document.createElement("output"); out.textContent = String(v);
      lab.append(Object.assign(document.createElement("i"), { textContent: name }), i, out);
      i.addEventListener("input", () => {
        const nv = Number(i.value); out.textContent = String(nv);
        if (name === "a") a = nv; else b = nv;
        const unwrapped = a + b;                       // tween the shown phase the short way round the dial
        let target = unwrapped; while (target - shown > p / 2) target -= p; while (shown - target > p / 2) target += p;
        tw = { from: shown, to: target, t0: reduced ? -1 : performance.now() };
        if (reduced) shown = target;
        dirty = true; sync();
      });
      return lab;
    };
    if (ctl) { ctl.classList.add("algo-ctl"); ctl.append(range("a", a), range("b", b)); }
    fig.querySelector(".caption")?.append(" ", readout);

    host.tabIndex = 0;
    host.setAttribute("role", "slider"); host.setAttribute("aria-label", "candidate answer c");
    host.setAttribute("aria-valuemin", "0"); host.setAttribute("aria-valuemax", String(p - 1));
    const setC = (v: number) => { c = ((v % p) + p) % p; dirty = true; sync(); };
    host.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1
        : e.key === "PageUp" ? 10 : e.key === "PageDown" ? -10 : 0;
      if (d) { e.preventDefault(); setC(c + d); }
      else if (e.key === "Home") { e.preventDefault(); setC(0); }
      else if (e.key === "End") { e.preventDefault(); setC(p - 1); }
    });

    function sync() {
      const ans = (a + b) % p, w = logitWaves(a, b, alpha, p);
      let am = 0; for (let i = 1; i < p; i++) if (w.sum[i] > w.sum[am]) am = i;
      Object.assign(state, { ready: true, a, b, answer: ans, c, argmax: am,
        alignment: keys.map(k => Math.cos((2 * Math.PI * k * (a + b - c)) / p)) });
      host.setAttribute("aria-valuenow", String(c));
      host.setAttribute("aria-valuetext", `c = ${c}, summed logit ${w.sum[c].toFixed(1)}`);
      readout.textContent = c === ans
        ? `${a} + ${b} = ${ans} (mod ${p}). At c = ${c}, the answer, every hand lines up and the waves sum to their maximum, ${w.sum[c].toFixed(1)}.`
        : `${a} + ${b} = ${ans} (mod ${p}). At c = ${c} the waves sum to ${w.sum[c].toFixed(1)}; at the answer, c = ${ans}, they sum to ${w.sum[ans].toFixed(1)}.`;
    }

    const { canvas, state: cs } = setupCanvas(host, () => (dirty = true));
    const ctx = canvas.getContext("2d")!;
    let lay: { x0: number; x1: number; y0: number; y1: number } | null = null;

    const pick = (e: PointerEvent) => {
      if (!lay) return;
      const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (y < lay.y0 - 30 || x < lay.x0 - 10 || x > lay.x1 + 10) return;
      setC(Math.round(((Math.min(lay.x1, Math.max(lay.x0, x)) - lay.x0) / (lay.x1 - lay.x0)) * (p - 1)));
    };
    host.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) pick(e); });
    host.addEventListener("pointerdown", (e) => { pick(e); });

    function draw() {
      const w = cs.w / cs.dpr, h = cs.h / cs.dpr, K = keys.length, narrow = w < 560;
      ctx.setTransform(cs.dpr, 0, 0, cs.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      const W = wavesAt(shown, alpha, p);
      const ci = keys.map((_, j) => j);

      // dials: a+b hand (ink) and c hand (colour of k)
      const r = Math.min(narrow ? 0.1 * h : 0.11 * h, (w / K) * 0.3), dy = 18 + r;
      ci.forEach(j => {
        const k = keys[j], cx = (w * (j + 0.5)) / K, col = KEY_COLORS[j];
        ctx.strokeStyle = "#cfcfcf"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, dy, r, 0, Math.PI * 2); ctx.stroke();
        const [zx, zy] = polar(r, 0); ctx.strokeStyle = INK3; ctx.beginPath(); ctx.moveTo(cx + zx, dy + zy); ctx.lineTo(cx + zx * 0.9, dy + zy * 0.9); ctx.stroke();
        const hand = (ang: number, len: number, color: string, width: number) => {
          const [x, y] = polar(r * len, ang); ctx.strokeStyle = color; ctx.lineWidth = width;
          ctx.beginPath(); ctx.moveTo(cx, dy); ctx.lineTo(cx + x, dy + y); ctx.stroke();
          ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx + x, dy + y, width + 1.2, 0, Math.PI * 2); ctx.fill();
        };
        hand(valueAngle(k * c, p), 0.78, col, 2);
        hand(valueAngle(k * shown, p), 0.92, INK, 1.6);
        const v = W.perK[j][c];
        ctx.font = `400 12.5px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillStyle = INK;
        ctx.fillText(`k = ${k}`, cx, dy + r + 8);
        ctx.fillStyle = INK2; ctx.font = `400 11.5px ${FONT}`;
        ctx.fillText(`${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`, cx, dy + r + 24);
      });

      // waves over c
      const x0 = narrow ? 30 : 44, x1 = w - (narrow ? 60 : 70), y0 = dy + r + 80, y1 = h - 30;
      lay = { x0, x1, y0, y1 };
      const X = (cc: number) => x0 + (cc / (p - 1)) * (x1 - x0), Y = (v: number) => (y0 + y1) / 2 - (v / S) * ((y1 - y0) / 2);
      ctx.font = `italic 400 12px ${FONT}`; ctx.fillStyle = INK2; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText("contribution to the logit of each candidate answer c", x0, y0 - 30);
      ctx.font = `400 11px ${FONT}`; ctx.fillStyle = INK3; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      for (const t of [-Math.round(S), 0, Math.round(S)]) {
        const y = Math.round(Y(t)) + 0.5; ctx.strokeStyle = RULE; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); ctx.fillText(String(t).replace("-", "−"), x0 - 6, y);
      }
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      for (const t of [0, 20, 40, 60, 80, 100, 112]) ctx.fillText(String(t), X(t), y1 + 6);
      const line = (arr: Float32Array, color: string, width: number) => {
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
        for (let i = 0; i < p; i++) i ? ctx.lineTo(X(i), Y(arr[i])) : ctx.moveTo(X(i), Y(arr[i]));
        ctx.stroke();
      };
      ci.forEach(j => { ctx.globalAlpha = 0.9; line(W.perK[j], KEY_COLORS[j], 1.4); ctx.globalAlpha = 1; });
      line(W.sum, INK, 2.6);
      // answer marker and the c cursor
      const ans = (((Math.round(shown) % p) + p) % p);
      ctx.setLineDash([3, 3]); ctx.strokeStyle = INK3; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(X(ans)) + 0.5, y0); ctx.lineTo(Math.round(X(ans)) + 0.5, y1); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = INK; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(Math.round(X(c)) + 0.5, y0 - 4); ctx.lineTo(Math.round(X(c)) + 0.5, y1); ctx.stroke(); ctx.globalAlpha = 1;
      const dot = (v: number, color: string) => { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(X(c), Y(v), 5, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(X(c), Y(v), 3.5, 0, Math.PI * 2); ctx.fill(); };
      ci.forEach(j => dot(W.perK[j][c], KEY_COLORS[j])); dot(W.sum[c], INK);
      ctx.font = `italic 400 11.5px ${FONT}`; ctx.fillStyle = INK2; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      ctx.fillText(`c = ${c}`, Math.min(x1, Math.max(x0 + 16, X(c))), y0 - 2);
      // direct labels at the right end, dodged
      const labs = [...ci.map(j => ({ t: `k = ${keys[j]}`, col: KEY_COLORS[j], y: Y(W.perK[j][p - 1]) })), { t: "sum", col: INK, y: Y(W.sum[p - 1]) }].sort((u, v) => u.y - v.y);
      for (let i = 1; i < labs.length; i++) labs[i].y = Math.max(labs[i].y, labs[i - 1].y + 14);
      ctx.font = `400 11.5px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      for (const l of labs) { ctx.fillStyle = l.col; ctx.fillRect(x1 + 8, l.y - 1.25, 10, 2.5); ctx.fillStyle = INK; ctx.fillText(l.t, x1 + 22, l.y); }
    }

    sync();
    scheduler.register("algo", fig, (_dt, now) => {
      if (tw.t0 >= 0) {
        const u = Math.min(1, (now - tw.t0) / SHIFT_MS);
        shown = tw.from + (tw.to - tw.from) * easeInOut(u);
        if (u >= 1) { tw.t0 = -1; shown = tw.to; }
        dirty = true;
      }
      if (dirty) { draw(); dirty = false; }
    });
  } catch (e) {
    showStatus(host, e instanceof DataUnavailable ? "The training data for this figure could not be loaded." : "This figure could not be drawn.");
    console.error(e);
  }
  return { state };
}
