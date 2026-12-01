import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import { mutation, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { validPushEndpoint, validPushKeys } from "./pushValidation";
import { nextReminder, occursOn } from "./reminderTime";

const byRecord = (ctx: MutationCtx, record: Id<"records">) =>
  ctx.db.query("pushJobs").withIndex("by_record", q => q.eq("record", record)).unique();
async function clear(ctx: MutationCtx, job: Doc<"pushJobs">) {
  if (job.scheduled) {
    const scheduled = await ctx.db.system.get("_scheduled_functions", job.scheduled);
    if (scheduled?.state.kind === "pending") await ctx.scheduler.cancel(job.scheduled);
  }
  await ctx.db.delete(job._id);
}

export async function syncReminder(ctx: MutationCtx, recordId: Id<"records">, after = Date.now()) {
  const [record, previous] = await Promise.all([ctx.db.get(recordId), byRecord(ctx, recordId)]);
  const owner = record?.kind === "task" ? ctx.db.normalizeId("users", record.owner) : null;
  const next = owner && record ? nextReminder(record.data, after) : null;
  const device = next && owner && await ctx.db.query("pushDevices").withIndex("by_owner", q => q.eq("owner", owner)).first();
  if (previous && device && next && previous.at === next.at && previous.date === next.date) return;
  if (previous) await clear(ctx, previous);
  if (!record || !next || !device) return;
  const job = await ctx.db.insert("pushJobs", { ...next, record: recordId });
  const scheduled = await ctx.scheduler.runAt(next.at, internal.push.fire, { job });
  await ctx.db.patch(job, { scheduled });
}

const subscription = { endpoint: v.string(), p256dh: v.string(), auth: v.string() };
export const register = mutation({
  args: subscription,
  handler: async (ctx, input) => {
    const owner = await getAuthUserId(ctx);
    if (!owner) throw new Error("로그인이 필요합니다.");
    if (!validPushEndpoint(input.endpoint) || !validPushKeys(input.p256dh, input.auth)) throw new Error("지원하지 않는 알림 구독입니다.");
    const existing = await ctx.db.query("pushDevices").withIndex("by_endpoint", q => q.eq("endpoint", input.endpoint)).unique();
    if (existing) {
      if (existing.owner !== owner) throw new Error("다른 계정에 연결된 기기입니다.");
      await ctx.db.patch(existing._id, input);
      return;
    }
    const devices = await ctx.db.query("pushDevices").withIndex("by_owner", q => q.eq("owner", owner)).take(8);
    if (devices.length >= 8) throw new Error("알림 기기 수 한도에 도달했습니다.");
    await ctx.db.insert("pushDevices", { owner, ...input });
    if (!devices.length) await ctx.scheduler.runAfter(0, internal.push.backfill, { owner, cursor: null });
  },
});

export const unregister = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const owner = await getAuthUserId(ctx);
    if (!owner) throw new Error("로그인이 필요합니다.");
    const row = await ctx.db.query("pushDevices").withIndex("by_endpoint", q => q.eq("endpoint", endpoint)).unique();
    if (row?.owner === owner) await ctx.db.delete(row._id);
  },
});

export const testNotification = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const owner = await getAuthUserId(ctx);
    if (!owner) throw new Error("로그인이 필요합니다.");
    const row = await ctx.db.query("pushDevices").withIndex("by_endpoint", q => q.eq("endpoint", endpoint)).unique();
    if (!row || row.owner !== owner) throw new Error("이 기기의 알림을 먼저 켜 주세요.");
    const now = Date.now();
    if (row.lastTest && now - row.lastTest < 60_000) throw new Error("테스트 알림은 1분마다 보낼 수 있어요.");
    await ctx.db.patch(row._id, { lastTest: now });
    await ctx.scheduler.runAfter(0, internal.pushSender.send, { owner, only: row._id, tag: "test-" + now });
  },
});

