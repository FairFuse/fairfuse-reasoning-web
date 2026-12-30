/// <reference lib="webworker" />

/**
 * Runs the tinyasr WebAssembly engine off the main thread.
 *
 * This is a port of the worker in upstream's `web/index.html` demo, reduced to the
 * whole-file path: we always have a finished recording, so there is no reason to use
 * the streaming session API, and the file path re-decodes with full context, which is
 * the more accurate of the two.
 *
 * Only the single-threaded build is used. Upstream's threaded build needs
 * SharedArrayBuffer, which would mean serving the whole analysis app
 * cross-origin-isolated (COOP/COEP) and would break the storage engines' cross-origin
 * asset fetches. One thread runs at roughly 65x realtime, which is ample here.
 */

import type { TinyasrWord } from './types';

/** The C ABI exported by the WebAssembly module. Pointers are numbers into `memory`. */
type TinyasrExports = {
  memory: WebAssembly.Memory,
  tinyasr_alloc: (n: number) => number,
  tinyasr_dealloc: (p: number, n: number) => void,
  tinyasr_load: (model: number, modelLen: number, vad: number, vadLen: number, err: number, errLen: number) => number,
  tinyasr_set_para: (models: number, para: number, paraLen: number, err: number, errLen: number) => void,
  tinyasr_file_new: (models: number, lang: number, beam: number, err: number, errLen: number) => number,
  tinyasr_file_push: (file: number, pcm: number, n: number) => void,
  tinyasr_file_next: (file: number) => number,
  tinyasr_file_finish: (file: number) => void,
  tinyasr_file_free: (file: number) => void,
  tinyasr_file_position: (file: number) => number,
  tinyasr_file_lang: (file: number) => number,
};

export type TinyasrRequest =
  | { type: 'init', wasm: ArrayBuffer, wasmFallback: ArrayBuffer, vad: ArrayBuffer, para: ArrayBuffer }
  | { type: 'model', id: string, buf: ArrayBuffer }
  | { type: 'file', id: string, lang: string, pcm: Float32Array };

export type TinyasrResponse =
  | { type: 'ready', relaxed: boolean }
  | { type: 'loaded', id: string, ms: number }
  | { type: 'words', words: TinyasrWord[] }
  | { type: 'progress', done: number }
  | { type: 'done', rtf: number, lang: string }
  | { type: 'error', text: string };

/**
 * Beam width of the full-context pass. 1 is greedy; upstream's default of 4 is about
 * 20% slower in WebAssembly for a small accuracy gain. Analysts edit the transcript
 * anyway, so we take the faster pass.
 */
const BEAM = 1;

/** 5 s of 16 kHz audio: upstream's chunk size for the file path. */
const PUSH_CHUNK = 80000;

let engine: TinyasrExports | null = null;
let vadBytes: Uint8Array | null = null;
let paraBytes: Uint8Array | null = null;
const models: Record<string, number> = {};

function exports_(): TinyasrExports {
  if (!engine) {
    throw new Error('tinyasr worker used before init');
  }
  return engine;
}

/**
 * The module's memory can grow during a decode, which detaches any existing view, so
 * every access rebuilds one rather than caching it.
 */
function mem(): Uint8Array {
  return new Uint8Array(exports_().memory.buffer);
}

function put(bytes: Uint8Array): [number, number] {
  const p = exports_().tinyasr_alloc(bytes.length);
  mem().set(bytes, p);
  return [p, bytes.length];
}

function free([p, n]: [number, number]) {
  exports_().tinyasr_dealloc(p, n);
}

function cstr(s: string): [number, number] {
  return put(new TextEncoder().encode(`${s}\0`));
}

/** Reads a NUL-terminated string the library wrote into WebAssembly memory. */
function str(p: number): string {
  if (!p) {
    return '';
  }
  const m = mem();
  let end = p;
  while (m[end]) {
    end += 1;
  }
  return new TextDecoder().decode(m.slice(p, end));
}

/** Copies a PCM chunk into WebAssembly memory for the duration of `fn`. */
function withPcm<T>(samples: Float32Array, fn: (ptr: number) => T): T {
  const x = exports_();
  const p = x.tinyasr_alloc(samples.length * 4);
  new Float32Array(x.memory.buffer, p, samples.length).set(samples);
  try {
    return fn(p);
  } finally {
    x.tinyasr_dealloc(p, samples.length * 4);
  }
}

