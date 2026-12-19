# oxipng-ts

A lossless PNG/APNG optimizer ported from Rust
[oxipng](https://github.com/oxipng/oxipng) to pure TypeScript. Runs in browsers
and Node.js, with a CLI and optional AOT native builds using
[tsn](https://tsn.build/), [ScriptC](https://scriptc.dev/),
[Porffor](https://porffor.dev/), [Perry](https://www.perryts.com/), and
[Bun AOT](https://bun.sh/) (`bun build --compile --aot`, Bun 1.5+).

The compression core has zero runtime dependencies, no WASM, and no native
addons.

## Install

```sh
npm install oxipng-ts
```

## Library

```ts
import { oxipng, oxipngSync, Options } from 'oxipng-ts';

const input: Uint8Array = /* PNG bytes */;
const options = Options.fromPreset(3);
const output = await oxipng(input, options);
const syncOutput = oxipngSync(input, options);
```

Both APIs return PNG bytes and keep the original input when no improvement is
possible. Presets range from `0` (fastest) to `6` (`Options.maxCompression()`).
Preset `2` balances speed and ratio via adaptive filter scoring and match
search.

`Options` controls filtering, color/bit-depth/palette reductions, interlacing,
chunk stripping, DEFLATE settings, timeouts, and decompressed size limits.
`RawImage.createOptimizedPng()` accepts raw pixel data directly.

For file I/O in Node.js:

```ts
import { optimize, inFileFromPath, Options } from 'oxipng-ts/node';

const [inputSize, outputSize] = optimize(
  inFileFromPath('input.png'),
  { kind: 'path', path: 'output.png', preserveAttrs: false },
  Options.fromPreset(3),
);
```

## CLI

```sh
npx oxipng-ts -o 3 image.png
npx oxipng-ts --strip safe --out output.png input.png
cat input.png | npx oxipng-ts - > output.png
npx oxipng-ts --help
```

Supports recursive directories, stdin/stdout, JSON output, metadata
preservation, and compression controls (runs single-threaded in pure
TypeScript).

## Benchmark

8 sample PNGs (`6.71 MB` total), preset `-o 2`, Apple M3 Pro (`darwin/arm64`),
Node `v26.15.1`, fresh process per file including startup and I/O. All
TypeScript targets produce **byte-identical** outputs (`4,954,985 B`, `+3.66%`
vs Rust `libdeflate`).

| Target | Version | Startup | Total time | vs Node |
| --- | --- | ---: | ---: | ---: |
| Rust `oxipng` | `10.2.1` | `6.3 ms` | `5,442.4 ms` | `0.66×` |
| **tsn** | `0.5.3` | `5.5 ms` | `5,894.4 ms` | `0.72×` |
| Node.js | `v26.15.1` | `48.2 ms` | `8,197.0 ms` | `1.00×` |
| Bun AOT | `1.5.0` | `15.2 ms` | `8,900.5 ms` | `1.09×` |
| ScriptC | `0.6.0` | `4.0 ms` | `12,232.4 ms` | `1.49×` |
| Porffor | `alpha 28` | `4.8 ms` | `31,060.6 ms` | `3.79×` |

> Rust `oxipng` uses C `libdeflate` with multi-threading enabled; all
> TypeScript targets run the built-in DEFLATE engine synchronously on one
> thread. Full per-file breakdown: [benchmark/REPORT.md](benchmark/REPORT.md).

### Running benchmarks

```sh
# CLI benchmark: Rust oxipng vs Node & built native targets
npm run benchmark

# UPNG.js comparison (-o 0 through -o 3)
npm run benchmark:upng -- --runs 5

# Runtime comparison: Rust (1 thread) vs Node, Bun, and Deno
npm run benchmark:runtime -- --levels 0,1,2,3,4,5,6

# Rust WASM comparison (build WASM first)
npm run build:wasm
npm run benchmark:wasm
```

`npm run benchmark` automatically discovers built binaries in `dist/bin` and
compares them against Rust `oxipng` (`brew install oxipng`, or override via
`OXIPNG_BIN`). See [benchmark/README.md](benchmark/README.md),
[benchmark/UPNG-REPORT.md](benchmark/UPNG-REPORT.md), and
[benchmark/PERFORMANCE.md](benchmark/PERFORMANCE.md).

## Native CLI

Ahead-of-time (AOT) native builds compile the shared TypeScript core into
standalone executables with zero runtime dependencies. A C compiler (`cc` or
`CC=clang`) is required.

| Target | Prerequisite | Output |
| --- | --- | --- |
| [tsn](https://tsn.build/) | `tsn` `0.5.3` (`~/.local/bin/tsn` or PATH) | `dist/bin/oxipng-ts-tsn` |
| [ScriptC](https://scriptc.dev/) | Node.js 24+, `@scriptc/compiler@0.6.0` | `dist/bin/oxipng-ts-scriptc` |
| [Porffor](https://porffor.dev/) | [alpha 28](https://github.com/CanadaHonk/porffor/releases/tag/alpha-28), `porf` on PATH | `dist/bin/oxipng-ts-porffor` |
| [Perry](https://www.perryts.com/) | `bun add --global @perryts/perry` | `dist/bin/oxipng-perry` |
| [Bun AOT](https://bun.sh/) | Bun `1.5+` (`bun build --compile --aot`) | `dist/bin/oxipng-ts-bun` |

```sh
npm run build:bin                    # build all available targets
npm run build:bin -- tsn             # build a specific target
npm run build:bin -- porffor scriptc # build selected targets

./dist/bin/oxipng-ts-tsn -o 2 --out output.png input.png
npm run test:porffor
npm run test:scriptc
```

Compiler binaries outside `PATH` can be specified via `TSN_BIN`, `PORFFOR_BIN`,
`SCRIPTC_BIN`, `PERRY_BIN`, or `BUN_BIN`. Set `<TARGET>_KEEP_BUILD=1` to retain
intermediate build artifacts.

## Compression

The built-in TypeScript DEFLATE engine uses custom LZ77 and dynamic Huffman
coding:

- **Levels 7–9**: Hash-chain match finder (3–4 byte matches with 8-byte hash
  chains).
- **Levels 10–12**: 4-byte-prefix binary tree caching match alternatives,
  seeded Huffman cost modeling, and multi-pass optimal parsing.
- **Block splitting**: Guided by byte-distribution changes (capped at 65,535
  bytes per block).

Optimization remains lossless unless explicitly lossy options (such as
`--scale16`) are enabled.

> **Note**: Rust `oxipng` uses C `libdeflate`, so minor differences in output
> size or reduction decisions may occur. The `libdeflater` option configures
> matching compression levels without loading external libraries; `zopfli`
> currently maps to level 12.

## Development

Use Node.js 20+ for the library, or **Node.js 24+** to build the ScriptC
target. Node.js is the reference runtime: day-to-day development and `npm test`
only require Node. Native targets (`tsn`, ScriptC, Porffor, Perry, Bun AOT) and Rust
WASM checks are opt-in.

```sh
npm ci
npm run check                  # typecheck + Node tests
npm test                       # Node tests only
npm run test:watch             # Node tests in watch mode
npm run cli -- -o 2 input.png  # run CLI from source, no build
npm run build:ts               # ESM, CJS, d.ts, CLI → dist/js
npm run build:site             # static site → docs
```

Optional native checks (not part of `npm test`):

```sh
npm run build:bin              # native targets → dist/bin
npm run test:native            # built native/WASM test suites
```

### Browser demo

```sh
npm run build:ts
npm run build:site
npm run site                   # http://localhost:5199
```

The demo runs completely client-side (no images are uploaded) and includes an
interactive optimizer plus benchmark visualizations driven by
`benchmark/results.json`. The static site builds to `docs/` for GitHub Pages.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/index.ts`, `src/node.ts` | Universal and Node library APIs |
| `src/cli.ts`, `src/cli-main.ts` | Node entry and shared CLI |
| `src/png/`, `src/headers.ts`, `src/apng.ts` | PNG/APNG parsing and encoding |
| `src/optimize.ts`, `src/evaluate.ts` | Optimization and filter evaluation |
| `src/reduction/`, `src/filters/`, `src/deflate/` | Reductions, filters, DEFLATE core |
| `src/porffor/`, `src/scriptc/`, `src/perry/`, `scripts/` | Native adapters and build scripts |
| `test/`, `benchmark/`, `site/`, `docs/` | Tests, benchmarks, site source, GitHub Pages output |

## License

MIT. Ported from [oxipng](https://github.com/oxipng/oxipng), also MIT licensed.
