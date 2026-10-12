#!/usr/bin/env node
import { mkdirSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { cpus } from 'node:os';
import { loadOxipngWasm } from './oxipng-wasm/index.mjs';
import { assertPngEqual, decodePng } from './verify.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const settings = { runs: 3, warmup: 1, 'sample-dir': join(here, 'sample'), 'output-dir': here };
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 2) {
  const key = args[i].slice(2);
  if (!args[i].startsWith('--') || !(key in settings) || args[i + 1] === undefined) throw new Error(`Unknown or incomplete option: ${args[i]}`);
  settings[key] = ['runs', 'warmup'].includes(key) ? Number(args[i + 1]) : resolve(args[i + 1]);
}
for (const key of ['runs', 'warmup']) {
  if (!Number.isSafeInteger(settings[key]) || settings[key] < (key === 'runs' ? 1 : 0)) throw new Error(`Invalid --${key}`);
}
const wasmPath = join(here, 'oxipng-wasm/dist/oxipng_wasm.wasm');
const wasm = await loadOxipngWasm(wasmPath).catch(error => { throw new Error('Run `npm run build:wasm` first', { cause: error }); });
const ts = await import('../dist/js/index.js');
ts.setLogLevel(ts.LogLevel.Off);
const files = readdirSync(settings['sample-dir']).filter(name => /\.png$/i.test(name)).sort();
if (!files.length) throw new Error('No PNG samples found');
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const rows = [];
for (const name of files) {
  const input = readFileSync(join(settings['sample-dir'], name));
  const original = decodePng(input);
  for (let level = 0; level <= 6; level++) {
    const opts = ts.Options.fromPreset(level);
    const cases = [
      { name: 'ts', run: () => ts.oxipngSync(input, opts), samplesMs: [], output: null },
      { name: 'wasm', run: () => wasm(input, level), samplesMs: [], output: null },
    ];
    const verify = (item, output) => {
      assertPngEqual(original, decodePng(output));
      const bytes = Buffer.from(output);
      if (item.output && !item.output.equals(bytes)) throw new Error(`${name} -o ${level} ${item.name}: nondeterministic output`);
      item.output = bytes;
    };
    for (let i = 0; i < settings.warmup; i++) for (const item of cases) verify(item, item.run());
    for (let round = 0; round < settings.runs; round++) {
      for (const item of (round + level + rows.length) % 2 ? [...cases].reverse() : cases) {
        console.log(`${name} -o ${level} ${item.name}: round ${round + 1}/${settings.runs}`);
        const start = performance.now();
        const output = item.run();
        item.samplesMs.push(performance.now() - start);
        verify(item, output);
      }
    }
    const row = { name, level, inputBytes: input.length };
    for (const item of cases) row[item.name] = { bytes: item.output.length, medianMs: median(item.samplesMs), minMs: Math.min(...item.samplesMs), samplesMs: item.samplesMs };
    rows.push(row);
    console.log(`${name} -o ${level}: TS ${row.ts.bytes} B / ${row.ts.medianMs.toFixed(2)} ms; WASM ${row.wasm.bytes} B / ${row.wasm.medianMs.toFixed(2)} ms`);
  }
}
const totals = Array.from({ length: 7 }, (_, level) => {
  const matching = rows.filter(row => row.level === level);
  const total = { level, inputBytes: matching.reduce((sum, row) => sum + row.inputBytes, 0) };
  for (const engine of ['ts', 'wasm']) total[engine] = { bytes: matching.reduce((sum, row) => sum + row[engine].bytes, 0), medianMs: matching.reduce((sum, row) => sum + row[engine].medianMs, 0) };
  total.tsSizeRatio = total.ts.bytes / total.wasm.bytes;
  total.tsTimeRatio = total.ts.medianMs / total.wasm.medianMs;
  return total;
});
const summary = { generatedAt: new Date().toISOString(), environment: { node: process.version, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model }, oxipngTs: JSON.parse(readFileSync(join(here, '../package.json'))).version, oxipngWasm: { rustOxipng: '10.1.0', target: 'wasm32-unknown-unknown', parallel: false, deflater: 'libdeflate', moduleBytes: statSync(wasmPath).size }, options: { ...settings, levels: [0, 1, 2, 3, 4, 5, 6] }, totals, rows };
const header = '| File | Preset | TS bytes | WASM bytes | TS ms | WASM ms | TS/WASM size | TS/WASM time |';
const format = row => `| ${row.name ?? '**Total**'} | ${row.level} | ${row.ts.bytes} | ${row.wasm.bytes} | ${row.ts.medianMs.toFixed(2)} | ${row.wasm.medianMs.toFixed(2)} | ${(row.ts.bytes / row.wasm.bytes).toFixed(3)}× | ${(row.ts.medianMs / row.wasm.medianMs).toFixed(3)}× |`;
const report = ['# oxipng-ts vs Rust oxipng WASM', '', `Generated: ${summary.generatedAt}`, '', `Rust oxipng 10.1.0, single-thread libdeflate, WASM module ${summary.oxipngWasm.moduleBytes} bytes.`, `Median of ${settings.runs} runs after ${settings.warmup} warmups per file/preset/engine. Alternating engine order.`, 'Synchronous API timing includes WASM input/output copies; excludes module initialization, file I/O and validation. Total time sums per-file medians.', 'Full-depth pixels, APNG frames/controls and deterministic output are checked outside timing. Both engines retain default metadata behavior; output bytes need not match.', 'Ratios above 1 mean TS is larger/slower. Module size is separate from optimized PNG size.', '', '## Totals', '', header, '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |', ...totals.map(format), '', '## Per-file results', '', header, '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |', ...rows.map(format), ''].join('\n');
mkdirSync(settings['output-dir'], { recursive: true });
writeFileSync(join(settings['output-dir'], 'wasm-results.json'), JSON.stringify(summary, null, 2) + '\n');
writeFileSync(join(settings['output-dir'], 'WASM-REPORT.md'), report);
console.table(totals.map(row => ({ level: row.level, tsBytes: row.ts.bytes, wasmBytes: row.wasm.bytes, tsMs: row.ts.medianMs.toFixed(2), wasmMs: row.wasm.medianMs.toFixed(2), sizeRatio: row.tsSizeRatio.toFixed(3), timeRatio: row.tsTimeRatio.toFixed(3) })));
