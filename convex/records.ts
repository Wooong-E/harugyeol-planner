import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { validatePatch, validateRecord } from "./recordInput";
import { validDay } from "./reminderTime";
import { syncReminder } from "./push";

async function scope(ctx: QueryCtx, calendar?: Id<"calendars">) {
  const user = await getAuthUserId(ctx);
  if (!user) throw new Error("로그인이 필요합니다.");
  if (!calendar) return user;
  const member = await ctx.db.query("calendarMembers").withIndex("by_calendar_member", q => q.eq("calendar", calendar).eq("member", user)).unique();
  if (!member) throw new Error("공유 캘린더에 접근할 수 없습니다.");
  return "calendar:" + calendar;
}
export const list = query({
  args: { calendar: v.optional(v.id("calendars")) },
  handler: async (ctx, { calendar }) => {
    const owner = await scope(ctx, calendar);
    const rows = await ctx.db.query("records").withIndex("by_owner_key", q => q.eq("owner", owner)).collect();
    return rows.map(({ key, kind, data }) => ({ ...data, key, kind }));
  },
});

export const change = mutation({
  args: { calendar: v.optional(v.id("calendars")), key: v.string(), kind: v.union(v.literal("task"), v.literal("category"), v.literal("journal"), v.literal("settings")), patch: v.any(), remove: v.optional(v.boolean()), toggle: v.optional(v.union(v.literal("done"), v.literal("skip"))), date: v.optional(v.string()) },
  handler: async (ctx, { calendar, key, kind, patch, remove, toggle, date }) => {
    const owner = await scope(ctx, calendar);
    if (calendar && kind !== "task" && kind !== "category") throw new Error("일정과 카테고리만 공유할 수 있습니다.");
    if (!key || key.length > 100) throw new Error("잘못된 항목 번호입니다.");
    validatePatch(kind, patch);
    if (toggle && (kind !== "task" || !date || (!validDay(date) && !(toggle === "done" && date === "someday")))) {
      throw new Error("완료 또는 제외 날짜가 올바르지 않습니다.");
    }
    const row = await ctx.db.query("records").withIndex("by_owner_key", q => q.eq("owner", owner).eq("key", key)).unique();
    if (row && row.kind !== kind) throw new Error("잘못된 항목 유형입니다.");
    if (remove) {
      if (row) {
        await ctx.db.delete(row._id);
        if (kind === "task" && !calendar) await syncReminder(ctx, row._id);
      }
      return;
    }
    if (!row && toggle) return;
    const data = { ...(kind === "task" ? { date: "", repeat: "none" } : {}), ...row?.data, ...patch };
    validateRecord(kind, key, data);
    if (toggle && date) {
      const values: string[] = row?.data[toggle] ?? [];
      if (!values.includes(date) && values.length >= 5000) throw new Error("반복 기록이 너무 많습니다.");
      data[toggle] = values.includes(date) ? values.filter(value => value !== date) : [...values, date];
    }
    let id: Id<"records">;
    if (row) {
      await ctx.db.patch(row._id, { data });
      id = row._id;
    } else id = await ctx.db.insert("records", { owner, key, kind, data });
    if (kind === "task" && !calendar) await syncReminder(ctx, id);
  },
});