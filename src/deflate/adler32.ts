/** Adler-32 checksum (RFC 1950), as used by the zlib wrapper. */
const BASE = 65521;

export function adler32(data: Uint8Array, seed: number = 1): number {
  const bytes = new Uint8Array(4);
  adler32Bytes(data, bytes, seed);
  return (((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0);
}

/** Write Adler-32 as big-endian bytes without forming an unsigned 32-bit value. */
export function adler32Bytes(data: Uint8Array, output: Uint8Array, seed: number): void {
  let a = seed & 0xffff;
  let b = (seed >>> 16) & 0xffff;
  let i = 0;
  const n = data.length;
  while (i < n) {
    // Blocks of 2048 bytes keep both sums below 2^31 between reductions.
    const end = Math.min(i + 2048, n);
    // Four bytes per step: b gains a four times plus the weighted bytes, so
    // the loop-carried dependency is one addition per sum instead of four.
    while (i + 4 <= end) {
      const d0 = data[i];
      const d1 = data[i + 1];
      const d2 = data[i + 2];
      const d3 = data[i + 3];
      b += (a << 2) + (d0 << 2) + d1 * 3 + (d2 << 1) + d3;
      a += d0 + d1 + d2 + d3;
      i += 4;
    }
    while (i < end) {
      a += data[i++];
      b += a;
    }
    a %= BASE;
    b %= BASE;
  }
  output[0] = (b >>> 8) & 0xff;
  output[1] = b & 0xff;
  output[2] = (a >>> 8) & 0xff;
  output[3] = a & 0xff;
}
