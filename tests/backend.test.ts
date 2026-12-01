import { expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "../convex/schema";
vi.mock("@convex-dev/auth/server", async importOriginal => ({
  ...await importOriginal<typeof import("@convex-dev/auth/server")>(),
  getAuthUserId: async (ctx: { auth: { getUserIdentity(): Promise<{ subject: string } | null> } }) => {
    const identity = await ctx.auth.getUserIdentity();
    return identity?.subject.split("|")[0] ?? null;
  },
}));

const modules = import.meta.glob("../convex/**/*.*s");
test("account isolation and simultaneous completion updates", async () => {
  const server = convexTest(schema, modules);
  const pc = server.withIdentity({ subject: "alice|pc", tokenIdentifier: "session:pc" });
  const phone = server.withIdentity({ subject: "alice|phone", tokenIdentifier: "session:phone" });
  const other = server.withIdentity({ subject: "bob", tokenIdentifier: "account:bob" });
  const record = { key: "task-a", kind: "task", patch: { title: "토익 복습" } };
  await expect(server.query(anyApi.records.list, {})).rejects.toThrow("로그인");
  await expect(server.mutation(anyApi.records.change, record)).rejects.toThrow("로그인");
  await pc.mutation(anyApi.records.change, record);
  expect(await phone.query(anyApi.records.list, {})).toHaveLength(1);
  await other.mutation(anyApi.records.change, { ...record, remove: true });
  expect(await other.query(anyApi.records.list, {})).toEqual([]);
  await Promise.all([
    pc.mutation(anyApi.records.change, { ...record, patch: {}, toggle: "done", date: "2026-12-06" }),
    phone.mutation(anyApi.records.change, { ...record, patch: {}, toggle: "done", date: "2026-12-07" }),
  ]);
  await pc.mutation(anyApi.records.change, { ...record, patch: { title: "새 제목" } });
  await pc.mutation(anyApi.records.change, { ...record, patch: {}, toggle: "done", date: "2026-12-06" });
  expect(await phone.query(anyApi.records.list, {})).toEqual([{ title: "새 제목", date: "", repeat: "none", done: ["2026-12-07"], kind: "task", key: record.key }]);
});
test("scheduled reminders respond to edits, completion, and deletion", async () => {
  const server = convexTest(schema, modules);
  const owner = await server.run(ctx => ctx.db.insert("users", {}));
  const pc = server.withIdentity({ subject: owner + "|pc" });
  const device = await server.run(ctx => ctx.db.insert("pushDevices", {
    owner, endpoint: "https://fcm.googleapis.com/fcm/send/testEndpoint1234", p256dh: "fake", auth: "fake",
  }));
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const record = { key: "timed", kind: "task", patch: { title: "Reminder", date, time: "20:00", remind: "0" } };
  const jobs = () => server.run(ctx => ctx.db.query("pushJobs").collect());
  await pc.mutation(anyApi.records.change, record);
  expect((await jobs()).map(job => job.at)).toEqual([Date.parse(date + "T10:00Z")]);
  await pc.mutation(anyApi.records.change, { ...record, patch: { time: "21:00" } });
  expect((await jobs()).map(job => job.at)).toEqual([Date.parse(date + "T11:00Z")]);
  await pc.mutation(anyApi.records.change, { ...record, patch: {}, toggle: "done", date });
  expect(await jobs()).toHaveLength(0);
  await pc.mutation(anyApi.records.change, { ...record, patch: {}, toggle: "done", date });
  expect(await jobs()).toHaveLength(1);
  await expect(pc.mutation(anyApi.records.change, { ...record, patch: { done: [] } })).rejects.toThrow("입력값");
  const outsider = server.withIdentity({ subject: "outsider|pc" });
  await outsider.mutation(anyApi.push.unregister, { endpoint: "https://fcm.googleapis.com/fcm/send/testEndpoint1234" });
  expect(await server.run(ctx => ctx.db.get(device))).not.toBeNull();
  await expect(server.mutation(anyApi.push.register, { endpoint: "anything", p256dh: "", auth: "" })).rejects.toThrow("로그인");
  await expect(pc.mutation(anyApi.push.register, { endpoint: "https://localhost", p256dh: "", auth: "" })).rejects.toThrow("구독");
  await pc.mutation(anyApi.records.change, { ...record, patch: {}, remove: true });
  expect(await jobs()).toHaveLength(0);
});

test("daily summary counts only the selected day's remaining personal items", async () => {
  const server = convexTest(schema, modules);
  const { owner, date } = await server.run(async ctx => {
    const owner = await ctx.db.insert("users", {});
    const other = await ctx.db.insert("users", {});
    const date = "2026-12-02";
    const data = { title: "Study", date, repeat: "none" };
    for (const row of [
      { owner, key: "one", data },
      { owner, key: "done", data: { ...data, done: [date] } },
      { owner, key: "no-date", data: { ...data, date: "" } },
      { owner, key: "repeat", data: { ...data, date: "2026-11-25", repeat: "weekly" } },
      { owner, key: "skip", data: { ...data, skip: [date] } },
      { owner: other, key: "different-owner", data },
      { owner: "calendar:shared", key: "shared", data },
    ]) await ctx.db.insert("records", { ...row, kind: "task" });
    await ctx.db.insert("pushDevices", { owner, endpoint: "https://fcm.googleapis.com/fcm/send/summaryFixture", p256dh: "fake", auth: "fake" });
    return { owner, date };
  });
  const result = await server.query(anyApi.push.delivery, { owner, date, summary: true });
  expect(result.count).toBe(2);
  expect(result.title).toBeUndefined();
  expect(result.devices).toHaveLength(1);
});
