import "katex/dist/katex.min.css";
import "./styles/base.css";
import "./styles/type.css";
import "./styles/figure.css";
import { prefetchNear } from "./core/scroll";

declare global { interface Window { __grok: Record<string, { state: () => unknown }> } }
window.__grok = {};
import("./core/store").then(({ timeStore }) => { window.__grok.time = { state: () => timeStore.get() }; });

const heroFig = document.querySelector<HTMLElement>('[data-fig="hero"]');
if (heroFig) {
  import("./figures/hero/hero").then(async ({ mountHero }) => {
    const h = await mountHero(heroFig, { pinned: true });
    window.__grok.hero = { state: () => h.state };
  });
}

// Other figures mount lazily as their section approaches (added task by task).
const lazy: Record<string, () => Promise<{ mount: (fig: HTMLElement) => Promise<{ state: unknown }> }>> = {
  clock: () => import("./figures/clock/clock"),
  curves: () => import("./figures/curves"),
  plateau: () => import("./figures/plateau"),
  embed: () => import("./figures/embed"),
  neurons: () => import("./figures/neurons"),
  algo: () => import("./figures/algo"),
  phases: () => import("./figures/phases"),
  robust: () => import("./figures/robust"),
};
document.querySelectorAll<HTMLElement>("figure[data-fig]").forEach(fig => {
  const name = fig.dataset.fig!;
  if (!lazy[name]) return;
  prefetchNear(fig, () => lazy[name]().then(async m => { const r = await m.mount(fig); window.__grok[name] = { state: () => r.state }; }));
});
export { lazy };

// The signature word draws its underline once, when fully in view (instantly under reduced motion, via CSS).
const grokIO = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add("seen"); grokIO.unobserve(e.target); }
}), { threshold: 1 });
document.querySelectorAll(".grok").forEach(el => grokIO.observe(el));

// Display math that has to scroll sideways (narrow screens) must be reachable from the keyboard.
const markScrollableMath = () => document.querySelectorAll<HTMLElement>(".math-display").forEach(el => {
  if (el.scrollWidth > el.clientWidth + 1) el.tabIndex = 0; else el.removeAttribute("tabindex");
});
markScrollableMath();
new ResizeObserver(markScrollableMath).observe(document.documentElement);
