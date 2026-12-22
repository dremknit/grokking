const mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
export const prefersReducedMotion = () => !!mq?.matches;
export const onReducedMotionChange = (fn: (rm: boolean) => void) => mq?.addEventListener("change", () => fn(mq.matches));
