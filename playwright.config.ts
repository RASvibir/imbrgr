import { defineConfig, devices } from "@playwright/test";
import { assertLocalDatabaseUrls } from "./src/lib/e2e-db-guard";

assertLocalDatabaseUrls([process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED], "playwright config");

// Dedicated port, never reused: a dev server already on :3000 may hold production credentials.
const E2E_ORIGIN = "http://127.0.0.1:3100";

if (process.env.PLAYWRIGHT_BASE_URL) {
  throw new Error("playwright config: PLAYWRIGHT_BASE_URL is not supported; e2e only runs against its own local server.");
}

export default defineConfig({
  globalSetup: "./e2e/global-setup.ts",
  testDir: "e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 120_000,
  reporter: "list",
  use: {
    baseURL: E2E_ORIGIN,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run start -- -p 3100",
    url: E2E_ORIGIN,
    reuseExistingServer: false,
    env: {
      AI_MOCK: "true",
      UPLOAD_RATE_LIMIT_PER_HOUR: "10000",
      AI_RATE_LIMIT_PER_HOUR: "10000",
      AUTH_SECRET: "e2e-test-secret",
      DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://imbrgr:imbrgr@localhost:5432/imbrgr?schema=public",
      DATABASE_URL_UNPOOLED: process.env.DATABASE_URL_UNPOOLED ?? "postgresql://imbrgr:imbrgr@localhost:5432/imbrgr?schema=public",
      NEXT_PUBLIC_SITE_URL: E2E_ORIGIN,
      BLOB_READ_WRITE_TOKEN: "",
      SUPERADMIN_USERNAMES: "e2eadmin,vibir",
      STORAGE_DRIVER: "local",
      PIXABAY_API_KEY: "",
      PEXELS_API_KEY: "",
    },
  },
});
