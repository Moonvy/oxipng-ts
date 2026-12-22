import { adler32Bytes } from './adler32.ts';
import { BitWriter, SizeLimitExceeded } from './bitwriter.ts';
import { buildCodes, limitedLengths, makeComplete, type CodeSet } from './huffman.ts';
import { DIST_BASE, DIST_EXTRA, LENGTH_BASE, LENGTH_EXTRA } from './inflate.ts';

const WINDOW = 32768;
const WINDOW_MASK = WINDOW - 1;
const MIN_MATCH = 3;
const MAX_MATCH = 258;
const HASH_BITS = 15;
const HASH_SIZE = 1 << HASH_BITS;
const BLOCK_SIZE = 1 << 18;
// Keep the stored-block fallback available even for incompressible inputs.
const OPT_BLOCK_SIZE = 0xffff;
const BLOCK_OBSERVATION = 8192;
const MIN_OPT_BLOCK_SIZE = 16384;

// Match-finder parameters for the stored/greedy/lazy parsers (levels 0–9).
// Levels 10–12 use the cost-based parser below.
interface LevelParams {
  chain: number;
  lazy: boolean;
  nice: number;
}
const LEVELS: LevelParams[] = [
  { chain: 0, lazy: false, nice: 0 }, // stored
  { chain: 4, lazy: false, nice: 16 },
  { chain: 8, lazy: false, nice: 24 },
  { chain: 16, lazy: false, nice: 32 },
  { chain: 24, lazy: true, nice: 32 },
  { chain: 32, lazy: true, nice: 48 },
  { chain: 48, lazy: true, nice: 64 },
  { chain: 32, lazy: true, nice: 96 },
  { chain: 64, lazy: true, nice: 128 },
  { chain: 128, lazy: true, nice: 160 },
];

// Symbol lookup tables (indexed by length 3..258 / distance 1..32768).
// Note: length symbols are 257..285, so this must be 16-bit.
const lenSym = new Uint16Array(MAX_MATCH + 1);
const lenExtraCnt = new Uint8Array(MAX_MATCH + 1);
const lenBase = new Uint16Array(MAX_MATCH + 1);
for (let s = 0; s < LENGTH_BASE.length; s++) {
  const base = LENGTH_BASE[s];
  const next = s + 1 < LENGTH_BASE.length ? LENGTH_BASE[s + 1] : MAX_MATCH + 1;
  for (let l = base; l < next && l <= MAX_MATCH; l++) {
    lenSym[l] = 257 + s;
    lenExtraCnt[l] = LENGTH_EXTRA[s];
    lenBase[l] = base;
  }
}
const distSym = new Uint8Array(WINDOW + 1);
const distExtraCnt = new Uint8Array(WINDOW + 1);
for (let s = 0; s < DIST_BASE.length; s++) {
  const base = DIST_BASE[s];
  const next = s + 1 < DIST_BASE.length ? DIST_BASE[s + 1] : WINDOW + 1;
  for (let d = base; d < next && d <= WINDOW; d++) {
    distSym[d] = s;
    distExtraCnt[d] = DIST_EXTRA[s];
  }
}
const DIST_BASE_T = /* @__PURE__ */ Uint16Array.from(DIST_BASE);
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const SIZE_REJECTED = new SizeLimitExceeded();

/** Exact byte count for filter trials, without allocating or writing a stream. */
class SizeCounter {
  private bits: number = 0;
  private readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
  }

  addBits(bits: number): void {
    this.bits += bits;
    if (this.finish() > this.limit) throw SIZE_REJECTED;
  }

  addStored(bytes: number): void {
    // Three header bits, byte alignment, LEN/NLEN, then the stored bytes.
    this.bits = Math.ceil((this.bits + 3) / 8) * 8;
    this.addBits(32 + bytes * 8);
  }

  finish(): number {
    return Math.ceil(this.bits / 8);
  }

  bitLength(): number {
    return this.bits;
  }
}

// Reusable scratch (deflate is synchronous, so this is safe).
// Hash heads and chain links hold `position + base`. Every stream gets a
// base beyond the previous stream's positions plus one window, so entries
// left by earlier streams (and the initial zeros) decode to positions more
// than a window behind any current position: a single distance check both
// bounds the window and rejects stale entries, with no per-stream clearing.
const head = new Int32Array(HASH_SIZE);
const head4 = new Int32Array(HASH_SIZE);
const head3 = new Int32Array(HASH_SIZE);
let wideMatches = false;
let base = WINDOW + 1;
let nextBase = WINDOW + 1;
// "No candidate" for the binary tree: out of the window for every position.
const NIL = -(WINDOW + 1);
// Chain entries are read only while their absolute positions are in the
// current window. Search before inserting the position that reuses a slot.
const prev = new Int32Array(WINDOW);
const tLen = new Uint16Array(BLOCK_SIZE + MAX_MATCH);
const tDist = new Uint16Array(BLOCK_SIZE + MAX_MATCH);
const litFreq = new Uint32Array(286);
const distFreq = new Uint32Array(30);
const clFreq = new Uint32Array(19);
const seqSym = new Int32Array(512);
const seqVal = new Int32Array(512);
const seqCnt = new Int32Array(512);
// High levels use a binary tree and a bounded list of increasing match
// lengths, rather than the fast encoder's eight-byte chain. Packed records
// store length and distance - 1, including the full 32768-byte distance.
const treeChildren = new Int32Array(WINDOW * 2);
const TREE_MASK = WINDOW * 2 - 1;
// Per candidate ring slot: the keyed position (position + base) that last
// compared against it while skipping a match interior, and the length found.
const lcpMemo = new Int32Array(WINDOW * 2);
const matchStarts = new Uint32Array(OPT_BLOCK_SIZE + 1);
const matchCache = new Uint32Array(OPT_BLOCK_SIZE * 8);
let cacheCount = 0;
const matchDist = new Uint16Array(OPT_BLOCK_SIZE);
const pathCost = new Uint32Array(OPT_BLOCK_SIZE + 1);
const pathLen = new Uint16Array(OPT_BLOCK_SIZE);
const bestLenTokens = new Uint16Array(OPT_BLOCK_SIZE);
const bestDistTokens = new Uint16Array(OPT_BLOCK_SIZE);
const lengthCosts = new Uint8Array(MAX_MATCH + 1);
const lengthCostEnd = new Uint16Array(MAX_MATCH + 1);
const previousLiteralCosts = new Uint8Array(286);
const previousDistanceCosts = new Uint8Array(30);
const trialLiteralCosts = new Uint8Array(286);
const trialDistanceCosts = new Uint8Array(30);
// 上一块最后一次解析得到的代价模型。相邻块的统计通常相近，用它作起点，
// 一轮优化就能达到从零起步时多轮的效果。
const carriedLiteralCosts = new Uint8Array(286);
const carriedDistanceCosts = new Uint8Array(30);
const literalFrequencies = new Uint32Array(286);
// 路径代价以 1/8 bit 为单位：整数 bit 的精度不足以区分相近的选择。
const COST_SCALE = 8;
// 当前统计中未出现的符号按 12 bit 估价，允许使用但不鼓励。
const UNSEEN_COST = 12 * COST_SCALE;
// 每轮预计算：各字面量字节的代价，以及各距离符号（含附加位）的代价。
const literalStep = new Uint8Array(256);
const distanceStep = new Uint8Array(30);
const blockHistogram = new Uint32Array(256);
const observationHistogram = new Uint32Array(256);

