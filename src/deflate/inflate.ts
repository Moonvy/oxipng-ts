import { PngError } from '../error.ts';

// Length and distance base values / extra-bit counts (RFC 1951 §3.2.5).
export const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163,
  195, 227, 258,
];
export const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
export const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
export const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];

const LENGTH_BASE_T = /* @__PURE__ */ Uint16Array.from(LENGTH_BASE);
const LENGTH_EXTRA_T = /* @__PURE__ */ Uint8Array.from(LENGTH_EXTRA);
const DIST_BASE_T = /* @__PURE__ */ Uint16Array.from(DIST_BASE);
const DIST_EXTRA_T = /* @__PURE__ */ Uint8Array.from(DIST_EXTRA);

// Prefix-table widths. Longer codes fall back to the canonical bit walk.
const LIT_BITS = 10;
const DIST_BITS = 8;
const CL_BITS = 7;

/**
 * LSB-first bit reader over a byte buffer. Up to 31 unread bits are buffered,
 * so `bitBuf` always stays a non-negative 32-bit integer.
 */
class BitReader {
  pos = 0;
  bitBuf = 0;
  bitCnt = 0;

  readonly src: Uint8Array;
  constructor(src: Uint8Array) {
    this.src = src;
  }

  /** Read `count` (≤ 16) bits; running out of input is invalid data. */
  bits(count: number): number {
    if (this.bitCnt < count) {
      const src = this.src;
      while (this.bitCnt <= 23 && this.pos < src.length) {
        this.bitBuf |= src[this.pos++] << this.bitCnt;
        this.bitCnt += 8;
      }
      if (this.bitCnt < count) throw PngError.invalidData();
    }
    const v = this.bitBuf & ((1 << count) - 1);
    this.bitBuf >>>= count;
    this.bitCnt -= count;
    return v;
  }

  /** Drop the rest of the current byte; hand buffered whole bytes back to the input. */
  alignToByte(): void {
    this.pos -= this.bitCnt >>> 3;
    this.bitBuf = 0;
    this.bitCnt = 0;
  }
}

interface Huffman {
  counts: Uint16Array;
  symbols: Uint16Array;
  /** Prefix table indexed by the next `tableBits` bits: `(symbol << 4) | length`, 0 if absent. */
  table: Uint16Array;
  tableBits: number;
}

/** Build a canonical Huffman decoder from code lengths. */
function buildHuffman(lengths: Uint8Array, n: number, tableBits: number): Huffman {
  const counts = new Uint16Array(16);
  for (let i = 0; i < n; i++) counts[lengths[i]]++;
  counts[0] = 0;
  const offs = new Uint16Array(16);
  let total = 0;
  for (let i = 1; i < 16; i++) {
    offs[i] = total;
    total += counts[i];
  }
  const symbols = new Uint16Array(total);
  const cursor = offs.slice();
  for (let s = 0; s < n; s++) {
    const l = lengths[s];
    if (l !== 0) symbols[cursor[l]++] = s;
  }
  // Short codes resolve with one lookup. The table assigns exactly the codes
  // decodeSlow() accepts: canonical values, skipping any that do not fit in
  // their length (over-subscribed sets), and leaving unassigned prefixes at 0.
  const size = 1 << tableBits;
  const table = new Uint16Array(size);
  let first = 0;
  for (let len = 1; len <= tableBits; len++) {
    const count = counts[len];
    const limit = 1 << len;
    for (let j = 0; j < count; j++) {
      const code = first + j;
      if (code >= limit) break;
      let rev = 0;
      for (let k = 0; k < len; k++) rev |= ((code >>> k) & 1) << (len - 1 - k);
      const entry = (symbols[offs[len] + j] << 4) | len;
      for (let k = rev; k < size; k += limit) table[k] = entry;
    }
    first = (first + count) << 1;
  }
  return { counts, symbols, table, tableBits };
}

/** Canonical bit-by-bit decode: the reference for long, missing and truncated codes. */
function decodeSlow(r: BitReader, h: Huffman): number {
  let code = 0;
  let first = 0;
  let index = 0;
  for (let len = 1; len <= 15; len++) {
    code |= r.bits(1);
    const count = h.counts[len];
    if (code - first < count) return h.symbols[index + (code - first)];
    index += count;
    first = (first + count) << 1;
    code <<= 1;
  }
  throw PngError.invalidData();
}

