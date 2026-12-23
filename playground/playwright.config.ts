import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env["PLAYGROUND_PORT"] ?? 4273);

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "line",
  use: { baseURL: `http://127.0.0.1:${String(port)}/`, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
  webServer: {
    command: `pnpm exec vite preview --host 127.0.0.1 --strictPort --port ${String(port)}`,
    port,
    reuseExistingServer: false,
  },
});
