import { timeStore } from "../../core/store";
/** The shared training-time cursor as a chart sees it: null (draw everything solid) until some figure has set it. */
export const chartCursor = () => (timeStore.get().source === "init" ? null : timeStore.get().step);
export const onCursor = (fn: () => void) => timeStore.subscribe(fn);
