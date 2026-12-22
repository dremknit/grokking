import { describe, it, expect } from "vitest";
import { decorateGrok } from "../../plugins/grok";

describe("decorateGrok", () => {
  it("wraps every prose 'grokking', keeping its case", () => {
    expect(decorateGrok("<p>Grokking is odd; grokking again.</p>"))
      .toBe('<p><span class="grok">Grokking</span> is odd; <span class="grok">grokking</span> again.</p>');
  });
  it("leaves attributes, head, cites, hidden and described text alone", () => {
    const html = '<head><title>Grokking</title><meta content="grokking"></head><p aria-label="grokking">x</p>'
      + '<li><cite>Grokking: Generalization</cite></li><p class="fig-desc">grokking</p><p aria-hidden="true"><span>grokking</span></p>';
    expect(decorateGrok(html)).toBe(html);
  });
  it("does not touch other forms or words containing it", () => {
    expect(decorateGrok("<p>groks, grokked, ungrokking</p>")).toBe("<p>groks, grokked, ungrokking</p>");
  });
  it("survives void and self-closed elements", () => {
    expect(decorateGrok('<p>a<br>grokking<img src="x"/> <svg><path d="M0"/></svg>grokking</p>'))
      .toBe('<p>a<br><span class="grok">grokking</span><img src="x"/> <svg><path d="M0"/></svg><span class="grok">grokking</span></p>');
  });
});

describe("decorateGrok preserves every character it does not wrap", () => {
  it("keeps the doctype and stray '<'", () => {
    const html = "<!doctype html>\n<html><body><p>1 < 2, grokking</p></body></html>";
    expect(decorateGrok(html)).toBe('<!doctype html>\n<html><body><p>1 < 2, <span class="grok">grokking</span></p></body></html>');
  });
});
