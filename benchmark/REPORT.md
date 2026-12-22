# oxipng-ts benchmark

Generated: 2026-12-22T06:23:12.779Z

- Rust: **oxipng 10.2.1** (`oxipng`, startup ≈ 4.9 ms)
- Node: **oxipng-ts 0.2.0** (`/usr/local/bin/node /Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/js/cli.js`, startup ≈ 46.6 ms)
- Porffor: **oxipng-ts 0.2.0** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-porffor`, startup ≈ 3.9 ms; compiler alpha 28 (728a70c 2026-12-16), mode: native (AOT JS/TS -> C -> cc))
- ScriptC: **oxipng-ts 0.2.0** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-scriptc`, startup ≈ 2.8 ms; compiler 0.6.0, mode: static (LLVM, no JavaScript engine))
- tsn: **oxipng-ts 0.2.0** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-tsn`, startup ≈ 4.6 ms; compiler tsn 0.5.3, mode: native (AOT TypeScript -> C -> clang))
- Bun AOT: **oxipng-ts 0.2.0** (`/Users/yarna/Project/MoonvyAll/packages/media/oxipng-ts/dist/bin/oxipng-ts-bun`, startup ≈ 11.8 ms; compiler 1.5.0, mode: AOT (bun build --compile --aot, embedded Bun runtime))
- Host: darwin/arm64, Apple M3 Pro, Node v26.15.1
- Options: `-o 2` applied identically to all 6 tools
- Timing: 3 fresh processes per image, no warmup; discard the fastest run and average the remaining 2, with startup included
- Startup: best of 3 fresh processes compressing the 1×1 PNG at `test/files/fully_optimized.png`; no warmup
- Native builds: automatically discovered in `dist/bin`; explicit binary environment overrides take precedence
- Input directory: `benchmark/sample` (8 files)

## Output size

| File | Input (B) | Rust (B) | Node (B) | Porffor (B) | ScriptC (B) | tsn (B) | Bun AOT (B) | TS − Rust (B) | All TS bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Anime.png | 1220437 | 808313 | 811145 | 811145 | 811145 | 811145 | 811145 | +2832 (0.35%) | identical |
| Game.png | 1666457 | 1383200 | 1392238 | 1392238 | 1392238 | 1392238 | 1392238 | +9038 (0.65%) | identical |
| Icon0.png | 811487 | 559103 | 543642 | 543642 | 543642 | 543642 | 543642 | -15461 (-2.77%) | identical |
| Icon1.png | 757550 | 551303 | 550194 | 550194 | 550194 | 550194 | 550194 | -1109 (-0.20%) | identical |
| Icon2.png | 827230 | 554704 | 540951 | 540951 | 540951 | 540951 | 540951 | -13753 (-2.48%) | identical |
| Web.png | 1337550 | 878403 | 889668 | 889668 | 889668 | 889668 | 889668 | +11265 (1.28%) | identical |
| icon-samll.png | 8563 | 6098 | 6239 | 6239 | 6239 | 6239 | 6239 | +141 (2.31%) | identical |
| icon-small2.png | 78637 | 38827 | 40376 | 40376 | 40376 | 40376 | 40376 | +1549 (3.99%) | identical |
| **Total** | 6707911 | 4779951 | 4774453 | 4774453 | 4774453 | 4774453 | 4774453 | -5498 (-0.12%) | identical |

## CLI time

Ratios compare summed elapsed time across all images; lower is faster.

| File | Rust | Node | Porffor | ScriptC | tsn | Bun AOT | Node / Rust | Porffor / Node | ScriptC / Node | tsn / Node | Bun AOT / Node |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Anime.png | 678.1 ms | 698.3 ms | 2382.9 ms | 835.6 ms | 450.9 ms | 854.8 ms | 1.03× | 3.41× | 1.20× | 0.65× | 1.22× |
| Game.png | 1019.3 ms | 925.6 ms | 3650.2 ms | 1249.5 ms | 654.5 ms | 1231.0 ms | 0.91× | 3.94× | 1.35× | 0.71× | 1.33× |
| Icon0.png | 914.5 ms | 866.8 ms | 3420.8 ms | 1142.8 ms | 673.9 ms | 1172.5 ms | 0.95× | 3.95× | 1.32× | 0.78× | 1.35× |
| Icon1.png | 762.7 ms | 807.1 ms | 2959.5 ms | 985.5 ms | 526.9 ms | 974.7 ms | 1.06× | 3.67× | 1.22× | 0.65× | 1.21× |
| Icon2.png | 1030.2 ms | 1043.7 ms | 3883.7 ms | 1338.4 ms | 695.2 ms | 1371.0 ms | 1.01× | 3.72× | 1.28× | 0.67× | 1.31× |
| Web.png | 1161.1 ms | 1632.9 ms | 7033.5 ms | 1999.8 ms | 1070.7 ms | 1844.8 ms | 1.41× | 4.31× | 1.22× | 0.66× | 1.13× |
| icon-samll.png | 17.0 ms | 94.5 ms | 63.8 ms | 20.9 ms | 16.5 ms | 27.7 ms | 5.56× | 0.68× | 0.22× | 0.17× | 0.29× |
| icon-small2.png | 151.1 ms | 301.9 ms | 831.1 ms | 261.4 ms | 144.2 ms | 258.2 ms | 2.00× | 2.75× | 0.87× | 0.48× | 0.86× |
| **Total** | 5734.1 ms | 6370.8 ms | 24225.5 ms | 7833.9 ms | 4232.7 ms | 7734.8 ms | 1.11× | 3.80× | 1.23× | 0.66× | 1.21× |

## Summary

- **Output size:** Node output is 99.88% of Rust (-5498 bytes).
- **Porffor parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Porffor time:** 24225.5 ms, **3.80×** Node and **4.22×** Rust.
- **ScriptC parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **ScriptC time:** 7833.9 ms, **1.23×** Node and **1.37×** Rust.
- **tsn parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **tsn time:** 4232.7 ms, **0.66×** Node and **0.74×** Rust.
- **Bun AOT parity:** all 8 outputs are byte-for-byte identical to Node, checked outside the timed region; the benchmark fails on a mismatch.
- **Bun AOT time:** 7734.8 ms, **1.21×** Node and **1.35×** Rust.

## Caveats

- All TypeScript targets execute the same built-in DEFLATE core synchronously on one thread. Rust uses libdeflate and its default thread count; this benchmark does not force `--threads 1`.
- Each file starts a fresh process. Startup is reported separately and is not subtracted from file times.
- All tools receive the same preset without `--force`; inputs that cannot be improved are written unchanged.
- Only available native builds are measured. Missing builds are omitted, and explicitly configured binaries must run successfully.
- Compiler version and mode come from adjacent `.build.json` files when available; external binaries without metadata are reported as unknown.
