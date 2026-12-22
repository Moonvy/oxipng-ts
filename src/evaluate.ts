import { colorTypeToString, hasAlpha } from './colors.ts';
import type { Deadline } from './deadline.ts';
import { AtomicMin } from './deadline.ts';
import { deflateRawSize, deflaterDeflate, deflaterDeflateSize, type Deflater } from './deflate/index.ts';
import { PngError } from './error.ts';
import { filterStrategyCompare, type FilterStrategy } from './filters/strategies.ts';
import { PngImage } from './png/index.ts';

export interface Candidate {
  image: PngImage;
  idatData: Uint8Array | null;
  estimatedOutputSize: number;
  /** The input filter, retained for printing and APNG frames. */
  filter: FilterStrategy;
  /** The filter returned by the filtering function (may be Predefined). */
  filterUsed: FilterStrategy;
  nth: number;
  /** Retain only the winning filtered stream for the final compression round. */
  filteredData?: Uint8Array;
  filteredOptimizeAlpha?: boolean;
}

function cmpKey(c: Candidate): [number, number, FilterStrategy, number] {
  return [c.estimatedOutputSize, c.image.data.length, c.filter, Number.MAX_SAFE_INTEGER - c.nth];
}

function compareCandidates(a: Candidate, b: Candidate): number {
  const ka = cmpKey(a);
  const kb = cmpKey(b);
  if (ka[0] !== kb[0]) return ka[0] - kb[0];
  if (ka[1] !== kb[1]) return ka[1] - kb[1];
  const fc = filterStrategyCompare(ka[2], kb[2]);
  if (fc !== 0) return fc;
  return ka[3] - kb[3];
}

// Trial ordering samples each filtered stream in strips of this size.
const SAMPLE_STRIP = 16384;

/**
 * Cheap, deterministic stand-in for how well a filtered stream compresses:
 * the level-1 size of 4–16 evenly spaced strips, about 1/32 of a large stream
 * (the whole stream if it is small). It only decides the order of trials,
 * never their outcome.
 */
function sampledSize(data: Uint8Array): number {
  const n = data.length;
  const strips = Math.min(16, Math.max(4, Math.ceil(n / (32 * SAMPLE_STRIP))));
  if (n <= strips * SAMPLE_STRIP) return deflateRawSize(data, 1) ?? n;
  const step = Math.floor((n - SAMPLE_STRIP) / (strips - 1));
  let total = 0;
  for (let i = 0; i < strips; i++) {
    const start = i * step;
    total += deflateRawSize(data.subarray(start, start + SAMPLE_STRIP), 1) ?? SAMPLE_STRIP;
  }
  return total;
}

// 抽样选择滤镜时，从整图均匀取出的行带数量，以及抽取行数占总行数的倒数。
const SAMPLE_BANDS = 8;
const SAMPLE_RATIO = 8;
// 数据量低于此值时整图试压已经很快，不值得承担抽样误差。
const MIN_SAMPLED_BYTES = 1 << 19;

/** 从非隔行图像中均匀抽取若干行带；图像太小或行数不足时返回 null。 */
export function sampleImageBands(image: PngImage): PngImage[] | null {
  const { height, interlaced } = image.ihdr;
  const rows = Math.max(8, Math.ceil(height / (SAMPLE_BANDS * SAMPLE_RATIO)));
  if (interlaced || image.data.length < MIN_SAMPLED_BYTES || rows * SAMPLE_BANDS * 2 > height) return null;
  const rowBytes = image.data.length / height;
  const bands: PngImage[] = [];
  for (let i = 0; i < SAMPLE_BANDS; i++) {
    const top = Math.floor(((height - rows) * i) / (SAMPLE_BANDS - 1));
    bands.push(new PngImage({ ...image.ihdr, height: rows }, image.data.subarray(top * rowBytes, (top + rows) * rowBytes)));
  }
  return bands;
}

/**
 * 只用抽样行带的试压体积选出一个滤镜，避免每个候选都处理整图。
 * 结果是启发式的，可能与整图试压不同，因此只供默认预设的快速评估使用。
 * 无法抽样或已超时时返回 null，由调用方回退到整图试压。
 */
export function pickFilterBySample(
  image: PngImage,
  filters: FilterStrategy[],
  deflater: Deflater,
  optimizeAlpha: boolean,
  deadline: Deadline,
): FilterStrategy | null {
  const bands = sampleImageBands(image);
  if (bands === null) return null;
  let best: FilterStrategy | null = null;
  let bestSize = Infinity;
  for (const filter of filters) {
    if (deadline.passed()) return null;
    let size = 0;
    for (const band of bands) {
      size += deflaterDeflateSize(deflater, band.filterImage(filter, optimizeAlpha)[0]);
      if (size > bestSize) break;
    }
    if (size < bestSize || (size === bestSize && best !== null && filterStrategyCompare(filter, best) < 0)) {
      best = filter;
      bestSize = size;
    }
  }
  return best;
}

interface PlannedTrial {
  filter: FilterStrategy;
  /** What filterImage reported for `filter`. */
  filterUsed: FilterStrategy;
  /** Retained only when the stream cannot be reproduced from `filterUsed`. */
  filtered: Uint8Array | null;
  estimate: number;
}

