import { defineConfig } from "vitest/config";

export default defineConfig({
  define: { __VERSION__: JSON.stringify("test") },
  test: {
    environment: "happy-dom",
    include: ["test/**/*.test.ts"],
    benchmark: {
      include: ["bench/**/*.bench.ts"],
      suppressExportGetterWarnings: true,
    },
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["src/tools/bin.ts"],
      reporter: ["text-summary", ["text", { file: "coverage.txt" }]],
    },
  },
});
