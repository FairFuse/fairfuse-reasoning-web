import type { TranscribedAudio } from '../types';
import type { TinyasrWord } from './types';

/**
 * Words after which a line is broken. tinypar punctuates, so sentence-final
 * punctuation is a reliable boundary.
 */
const SENTENCE_END = /[.!?…。！？]["')\]]?$/;

/**
 * Lines longer than this are split even without punctuation, so that a participant who
 * talks without pausing still produces lines an analyst can click, tag and time-sync.
 */
const MAX_WORDS_PER_LINE = 40;

function isBreakMarker(word: TinyasrWord): boolean {
  return word.text.trim().length === 0;
}

/** Joins words the way tinyasr intends them to be displayed. */
export function joinWords(words: TinyasrWord[]): string {
  return words
    .map((word, i) => (i > 0 && !word.join ? ` ${word.text}` : word.text))
    .join('')
    .trim();
}

/**
 * Converts tinyasr's word stream into the shape the think-aloud UI already consumes,
 * which is Google Speech-to-Text's: a list of results, each with a transcript and the
 * time it ends at.
 *
 * `resultEndTime` is emitted in Google's `"12.34s"` string form rather than as a number,
 * because the result is written to the same storage path a server-generated transcript
 * occupies and is read back by the same parser. Call `parseResultEndTimes` before using
 * it for playback sync.
 *
 * `confidence` is reported as 1: tinyasr does not expose a per-word confidence, and the
 * field is not read by the coding interface.
 */
export function wordsToTranscribedAudio(words: TinyasrWord[], languageCode: string): TranscribedAudio {
  const results: TranscribedAudio['results'] = [];
  let line: TinyasrWord[] = [];

  const flush = () => {
    if (line.length === 0) {
      return;
    }
    const transcript = joinWords(line);
    if (transcript.length > 0) {
      results.push({
        alternatives: [{ confidence: 1, transcript }],
        languageCode,
        resultEndTime: `${line[line.length - 1].end}s`,
      });
    }
    line = [];
  };

  words.forEach((word) => {
    if (isBreakMarker(word)) {
      // A paragraph marker carries no text of its own; it only ends the current line.
      flush();
      return;
    }
    line.push(word);
    if (SENTENCE_END.test(word.text) || line.length >= MAX_WORDS_PER_LINE) {
      flush();
    }
  });
  flush();

  return { results };
}

/**
 * Turns Google's `"12.34s"` end times into seconds. ThinkAloudAnalysis syncs playback
 * against numbers, while storage holds the string form.
 */
export function parseResultEndTimes(transcript: TranscribedAudio): TranscribedAudio {
  return {
    results: transcript.results.map((result) => ({
      ...result,
      resultEndTime: typeof result.resultEndTime === 'string'
        ? Number(result.resultEndTime.split('s')[0])
        : result.resultEndTime,
    })),
  };
}
