export interface ScrubOptions {
  min: number; max: number; value: number; label: string;
  onInput: (v: number) => void;
  format?: (v: number) => string;
  step?: number; page?: number;
}

/** Thin inline scrubber: a role="slider" track that appears on figure hover/focus. Fixed size, so nothing reflows. */
export function createScrubber(fig: HTMLElement, o: ScrubOptions) {
  const el = document.createElement("div");
  el.className = "scrub";
  el.tabIndex = 0;
  el.setAttribute("role", "slider");
  el.setAttribute("aria-label", o.label);
  el.setAttribute("aria-valuemin", String(o.min));
  el.setAttribute("aria-valuemax", String(o.max));
  const fill = document.createElement("span");
  fill.className = "scrub-fill";
  el.append(fill);
  fig.append(el);
  const stepSize = o.step ?? 1, page = o.page ?? Math.max(stepSize, (o.max - o.min) / 10);
  let value = o.value;

  const render = () => {
    el.setAttribute("aria-valuenow", String(value));
    el.setAttribute("aria-valuetext", o.format ? o.format(value) : String(value));
    fill.style.transform = `scaleX(${(value - o.min) / (o.max - o.min || 1)})`;
  };
  const input = (v: number) => {
    const nv = Math.min(o.max, Math.max(o.min, v));
    if (nv === value) return;
    value = nv; render(); o.onInput(value);
  };
  el.addEventListener("keydown", (e) => {
    const map: Record<string, number> = {
      ArrowRight: value + stepSize, ArrowUp: value + stepSize, ArrowLeft: value - stepSize, ArrowDown: value - stepSize,
      PageUp: value + page, PageDown: value - page, Home: o.min, End: o.max,
    };
    if (e.key in map) { e.preventDefault(); input(map[e.key]); }
  });
  const fromPointer = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    input(o.min + ((e.clientX - r.left) / Math.max(1, r.width)) * (o.max - o.min));
  };
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture?.(e.pointerId); fromPointer(e); });
  el.addEventListener("pointermove", (e) => { if (e.buttons) fromPointer(e); });
  render();
  return { el, set(v: number) { value = Math.min(o.max, Math.max(o.min, v)); render(); }, get: () => value };
}
