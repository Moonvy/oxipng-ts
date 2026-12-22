import { defineConfig } from 'vitest/config';

// Node.js is the reference runtime. `npm test` runs only the `node` project.
// Porffor/ScriptC/tsn/Rust-WASM checks live in the opt-in `native` project
// (npm run test:native, test:porffor, test:scriptc).
const NATIVE_TESTS = [
  'test/porffor-*.test.{ts,js}',
  'test/scriptc-*.test.{ts,js}',
  'test/tsn-*.test.{ts,js}',
  'test/wasm.test.js',
];

export default defineConfig({
  test: {
    testTimeout: 60000,
    hookTimeout: 60000,
    pool: 'forks',
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['test/**/*.test.{ts,js}'],
          exclude: NATIVE_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: 'native',
          include: NATIVE_TESTS,
        },
      },
    ],
  },
});