/** Wide matcher only: insert short prefixes and return the chain hash; caller guarantees four bytes. */
function hashAt(view: DataView, p: number): number {
  const h = view.getUint32(p, true);
  const h4 = Math.imul(h, 0x9e3779b1) >>> (32 - HASH_BITS);
  head3[Math.imul(h & 0xffffff, 0x9e3779b1) >>> (32 - HASH_BITS)] = p + base;
  head4[h4] = p + base;
  if (p + 8 <= view.byteLength) {
    return (Math.imul(h, 0x9e3779b1) ^ Math.imul(view.getUint32(p + 4, true), 0x85ebca6b)) >>> (32 - HASH_BITS);
  }
  return h4;
}

/**
 * Longest match at `pos`, packed as `(len << 16) | (dist - 1)`; inserts `pos`.
 *
 * `prime` > 0 asks only for matches longer than `prime` bytes (0 if none).
 * Such a search returns exactly what the unprimed search would whenever that
 * result is longer than `prime`: shorter candidates never end the search
 * early, and each still costs one chain step.
 */
function findMatch(data: Uint8Array, view: DataView, n: number, pos: number, chain: number, nice: number, prime: number): number {
  const remaining = n - pos;
  // A 4-byte hash (and a match) needs at least four bytes left.
  if (remaining < 4) return 0;
  const maxLen = remaining < MAX_MATCH ? remaining : MAX_MATCH;
  const firstWord = view.getUint32(pos, true);
  const h = Math.imul(firstWord, 0x9e3779b1) >>> (32 - HASH_BITS);
  const b = base;
  const first = head[h];
  let cand = first - b;
  let bestLen = 0;
  let bestDist = 0;
  let bestWord = 0;
  let bestByte = data[pos];
  if (prime !== 0 && prime < maxLen) {
    bestLen = prime;
    bestByte = data[pos + prime];
    if (prime > 3) bestWord = view.getUint32(pos + prime - 3, true);
  }
  let depth = chain;
  while (depth-- > 0 && pos - cand <= WINDOW) {
    if (data[cand + bestLen] === bestByte) {
      let l = 0;
      if (view.getUint32(cand, true) === firstWord) {
        // A candidate must match through bestLen to improve the current
        // result. Check that suffix before rescanning its middle.
        if (bestLen > 3 && view.getUint32(cand + bestLen - 3, true) !== bestWord) {
          cand = prev[cand & WINDOW_MASK] - b;
          continue;
        }
        l = 4;
        while (l + 4 <= maxLen) {
          const diff = view.getUint32(pos + l, true) ^ view.getUint32(cand + l, true);
          if (diff !== 0) {
            // The lowest set bit identifies the first differing byte in
            // these little-endian words, including a difference at bit 31.
            l += (31 - Math.clz32(diff & -diff)) >>> 3;
            break;
          }
          l += 4;
        }
      } else if (bestLen >= 3) {
        cand = prev[cand & WINDOW_MASK] - b;
        continue;
      }
      // A four-byte hash collision can still yield a three-byte match.
      while (l < maxLen && data[cand + l] === data[pos + l]) l++;
      if (l > bestLen) {
        bestLen = l;
        bestDist = pos - cand;
        if (l >= nice || l >= maxLen) break;
        bestByte = data[pos + l];
        if (l > 3) bestWord = view.getUint32(pos + l - 3, true);
      }
    }
    cand = prev[cand & WINDOW_MASK] - b;
  }
  if (undoLogging) {
    undoLog[undoCount] = h;
    undoLog[undoCount + 1] = first;
    undoLog[undoCount + 2] = pos & WINDOW_MASK;
    undoLog[undoCount + 3] = prev[pos & WINDOW_MASK];
    undoCount += 4;
  }
  prev[pos & WINDOW_MASK] = first;
  head[h] = pos + b;
  // dist - 1 keeps the low 16 bits free of collisions with the length
  // (dist can be WINDOW = 32768, which would otherwise alias bit 16 of len).
  return bestDist === 0 ? 0 : (bestLen << 16) | (bestDist - 1);
}

/** Compare a match after its four-byte prefix, using unaligned word loads. */
function extendMatch(data: Uint8Array, view: DataView, pos: number, cand: number, max: number): number {
  let len = 4;
  while (len + 4 <= max) {
    const diff = view.getUint32(pos + len, true) ^ view.getUint32(cand + len, true);
    if (diff !== 0) {
      len += (31 - Math.clz32(diff & -diff)) >>> 3;
      return len;
    }
    len += 4;
  }
  while (len < max && data[pos + len] === data[cand + len]) len++;
  return len;
}

/**
 * Nearest short matches plus an eight-byte chain for longer matches.
 * `prime` > 0 asks only for matches longer than `prime` bytes, as in findMatch.
 */
function findWideMatch(data: Uint8Array, view: DataView, end: number, pos: number, chain: number, nice: number, prime: number): number {
  const remaining = end - pos;
  if (remaining < 3) return 0;
  const b = base;
  const first = remaining >= 4 ? view.getUint32(pos, true) :
    data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16);
  const h3 = Math.imul(first & 0xffffff, 0x9e3779b1) >>> (32 - HASH_BITS);
  const short = head3[h3] - b;
  let bestLen = 0;
  let bestDist = 0;
  const max = remaining < MAX_MATCH ? remaining : MAX_MATCH;
  if (prime >= max) prime = 0;
  if (prime === 0 && pos - short <= WINDOW && data[short] === data[pos] &&
      data[short + 1] === data[pos + 1] && data[short + 2] === data[pos + 2]) {
    bestLen = 3;
    bestDist = pos - short;
  }
  head3[h3] = pos + b;
  if (remaining >= 4) {
    const h4 = Math.imul(first, 0x9e3779b1) >>> (32 - HASH_BITS);
    const near = head4[h4] - b;
    if (pos - near <= WINDOW && view.getUint32(near, true) === first &&
        (prime === 0 || data[near + prime] === data[pos + prime])) {
      const len = extendMatch(data, view, pos, near, max);
      if (len > prime) {
        bestLen = len;
        bestDist = pos - near;
      }
    }
    head4[h4] = pos + b;
    if (remaining >= 8) {
      const h8 = (Math.imul(first, 0x9e3779b1) ^ Math.imul(view.getUint32(pos + 4, true), 0x85ebca6b)) >>> (32 - HASH_BITS);
      const top = head[h8];
      let cand = top - b;
      let depth = chain;
      if (bestLen < prime) bestLen = prime;
      while (bestLen < nice && bestLen < max && pos - cand <= WINDOW && depth-- > 0) {
        if (data[cand + bestLen] === data[pos + bestLen] && view.getUint32(cand, true) === first) {
          const len = extendMatch(data, view, pos, cand, max);
          if (len > bestLen) {
            bestLen = len;
            bestDist = pos - cand;
          }
        }
        cand = prev[cand & WINDOW_MASK] - b;
      }
      // Search before reusing this ring slot, including at distance 32768.
      prev[pos & WINDOW_MASK] = top;
      head[h8] = pos + b;
    }
  }
  return bestDist === 0 ? 0 : (bestLen << 16) | (bestDist - 1);
}

