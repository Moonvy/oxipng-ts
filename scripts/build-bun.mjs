import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'bin');
const work = join(dist, '.bun');
const name = process.platform === 'win32' ? 'oxipng-ts-bun.exe' : 'oxipng-ts-bun';
const output = join(dist, name);
const pending = join(work, name);

try {
  const bun = process.env.BUN_BIN || 'bun';
  const version = spawnSync(bun, ['--version'], { encoding: 'utf8', timeout: 10_000 });
  if (version.error) throw new Error(`Bun not found: ${bun}. Install Bun 1.5+ (https://bun.sh) or set BUN_BIN.`, { cause: version.error });
  if (version.status !== 0) throw new Error(`Could not run ${bun} --version: ${version.stderr}`);
  const versionText = version.stdout.trim().split('\n')[0];
  // --aot 自 Bun 1.5 起提供，旧版本直接给出明确提示而不是让编译器报未知参数
  const [major, minor] = versionText.split('.').map(Number);
  if (major < 1 || (major === 1 && minor < 5)) throw new Error(`Bun ${versionText} does not support --aot; Bun 1.5+ is required.`);
  console.log(`build:bun: Bun ${versionText}`);

  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });

  // 与 tsn 一致：直接调用 cli-main.ts 的 run()，避免可执行文件里 import.meta.url 与 argv[1] 的入口判断失效
  const entry = join(work, 'bun-cli.ts');
  writeFileSync(entry, `import { run } from ${JSON.stringify(relative(work, join(root, 'src', 'cli-main.ts')))};\n\nprocess.exit(run(process.argv.slice(2)));\n`);

  const result = spawnSync(bun, ['build', entry, '--compile', '--aot', '--outfile', pending], {
    cwd: root, stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Bun AOT compilation failed (exit ${result.status ?? result.signal}).`);
  if (!statSync(pending).isFile()) throw new Error('Bun did not produce an executable.');

  chmodSync(pending, 0o755);
  const smoke = spawnSync(pending, ['--version'], { encoding: 'utf8', timeout: 30_000 });
  if (smoke.status !== 0 || !smoke.stdout.startsWith('oxipng-ts ')) {
    throw new Error(`Bun executable failed its version check: ${smoke.error?.message || smoke.stderr || smoke.stdout}`);
  }

  renameSync(pending, output);
  writeFileSync(`${output}.build.json`, JSON.stringify({
    compiler: 'bun',
    version: versionText,
    mode: 'AOT (bun build --compile --aot, embedded Bun runtime)',
    platform: process.platform,
    arch: process.arch,
    adapters: ['direct CLI entrypoint'],
    bytes: statSync(output).size,
  }, null, 2) + '\n');
  console.log(`build:bun: created dist/bin/${name} (${process.platform}-${process.arch}, ${(statSync(output).size / 1024 / 1024).toFixed(2)} MB)`);
} catch (error) {
  console.error(`build:bun: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (process.env.BUN_KEEP_BUILD === '1') console.log(`build:bun: retained ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
