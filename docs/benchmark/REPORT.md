# oxipng-ts benchmark

Generated: 2026-12-19T08:47:34.932Z

- Rust: **oxipng 10.2.1** (`oxipng`, startup ≈ 6.3 ms)
- Node: **oxipng-ts 0.2.0** (`/usr/local/bin/node /Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/js/cli.js`, startup ≈ 48.2 ms)
- Porffor: **oxipng-ts 0.2.0** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-porffor`, startup ≈ 4.8 ms; compiler alpha 28 (728a70c 2026-12-16), mode: native (AOT JS/TS -> C -> cc))
- ScriptC: **oxipng-ts 0.2.0** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-scriptc`, startup ≈ 4.0 ms; compiler 0.6.0, mode: static (LLVM, no JavaScript engine))
- tsn: **oxipng-ts 0.2.0** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-tsn`, startup ≈ 5.5 ms; compiler tsn 0.5.3, mode: native (AOT TypeScript -> C -> clang))
- Bun AOT: **oxipng-ts 0.2.0** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-bun`, startup ≈ 15.2 ms; compiler 1.5.0, mode: AOT (bun build --compile --aot, embedded Bun runtime))
- Host: darwin/arm64, Apple M3 Pro, Node v26.15.1
- Options: `-o 2` applied identically to all 6 tools
- Timing: 3 fresh processes per image, no warmup; discard the fastest run and average the remaining 2, with startup included
- Startup: best of 3 fresh processes compressing the 1×1 PNG at `test/files/fully_optimized.png`; no warmup
- Native builds: automatically discovered in `dist/bin`; explicit binary environment overrides take precedence
- Input directory: `benchmark/sample` (8 files)

## Output size

| File | Input (B) | Rust (B) | Node (B) | Porffor (B) | ScriptC (B) | tsn (B) | Bun AOT (B) | TS − Rust (B) | All TS bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Anime.png | 1220437 | 808313 | 833135 | 833135 | 833135 | 833135 | 833135 | +24822 (3.07%) | identical |
| Game.png | 1666457 | 1383200 | 1427779 | 1427779 | 1427779 | 1427779 | 1427779 | +44579 (3.22%) | identical |
| Icon0.png | 811487 | 559103 | 580339 | 580339 | 580339 | 580339 | 580339 | +21236 (3.80%) | identical |
| Icon1.png | 757550 | 551303 | 572382 | 572382 | 572382 | 572382 | 572382 | +21079 (3.82%) | identical |
| Icon2.png | 827230 | 554704 | 579562 | 579562 | 579562 | 579562 | 579562 | +24858 (4.48%) | identical |
| Web.png | 1337550 | 878403 | 913112 | 913112 | 913112 | 913112 | 913112 | +34709 (3.95%) | identical |
| icon-samll.png | 8563 | 6098 | 6376 | 6376 | 6376 | 6376 | 6376 | +278 (4.56%) | identical |
| icon-small2.png | 78637 | 38827 | 42300 | 42300 | 42300 | 42300 | 42300 | +3473 (8.94%) | identical |
| **Total** | 6707911 | 4779951 | 4954985 | 4954985 | 4954985 | 4954985 | 4954985 | +175034 (3.66%) | identical |

## CLI time

Ratios compare summed elapsed time across all images; lower is faster.

| File | Rust | Node | Porffor | ScriptC | tsn | Bun AOT | Node / Rust | Porffor / Node | ScriptC / Node | tsn / Node | Bun AOT / Node |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Anime.png | 817.5 ms | 926.4 ms | 2958.7 ms | 1094.7 ms | 684.1 ms | 978.8 ms | 1.13× | 3.19× | 1.18× | 0.74× | 1.06× |
| Game.png | 1007.9 ms | 1218.7 ms | 5901.8 ms | 3351.2 ms | 1147.8 ms | 1696.2 ms | 1.21× | 4.84× | 2.75× | 0.94× | 1.39× |
| Icon0.png | 812.3 ms | 1546.9 ms | 4736.6 ms | 1607.9 ms | 772.0 ms | 1289.6 ms | 1.90× | 3.06× | 1.04× | 0.50× | 0.83× |
| Icon1.png | 677.3 ms | 1010.3 ms | 3758.1 ms | 1337.7 ms | 748.9 ms | 1149.7 ms | 1.49× | 3.72× | 1.32× | 0.74× | 1.14× |
| Icon2.png | 917.9 ms | 1229.9 ms | 4726.5 ms | 1933.2 ms | 906.9 ms | 1480.2 ms | 1.34× | 3.84× | 1.57× | 0.74× | 1.20× |
| Web.png | 1048.9 ms | 1845.5 ms | 8061.6 ms | 2590.1 ms | 1462.7 ms | 2040.4 ms | 1.76× | 4.37× | 1.40× | 0.79× | 1.11× |
| icon-samll.png | 18.0 ms | 91.2 ms | 58.7 ms | 21.0 ms | 17.1 ms | 25.9 ms | 5.06× | 0.64× | 0.23× | 0.19× | 0.28× |
| icon-small2.png | 142.6 ms | 328.3 ms | 858.7 ms | 296.6 ms | 154.8 ms | 239.6 ms | 2.30× | 2.62× | 0.90× | 0.47× | 0.73× |
| **Total** | 5442.4 ms | 8197.0 ms | 31060.6 ms | 12232.4 ms | 5894.4 ms | 8900.5 ms | 1.51× | 3.79× | 1.49× | 0.72× | 1.09× |

## Summary

- **Output size:** Node output is 103.66% of Rust (+175034 bytes).
- **Porffor parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Porffor time:** 31060.6 ms, **3.79×** Node and **5.71×** Rust.
- **ScriptC parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **ScriptC time:** 12232.4 ms, **1.49×** Node and **2.25×** Rust.
- **tsn parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **tsn time:** 5894.4 ms, **0.72×** Node and **1.08×** Rust.
- **Bun AOT parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Bun AOT time:** 8900.5 ms, **1.09×** Node and **1.64×** Rust.

## Caveats

- All TypeScript targets execute the same built-in DEFLATE core synchronously on one thread. Rust uses libdeflate and its default thread count; this benchmark does not force `--threads 1`.
- Each file starts a fresh process. Startup is reported separately and is not subtracted from file times.
- All tools receive the same preset without `--force`; inputs that cannot be improved are written unchanged.
- Only available native builds are measured. Missing builds are omitted, and explicitly configured binaries must run successfully.
- Compiler version and mode come from adjacent `.build.json` files when available; external binaries without metadata are reported as unknown.
