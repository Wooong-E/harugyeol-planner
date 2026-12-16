import { test, expect } from "@playwright/test";

async function openDetailedTask(page) {
  await page.locator(".day-cell[aria-pressed=true]").click();
  await page.getByRole("button", { name: "할 일 추가", exact: true }).click();
  await page.getByRole("button", { name: "상세 설정", exact: true }).click();
}
async function closeDay(page) {
  await page.getByRole("button", { name: "날짜 닫기", exact: true }).click();
}

test("repeat, completion per date, persistence and individual exclusion", async ({ page }) => {
  await page.goto("/");
  await openDetailedTask(page);
  await page.getByLabel("일정 제목").fill("오후 7시 토익 복습");
  await page.getByLabel("반복", { exact: true }).selectOption("daily");
  await page.getByLabel("카테고리", { exact: true }).selectOption("toeic");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  const sheet = page.getByRole("dialog");
  const completed = sheet.getByRole("button", { name: "오후 7시 토익 복습 완료 취소", exact: true });
  await expect(sheet.getByText("19:00 · 토익 · 매일")).toBeVisible();
  const incomplete = sheet.getByRole("button", { name: "오후 7시 토익 복습 완료", exact: true });
  await expect(incomplete.locator(".check-ring")).toHaveCSS("width", "14px");
  await incomplete.click();
  await expect(completed.locator(".check-ring")).toHaveCSS("opacity", "0");
  await expect(completed.locator(".check-mark path")).toHaveCSS("stroke-dashoffset", "0px");
  await page.reload();
  const selected = await page.locator(".grid button[aria-pressed=true]").getAttribute("aria-label");
  await page.getByRole("button", { name: selected, exact: true }).click();
  await expect(completed).toBeVisible();
  await closeDay(page);
  const tomorrow = new Date(selected + "T12:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  await page.getByRole("button", { name: tomorrow.toISOString().slice(0, 10), exact: true }).click();
  await expect(sheet.getByRole("button", { name: "오후 7시 토익 복습 완료", exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: /오후 7시 토익 복습 19:00/ }).click();
  await page.getByRole("button", { name: "이 날짜만 제외" }).click();
  await expect(sheet.getByText("표시할 일정이 없어요.")).toBeVisible();
  await closeDay(page);
  await page.getByRole("button", { name: selected, exact: true }).click();
  await expect(completed).toBeVisible();
  await closeDay(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
test("journal, category and theme persist", async ({ page }) => {
  await page.goto("/");
  const filters = page.getByRole("button", { name: "검색·필터" });
  if (await filters.isVisible()) await filters.click();
  await page.getByRole("button", { name: "카테고리 추가" }).click();
  await page.getByLabel("이름").fill("독서");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByRole("button", { name: "독서", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "일기", exact: true }).click();
  await page.getByRole("button", { name: "일기 쓰기" }).first().click();
  await page.getByLabel("일기 내용").fill("오늘 공부를 마쳤다.");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("오늘 공부를 마쳤다.")).toBeVisible();
  await page.getByRole("button", { name: "설정", exact: true }).click();
  await page.getByLabel("테마").selectOption("night");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await page.reload();
  await expect(page.locator(".shell")).toHaveClass(/\bnight\b/);
  await page.getByRole("button", { name: "일기", exact: true }).click();
  await expect(page.getByText("오늘 공부를 마쳤다.")).toBeVisible();
});
test("undated tasks, date range, search, edit and delete", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await openDetailedTask(page);
  await page.getByLabel("일정 제목").fill("지원서 보완");
  await page.getByRole("checkbox", { name: "언젠가 할 일" }).check();
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await closeDay(page);
  await expect(page.locator(".month-swipe").getByText("지원서 보완")).toHaveCount(0);
  await page.getByRole("button", { name: "할 일", exact: true }).click();
  await page.getByRole("button", { name: "언젠가 할 일만 보기" }).click();
  await expect(page.getByText("지원서 보완")).toBeVisible();
  await page.getByRole("button", { name: "캘린더", exact: true }).click();
  await page.getByRole("button", { name: "선택한 날짜부터 기간 지정" }).click();
  const selected = page.locator(".grid button[aria-pressed=true]");
  const start = await selected.getAttribute("aria-label");
  const end = await selected.locator("xpath=following-sibling::button[1]").getAttribute("aria-label");
  await page.getByRole("button", { name: end, exact: true }).click();
  await expect(page.getByLabel("시작일")).toHaveValue(start);
  await expect(page.getByLabel("종료일")).toHaveValue(end);
  await page.getByLabel("일정 제목").fill("모의고사 기간");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: end, exact: true }).click();
  await expect(page.getByRole("dialog").getByText("모의고사 기간")).toBeVisible();
  await page.getByRole("button", { name: "날짜 닫기" }).click();
  const filters = page.getByRole("button", { name: "검색·필터" });
  if (await filters.isVisible()) await filters.click();
  await page.getByLabel("일정 검색").fill("없는 일정");
  await expect(page.getByText("모의고사 기간")).toHaveCount(0);
  await page.getByLabel("일정 검색").clear();
  await page.getByRole("button", { name: end, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "모의고사 기간", exact: true }).click();
  await page.getByLabel("일정 제목").fill("토익 모의고사");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "토익 모의고사", exact: true }).click();
  page.once("dialog", prompt => prompt.accept());
  await page.getByRole("button", { name: "전체 삭제" }).click();
  await expect(page.getByText("토익 모의고사")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("photo diary and foreground reminder", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T09:54:00Z") });
  await page.goto("/");
  await openDetailedTask(page);
  await page.getByLabel("일정 제목").fill("오후 7시 코딩테스트");
  await page.locator('select[name="remind"]').selectOption("0");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await closeDay(page);
  await expect(page.locator(".month-swipe").getByText("오후 7시 코딩테스트", { exact: true })).toBeVisible();
  await page.clock.runFor(60_000);
  await expect(page.getByRole("status")).toContainText("오후 7시 코딩테스트");
  await page.getByRole("status").getByRole("button", { name: "닫기" }).click();
  await page.getByRole("button", { name: "일기", exact: true }).click();
  await page.getByRole("button", { name: "일기 쓰기" }).first().click();
  await page.getByLabel("일기 내용").fill("사진 공부 일지");
  await page.getByLabel("사진 첨부").setInputFiles("public/icon-192.png");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByRole("img", { name: "일기 사진" })).toBeVisible();
  await expect.poll(() => page.getByRole("img", { name: "일기 사진" }).evaluate(img => img.naturalWidth)).toBe(192);
});

