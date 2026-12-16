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
test("calendar access, private journals and closing invitations", async () => {
  const server = convexTest(schema, modules);
  const [owner, member, other] = await Promise.all([1,2,3].map(async () => {
    const id = await server.run(ctx => ctx.db.insert("users", {}));
    return server.withIdentity({subject:id+"|test"});
  }));
  const invite = "12345678-1234-4abc-8abc-123456789abc";
  const calendar = await owner.mutation(anyApi.calendars.create, {name:"예시", invite});
  const record = {calendar,key:"one",kind:"task",patch:{title:"공유 일정"}};
  await owner.mutation(anyApi.records.change,record);
  await expect(other.query(anyApi.records.list,{calendar})).rejects.toThrow("접근");
  await expect(other.mutation(anyApi.records.change,{...record,remove:true})).rejects.toThrow("접근");
  await member.mutation(anyApi.calendars.join,{invite});
  await expect(member.mutation(anyApi.records.change,{...record,kind:"journal"})).rejects.toThrow("공유");
  await expect(member.mutation(anyApi.calendars.closeInvites,{calendar})).rejects.toThrow("소유자");
  await owner.mutation(anyApi.calendars.closeInvites,{calendar});
  await expect(other.mutation(anyApi.calendars.join,{invite})).rejects.toThrow("유효");
  expect(await member.query(anyApi.records.list,{calendar})).toHaveLength(1);
});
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
  const job = (await jobs())[0];
  const delivery = await server.query(anyApi.push.delivery,{owner,record:job.record,date,at:job.at});
  expect(delivery.devices).toHaveLength(1);
  expect(delivery).not.toHaveProperty("title");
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

test("reorder and placement are account scoped and moving a recurring instance leaves the series", async () => {
  const server = convexTest(schema, modules);
  const owner = server.withIdentity({ subject: "alice|pc" });
  const outsider = server.withIdentity({ subject: "bob|pc" });
  const from = "2026-12-02", to = "2026-12-05";
  await owner.mutation(anyApi.records.change, { key: "series", kind: "task", patch: { title: "Study", date: from, repeat: "daily", time: "20:00", remind: "0" } });
  await owner.mutation(anyApi.records.change, { key: "series", kind: "task", patch: {}, toggle: "done", date: from });
  await owner.mutation(anyApi.records.reorderDay, { date: from, keys: ["series"] });
  expect(await outsider.query(anyApi.records.list, {})).toEqual([]);
  const input = { key: "series", from, to, newKey: "f3c14df3-3998-4498-99e6-cc5adbbc1ade" };
  await expect(outsider.mutation(anyApi.records.place, { ...input, mode: "move" })).rejects.toThrow("찾을 수 없어요");
  await owner.mutation(anyApi.records.place, { ...input, mode: "copy" });
  await owner.mutation(anyApi.records.place, { ...input, newKey: "f3c14df3-3998-4498-99e6-cc5adbbc1adf", mode: "move" });
  const records = await owner.query(anyApi.records.list, {});
  expect(records.find(row => row.key === "series")).toMatchObject({ repeat: "daily", skip: [from] });
  expect(records.find(row => row.key === input.newKey)).toMatchObject({ date: to, repeat: "none", done: [] });
  expect(records.find(row => row.key.endsWith("1adf"))).toMatchObject({ date: to, time: "20:00", remind: "0", done: [to] });
  expect(records.find(row => row.kind === "dayOrder").keys).toEqual(["series"]);
});

test("private bookmark history and copy isolation", async () => {
  const server = convexTest(schema,modules);
  const owner = server.withIdentity({subject:"owner|test"});
  const other = server.withIdentity({subject:"other|test"});
  const task = {key:"one",kind:"task",patch:{title:"work",date:"2026-12-17"}};
  await owner.mutation(anyApi.records.change,task);
  const save = {...task,patch:{},bookmark:{op:"save",text:"next",expected:0}};
  await expect(other.mutation(anyApi.records.change,save)).rejects.toThrow();
  await owner.mutation(anyApi.records.change,save);
  await expect(owner.mutation(anyApi.records.change,save)).rejects.toThrow();
  const move = {key:"one",newKey:"12345678-1234-4abc-8abc-123456789abc",from:"2026-12-17",to:"2026-12-18"};
  await owner.mutation(anyApi.records.place,{...move,mode:"copy"});
  await owner.mutation(anyApi.records.place,{...move,mode:"move"});
  const rows = await owner.query(anyApi.records.list,{});
  expect(rows.find((r:any)=>r.key==="one").marks[0].text).toBe("next");
  expect(rows.find((r:any)=>r.key===move.newKey).marks).toBeUndefined();
});
