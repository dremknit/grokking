/** One rAF loop for the page. A figure's frame() only runs while its element is near the viewport and the tab is visible. */
type Frame = (dtMs: number, now: number) => void;
const active = new Map<string, Frame>();
const all = new Map<string, { el: Element; frame: Frame }>();
let raf = 0, last = 0;

const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
  for (const e of entries) {
    const id = (e.target as HTMLElement).dataset.schedId!;
    const reg = all.get(id);
    if (!reg) continue;
    e.isIntersecting ? active.set(id, reg.frame) : active.delete(id);
  }
  kick();
}, { rootMargin: "100% 0px" }) : null;

function loop(now: number) {
  const dt = last ? Math.min(100, now - last) : 16;
  last = now;
  active.forEach(f => f(dt, now));
  raf = active.size && !document.hidden ? requestAnimationFrame(loop) : 0;
  if (!raf) last = 0;
}
function kick() { if (!raf && active.size && !document.hidden) raf = requestAnimationFrame(loop); }
if (typeof document !== "undefined") document.addEventListener("visibilitychange", kick);

export const scheduler = {
  register(id: string, el: HTMLElement, frame: Frame) {
    el.dataset.schedId = id;
    all.set(id, { el, frame });
    io ? io.observe(el) : active.set(id, frame);
    kick();
    return () => { io?.unobserve(el); all.delete(id); active.delete(id); };
  },
};