test("month view shows readable task labels and preserves full titles in the agenda", async ({ page }) => {
  const title = "토익 강의 복습과 오답 다시 풀기";
  await page.clock.setFixedTime(new Date(2026, 11, 15, 12));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /캘린더 \d+월/ })).toBeVisible();
  await openDetailedTask(page);
  await page.getByLabel("일정 제목").fill(title);
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await closeDay(page);
  const today = page.locator(".day-cell[aria-current=date]");
  await expect(today.locator(".cell-entry")).toHaveText(title);
  await expect(page.locator(".month-swipe").getByText(title, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "다음 달" }).click();
  await expect(page.locator(".cell-entry")).toHaveCount(0);
  await page.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(today.locator(".cell-entry")).toHaveText(title);
});

test("date details accept multiple quick tasks with a parsed reminder", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 1, 12));
  await page.goto("/");
  await page.getByRole("button", { name: "2026-12-02", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading")).toBeFocused();
  await sheet.getByRole("button", { name: "할 일 추가", exact: true }).click();
  await expect(sheet.getByLabel("할 일 추가")).toBeFocused();
  await sheet.getByLabel("할 일 추가").fill("토익 복습 오후 8시");
  await expect(sheet.getByRole("status")).toContainText("20:00");
  await sheet.getByLabel("빠른 카테고리").selectOption("toeic");
  await sheet.getByRole("button", { name: "추가", exact: true }).click();
  await expect(sheet.getByText("20:00 · 토익")).toBeVisible();
  await sheet.getByRole("button", { name: "할 일 추가", exact: true }).click();
  await sheet.getByLabel("할 일 추가").fill("알고리즘 문제 풀기");
  await sheet.getByRole("button", { name: "추가", exact: true }).click();
  await expect(sheet.getByText("알고리즘 문제 풀기")).toBeVisible();
  await closeDay(page);
  await page.mouse.move(0, 0);
  await expect(page.getByRole("button", { name: "2026-12-02", exact: true })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const tasks = await page.evaluate(() => JSON.parse(localStorage.getItem("harugyeol-v1")));
  expect(tasks.map(({ date, time, remind }) => ({ date, time, remind }))).toEqual([
    { date: "2026-12-02", time: "20:00", remind: "0" },
    { date: "2026-12-02", time: "", remind: "" },
  ]);
});

test("mobile calendar fits on screen, swipes months and changes tabs", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "Touch layout");
  await page.clock.setFixedTime(new Date(2026, 7, 15, 12));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "새 일정", exact: true })).toHaveCount(0);
  await expect(page.locator(".calendar-view .agenda")).toHaveCount(0);
  expect(await page.evaluate(() => document.scrollingElement.scrollHeight)).toBe(await page.evaluate(() => window.innerHeight));
  const grid = page.locator(".month-swipe");
  const bottom = await grid.boundingBox();
  const nav = await page.locator(".sidebar").boundingBox();
  expect(bottom.y + bottom.height).toBeLessThanOrEqual(nav.y);
  const session = await context.newCDPSession(page);
  async function swipe(start, end) {
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start, y: 330 }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: end, y: 332 }] });
    await expect(page.locator(".month-preview")).toBeVisible();
    await expect(page.locator(".month-track")).not.toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await swipe(290, 110);
  await expect(page.getByRole("heading", { level: 1, name: /9월/ })).toBeVisible();
  await swipe(120, 290);
  await expect(page.getByRole("heading", { level: 1, name: /8월/ })).toBeVisible();
  await page.getByRole("button", { name: "할 일", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "할 일" })).toBeVisible();
});

