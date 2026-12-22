import { test, expect, type Page } from "@playwright/test";

const st = (page: Page) => page.evaluate(() => (window as any).__grok?.neurons?.state());
async function open(page: Page) {
  await page.goto("/");
  await page.locator('[data-fig="neurons"]').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => (window as any).__grok?.neurons?.state()?.ready, undefined, { timeout: 8000 });
}
const nNeurons = (page: Page) => page.evaluate(async () => {
  const man = await (await fetch("/data/manifest.json")).json();
  return (await (await fetch(`/data/${man.main}/index.json`)).json()).blobs.neurons.ids.length as number;
});
const tileSpread = (page: Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('[data-fig="neurons"] canvas')!;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return hi - lo;
});

test("desktop shows min(9, N) tiles, each labelled with its key frequency", async ({ page }) => {
  await open(page);
  const s = await st(page);
  expect(s.tiles).toBe(Math.min(9, await nNeurons(page)));
  expect(s.labels).toHaveLength(s.tiles);
  for (const l of s.labels) expect(l).toMatch(/^k = \d+$/);
});

test("narrow screens show 4 tiles", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await open(page);
  expect((await st(page)).tiles).toBe(4);
  await ctx.close();
});

test("the last frame draws structured tiles (Canvas2D)", async ({ page }) => {
  await open(page);
  await page.locator('[data-fig="neurons"] [role="slider"]').focus(); await page.keyboard.press("End");
  await page.waitForFunction(() => { const s = (window as any).__grok.neurons.state(); return s.frame === s.frames - 1; }, undefined, { timeout: 4000 });
  const s = await st(page);
  expect(s.renderer).toBe("canvas2d");
  expect(s.frame).toBe(s.frames - 1);
  expect(await tileSpread(page)).toBeGreaterThan(300);
});
