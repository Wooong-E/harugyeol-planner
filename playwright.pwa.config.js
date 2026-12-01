import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.pwa.js",
  use: { baseURL: "http://127.0.0.1:4381" },
  webServer: { reuseExistingServer: true, command: "npx vite preview --host 127.0.0.1 --port 4381 --strictPort", url: "http://127.0.0.1:4381" },
});