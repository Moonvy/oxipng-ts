# oxipng-ts benchmark

Generated: 2026-12-14T03:59:54.043Z

- Rust: **oxipng 10.2.1** (`oxipng`, startup ≈ 5.2 ms)
- Node: **oxipng-ts 0.1.1** (`/usr/local/bin/node /Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/js/cli.js`, startup ≈ 46.1 ms)
- Porffor: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-porffor`, startup ≈ 4.0 ms; compiler alpha 27 (09fd45a 2026-11-28), mode: native (AOT JS/TS -> C -> cc))
- ScriptC: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-scriptc`, startup ≈ 3.8 ms; compiler 0.5.2, mode: static (LLVM, no JavaScript engine))
- tsn: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-tsn`, startup ≈ 5.4 ms; compiler tsn 0.3.2, mode: native (AOT TypeScript -> C -> clang))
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
| Anime.png | 688.0 ms | 1060.6 ms | 3526.1 ms | 1394.9 ms | 826.7 ms | 1.54× | 3.32× | 1.32× | 0.78× |
| Game.png | 986.9 ms | 1420.2 ms | 5658.4 ms | 2120.7 ms | 1347.3 ms | 1.44× | 3.98× | 1.49× | 0.95× |
| Icon0.png | 883.3 ms | 1271.5 ms | 5336.8 ms | 1774.6 ms | 1204.9 ms | 1.44× | 4.20× | 1.40× | 0.95× |
| Icon1.png | 806.1 ms | 1139.8 ms | 4892.5 ms | 1625.9 ms | 936.8 ms | 1.41× | 4.29× | 1.43× | 0.82× |
| Icon2.png | 1000.3 ms | 1287.7 ms | 5239.9 ms | 1951.6 ms | 1064.0 ms | 1.29× | 4.07× | 1.52× | 0.83× |
| Web.png | 1071.4 ms | 1929.4 ms | 9136.4 ms | 2646.4 ms | 1925.1 ms | 1.80× | 4.74× | 1.37× | 1.00× |
| icon-samll.png | 17.6 ms | 106.4 ms | 64.8 ms | 25.4 ms | 22.8 ms | 6.04× | 0.61× | 0.24× | 0.21× |
| icon-small2.png | 154.0 ms | 347.5 ms | 1053.0 ms | 340.5 ms | 204.9 ms | 2.26× | 3.03× | 0.98× | 0.59× |
| **Total** | 5607.6 ms | 8563.0 ms | 34907.9 ms | 11880.0 ms | 7532.6 ms | 1.53× | 4.08× | 1.39× | 0.88× |

## Summary

- **Output size:** Node output is 103.66% of Rust (+175034 bytes).
- **Porffor parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Porffor time:** 34907.9 ms, **4.08×** Node and **6.23×** Rust.
- **ScriptC parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **ScriptC time:** 11880.0 ms, **1.39×** Node and **2.12×** Rust.
- **tsn parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **tsn time:** 7532.6 ms, **0.88×** Node and **1.34×** Rust.

## Caveats

- All TypeScript targets execute the same built-in DEFLATE core synchronously on one thread. Rust uses libdeflate and its default thread count; this benchmark does not force `--threads 1`.
- Each file starts a fresh process. Startup is reported separately and is not subtracted from file times.
- All tools receive the same preset without `--force`; inputs that cannot be improved are written unchanged.
- Only available native builds are measured. Missing builds are omitted, and explicitly configured binaries must run successfully.
- Compiler version and mode come from adjacent `.build.json` files when available; external binaries without metadata are reported as unknown.
