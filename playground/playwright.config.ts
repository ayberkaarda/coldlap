import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env["PLAYGROUND_PORT"] ?? 4273);

const serve = (at: number, options = "") => ({
  command: `pnpm exec vite preview --host 127.0.0.1 --strictPort --port ${String(at)}${options}`,
  port: at,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "line",
  // The page paints without a graphics card here, and the driving takes its real time.
  timeout: 60_000,
  use: { baseURL: `http://127.0.0.1:${String(port)}/`, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
  webServer: [serve(port), serve(port + 1, " --config vite.parity.config.ts")],
});
