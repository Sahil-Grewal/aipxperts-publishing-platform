import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // MongoMemoryReplSet may download a mongod binary on first run.
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
