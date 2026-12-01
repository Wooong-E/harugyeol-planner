import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthUserId(ctx);
    if (!user) throw new Error("로그인이 필요합니다.");
    const memberships = await ctx.db.query("calendarMembers").withIndex("by_member", q => q.eq("member", user)).collect();
    const calendars = await Promise.all(memberships.map(({ calendar }) => ctx.db.get(calendar)));
    return calendars.flatMap(row => row ? [{
      id: row._id, name: row.name,
      ...(row.owner === user && row.invite ? { invite: row.invite } : {}),
    }] : []);
  },
});

export const create = mutation({
  args: { name: v.string(), invite: v.string() },
  handler: async (ctx, { name, invite }) => {
    const user = await getAuthUserId(ctx);
    if (!user) throw new Error("로그인이 필요합니다.");
    if (!name.trim() || name.length > 50 || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(invite))
      throw new Error("이름이나 초대 코드가 올바르지 않습니다.");
    const clash = await ctx.db.query("calendars").withIndex("by_invite", q => q.eq("invite", invite)).unique();
    if (clash) throw new Error("초대 코드를 다시 생성해 주세요.");
    const calendar = await ctx.db.insert("calendars", { name: name.trim(), invite, owner: user });
    await ctx.db.insert("calendarMembers", { calendar, member: user });
    return calendar;
  },
});

export const join = mutation({
  args: { invite: v.string() },
  handler: async (ctx, { invite }) => {
    const user = await getAuthUserId(ctx);
    if (!user) throw new Error("로그인이 필요합니다.");
    if (!invite.trim()) throw new Error("초대 코드를 입력해 주세요.");
    const row = await ctx.db.query("calendars").withIndex("by_invite", q => q.eq("invite", invite.trim())).unique();
    if (!row) throw new Error("유효한 초대 코드가 아닙니다.");
    const member = user;
    const existing = await ctx.db.query("calendarMembers").withIndex("by_calendar_member", q => q.eq("calendar", row._id).eq("member", member)).unique();
    if (!existing) await ctx.db.insert("calendarMembers", { calendar: row._id, member });
    return row._id;
  },
});

export const closeInvites = mutation({
  args: { calendar: v.id("calendars") },
  handler: async (ctx, { calendar }) => {
    const user = await getAuthUserId(ctx);
    const row = await ctx.db.get(calendar);
    if (!user || row?.owner !== user) throw new Error("소유자만 초대를 종료할 수 있습니다.");
    await ctx.db.patch(calendar, { invite: undefined });
  },
});