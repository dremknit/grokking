import { test, expect, type Page } from "@playwright/test";

const st = (page: Page) => page.evaluate(() => (window as any).__grok?.algo?.state());
async function open(page: Page) {
  await page.goto("/");
  await page.locator('[data-fig="algo"]').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => (window as any).__grok?.algo?.state()?.ready, undefined, { timeout: 8000 });
}
const setRange = (page: Page, name: string, v: number) =>
  page.getByRole("slider", { name, exact: true }).evaluate((el: HTMLInputElement, v) => {
    el.value = String(v); el.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);

test("a = 100, b = 20: the summed wave peaks at c = 7", async ({ page }) => {
  await open(page);
  await setRange(page, "a", 100); await setRange(page, "b", 20);
  await expect.poll(async () => (await st(page)).answer).toBe(7);
  const s = await st(page);
  expect(s.argmax).toBe(7);
  await expect(page.locator('[data-fig="algo"] .algo-readout')).toContainText("100 + 20");
});

test("arrow keys move the candidate c; every dial aligns only at the answer", async ({ page }) => {
  await open(page);
  const chart = page.getByRole("slider", { name: "candidate answer c" });
  const s0 = await st(page);
  await chart.focus(); await page.keyboard.press("ArrowRight");
  expect((await st(page)).c).toBe((s0.c + 1) % 113);
  await page.keyboard.press("Home");
  for (let i = 0; i < s0.answer; i++) await page.keyboard.press("ArrowRight");
  const s = await st(page);
  expect(s.c).toBe(s.answer);
  expect(s.alignment.every((x: number) => Math.abs(x - 1) < 1e-9)).toBe(true);
  await page.keyboard.press("ArrowRight");
  expect((await st(page)).alignment.every((x: number) => x < 1 - 1e-6)).toBe(true);
});

test("changing a keeps the figure height", async ({ page }) => {
  await open(page);
  const fig = page.locator('[data-fig="algo"]');
  const h0 = (await fig.boundingBox())!.height;
  await setRange(page, "a", 3); await page.waitForTimeout(200);
  expect((await fig.boundingBox())!.height).toBe(h0);
});
