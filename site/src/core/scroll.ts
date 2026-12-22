/** 0..1 progress of the viewport through a tall track element (0 when its top reaches the viewport top). */
export function scrollProgress(track: HTMLElement): number {
  const r = track.getBoundingClientRect();
  const span = r.height - innerHeight;
  return span <= 0 ? 0 : Math.min(1, Math.max(0, -r.top / span));
}

/** Run fn once when el comes within `margin` viewports of the viewport (data prefetch). */
export function prefetchNear(el: Element, fn: () => void, margin = 1.5) {
  if (typeof IntersectionObserver !== "function") { fn(); return; }
  const io = new IntersectionObserver((es) => {
    if (es.some(e => e.isIntersecting)) { io.disconnect(); fn(); }
  }, { rootMargin: `${margin * 100}% 0px` });
  io.observe(el);
}