function decodeSymbol(r: BitReader, h: Huffman): number {
  if (r.bitCnt < 15) {
    const src = r.src;
    while (r.bitCnt <= 23 && r.pos < src.length) {
      r.bitBuf |= src[r.pos++] << r.bitCnt;
      r.bitCnt += 8;
    }
  }
  const entry = h.table[r.bitBuf & ((1 << h.tableBits) - 1)];
  const len = entry & 15;
  if (len !== 0 && len <= r.bitCnt) {
    r.bitBuf >>>= len;
    r.bitCnt -= len;
    return entry >>> 4;
  }
  return decodeSlow(r, h);
}

const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

let fixedLit: Huffman | null = null;
let fixedDist: Huffman | null = null;
function fixedTables(): [Huffman, Huffman] {
  if (!fixedLit || !fixedDist) {
    const lit = new Uint8Array(288);
    for (let i = 0; i < 144; i++) lit[i] = 8;
    for (let i = 144; i < 256; i++) lit[i] = 9;
    for (let i = 256; i < 280; i++) lit[i] = 7;
    for (let i = 280; i < 288; i++) lit[i] = 8;
    const dist = new Uint8Array(30).fill(5);
    fixedLit = buildHuffman(lit, 288, LIT_BITS);
    fixedDist = buildHuffman(dist, 30, DIST_BITS);
  }
  return [fixedLit, fixedDist];
}

/**
 * Decompress a raw DEFLATE stream into `out`, stopping at the end-of-stream
 * marker. `out` bounds the output; exceeding it raises `InflatedDataTooLong`.
 * Returns the number of bytes actually written.
 */
