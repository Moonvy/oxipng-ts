import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'bin');
const work = join(dist, '.tsn');
const name = process.platform === 'win32' ? 'oxipng-ts-tsn.exe' : 'oxipng-ts-tsn';
const output = join(dist, name);
const pending = join(work, name);

// 优先读取环境变量 TSN_BIN，其次 PATH 中的 tsn，最后回退到默认安装位置 ~/.local/bin/tsn
function resolveTsnBin() {
  if (process.env.TSN_BIN) return process.env.TSN_BIN;
  const inPath = spawnSync('tsn', ['--version'], { encoding: 'utf8', timeout: 10_000 });
  if (inPath.status === 0) return 'tsn';
  const localBin = join(homedir(), '.local', 'bin', 'tsn');
  if (existsSync(localBin)) return localBin;
  return 'tsn';
}

// tsn 0.1.0 尚未实现 node:util 的 parseArgs，在构建临时目录中以等价纯 TS 实现替换
const PARSE_ARGS_POLYFILL = `
type TsnOption = { type: 'string' | 'boolean'; short?: string; multiple?: boolean };
function parseArgs(config: { args: string[]; options: Record<string, TsnOption>; allowPositionals: boolean; strict: boolean }) {
  const values: Record<string, string | boolean | boolean[]> = {};
  const positionals: string[] = [];
  const args = config.args;
  let positionalOnly = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (positionalOnly || arg === '-' || !arg.startsWith('-')) { positionals.push(arg); continue; }
    if (arg === '--') { positionalOnly = true; continue; }
    const long = arg.startsWith('--');
    const equal = long ? arg.indexOf('=') : -1;
    const letters = long ? [equal < 0 ? arg.slice(2) : arg.slice(2, equal)] : arg.slice(1).split('');
    for (let j = 0; j < letters.length; j++) {
      const letter = letters[j];
      let name = letter;
      if (!long) {
        name = '';
        for (const key of Object.keys(config.options)) if (config.options[key].short === letter) { name = key; break; }
      }
      if (!Object.hasOwn(config.options, name)) throw new Error(\`Unknown option '\${long ? '--' : '-'}\${letter}'\`);
      const spec = config.options[name];
      if (!spec || (spec.type !== 'boolean' && spec.type !== 'string')) throw new Error(\`Unknown option '\${long ? '--' : '-'}\${letter}'\`);
      if (spec.type === 'boolean') {
        if (equal >= 0) throw new Error(\`Option --\${name} does not take an argument\`);
        if (spec.multiple) {
          const previous = values[name];
          values[name] = Array.isArray(previous) ? [...previous, true] : [true];
        } else values[name] = true;
      } else {
        let value: string;
        if (equal >= 0) value = arg.slice(equal + 1);
        else if (!long && j + 1 < letters.length) { value = letters.slice(j + 1).join(''); j = letters.length; }
        else {
          if (i + 1 >= args.length || args[i + 1].startsWith('-')) throw new Error(\`Option --\${name} requires an argument\`);
          value = args[++i];
        }
        values[name] = value;
      }
    }
  }
  return { values, positionals };
}
`.trim();

// tsn 0.5.3 在 macOS 上把 'w' 译成 Linux 的 open 常量（0x241）：0x200 在 macOS 是 O_CREAT 而非 O_TRUNC，
// 因此覆盖更长的旧文件时会残留尾部。写入后按实际长度裁剪；只在文件确实更长时裁剪，避免对 /dev/null 等设备报错
const TRUNCATE_AFTER_WRITE = `writeFileSync(outputPath, optimizedOutput);
      if (statSync(outputPath).size > optimizedOutput.length) truncateSync(outputPath, optimizedOutput.length);`;

// 每个文件需要的源码替换，锚点必须恰好出现一次，防止 src/ 改动后适配静默失效
const SOURCE_ADAPTERS = {
  'cli-main.ts': [["import { parseArgs } from 'node:util';", PARSE_ARGS_POLYFILL]],
  'node.ts': [
    ['  statSync,\n', '  statSync,\n  truncateSync,\n'],
    ['writeFileSync(outputPath, optimizedOutput);', TRUNCATE_AFTER_WRITE],
  ],
};

