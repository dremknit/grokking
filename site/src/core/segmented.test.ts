// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createSegmented } from "./segmented";

describe("segmented control (radiogroup)", () => {
  const make = () => {
    const host = document.createElement("span"); document.body.append(host);
    const onChange = vi.fn();
    const c = createSegmented(host, { label: "Weight decay", value: "1", options: [{ value: "1", label: "1.0" }, { value: "0.3", label: "0.3" }, { value: "0", label: "0" }], onChange });
    return { host, c, onChange, radios: () => Array.from(host.querySelectorAll<HTMLElement>('[role="radio"]')) };
  };
  it("renders a labelled radiogroup with one checked, focusable radio", () => {
    const { host, radios } = make();
    expect(host.querySelector('[role="radiogroup"]')!.getAttribute("aria-label")).toBe("Weight decay");
    expect(radios().map(r => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    expect(radios().map(r => r.tabIndex)).toEqual([0, -1, -1]);
  });
  it("arrow keys move selection with wrap and call onChange", () => {
    const { c, onChange, radios } = make();
    radios()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(c.get()).toBe("0"); expect(onChange).toHaveBeenLastCalledWith("0");
    radios()[2].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(c.get()).toBe("1");
  });
  it("click selects; selecting the current value does not fire onChange", () => {
    const { c, onChange, radios } = make();
    radios()[1].click(); expect(c.get()).toBe("0.3"); expect(onChange).toHaveBeenCalledTimes(1);
    radios()[1].click(); expect(onChange).toHaveBeenCalledTimes(1);
  });
});