/**
 * Populate `matchStarts` and `matchCache` for the block `[start, end)` using
 * a binary suffix tree, returning the effective block end (which may be
 * truncated if `matchCache` fills).
 */
function collectBlockMatches(
  data: Uint8Array, view: DataView, dataLen: number, start: number, end: number,
  depthLimit: number, nice: number, skipLength: number, insertionDepth: number,
  baseOffset: number,
): number {
  cacheCount = 0;
  const matchCacheLimit = matchCache.length - MAX_MATCH;
  for (let pos = start; pos < end;) {
    // Reserve the worst-case 256 length records before inserting a position.
    if (cacheCount >= matchCacheLimit) {
      end = pos;
      break;
    }
    const startIdx = cacheCount;
    matchStarts[pos - start] = startIdx;

    const remaining = end - pos;
    let best = 0;
    if (remaining >= 3) {
      const first = remaining >= 4 ? view.getUint32(pos, true) :
        data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16);
      const h3 = Math.imul(first & 0xffffff, 0x9e3779b1) >>> (32 - HASH_BITS);
      const short = head3[h3] - baseOffset;
      best = 2;
      if (pos - short <= WINDOW && data[short] === data[pos] &&
          data[short + 1] === data[pos + 1] && data[short + 2] === data[pos + 2]) {
        best = 3;
        matchCache[cacheCount++] = (3 << 16) | (pos - short - 1);
      }
      head3[h3] = pos + baseOffset;
      if (remaining >= 4) {
        const hash = Math.imul(first, 0x9e3779b1) >>> (32 - HASH_BITS);
        let cand = head[hash] - baseOffset;
        head[hash] = pos + baseOffset;
        let left = (pos & WINDOW_MASK) * 2;
        let right = left + 1;
        let leftLength = 0;
        let rightLength = 0;
        // Order the tree using input bytes beyond the block boundary as well.
        // Only the recorded lengths are clipped to this block.
        const max = Math.min(MAX_MATCH, dataLen - pos);
        let depth = depthLimit;
        let closed = false;
        while (pos - cand <= WINDOW && depth-- > 0) {
          let len = Math.min(leftLength, rightLength);
          let less = false; // 候选串的字典序是否小于当前位置
          while (len + 4 <= max) {
            const word = view.getUint32(pos + len, true);
            const diff = word ^ view.getUint32(cand + len, true);
            if (diff !== 0) {
              // 首个不同字节同时决定走向树的哪一侧，省去重新读取两个字节。
              // 该表达式需保持原样：Porffor 适配脚本按文本识别并替换它。
              const same = (31 - Math.clz32(diff & -diff)) >>> 3;
              const mask = 0xff << (same * 8);
              less = ((word ^ diff) & mask) >>> 0 < (word & mask) >>> 0;
              len += same;
              break;
            }
            len += 4;
          }
          // A mismatching word already located the differing byte. Only a tail
          // shorter than a word still needs byte comparisons.
          if (len + 4 > max) {
            while (len < max && data[pos + len] === data[cand + len]) len++;
            if (len < max) less = data[cand + len] < data[pos + len];
          }
          const usable = Math.min(len, remaining);
          if (usable > best) {
            best = usable;
            matchCache[cacheCount++] = (usable << 16) | (pos - cand - 1);
          }
          const slot = (cand * 2) & TREE_MASK;
          // At the exact window distance, the candidate shares our ring slot.
          // Its children have expired; don't copy them into that same slot.
          if (pos - cand === WINDOW) break;
          if (len >= nice || len === max) {
            treeChildren[left] = treeChildren[slot];
            treeChildren[right] = treeChildren[slot + 1];
            closed = true;
            break;
          }
          if (less) {
            treeChildren[left] = cand;
            left = slot + 1;
            cand = treeChildren[left];
            leftLength = len;
          } else {
            treeChildren[right] = cand;
            right = slot;
            cand = treeChildren[right];
            rightLength = len;
          }
        }
        if (!closed) {
          treeChildren[left] = NIL;
          treeChildren[right] = NIL;
        }
      }
    }

    const next = best >= skipLength ? pos + best : pos + 1;
    if (next > pos + 1) {
      const distance = cacheCount > startIdx ? (matchCache[cacheCount - 1] & 0xffff) + 1 : 0;
      insertTreeRange(data, view, dataLen, pos + 1, next, end, insertionDepth, nice, distance, start, baseOffset);
    }
    matchStarts[next - start] = cacheCount;
    pos = next;
  }
  matchStarts[end - start] = cacheCount;
  return end;
}

/** Insert a skipped match interior `[fromPos, toPos)` into the suffix tree without collecting unused matches. */
function insertTreeRange(
  data: Uint8Array, view: DataView, dataLen: number,
  fromPos: number, toPos: number, end: number,
  depthLimit: number, nice: number, knownDistance: number,
  blockStart: number, baseOffset: number,
): void {
  const count = cacheCount;
  for (let pos = fromPos; pos < toPos; pos++) {
    matchStarts[pos - blockStart] = count;
    const remaining = end - pos;
    if (remaining < 3) continue;
    const first = remaining >= 4 ? view.getUint32(pos, true) :
      data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16);
    const h3 = Math.imul(first & 0xffffff, 0x9e3779b1) >>> (32 - HASH_BITS);
    head3[h3] = pos + baseOffset;
    if (remaining < 4) continue;
    const hash = Math.imul(first, 0x9e3779b1) >>> (32 - HASH_BITS);
    let cand = head[hash] - baseOffset;
    head[hash] = pos + baseOffset;
    let left = (pos & WINDOW_MASK) * 2;
    let right = left + 1;
    let leftLength = 0;
    let rightLength = 0;
    // Once `nice` bytes match, the original search copies the same children
    // regardless of the rest of the match; no full match length is needed.
    const max = Math.min(nice, dataLen - pos);
    const knownLength = toPos - pos;
    // Consecutive interior positions meet shifted copies of the same
    // candidates: if `pos - 1` matched `cand - 1` for n bytes, `pos` matches
    // `cand` for at least n - 1. Reusing that bound skips most of the long
    // comparisons in repetitive data and yields the same lengths.
    const key = pos + baseOffset;
    let depth = depthLimit;
    let closed = false;
    while (pos - cand <= WINDOW && depth-- > 0) {
      let len = Math.min(leftLength, rightLength);
      let less = false; // 候选串的字典序是否小于当前位置
      const before = (cand * 2 - 2) & TREE_MASK;
      if (lcpMemo[before] === key - 1) {
        let known = lcpMemo[before + 1] - 1;
        if (known > max) known = max;
        if (known > len) len = known;
      }
      if (pos - cand === knownDistance && knownLength > len) len = knownLength;
      while (len + 4 <= max) {
        const word = view.getUint32(pos + len, true);
        const diff = word ^ view.getUint32(cand + len, true);
        if (diff !== 0) {
          // 首个不同字节同时决定走向树的哪一侧，省去重新读取两个字节。
          // 该表达式需保持原样：Porffor 适配脚本按文本识别并替换它。
          const same = (31 - Math.clz32(diff & -diff)) >>> 3;
          const mask = 0xff << (same * 8);
          less = ((word ^ diff) & mask) >>> 0 < (word & mask) >>> 0;
          len += same;
          break;
        }
        len += 4;
      }
      if (len + 4 > max) {
        while (len < max && data[pos + len] === data[cand + len]) len++;
        if (len < max) less = data[cand + len] < data[pos + len];
      }
      const slot = (cand * 2) & TREE_MASK;
      lcpMemo[slot] = key;
      lcpMemo[slot + 1] = len;
      if (pos - cand === WINDOW) break;
      if (len >= max) {
        treeChildren[left] = treeChildren[slot];
        treeChildren[right] = treeChildren[slot + 1];
        closed = true;
        break;
      }
      if (less) {
        treeChildren[left] = cand;
        left = slot + 1;
        cand = treeChildren[left];
        leftLength = len;
      } else {
        treeChildren[right] = cand;
        right = slot;
        cand = treeChildren[right];
        rightLength = len;
      }
    }
    if (!closed) {
      treeChildren[left] = NIL;
      treeChildren[right] = NIL;
    }
  }
}

