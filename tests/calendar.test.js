import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, monthGrid, occurs, extractTime, titleMatcher } from "../src/calendar.js";
test("Korean time phrases preserve AM/PM", () => {
  assert.equal(extractTime("오후 3:30 미팅"), "15:30");
  assert.equal(extractTime("오전12:15"), "00:15");
  assert.equal(extractTime("오후 두시"), "");
  assert.equal(extractTime("오후 3시 반"), "15:30");
  assert.equal(extractTime("오후 3시 반에 회의"), "15:30");
  assert.equal(extractTime("오후 3시 반려견 산책"), "15:00");
  assert.equal(extractTime("오후 3시 반납"), "15:00");
  assert.equal(extractTime("오후 13:30"), "");
});
test("title filter supports initials, spaces and case", () => {
  assert.ok(titleMatcher("ㅌ ㅎㅇ")("팀 회의"));
  assert.ok(titleMatcher("팀회의")("팀 회의"));
  assert.ok(titleMatcher("abc")("ABC 준비"));
  assert.ok(!titleMatcher("ㅌㅎㅇ")("팀 회식"));
});
test("calendar grid spans month and year boundaries", () => {
  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  const grid = monthGrid("2027-01-10");
  assert.equal(grid.length, 42);
  assert.equal(grid[0], "2026-12-27");
  assert.equal(grid[41], "2027-02-06");
});
test("range, recurring dates and per-date exclusions", () => {
  assert.equal(occurs({ date: "2026-12-03", end: "2026-12-05" }, "2026-12-05"), true);
  assert.equal(occurs({ date: "2026-12-03", end: "2026-12-05" }, "2026-12-06"), false);
  assert.equal(occurs({ date: "2026-12-03", repeat: "weekly", skip: ["2026-12-10"] }, "2026-12-10"), false);
  assert.equal(occurs({ date: "2026-12-03", repeat: "weekly" }, "2026-12-17"), true);
  assert.equal(occurs({ date: "2026-12-03", repeat: "daily" }, "2026-12-02"), false);
  assert.equal(occurs({ date: "2026-01-31", repeat: "monthly" }, "2026-02-28"), false);
  assert.equal(occurs({ date: "2024-02-29", repeat: "yearly" }, "2028-02-29"), true);
});
test("time extraction handles noon, midnight and invalid times", () => {
  assert.equal(extractTime("오후 7시 30분 공부"), "19:30");
  assert.equal(extractTime("오전 12시"), "00:00");
  assert.equal(extractTime("오후 12시"), "12:00");
  assert.equal(extractTime("9:05 약속"), "09:05");
  assert.equal(extractTime("25:15"), "");
  assert.equal(extractTime("오전 8시 97분"), "");
});
