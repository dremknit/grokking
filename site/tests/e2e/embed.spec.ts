import { test, expect, type Page } from "@playwright/test";

const st = (page: Page) => page.evaluate(() => (window as any).__grok?.embed?.state());
const keyFreqs = (page: Page) => page.evaluate(async () => {
  const man = await (await fetch("/data/manifest.json")).json();
  return (await (await fetch(`/data/${man.main}/index.json`)).json()).key_freqs as number[];
});
async function open(page: Page) {
  await page.goto("/");
  await page.locator('[data-fig="embed"]').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => (window as any).__grok?.embed?.state()?.ready, undefined, { timeout: 8000 });
}
const scrubber = (page: Page) => page.locator('[data-fig="embed"] [role="slider"]');
const stats = (pts: number[]) => {
  const r = []; for (let i = 0; i < pts.length; i += 2) r.push(Math.hypot(pts[i], pts[i + 1]));
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return { mean: m, std: Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / r.length), n: r.length };
};

test("labelled spectrum bars are exactly the key frequencies", async ({ page }) => {
  await open(page);
  expect((await st(page)).labelled).toEqual(await keyFreqs(page));
});

test("at the last frame the embeddings sit on a unit circle for every key frequency", async ({ page }) => {
  await open(page);
  await scrubber(page).focus(); await page.keyboard.press("End");
  await page.waitForFunction(() => { const s = (window as any).__grok.embed.state(); return s.frame === s.frames - 1; }, undefined, { timeout: 4000 });
  const keys = await keyFreqs(page);
  for (const k of keys) {
    await page.getByRole("radio", { name: String(k), exact: true }).click();
    await page.waitForTimeout(700);
    const s = await st(page);
    expect(s.k).toBe(k); expect(s.frame).toBe(s.frames - 1);
    const { mean, std, n } = stats(s.points);
    expect(n).toBe(113);
    expect(Math.abs(mean - 1)).toBeLessThan(0.05);
    expect(std).toBeLessThan(k === keys[0] ? 0.1 : 0.15);
  }
});

test("at step 0 the points are a small cloud, not the circle", async ({ page }) => {
  await open(page);
  await scrubber(page).focus(); await page.keyboard.press("Home");
  await page.waitForFunction(() => (window as any).__grok.embed.state().frame === 0, undefined, { timeout: 4000 });
  const s = await st(page);
  expect(s.frame).toBe(0);
  expect(stats(s.points).mean).toBeLessThan(0.5);
});

test("switching frequency keeps the figure height", async ({ page }) => {
  await open(page);
  const fig = page.locator('[data-fig="embed"]');
  const h0 = (await fig.boundingBox())!.height;
  const keys = await keyFreqs(page);
  await page.getByRole("radio", { name: String(keys[keys.length - 1]), exact: true }).click();
  await page.waitForTimeout(500);
  expect((await fig.boundingBox())!.height).toBe(h0);
});

test("scrubbing here survives a scroll (the hero does not reset the shared time)", async ({ page }) => {
  await open(page);
  await scrubber(page).focus(); await page.keyboard.press("Home");
  for (let i = 0; i < 5; i++) await page.keyboard.press("PageUp");   // about halfway in log steps
  const before = await page.evaluate(() => (window as any).__grok.time.state().step);
  await page.mouse.wheel(0, 60); await page.waitForTimeout(400);
  const after = await page.evaluate(() => (window as any).__grok.time.state().step);
  expect(before).toBeGreaterThan(10);
  expect(after).toBe(before);
});