/** Query equal-cost length ranges whose suffix costs strictly decrease. */
function monotoneMatch(i: number, first: number, last: number, best: number): number {
  let length = 0;
  for (let len = first; len <= last;) {
    const end = Math.min(lengthCostEnd[len], last);
    const trial = lengthCosts[len] + pathCost[i + end];
    if (trial < best) {
      best = trial;
      length = end;
    }
    len = end + 1;
  }
  // Block costs fit below 2^24; nine low bits retain lengths 0..258.
  return best * 512 + length;
}

/** Scalar parser for blocks dominated by short matches. */
function findOptimalPath(data: Uint8Array, start: number, size: number): void {
  pathCost[size] = 0;
  // 沿用上一步（位置 i + 1）的代价与首个匹配下标，避免重复读取。
  let nextCost = 0;
  let lastMatch = matchStarts[size];
  for (let i = size - 1; i >= 0; i--) {
    let cost = literalStep[data[start + i]] + nextCost;
    let length = 1;
    let distance = 0;
    let minLength = MIN_MATCH;
    const firstMatch = matchStarts[i];
    for (let m = firstMatch; m < lastMatch; m++) {
      const match = matchCache[m];
      const max = Math.min(match >>> 16, size - i);
      const dist = (match & 0xffff) + 1;
      const distanceCost = distanceStep[distSym[dist]];
      let best = cost - distanceCost;
      for (let len = minLength; len <= max; len++) {
        const trial = lengthCosts[len] + pathCost[i + len];
        if (trial < best) {
          best = trial;
          length = len;
          distance = dist;
        }
      }
      cost = best + distanceCost;
      minLength = max + 1;
    }
    lastMatch = firstMatch;
    nextCost = cost;
    pathCost[i] = cost;
    pathLen[i] = length;
    matchDist[i] = distance;
  }
}

/** Compute a minimum-cost path separately from Huffman model updates. */
function findOptimalPathRanges(data: Uint8Array, start: number, size: number): void {
  pathCost[size] = 0;
  for (let i = size - 1; i >= 0; i--) {
    let cost = literalStep[data[start + i]] + pathCost[i + 1];
    let length = 1;
    let distance = 0;
    let minLength = MIN_MATCH;
    for (let m = matchStarts[i]; m < matchStarts[i + 1]; m++) {
      const match = matchCache[m];
      // A full cache can end the block earlier than the matcher expected.
      const max = Math.min(match >>> 16, size - i);
      const dist = (match & 0xffff) + 1;
      const distanceCost = distanceStep[distSym[dist]];
      let best = cost - distanceCost;
      if (max - minLength >= 16 && matchStarts[i + minLength] === matchStarts[i + max]) {
        // Literal-only suffix gaps have positive step costs, so the final
        // length uniquely minimizes each interval of equal length costs.
        // Equal cumulative cache offsets prove that the gap has no matches.
        const result = monotoneMatch(i, minLength, max, best);
        if ((result & 511) !== 0) {
          best = Math.floor(result / 512);
          length = result & 511;
          distance = dist;
        }
      } else {
        for (let len = minLength; len <= max; len++) {
          const trial = lengthCosts[len] + pathCost[i + len];
          if (trial < best) {
            best = trial;
            length = len;
            distance = dist;
          }
        }
      }
      cost = best + distanceCost;
      minLength = max + 1;
    }
    pathCost[i] = cost;
    pathLen[i] = length;
    matchDist[i] = distance;
  }
}

/** 以 1/256 bit 为单位的 log2；只用整数运算，保证各运行时的输出字节一致。 */
function log2Fixed(value: number): number {
  const exponent = 31 - Math.clz32(value);
  // 归一化到 [1, 2) 的 Q15 定点数，逐次平方取得小数位。
  let mantissa = exponent > 15 ? value >>> (exponent - 15) : value << (15 - exponent);
  let result = exponent;
  for (let i = 0; i < 8; i++) {
    mantissa = (mantissa * mantissa) >>> 15;
    result *= 2;
    if (mantissa >= 0x10000) {
      result++;
      mantissa >>>= 1;
    }
  }
  return result;
}

/** 由符号频次估算每个符号的熵代价（COST_SCALE 单位），未出现的符号记为 0。 */
function symbolCosts(freq: Uint32Array, out: Uint8Array): void {
  let total = 0;
  for (let i = 0; i < freq.length; i++) total += freq[i];
  const top = total === 0 ? 0 : log2Fixed(total);
  for (let i = 0; i < freq.length; i++) {
    const f = freq[i];
    if (f === 0) {
      out[i] = 0;
      continue;
    }
    // 1/256 bit 四舍五入到 1/8 bit，并限制在实际码长的 1 到 15 bit 之间。
    // 下限不可省略：Huffman 码至少占 1 bit，按更低的熵估价会让解析器
    // 误以为高频字面量几乎免费，从而放弃长匹配。
    const cost = (top - log2Fixed(f) + 16) >> 5;
    out[i] = cost < COST_SCALE ? COST_SCALE : cost > 15 * COST_SCALE ? 15 * COST_SCALE : cost;
  }
}

/**
 * 首块没有可沿用的模型时的起点：字面量按本块的字节分布估价，长度和距离
 * 用经验值。不从贪心解析的统计起步，因为贪心总取最长匹配，会让模型偏向
 * 远距离，后续几轮很难走出这个局部最优。
 */
function seedCosts(): void {
  literalFrequencies.set(blockHistogram);
  symbolCosts(literalFrequencies, carriedLiteralCosts);
  for (let i = 0; i < 256; i++) {
    // 多数字面量会被匹配取代，剩余的字面量实际占比更低，因此略微加价。
    const cost = carriedLiteralCosts[i];
    if (cost !== 0) carriedLiteralCosts[i] = Math.min(cost + 4, 15 * COST_SCALE);
  }
  carriedLiteralCosts.fill(5 * COST_SCALE, 256);
  carriedDistanceCosts.fill(4.5 * COST_SCALE);
}

/** 长匹配为主的块：每个贪心记号平均覆盖超过 32 字节，适合按区间查询代价。 */
function hasLongMatches(size: number): boolean {
  const limit = size / 32;
  let count = 0;
  for (let i = 0; i < size;) {
    const last = matchStarts[i + 1];
    const len = last > matchStarts[i] ? matchCache[last - 1] >>> 16 : 1;
    i += len >= MIN_MATCH ? len : 1;
    if (++count >= limit) return false;
  }
  return true;
}

