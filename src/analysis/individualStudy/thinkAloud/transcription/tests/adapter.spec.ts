import { describe, expect, test } from 'vitest';
import { joinWords, parseResultEndTimes, wordsToTranscribedAudio } from '../adapter';
import type { TinyasrWord } from '../types';

function word(text: string, start: number, end: number, join = false): TinyasrWord {
  return {
    text, start, end, join,
  };
}

describe('joinWords', () => {
  test('separates words with a space', () => {
    expect(joinWords([word('the', 0, 0.2), word('ranking', 0.2, 0.6)])).toBe('the ranking');
  });

  test('attaches a word marked join to the one before it', () => {
    expect(joinWords([word('Jay', 0, 0.2), word('lee', 0.2, 0.4, true)])).toBe('Jaylee');
  });

  test('never leads with a space', () => {
    expect(joinWords([word('first', 0, 0.2)])).toBe('first');
  });
});

describe('wordsToTranscribedAudio', () => {
  test('breaks a line at sentence-final punctuation', () => {
    const result = wordsToTranscribedAudio([
      word('That', 0, 0.2), word('seems', 0.2, 0.5), word('fair.', 0.5, 0.9),
      word('But', 1.1, 1.3), word('wait.', 1.3, 1.7),
    ], 'en');

    expect(result.results).toHaveLength(2);
    expect(result.results[0].alternatives[0].transcript).toBe('That seems fair.');
    expect(result.results[1].alternatives[0].transcript).toBe('But wait.');
  });

  test("reports the last word's end as resultEndTime, in Google's string form", () => {
    const result = wordsToTranscribedAudio([
      word('Okay.', 0, 0.4), word('Next.', 1.0, 1.45),
    ], 'en');

    expect(result.results[0].resultEndTime).toBe('0.4s');
    expect(result.results[1].resultEndTime).toBe('1.45s');
  });

  test('carries the language code onto every line', () => {
    const result = wordsToTranscribedAudio([word('Hola.', 0, 0.5), word('Vale.', 1, 1.4)], 'es');

    expect(result.results.map((r) => r.languageCode)).toEqual(['es', 'es']);
  });

  test('treats a whitespace-only paragraph marker as a break and drops it from the text', () => {
    const result = wordsToTranscribedAudio([
      word('one', 0, 0.3), word('\n\n', 0.3, 0.3, true), word('two', 0.5, 0.8),
    ], 'en');

    expect(result.results).toHaveLength(2);
    expect(result.results[0].alternatives[0].transcript).toBe('one');
    expect(result.results[1].alternatives[0].transcript).toBe('two');
  });

  test('splits an unpunctuated run so lines stay clickable', () => {
    const words = Array.from({ length: 95 }, (_, i) => word(`w${i}`, i * 0.3, i * 0.3 + 0.25));

    const result = wordsToTranscribedAudio(words, 'en');

    expect(result.results).toHaveLength(3);
    expect(result.results.every((r) => r.alternatives[0].transcript.split(' ').length <= 40)).toBe(true);
  });

  test('returns no results for empty input', () => {
    expect(wordsToTranscribedAudio([], 'en').results).toEqual([]);
  });

  test('reports a confidence so the shape matches what the editor reads', () => {
    const result = wordsToTranscribedAudio([word('Fine.', 0, 0.4)], 'en');

    expect(result.results[0].alternatives[0].confidence).toBe(1);
  });
});

describe('parseResultEndTimes', () => {
  test("turns Google's string end times into seconds for playback sync", () => {
    const parsed = parseResultEndTimes(wordsToTranscribedAudio([word('Okay.', 0, 0.4)], 'en'));

    expect(parsed.results[0].resultEndTime).toBe(0.4);
  });

  test('leaves numbers alone, so it is safe to apply twice', () => {
    const once = parseResultEndTimes(wordsToTranscribedAudio([word('Okay.', 0, 0.4)], 'en'));

    expect(parseResultEndTimes(once).results[0].resultEndTime).toBe(0.4);
  });
});
