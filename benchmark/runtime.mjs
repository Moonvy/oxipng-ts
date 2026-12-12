#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { createProgress } from './progress.mjs';
import { assertPngEqual, decodePng } from './verify.mjs';
import { median, formatBytes, formatMs, table, bars } from './runtime-format.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const settings = { levels: [2], runs: 3, warmup: 0, 'sample-dir': join(here, 'sample'), 'output-dir': here };
const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: npm run benchmark:runtime -- [--opt 0–6 | --levels 0,1,2,3,4,5,6] [--runs 3] [--warmup 0] [--sample-dir DIR] [--output-dir DIR]\nRequires Rust oxipng, Node, Bun and Deno. Overrides: OXIPNG_BIN, NODE_BIN, BUN_BIN, DENO_BIN. Set BUN_AOT_BIN to include an AOT executable and BUN_AOT_VERSION to label it.');
  process.exit(0);
}
if (args.includes('--opt') && args.includes('--levels')) throw new Error('Use either --opt or --levels');
for (let i = 0; i < args.length; i += 2) {
  const key = args[i].slice(2);
  if (!args[i].startsWith('--') || (key !== 'opt' && !(key in settings)) || args[i + 1] === undefined) throw new Error(`Unknown or incomplete option: ${args[i]}`);
  if (key === 'opt' || key === 'levels') {
    if (!/^[0-6](,[0-6])*$/.test(args[i + 1]) || (key === 'opt' && args[i + 1].length !== 1)) throw new Error('Presets must be 0–6');
    settings.levels = [...new Set(args[i + 1].split(',').map(Number))];
  } else settings[key] = ['runs', 'warmup'].includes(key) ? Number(args[i + 1]) : resolve(args[i + 1]);
}
for (const key of ['runs', 'warmup']) if (!Number.isSafeInteger(settings[key]) || settings[key] < (key === 'runs' ? 1 : 0)) throw new Error(`Invalid --${key}`);
const cli = join(root, 'dist/js/cli.js');
if (!existsSync(cli)) throw new Error('Run npm run build:ts first');
const version = bin => {
  const result = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 10_000 });
  if (result.status !== 0) throw new Error(`Cannot run ${bin}: ${result.error?.message || result.stderr || result.status}`);
  return result.stdout.trim().split('\n')[0];
};
const rustCandidates = process.env.OXIPNG_BIN ? [process.env.OXIPNG_BIN] : [join(root, 'dist/bin/oxipng'), 'oxipng', join(homedir(), '.local/bin/oxipng'), '/opt/homebrew/bin/oxipng', '/usr/local/bin/oxipng'];
let rust;
for (const bin of rustCandidates) { try { rust = { bin, version: version(bin) }; break; } catch {} }
if (!rust) throw new Error('Install Rust oxipng or set OXIPNG_BIN');
const engines = [
  { id: 'rust', label: 'Rust', ...rust, prefix: ['--threads', '1'] },
  { id: 'node', label: 'Node', bin: process.env.NODE_BIN || process.execPath, prefix: [cli] },
  { id: 'bun', label: 'Bun', bin: process.env.BUN_BIN || 'bun', prefix: [cli] },
  { id: 'deno', label: 'Deno', bin: process.env.DENO_BIN || 'deno', prefix: ['run', '--no-remote', '--no-npm', '--allow-read', '--allow-write', cli] },
];
if (process.env.BUN_AOT_BIN) engines.push({ id: 'bun-aot', label: 'Bun AOT', bin: process.env.BUN_AOT_BIN, prefix: [], version: process.env.BUN_AOT_VERSION || 'AOT executable' });
for (const engine of engines) engine.version ??= version(engine.bin);
const files = readdirSync(settings['sample-dir']).filter(name => /\.(png|apng)$/i.test(name)).sort();
if (!files.length) throw new Error('No PNG/APNG samples found');
console.log('\n  OXIPNG RUNTIME BENCHMARK\n');
console.log(table(['Engine', 'Version', 'Executable'], engines.map(e => [e.label, e.version, e.bin])));
console.log(`\n  ${files.length} images · presets ${settings.levels.join(', ')} · ${settings.runs} runs · ${settings.warmup} warmups\n  Fresh process CLI time, including startup and I/O; median per file. Rust: 1 thread.\n`);
const progress = createProgress(engines.length * (3 + files.length * settings.levels.length * (settings.runs + settings.warmup)));
const controller = new AbortController();
const interrupt = () => controller.abort();
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);
const work = mkdtempSync(join(tmpdir(), 'oxipng-runtime-'));
const rows = [];
async function run(engine, file, level, output, label) {
  rmSync(output, { force: true });
  progress.begin(label);
  const start = performance.now();
  try {
    await new Promise((resolveRun, reject) => {
      const child = spawn(engine.bin, [...engine.prefix, '-o', String(level), '--out', output, file], { stdio: ['ignore', 'ignore', 'pipe'], signal: controller.signal });
      let stderr = '';
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-65536); });
      child.once('error', reject);
      child.once('close', (code, signal) => code === 0 ? resolveRun() : reject(new Error(`${engine.label}: ${stderr.trim() || `exit ${code}, signal ${signal}`}`)));
    });
    return performance.now() - start;
  } finally { progress.end(); progress.complete(); }
}
try {
  const startupFile = join(root, 'test/files/fully_optimized.png');
  const startupOriginal = decodePng(readFileSync(startupFile));
  for (const engine of engines) {
    engine.startupSamplesMs = [];
    for (let round = 0; round < 3; round++) {
      const output = join(work, `${engine.id}.png`);
      engine.startupSamplesMs.push(await run(engine, startupFile, 0, output, `Startup · ${engine.label} · ${round + 1}/3`));
      assertPngEqual(startupOriginal, decodePng(readFileSync(output)));
    }
    engine.startupMs = median(engine.startupSamplesMs);
  }
  for (const [fileIndex, name] of files.entries()) {
    const file = join(settings['sample-dir'], name);
    const input = readFileSync(file);
    const original = decodePng(input);
    for (const level of settings.levels) {
      const samples = Object.fromEntries(engines.map(e => [e.id, []]));
      const outputs = {};
      for (let round = -settings.warmup; round < settings.runs; round++) {
        // Rotate engines to reduce fixed-order bias.
        const offset = ((round + settings.warmup + fileIndex + level) % engines.length);
        const order = [...engines.slice(offset), ...engines.slice(0, offset)];
        for (const engine of order) {
          const output = join(work, `${engine.id}.png`);
          const ms = await run(engine, file, level, output, `${name} -o ${level} · ${engine.label} · ${round < 0 ? 'warmup' : `${round + 1}/${settings.runs}`}`);
          const bytes = readFileSync(output);
          assertPngEqual(original, decodePng(bytes));
          if (outputs[engine.id] && !outputs[engine.id].equals(bytes)) throw new Error(`${name} -o ${level}: ${engine.label} output is nondeterministic`);
          outputs[engine.id] = bytes;
          if (round >= 0) samples[engine.id].push(ms);
        }
        for (const id of ['bun', 'deno', ...(process.env.BUN_AOT_BIN ? ['bun-aot'] : [])]) if (!outputs.node.equals(outputs[id])) throw new Error(`${name} -o ${level}: ${id} output differs from Node`);
      }
      const measurements = Object.fromEntries(engines.map(e => [e.id, { bytes: outputs[e.id].length, medianMs: median(samples[e.id]), samplesMs: samples[e.id] }]));
      rows.push({ name, level, inputBytes: input.length, measurements });
      progress.log(`  ✓ ${name} -o ${level}\n` + table(['Engine', 'Output', 'CLI time'], engines.map(e => [e.label, formatBytes(measurements[e.id].bytes), formatMs(measurements[e.id].medianMs)])));
    }
  }
  const totals = settings.levels.map(level => {
    const matches = rows.filter(row => row.level === level);
    return { level, inputBytes: matches.reduce((sum, row) => sum + row.inputBytes, 0), measurements: Object.fromEntries(engines.map(e => [e.id, { bytes: matches.reduce((sum, row) => sum + row.measurements[e.id].bytes, 0), medianMs: matches.reduce((sum, row) => sum + row.measurements[e.id].medianMs, 0) }])) };
  });
  const terminal = [];
  terminal.push('\n  STARTUP · 1×1 PNG, -o 0, median of 3 fresh processes\n' + table(['Engine', 'Startup'], engines.map(e => [e.label, formatMs(e.startupMs)])));
  for (const total of totals) {
    const node = total.measurements.node;
    terminal.push(`\n  TOTAL · -o ${total.level} · ${files.length} images\n` + table(['Engine', 'Output', 'Saved', 'CLI time', 'Time / Node'], engines.map(e => {
      const m = total.measurements[e.id];
      return [e.label, formatBytes(m.bytes), `${((1 - m.bytes / total.inputBytes) * 100).toFixed(2)}%`, formatMs(m.medianMs), `${(m.medianMs / node.medianMs).toFixed(2)}×`];
    })));
    const width = Math.max(8, Math.min(36, (process.stdout.columns || 100) - 42));
    for (const [key, title, formatter] of [['medianMs', 'CLI TIME', formatMs], ['bytes', 'OUTPUT SIZE', formatBytes]]) terminal.push(bars(title, engines.map(e => ({ label: e.label, value: total.measurements[e.id][key] })), formatter, width));
  }
  const display = terminal.join('\n') + '\n';
  console.log(display);
  const summary = { generatedAt: new Date().toISOString(), environment: { platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model }, options: { ...settings, rustThreads: 1, aggregation: 'median', startupRuns: 3, startupPreset: 0, timing: 'fresh-process CLI including startup and I/O' }, engines, totals, rows };
  mkdirSync(settings['output-dir'], { recursive: true });
  writeFileSync(join(settings['output-dir'], 'runtime-results.json'), JSON.stringify(summary, null, 2) + '\n');
  writeFileSync(join(settings['output-dir'], 'RUNTIME-REPORT.txt'), `Generated: ${summary.generatedAt}\nHost: ${summary.environment.platform}/${summary.environment.arch}, ${summary.environment.cpu}\n${table(['Engine', 'Version'], engines.map(e => [e.label, e.version]))}\nPresets: ${settings.levels.join(', ')}; ${settings.runs} runs; ${settings.warmup} warmups; sum of per-file medians.\nRust: 1 thread; startup included, not subtracted. JS output parity and full-depth pixels/APNG controls validated outside timing.\n${display}`);
  console.log(`  Reports: ${join(settings['output-dir'], 'RUNTIME-REPORT.txt')}\n           ${join(settings['output-dir'], 'runtime-results.json')}\n`);
} catch (error) {
  console.error(`\n  ✗ ${controller.signal.aborted ? 'Interrupted; reports were not updated.' : error.message}`);
  process.exitCode = controller.signal.aborted ? 130 : 1;
} finally {
  progress.end();
  rmSync(work, { recursive: true, force: true });
  process.removeListener('SIGINT', interrupt);
  process.removeListener('SIGTERM', interrupt);
}