/** Collects image versions and picks the one that compresses best. */
export class Evaluator {
  private nth = 0;
  private readonly bestCandidateSize: AtomicMin;
  private best: Candidate | null = null;

  private readonly deadline: Deadline;
  private readonly filters: FilterStrategy[];
  private readonly deflater: Deflater;
  private readonly optimizeAlpha: boolean;
  private readonly finalRound: boolean;
  private readonly trace: (msg: string) => void;
  private readonly orderTrials: boolean;
  constructor(
    deadline: Deadline,
    filters: FilterStrategy[],
    deflater: Deflater,
    optimizeAlpha: boolean,
    finalRound: boolean,
    trace: (msg: string) => void = () => {},
    /**
     * Try the filters in order of a sampled size estimate instead of the
     * given order. Each trial is bounded by the best size so far, so starting
     * with the likely winner lets the others stop sooner. The selected
     * candidate is the same either way: sizes are exact, and ties are broken
     * by filter, not by trial order.
     */
    orderTrials = false,
  ) {
    this.deadline = deadline;
    this.filters = filters;
    this.deflater = deflater;
    this.optimizeAlpha = optimizeAlpha;
    this.finalRound = finalRound;
    this.trace = trace;
    this.orderTrials = orderTrials;
    this.bestCandidateSize = new AtomicMin(null);
  }

  /** Set the best size if known in advance. */
  setBestSize(size: number): void {
    this.bestCandidateSize.setMin(size);
  }

  /** Check if the image is smaller than others. */
  tryImage(image: PngImage): void {
    this.tryImageWithDescription(image, colorTypeToString(image.ihdr.colorType));
  }

  /** Check if the image is smaller than others, with a description for verbose mode. */
  tryImageWithDescription(image: PngImage, description: string): void {
    const nth = this.nth++;
    const keyChunksSize = image.keyChunksSize();
    if (this.orderTrials && this.filters.length > 1) {
      for (const trial of this.planTrials(image)) {
        if (this.deadline.passed()) return;
        // Row filters chosen by a heuristic are replayed from the recorded
        // per-row choices, which reproduces the stream without the heuristic.
        const filtered = trial.filtered ?? image.filterImage(trial.filterUsed, this.optimizeAlpha)[0];
        this.tryFiltered(image, description, nth, keyChunksSize, trial.filter, filtered, trial.filterUsed);
      }
      return;
    }
    for (const filter of this.filters) {
      if (this.deadline.passed()) return;
      const [filtered, filterUsed] = image.filterImage(filter, this.optimizeAlpha);
      this.tryFiltered(image, description, nth, keyChunksSize, filter, filtered, filterUsed);
    }
  }

  /** Filter with every strategy once and sort the trials by sampled size. */
  private planTrials(image: PngImage): PlannedTrial[] {
    // With alpha optimisation, heuristic strategies mutate rows while they
    // compare filters, so only their own output is exact: keep it.
    const mutates = this.optimizeAlpha && hasAlpha(image.ihdr.colorType);
    const trials: PlannedTrial[] = [];
    for (const filter of this.filters) {
      if (this.deadline.passed()) break;
      const [filtered, filterUsed] = image.filterImage(filter, this.optimizeAlpha);
      const replayable = !mutates || filter.kind === 'basic' || filter.kind === 'predefined';
      trials.push({ filter, filterUsed, filtered: replayable ? null : filtered, estimate: sampledSize(filtered) });
    }
    // Array.prototype.sort is stable: equal estimates keep the given order.
    return trials.sort((a, b) => a.estimate - b.estimate);
  }

  private tryFiltered(
    image: PngImage,
    description: string,
    nth: number,
    keyChunksSize: number,
    filter: FilterStrategy,
    filtered: Uint8Array,
    filterUsed: FilterStrategy,
  ): void {
    let idatData: Uint8Array | null = null;
    let idatSize: number;
    try {
      const bestSize = this.bestCandidateSize.get();
      const limit = bestSize === null ? undefined : bestSize - keyChunksSize;
      if (limit !== undefined && limit < 0) return;
      if (this.finalRound) {
        idatData = deflaterDeflate(this.deflater, filtered, limit);
        idatSize = idatData.length;
      } else {
        idatSize = deflaterDeflateSize(this.deflater, filtered, limit);
      }
    } catch (err) {
      if (err instanceof PngError && err.kind === 'DeflatedDataTooLong') {
        this.trace(`Eval: ${image.ihdr.bitDepth}-bit ${description} >${err.size} bytes`);
      }
      return;
    }
    const estimatedOutputSize = idatSize + keyChunksSize;
    this.trace(`Eval: ${image.ihdr.bitDepth}-bit ${description} ${estimatedOutputSize} bytes`);

    const bestSize = this.bestCandidateSize.get();
    if (bestSize !== null && estimatedOutputSize > bestSize) return;

    const candidate: Candidate = {
      image,
      idatData,
      estimatedOutputSize,
      filter,
      filterUsed,
      nth,
      filteredData: this.finalRound ? undefined : filtered,
      filteredOptimizeAlpha: this.optimizeAlpha,
    };
    this.bestCandidateSize.setMin(estimatedOutputSize);
    if (this.best === null || compareCandidates(this.best, candidate) >= 0) {
      this.best = candidate;
    }
  }

  /** Return the smallest candidate found, or null. */
  getBestCandidate(): Candidate | null {
    return this.best;
  }
}
