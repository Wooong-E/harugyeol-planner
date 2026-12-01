import { test, expect } from "@playwright/test";

test("Google OAuth requests the production callback and handles cancellation", async ({ page }) => {
  test.skip(!process.env.PLANNER_TEST_GOOGLE, "Requires a configured Google OAuth deployment.");
  await page.goto("/");
  // Stop before authenticating with any Google account.
  await page.route("https://accounts.google.com/**", route => route.fulfill({
    status: 200, contentType: "text/plain", body: "OAuth test boundary",
  }));
  const request = page.waitForRequest(url => url.url().startsWith("https://accounts.google.com/o/oauth2/"));
  await page.getByRole("button", { name: "Google로 로그인" }).click();
  const authorization = new URL((await request).url());
  const callback = authorization.searchParams.get("redirect_uri");
  expect(callback).toBe(process.env.PLANNER_TEST_GOOGLE);
  expect(authorization.searchParams.get("response_type")).toBe("code");
  expect(authorization.searchParams.get("code_challenge_method")).toBe("S256");
  expect(authorization.searchParams.get("scope").split(" ")).toContain("openid");

  const cancelled = new URL(callback);
  cancelled.searchParams.set("state", authorization.searchParams.get("state"));
  cancelled.searchParams.set("error", "access_denied");
  await page.goto(cancelled.href);
  await expect(page.getByRole("alert")).toContainText("Google 로그인이 취소됐어요.");
  await expect(page.getByRole("heading", { name: "로그인" })).toBeVisible();
});