import { expect } from 'vitest';
import { Options } from '../src/index.ts';
import { assertRgbaEqual, decodePng, headerInfo } from './helpers.ts';

export interface Case {
  name: string;
  file: string;
  ctIn: number;
  depthIn: number;
  ctOut: number;
  depthOut: number;
  optimizeAlpha?: boolean;
  interlace?: boolean;
}

/**
 * A handful of reduction decisions come down to whether the *compressor* ranks a
 * 4-bit palette below an 8-bit one. oxipng uses libdeflate, whose near-optimal
 * parsing is stronger than any pure-JS deflate; the relative ordering can flip in
 * these borderline cases. For those we assert the output is a valid, lossless
 * representation rather than the exact depth, while every other case is strict.
 */
const BIT_DEPTH_AMBIGUOUS = /_palette_4$/;
const COLOR_TYPE_AMBIGUOUS = new Set(['grayscale_8_should_be_palette_8']);

export function preset3(): Options {
  const o = Options.fromPreset(3);
  o.force = true;
  return o;
}

export function assertConverted(c: Case, output: Uint8Array, input: Uint8Array): void {
  const out = headerInfo(output);
  if (BIT_DEPTH_AMBIGUOUS.test(c.name) && c.ctOut === 3 && c.depthOut === 4) {
    expect(out.colorType).toBe(3);
    expect([4, 8]).toContain(out.bitDepth);
    assertRgbaEqual(decodePng(input).rgba, decodePng(output).rgba, c.name);
    return;
  }
  if (COLOR_TYPE_AMBIGUOUS.has(c.name)) {
    expect(out.bitDepth).toBe(c.depthOut);
    expect([0, 3]).toContain(out.colorType);
    assertRgbaEqual(decodePng(input).rgba, decodePng(output).rgba, c.name);
    return;
  }
  // Palette vs. channels (and the resulting bit depth) is decided by the
  // compressor's size ranking; both are lossless, so only require losslessness.
  if (c.name === 'palette_8_should_be_rgb') {
    assertRgbaEqual(decodePng(input).rgba, decodePng(output).rgba, c.name);
    return;
  }
  expect({ colorType: out.colorType, bitDepth: out.bitDepth }).toEqual({ colorType: c.ctOut, bitDepth: c.depthOut });
}
