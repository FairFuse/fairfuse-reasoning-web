/** One word as tinyasr reports it. Times are seconds from the start of the audio. */
export interface TinyasrWord {
  text: string;
  start: number;
  end: number;
  /**
   * True when the word attaches to the previous one with no space (Khmer syllables,
   * and the "\n\n" markers tinypar emits at paragraph boundaries).
   */
  join?: boolean;
}

export type TranscriptionPhase =
  | 'idle'
  | 'downloading'
  | 'loading'
  | 'preparing'
  | 'transcribing'
  | 'done'
  | 'error';

export interface TranscriptionProgress {
  phase: TranscriptionPhase;
  /** 0..1 within the current phase, or null when it cannot be known. */
  done: number | null;
  message: string;
}
