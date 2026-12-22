# Compression optimization measurements

Measured on 2026-10-11, Apple M1, macOS arm64, Node v24.21.0. The first phase
uses the four unchanged PNGs in `benchmark/sample`; the second adds nine files.
The original baseline is revision
`65775627960607f97d3251d6926ec8c10244c2da`.

## Latest phase: carried cost models and sampled filter selection

Measured on 2026-12-21, Apple M3 Pro, macOS arm64, Node v26.12.1. The baseline
is revision `7963681`. The corpus is the 17-file extended set; `-o 2` uses three
measured runs, the others one, each with one warmup per file, alternating
baseline/current API calls. Every output passes the independent losslessness
and determinism checks. Other applications were running, so times are accurate
to a few percent only. `-o 5` and `-o 6` were not measured; `-o 0` does not use
the changed parser or filter selection.

| Preset | Before | After | Size change | Time change | Samples only: size / time |
| --- | ---: | ---: | ---: | ---: | ---: |
| `-o 1` | 5,476,711 B | 5,370,490 B | -1.94% | -13.7% | -1.91% / -14.9% |
| `-o 2` | 5,495,595 B | 5,298,003 B | -3.60% | -22.9% | -3.64% / -28.3% |
| `-o 3` | 5,354,976 B | 5,288,117 B | -1.25% | -8.0% | -1.16% / -8.2% |
| `-o 4` | 5,287,594 B | 5,237,186 B | -0.95% | -12.4% | -0.97% / -12.9% |

On the eight samples at `-o 2`, the total is 4,774,453 B, against 4,779,951 B
recorded for Rust oxipng 10.2.1 in [REPORT.md](REPORT.md) (previously 3.66%
larger). Rust was not rerun, and REPORT.md itself still describes the baseline.

- **Cost model start.** Levels 10-12 seed each block with the statistics of the
  previous block instead of a greedy parse, so one pass does the work of
  several. The first block starts from its byte histogram and generic match
  costs: a greedy parse always takes the longest match, which biases the model
  towards far distances. Blocks under 16 KiB still try the greedy parse.
- **Cost precision.** Path costs use 1/8 bit rather than whole bits, computed
  with integer arithmetic so that all runtimes agree. Costs are at least one
  bit, the shortest Huffman code; without that floor, highly compressible
  streams grew up to 2.4 times.
- **Search budget.** Interior skipping starts at 64 bytes at levels 10/11, and
  passes drop to two (three at level 12). The default preset also searches to
  depth 32 and stops at 64-byte matches, but only for streams whose sampled
  level-1 size is at least one bit per byte. That stop length must stay fixed
  within a stream because the tree is only ordered up to it.
- **Filter selection.** For large 8-bit truecolor images, the default preset
  compares filters on eight row bands (about 1/8 of the rows) and then filters
  and compresses the full image once. It picked the same filter as full trials
  on seven of eight samples; the other cost 1,656 B at the old encoder.
- **Unchanged output.** Tree descent takes the branch direction from the
  mismatching word, and Paeth prediction is branchless.

Not every file improves: at `-o 4`, `shapes.png` grows by 38 B (1.14%) and
`icon-samll.png` by 8 B. The APNG fixture takes 37 ms instead of 10 ms at
`-o 2`, because the baseline could not beat the input and returned it as is,
while all 19 extra frames are now recompressed.

Tried and not merged: 256 KiB blocks (larger output together with the carried
model), a 16-bit hash (no size gain), and one pass for all blocks below half a
bit per byte (2.4% faster, 0.28% larger).

Validation: 519 Node tests and 1,025 random streams at levels 10-12 decoded with
Node zlib. Fingerprints of levels 10-12 were re-recorded. Native targets were
not built.

## Earlier phase: speed without output changes

Measured on 2026-11-10, Apple M3 Pro, macOS arm64, Node v26.12.1, on the
eight PNGs in `benchmark/sample`. The baseline for this phase is revision
`7b4ce598c12ff1334075d2f9d21ab3f56bbc0772`, immediately before these changes.

