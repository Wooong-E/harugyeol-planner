import { test, expect } from "@playwright/test";

test("installed worker sends a private notification to the browser API for a synthetic push", async ({page,context}) => {
  await page.goto("/");
  await page.evaluate(async()=>{await navigator.serviceWorker.ready});
  const worker=context.serviceWorkers().find(item=>item.url().endsWith("/sw.js"));
  expect(worker).toBeTruthy();
  const delivered=await worker.evaluate(async()=>{
    // Exercise the installed worker. Stub only OS delivery in headless Chromium.
    const event=new PushEvent("push",{data:JSON.stringify({tag:"fixture",date:"2026-12-17",title:"비공개 일정"})});
    let pending;
    let payload;
    self.registration.showNotification=async(title,options)=>{
      payload=[title,options.body,options.data.date,options.icon];
    };
    event.waitUntil=promise=>{pending=promise};
    try{
      self.dispatchEvent(event);
      if(!pending) throw Error("Push handler did not run");
      await pending;
      return payload;
    } finally { delete self.registration.showNotification; }
  });
  expect(delivered).toEqual(["하루결","예정된 할 일을 확인하세요.","2026-12-17","/icon-192.png?v=4"]);
});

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
