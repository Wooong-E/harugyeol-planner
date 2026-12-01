import { defineSchema, defineTable } from "convex/server";

import { v } from "convex/values";

export default defineSchema({
  users: defineTable({}),
  pushDevices: defineTable({
    owner: v.id("users"), endpoint: v.string(), p256dh: v.string(), auth: v.string(), lastTest: v.optional(v.number()),
  }).index("by_owner", ["owner"]).index("by_endpoint", ["endpoint"]),
  pushJobs: defineTable({
    record: v.id("records"), at: v.number(), date: v.string(), scheduled: v.optional(v.id("_scheduled_functions")),
  }).index("by_record", ["record"]),
  calendars: defineTable({ name: v.string(), owner: v.string(), invite: v.optional(v.string()) }).index("by_invite", ["invite"]),
  calendarMembers: defineTable({ calendar: v.id("calendars"), member: v.string() }).index("by_member", ["member"]).index("by_calendar_member", ["calendar", "member"]),
  records: defineTable({ owner: v.string(), key: v.string(), kind: v.string(), data: v.any() })
    .index("by_owner_key", ["owner", "key"]).index("by_owner_kind", ["owner", "kind"]),
});