/** 每个位置都取缓存中最长的匹配，写入 tLen/tDist 并返回记号数。 */
function greedyTokens(data: Uint8Array, start: number, size: number): number {
  let count = 0;
  for (let i = 0; i < size;) {
    const last = matchStarts[i + 1];
    const match = last > matchStarts[i] ? matchCache[last - 1] : 0;
    // 匹配缓存写满会让块提前结束，此时匹配可能越过块尾，需要裁剪。
    const len = Math.min(match >>> 16, size - i);
    if (len >= MIN_MATCH) {
      tLen[count] = len;
      tDist[count++] = (match & 0xffff) + 1;
      i += len;
    } else {
      tLen[count] = data[start + i];
      tDist[count++] = 0;
      i++;
    }
  }
  return count;
}

/** Reparse cached matches using Huffman costs, retaining the smallest trial. */
function optimalTokens(data: Uint8Array, start: number, end: number, passes: number, minImprovement: number, firstBlock: boolean, fastOptimal = false): number {
  const size = end - start;
  // Range queries pay off when greedy tokens span long literal-only gaps.
  // Keep the scalar hot loop for short-match blocks. Both parsers are exact.
  const useRanges = hasLongMatches(size);
  let literalCosts: Uint8Array = carriedLiteralCosts;
  let distanceCosts: Uint8Array = carriedDistanceCosts;
  let bestSize = Infinity;
  let bestCount = 0;
  if (size < MIN_OPT_BLOCK_SIZE) {
    // 小块的符号太少，代价模型不够可靠；多测一次贪心解析几乎不花时间。
    bestCount = greedyTokens(data, start, size);
    const counter = new SizeCounter(Infinity);
    emitBlock(counter, false, data, start, end, bestCount);
    bestSize = counter.bitLength();
    bestLenTokens.set(tLen.subarray(0, bestCount));
    bestDistTokens.set(tDist.subarray(0, bestCount));
  }
  for (let pass = 0; pass < passes; pass++) {
    previousLiteralCosts.set(literalCosts);
    previousDistanceCosts.set(distanceCosts);
    for (let len = MIN_MATCH; len <= MAX_MATCH; len++) {
      lengthCosts[len] = (literalCosts[lenSym[len]] || UNSEEN_COST) + lenExtraCnt[len] * COST_SCALE;
    }
    for (let s = 0; s < 256; s++) literalStep[s] = literalCosts[s] || UNSEEN_COST;
    for (let s = 0; s < 30; s++) distanceStep[s] = (distanceCosts[s] || UNSEEN_COST) + DIST_EXTRA[s] * COST_SCALE;
    if (useRanges) {
      lengthCostEnd[MAX_MATCH] = MAX_MATCH;
      for (let len = MAX_MATCH - 1; len >= MIN_MATCH; len--) {
        lengthCostEnd[len] = lengthCosts[len] === lengthCosts[len + 1] ? lengthCostEnd[len + 1] : len;
      }
      findOptimalPathRanges(data, start, size);
    } else {
      findOptimalPath(data, start, size);
    }
    let count = 0;
    for (let i = 0; i < size;) {
      const len = pathLen[i];
      tLen[count] = len === 1 ? data[start + i] : len;
      tDist[count] = matchDist[i];
      count++;
      i += len;
    }
    const counter = new SizeCounter(Infinity);
    emitBlock(counter, false, data, start, end, count, true);
    const bits = counter.bitLength();
    const improvement = bestSize - bits;
    if (bits < bestSize) {
      bestSize = bits;
      bestCount = count;
      bestLenTokens.set(tLen.subarray(0, count));
      bestDistTokens.set(tDist.subarray(0, count));
    }
    // The default speed budget stops early, except for highly compressible
    // blocks (under one bit per byte), where small changes matter more.
    // 首块的起点只是粗略估计，因此多做一轮。
    if (fastOptimal && bits >= size && pass >= (firstBlock ? 1 : 0)) break;
    if (pass > 0 && improvement < minImprovement) break;
    // An identical cost model produces the identical path on the next pass.
    // Size equality alone is insufficient: equally sized parses can differ.
    let converged = true;
    for (let s = 0; s < 286; s++) {
      if (previousLiteralCosts[s] !== trialLiteralCosts[s]) { converged = false; break; }
    }
    if (converged) {
      for (let s = 0; s < 30; s++) {
        if (previousDistanceCosts[s] !== trialDistanceCosts[s]) { converged = false; break; }
      }
    }
    if (converged) break;
    literalCosts = trialLiteralCosts;
    distanceCosts = trialDistanceCosts;
  }
  carriedLiteralCosts.set(trialLiteralCosts);
  carriedDistanceCosts.set(trialDistanceCosts);
  tLen.set(bestLenTokens.subarray(0, bestCount));
  tDist.set(bestDistTokens.subarray(0, bestCount));
  return bestCount;
}

/** Split when the byte distribution changes; otherwise amortize block headers. */
function optimalBlockEnd(data: Uint8Array, start: number): number {
  const limit = Math.min(start + OPT_BLOCK_SIZE, data.length);
  blockHistogram.fill(0);
  let total = 0;
  for (let pos = start; pos < limit; pos += BLOCK_OBSERVATION) {
    const end = Math.min(pos + BLOCK_OBSERVATION, limit);
    const observed = end - pos;
    observationHistogram.fill(0);
    for (let i = pos; i < end; i++) observationHistogram[data[i]]++;
    if (total >= MIN_OPT_BLOCK_SIZE && observed >= BLOCK_OBSERVATION / 2) {
      let difference = 0;
      for (let s = 0; s < 256; s++) {
        difference += Math.abs(observationHistogram[s] * total - blockHistogram[s] * observed);
      }
      // L1 distance > 0.4, measured without normalization or floating division.
      if (difference * 5 > total * observed * 2) return pos;
    }
    for (let s = 0; s < 256; s++) blockHistogram[s] += observationHistogram[s];
    total += observed;
  }
  return limit;
}

/** High levels cache matches once, then optimize the literal/match path. */
function deflateOptimal(bw: BitWriter | SizeCounter, data: Uint8Array, view: DataView, level: number, fastOptimal: boolean, shortNice: boolean): void {
  const budget = fastOptimal && level === 11;
  const depth = level >= 12 ? 128 : level >= 11 ? 64 : 32;
  // 同一个流内 nice 必须固定：树只保证前 nice 个字节有序，中途调大会让
  // 公共前缀下界失效，从而产生错误的匹配长度。
  const nice = level >= 12 ? MAX_MATCH : shortNice ? 64 : 128;
  const skipLength = level >= 12 ? 128 : 64;
  // 沿用上一块的模型后，更多轮数的收益很小；默认预设的上限只对高压缩率的块生效。
  const passes = level >= 12 || budget ? 3 : 2;
  const dataLen = data.length;
  const baseOffset = base;
  for (let start = 0; start < dataLen;) {
    let end = optimalBlockEnd(data, start);
    let searchDepth = depth;
    let insertionDepth = depth;
    if (budget) {
      // Reuse the block histogram to protect concentrated and low-colour
      // streams, including reduced palettes with several common bytes.
      let symbols = 0;
      let concentrated = false;
      const size = end - start;
      for (let s = 0; s < 256; s++) {
        const count = blockHistogram[s];
        if (count * 8 >= size * 7) { concentrated = true; break; }
        if (count * 1024 >= size) symbols++;
      }
      // 普通内容减小搜索深度，对体积几乎没有影响；维护被跳过的匹配内部
      // 时预算更小。深度不影响树的有序性，可以逐块切换。
      const ordinary = !concentrated && symbols > 16;
      if (ordinary || shortNice) searchDepth = 32;
      if (ordinary) insertionDepth = 24;
      else if (shortNice) insertionDepth = 32;
    }
    end = collectBlockMatches(data, view, dataLen, start, end, searchDepth, nice, skipLength, insertionDepth, baseOffset);
    if (start === 0) seedCosts();
    const count = optimalTokens(data, start, end, passes, level >= 12 ? 1 : level >= 11 ? 16 : 32, start === 0, budget);
    emitBlock(bw, end === dataLen, data, start, end, count);
    start = end;
  }
}

