import { test, expect } from "@playwright/test";

test("public UI uses the Harugyeol name and preserves the installed app identity",async({page})=>{
  await page.goto("/");
  await expect(page).toHaveTitle("하루결");
  const manifest=await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest.id).toBe("/");
  expect(manifest.name).toBe("하루결");
});

test("protect unreadable storage and recover without deleting records", async ({page}) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("harugyeol-v1","{broken"));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("기존 기록");
  expect(await page.evaluate(() => localStorage.getItem("harugyeol-v1"))).toBe("{broken");
  await page.evaluate(() => {
    sessionStorage.setItem("harugyeol-reminders","invalid");
    localStorage.setItem("harugyeol-v1","[]");
  });
  await page.getByRole("button",{name:"다시 읽기"}).click();
  await expect(page.getByRole("heading",{name:/캘린더/})).toBeVisible();
});

test("sample planner and Korean initial search", async ({ page }, info) => {
  await page.clock.setFixedTime(new Date(2026, 11, 16, 10));
  await page.addInitScript(() => {
    const tasks = [
      [2,"산책"],[4,"모의고사","toeic"],[7,"독서 모임"],[9,"배열 연습","coding"],
      [12,"전시 관람"],[14,"듣기 연습","toeic"],[16,"팀 회의","personal","11:00"],
      [16,"단어 복습","toeic","14:00"],[16,"코드 리뷰","coding","17:00"],
      [18,"주간 회고"],[21,"자료구조","coding"],[23,"토익 모의고사","toeic"],[25,"가족 모임"],[31,"한 해 돌아보기"]
    ].map(([d,title,category="personal",time=""], i) => ({
      key:String(i), kind:"task", title, category, time, date:"2026-12-"+String(d).padStart(2,"0"), repeat:"none", done:[]
    }));
    localStorage.setItem("harugyeol-v1", JSON.stringify(tasks));
  });
  await page.goto("/");
  const day = page.getByRole("button",{name:"2026-12-16",exact:true});
  await expect(day).toBeVisible();
  if (process.env.PLANNER_SHOTS) {
    await page.screenshot({path:"../outputs/planner-review/"+info.project.name+"-month.png",animations:"disabled"});
    await day.click();
    await expect(page.getByRole("dialog")).toContainText("팀 회의");
    await page.screenshot({path:"../outputs/planner-review/"+info.project.name+"-day.png",animations:"disabled"});
    await page.reload();
  }
  const search = page.getByLabel("일정 검색");
  await expect(day).toBeVisible();
  if (!(await search.isVisible())) await page.getByRole("button",{name:/검색·필터/}).click();
  await search.fill("ㅌㅎㅇ");
  await expect(day).toContainText("팀 회의");
  await expect(day).not.toContainText("코드 리뷰");
  const filters = page.getByRole("region", { name: "일정 필터" });
  const reset = filters.getByRole("button", { name: "검색어와 카테고리 초기화" });
  await expect(reset).toBeVisible();
  await filters.getByRole("button", { name: "토익", exact: true }).click();
  await expect(day).not.toContainText("팀 회의");
  await reset.click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(filters.getByRole("button", { name: "전체", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(day).toContainText("팀 회의");
  await expect(day).toContainText("코드 리뷰");
  await expect(reset).toHaveCount(0);
});
