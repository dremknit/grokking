import { describe, it, expect } from "vitest";
import { valueAngle, angleValue, stepValue } from "./geom";

describe("clock geometry (clockwise from 12 o'clock)", () => {
  it("maps values to angles", () => {
    expect(valueAngle(0, 113)).toBe(0);
    expect(valueAngle(7, 113)).toBeCloseTo((2 * Math.PI * 7) / 113, 12);
    expect(valueAngle(120, 113)).toBeCloseTo(valueAngle(7, 113), 12);
  });
  it("maps a pointer offset back to the nearest value", () => {
    expect(angleValue(0, -1, 113)).toBe(0);       // straight up
    expect(angleValue(1, 0, 113)).toBe(28);       // 3 o'clock: 113/4 = 28.25
    expect(angleValue(0, 1, 113)).toBe(57);       // 6 o'clock: 56.5 rounds to 57
    expect(angleValue(-0.001, -1, 113)).toBe(0);  // just left of the top wraps to 0, not 113
  });
  it("steps keys around the dial with wrap", () => {
    expect(stepValue(112, "ArrowRight", 113)).toBe(0);
    expect(stepValue(0, "ArrowLeft", 113)).toBe(112);
    expect(stepValue(5, "PageUp", 113)).toBe(15);
    expect(stepValue(5, "PageDown", 113)).toBe(108);
    expect(stepValue(50, "Home", 113)).toBe(0);
    expect(stepValue(50, "End", 113)).toBe(112);
    expect(stepValue(50, "x", 113)).toBeNull();
  });
});
