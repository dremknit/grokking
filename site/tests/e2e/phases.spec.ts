import { test, expect, type Page } from "@playwright/test";

const st = (page: Page, n: string) => page.evaluate((n) => (window as any).__grok?.[n]?.state(), n);
async function open(page: Page, n: string) {
  await page.goto("/");
  await page.locator(`[data-fig="${n}"]`).scrollIntoViewIfNeeded();
  await page.waitForFunction((n) => (window as any).__grok?.[n]?.state()?.ready, n, { timeout: 10000 });
}
const fetchJson = (page: Page, url: string) => page.evaluate(async (u) => (await fetch(u)).json(), url);

test("§8 phase bands equal idx.phases, with the grokked marker", async ({ page }) => {
  await open(page, "phases");
  const man = await fetchJson(page, "/data/manifest.json"), idx = await fetchJson(page, `/data/${man.main}/index.json`);
  const s = await st(page, "phases");
  expect(s.bands).toEqual([idx.phases.memorization, idx.phases.circuit, idx.phases.cleanup]);
  expect(s.markers).toEqual(["grokked"]);
  expect(s.series).toEqual(["train", "test", "restricted", "excluded"]);
});

test("§8 inset table follows the shared time", async ({ page }) => {
  await open(page, "phases");
  await page.waitForFunction(() => (window as any).__grok?.phases?.state()?.inset?.ready, undefined, { timeout: 10000 });
  await page.locator('[data-fig="phases"] > [role="slider"]').focus(); await page.keyboard.press("End");
  await page.waitForFunction(() => { const i = (window as any).__grok.phases.state().inset; return i.frameIndex === i.frames - 1; }, undefined, { timeout: 5000 });
});

test("§9 shows three seeds at 30% and seed 0 at 50%, each with its own grok step and no phase bands", async ({ page }) => {
  await open(page, "robust");
  const man = await fetchJson(page, "/data/manifest.json");
  const s = await st(page, "robust");
  const want = [[0.3, 0], [0.3, 1], [0.3, 2], [0.5, 0]].map(([f, sd]) => man.runs.find((r: any) => r.wd === 1 && r.frac === f && r.seed === sd));
  expect(s.panels.map((p: any) => p.name)).toEqual(want.map((r: any) => r.name));
  expect(s.panels.map((p: any) => p.grok)).toEqual(want.map((r: any) => r.grok_step));
  expect(s.panels.every((p: any) => p.bands === 0)).toBe(true);
  expect(s.panels.every((p: any) => p.thumbs >= 3)).toBe(true);
});