Every preset produces byte-for-byte the same files as the baseline, so output
sizes and the comparison with Rust are unchanged. The o0 row uses five
measured runs, the others three, each with one warmup per file, alternating
baseline/current API calls. Times exclude CLI startup and are sums of per-file
medians. Every output passes the independent losslessness and determinism
checks outside the timed region.

| Preset | Output (before = after) | Before time | After time | Time reduction | Per-file range |
| --- | ---: | ---: | ---: | ---: | --- |
| `-o 0` | 5,338,961 B | 1,797 ms | 1,349 ms | 24.9% | 9.6% to 48.2% |
| `-o 1` | 4,879,165 B | 7,338 ms | 6,375 ms | 13.1% | 6.8% to 33.4% |
| `-o 2` | 4,954,985 B | 7,165 ms | 5,980 ms | 16.5% | 9.3% to 32.3% |
| `-o 3` | 4,821,065 B | 15,022 ms | 12,270 ms | 18.3% | 12.1% to 27.4% |
| `-o 4` | 4,773,420 B | 20,731 ms | 16,515 ms | 20.3% | 14.2% to 29.0% |
| `-o 5` | 4,773,250 B | 72,100 ms | 57,036 ms | 20.9% | 13.4% to 26.5% |
| `-o 6` | 4,764,869 B | 122,257 ms | 96,183 ms | 21.3% | 12.3% to 25.5% |

No file is slower at any preset. `Web.png` gains most at every preset because
its opaque RGBA input went through the slow alpha-reduction path. On the
17-file extended corpus (`--corpus extended`: the samples plus generated,
indexed, transparent, 16-bit, interlaced, small and APNG files), all outputs
are also byte-identical to the baseline at `-o 2` and `-o 4`.

The comparison with Rust oxipng WASM was not rerun. Scaling the TS/WASM time
ratios in [WASM-REPORT.md](WASM-REPORT.md) by the reductions above gives
roughly 2.2×, 2.0×, 0.86×, 0.66×, 0.57×, 0.93× and 1.25× for `-o 0` to `-o 6`
(previously 2.88×, 2.29×, 1.03×, 0.81×, 0.72×, 1.18× and 1.59×). These are
estimates from two different runs, not measurements.

The changes, each a separate commit with its own alternating measurement:

- Alpha reduction scans only the alpha bytes, stops at the first non-opaque
  pixel, and writes into an exactly sized buffer instead of creating a view
  per pixel (`-o 0` 9.3% faster).
- Input decoding uses prefix tables for literal/length, distance and
  code-length codes, with the canonical bit walk kept for long, missing and
  truncated codes so malformed streams raise the same errors (`-o 0` 5.6%).
- Hash heads and chain links store `position + base`, with a base per stream
  beyond all earlier positions. This removes the three epoch tables and merges
  the window and validity checks. The lazy lookahead search is primed with the
  current match length, since only a longer match changes the parse
  (`-o 0` 3.5%, `-o 2` 3.0%).
- Tokens are written with a local bit buffer and one capacity/limit check per
  1,024 tokens; Adler-32 handles four bytes per step, CRC-32 uses
  slicing-by-4 and no longer copies each chunk (`-o 0` 11.5%).
- Skipped match interiors reuse common-prefix lengths: if `pos - 1` matched
  `cand - 1` for n bytes, `pos` matches `cand` for at least n - 1. A memo per
  candidate ring slot supplies that starting point during tree insertion
  (`-o 2` 5.3%, `-o 4` 7.6%). It adds about 256 KiB of reusable scratch.
- The Brute filter's five trials per row share the parse of the preceding
  rows: the prefix is tokenized once, and the hash chains are rolled back from
  a journal before each further trial (`-o 3` 1.9%, `-o 4` 4.8%; Brute(8,1)
  filtering alone 39% faster).
- Huffman code lengths come from sorted leaves merged with a queue of internal
  nodes rather than a binary heap, with the same tie-breaking and therefore
  the same lengths (`-o 3` 2.1%, `-o 4` 2.5%).
- The Entropy, Bigrams and BigEnt row scorers use interleaved histograms, a
  per-trial stamp instead of a touched list, and typed scratch
  (`-o 2` 3.4%, `-o 3` 2.3%).
