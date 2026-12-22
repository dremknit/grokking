/**
 * Line charts on white (palette A): stacked panels sharing a log-x training-step axis, direct labels
 * in a right gutter (dodged), dashed event markers, a shared time cursor and a hover crosshair.
 * layoutChart is pure (unit-tested); drawChart paints a layout on a Canvas2D context.
 */
import { resampleLog } from "./morph";

export interface Series { id: string; label: string; color: string; xs: ArrayLike<number>; ys: ArrayLike<number>; ghost?: boolean }
export interface Panel {
  y: "lin" | "log"; domain: [number, number]; ticks: number[]; fmt: (v: number) => string;
  title?: string; series: Series[]; refLine?: number;
  /** tooltip value format (defaults to the tick format) */
  vfmt?: (v: number) => string;
}
export interface Marker { step: number | null; label: string }
export interface Band { from: number; to: number; label: string }
export interface ChartSpec {
  x: [number, number]; panels: Panel[]; markers: Marker[]; cursor: number | null;
  /** shaded phase bands (none when absent) */
  bands?: Band[];
  /** small multiples: tight margins, no gutter labels (the figure carries one shared legend) */
  compact?: boolean;
  /** extra space under the x axis, for content drawn by an `after` hook */
  footer?: number;
  /** right gutter width for end labels (default 66) */
  gutter?: number;
}

export interface PanelLayout { y0: number; y1: number; sy: (v: number) => number; labels: { id: string; text: string; color: string; x: number; y: number }[] }
export interface ChartLayout {
  w: number; h: number; plot: { x0: number; x1: number; y0: number; y1: number };
  sx: (x: number) => number; ix: (px: number) => number;
  panels: PanelLayout[]; markers: { label: string; step: number; x: number }[];
  bands: { label: string; x0: number; x1: number }[];
}

const M_FULL = { l: 44, r: 66, t: 20, b: 24, gap: 18 }, M_COMPACT = { l: 40, r: 10, t: 18, b: 22, gap: 12 };
const LABEL_GAP = 14;
const L = (x: number) => Math.log10(Math.max(1, x));
const last = (a: ArrayLike<number>) => a[a.length - 1];

export function layoutChart(spec: ChartSpec, w: number, h: number): ChartLayout {
  const M = { ...(spec.compact ? M_COMPACT : M_FULL) };
  M.b += spec.footer ?? 0;
  if (spec.gutter != null && !spec.compact) M.r = spec.gutter;
  const x0 = M.l, x1 = Math.max(x0 + 10, w - M.r), top = M.t, bottom = Math.max(top + 10, h - M.b);
  const [la, lb] = [L(spec.x[0]), L(spec.x[1])];
  const sx = (x: number) => x0 + ((L(x) - la) / (lb - la || 1)) * (x1 - x0);
  const ix = (px: number) => Math.pow(10, la + ((px - x0) / (x1 - x0)) * (lb - la));
  const n = spec.panels.length, ph = (bottom - top - M.gap * (n - 1)) / n;

  const panels = spec.panels.map((p, k): PanelLayout => {
    const y0 = top + k * (ph + M.gap), y1 = y0 + ph;
    const [lo, hi] = p.domain;
    const sy = p.y === "log"
      ? (v: number) => { const c = Math.min(hi, Math.max(lo, v > 0 ? v : lo)); return y1 - ((Math.log10(c) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * (y1 - y0); }
      : (v: number) => { const c = Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo)); return y1 - ((c - lo) / (hi - lo)) * (y1 - y0); };
    const labels = p.series.filter(s => !spec.compact && !s.ghost && s.xs.length > 0)
      .map(s => ({ id: s.id, text: s.label, color: s.color, x: x1 + 8, y: sy(last(s.ys)) }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + LABEL_GAP);
    const over = labels.length ? labels[labels.length - 1].y - (y1 + 4) : 0;   // keep the stack inside the panel
    if (over > 0) labels.forEach(l => (l.y -= over));
    return { y0, y1, sy, labels };
  });

  const markers = spec.markers
    .filter((m): m is { step: number; label: string } => m.step != null && Number.isFinite(m.step))
    .map(m => ({ label: m.label, step: m.step, x: sx(m.step) }));
  const bands = (spec.bands ?? []).map(b => ({ label: b.label, x0: sx(Math.max(spec.x[0], b.from)), x1: sx(Math.min(spec.x[1], b.to)) }));
  return { w, h, plot: { x0, x1, y0: top, y1: bottom }, sx, ix, panels, markers, bands };
}

/** Value of a series at a step (log-x interpolation). */
export const valueAt = (s: { xs: ArrayLike<number>; ys: ArrayLike<number> }, step: number) => resampleLog(s, [step]).ys[0];

const FONT = `"Source Serif 4", "Source Serif Fallback", Georgia, serif`;
const INK = "#161616", INK2 = "#4a4a4a", INK3 = "#8a8a8a", RULE = "#ececec", GHOST = "#cfcfcf";
const sup = (n: number) => String(n).replace(/[-0-9]/g, c => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(c)]);
export const fmtPow10 = (v: number) => { const e = Math.round(Math.log10(v)); return e === 0 ? "1" : e === 1 ? "10" : `10${sup(e)}`; };
const fmtStepTick = (v: number) => (v >= 1000 ? `${v / 1000}k` : String(v));