function tsnCompatibleSource(relative, source) {
  for (const [anchor, replacement] of SOURCE_ADAPTERS[relative] ?? []) {
    if (source.split(anchor).length !== 2) {
      throw new Error(`${relative} anchor changed (${JSON.stringify(anchor)}); review the tsn adapter.`);
    }
    // 用函数形式返回替换内容，避免其中的 $ 被当作替换模式
    source = source.replace(anchor, () => replacement);
  }
  return source;
}

// 复制 src/ 到临时构建目录并剔除其他原生编译器的专用适配目录
function prepareSources(relative = '') {
  for (const entry of readdirSync(join(root, 'src', relative), { withFileTypes: true })) {
    const next = join(relative, entry.name);
    if (entry.isDirectory()) {
      if (!['scriptc', 'porffor', 'perry'].includes(entry.name)) prepareSources(next);
      continue;
    }
    if (!entry.name.endsWith('.ts')) continue;
    const source = readFileSync(join(root, 'src', next), 'utf8');
    const target = join(work, 'src', next);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, tsnCompatibleSource(next, source));
  }
}

try {
  const tsn = resolveTsnBin();
  const env = { ...process.env, TSN_NO_TELEMETRY: '1' };
  const version = spawnSync(tsn, ['--version'], { encoding: 'utf8', env });
  if (version.error) throw new Error(`tsn not found: ${tsn}. Install tsn (https://tsn.build) or set TSN_BIN.`, { cause: version.error });
  if (version.status !== 0) throw new Error(`Could not run ${tsn} --version: ${version.stderr}`);
  const versionText = version.stdout.trim().split('\n')[0];
  console.log(`build:tsn: ${versionText}`);

  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  prepareSources();

  // 原生可执行文件直接从 cli-main.ts 的 run() 进入，避免 import.meta.url 与 argv[1] 路径比对失效
  const entry = join(work, 'src', 'tsn-cli.ts');
  writeFileSync(entry, "import { run } from './cli-main.ts';\n\nprocess.exit(run(process.argv.slice(2)));\n");

  // tsn 0.5 起默认使用 Forge 后端（面向快速开发构建），--release 才走 C 后端并由 clang 优化，与 benchmark 口径一致
  const buildArgs = ['build', '--release', entry, '-o', pending];
  // macOS arm64 的 Mach-O chained fixups 会截断 tsn 静态对象全局初始化里的 64 位 NaN-boxing 高位偏移，需禁用 fixup chains
  if (process.platform === 'darwin') {
    buildArgs.push('--cc-flag', '-Wl,-no_fixup_chains');
  }
  const result = spawnSync(tsn, buildArgs, {
    cwd: root, stdio: 'inherit', env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`tsn compilation failed (exit ${result.status ?? result.signal}).`);
  if (!statSync(pending).isFile()) throw new Error('tsn did not produce a native executable.');

  chmodSync(pending, 0o755);
  const packageVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  const smoke = spawnSync(pending, ['--version'], { encoding: 'utf8', timeout: 30_000 });
  if (smoke.status !== 0 || smoke.stdout !== `oxipng-ts ${packageVersion}\n`) {
    throw new Error(`tsn executable failed its version check: ${smoke.error?.message || smoke.stderr || smoke.stdout}`);
  }

  renameSync(pending, output);
  writeFileSync(`${output}.build.json`, JSON.stringify({
    compiler: 'tsn',
    version: versionText,
    mode: 'native (AOT TypeScript -> C -> clang)',
    platform: process.platform,
    arch: process.arch,
    adapters: [
      'node:util parseArgs polyfill',
      'direct CLI entrypoint',
      'truncate after writeFileSync',
      ...(process.platform === 'darwin' ? ['darwin -Wl,-no_fixup_chains linker flag'] : []),
    ],
    bytes: statSync(output).size,
  }, null, 2) + '\n');
  console.log(`build:tsn: created dist/bin/${name} (${process.platform}-${process.arch}, ${(statSync(output).size / 1024 / 1024).toFixed(2)} MB)`);
} catch (error) {
  console.error(`build:tsn: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (process.env.TSN_KEEP_BUILD === '1') console.log(`build:tsn: retained ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
