import { test, expect } from "@playwright/test";

test("loads with no console errors, all 11 sections, no unfilled tokens", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  for (let i = 0; i <= 10; i++) await expect(page.locator(`#s${i}`)).toHaveCount(1);
  expect(await page.evaluate(() => document.compatMode)).toBe("CSS1Compat");   // standards mode: the doctype survived the build
  expect(await page.content()).not.toContain("{{");
  expect(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('16px "Source Serif 4"')))).toBe(true);
  expect(errors).toEqual([]);
});

test("the font swap causes no layout shift (CLS < 0.01 with fonts delayed)", async ({ page }) => {
  let release!: () => void; const gate = new Promise<void>(r => (release = r));
  await page.route("**/fonts/*.woff2", async route => { await gate; await route.continue(); });
  await page.addInitScript(() => {
    (window as any).__cls = 0;
    new PerformanceObserver(l => { for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) (window as any).__cls += e.value; })
      .observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/", { waitUntil: "commit" });
  await page.waitForTimeout(800);                 // fallback font painted
  release();
  await page.waitForFunction(() => document.fonts.check('16px "Source Serif 4"'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__cls)).toBeLessThan(0.01);
});
