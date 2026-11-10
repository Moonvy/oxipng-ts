/** Huffman code construction for the DEFLATE encoder. */

// DEFLATE has at most 286 literal/length symbols (30 distance, 19 code-length),
// so all Huffman working buffers have a fixed upper bound and can be shared
// scratch (the encoder is synchronous, so this is safe).
const MAX_SYMBOLS = 286;
const hWeight = new Float64Array(2 * MAX_SYMBOLS);
const hParent = new Int32Array(2 * MAX_SYMBOLS);
const hDepth = new Uint16Array(2 * MAX_SYMBOLS);
const hSyms = new Int32Array(MAX_SYMBOLS);
// Leaves ordered by (weight, leaf index), packed as weight * 512 + index.
const hSorted = new Float64Array(MAX_SYMBOLS);

/**
 * Optimal code lengths for the given frequencies, with an optional `add`
 * constant folded into every nonzero frequency.
 *
 * Nodes are combined in ascending (weight, node index) order, where leaves
 * are numbered in symbol order and internal nodes in creation order after
 * them. Internal nodes are created with non-decreasing weights, so that
 * order is a merge of the sorted leaves with the queue of internal nodes
 * (a leaf wins a tie): the same tree a binary heap on that key would build.
 */
export function optimalLengths(freq: Uint32Array, add: number): Uint8Array {
  const n = freq.length;
  const lens = new Uint8Array(n);

  let k = 0;
  for (let i = 0; i < n; i++) if (freq[i] > 0) hSyms[k++] = i;
  if (k === 0) return lens;
  if (k === 1) {
    lens[hSyms[0]] = 1;
    return lens;
  }

  for (let i = 0; i < k; i++) {
    const w = freq[hSyms[i]] + add;
    hWeight[i] = w;
    hSorted[i] = w * 512 + i;
  }
  hSorted.subarray(0, k).sort();

  let leaf = 0; // next unused entry of hSorted
  let queue = k; // oldest unused internal node
  let next = k; // next internal node to create
  const last = 2 * k - 1;
  while (next < last) {
    let a: number;
    if (leaf < k && (queue >= next || hWeight[hSorted[leaf] % 512] <= hWeight[queue])) a = hSorted[leaf++] % 512;
    else a = queue++;
    let b: number;
    if (leaf < k && (queue >= next || hWeight[hSorted[leaf] % 512] <= hWeight[queue])) b = hSorted[leaf++] % 512;
    else b = queue++;
    hWeight[next] = hWeight[a] + hWeight[b];
    hParent[a] = next;
    hParent[b] = next;
    next++;
  }

  // Parents are created after their children. Propagate depths once from the
  // root, instead of walking the parent chain separately for every leaf.
  hDepth[next - 1] = 0;
  for (let i = next - 2; i >= 0; i--) hDepth[i] = hDepth[hParent[i]] + 1;
  for (let i = 0; i < k; i++) {
    lens[hSyms[i]] = hDepth[i];
  }
  return lens;
}

/** Code lengths bounded by `maxBits` (flattens frequencies as little as possible). */
export function limitedLengths(freq: Uint32Array, maxBits: number): Uint8Array {
  const direct = optimalLengths(freq, 0);
  let max = 0;
  for (let i = 0; i < direct.length; i++) if (direct[i] > max) max = direct[i];
  if (max <= maxBits) return direct;

  let total = 0;
  for (let i = 0; i < freq.length; i++) total += freq[i];
  let lo = 0;
  let hi = total;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const lens = optimalLengths(freq, mid);
    let m = 0;
    for (let i = 0; i < lens.length; i++) if (lens[i] > m) m = lens[i];
    if (m <= maxBits) hi = mid;
    else lo = mid + 1;
  }
  return optimalLengths(freq, lo);
}

/** Make a length set a complete code (at least two codewords) so decoders accept it. */
export function makeComplete(lens: Uint8Array): void {
  let count = 0;
  let first = -1;
  for (let i = 0; i < lens.length; i++) {
    if (lens[i] !== 0) {
      count++;
      if (first < 0) first = i;
    }
  }
  if (count === 0) {
    lens[0] = 1;
    lens[1] = 1;
  } else if (count === 1) {
    for (let i = 0; i < lens.length; i++) {
      if (i !== first) {
        lens[i] = 1;
        break;
      }
    }
  }
}

export interface CodeSet {
  lengths: Uint8Array;
  /** Canonical codes, indexed by symbol (MSB-first numeric value). */
  codes: Uint16Array;
  /** `codes` with their bits reversed, ready for LSB-first writing. */
  rev: Uint16Array;
  maxLen: number;
}

// 8-bit bit-reversal table; a ≤15-bit reversal is two lookups plus a shift.
const REV8 = new Uint8Array(256);
for (let i = 1; i < 256; i++) REV8[i] = (REV8[i >> 1] >> 1) | ((i & 1) << 7);

function reverseBits(code: number, len: number): number {
  return ((REV8[code & 0xff] << 8) | REV8[(code >> 8) & 0xff]) >>> (16 - len);
}

// Shared scratch for buildCodes (max code length is 15).
const blCountS = new Uint16Array(16);
const nextCodeS = new Uint16Array(16);

/** Assign canonical codes for the given lengths. */
export function buildCodes(lengths: Uint8Array): CodeSet {
  let maxLen = 0;
  for (let i = 0; i < lengths.length; i++) if (lengths[i] > maxLen) maxLen = lengths[i];
  const blCount = blCountS.fill(0, 0, maxLen + 1);
  for (let i = 0; i < lengths.length; i++) blCount[lengths[i]]++;
  blCount[0] = 0;
  const nextCode = nextCodeS;
  let code = 0;
  for (let b = 1; b <= maxLen; b++) {
    code = (code + blCount[b - 1]) << 1;
    nextCode[b] = code;
  }
  const codes = new Uint16Array(lengths.length);
  const rev = new Uint16Array(lengths.length);
  for (let s = 0; s < lengths.length; s++) {
    const l = lengths[s];
    if (l === 0) continue;
    const c = nextCode[l]++;
    codes[s] = c;
    rev[s] = reverseBits(c, l);
  }
  return { lengths, codes, rev, maxLen };
}
