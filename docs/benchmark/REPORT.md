# oxipng-ts benchmark

Generated: 2026-12-13T14:31:47.012Z

- Rust: **oxipng 10.2.1** (`oxipng`, startup ≈ 7.6 ms)
- Node: **oxipng-ts 0.1.1** (`/usr/local/bin/node /Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/js/cli.js`, startup ≈ 51.8 ms)
- Porffor: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-porffor`, startup ≈ 5.1 ms; compiler alpha 27 (09fd45a 2026-11-28), mode: native (AOT JS/TS -> C -> cc))
- ScriptC: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-scriptc`, startup ≈ 4.3 ms; compiler 0.5.2, mode: static (LLVM, no JavaScript engine))
- tsn: **oxipng-ts 0.1.1** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-tsn`, startup ≈ 6.2 ms; compiler tsn 0.1.0, mode: native (AOT TypeScript -> C -> clang))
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
| Anime.png | 643.2 ms | 860.7 ms | 3005.4 ms | 1086.5 ms | 2552.8 ms | 1.34× | 3.49× | 1.26× | 2.97× |
| Game.png | 987.6 ms | 1242.6 ms | 4656.9 ms | 1644.1 ms | 4086.2 ms | 1.26× | 3.75× | 1.32× | 3.29× |
| Icon0.png | 762.6 ms | 1039.2 ms | 4779.0 ms | 1797.7 ms | 3947.9 ms | 1.36× | 4.60× | 1.73× | 3.80× |
| Icon1.png | 646.7 ms | 1196.7 ms | 4174.7 ms | 1375.8 ms | 3487.7 ms | 1.85× | 3.49× | 1.15× | 2.91× |
| Icon2.png | 866.1 ms | 1111.6 ms | 4698.9 ms | 1727.1 ms | 4004.9 ms | 1.28× | 4.23× | 1.55× | 3.60× |
| Web.png | 959.2 ms | 1660.9 ms | 8092.6 ms | 2369.3 ms | 9049.0 ms | 1.73× | 4.87× | 1.43× | 5.45× |
| icon-samll.png | 17.2 ms | 86.2 ms | 59.6 ms | 24.6 ms | 54.3 ms | 5.00× | 0.69× | 0.29× | 0.63× |
| icon-small2.png | 143.7 ms | 294.3 ms | 961.4 ms | 297.0 ms | 933.0 ms | 2.05× | 3.27× | 1.01× | 3.17× |
| **Total** | 5026.3 ms | 7492.4 ms | 30428.5 ms | 10322.0 ms | 28115.7 ms | 1.49× | 4.06× | 1.38× | 3.75× |

## Summary

- **Output size:** Node output is 103.66% of Rust (+175034 bytes).
- **Porffor parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Porffor time:** 30428.5 ms, **4.06×** Node and **6.05×** Rust.
- **ScriptC parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **ScriptC time:** 10322.0 ms, **1.38×** Node and **2.05×** Rust.
- **tsn parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **tsn time:** 28115.7 ms, **3.75×** Node and **5.59×** Rust.

## Caveats

- All TypeScript targets execute the same built-in DEFLATE core synchronously on one thread. Rust uses libdeflate and its default thread count; this benchmark does not force `--threads 1`.
- Each file starts a fresh process. Startup is reported separately and is not subtracted from file times.
- All tools receive the same preset without `--force`; inputs that cannot be improved are written unchanged.
- Only available native builds are measured. Missing builds are omitted, and explicitly configured binaries must run successfully.
- Compiler version and mode come from adjacent `.build.json` files when available; external binaries without metadata are reported as unknown.
