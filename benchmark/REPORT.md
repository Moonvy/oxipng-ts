# oxipng-ts benchmark

Generated: 2026-11-11T02:17:10.748Z

- Rust: **oxipng 10.2.1** (`oxipng`, startup ≈ 5.3 ms)
- Node: **oxipng-ts 0.1.1** (`/usr/local/bin/node /Users/yarna/Project/Test/oxipng-ts/dist/js/cli.js`, startup ≈ 47.6 ms)
- Porffor: **oxipng-ts 0.1.0** (`/Users/yarna/Project/Test/oxipng-ts/dist/bin/oxipng-ts-porffor`, startup ≈ 4.1 ms; compiler unknown, mode: unknown (external binary))
- ScriptC: **oxipng-ts 0.1.0** (`/Users/yarna/Project/Test/oxipng-ts/dist/bin/oxipng-ts-scriptc`, startup ≈ 4.7 ms; compiler 0.2.8, mode: static (LLVM, no JavaScript engine))
- Host: darwin/arm64, Apple M3 Pro, Node v26.11.1
- Options: `-o 2` applied identically to all 4 tools
- Timing: 3 fresh processes per image, no warmup; discard the fastest run and average the remaining 2, with startup included
- Startup: best of 3 fresh processes compressing the 1×1 PNG at `test/files/fully_optimized.png`; no warmup
- Native builds: automatically discovered in `dist/bin`; explicit binary environment overrides take precedence
- Input directory: `benchmark/sample` (8 files)

## Output size

| File | Input (B) | Rust (B) | Node (B) | Porffor (B) | ScriptC (B) | TS − Rust (B) | All TS bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Anime.png | 1220437 | 808313 | 833135 | 833135 | 833135 | +24822 (3.07%) | identical |
| Game.png | 1666457 | 1383200 | 1427779 | 1427779 | 1427779 | +44579 (3.22%) | identical |
| Icon0.png | 811487 | 559103 | 580339 | 580339 | 580339 | +21236 (3.80%) | identical |
| Icon1.png | 757550 | 551303 | 572382 | 572382 | 572382 | +21079 (3.82%) | identical |
| Icon2.png | 827230 | 554704 | 579562 | 579562 | 579562 | +24858 (4.48%) | identical |
| Web.png | 1337550 | 878403 | 913112 | 913112 | 913112 | +34709 (3.95%) | identical |
| icon-samll.png | 8563 | 6098 | 6376 | 6376 | 6376 | +278 (4.56%) | identical |
| icon-small2.png | 78637 | 38827 | 42300 | 42300 | 42300 | +3473 (8.94%) | identical |
| **Total** | 6707911 | 4779951 | 4954985 | 4954985 | 4954985 | +175034 (3.66%) | identical |

## CLI time

Ratios compare summed elapsed time across all images; lower is faster.

| File | Rust | Node | Porffor | ScriptC | Node / Rust | Porffor / Node | ScriptC / Node |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Anime.png | 570.3 ms | 748.9 ms | 4906.0 ms | 3242.5 ms | 1.31× | 6.55× | 4.33× |
| Game.png | 866.8 ms | 1125.1 ms | 6774.0 ms | 4816.7 ms | 1.30× | 6.02× | 4.28× |
| Icon0.png | 758.5 ms | 1050.6 ms | 6632.7 ms | 4257.5 ms | 1.38× | 6.31× | 4.05× |
| Icon1.png | 645.9 ms | 946.3 ms | 5723.6 ms | 3904.2 ms | 1.47× | 6.05× | 4.13× |
| Icon2.png | 862.0 ms | 1114.6 ms | 7116.6 ms | 4424.1 ms | 1.29× | 6.38× | 3.97× |
| Web.png | 959.4 ms | 1696.6 ms | 11422.1 ms | 8395.8 ms | 1.77× | 6.73× | 4.95× |
| icon-samll.png | 22.5 ms | 78.8 ms | 74.8 ms | 57.5 ms | 3.51× | 0.95× | 0.73× |
| icon-small2.png | 128.2 ms | 285.0 ms | 1211.7 ms | 788.8 ms | 2.22× | 4.25× | 2.77× |
| **Total** | 4813.7 ms | 7045.8 ms | 43861.5 ms | 29887.0 ms | 1.46× | 6.23× | 4.24× |

## Summary

- **Output size:** Node output is 103.66% of Rust (+175034 bytes).
- **Porffor parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Porffor time:** 43861.5 ms, **6.23×** Node and **9.11×** Rust.
- **ScriptC parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **ScriptC time:** 29887.0 ms, **4.24×** Node and **6.21×** Rust.

## Caveats

- All TypeScript targets execute the same built-in DEFLATE core synchronously on one thread. Rust uses libdeflate and its default thread count; this benchmark does not force `--threads 1`.
- Each file starts a fresh process. Startup is reported separately and is not subtracted from file times.
- All tools receive the same preset without `--force`; inputs that cannot be improved are written unchanged.
- Only available native builds are measured. Missing builds are omitted, and explicitly configured binaries must run successfully.
- Compiler version and mode come from adjacent `.build.json` files when available; external binaries without metadata are reported as unknown.
