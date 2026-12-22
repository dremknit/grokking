import { describe, expect, it } from "vitest";
import { createTimeStore, follow } from "./store";

describe("timeStore", () => {
  it("notifies subscribers until they unsubscribe", () => {
    const s = createTimeStore(0);
    const seen: number[] = [];
    const off = s.subscribe(v => seen.push(v.step));
    s.set(10, "a"); off(); s.set(20, "a");
    expect(seen).toEqual([10]);
    expect(s.get()).toEqual({ step: 20, source: "a" });
  });
  it("a follower converges after a large jump within one second of frames", () => {
    const s = createTimeStore(0);
    const f = follow(s, 150);
    s.set(30000, "scroll");
    for (let i = 0; i < 60; i++) f.tick(1000 / 60);
    expect(Math.abs(Math.log10(f.value) - Math.log10(30000))).toBeLessThan(0.01);
  });
  it("a follower can snap (reduced motion)", () => {
    const s = createTimeStore(0);
    const f = follow(s, 150);
    s.set(500, "scroll"); f.snap();
    expect(f.value).toBe(500);
  });
});