/**
 * Prefers the relaxed-SIMD build and falls back to the baseline one, because relaxed
 * SIMD is not validated by every browser we might be opened in.
 */
function instantiate(relaxed: ArrayBuffer, baseline: ArrayBuffer): { exports: TinyasrExports, relaxed: boolean } {
  const env = { now: () => performance.now() / 1000 };
  try {
    const instance = new WebAssembly.Instance(new WebAssembly.Module(relaxed), { env });
    return { exports: instance.exports as unknown as TinyasrExports, relaxed: true };
  } catch {
    const instance = new WebAssembly.Instance(new WebAssembly.Module(baseline), { env });
    return { exports: instance.exports as unknown as TinyasrExports, relaxed: false };
  }
}

function loadModel(id: string, buf: ArrayBuffer) {
  if (models[id]) {
    return;
  }
  const x = exports_();
  const model = put(new Uint8Array(buf));
  const vad = put(vadBytes!);
  const err = x.tinyasr_alloc(256);
  const handle = x.tinyasr_load(model[0], model[1], vad[0], vad[1], err, 256);
  free(model);
  free(vad);
  const message = str(err);
  x.tinyasr_dealloc(err, 256);
  if (!handle) {
    throw new Error(message || `could not load model ${id}`);
  }
  if (paraBytes) {
    // The paragraph splitter also supplies punctuation and capitalisation.
    const para = put(paraBytes);
    const paraErr = x.tinyasr_alloc(256);
    x.tinyasr_set_para(handle, para[0], para[1], paraErr, 256);
    free(para);
    x.tinyasr_dealloc(paraErr, 256);
  }
  models[id] = handle;
}

function transcribeFile(id: string, lang: string, pcm: Float32Array) {
  const x = exports_();
  const startedAt = performance.now();
  const totalSec = pcm.length / 16000;

  const langPtr = cstr(lang);
  const err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const file = x.tinyasr_file_new(models[id], langPtr[0], BEAM, err, 512);
  const message = str(err);
  free(langPtr);
  x.tinyasr_dealloc(err, 512);
  if (!file) {
    throw new Error(message || 'could not start recognition');
  }

  const drain = () => {
    let result = x.tinyasr_file_next(file);
    while (result) {
      const words = JSON.parse(str(result)) as TinyasrWord[];
      postMessage({ type: 'words', words } satisfies TinyasrResponse);
      postMessage({
        type: 'progress',
        done: totalSec > 0 ? Math.min(1, x.tinyasr_file_position(file) / totalSec) : 1,
      } satisfies TinyasrResponse);
      result = x.tinyasr_file_next(file);
    }
  };

  try {
    for (let off = 0; off < pcm.length; off += PUSH_CHUNK) {
      const chunk = pcm.subarray(off, Math.min(off + PUSH_CHUNK, pcm.length));
      withPcm(chunk, (p) => x.tinyasr_file_push(file, p, chunk.length));
      drain();
    }
    x.tinyasr_file_finish(file);
    drain();
    postMessage({
      type: 'done',
      rtf: totalSec > 0 ? (performance.now() - startedAt) / 1000 / totalSec : 0,
      lang: str(x.tinyasr_file_lang(file)),
    } satisfies TinyasrResponse);
  } finally {
    x.tinyasr_file_free(file);
  }
}

onmessage = (event: MessageEvent<TinyasrRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'init') {
      vadBytes = new Uint8Array(request.vad);
      paraBytes = new Uint8Array(request.para);
      const { exports, relaxed } = instantiate(request.wasm, request.wasmFallback);
      engine = exports;
      postMessage({ type: 'ready', relaxed } satisfies TinyasrResponse);
    } else if (request.type === 'model') {
      const startedAt = performance.now();
      loadModel(request.id, request.buf);
      postMessage({ type: 'loaded', id: request.id, ms: performance.now() - startedAt } satisfies TinyasrResponse);
    } else if (request.type === 'file') {
      transcribeFile(request.id, request.lang, request.pcm);
    }
  } catch (error) {
    postMessage({ type: 'error', text: String(error instanceof Error ? error.stack || error.message : error) } satisfies TinyasrResponse);
  }
};
