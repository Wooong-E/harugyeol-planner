import { test, expect } from "@playwright/test";

test("production PWA caches its shell and local records stay accessible offline", async ({ page, context }) => {
  await page.goto("/");
  const manifest = await page.request.get("/manifest.webmanifest");
  expect((await manifest.json()).display).toBe("standalone");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.locator(".day-cell[aria-pressed=true]").click();
  await page.getByRole("button", { name: "할 일 추가", exact: true }).click();
  await page.getByLabel("할 일 추가").fill("오프라인 공부");
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await page.getByRole("button", { name: "날짜 닫기", exact: true }).click();
  await expect(page.locator(".month-swipe").getByText("오프라인 공부")).toBeVisible();
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".month-swipe").getByText("오프라인 공부")).toBeVisible();
});