export const backfill = internalMutation({
  args: { owner: v.id("users"), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { owner, cursor }) => {
    const device = await ctx.db.query("pushDevices").withIndex("by_owner", q => q.eq("owner", owner)).first();
    if (!device) return;
    const batch = await ctx.db.query("records").withIndex("by_owner_key", q => q.eq("owner", owner)).paginate({ cursor, numItems: 15 });
    for (const row of batch.page) if (row.kind === "task") await syncReminder(ctx, row._id);
    if (!batch.isDone) await ctx.scheduler.runAfter(0, internal.push.backfill, { owner, cursor: batch.continueCursor });
  },
});

export const fire = internalMutation({
  args: { job: v.id("pushJobs") },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.job);
    if (!job) return;
    await ctx.db.delete(job._id);
    const record = await ctx.db.get(job.record);
    if (!record || record.kind !== "task") return;
    const owner = ctx.db.normalizeId("users", record.owner);
    if (!owner) return;
    const expected = nextReminder(record.data, job.at - 1);
    if (expected?.at === job.at && expected.date === job.date && Date.now() - job.at < 300_000) {
      await ctx.scheduler.runAfter(0, internal.pushSender.send, { owner, record: job.record, date: job.date, at: job.at, tag: String(job._id) });
    }
    await syncReminder(ctx, record._id, Math.max(Date.now(), job.at));
  },
});

export const delivery = internalQuery({
  args: { owner: v.id("users"), only: v.optional(v.id("pushDevices")), record: v.optional(v.id("records")), date: v.optional(v.string()), at: v.optional(v.number()), summary: v.optional(v.boolean()) },
  handler: async (ctx, { owner, only, record, date, at, summary }) => {
    let title: string | undefined;
    if (record && at !== undefined) {
      const row = await ctx.db.get(record);
      const expected = row?.owner === owner && row.kind === "task" ? nextReminder(row.data, at - 1) : null;
      if (!expected || expected.at !== at || expected.date !== date || !row) return { devices: [] };
      title = typeof row.data.title === "string" ? row.data.title.slice(0, 160) : undefined;
    }
    if (only) {
      const row = await ctx.db.get(only);
      return { devices: row?.owner === owner ? [row] : [] };
    }
    const devices = await ctx.db.query("pushDevices").withIndex("by_owner", q => q.eq("owner", owner)).take(8);
    if (!devices.length) return { devices };
    if (summary && date) {
      const tasks = await ctx.db.query("records").withIndex("by_owner_kind", q => q.eq("owner", owner).eq("kind", "task")).collect();
      return { devices, count: tasks.filter(({ data }) => occursOn(data, date) && !data.done?.includes(date)).length };
    }
    return { devices, title };
  },
});

export const expire = internalMutation({
  args: { id: v.id("pushDevices") },
  handler: async (ctx, { id }) => { if (await ctx.db.get(id)) await ctx.db.delete(id); },
});
export const refreshReminders = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, { cursor }) => {
    const batch = await ctx.db.query("users").paginate({ cursor: cursor ?? null, numItems: 32 });
    for (const user of batch.page) {
      const device = await ctx.db.query("pushDevices").withIndex("by_owner", q => q.eq("owner", user._id)).first();
      if (device) await ctx.scheduler.runAfter(0, internal.push.backfill, { owner: user._id, cursor: null });
    }
    if (!batch.isDone) await ctx.scheduler.runAfter(0, internal.push.refreshReminders, { cursor: batch.continueCursor });
  },
});

export const dailySummaries = internalMutation({
  args: { slot: v.union(v.literal("08:00"), v.literal("21:00")), date: v.optional(v.string()), cursor: v.optional(v.string()) },
  handler: async (ctx, { slot, date, cursor }) => {
    const key = date ?? new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
    const batch = await ctx.db.query("users").paginate({ cursor: cursor ?? null, numItems: 32 });
    for (const user of batch.page) {
      const device = await ctx.db.query("pushDevices").withIndex("by_owner", q => q.eq("owner", user._id)).first();
      if (device) await ctx.scheduler.runAfter(0, internal.pushSender.send, { owner: user._id, date: key, summary: true, tag: key + "-" + slot });
    }
    if (!batch.isDone) await ctx.scheduler.runAfter(0, internal.push.dailySummaries, { slot, date: key, cursor: batch.continueCursor });
  },
});
