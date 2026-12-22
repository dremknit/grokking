import { test, expect, type Page } from "@playwright/test";

const heroState = (page: Page) => page.evaluate(() => (window as any).__grok?.hero?.state());
async function scrollHeroTo(page: Page, progress: number) {
  await page.evaluate((pr) => {
    const track = document.querySelector<HTMLElement>(".hero-track")!;
    const top = track.getBoundingClientRect().top + scrollY;
    scrollTo(0, top + pr * (track.offsetHeight - innerHeight));
  }, progress);
  await page.waitForTimeout(1500);
}

test("hero reaches the last frame at the end of its track", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => (window as any).__grok?.hero?.state()?.ready);
  await scrollHeroTo(page, 1);
  const s = await heroState(page);
  expect(s.frameIndex).toBe(s.frames - 1);
  expect(s.renderer).toBe("webgl2");
});

test("the word grokking is written once the step passes grok_step", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => (window as any).__grok?.hero?.state()?.ready);
  await scrollHeroTo(page, 0.3);
  await expect(page.locator(".hero-word")).not.toHaveClass(/written/);
  await scrollHeroTo(page, 0.97);
  const s = await heroState(page);
  expect(s.step).toBeGreaterThanOrEqual(s.grokStep);
  await expect(page.locator(".hero-word")).toHaveClass(/written/);
});

test("?nogl=1 falls back to Canvas2D and draws", async ({ page }) => {
  await page.goto("/?nogl=1");
  await page.waitForFunction(() => (window as any).__grok?.hero?.state()?.ready);
  await scrollHeroTo(page, 1);
  expect((await heroState(page)).renderer).toBe("canvas2d");
  const lit = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".fig-hero canvas")!;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 200) n++;
    return n / (d.length / 4);
  });
  expect(lit).toBeGreaterThan(0.5);
});

test("canvas backing store follows resizes", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => (window as any).__grok?.hero?.state()?.ready);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".fig-hero canvas")!;
    return { w: c.width, css: c.getBoundingClientRect().width, dpr: Math.min(2, devicePixelRatio) };
  });
  expect(Math.abs(r.w - Math.round(r.css * r.dpr))).toBeLessThanOrEqual(1);
});

test("reduced motion: no idle animation at rest", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.waitForFunction(() => (window as any).__grok?.hero?.state()?.ready);
  await page.locator(".fig-hero").scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const a = await page.locator(".fig-hero .fig-canvas").screenshot();
  await page.waitForTimeout(500);
  const b = await page.locator(".fig-hero .fig-canvas").screenshot();
  expect(Buffer.compare(a, b)).toBe(0);
  await ctx.close();
});

test("held-out mesh is drawn on the plateau and gone once the table is fully correct", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => (window as any).__grok?.hero?.state()?.ready);
  await scrollHeroTo(page, 0.5);
  expect((await heroState(page)).mesh).toBe(1);
  await scrollHeroTo(page, 1);
  expect((await heroState(page)).mesh).toBe(0);
});
