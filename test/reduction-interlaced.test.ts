import { describe, expect, it } from 'vitest';
import { optimizeFromMemory } from '../src/index.ts';
import { decodePng, headerInfo, readFixture } from './helpers.ts';
import { assertConverted, preset3, type Case } from './reduction-helpers.ts';
import cases from './reduction-cases.json';

// Split from reduction.test.ts so the two suites run in parallel workers.
describe('interlaced reductions (mirrors tests/interlaced.rs)', () => {
  for (const c of cases.interlaced as Case[]) {
    it(c.name, () => {
      const input = readFixture(c.file);
      const opts = preset3();
      opts.interlace = null;

      const inHeader = headerInfo(input);
      expect({ colorType: inHeader.colorType, bitDepth: inHeader.bitDepth, interlaced: inHeader.interlaced }).toEqual({
        colorType: c.ctIn,
        bitDepth: c.depthIn,
        interlaced: true,
      });

      const output = optimizeFromMemory(input, opts);
      assertConverted(c, output, input);
      expect(() => decodePng(output)).not.toThrow();
    });
  }
});
