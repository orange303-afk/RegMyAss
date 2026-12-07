/**
 * Build-time flag injected by scripts/build.ts and vitest.config.ts.
 * true in the local test build, false in the release build.
 */
declare const __TEST_HOOKS__: boolean;
