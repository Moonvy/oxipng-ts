# oxipng-ts benchmark

Generated: 2026-12-14T08:54:50.360Z

- Rust: **oxipng 10.2.1** (`oxipng`, startup ≈ 4.7 ms)
- Node: **oxipng-ts 0.1.1** (`/usr/local/bin/node /Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/js/cli.js`, startup ≈ 39.9 ms)
- Porffor: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-porffor`, startup ≈ 4.7 ms; compiler alpha 27 (09fd45a 2026-11-28), mode: native (AOT JS/TS -> C -> cc))
- ScriptC: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-scriptc`, startup ≈ 3.4 ms; compiler 0.5.2, mode: static (LLVM, no JavaScript engine))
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
| Anime.png | 606.6 ms | 806.5 ms | 3184.4 ms | 992.9 ms | 706.1 ms | 1.33× | 3.95× | 1.23× | 0.88× |
| Game.png | 882.5 ms | 1167.3 ms | 4241.0 ms | 1513.8 ms | 1061.5 ms | 1.32× | 3.63× | 1.30× | 0.91× |
| Icon0.png | 769.6 ms | 1057.8 ms | 4211.7 ms | 1491.1 ms | 865.6 ms | 1.37× | 3.98× | 1.41× | 0.82× |
| Icon1.png | 658.5 ms | 999.2 ms | 3888.9 ms | 1283.7 ms | 786.4 ms | 1.52× | 3.89× | 1.28× | 0.79× |
| Icon2.png | 878.0 ms | 1277.7 ms | 4416.1 ms | 1604.8 ms | 933.3 ms | 1.46× | 3.46× | 1.26× | 0.73× |
| Web.png | 981.1 ms | 1720.1 ms | 7747.7 ms | 2270.0 ms | 1579.0 ms | 1.75× | 4.50× | 1.32× | 0.92× |
| icon-samll.png | 15.7 ms | 84.3 ms | 56.7 ms | 20.0 ms | 17.4 ms | 5.36× | 0.67× | 0.24× | 0.21× |
| icon-small2.png | 131.1 ms | 289.7 ms | 867.9 ms | 284.0 ms | 170.0 ms | 2.21× | 3.00× | 0.98× | 0.59× |
| **Total** | 4923.0 ms | 7402.8 ms | 28614.6 ms | 9460.3 ms | 6119.2 ms | 1.50× | 3.87× | 1.28× | 0.83× |

## Summary

- **Output size:** Node output is 103.66% of Rust (+175034 bytes).
- **Porffor parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Porffor time:** 28614.6 ms, **3.87×** Node and **5.81×** Rust.
- **ScriptC parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **ScriptC time:** 9460.3 ms, **1.28×** Node and **1.92×** Rust.
- **tsn parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **tsn time:** 6119.2 ms, **0.83×** Node and **1.24×** Rust.

## Caveats

- All TypeScript targets execute the same built-in DEFLATE core synchronously on one thread. Rust uses libdeflate and its default thread count; this benchmark does not force `--threads 1`.
- Each file starts a fresh process. Startup is reported separately and is not subtracted from file times.
- All tools receive the same preset without `--force`; inputs that cannot be improved are written unchanged.
- Only available native builds are measured. Missing builds are omitted, and explicitly configured binaries must run successfully.
- Compiler version and mode come from adjacent `.build.json` files when available; external binaries without metadata are reported as unknown.
