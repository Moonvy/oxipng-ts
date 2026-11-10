import { describe, expect, it } from 'vitest';
import { optimizeFromMemory } from '../src/index.ts';
import { decodePng, headerInfo, readFixture } from './helpers.ts';
import { assertConverted, preset3, type Case } from './reduction-helpers.ts';
import cases from './reduction-cases.json';

describe('reduction (mirrors tests/reduction.rs)', () => {
  it('reduces the default palette fixture to 4-bit', () => {
    const input = readFixture('palette_8_should_be_palette_4.png');
    const output = optimizeFromMemory(input, preset3());
    expect(headerInfo(output).bitDepth).toBe(4);
  });

  for (const c of cases.reduction as Case[]) {
    it(c.name, () => {
      const input = readFixture(c.file);
      const opts = preset3();
      opts.optimizeAlpha = c.optimizeAlpha ?? false;

      const inHeader = headerInfo(input);
      expect({ colorType: inHeader.colorType, bitDepth: inHeader.bitDepth, interlaced: inHeader.interlaced }).toEqual({
        colorType: c.ctIn,
        bitDepth: c.depthIn,
        interlaced: false,
      });

      const output = optimizeFromMemory(input, opts);
      assertConverted(c, output, input);
      expect(() => decodePng(output)).not.toThrow();
    });
  }
});
