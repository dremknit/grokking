/**
 * §2 clock: addition mod p on a dial. Handle a sits on the rim; handle b sits on an inner ring,
 * measured from 0. The sum arc starts at a and sweeps b hours; the result hand rides its tip and
 * passes the 0 mark visibly when a + b ≥ p.
 */
import { CAT_A } from "../../core/palette";
import { scheduler } from "../../core/scheduler";
import { prefersReducedMotion } from "../../core/reducedMotion";
import { easeInOut } from "../../core/interp";
import { valueAngle, angleValue, stepValue, polar, arcPath } from "./geom";

const P = 113;
const NS = "http://www.w3.org/2000/svg";
const R_RIM = 1, R_SUM = 0.8, R_B = 0.5, R_HUB = 0.24;
/** Sweep duration for a change of d hours: short hops feel immediate, a full lap stays under a second. */
const sweepMs = (d: number) => Math.min(900, 300 + 6 * Math.abs(d));

export interface ClockState { ready: boolean; a: number; b: number; c: number; wrapped: boolean; handAngle: number }

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  parent?.appendChild(e);
  return e;
}

export async function mount(fig: HTMLElement): Promise<{ state: ClockState }> {
  const host = fig.querySelector<HTMLElement>(".fig-canvas")!;
  const readout = fig.querySelector<HTMLElement>(".clock-readout");
  const reduced = prefersReducedMotion();
  let a = 41, b = 90, o = reduced ? b : 0, pulse = 0, lastLap = 0, dirty = true;
  let tw = { from: o, to: b, t0: -1, dur: sweepMs(b) };   // t0 < 0: starts on the first frame

  const svg = el("svg", { viewBox: "-1.25 -1.25 2.5 2.5", class: "clock", "aria-hidden": "false" });
  host.appendChild(svg);
  const thin = { "vector-effect": "non-scaling-stroke", fill: "none" };

  // Dial: rim, 113 ticks (every tenth longer), numerals outside the rim.
  el("circle", { r: R_RIM, stroke: "#cfcfcf", "stroke-width": 1, ...thin }, svg);
  const ticks = el("g", { stroke: "#8a8a8a" }, svg);
  for (let i = 0; i < P; i++) {
    const ang = valueAngle(i, P), major = i % 10 === 0;
    const [x0, y0] = polar(R_RIM, ang), [x1, y1] = polar(major ? 0.92 : 0.96, ang);
    el("line", { x1: x0, y1: y0, x2: x1, y2: y1, "stroke-width": major ? 1.2 : 0.7, "stroke-opacity": major ? 1 : 0.55, ...thin }, ticks);
    if (major) {
      const [tx, ty] = polar(1.12, ang);
      const t = el("text", { x: tx, y: ty, class: i === 0 ? "clock-num zero" : "clock-num", "text-anchor": "middle", "dominant-baseline": "central" }, svg);
      t.textContent = String(i);
    }
  }
  const zeroMark = el("circle", { cx: 0, cy: -R_RIM, r: 0.045, fill: CAT_A.teal, opacity: 0 }, svg);

  // b on its inner ring, measured from 0.
  el("circle", { r: R_B, stroke: "#e6e6e6", "stroke-width": 1, ...thin }, svg);
  const bGhost = el("path", { stroke: CAT_A.test, "stroke-opacity": 0.3, "stroke-width": 3, "stroke-linecap": "round", ...thin }, svg);

  // The sum: arc from a sweeping b hours, result hand at its tip.
  const sumArc = el("path", { stroke: CAT_A.test, "stroke-width": 4, "stroke-linecap": "round", ...thin }, svg);
  const aSpoke = el("line", { stroke: CAT_A.train, "stroke-width": 1.5, ...thin }, svg);
  const cHand = el("line", { stroke: CAT_A.teal, "stroke-width": 2.5, "stroke-linecap": "round", ...thin }, svg);
  const cDot = el("circle", { r: 0.035, fill: CAT_A.teal }, svg);
  const cText = el("text", { x: 0, y: 0, class: "clock-c", "text-anchor": "middle", "dominant-baseline": "central" }, svg);

  function handle(name: "a" | "b", color: string) {
    const g = el("g", { class: "clock-h", tabindex: 0, role: "slider", "aria-label": name, "aria-valuemin": 0, "aria-valuemax": P - 1 }, svg);
    el("circle", { r: 0.12, fill: "transparent" }, g);                       // generous hit target
    el("circle", { r: 0.085, class: "ring", stroke: "var(--focus)", "stroke-width": 2, ...thin }, g);
    el("circle", { r: 0.062, fill: color }, g);
    const t = el("text", { class: "clock-hl", "text-anchor": "middle", "dominant-baseline": "central", y: -0.006 }, g);
    t.textContent = name;
    return g;
  }
  const hA = handle("a", CAT_A.train), hB = handle("b", CAT_A.test);

  const set = (which: "a" | "b", v: number) => {
    if (which === "a") a = v; else b = v;
    if (reduced) o = b;
    else if (which === "b") tw = { from: o, to: b, t0: performance.now(), dur: sweepMs(b - o) };
    dirty = true;
    syncAria();
  };
  function syncAria() {
    hA.setAttribute("aria-valuenow", String(a)); hA.setAttribute("aria-valuetext", `a = ${a}`);
    hB.setAttribute("aria-valuenow", String(b)); hB.setAttribute("aria-valuetext", `b = ${b}`);
    if (readout) readout.textContent = `${a} + ${b} = ${(a + b) % P} (mod ${P})`;
  }

  for (const [g, which] of [[hA, "a"], [hB, "b"]] as const) {
    g.addEventListener("keydown", (e: KeyboardEvent) => {
      const v = stepValue(which === "a" ? a : b, e.key, P);
      if (v == null) return;
      e.preventDefault(); set(which, v);
    });
    g.addEventListener("pointerdown", (e: PointerEvent) => {
      e.preventDefault(); g.focus(); g.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        const r = svg.getBoundingClientRect();
        set(which, angleValue(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2), P));
      };
      const up = () => { g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); };
      g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
    });
  }

  const state: ClockState = { ready: false, a, b, c: (a + b) % P, wrapped: a + b >= P, handAngle: 0 };

  function draw(now: number) {
    const aAng = valueAngle(a, P), head = a + o, hAng = valueAngle(head, P);
    const [ax, ay] = polar(R_RIM, aAng); hA.setAttribute("transform", `translate(${ax} ${ay})`);
    const [bx, by] = polar(R_B, valueAngle(b, P)); hB.setAttribute("transform", `translate(${bx} ${by})`);
    const [a0x, a0y] = polar(R_HUB, aAng), [a1x, a1y] = polar(R_RIM - 0.07, aAng);
    aSpoke.setAttribute("x1", String(a0x)); aSpoke.setAttribute("y1", String(a0y)); aSpoke.setAttribute("x2", String(a1x)); aSpoke.setAttribute("y2", String(a1y));
    bGhost.setAttribute("d", arcPath(R_B, 0, (Math.PI * 2 * b) / P));
    sumArc.setAttribute("d", arcPath(R_SUM, aAng, (Math.PI * 2 * o) / P));
    const [h0x, h0y] = polar(R_HUB, hAng), [h1x, h1y] = polar(R_SUM, hAng);
    cHand.setAttribute("x1", String(h0x)); cHand.setAttribute("y1", String(h0y)); cHand.setAttribute("x2", String(h1x)); cHand.setAttribute("y2", String(h1y));
    cDot.setAttribute("cx", String(h1x)); cDot.setAttribute("cy", String(h1y));
    cDot.setAttribute("r", String(0.035 * (reduced ? 1 : 1 + 0.08 * Math.sin((now / 4000) * Math.PI * 2))));
    cText.textContent = String((a + b) % P);
    zeroMark.setAttribute("opacity", String(0.5 * pulse));
    zeroMark.setAttribute("r", String(0.03 + 0.04 * (1 - pulse)));
    Object.assign(state, { ready: true, a, b, c: (a + b) % P, wrapped: a + b >= P, handAngle: hAng });
  }

  syncAria();
  scheduler.register("clock", fig, (dt, now) => {
    if (!reduced) {
      if (tw.t0 < 0) tw.t0 = now;
      const u = Math.min(1, (now - tw.t0) / tw.dur);
      o = u >= 1 ? tw.to : tw.from + (tw.to - tw.from) * easeInOut(u);
      const lap = Math.floor((a + o) / P);
      if (lap !== lastLap) { pulse = 1; lastLap = lap; }
      pulse = Math.max(0, pulse - dt / 700);
    }
    if (!reduced || dirty) draw(now);   // the result dot breathes; under reduced motion only changes redraw
    dirty = false;
  });
  return { state };
}

export { mount as mountClock };
