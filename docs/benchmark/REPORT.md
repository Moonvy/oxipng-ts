# oxipng-ts benchmark

Generated: 2026-12-14T04:08:49.441Z

- Rust: **oxipng 10.2.1** (`oxipng`, startup ≈ 5.5 ms)
- Node: **oxipng-ts 0.1.1** (`/usr/local/bin/node /Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/js/cli.js`, startup ≈ 40.7 ms)
- Porffor: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-porffor`, startup ≈ 3.7 ms; compiler alpha 27 (09fd45a 2026-11-28), mode: native (AOT JS/TS -> C -> cc))
- ScriptC: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-scriptc`, startup ≈ 2.8 ms; compiler 0.5.2, mode: static (LLVM, no JavaScript engine))
- tsn: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-tsn`, startup ≈ 4.6 ms; compiler tsn 0.3.2, mode: native (AOT TypeScript -> C -> clang))
- Host: darwin/arm64, Apple M3 Pro, Node v26.11.1
- Options: `-o 2` applied identically to all 5 tools
- Timing: 3 fresh processes per image, no warmup; discard the fastest run and average the remaining 2, with startup included
- Startup: best of 3 fresh processes compressing the 1×1 PNG at `test/files/fully_optimized.png`; no warmup
- Native builds: automatically discovered in `dist/bin`; explicit binary environment overrides take precedence
- Input directory: `benchmark/sample` (8 files)

## Output size

| File | Input (B) | Rust (B) | Node (B) | Porffor (B) | ScriptC (B) | tsn (B) | TS − Rust (B) | All TS bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Anime.png | 1220437 | 808313 | 833135 | 833135 | 833135 | 833135 | +24822 (3.07%) | identical |
| Game.png | 1666457 | 1383200 | 1427779 | 1427779 | 1427779 | 1427779 | +44579 (3.22%) | identical |
| Icon0.png | 811487 | 559103 | 580339 | 580339 | 580339 | 580339 | +21236 (3.80%) | identical |
| Icon1.png | 757550 | 551303 | 572382 | 572382 | 572382 | 572382 | +21079 (3.82%) | identical |
| Icon2.png | 827230 | 554704 | 579562 | 579562 | 579562 | 579562 | +24858 (4.48%) | identical |
| Web.png | 1337550 | 878403 | 913112 | 913112 | 913112 | 913112 | +34709 (3.95%) | identical |
| icon-samll.png | 8563 | 6098 | 6376 | 6376 | 6376 | 6376 | +278 (4.56%) | identical |
| icon-small2.png | 78637 | 38827 | 42300 | 42300 | 42300 | 42300 | +3473 (8.94%) | identical |
| **Total** | 6707911 | 4779951 | 4954985 | 4954985 | 4954985 | 4954985 | +175034 (3.66%) | identical |

## CLI time

Ratios compare summed elapsed time across all images; lower is faster.

| File | Rust | Node | Porffor | ScriptC | tsn | Node / Rust | Porffor / Node | ScriptC / Node | tsn / Node |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Anime.png | 598.6 ms | 832.8 ms | 2836.0 ms | 1112.8 ms | 742.3 ms | 1.39× | 3.41× | 1.34× | 0.89× |
| Game.png | 948.4 ms | 1192.8 ms | 4490.6 ms | 1719.3 ms | 1109.9 ms | 1.26× | 3.76× | 1.44× | 0.93× |
| Icon0.png | 841.2 ms | 1166.5 ms | 4526.5 ms | 1689.5 ms | 1060.5 ms | 1.39× | 3.88× | 1.45× | 0.91× |
| Icon1.png | 681.7 ms | 1007.1 ms | 4276.5 ms | 1419.2 ms | 815.9 ms | 1.48× | 4.25× | 1.41× | 0.81× |
| Icon2.png | 983.1 ms | 1741.6 ms | 4787.2 ms | 1709.6 ms | 948.3 ms | 1.77× | 2.75× | 0.98× | 0.54× |
| Web.png | 1002.1 ms | 1826.9 ms | 8060.9 ms | 2337.9 ms | 1601.5 ms | 1.82× | 4.41× | 1.28× | 0.88× |
| icon-samll.png | 16.1 ms | 79.8 ms | 56.8 ms | 19.6 ms | 16.7 ms | 4.95× | 0.71× | 0.25× | 0.21× |
| icon-small2.png | 136.3 ms | 294.2 ms | 884.2 ms | 290.6 ms | 174.0 ms | 2.16× | 3.01× | 0.99× | 0.59× |
| **Total** | 5207.5 ms | 8141.6 ms | 29918.7 ms | 10298.4 ms | 6469.2 ms | 1.56× | 3.67× | 1.26× | 0.79× |

## Summary

- **Output size:** Node output is 103.66% of Rust (+175034 bytes).
- **Porffor parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Porffor time:** 29918.7 ms, **3.67×** Node and **5.75×** Rust.
- **ScriptC parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **ScriptC time:** 10298.4 ms, **1.26×** Node and **1.98×** Rust.
- **tsn parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **tsn time:** 6469.2 ms, **0.79×** Node and **1.24×** Rust.

## Caveats

- All TypeScript targets execute the same built-in DEFLATE core synchronously on one thread. Rust uses libdeflate and its default thread count; this benchmark does not force `--threads 1`.
- Each file starts a fresh process. Startup is reported separately and is not subtracted from file times.
- All tools receive the same preset without `--force`; inputs that cannot be improved are written unchanged.
- Only available native builds are measured. Missing builds are omitted, and explicitly configured binaries must run successfully.
- Compiler version and mode come from adjacent `.build.json` files when available; external binaries without metadata are reported as unknown.
