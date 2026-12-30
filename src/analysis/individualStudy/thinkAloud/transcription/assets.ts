import { TINYASR_BASE_URL, TINYASR_CACHE_NAME } from './constants';

/**
 * Fetches a pinned tinyasr asset, reporting download progress and keeping the
 * compressed bytes in the Cache API so the ~32 MB model is downloaded once per browser.
 *
 * The compressed form is what gets cached: gunzipping is cheap, and storing the
 * expanded model would cost four times the quota.
 */

async function openCache(): Promise<Cache | null> {
  // Unavailable in insecure contexts and in some private-browsing modes.
  if (typeof caches === 'undefined') {
    return null;
  }
  try {
    return await caches.open(TINYASR_CACHE_NAME);
  } catch {
    return null;
  }
}

async function readWithProgress(response: Response, onProgress?: (done: number | null) => void): Promise<ArrayBuffer> {
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (!response.body || !declared) {
    // No way to report progress; fall back to a single read.
    onProgress?.(null);
    return await response.arrayBuffer();
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    // Sequential by nature: each read depends on the previous one completing.
    // eslint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    chunks.push(value);
    received += value.length;
    onProgress?.(Math.min(1, received / declared));
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  chunks.forEach((chunk) => {
    merged.set(chunk, offset);
    offset += chunk.length;
  });
  return merged.buffer;
}

async function gunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).arrayBuffer();
}

/**
 * @param path Repository-relative path, e.g. `models/en-es-it-pt.tzf.gz`. A `.gz`
 *   suffix is decompressed after caching.
 */
export async function fetchTinyasrAsset(path: string, onProgress?: (done: number | null) => void): Promise<ArrayBuffer> {
  const url = `${TINYASR_BASE_URL}/${path}`;
  const cache = await openCache();

  const cached = await cache?.match(url);
  let raw: ArrayBuffer;
  if (cached) {
    onProgress?.(1);
    raw = await cached.arrayBuffer();
  } else {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Could not download ${path}: ${response.status} ${response.statusText}`);
    }
    raw = await readWithProgress(response, onProgress);
    try {
      await cache?.put(url, new Response(raw));
    } catch {
      // A full or unavailable cache only costs us the download next time.
    }
  }

  return path.endsWith('.gz') ? await gunzip(raw) : raw;
}

/** Removes every cached tinyasr asset for the pinned commit. */
export async function clearTinyasrCache(): Promise<void> {
  if (typeof caches === 'undefined') {
    return;
  }
  try {
    await caches.delete(TINYASR_CACHE_NAME);
  } catch {
    // Nothing to do; the cache is best-effort.
  }
}
