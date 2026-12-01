import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

test("service worker displays a private push and uses only same-origin date links", async () => {
  const handlers = new Map();
  const shown = [];
  const locations = [];
  const origin = "https://planner.example";
  const client = {
    url: origin + "/",
    async navigate(url) { locations.push(url); return this; },
    async focus() { this.focused = true; },
  };
  runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), {
    URL,
    self: {
      location: { origin },
      addEventListener: (name, handler) => handlers.set(name, handler),
      registration: { showNotification: async (title, options) => shown.push({ title, ...options }) },
    },
    clients: { matchAll: async () => [client] },
  });
  let pending;
  const waitUntil = promise => { pending = promise; };
  handlers.get("push")({ data: { json: () => ({ tag: "test", date: "2026-12-20", title: "Private memo" }) }, waitUntil });
  await pending;
  assert.equal(shown[0].title, "하루결");
  assert.equal(shown[0].body, "예정된 할 일을 확인하세요.");
  assert.equal(shown[0].data.date, "2026-12-20");
  handlers.get("notificationclick")({ notification: { data: shown[0].data, close() {} }, waitUntil });
  await pending;
  assert.equal(locations[0], origin + "/?date=2026-12-20");
  assert.equal(client.focused, true);
  handlers.get("notificationclick")({ notification: { data: { date: "https://other.example/" }, close() {} }, waitUntil });
  await pending;
  assert.equal(locations[1], origin + "/");
});