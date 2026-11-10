import { deflateRawSizeTrial } from '../deflate/index.ts';
import { RowFilter, rowFilterName, type RowFilter as RowFilterType } from './index.ts';

/** Filtering strategy for use in {@link Options}. */
export type FilterStrategy =
  | { kind: 'basic'; filter: RowFilterType }
  | { kind: 'minSum' }
  | { kind: 'entropy' }
  | { kind: 'bigrams' }
  | { kind: 'bigEnt' }
  | { kind: 'brute'; numLines: number; level: number }
  | { kind: 'predefined'; lines: RowFilterType[] };

export const basic = (filter: RowFilterType): FilterStrategy => ({ kind: 'basic', filter });
export const NONE = /* @__PURE__ */ basic(RowFilter.None);
export const SUB = /* @__PURE__ */ basic(RowFilter.Sub);
export const UP = /* @__PURE__ */ basic(RowFilter.Up);
export const AVERAGE = /* @__PURE__ */ basic(RowFilter.Average);
export const PAETH = /* @__PURE__ */ basic(RowFilter.Paeth);
export const MinSum: FilterStrategy = { kind: 'minSum' };
export const Entropy: FilterStrategy = { kind: 'entropy' };
export const Bigrams: FilterStrategy = { kind: 'bigrams' };
export const BigEnt: FilterStrategy = { kind: 'bigEnt' };
export const Brute = (numLines: number, level: number): FilterStrategy => ({ kind: 'brute', numLines, level });
export const Predefined = (lines: RowFilterType[]): FilterStrategy => ({ kind: 'predefined', lines });

export function filterStrategyKey(fs: FilterStrategy): string {
  switch (fs.kind) {
    case 'basic':
      return `b${fs.filter}`;
    case 'brute':
      return `brute:${fs.numLines}:${fs.level}`;
    case 'predefined':
      return `p:${fs.lines.join(',')}`;
    default:
      return fs.kind;
  }
}

function kindOrder(fs: FilterStrategy): number {
  switch (fs.kind) {
    case 'basic':
      return 0;
    case 'minSum':
      return 1;
    case 'entropy':
      return 2;
    case 'bigrams':
      return 3;
    case 'bigEnt':
      return 4;
    case 'brute':
      return 5;
    case 'predefined':
      return 6;
  }
}

export function filterStrategyCompare(a: FilterStrategy, b: FilterStrategy): number {
  const ka = kindOrder(a);
  const kb = kindOrder(b);
  if (ka !== kb) return ka - kb;
  if (a.kind === 'basic' && b.kind === 'basic') return a.filter - b.filter;
  if (a.kind === 'brute' && b.kind === 'brute') {
    if (a.numLines !== b.numLines) return a.numLines - b.numLines;
    return a.level - b.level;
  }
  if (a.kind === 'predefined' && b.kind === 'predefined') {
    const n = Math.min(a.lines.length, b.lines.length);
    for (let i = 0; i < n; i++) if (a.lines[i] !== b.lines[i]) return a.lines[i] - b.lines[i];
    return a.lines.length - b.lines.length;
  }
  return 0;
}

export function filterStrategyEquals(a: FilterStrategy, b: FilterStrategy): boolean {
  return filterStrategyKey(a) === filterStrategyKey(b);
}

export function filterStrategyToString(fs: FilterStrategy): string {
  switch (fs.kind) {
    case 'basic':
      return rowFilterName(fs.filter);
    case 'minSum':
      return 'MinSum';
    case 'entropy':
      return 'Entropy';
    case 'bigrams':
      return 'Bigrams';
    case 'bigEnt':
      return 'BigEnt';
    case 'brute':
      return 'Brute';
    case 'predefined':
      return 'Predefined';
  }
}

export interface StrategyEvaluator {
  /** Reset any per-line state. */
  reset(lineLen: number): void;
  /** Evaluate a filter attempt, returning true if it is the best so far. */
  evaluate(buf: Uint8Array, offset: number, end: number): boolean;
}

/** For heuristic strategies, get an evaluator to pick the best filter per row. */
export function strategyEvaluator(fs: FilterStrategy): StrategyEvaluator | null {
  switch (fs.kind) {
    case 'minSum':
      return new MinSumEvaluator();
    case 'entropy':
      return new EntropyEvaluator();
    case 'bigrams':
      return new BigramsEvaluator();
    case 'bigEnt':
      return new BigEntEvaluator();
    case 'brute':
      return new BruteEvaluator(fs.numLines, fs.level);
    default:
      return null;
  }
}

/** Integer approximation of `i * log2(i)`, matching oxipng's fast version. */
function ilog2i(i: number): number {
  const log = 31 - Math.clz32(i);
  return i * log + ((i - (1 << log)) << 1);
}

