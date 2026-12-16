import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
const password = randomUUID()+"Aa9!";

async function login(page, email, signup) {
  await page.goto("/");
  if (signup) await page.getByRole("button", { name: "계정 만들기" }).click();
  await page.getByLabel("아이디").fill(email);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: signup ? "가입" : "로그인", exact: true }).click();
  await expect(page.getByRole("heading", { name: /캘린더/ })).toBeVisible();
}
async function add(page, title) {
  await page.locator(".day-cell[aria-pressed=true]").click();
  await page.getByRole("button", { name: "할 일 추가", exact: true }).click();
  await page.getByLabel("할 일 추가").fill(title);
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await page.getByRole("button", { name: "날짜 닫기", exact: true }).click();
}
test("real Convex login, live updates in two browsers and invitation isolation", async ({ browser }) => {
  const pc = await browser.newPage();
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const other = await browser.newPage();
  const email = "test-" + randomUUID().slice(0, 16);
  await login(pc, email, true);
  await login(phone, email, false);
  await login(other, "test-" + randomUUID().slice(0, 16), true);
  await add(pc, "개인 토익 공부");
  await expect(phone.locator(".month-swipe").getByText("개인 토익 공부")).toBeVisible();
  await phone.locator(".day-cell[aria-pressed=true]").click();
  await phone.getByRole("button", { name: "개인 토익 공부 완료", exact: true }).click();
  await expect(pc.locator(".cell-entry-done").getByText("개인 토익 공부")).toBeVisible();
  await phone.getByRole("button", { name: "날짜 닫기", exact: true }).click();
  await expect(other.getByText("개인 토익 공부")).toHaveCount(0);
  await pc.getByRole("button", { name: "공유 관리" }).click();
  await pc.getByLabel("공유 캘린더 이름").fill("함께 공부");
  await pc.getByRole("button", { name: "만들기", exact: true }).click();
  await expect(pc.getByRole("combobox", { name: "캘린더 선택" }).locator("option:checked")).toHaveText("함께 공부");
  await pc.getByRole("button", { name: "공유 관리" }).click();
  const invite = await pc.getByLabel("이 캘린더 초대 코드").inputValue();
  await add(pc, "스터디 모임");
  await other.getByRole("button", { name: "공유 관리" }).click();
  await other.getByLabel("초대 코드 입력").fill(invite);
  await other.getByRole("button", { name: "참여", exact: true }).click();
  await expect(other.locator(".month-swipe").getByText("스터디 모임")).toBeVisible();
  await expect(other.getByText("개인 토익 공부")).toHaveCount(0);
  await other.getByRole("button", { name: "공유 관리" }).click();
  await expect(other.getByLabel("이 캘린더 초대 코드")).toHaveCount(0);
  pc.once("dialog",prompt=>prompt.accept());
  await pc.getByRole("button", { name: "새 초대 닫기" }).click();
  await expect(pc.getByLabel("이 캘린더 초대 코드")).toHaveCount(0);
  await expect(other.locator(".month-swipe").getByText("스터디 모임")).toBeVisible();
  await phone.getByRole("button", { name: "설정", exact: true }).click();
  await phone.getByRole("button", { name: "로그아웃", exact: true }).click();
  await expect(phone.getByRole("heading", { name: "로그인" })).toBeVisible();
  await expect(pc.locator(".month-swipe").getByText("스터디 모임")).toBeVisible();
});