function buildCLSequence(hlit: number, hdist: number, litLen: Uint8Array, distLen: Uint8Array): number {
  let i = 0;
  let out = 0;
  const total = hlit + hdist;
  while (i < total) {
    const v = i < hlit ? litLen[i] : distLen[i - hlit];
    let run = 1;
    while (i + run < total) {
      const w = i + run < hlit ? litLen[i + run] : distLen[i + run - hlit];
      if (w !== v) break;
      run++;
    }
    if (v === 0) {
      let r = run;
      while (r >= 11) {
        const t = r < 138 ? r : 138;
        seqSym[out] = 18;
        seqVal[out] = t - 11;
        seqCnt[out] = 7;
        out++;
        r -= t;
      }
      while (r >= 3) {
        const t = r < 10 ? r : 10;
        seqSym[out] = 17;
        seqVal[out] = t - 3;
        seqCnt[out] = 3;
        out++;
        r -= t;
      }
      while (r > 0) {
        seqSym[out] = 0;
        seqVal[out] = 0;
        seqCnt[out] = 0;
        out++;
        r--;
      }
    } else {
      seqSym[out] = v;
      seqVal[out] = 0;
      seqCnt[out] = 0;
      out++;
      let r = run - 1;
      while (r >= 3) {
        const t = r < 6 ? r : 6;
        seqSym[out] = 16;
        seqVal[out] = t - 3;
        seqCnt[out] = 2;
        out++;
        r -= t;
      }
      while (r > 0) {
        seqSym[out] = v;
        seqVal[out] = 0;
        seqCnt[out] = 0;
        out++;
        r--;
      }
    }
    i += run;
  }
  return out;
}

function emitStored(bw: BitWriter | SizeCounter, final: boolean, data: Uint8Array, start: number, end: number): void {
  const len = end - start;
  if (bw instanceof SizeCounter) {
    bw.addStored(len);
    return;
  }
  bw.writeBits(final ? 1 : 0, 1);
  bw.writeBits(0, 2);
  bw.alignToByte();
  bw.writeBits(len & 0xff, 8);
  bw.writeBits((len >>> 8) & 0xff, 8);
  bw.writeBits(~len & 0xff, 8);
  bw.writeBits((~len >>> 8) & 0xff, 8);
  bw.pushBytes(data.subarray(start, end));
} // emitStored

// Fixed-Huffman code lengths (RFC 1951 §3.2.6).
const FIXED_LIT_LEN = new Uint8Array(288);
for (let i = 0; i < 144; i++) FIXED_LIT_LEN[i] = 8;
for (let i = 144; i < 256; i++) FIXED_LIT_LEN[i] = 9;
for (let i = 256; i < 280; i++) FIXED_LIT_LEN[i] = 7;
for (let i = 280; i < 288; i++) FIXED_LIT_LEN[i] = 8;

let fixedCodes: { lit: CodeSet; dist: CodeSet } | null = null;
function getFixedCodes(): { lit: CodeSet; dist: CodeSet } {
  if (!fixedCodes) {
    const dist = new Uint8Array(30).fill(5);
    fixedCodes = { lit: buildCodes(FIXED_LIT_LEN), dist: buildCodes(dist) };
  }
  return fixedCodes;
}

// Tokens written between capacity/limit checks; a token needs at most 48 bits.
const TOKEN_CHUNK = 1024;

/** Write the block's tokens with the given literal/length and distance codes. */
function writeTokens(bw: BitWriter, litCodes: CodeSet, distCodes: CodeSet, count: number): void {
  const lrev = litCodes.rev;
  const llen = litCodes.lengths;
  const drev = distCodes.rev;
  const dlen = distCodes.lengths;
  // The bit buffer lives in locals and is flushed two bytes at a time, so it
  // holds fewer than 16 bits before every append of at most 15 bits.
  let bitBuf = bw.bitBuf;
  let bitCnt = bw.bitCnt;
  let len = bw.len;
  const limit = bw.limit;
  for (let i = 0; i < count;) {
    const end = i + TOKEN_CHUNK < count ? i + TOKEN_CHUNK : count;
    bw.len = len;
    if (len > limit) throw new SizeLimitExceeded();
    bw.reserve(TOKEN_CHUNK * 6 + 8);
    const buf = bw.buf;
    for (; i < end; i++) {
      const d = tDist[i];
      if (d === 0) {
        const b = tLen[i];
        bitBuf |= lrev[b] << bitCnt;
        bitCnt += llen[b];
      } else {
        const L = tLen[i];
        const ls = lenSym[L];
        bitBuf |= lrev[ls] << bitCnt;
        bitCnt += llen[ls];
        if (bitCnt >= 16) {
          buf[len] = bitBuf;
          buf[len + 1] = bitBuf >>> 8;
          len += 2;
          bitBuf >>>= 16;
          bitCnt -= 16;
        }
        bitBuf |= (L - lenBase[L]) << bitCnt;
        bitCnt += lenExtraCnt[L];
        if (bitCnt >= 16) {
          buf[len] = bitBuf;
          buf[len + 1] = bitBuf >>> 8;
          len += 2;
          bitBuf >>>= 16;
          bitCnt -= 16;
        }
        const ds = distSym[d];
        bitBuf |= drev[ds] << bitCnt;
        bitCnt += dlen[ds];
        if (bitCnt >= 16) {
          buf[len] = bitBuf;
          buf[len + 1] = bitBuf >>> 8;
          len += 2;
          bitBuf >>>= 16;
          bitCnt -= 16;
        }
        bitBuf |= (d - DIST_BASE_T[ds]) << bitCnt;
        bitCnt += distExtraCnt[d];
      }
      if (bitCnt >= 16) {
        buf[len] = bitBuf;
        buf[len + 1] = bitBuf >>> 8;
        len += 2;
        bitBuf >>>= 16;
        bitCnt -= 16;
      }
    }
  }
  // Hand back fewer than eight pending bits, as writeBits expects.
  if (bitCnt >= 8) {
    bw.buf[len++] = bitBuf;
    bitBuf >>>= 8;
    bitCnt -= 8;
  }
  bw.len = len;
  bw.bitBuf = bitBuf;
  bw.bitCnt = bitCnt;
  if (len > limit) throw new SizeLimitExceeded();
  bw.writeBits(lrev[256], llen[256]);
}

