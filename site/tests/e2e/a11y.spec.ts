import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const FIGS = ["clock", "curves", "plateau", "embed", "neurons", "algo", "phases", "robust"];
/** Scroll every lazy figure into view and wait until it reports ready. */
async function mountAll(page: Page) {
  for (const n of FIGS) {
    await page.locator(`[data-fig="${n}"]`).scrollIntoViewIfNeeded();
    await page.waitForFunction((n) => (window as any).__grok?.[n]?.state()?.ready, n, { timeout: 10000 });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("axe: no serious or critical violations", async ({ page }) => {
  await page.goto("/"); await mountAll(page);
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations.filter(v => v.impact === "serious" || v.impact === "critical")
    .map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(" ")).join(" | ")}`);
  expect(bad).toEqual([]);
});

test("every figure has an aria-label and a non-empty description", async ({ page }) => {
  await page.goto("/");
  const figs = await page.$$eval("figure.fig", fs => fs.map(f => ({ label: f.getAttribute("aria-label") ?? "", desc: f.querySelector(".fig-desc")?.textContent?.trim() ?? "" })));
  expect(figs.length).toBe(9);
  for (const f of figs) { expect(f.label.length).toBeGreaterThan(10); expect(f.desc.length).toBeGreaterThan(20); }
});

test("every control is reachable with Tab and shows a focus ring", async ({ page }) => {
  await page.goto("/"); await mountAll(page);
  const want = await page.$$eval('figure input, figure button, figure [role="slider"], figure [role="radio"][tabindex="0"]',
    els => els.filter(e => (e as HTMLElement).tabIndex >= 0 && (e as HTMLElement).offsetParent !== null).length);
  expect(want).toBeGreaterThanOrEqual(11);
  const seen = new Set<string>(), noRing: string[] = [];
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      if (!el.closest("figure")) return { id: "", ring: true };
      const cs = getComputedStyle(el), ow = parseFloat(cs.outlineWidth), ring = cs.outlineStyle !== "none" && ow > 0 || cs.boxShadow !== "none";
      const id = `${el.closest("figure")!.getAttribute("data-fig")}:${el.getAttribute("aria-label") ?? el.textContent?.trim()}:${[...el.parentElement!.children].indexOf(el)}`;
      return { id, ring };
    });
    if (r?.id) { seen.add(r.id); if (!r.ring) noRing.push(r.id); }
  }
  expect(noRing).toEqual([]);
  expect(seen.size).toBeGreaterThanOrEqual(want);
});

test("reduced motion: the signature word has no transition", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" }); const page = await ctx.newPage();
  await page.goto("/");
  const t = await page.$$eval(".grok", els => els.map(e => getComputedStyle(e).transitionDuration));
  expect(t.length).toBeGreaterThanOrEqual(5);
  expect(t.every(d => d.split(",").every(x => parseFloat(x) === 0))).toBe(true);
  await ctx.close();
});

test("the signature word wraps every prose 'grokking' and draws once in view", async ({ page }) => {
  await page.goto("/");
  const bare = await page.$$eval("main p, main li, main h1, main h2", els => els.filter(e => !e.closest(".fig-desc, [aria-hidden=true]"))
    .flatMap(e => [...e.childNodes].filter(n => n.nodeType === 3 && /grokking/i.test(n.textContent ?? "")).map(n => n.textContent!.slice(0, 40))));
  expect(bare).toEqual([]);
  const g = page.locator("section#s10 .grok").first();
  await g.scrollIntoViewIfNeeded();
  await expect(g).toHaveClass(/seen/);
});

test("at 390 px nothing overflows horizontally", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage();
  await page.goto("/"); await mountAll(page);
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    wide: [...document.querySelectorAll("body *")].filter(e => {
      const cw = document.documentElement.clientWidth;
      if (e.getBoundingClientRect().right <= cw + 1 || e.closest(".fig-desc,.skip,.visually-hidden,.katex-mathml")) return false;
      // content clipped or scrolled by an ancestor that itself fits is not page overflow
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement)
        if (getComputedStyle(a).overflowX !== "visible" && a.getBoundingClientRect().right <= cw + 1) return false;
      return true;
    }).slice(0, 5).map(e => e.tagName + "." + e.className) }));
  expect(o.wide).toEqual([]);
  expect(o.sw).toBe(o.cw);
  await ctx.close();
});