- With fast evaluation off (`-o 5`, `-o 6`), trials run in order of a sampled
  level-1 size estimate, so the size bound stops weaker filters sooner. Sizes
  stay exact and ties are still broken by filter, so the selection is
  unchanged; only the order of `-vv` trial lines differs (`-o 5` 4.5%,
  `-o 6` 3.3%).

Tried and not merged, because they were slower or below 2%: chunked and
score-then-filter MinSum, branchless tree descent (15–18% slower), loading
both tree children before the comparison, a packed-minimum inner loop in the
path search (about 1%), prefix-length reuse in the caching search, and trial
ordering for `-o 0`. A 16-bit hash was also left out: it makes `-o 0` about
4.6% faster and the totals slightly smaller, but changes output bytes and
enlarges a few files by up to 15 B.

Validation: old and new encoders were compared byte for byte on over 11,000
generated streams across levels 0–12, with and without size limits; the
decoder on 26,000 valid, truncated, corrupted and random streams, including
error kinds; Huffman lengths on 60,000 frequency tables. TypeScript type
checking and all 514 Node tests pass. Porffor, ScriptC, Perry and Rust WASM
were not built or run in this phase.

## Third phase: preserving match alternatives

The baseline for this phase is revision
`d32ce7dde7bd95c1f7adbd7a0fbffd386dea28b0`, immediately before this change.
Its times predate the two phases above. The sections below this phase retain the historical first/second-phase results;
their references to "current" refer to that earlier implementation.

Both presets use three measured runs and one warmup per file, alternating
baseline/current API calls. Times exclude CLI startup and are sums of per-file
medians. Builds and test suites were completed before timing. Every PNG and
APNG frame passes independent losslessness and determinism checks. Rust
oxipng 10.2.1 is a size reference with the same preset and metadata options.

| Corpus | Preset | Before | After | Output reduction | Rust output | Before overhead | After overhead |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Four screenshots | `-o 2` | 2,611,151 B | 2,501,187 B | 4.21% | 2,473,423 B | 5.57% | 1.12% |
| Four screenshots | `-o 4` | 2,521,863 B | 2,467,196 B | 2.17% | 2,452,721 B | 2.82% | 0.59% |
| Extended, 13 files | `-o 2` | 3,200,686 B | 3,035,096 B | 5.17% | 2,987,238 B | 7.15% | 1.60% |
| Extended, 13 files | `-o 4` | 3,068,195 B | 2,981,370 B | 2.83% | 2,955,623 B | 3.81% | 0.87% |

"Overhead" is the percentage by which TS output bytes exceed Rust output
bytes, rather than a difference in input compression percentages.

| Corpus | Preset | Before time | After time | Time increase |
| --- | --- | ---: | ---: | ---: |
| Four screenshots | `-o 2` | 3,972.8 ms | 7,139.7 ms | 79.71% |
| Four screenshots | `-o 4` | 12,496.3 ms | 13,433.4 ms | 7.50% |
| Extended, 13 files | `-o 2` | 5,292.0 ms | 10,790.0 ms | 103.90% |
| Extended, 13 files | `-o 4` | 18,654.1 ms | 20,363.6 ms | 9.16% |

This phase improves compression ratio at a speed cost. Every file is smaller
or unchanged at both presets, but the default preset takes roughly twice as
long on the extended corpus. For example, the default gradient shrinks from
47,942 B to 24,141 B and takes 266.4 ms to 957.0 ms; the default APNG shrinks
from 63,435 B to 62,367 B and takes 6.4 ms to 60.6 ms. The tiny PNG is unchanged.
These samples do not establish a universal improvement or parity with Rust.
Raw measurements are in [match-cache-results.json](match-cache-results.json)
and [match-cache-level4-results.json](match-cache-level4-results.json).

The main causes and changes are:

- The old eight-byte chain cannot find older five-to-seven-byte matches when
  the newest four-byte-prefix match is shorter. Levels 10–12 now use a
  four-byte-prefix binary tree with a nearest three-byte match, caching each
  increase in match length with its distance. The parser can choose a nearer
  short match instead of paying for the distance of a farther long match.