class MinSumEvaluator implements StrategyEvaluator {
  private bestSize: number = Number.MAX_SAFE_INTEGER;
  reset(): void {
    this.bestSize = Number.MAX_SAFE_INTEGER;
  }
  evaluate(buf: Uint8Array, offset: number, end: number): boolean {
    let size = 0;
    for (let i = offset; i < end; i++) {
      const signed = (buf[i] << 24) >> 24;
      size += Math.abs(signed);
    }
    if (size < this.bestSize) {
      this.bestSize = size;
      return true;
    }
    return false;
  }
}

class EntropyEvaluator implements StrategyEvaluator {
  // Four interleaved histograms: consecutive bytes update different tables,
  // so runs of equal bytes do not wait on each other's counter.
  private readonly hist: Uint32Array = new Uint32Array(1024);
  private bestSize: number = -0x80000000;
  reset(): void {
    this.bestSize = -0x80000000;
  }
  evaluate(buf: Uint8Array, offset: number, end: number): boolean {
    const hist = this.hist;
    hist.fill(0);
    let i = offset;
    for (; i + 4 <= end; i += 4) {
      hist[buf[i]]++;
      hist[256 + buf[i + 1]]++;
      hist[512 + buf[i + 2]]++;
      hist[768 + buf[i + 3]]++;
    }
    for (; i < end; i++) hist[buf[i]]++;
    let size = 0;
    for (let k = 0; k < 256; k++) {
      const x = hist[k] + hist[256 + k] + hist[512 + k] + hist[768 + k];
      if (x !== 0) size += ilog2i(x);
    }
    if (size > this.bestSize) {
      this.bestSize = size;
      return true;
    }
    return false;
  }
}

class BigramsEvaluator implements StrategyEvaluator {
  // `seen[bigram] === stamp` marks a bigram of the current trial; a fresh
  // stamp per trial replaces clearing the table or listing what was touched.
  private readonly seen: Uint16Array = new Uint16Array(0x10000);
  private stamp = 0;
  private bestSize: number = Number.MAX_SAFE_INTEGER;
  reset(): void {
    this.bestSize = Number.MAX_SAFE_INTEGER;
  }
  evaluate(buf: Uint8Array, offset: number, end: number): boolean {
    const seen = this.seen;
    if (this.stamp === 0xffff) {
      seen.fill(0);
      this.stamp = 0;
    }
    const stamp = ++this.stamp;
    const bestSize = this.bestSize;
    let count = 0;
    if (offset + 1 < end) {
      let high = buf[offset] << 8;
      for (let i = offset + 1; i < end; i++) {
        const low = buf[i];
        const bigram = high | low;
        high = low << 8;
        if (seen[bigram] !== stamp) {
          count++;
          if (count >= bestSize) return false;
          seen[bigram] = stamp;
        }
      }
    }
    this.bestSize = count;
    return true;
  }
}

class BigEntEvaluator implements StrategyEvaluator {
  private readonly seen: Uint32Array = new Uint32Array(0x10000);
  // Distinct bigrams of the current trial; a row has fewer bigrams than bytes.
  private touched: Uint16Array = new Uint16Array(0);
  private bestSize: number = -0x80000000;
  reset(lineLen: number): void {
    this.bestSize = -0x80000000;
    if (this.touched.length < lineLen) this.touched = new Uint16Array(lineLen);
  }
  evaluate(buf: Uint8Array, offset: number, end: number): boolean {
    const seen = this.seen;
    if (this.touched.length < end - offset) this.touched = new Uint16Array(end - offset);
    const touched = this.touched;
    let distinct = 0;
    if (offset + 1 < end) {
      let high = buf[offset] << 8;
      for (let i = offset + 1; i < end; i++) {
        const low = buf[i];
        const bigram = high | low;
        high = low << 8;
        const n = seen[bigram];
        if (n === 0) touched[distinct++] = bigram;
        seen[bigram] = n + 1;
      }
    }
    let size = 0;
    for (let i = 0; i < distinct; i++) {
      const idx = touched[i];
      size += ilog2i(seen[idx]);
      seen[idx] = 0;
    }
    if (size > this.bestSize) {
      this.bestSize = size;
      return true;
    }
    return false;
  }
}

class BruteEvaluator implements StrategyEvaluator {
  private limit: number = 0;
  private bufferSize: number = Number.MAX_SAFE_INTEGER;
  private first = true;
  private numLines: number;
  private level: number;
  constructor(numLines: number, level: number) {
    this.numLines = numLines;
    this.level = level;
  }
  reset(lineLen: number): void {
    this.limit = lineLen * this.numLines;
    this.bufferSize = Number.MAX_SAFE_INTEGER;
    this.first = true;
  }
  evaluate(buf: Uint8Array, offset: number, end: number): boolean {
    const start = Math.max(0, end - this.limit);
    // The five trials of a row differ only from `offset` on: the rows before
    // it are parsed once and shared by the later trials.
    const size = deflateRawSizeTrial(buf.subarray(start, end), this.level, this.bufferSize, Math.max(0, offset - start), !this.first);
    this.first = false;
    if (size === null) return false;
    this.bufferSize = size - 1;
    return true;
  }
}
