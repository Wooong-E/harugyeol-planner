"use node";
import { sendNotification } from "web-push";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { validPushEndpoint } from "./pushValidation";

export const send = internalAction({
  args: { owner: v.id("users"), only: v.optional(v.id("pushDevices")), record: v.optional(v.id("records")), date: v.optional(v.string()), at: v.optional(v.number()), summary: v.optional(v.boolean()), tag: v.string() },
  handler: async (ctx, { tag, ...scope }) => {
    const publicKey = process.env.PUSH_PUBLIC_KEY;
    const privateKey = process.env.PUSH_PRIVATE_KEY;
    if (!publicKey || !privateKey) return;
    const { devices, title, count } = await ctx.runQuery(internal.push.delivery, scope);
    const payload = JSON.stringify({ tag, date: scope.date, title, count, test: !!scope.only });
    await Promise.all(devices.map(async device => {
      if (!validPushEndpoint(device.endpoint)) return;
      try {
        await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload, {
          vapidDetails: { subject: process.env.PUSH_SUBJECT ?? "https://harugyeol-planner-three.vercel.app", publicKey, privateKey },
          TTL: 300,
          timeout: 8_000,
        });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await ctx.runMutation(internal.push.expire, { id: device._id });
        else console.warn("Push provider request failed", typeof status === "number" ? status : "transport");
      }
    }));
  },
});