import { TINYASR_SAMPLE_RATE } from './constants';

/**
 * Decodes a recording and resamples it to the mono 16 kHz float stream tinyasr expects.
 *
 * Connecting a multi-channel source to a single-channel destination lets the Web Audio
 * graph do the downmix, which is a better mix than taking channel 0 alone.
 *
 * @param url A blob or https URL; `StorageEngine.getAudio` returns a blob URL.
 */
export async function decodeToMono16k(url: string): Promise<Float32Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not read the recording: ${response.status} ${response.statusText}`);
  }
  const encoded = await response.arrayBuffer();

  const decodeContext = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeContext.decodeAudioData(encoded);
  } finally {
    await decodeContext.close();
  }

  const frames = Math.ceil(decoded.duration * TINYASR_SAMPLE_RATE);
  if (frames === 0) {
    return new Float32Array(0);
  }

  const offline = new OfflineAudioContext(1, frames, TINYASR_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();

  // `slice` detaches the samples from the rendered buffer so they can be transferred.
  return rendered.getChannelData(0).slice();
}