- The first optimization pass used fixed-Huffman costs regardless of the
  block's data. It now starts from the Huffman statistics of a greedy parse
  and retains that parse alongside the subsequent measured trials.
- At levels 10/11, long-match skipping begins at 32 rather than 16 bytes.
  Tree insertion remains continuous across skipped positions and blocks;
  known matching suffixes avoid rereading those bytes when possible.
- Cache space is fixed: an eight-record-per-byte block budget ends a block
  early if it fills. All cached matches are clipped to the actual block end,
  with tails shorter than three bytes emitted as literals. Reusable scratch
  storage grows by approximately 2 MiB, independent of input size. Distances
  at 32,768 bytes are checked before reusing the same tree ring slot.
- Levels 0–9 retain their previous matching/parsing behavior. Exact size-only
  trials and output generation still share the same parser. Regression tests
  cover the missing short matches, mixed-level reuse, rejected size bounds,
  overlapping runs, block tails, offset views, and full-window distances.

Validation passed: all 563 tests, TypeScript type checking, Node/browser build,
Porffor build/runtime checks, and the ScriptC static build (3760 statements,
zero failed or dynamic statements). The final built API was also rechecked
against all 13 independently decoded PNG/APNG files at both presets, retaining
the measured output sizes above.
The refreshed [four-way CLI report](REPORT.md) checks all four screenshots:
Node, Porffor and ScriptC outputs are byte-for-byte identical. That report uses
one measured run with no warmup as a parity smoke check; its timing is noisier
than the three-run API measurements above.

