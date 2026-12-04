import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": here("./src"),
      // server-only throws outside Next's server build; tests run domain code directly.
      "server-only": here("./tests/stubs/server-only.ts"),
    },
  },
  test: {
        maxWorkers: 2,
        hookTimeout: 30000,
        testTimeout: 30000,
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: { TITOPOS_NO_BACKUPS: "1" },
  },
});