test("hold a task, reorder it, and copy or move across dates only on confirmation", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Mobile card and calendar layout");
  await page.clock.setFixedTime(new Date(2026, 11, 2, 12));
  await page.goto("/");
  const openDay = date => page.getByRole("button", { name: date, exact: true }).click();
  const sheet = page.getByRole("dialog");
  const add = async title => {
    await sheet.getByRole("button", { name: "할 일 추가", exact: true }).click();
    await sheet.getByLabel("할 일 추가").fill(title);
    await sheet.getByRole("button", { name: "추가", exact: true }).click();
  };
  const labels = () => sheet.locator(".taskname strong").allTextContents();
  const locate = title => sheet.locator(".taskname").filter({ hasText: title });
  async function startDrag(title) {
    const item = await locate(title).boundingBox();
    await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
    await page.mouse.down();
    await expect(page.locator(".drag-card")).toBeVisible();
  }
  async function drop(date, title, crossCard = false) {
    const box = await page.getByRole("button", { name: date, exact: true }).boundingBox();
    await startDrag(title);
    await page.mouse.move(crossCard ? 5 : box.x + 5, box.y + box.height / 2, { steps: 8 });
    await expect(page.locator(".day-sheet")).toHaveClass(/carrying-outside/);
    if (crossCard) {
      const center = await page.locator(".day-sheet").boundingBox();
      await page.mouse.move(center.x + center.width / 2, box.y + box.height / 2, { steps: 8 });
      await expect(page.locator(".day-sheet")).toHaveClass(/carrying-outside/);
    }
    await page.mouse.up();
    await expect(sheet.getByRole("button", { name: "이동", exact: true })).toBeVisible();
  }
  await openDay("2026-12-02");
  await add("첫 번째");
  await add("두 번째");
  const second = await locate("두 번째").boundingBox();
  await startDrag("첫 번째");
  await page.mouse.move(second.x + second.width / 2, second.y + second.height - 3, { steps: 5 });
  await expect.poll(labels).toEqual(["두 번째", "첫 번째"]);
  await page.mouse.up();
  await closeDay(page);
  await page.reload();
  await openDay("2026-12-02");
  await expect.poll(labels).toEqual(["두 번째", "첫 번째"]);

  await drop("2026-12-06", "첫 번째");
  await page.mouse.click(3, 3);
  await expect(sheet).toHaveCount(0);
  await openDay("2026-12-06");
  await expect.poll(labels).toEqual([]);
  await closeDay(page);
  await openDay("2026-12-02");
  await drop("2026-12-06", "첫 번째");
  await sheet.getByRole("button", { name: "복사", exact: true }).click();
  await openDay("2026-12-06");
  await expect.poll(labels).toEqual(["첫 번째"]);
  await closeDay(page);
  await openDay("2026-12-02");
  await drop("2026-12-09", "두 번째", true);
  await sheet.getByRole("button", { name: "이동", exact: true }).click();
  await openDay("2026-12-09");
  await expect.poll(labels).toEqual(["두 번째"]);
  await closeDay(page);
  await openDay("2026-12-02");
  await expect.poll(labels).toEqual(["첫 번째"]);
});

