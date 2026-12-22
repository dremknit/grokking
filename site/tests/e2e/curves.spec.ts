import { test, expect, type Page } from "@playwright/test";

const st = (page: Page, name: string) => page.evaluate((n) => (window as any).__grok?.[n]?.state(), name);
async function open(page: Page, name: string) {
  await page.locator(`[data-fig="${name}"]`).scrollIntoViewIfNeeded();
  await page.waitForFunction((n) => (window as any).__grok?.[n]?.state()?.ready, name);
}

test("§3 curves draw train and test with memorized and grokked markers", async ({ page }) => {
  await page.goto("/");
  await open(page, "curves");
  const s = await st(page, "curves");
  expect(s.markers).toEqual(["memorized", "grokked"]);
  expect(s.series).toEqual(expect.arrayContaining(["train", "test"]));
});

test("§4 switching weight decay keeps the figure height and shows the never-grokking run", async ({ page }) => {
  await page.goto("/");
  await open(page, "plateau");
  const fig = page.locator('[data-fig="plateau"]');
  const h0 = (await fig.boundingBox())!.height;
  await page.getByRole("radio", { name: "0", exact: true }).click();
  await page.waitForTimeout(900);
  const s = await st(page, "plateau");
  expect(s.wd).toBe(0);
  expect(s.markers).toEqual(["memorized"]);
  expect((await fig.boundingBox())!.height).toBe(h0);
  await page.getByRole("radio", { name: "0.3", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  expect((await st(page, "plateau")).wd).toBe(0);   // 0.3 → next (0) via keyboard
  expect((await fig.boundingBox())!.height).toBe(h0);
});

test("§3 hover shows a crosshair readout and hides it on leave", async ({ page }) => {
  await page.goto("/");
  await open(page, "curves");
  const c = page.locator('[data-fig="curves"] .fig-canvas');
  const b = (await c.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.3);
  await expect(page.locator('[data-fig="curves"] .chart-tip')).toBeVisible();
  await expect(page.locator('[data-fig="curves"] .chart-tip')).toContainText("step");
  await page.mouse.move(b.x + b.width * 0.5, b.y - 40);
  await expect(page.locator('[data-fig="curves"] .chart-tip')).toBeHidden();
});
