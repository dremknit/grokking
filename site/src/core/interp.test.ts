import { describe, expect, it } from "vitest";
import { stepToFrame, logStep } from "./interp";

const steps = [0, 10, 100, 1000];

describe("stepToFrame", () => {
  it("lands exactly on a checkpoint", () => {
    expect(stepToFrame(steps, 100)).toEqual({ i0: 2, i1: 2, t: 0 });
  });
  it("interpolates on a log-step scale between checkpoints", () => {
    const f = stepToFrame(steps, Math.sqrt(10 * 100));
    expect(f.i0).toBe(1); expect(f.i1).toBe(2); expect(f.t).toBeCloseTo(0.5, 6);
  });
  it("clamps below and above", () => {
    expect(stepToFrame(steps, -5)).toEqual({ i0: 0, i1: 0, t: 0 });
    expect(stepToFrame(steps, 5000)).toEqual({ i0: 3, i1: 3, t: 0 });
  });
  it("logStep treats step 0 as 1", () => {
    expect(logStep(0)).toBe(0);
    expect(logStep(1000)).toBeCloseTo(3);
  });
});
