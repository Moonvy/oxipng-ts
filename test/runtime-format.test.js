import { describe, expect, it } from 'vitest';
import { bars, median, table } from '../benchmark/runtime-format.mjs';

describe('runtime benchmark output', () => {
  it('uses medians without mutating measured samples', () => {
    const samples = [9, 1, 5, 3];
    expect(median(samples)).toBe(4);
    expect(median([9, 1, 5])).toBe(5);
    expect(samples).toEqual([9, 1, 5, 3]);
  });
  it('scales chart bars against the largest value, including zero totals', () => {
    const chart = bars('TIME', [{ label: 'Node', value: 10 }, { label: 'Bun', value: 5 }], String, 10);
    expect(chart).toContain('██████████');
    expect(chart.split('\n').find(line => line.includes('Bun')).match(/█/g)).toHaveLength(5);
    expect(bars('EMPTY', [{ label: 'Rust', value: 0 }], String)).not.toContain('█');
    expect(chart).not.toContain('\u001b');
  });
  it('aligns columns with long values', () => {
    const output = table(['Engine', 'Bytes'], [['Rust', '123456789'], ['Deno', '12']]);
    const lines = output.split('\n');
    expect(lines[0].indexOf('│')).toBe(lines[2].indexOf('│'));
    expect(lines[2].length).toBe(lines[3].length);
  });
});