function emitBlock(
  bw: BitWriter | SizeCounter,
  final: boolean,
  data: Uint8Array,
  start: number,
  end: number,
  count: number,
  collectCosts = false,
): void {
  const blockBytes = end - start;
  litFreq.fill(0);
  distFreq.fill(0);
  let extraBits = 0;
  for (let i = 0; i < count; i++) {
    const d = tDist[i];
    if (d === 0) {
      litFreq[tLen[i]]++;
    } else {
      const L = tLen[i];
      litFreq[lenSym[L]]++;
      distFreq[distSym[d]]++;
      extraBits += lenExtraCnt[L] + distExtraCnt[d];
    }
  }
  litFreq[256]++;

  // Cost of a stored block (needs byte alignment; ≤ 65535 bytes).
  const storedBits = blockBytes <= 0xffff ? 3 + 5 + 32 + blockBytes * 8 : Infinity;

  // Cost of a fixed-Huffman block.
  let fixedBits = 3 + extraBits;
  for (let s = 0; s < 286; s++) if (litFreq[s] !== 0) fixedBits += litFreq[s] * FIXED_LIT_LEN[s];
  for (let s = 0; s < 30; s++) if (distFreq[s] !== 0) fixedBits += distFreq[s] * 5;

  const cheap = storedBits < fixedBits ? storedBits : fixedBits;

  let hlit = 286;
  while (hlit > 257 && litFreq[hlit - 1] === 0) hlit--;
  const litLen = limitedLengths(litFreq, 15);
  if (collectCosts) symbolCosts(litFreq, trialLiteralCosts);
  makeComplete(litLen.subarray(0, hlit));

  let hdist = 30;
  while (hdist > 1 && distFreq[hdist - 1] === 0) hdist--;
  if (hdist < 2) hdist = 2; // a valid Huffman code needs at least two symbols
  const distLen = limitedLengths(distFreq, 15);
  if (collectCosts) symbolCosts(distFreq, trialDistanceCosts);
  makeComplete(distLen.subarray(0, hdist));

  const seqCount = buildCLSequence(hlit, hdist, litLen, distLen);
  clFreq.fill(0);
  for (let i = 0; i < seqCount; i++) clFreq[seqSym[i]]++;
  const clLen = limitedLengths(clFreq, 7);
  makeComplete(clLen);
  let hclen = 19;
  while (hclen > 4 && clLen[CL_ORDER[hclen - 1]] === 0) hclen--;

  // Cost of a dynamic-Huffman block, computed from the frequency tables
  // (litFreq[256] = 1 accounts for the end-of-block code; extraBits was
  // accumulated during the frequency pass).
  let dynBits = 3 + 5 + 5 + 4 + 3 * hclen + extraBits;
  for (let i = 0; i < seqCount; i++) dynBits += clLen[seqSym[i]] + seqCnt[i];
  for (let s = 0; s < 286; s++) {
    const f = litFreq[s];
    if (f !== 0) dynBits += f * litLen[s];
  }
  for (let s = 0; s < 30; s++) {
    const f = distFreq[s];
    if (f !== 0) dynBits += f * distLen[s];
  }

  if (bw instanceof SizeCounter) {
    if (cheap < dynBits && storedBits <= fixedBits) bw.addStored(blockBytes);
    else bw.addBits(cheap < dynBits ? fixedBits : dynBits);
    return;
  }

  // Pick the cheapest of stored / fixed / dynamic.
  if (cheap < dynBits) {
    if (storedBits <= fixedBits) {
      emitStored(bw, final, data, start, end);
      return;
    }
    const { lit, dist } = getFixedCodes();
    bw.writeBits(final ? 1 : 0, 1);
    bw.writeBits(1, 2);
    writeTokens(bw, lit, dist, count);
    return;
  }

  bw.writeBits(final ? 1 : 0, 1);
  bw.writeBits(2, 2);
  bw.writeBits(hlit - 257, 5);
  bw.writeBits(hdist - 1, 5);
  bw.writeBits(hclen - 4, 4);
  for (let i = 0; i < hclen; i++) bw.writeBits(clLen[CL_ORDER[i]], 3);

  const clCodes = buildCodes(clLen);
  for (let i = 0; i < seqCount; i++) {
    const s = seqSym[i];
    bw.writeBits(clCodes.rev[s], clCodes.lengths[s]);
    if (seqCnt[i] !== 0) bw.writeBits(seqVal[i], seqCnt[i]);
  }

  writeTokens(bw, buildCodes(litLen), buildCodes(distLen), count);
}

// 判断可压缩性时均匀抽取的片段数量、长度，以及值得抽样的最小数据量。
const PROBE_STRIPS = 8;
const PROBE_STRIP_BYTES = 16384;
const MIN_PROBED_BYTES = 1 << 19;

/**
 * 较短的提前结束长度能明显提速，但会损害渐变等高压缩率数据的长匹配。
 * 只有抽样体积不低于 1 bit/字节的大数据流才启用。
 */
function toleratesShortNice(data: Uint8Array): boolean {
  if (data.length < MIN_PROBED_BYTES) return false;
  let size = 0;
  for (let i = 0; i < PROBE_STRIPS; i++) {
    const start = Math.floor(((data.length - PROBE_STRIP_BYTES) * i) / (PROBE_STRIPS - 1));
    size += deflateRawSize(data.subarray(start, start + PROBE_STRIP_BYTES), 1);
  }
  return size * 8 >= PROBE_STRIPS * PROBE_STRIP_BYTES;
}

/** Compress `data` into `bw` as a raw DEFLATE stream at the given level (0-12). */
function deflateInto(bw: BitWriter | SizeCounter, data: Uint8Array, level: number, fastOptimal = false): void {
  const n = data.length;

  // Fast 4-byte match comparisons (DataView handles unaligned loads).
  const view = n >= 4 ? new DataView(data.buffer, data.byteOffset, n) : null;

  if (n === 0) {
    emitStored(bw, true, data, 0, 0);
    return;
  }

  if (level <= 0) {
    let pos = 0;
    while (pos < n) {
      const end = Math.min(pos + 0xffff, n);
      emitStored(bw, end >= n, data, pos, end);
      pos = end;
    }
    return;
  }

  // 抽样会使用同一组哈希表，必须在为本流分配基址之前完成。
  const shortNice = fastOptimal && level === 11 && toleratesShortNice(data);
  const params = LEVELS[level < LEVELS.length ? level : LEVELS.length - 1];
  // Start this stream's positions a full window past everything stored so far.
  if (nextBase + n > 0x7fffffff - WINDOW) {
    head.fill(0);
    head3.fill(0);
    head4.fill(0);
    nextBase = WINDOW + 1;
  }
  base = nextBase;
  nextBase += n + WINDOW;
  wideMatches = level >= 7;
  if (level >= 10 && n >= 4) {
    deflateOptimal(bw, data, view!, level, fastOptimal, shortNice);
    return;
  }
  const chain = params.chain;
  const nice = params.nice;
  const lazy = params.lazy;

  let pos = 0;
  parseCached = -1;
  while (pos < n) {
    const blockStart = pos;
    const nominalEnd = blockStart + BLOCK_SIZE < n ? blockStart + BLOCK_SIZE : n;
    parseCount = 0;
    pos = parseTokens(data, view!, n, pos, nominalEnd, chain, nice, lazy);
    emitBlock(bw, pos >= n, data, blockStart, pos, parseCount);
  }
}