test("touch swipe reveals pin and delete without opening the editor", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "Touch gestures");
  await page.goto("/");
  const today = page.locator(".day-cell[aria-current=date]");
  await today.tap();
  const sheet = page.getByRole("dialog");
  for (const title of ["첫 번째", "맨 위로 보낼 항목"]) {
    await sheet.getByRole("button", { name: "할 일 추가", exact: true }).tap();
    await sheet.getByLabel("할 일 추가").fill(title);
    await sheet.getByRole("button", { name: "추가", exact: true }).tap();
    await expect(sheet.getByText(title, { exact: true })).toBeVisible();
  }
  const session = await context.newCDPSession(page);
  async function swipe(title, offset) {
    const task = await sheet.getByRole("button", { name: title, exact: true }).boundingBox();
    const x = task.x + task.width / 2, y = task.y + task.height / 2;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + offset, y }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await swipe("맨 위로 보낼 항목", 75);
  async function tapAction(name) {
    const action = sheet.getByRole("button", { name });
    await expect(action).toBeVisible();
    const box = await action.boundingBox();
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  const pin = sheet.getByRole("button", { name: "맨 위로 보낼 항목 맨 위로" });
  await expect(pin).toBeVisible();
  await sheet.locator(".day-items").tap({ position: { x: 12, y: 180 } });
  await expect(pin).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await swipe("맨 위로 보낼 항목", 34);
  await expect(pin).toHaveCount(0);
  await swipe("맨 위로 보낼 항목", 75);
  await tapAction("맨 위로 보낼 항목 맨 위로");
  await expect(sheet.locator(".taskname strong")).toHaveText(["맨 위로 보낼 항목", "첫 번째"]);
  await page.reload();
  await today.tap();
  await expect(sheet.locator(".taskname strong")).toHaveText(["맨 위로 보낼 항목", "첫 번째"]);
  await swipe("첫 번째", -75);
  page.once("dialog", prompt => prompt.dismiss());
  await tapAction("첫 번째 삭제");
  await expect(sheet.locator(".taskname strong")).toHaveText(["맨 위로 보낼 항목", "첫 번째"]);
  await swipe("첫 번째", -75);
  page.once("dialog", prompt => prompt.accept());
  await tapAction("첫 번째 삭제");
  await expect(sheet.locator(".taskname strong")).toHaveText(["맨 위로 보낼 항목"]);
  await page.reload();
  await today.tap();
  await expect(sheet.locator(".taskname strong")).toHaveText(["맨 위로 보낼 항목"]);
});
