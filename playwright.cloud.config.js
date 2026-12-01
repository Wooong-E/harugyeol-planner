import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.cloud.js",
  use: { baseURL: process.env.PLANNER_TEST_URL || "http://127.0.0.1:4174" },
  webServer: process.env.PLANNER_TEST_URL ? undefined : { command: "npm run dev -- --host 127.0.0.1 --port 4174 --strictPort", url: "http://127.0.0.1:4174" },
});