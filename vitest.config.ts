import path from "node:path";
import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";

export default defineConfig({
  resolve: { alias: { "@": path.resolve("."), "server-only": path.resolve("tests/empty.ts") } },
  test: { env: loadEnv("test", process.cwd(), ""), testTimeout: 20000, hookTimeout: 30000 },
});
