import { updateProgress } from "./bookmarks";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { validatePatch, validateRecord } from "./recordInput";
import { validDay } from "./reminderTime";
import { syncReminder } from "./push";
import { placeTask } from "./taskPlacement";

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
  args: { calendar: v.optional(v.id("calendars")), key: v.string(), kind: v.union(v.literal("task"), v.literal("category"), v.literal("journal"), v.literal("settings")), patch: v.any(), bookmark: v.optional(v.object({ op: v.union(v.literal("save"), v.literal("clear"), v.literal("resume")), expected: v.number(), text: v.optional(v.string()) })), remove: v.optional(v.boolean()), toggle: v.optional(v.union(v.literal("done"), v.literal("skip"))), date: v.optional(v.string()) },
  handler: async (ctx, { calendar, key, kind, patch, bookmark, remove, toggle, date }) => {
    const owner = await scope(ctx, calendar);
    if (calendar && kind !== "task" && kind !== "category") throw new Error("일정과 카테고리만 공유할 수 있습니다.");
    if (!key || key.length > 100) throw new Error("잘못된 항목 번호입니다.");
    validatePatch(kind, patch);
    if (toggle && (kind !== "task" || !date || (!validDay(date) && !(toggle === "done" && date === "someday")))) {
      throw new Error("완료 또는 제외 날짜가 올바르지 않습니다.");
    }
    const row = await ctx.db.query("records").withIndex("by_owner_key", q => q.eq("owner", owner).eq("key", key)).unique();
    if (row && row.kind !== kind) throw new Error("잘못된 항목 유형입니다.");
    if (bookmark && (calendar || kind !== "task" || !row || remove || toggle || Object.keys(patch).length)) throw new Error("개인 일정의 책갈피만 변경할 수 있어요.");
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
    if (kind === "task" && !calendar) updateProgress(data, bookmark, toggle === "done");
    let id: Id<"records">;
    if (row) {
      await ctx.db.patch(row._id, { data });
      id = row._id;
    } else id = await ctx.db.insert("records", { owner, key, kind, data });
    if (kind === "task" && !calendar && !bookmark) await syncReminder(ctx, id);
  },
});
export const reorderDay = mutation({
  args: { calendar: v.optional(v.id("calendars")), date: v.string(), keys: v.array(v.string()) },
  handler: async (ctx, { calendar, date, keys }) => {
    const owner = await scope(ctx, calendar);
    if (!validDay(date) || keys.length > 1000 || new Set(keys).size !== keys.length || keys.some(key => !key || key.length > 100))
      throw new Error("순서를 확인해 주세요.");
    const key = "day-order:" + date;
    const row = await ctx.db.query("records").withIndex("by_owner_key", q => q.eq("owner", owner).eq("key", key)).unique();
    if (row && row.kind !== "dayOrder") throw new Error("저장된 순서를 확인해 주세요.");
    if (row) await ctx.db.patch(row._id, { data: { keys } });
    else await ctx.db.insert("records", { owner, key, kind: "dayOrder", data: { keys } });
  },
});

export const place = mutation({
  args: { calendar: v.optional(v.id("calendars")), key: v.string(), newKey: v.string(), from: v.string(), to: v.string(), mode: v.union(v.literal("move"), v.literal("copy")) },
  handler: async (ctx, { calendar, key, newKey, from, to, mode }) => {
    const owner = await scope(ctx, calendar);
    if (!validDay(from) || !validDay(to) || key.length > 100 || !/^[a-f0-9-]{36}$/.test(newKey)) throw new Error("일정이나 날짜를 확인해 주세요.");
    const find = (value: string) => ctx.db.query("records").withIndex("by_owner_key", q => q.eq("owner", owner).eq("key", value)).unique();
    const row = await find(key);
    if (!row || row.kind !== "task") throw new Error("일정을 찾을 수 없어요.");
    const { placed, replace, source } = placeTask(row.data, from, to, mode);
    if (source || replace) {
      await ctx.db.patch(row._id, { data: source ?? { ...row.data, ...placed } });
      if (!calendar) await syncReminder(ctx, row._id);
    }
    if (!replace) {
      if (await find(newKey)) throw new Error("새 일정 번호가 중복되었습니다.");
      const id = await ctx.db.insert("records", { owner, key: newKey, kind: "task", data: placed });
      if (!calendar) await syncReminder(ctx, id);
    }
  },
});
