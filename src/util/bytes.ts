export function readBeU16(bytes: Uint8Array, offset: number = 0): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

export function readBeU32(bytes: Uint8Array, offset: number = 0): number {
  return (
    (bytes[offset] * 0x1000000 + ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])) >>>
    0
  );
}

export function writeBeU16(value: number, out: Uint8Array, offset: number = 0): void {
  out[offset] = (value >>> 8) & 0xff;
  out[offset + 1] = value & 0xff;
}

export function writeBeU32(value: number, out: Uint8Array, offset: number = 0): void {
  out[offset] = (value >>> 24) & 0xff;
  out[offset + 1] = (value >>> 16) & 0xff;
  out[offset + 2] = (value >>> 8) & 0xff;
  out[offset + 3] = value & 0xff;
}

/** CRC-32 (IEEE 802.3) as used by PNG chunks: four tables for slicing-by-4. */
const CRC_TABLES = /* @__PURE__ */ (() => {
  const tables = new Int32Array(1024);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tables[n] = c;
  }
  for (let n = 0; n < 256; n++) {
    let c = tables[n];
    for (let t = 1; t < 4; t++) {
      c = tables[c & 0xff] ^ (c >>> 8);
      tables[t * 256 + n] = c;
    }
  }
  return tables;
})();

/** Continue a CRC-32 over `bytes`; `crc` is the internal (pre-inversion) state. */
export function crc32Update(crc: number, bytes: Uint8Array): number {
  const t = CRC_TABLES;
  const n = bytes.length;
  let i = 0;
  for (const end = n - 3; i < end; i += 4) {
    crc ^= bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24);
    crc = t[768 + (crc & 0xff)] ^ t[512 + ((crc >>> 8) & 0xff)] ^ t[256 + ((crc >>> 16) & 0xff)] ^ t[crc >>> 24];
  }
  for (; i < n; i++) crc = t[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return crc;
}

export function crc32(bytes: Uint8Array): number {
  return (crc32Update(-1, bytes) ^ -1) >>> 0;
}