function inflateInto(r: BitReader, out: Uint8Array): number {
  let op = 0;
  const cap = out.length;
  const src = r.src;
  const srcLen = src.length;

  for (;;) {
    const final = r.bits(1);
    const type = r.bits(2);
    if (type === 0) {
      // Stored block.
      r.alignToByte();
      if (r.pos + 4 > srcLen) throw PngError.invalidData();
      const len = src[r.pos] | (src[r.pos + 1] << 8);
      const nlen = src[r.pos + 2] | (src[r.pos + 3] << 8);
      r.pos += 4;
      if ((len ^ 0xffff) !== nlen) throw PngError.invalidData();
      if (op + len > cap) throw PngError.inflatedDataTooLong(cap);
      if (r.pos + len > srcLen) throw PngError.invalidData();
      out.set(src.subarray(r.pos, r.pos + len), op);
      op += len;
      r.pos += len;
    } else if (type === 1 || type === 2) {
      let litHuff: Huffman;
      let distHuff: Huffman;
      if (type === 1) {
        [litHuff, distHuff] = fixedTables();
      } else {
        const hlit = r.bits(5) + 257;
        const hdist = r.bits(5) + 1;
        const hclen = r.bits(4) + 4;
        const clLengths = new Uint8Array(19);
        for (let i = 0; i < hclen; i++) clLengths[CL_ORDER[i]] = r.bits(3);
        const clHuff = buildHuffman(clLengths, 19, CL_BITS);
        const lengths = new Uint8Array(hlit + hdist);
        let i = 0;
        while (i < hlit + hdist) {
          const sym = decodeSymbol(r, clHuff);
          if (sym < 16) {
            lengths[i++] = sym;
          } else if (sym === 16) {
            if (i === 0) throw PngError.invalidData();
            const prev = lengths[i - 1];
            let rep = r.bits(2) + 3;
            if (i + rep > hlit + hdist) throw PngError.invalidData();
            while (rep--) lengths[i++] = prev;
          } else if (sym === 17) {
            let rep = r.bits(3) + 3;
            if (i + rep > hlit + hdist) throw PngError.invalidData();
            while (rep--) lengths[i++] = 0;
          } else {
            let rep = r.bits(7) + 11;
            if (i + rep > hlit + hdist) throw PngError.invalidData();
            while (rep--) lengths[i++] = 0;
          }
        }
        litHuff = buildHuffman(lengths.subarray(0, hlit), hlit, LIT_BITS);
        distHuff = buildHuffman(lengths.subarray(hlit), hdist, DIST_BITS);
      }

      // Decode symbols with the reader state held in locals. It is written
      // back only around the rare slow-path calls and at the end of the block.
      const litTable = litHuff.table;
      const distTable = distHuff.table;
      const litMask = (1 << LIT_BITS) - 1;
      const distMask = (1 << DIST_BITS) - 1;
      let pos = r.pos;
      let bitBuf = r.bitBuf;
      let bitCnt = r.bitCnt;
      for (;;) {
        // ≥ 24 bits unless the input is exhausted: a 15-bit code plus up to
        // five length extra bits.
        while (bitCnt <= 23 && pos < srcLen) {
          bitBuf |= src[pos++] << bitCnt;
          bitCnt += 8;
        }
        let entry = litTable[bitBuf & litMask];
        let len = entry & 15;
        let sym: number;
        if (len !== 0 && len <= bitCnt) {
          bitBuf >>>= len;
          bitCnt -= len;
          sym = entry >>> 4;
        } else {
          r.pos = pos; r.bitBuf = bitBuf; r.bitCnt = bitCnt;
          sym = decodeSlow(r, litHuff);
          pos = r.pos; bitBuf = r.bitBuf; bitCnt = r.bitCnt;
        }
        if (sym < 256) {
          if (op >= cap) throw PngError.inflatedDataTooLong(cap);
          out[op++] = sym;
          continue;
        }
        if (sym === 256) break;
        const li = sym - 257;
        if (li >= LENGTH_BASE.length) throw PngError.invalidData();
        let length = LENGTH_BASE_T[li];
        let extra = LENGTH_EXTRA_T[li];
        if (extra !== 0) {
          if (bitCnt < extra) {
            while (bitCnt <= 23 && pos < srcLen) {
              bitBuf |= src[pos++] << bitCnt;
              bitCnt += 8;
            }
            if (bitCnt < extra) throw PngError.invalidData();
          }
          length += bitBuf & ((1 << extra) - 1);
          bitBuf >>>= extra;
          bitCnt -= extra;
        }
        while (bitCnt <= 23 && pos < srcLen) {
          bitBuf |= src[pos++] << bitCnt;
          bitCnt += 8;
        }
        entry = distTable[bitBuf & distMask];
        len = entry & 15;
        let dsym: number;
        if (len !== 0 && len <= bitCnt) {
          bitBuf >>>= len;
          bitCnt -= len;
          dsym = entry >>> 4;
        } else {
          r.pos = pos; r.bitBuf = bitBuf; r.bitCnt = bitCnt;
          dsym = decodeSlow(r, distHuff);
          pos = r.pos; bitBuf = r.bitBuf; bitCnt = r.bitCnt;
        }
        if (dsym >= DIST_BASE.length) throw PngError.invalidData();
        let dist = DIST_BASE_T[dsym];
        extra = DIST_EXTRA_T[dsym];
        if (extra !== 0) {
          if (bitCnt < extra) {
            while (bitCnt <= 23 && pos < srcLen) {
              bitBuf |= src[pos++] << bitCnt;
              bitCnt += 8;
            }
            if (bitCnt < extra) throw PngError.invalidData();
          }
          dist += bitBuf & ((1 << extra) - 1);
          bitBuf >>>= extra;
          bitCnt -= extra;
        }
        if (dist > op) throw PngError.invalidData();
        if (op + length > cap) throw PngError.inflatedDataTooLong(cap);
        let from = op - dist;
        if (dist >= length && length >= 24) {
          out.copyWithin(op, from, from + length);
          op += length;
        } else {
          const end = op + length;
          while (op < end) out[op++] = out[from++];
        }
      }
      r.pos = pos;
      r.bitBuf = bitBuf;
      r.bitCnt = bitCnt;
    } else {
      throw PngError.invalidData();
    }
    if (final) break;
  }
  return op;
}

/** Decompress a raw DEFLATE stream, bounding the output at `out.length`. */
export function inflateRawInto(src: Uint8Array, out: Uint8Array): number {
  return inflateInto(new BitReader(src), out);
}

/** Decompress a zlib stream, bounding the output at `outSize`. */
export function inflateZlib(src: Uint8Array, outSize: number): Uint8Array {
  if (src.length < 2) throw PngError.invalidData();
  const cmf = src[0];
  const flg = src[1];
  if ((cmf & 0x0f) !== 8) throw PngError.invalidData(); // method must be deflate
  if (((cmf << 8) | flg) % 31 !== 0) throw PngError.invalidData();
  const out = new Uint8Array(outSize);
  const n = inflateRawInto(src.subarray(2), out);
  return out.subarray(0, n);
}
