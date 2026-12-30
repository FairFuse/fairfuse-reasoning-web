import {
  useCallback, useEffect, useRef, useState,
} from 'react';
import type { TranscribedAudio } from '../types';
import { fetchTinyasrAsset } from './assets';
import { decodeToMono16k } from './audio';
import { wordsToTranscribedAudio } from './adapter';
import {
  DEFAULT_TINYASR_MODEL_ID, TINYASR_ENGINE_ASSETS, TINYASR_MODELS,
} from './constants';
import type { TinyasrRequest, TinyasrResponse } from './tinyasr.worker';
import type { TinyasrWord, TranscriptionProgress } from './types';

const IDLE: TranscriptionProgress = { phase: 'idle', done: null, message: '' };

/**
 * Transcribes a task's recording in the browser with tinyasr.
 *
 * The engine and model are fetched once per browser and held by a worker for the
 * lifetime of the component, so transcribing a second task costs only the decode.
 */
export function useLocalTranscription() {
  const workerRef = useRef<Worker | null>(null);
  const readyRef = useRef(false);
  const loadedModelsRef = useRef<Set<string>>(new Set());
  const [progress, setProgress] = useState<TranscriptionProgress>(IDLE);
  const [running, setRunning] = useState(false);

  useEffect(() => () => {
    workerRef.current?.terminate();
    workerRef.current = null;
    readyRef.current = false;
    loadedModelsRef.current = new Set();
  }, []);

  /**
   * Sends one request and settles when the worker reports the matching terminal
   * message. `onWords` and `onProgress` receive the intermediate ones.
   */
  const request = useCallback((
    message: TinyasrRequest,
    settleOn: TinyasrResponse['type'],
    transfer: Transferable[] = [],
    handlers: { onWords?: (w: TinyasrWord[]) => void, onProgress?: (done: number) => void } = {},
  ) => new Promise<TinyasrResponse>((resolve, reject) => {
    const worker = workerRef.current;
    if (!worker) {
      reject(new Error('Transcription worker is not running'));
      return;
    }

    const onMessage = (event: MessageEvent<TinyasrResponse>) => {
      const response = event.data;
      if (response.type === 'error') {
        worker.removeEventListener('message', onMessage);
        reject(new Error(response.text));
        return;
      }
      if (response.type === 'words') {
        handlers.onWords?.(response.words);
        return;
      }
      if (response.type === 'progress') {
        handlers.onProgress?.(response.done);
        return;
      }
      if (response.type === settleOn) {
        worker.removeEventListener('message', onMessage);
        resolve(response);
      }
    };

    worker.addEventListener('message', onMessage);
    worker.postMessage(message, transfer);
  }), []);

  const ensureEngine = useCallback(async () => {
    if (!workerRef.current) {
      workerRef.current = new Worker(new URL('./tinyasr.worker.ts', import.meta.url), { type: 'module' });
    }
    if (readyRef.current) {
      return;
    }

    setProgress({ phase: 'downloading', done: 0, message: 'Downloading the speech engine' });
    const [wasm, wasmFallback, vad, para] = await Promise.all([
      fetchTinyasrAsset(TINYASR_ENGINE_ASSETS.wasmRelaxed),
      fetchTinyasrAsset(TINYASR_ENGINE_ASSETS.wasm),
      fetchTinyasrAsset(TINYASR_ENGINE_ASSETS.vad),
      fetchTinyasrAsset(TINYASR_ENGINE_ASSETS.para),
    ]);

    await request(
      {
        type: 'init', wasm, wasmFallback, vad, para,
      },
      'ready',
      [wasm, wasmFallback, vad, para],
    );
    readyRef.current = true;
  }, [request]);

  const ensureModel = useCallback(async (modelId: string) => {
    if (loadedModelsRef.current.has(modelId)) {
      return;
    }
    const model = TINYASR_MODELS.find((m) => m.id === modelId);
    if (!model) {
      throw new Error(`Unknown transcription model "${modelId}"`);
    }

    const buf = await fetchTinyasrAsset(model.path, (done) => {
      setProgress({
        phase: 'downloading',
        done,
        message: `Downloading the ${model.label} model (${Math.round(model.bytes / 1e6)} MB, once per browser)`,
      });
    });

    setProgress({ phase: 'loading', done: null, message: 'Loading the model' });
    await request({ type: 'model', id: modelId, buf }, 'loaded', [buf]);
    loadedModelsRef.current.add(modelId);
  }, [request]);

  /**
   * @param audioUrl A blob or https URL for the recording.
   * @returns The transcript in the same shape the coding interface reads from storage.
   */
  const transcribe = useCallback(async (
    audioUrl: string,
    modelId: string = DEFAULT_TINYASR_MODEL_ID,
    lang: string = 'en',
  ): Promise<TranscribedAudio> => {
    setRunning(true);
    try {
      await ensureEngine();
      await ensureModel(modelId);

      setProgress({ phase: 'preparing', done: null, message: 'Decoding the recording' });
      const pcm = await decodeToMono16k(audioUrl);
      if (pcm.length === 0) {
        throw new Error('The recording contains no audio');
      }

      setProgress({ phase: 'transcribing', done: 0, message: 'Transcribing' });
      const words: TinyasrWord[] = [];
      const response = await request(
        {
          type: 'file', id: modelId, lang, pcm,
        },
        'done',
        [pcm.buffer],
        {
          onWords: (batch) => words.push(...batch),
          onProgress: (done) => setProgress({ phase: 'transcribing', done, message: 'Transcribing' }),
        },
      );

      const detected = response.type === 'done' && response.lang ? response.lang : lang;
      setProgress({ phase: 'done', done: 1, message: 'Transcribed' });
      return wordsToTranscribedAudio(words, detected);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setProgress({ phase: 'error', done: null, message });
      throw error;
    } finally {
      setRunning(false);
    }
  }, [ensureEngine, ensureModel, request]);

  const reset = useCallback(() => setProgress(IDLE), []);

  return {
    transcribe, progress, running, reset,
  };
}