function path(ctx: CanvasRenderingContext2D, s: Series, sx: (x: number) => number, sy: (v: number) => number, from: number, to: number) {
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < s.xs.length; i++) {
    const x = s.xs[i];
    if (x < from && i + 1 < s.xs.length && s.xs[i + 1] < from) continue;
    if (x > to && started) {   // end exactly at `to`
      ctx.lineTo(sx(to), sy(valueAt(s, to)));
      break;
    }
    const px = sx(x), py = sy(s.ys[i]);
    started ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    started = true;
  }
  ctx.stroke();
}

export function drawChart(ctx: CanvasRenderingContext2D, lay: ChartLayout, spec: ChartSpec, dpr: number, hover: number | null) {
  const { plot, sx } = lay;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, lay.w, lay.h);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const xMax = spec.x[1];
  const cursor = spec.cursor != null && spec.cursor < xMax ? Math.max(spec.x[0], spec.cursor) : null;

  // phase bands, alternating greys, labelled at the top
  lay.bands.forEach((b, i) => {
    ctx.fillStyle = i % 2 ? "#f1f1f1" : "#e9e9e9";
    for (const p of lay.panels) ctx.fillRect(b.x0, p.y0, Math.max(0, b.x1 - b.x0), p.y1 - p.y0);
  });
  // decade gridlines and x ticks
  ctx.font = `400 11px ${FONT}`; ctx.fillStyle = INK3; ctx.textAlign = "center"; ctx.textBaseline = "top";
  for (let d = 1; d <= xMax; d *= 10) {
    const x = Math.round(sx(d)) + 0.5;
    ctx.strokeStyle = RULE; ctx.lineWidth = 1;
    for (const p of lay.panels) { ctx.beginPath(); ctx.moveTo(x, p.y0); ctx.lineTo(x, p.y1); ctx.stroke(); }
    if (!spec.compact || d === 1 || d === 100 || d === 10000) ctx.fillText(fmtStepTick(d), x, plot.y1 + 7);
  }
  if (!spec.compact) { ctx.textAlign = "right"; ctx.fillText("step", plot.x0 - 8, plot.y1 + 7); }

  spec.panels.forEach((p, k) => {
    const pl = lay.panels[k];
    // y grid + ticks
    ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillStyle = INK3;
    for (const t of p.ticks) {
      const y = Math.round(pl.sy(t)) + 0.5;
      ctx.strokeStyle = RULE; ctx.beginPath(); ctx.moveTo(plot.x0, y); ctx.lineTo(plot.x1, y); ctx.stroke();
      ctx.fillText(p.fmt(t), plot.x0 - 8, y);
    }
    if (p.title) { ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = INK2; ctx.font = `italic 400 11.5px ${FONT}`; ctx.fillText(p.title, plot.x0 + 6, pl.y0 + 2); ctx.font = `400 11px ${FONT}`; }
    if (p.refLine != null) {
      const y = Math.round(pl.sy(p.refLine)) + 0.5;
      ctx.strokeStyle = INK3; ctx.setLineDash([1.5, 3]); ctx.beginPath(); ctx.moveTo(plot.x0, y); ctx.lineTo(plot.x1, y); ctx.stroke(); ctx.setLineDash([]);
    }
    // series: ghosts under, then the rest; solid up to the cursor, faint after
    ctx.save(); ctx.beginPath(); ctx.rect(plot.x0 - 2, pl.y0 - 3, plot.x1 - plot.x0 + 4, pl.y1 - pl.y0 + 6); ctx.clip();
    for (const s of [...p.series.filter(s => s.ghost), ...p.series.filter(s => !s.ghost)]) {
      ctx.strokeStyle = s.ghost ? GHOST : s.color; ctx.lineWidth = s.ghost ? 1.25 : 2;
      if (cursor == null) path(ctx, s, sx, pl.sy, 0, Infinity);
      else {
        path(ctx, s, sx, pl.sy, 0, cursor);
        ctx.globalAlpha = 0.22; path(ctx, s, sx, pl.sy, cursor, Infinity); ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
    // direct labels in the gutter: colour key beside ink text
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    for (const l of pl.labels) { ctx.fillStyle = l.color; ctx.fillRect(l.x, l.y - 1.25, 10, 2.5); ctx.fillStyle = INK; ctx.fillText(l.text, l.x + 14, l.y); }
  });

  // band labels (above the plot, dodged left to right)
  // inside the plot, along its top edge; a label that would hit its neighbour is dropped
  ctx.font = `400 11px ${FONT}`; ctx.fillStyle = INK2; ctx.textAlign = "left"; ctx.textBaseline = "top";
  let nextX = -Infinity;
  for (const b of lay.bands) {
    const tw = ctx.measureText(b.label).width, x = Math.max(b.x0 + 4, nextX + 8);
    if (x + tw > plot.x1) continue;
    ctx.fillText(b.label, x, plot.y0 + 5); nextX = x + tw;
  }
  // event markers across all panels
  ctx.textAlign = "center"; ctx.textBaseline = "bottom"; ctx.font = `italic 400 11.5px ${FONT}`;
  for (const m of lay.markers) {
    const x = Math.round(m.x) + 0.5;
    ctx.strokeStyle = INK3; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, plot.y0 - 2); ctx.lineTo(x, plot.y1); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = INK2; ctx.fillText(m.label, Math.min(plot.x1 + 20, Math.max(plot.x0 + 20, x)), plot.y0 - 5);
  }

  const vline = (step: number, color: string, alpha: number) => {
    const x = Math.round(sx(step)) + 0.5;
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, plot.y0); ctx.lineTo(x, plot.y1); ctx.stroke(); ctx.globalAlpha = 1;
  };
  if (cursor != null) vline(cursor, INK, 0.55);
  if (hover != null) {
    vline(hover, INK, 0.8);
    spec.panels.forEach((p, k) => {
      for (const s of p.series) {
        if (s.ghost) continue;
        const y = lay.panels[k].sy(valueAt(s, hover));
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(sx(hover), y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(sx(hover), y, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    });
  }
}

/**
 * Mount a chart into a figure: canvas, redraw on demand, hover crosshair + tooltip.
 * getSpec is read on every draw, so a figure updates by mutating its own state and calling redraw().
 */
export function mountChart(host: HTMLElement, getSpec: () => ChartSpec, setupCanvas: typeof import("../../core/figure").setupCanvas, fmtStep: (s: number) => string,
  after?: (ctx: CanvasRenderingContext2D, lay: ChartLayout) => void) {
  let hover: number | null = null, queued = false, lay: ChartLayout | null = null;
  const { canvas, state: cs } = setupCanvas(host, () => redraw());
  const ctx = canvas.getContext("2d")!;
  const tip = document.createElement("div");
  tip.className = "chart-tip"; tip.hidden = true; tip.setAttribute("aria-hidden", "true");
  host.append(tip);

  function paint() {
    queued = false;
    const spec = getSpec();
    lay = layoutChart(spec, cs.w / cs.dpr, cs.h / cs.dpr);
    drawChart(ctx, lay, spec, cs.dpr, hover);
    after?.(ctx, lay);
  }
  function redraw() { if (!queued) { queued = true; requestAnimationFrame(paint); } }

  host.addEventListener("pointermove", (e) => {
    if (!lay) return;
    const r = host.getBoundingClientRect(), x = e.clientX - r.left;
    if (x < lay.plot.x0 || x > lay.plot.x1) { hide(); return; }
    const spec = getSpec();
    hover = Math.min(spec.x[1], Math.max(spec.x[0], lay.ix(x)));
    const rows = spec.panels.flatMap(p => [
      ...(p.title && spec.panels.length > 1 ? [`<span class="chart-tip-h">${p.title}</span>`] : []),
      ...p.series.filter(s => !s.ghost).map(s =>
        `<span class="chart-tip-row"><i style="background:${s.color}"></i>${s.label} ${(p.vfmt ?? p.fmt)(valueAt(s, hover!))}</span>`)]);
    tip.innerHTML = `<b>step ${fmtStep(hover)}</b>${rows.join("")}`;
    tip.hidden = false;
    const flip = x > lay.plot.x1 - 150;
    tip.style.transform = `translate(${flip ? x - 12 - tip.offsetWidth : x + 12}px, ${lay.plot.y0}px)`;
    redraw();
  });
  const hide = () => { if (hover == null && tip.hidden) return; hover = null; tip.hidden = true; redraw(); };
  host.addEventListener("pointerleave", hide);
  redraw();
  return { redraw, layout: () => lay };
}
