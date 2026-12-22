import { test, expect, type Page } from "@playwright/test";

const clockState = (page: Page) => page.evaluate(() => (window as any).__grok?.clock?.state());
async function openClock(page: Page) {
  await page.goto("/");
  await page.locator('[data-fig="clock"]').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => (window as any).__grok?.clock?.state()?.ready);
}

test("keyboard: a = 100, b = 20 reads 100 + 20 = 7 (mod 113) and the hand settles at 2π·7/113", async ({ page }) => {
  await openClock(page);
  const a = page.getByRole("slider", { name: "a", exact: true }), b = page.getByRole("slider", { name: "b", exact: true });
  await a.focus(); await page.keyboard.press("End");
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowLeft");
  await b.focus(); await page.keyboard.press("Home");
  await page.keyboard.press("PageUp"); await page.keyboard.press("PageUp");
  await expect(a).toHaveAttribute("aria-valuenow", "100");
  await expect(b).toHaveAttribute("aria-valuenow", "20");
  await expect(page.locator(".clock-readout")).toHaveText("100 + 20 = 7 (mod 113)");
  await page.waitForTimeout(1200);
  const s = await clockState(page);
  expect(s.c).toBe(7);
  expect(s.wrapped).toBe(true);
  expect(s.handAngle).toBeCloseTo((2 * Math.PI * 7) / 113, 4);
});

test("dragging a handle sets its value from the pointer angle", async ({ page }) => {
  await openClock(page);
  const svg = page.locator('[data-fig="clock"] svg');
  const box = (await svg.boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const a = page.getByRole("slider", { name: "a", exact: true });
  const hb = (await a.boundingBox())!;
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  // quarter turn clockwise from the top = 113/4 ≈ 28
  await page.mouse.move(cx + box.width * 0.4, cy, { steps: 8 });
  await page.mouse.up();
  await expect(a).toHaveAttribute("aria-valuenow", "28");
});

test("no wrap when a + b < 113", async ({ page }) => {
  await openClock(page);
  const a = page.getByRole("slider", { name: "a", exact: true }), b = page.getByRole("slider", { name: "b", exact: true });
  await a.focus(); await page.keyboard.press("Home");
  await b.focus(); await page.keyboard.press("Home"); await page.keyboard.press("ArrowRight");
  await expect(page.locator(".clock-readout")).toHaveText("0 + 1 = 1 (mod 113)");
  expect((await clockState(page)).wrapped).toBe(false);
});
