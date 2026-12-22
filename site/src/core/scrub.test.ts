// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { createScrubber } from "./scrub";

function make(onInput: (v: number) => void) {
  const fig = document.createElement("figure");
  document.body.append(fig);
  return createScrubber(fig, { min: 0, max: 100, value: 10, label: "Training step", onInput, format: v => `step ${v}` });
}

describe("scrubber", () => {
  it("is an accessible slider", () => {
    const s = make(() => {});
    expect(s.el.getAttribute("role")).toBe("slider");
    expect(s.el.getAttribute("aria-valuenow")).toBe("10");
    expect(s.el.getAttribute("aria-valuetext")).toBe("step 10");
    expect(s.el.tabIndex).toBe(0);
  });
  it("moves with arrow, page and home/end keys", () => {
    const seen: number[] = [];
    const s = make(v => seen.push(v));
    const key = (k: string) => s.el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    key("ArrowRight"); key("PageUp"); key("End"); key("Home");
    expect(seen).toEqual([11, 21, 100, 0]);
  });
  it("set() updates without firing onInput", () => {
    const seen: number[] = [];
    const s = make(v => seen.push(v));
    s.set(42);
    expect(seen).toEqual([]);
    expect(s.el.getAttribute("aria-valuenow")).toBe("42");
  });
});