// Greedy/lazy parser state carried between parseTokens calls: the number of
// tokens in tLen/tDist, and a lookahead match for the next position (which is
// then already in the hash chains), or -1.
let parseCount = 0;
let parseCached = -1;
// While set, hash-chain updates are journalled so a trial can be rolled back.
let undoLogging = false;
let undoCount = 0;
let undoLog = new Int32Array(0);

/** Levels 1–9: tokenize from `pos` until a token ends at or beyond `stop`. */
function parseTokens(
  data: Uint8Array, view: DataView, n: number, pos: number, stop: number,
  chain: number, nice: number, lazy: boolean,
): number {
  let count = parseCount;
  let cached = parseCached;
  while (pos < stop) {
    let m: number;
    if (cached >= 0) {
      m = cached;
      cached = -1;
    } else {
      m = wideMatches ? findWideMatch(data, view, n, pos, chain, nice, 0) : findMatch(data, view, n, pos, chain, nice, 0);
    }
    const len = m >>> 16;
    let insertedNext = false;
    if (lazy && len >= MIN_MATCH && len < nice && pos + 1 < n) {
      // Look ahead one position (inserting it into chains). If it yields a
      // longer match, emit the current byte as a literal and carry the
      // lookahead result. Only a longer match matters, so prime the search.
      const m2 = wideMatches ? findWideMatch(data, view, n, pos + 1, chain, nice, len) : findMatch(data, view, n, pos + 1, chain, nice, len);
      insertedNext = true;
      if (m2 >>> 16 > len) {
        tLen[count] = data[pos];
        tDist[count] = 0;
        count++;
        pos++;
        cached = m2;
        continue;
      }
    }
    if (len >= MIN_MATCH) {
      tLen[count] = len;
      tDist[count] = (m & 0xffff) + 1;
      count++;
      const end = pos + len;
      const insLimit = end < n - 3 ? end : n - 3; // insert while p + 4 <= n
      if (wideMatches) {
        for (let p = pos + (insertedNext ? 2 : 1); p < insLimit; p++) {
          const h = hashAt(view, p);
          prev[p & WINDOW_MASK] = head[h];
          head[h] = p + base;
        }
      } else {
        const b = base;
        if (undoLogging) {
          for (let p = pos + (insertedNext ? 2 : 1); p < insLimit; p++) {
            const h = Math.imul(view.getUint32(p, true), 0x9e3779b1) >>> (32 - HASH_BITS);
            undoLog[undoCount] = h;
            undoLog[undoCount + 1] = head[h];
            undoLog[undoCount + 2] = p & WINDOW_MASK;
            undoLog[undoCount + 3] = prev[p & WINDOW_MASK];
            undoCount += 4;
            prev[p & WINDOW_MASK] = head[h];
            head[h] = p + b;
          }
        } else {
          for (let p = pos + (insertedNext ? 2 : 1); p < insLimit; p++) {
            const h = Math.imul(view.getUint32(p, true), 0x9e3779b1) >>> (32 - HASH_BITS);
            prev[p & WINDOW_MASK] = head[h];
            head[h] = p + b;
          }
        }
      }
      pos = end;
    } else {
      tLen[count] = data[pos];
      tDist[count] = 0;
      count++;
      pos++;
    }
  }
  parseCount = count;
  parseCached = cached;
  return pos;
}

// Bytes past a position that one parser step can read: the lookahead match
// (1 + 258) plus the four-byte hashes of the positions it inserts.
const TRIAL_REACH = MAX_MATCH + 6;
// Snapshot taken where the parse of a trial's unchanged prefix stopped.
let trialBase = -1;
let trialLength = 0;
let trialShared = 0;
let trialLevel = 0;
let trialPos = 0;
let trialCount = 0;
let trialCached = -1;

/**
 * Size-only trial for candidates that differ only after their first `shared`
 * bytes (the Brute filter tries five versions of the newest row behind the
 * same preceding rows). The first call of a group (`resume` false) parses
 * the prefix as far as no step can see past it, and remembers the parser
 * state; later calls (`resume` true: same length, level and prefix bytes,
 * with no other compression in between) roll the hash chains back to that
 * state and parse only the remainder. Every result equals deflateRawSize().
 */
export function deflateRawSizeTrial(data: Uint8Array, level: number, maxSize: number, shared: number, resume: boolean): number {
  const n = data.length;
  const stop = shared - TRIAL_REACH;
  if (level < 1 || level > 6 || n > BLOCK_SIZE || stop <= 0) {
    trialBase = -1;
    return deflateRawSize(data, level, maxSize);
  }
  const params = LEVELS[level];
  const view = new DataView(data.buffer, data.byteOffset, n);
  if (resume && trialBase === base && trialLength === n && trialShared === shared && trialLevel === level) {
    for (let i = undoCount - 4; i >= 0; i -= 4) {
      head[undoLog[i]] = undoLog[i + 1];
      prev[undoLog[i + 2]] = undoLog[i + 3];
    }
  } else {
    if (nextBase + n > 0x7fffffff - WINDOW) {
      head.fill(0);
      head3.fill(0);
      head4.fill(0);
      nextBase = WINDOW + 1;
    }
    base = nextBase;
    nextBase += n + WINDOW;
    wideMatches = false;
    parseCount = 0;
    parseCached = -1;
    trialPos = parseTokens(data, view, n, 0, stop, params.chain, params.nice, params.lazy);
    trialCount = parseCount;
    trialCached = parseCached;
    trialBase = base;
    trialLength = n;
    trialShared = shared;
    trialLevel = level;
    if (undoLog.length < n * 4) undoLog = new Int32Array(n * 4);
  }
  undoCount = 0;
  parseCount = trialCount;
  parseCached = trialCached;
  undoLogging = true;
  try {
    parseTokens(data, view, n, trialPos, n, params.chain, params.nice, params.lazy);
  } finally {
    undoLogging = false;
  }
  const counter = new SizeCounter(maxSize);
  emitBlock(counter, true, data, 0, n, parseCount);
  return counter.finish();
}

/** Internal size-only raw DEFLATE trial, with the same parser and block choices. */
export function deflateRawSize(data: Uint8Array, level: number, maxSize: number = Infinity, fastOptimal = false): number {
  const counter = new SizeCounter(maxSize);
  deflateInto(counter, data, level, fastOptimal);
  return counter.finish();
}

/** Compress `data` as a raw DEFLATE stream at the given level (0-12). */
export function deflateRaw(data: Uint8Array, level: number, maxSize?: number, fastOptimal = false): Uint8Array {
  const bw = new BitWriter(Math.max(64, data.length >>> 1), maxSize ?? Infinity);
  deflateInto(bw, data, level, fastOptimal);
  return bw.finish();
}

/** Compress `data` as a zlib stream at the given libdeflate-style level (0-12). */
export function zlibCompress(data: Uint8Array, level: number, maxSize?: number, fastOptimal = false): Uint8Array {
  const bw = new BitWriter(Math.max(64, data.length >>> 1), maxSize ?? Infinity);
  bw.skip(2); // zlib header, written at the end
  deflateInto(bw, data, level, fastOptimal);
  const tail = new Uint8Array(4);
  adler32Bytes(data, tail, 1);
  bw.pushBytes(tail);
  const out = bw.finish();
  out[0] = 0x78; // CM=8 (deflate), CINFO=7 (32K window)
  out[1] = 0x01; // FCHECK such that (0x78 << 8 | 0x01) % 31 === 0, no dict, FLEVEL=0
  return out;
}
