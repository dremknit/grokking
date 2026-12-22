import { describe, it, expect } from "vitest";
import { meshStrength } from "./mesh";

describe("meshStrength (inset between held-out cells)", () => {
  it("is full while the table is still wrong", () => {
    expect(meshStrength(0.03)).toBe(1);
    expect(meshStrength(0.95)).toBe(1);
  });
  it("is gone once every held-out pair is right", () => expect(meshStrength(1)).toBe(0));
  it("fades monotonically in between", () => {
    const a = meshStrength(0.97), b = meshStrength(0.99);
    expect(a).toBeGreaterThan(b); expect(a).toBeLessThan(1); expect(b).toBeGreaterThan(0);
  });
});
