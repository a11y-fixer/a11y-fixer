import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // The sensor `observer*.ts` files are thin Puppeteer glue (page.evaluate,
      // launch, Tab loops, settle timing) that needs a real browser; each one's
      // decision logic lives in its `*-observe-logic.ts` and is unit-tested there.
      exclude: ['src/**/*.test.ts', 'src/**/index.ts', 'src/sensor/observer*.ts', 'src/pdf/test-fixtures.ts', '**/vitest.config.ts'],
      reporter: ['text', 'html'],
      // Branches sit lower by design: the uncovered ones are defensive type
      // guards and input-default fallbacks, not untested logic.
      thresholds: { lines: 90, functions: 90, branches: 70, statements: 90 },
    },
  },
});
