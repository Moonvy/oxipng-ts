# Development workflow

- Node.js is the reference runtime. Correctness and performance are judged on Node only.
- Normal loop: edit `src/` → `npm run check` (tsc + Node tests). Use `npm test -- <file>` to run one test file.
- Run the CLI from source with `npm run cli -- <args>`; no build needed.
- Speed checks: `npm run benchmark:core` (API timing) or `npm run benchmark:min` (Rust + Node CLI, needs `npm run build:ts`).
- Do NOT build or test Porffor, ScriptC, Perry or Rust WASM (`build:bin`, `test:native`, `test:porffor`,
  `test:scriptc`, `benchmark:wasm`, full `npm run benchmark`) unless explicitly asked.
