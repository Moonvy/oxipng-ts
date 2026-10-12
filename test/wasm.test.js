import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadOxipngWasm } from '../benchmark/oxipng-wasm/index.mjs';
import { assertPngEqual, decodePng } from '../benchmark/verify.mjs';

const binary = new URL('../benchmark/oxipng-wasm/dist/oxipng_wasm.wasm', import.meta.url);
describe.skipIf(!existsSync(binary))('upstream Rust oxipng WASM', () => {
  it('preserves pixels at every preset and recovers after invalid input', async () => {
    const optimize = await loadOxipngWasm(binary);
    const input = readFileSync(new URL('./files/fully_optimized.png', import.meta.url));
    const original = decodePng(input);
    expect(() => optimize(input, 7)).toThrow(/preset/);
    expect(() => optimize(new Uint8Array([1, 2, 3]), 0)).toThrow();
    for (let level = 0; level <= 6; level++) {
      const output = optimize(input, level);
      assertPngEqual(original, decodePng(output));
      expect(optimize(input, level)).toEqual(output);
    }
  });
});
