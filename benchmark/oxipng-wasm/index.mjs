import { readFile } from 'node:fs/promises';

export async function loadOxipngWasm(path = new URL('./dist/oxipng_wasm.wasm', import.meta.url)) {
  const { instance } = await WebAssembly.instantiate(await readFile(path), {});
  const api = instance.exports;
  return (input, level) => {
    if (!Number.isInteger(level) || level < 0 || level > 6) throw new RangeError('preset must be between 0 and 6');
    const ptr = api.alloc(input.length);
    try {
      new Uint8Array(api.memory.buffer, ptr, input.length).set(input);
      const status = api.optimize(ptr, input.length, level);
      const output = new Uint8Array(api.memory.buffer, api.result_ptr(), api.result_len()).slice();
      if (status !== 0) throw new Error(new TextDecoder().decode(output));
      return output;
    } finally {
      api.dealloc(ptr, input.length);
    }
  };
}
