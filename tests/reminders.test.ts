import { expect, test, vi } from "vitest";
import { requestPushPermission } from "../src/pushClient.js";

test("permission timeout releases the UI, retry and denial have distinct outcomes", async () => {
  vi.useFakeTimers();
  try {
    const requestPermission = vi.fn()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce("denied")
      .mockResolvedValueOnce("granted");
    vi.stubGlobal("Notification", {permission:"default", requestPermission});
    const first = expect(requestPushPermission()).rejects.toThrow("응답이 없어요");
    await vi.advanceTimersByTimeAsync(30001);
    await first;
    await expect(requestPushPermission()).rejects.toThrow("사이트 설정");
    await expect(requestPushPermission()).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
});
import { nextReminder, validDay } from "../convex/reminderTime";
import { validPushEndpoint, validPushKeys } from "../convex/pushValidation";

test("Korean time, midnight offsets, exclusions, and past appointments", () => {
  const task = { date: "2026-12-02", time: "20:00", remind: "0", repeat: "weekly" };
  const december1 = Date.parse("2026-12-01T00:00Z");
  expect(nextReminder(task, december1)).toEqual({ date: "2026-12-02", at: Date.parse("2026-12-02T10:00Z") });
  expect(nextReminder(task, Date.parse("2026-12-02T10:00Z"))?.at).toBe(Date.parse("2026-12-02T10:55Z"));
  expect(nextReminder({ ...task, done: [task.date], skip: ["2026-12-09"] }, december1)?.date).toBe("2026-12-16");
  expect(nextReminder({ ...task, time: "00:15", remind: "30" }, december1))
    .toEqual({ date: "2026-12-02", at: Date.parse("2026-12-01T14:15Z") });
  expect(nextReminder({ ...task, repeat: "none" }, Date.parse("2026-12-02T11:01Z"))).toBeNull();
  expect(nextReminder({ ...task, remind: "" }, december1)).toBeNull();
  expect(validDay("2026-02-29")).toBe(false);
});

test("push subscription only accepts approved HTTPS providers and encoded keys", () => {
  expect(validPushEndpoint("https://web.push.apple.com/abcDEF0123456")).toBe(true);
  expect(validPushEndpoint("https://fcm.googleapis.com/fcm/send/abcDEF0123456")).toBe(true);
  for (const endpoint of [
    "https://web.push.apple.com.evil.invalid/abcDEF0123456",
    "https://localhost/abcDEF0123456",
    "https://web.push.apple.com@evil.invalid/abcDEF0123456",
    "http://fcm.googleapis.com/fcm/send/abcDEF0123456",
    "https://fcm.googleapis.com:444/fcm/send/abcDEF0123456",
    "https://fcm.googleapis.com/fcm/send/%2fabcDEF0123456",
    "https://fcm.googleapis.com/fcm/send/abcDEF0123456?token=bad",
  ]) expect(validPushEndpoint(endpoint), endpoint).toBe(false);
  expect(validPushKeys("B" + "A".repeat(86), "A".repeat(22))).toBe(true);
  expect(validPushKeys("broken", "A".repeat(22))).toBe(false);
});
