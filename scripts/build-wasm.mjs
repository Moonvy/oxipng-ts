import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const crate = fileURLToPath(new URL('../benchmark/oxipng-wasm/', import.meta.url));
const env = { ...process.env, CARGO_TARGET_DIR: join(crate, 'target') };
// Apple ar cannot index WebAssembly symbols; prefer LLVM's archiver.
if (!env.AR_wasm32_unknown_unknown && !env.AR) {
  const llvmAr = ['/opt/homebrew/opt/llvm/bin/llvm-ar', '/usr/local/opt/llvm/bin/llvm-ar'].find(existsSync);
  env.AR_wasm32_unknown_unknown = llvmAr || 'llvm-ar';
}
const result = spawnSync('cargo', ['build', '--locked', '--release', '--target', 'wasm32-unknown-unknown', '--manifest-path', join(crate, 'Cargo.toml')], {
  stdio: 'inherit',
  env,
});
if (result.error) throw result.error;
if (result.status !== 0) {
  console.error('WASM build failed. Install Rust, clang with WebAssembly support, and `rustup target add wasm32-unknown-unknown`.');
  process.exit(result.status || 1);
}
mkdirSync(join(crate, 'dist'), { recursive: true });
copyFileSync(join(crate, 'target/wasm32-unknown-unknown/release/oxipng_wasm.wasm'), join(crate, 'dist/oxipng_wasm.wasm'));
console.log('Built benchmark/oxipng-wasm/dist/oxipng_wasm.wasm (Rust oxipng 10.1.0)');
