import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@peek/shared-types": path.resolve(
        import.meta.dirname,
        "../shared/types"
      ),
    },
  },
  test: {
    globals: true,
    environment: "node",
    // Session tokens need a secret; jwtSecret.test.ts deletes it per test
    env: {
      JWT_SECRET: "vitest-only-secret-0123456789abcdef0123456789",
    },
    include: ["**/*.{test,spec}.{js,ts}"],
    exclude: [
      "node_modules",
      "dist",
      "prisma/migrations",
      "**/*.integration.test.ts",
      "integration/**",
    ],
    // Run test files sequentially to avoid database isolation issues
    // Tests using the real database (not mocks) can conflict when run in parallel
    fileParallelism: false,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json"],
      // Counts files no test loads too; without it Vitest leaves them out
      include: ["**/*.ts"],
      exclude: [
        "node_modules/**",
        "dist/**",
        "coverage/**",
        "tests/**",
        "prisma/migrations/**",
        "**/*.config.ts",
        "**/*.spec.{js,ts}",
        "**/*.test.{js,ts}",
        "**/*.integration.test.ts",
        "integration/**",
        "index.ts",
      ],
      thresholds: {
        statements: 91,
        branches: 85,
        functions: 92,
        lines: 92,
      },
    },
  },
});
