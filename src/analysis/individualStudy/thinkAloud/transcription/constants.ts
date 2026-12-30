/**
 * tinyasr (https://github.com/dkaraush/tinyasr), Apache-2.0: a Zipformer speech
 * recogniser compiled to WebAssembly. We use it to transcribe a task's audio in the
 * analyst's browser, on demand, so that coding does not depend on a storage engine
 * having generated a transcript server-side.
 *
 * Assets are fetched from the upstream repository pinned to a commit, rather than
 * vendored: the model alone is ~32 MB, which AGENTS.md keeps out of this repository.
 * raw.githubusercontent.com serves them with `access-control-allow-origin: *`.
 */

/** Pinned so a model and the engine that loads it can never drift apart. */
export const TINYASR_COMMIT = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84';

export const TINYASR_BASE_URL = `https://raw.githubusercontent.com/dkaraush/tinyasr/${TINYASR_COMMIT}`;

/**
 * The engine, the voice-activity detector and the paragraph splitter. `wasmRelaxed`
 * uses relaxed SIMD and is preferred; `wasm` is the baseline fallback. Both are
 * single-threaded builds — the threaded build needs SharedArrayBuffer, which would
 * require COOP/COEP headers on the whole app.
 */
export const TINYASR_ENGINE_ASSETS = {
  wasmRelaxed: 'web/tinyasr-relaxed.wasm',
  wasm: 'web/tinyasr.wasm',
  vad: 'models/silero_vad.onnx.gz',
  para: 'models/tinypar.tpar.gz',
} as const;

export type TinyasrModel = {
  /** Identifies the model to the worker and in the asset cache. */
  id: string,
  path: string,
  label: string,
  /** BCP-47 subtags the model can be asked to decode; the first is the default. */
  langs: string[],
  /** Compressed download size, for the confirmation prompt. */
  bytes: number,
};

/**
 * A subset of upstream's models. tinyasr ships ~40 of them covering 75 languages;
 * these are the ones likely to be wanted for think-aloud sessions. Add more as needed —
 * the file names are listed under `models/` in the pinned tree.
 */
export const TINYASR_MODELS: TinyasrModel[] = [
  {
    id: 'en-es-it-pt',
    path: 'models/en-es-it-pt.tzf.gz',
    label: 'English, Spanish, Italian, Portuguese',
    langs: ['en', 'es', 'it', 'pt'],
    bytes: 32201841,
  },
  {
    id: 'fr-de',
    path: 'models/fr-de.tzf.gz',
    label: 'French, German',
    langs: ['fr', 'de'],
    bytes: 32274593,
  },
  {
    id: 'en-ru-uk',
    path: 'models/en-ru-uk.tzf.gz',
    label: 'English, Russian, Ukrainian',
    langs: ['en', 'ru', 'uk'],
    bytes: 33400935,
  },
  {
    id: 'zh',
    path: 'models/zh.tzf.gz',
    label: 'Chinese',
    langs: ['zh-Hans', 'zh-Hant'],
    bytes: 37248441,
  },
  {
    id: 'ja',
    path: 'models/ja.tzf.gz',
    label: 'Japanese',
    langs: ['ja'],
    bytes: 38764152,
  },
];

export const DEFAULT_TINYASR_MODEL_ID = 'en-es-it-pt';

/** tinyasr wants 16 kHz mono. */
export const TINYASR_SAMPLE_RATE = 16000;

/**
 * Bumping the version evicts every cached asset, which is what we want whenever
 * TINYASR_COMMIT moves.
 */
export const TINYASR_CACHE_NAME = `tinyasr-${TINYASR_COMMIT.slice(0, 12)}`;
