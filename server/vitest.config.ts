import { defineConfig } from "vitest/config";

const url = process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5433/nexusai_test";
// The suite empties every table, so refuse anything that is not clearly a test database
if (!/test/i.test(new URL(url).pathname)) throw new Error("TEST_DATABASE_URL must point to a database with 'test' in its name");
process.env.DATABASE_URL = url;

export default defineConfig({
  test: {
    env: { DATABASE_URL: url, NODE_ENV: "test", CLIENT_ORIGIN: "http://localhost:5173", OPENAI_API_KEY: (process.env.RUN_LIVE_AI && process.env.OPENAI_API_KEY) || "" },
    globalSetup: "./tests/global-setup.ts",
    fileParallelism: false,
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
