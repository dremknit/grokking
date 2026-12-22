/** Canvas plumbing shared by figures: DPR-correct backing store that tracks the element's size. */
export function setupCanvas(host: HTMLElement, onResize?: (w: number, h: number, dpr: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  host.append(canvas);
  const state = { w: 0, h: 0, dpr: 1 };
  const apply = () => {
    const r = host.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (w === canvas.width && h === canvas.height && dpr === state.dpr) return;
    canvas.width = w; canvas.height = h;
    Object.assign(state, { w, h, dpr });
    onResize?.(w, h, dpr);
  };
  new ResizeObserver(apply).observe(host);
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener?.("change", apply);
  apply();
  return { canvas, state, apply };
}

export function showStatus(host: HTMLElement, text: string | null) {
  let el = host.querySelector<HTMLElement>(".fig-status");
  if (!text) { el?.remove(); return; }
  if (!el) { el = document.createElement("p"); el.className = "fig-status"; host.append(el); }
  el.textContent = text;
}

export const fmtStep = (s: number) => Math.round(s).toLocaleString("en-US");
export const fmtPct = (x: number) => `${(100 * x).toFixed(1)}%`;