Likely contributors to the remaining gap are different block boundaries, cost
models, search limits and filter/reduction evaluation. As before, `libdeflater`
names a level convention for the built-in TS encoder; it does not call native libdeflate.
`zopfli` still maps to built-in level 12 and ignores Zopfli iteration settings.
The binary-tree and match-cache approach is informed by
[libdeflate's implementation](https://github.com/ebiggers/libdeflate/blob/master/lib/deflate_compress.c).
Reproduction instructions are in [README.md](README.md#match-alternative-compression-measurements).

## First phase: matching and cost-based parsing

These times exclude process startup. Each value is the sum of the per-file median
times. Old/new calls alternate their order, and independent pngjs pixel decoding
and byte determinism checks run outside the timed region.

| Preset | Original output | First-phase output | Byte reduction | Original time | First-phase time | Time reduction |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `-o 2` | 2,673,830 B | 2,622,578 B | 1.92% | 4,707.1 ms | 3,751.3 ms | 20.31% |
| `-o 4` | 2,636,033 B | 2,532,139 B | 3.94% | 11,013.9 ms | 10,543.2 ms | 4.27% |

`-o 2` uses five measured runs and two warmups per file; `-o 4` uses three
measured runs and one warmup. Individual files can have different tradeoffs:
`-o 4` is slightly slower on the first two images and faster on the last two.
Raw samples are in [core-results.json](core-results.json) and
[core-level4-results.json](core-level4-results.json).

## Second phase: adaptive parsing and block boundaries

The baseline here is the first-phase encoder, reconstructed with
[adaptive-baseline.patch](adaptive-baseline.patch). Its `deflate.ts` SHA-256 is
`00e8d18a8e15aca8bb638f542624a143902c25261808e8de532cb9309cac3ba6`.
Both presets use three measured runs and one warmup per file, alternating
baseline/current calls. No compiler builds or test suites ran during timing.

The extended corpus contains 13 PNGs: the four original screenshots, generated
gradients/transparent shapes/plasma, and indexed, transparent, 16-bit, interlaced,
small-file and APNG fixtures. Generated `photo.png` is plasma, not a photograph.
Independent checks compare full 16-bit samples, every APNG frame, timing,
disposal and blending, plus output determinism, outside the timed region.

| Preset | First-phase output | Current output | Byte reduction | First-phase time | Current time | Time reduction |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `-o 2` | 3,214,470 B | 3,200,686 B | 0.43% | 5,256.6 ms | 4,808.5 ms | 8.53% |
| `-o 4` | 3,081,093 B | 3,068,195 B | 0.42% | 17,908.8 ms | 16,232.4 ms | 9.36% |

Raw samples: [adaptive-results.json](adaptive-results.json) and
[adaptive-level4-results.json](adaptive-level4-results.json). These are sums of
per-file medians, not a single batch measurement. Default-preset gradients take
5.5% longer; improvements are not uniform. Output size also regresses slightly
on some files: `-o 2` shapes +1 B and the two indexed/transparent fixtures +115 B
each; `-o 4` shapes +18 B, those two fixtures +113 B each, APNG +20 B.

For the original four screenshots, this phase produces 2,611,151 B at `-o 2`
and 2,521,863 B at `-o 4`, versus 2,622,578 B and 2,532,139 B in the first phase.
Their measured time reductions in this run are 9.76% and 10.33%, respectively.

## Rust oxipng comparison

Both versions use the same preset options, preserve metadata, and keep the
original file when an optimization does not improve its size.

| Preset | Rust oxipng 10.2.1 (four screenshots) | Original TS overhead | First-phase overhead | Current overhead |
| --- | ---: | ---: | ---: | ---: |
| `-o 2` | 2,473,423 B | 8.10% | 6.03% | 5.57% |
| `-o 4` | 2,452,721 B | 7.47% | 3.24% | 2.82% |

On the 13-file corpus, Rust produces 2,987,238 B at `-o 2` and 2,955,623 B at
`-o 4`; current TS overhead is 7.15% and 3.81%. Rust outputs pass the same
independent losslessness checks. Rust is a size reference in these API runs;
its CLI time is not mixed with the API measurements.

For current CLI times, process startup, Rust's default multithreading, and
Node/Porffor/ScriptC byte parity, see [REPORT.md](REPORT.md). Those CLI times
must not be compared directly with the in-process medians above. The `-o 4`
Rust size measurements are recorded in [rust-level4-results.json](rust-level4-results.json).

## Implementation and validation

Validation passed: 551 regression tests (including the Porffor runtime probe),
TypeScript type checking, the Node/browser build, and both native builds.
ScriptC compiled 3702 statements with zero failed or dynamic statements. All four
benchmark outputs are byte-for-byte identical across Node, Porffor, and ScriptC.

- Levels 7–9 use nearest three/four-byte prefixes plus an eight-byte hash chain
  to avoid traversing large sets of short-prefix matches.
- Levels 10–12 cache short/near/long match choices and find a low-cost
  literal/match path using dynamic programming. Up to three passes at levels
  10/11 or four at level 12 refine Huffman costs, retaining the best measured
  block cost. Parsing stops when the improvement is below 32/16/1 bits,
  respectively. The next pass reuses Huffman lengths already computed during
  block measurement, before unused-symbol completion modifies them.
  Long-match interiors are inserted without full searches.
- Block boundaries use 8 KiB byte-distribution observations. After at least
  16 KiB, L1 distance above 0.4 ends the block before the changed observation.
  Stable regions merge up to 65,535 bytes, retaining the stored-block fallback
  for incompressible input. The match window remains continuous between blocks.
- Length costs are precomputed, and near/far distance ranges are scanned
  separately. Encoding and exact size-only trials share the parser and block
  selection. Scratch storage is bounded, adding approximately 1.75 MiB of
  reusable buffers independent of input size, about 0.63 MiB more than the
  first phase's 32 KiB block cache.
- Regression coverage independently inflates streams with Node zlib, checks
  input immutability and deterministic reuse after rejected size limits, and
  exercises word mismatches, offset views, short tails, overlapping matches,
  block boundaries, and distances 32767/32768/32769. Lower-level reference
  fingerprints remain intact; high-level tests permit deliberate parse changes.

This remains a dependency-free TypeScript encoder, with different match choices,
block splitting, and parsing from Rust's libdeflate. These samples are a
focused regression corpus; the measurements do not establish parity or a
universal speedup. The parsing approach is informed by
[libdeflate's compression implementation](https://github.com/ebiggers/libdeflate/blob/master/lib/deflate_compress.c).

Reproduction commands are in [README.md](README.md#in-process-beforeafter-measurements).
