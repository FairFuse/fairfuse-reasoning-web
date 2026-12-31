import { describe, expect, test } from 'vitest';
import {
  activeDisplayLine, applyLineEdit, buildDisplayLines, lineStartTime, seedEditedFromRaw, transcriptIndexForTime,
} from '../transcriptSync';
import type { EditedText, Tag, TranscribedAudio } from '../types';

function transcript(...ends: number[]): TranscribedAudio {
  return {
    results: ends.map((end, i) => ({
      alternatives: [{ confidence: 1, transcript: `line ${i}` }],
      languageCode: 'en',
      resultEndTime: end,
    })),
  };
}

const tag: Tag = { id: 't1', name: 'displacement', color: 'blue' };

function edited(text: string, start: number, end: number, tags: Tag[] = []): EditedText {
  return {
    transcriptMappingStart: start,
    transcriptMappingEnd: end,
    text,
    selectedTags: tags,
    annotation: '',
  };
}

describe('transcriptIndexForTime', () => {
  const { results } = transcript(1, 2, 3);

  test('finds the line playing at a given time', () => {
    expect(transcriptIndexForTime(results, 0.5, 0)).toBe(0);
    expect(transcriptIndexForTime(results, 1.5, 0)).toBe(1);
    expect(transcriptIndexForTime(results, 2.5, 0)).toBe(2);
  });

  test('walks backwards when playback is scrubbed back', () => {
    expect(transcriptIndexForTime(results, 0.5, 2)).toBe(0);
  });

  test('clamps past the end of the transcript rather than running off it', () => {
    expect(transcriptIndexForTime(results, 99, 0)).toBe(2);
  });

  test('clamps a previous index that is out of range', () => {
    expect(transcriptIndexForTime(results, 0.5, 99)).toBe(0);
    expect(transcriptIndexForTime(results, 0.5, -5)).toBe(0);
  });

  test('returns 0 for an empty transcript instead of throwing', () => {
    expect(transcriptIndexForTime([], 5, 0)).toBe(0);
  });

  test('is independent of the starting index', () => {
    const fromEachStart = [0, 1, 2].map((previous) => transcriptIndexForTime(results, 1.5, previous));

    expect(fromEachStart).toEqual([1, 1, 1]);
  });
});

describe('buildDisplayLines', () => {
  test('prefers the edited transcript so corrections and tags are what a reader sees', () => {
    const lines = buildDisplayLines(transcript(1, 2), [edited('corrected text', 0, 1, [tag])]);

    expect(lines).toEqual([{
      text: 'corrected text', tags: [tag], rawStart: 0, rawEnd: 1,
    }]);
  });

  test('falls back to the generated transcript when the task has not been coded', () => {
    const lines = buildDisplayLines(transcript(1, 2), []);

    expect(lines.map((l) => l.text)).toEqual(['line 0', 'line 1']);
    expect(lines.map((l) => l.rawStart)).toEqual([0, 1]);
  });

  test('drops tags that no longer resolve', () => {
    const lines = buildDisplayLines(null, [edited('text', 0, 0, [undefined as unknown as Tag, tag])]);

    expect(lines[0].tags).toEqual([tag]);
  });

  test('returns nothing when there is no transcript at all', () => {
    expect(buildDisplayLines(null, null)).toEqual([]);
  });
});

describe('activeDisplayLine', () => {
  const lines = buildDisplayLines(transcript(1, 2, 3, 4), [
    edited('first', 0, 1),
    edited('second', 2, 3),
  ]);

  test('finds the line covering the playing result, including spans', () => {
    expect(activeDisplayLine(lines, 0)).toBe(0);
    expect(activeDisplayLine(lines, 1)).toBe(0);
    expect(activeDisplayLine(lines, 2)).toBe(1);
    expect(activeDisplayLine(lines, 3)).toBe(1);
  });

  test('reports -1 when no line covers the index', () => {
    expect(activeDisplayLine(lines, 9)).toBe(-1);
    expect(activeDisplayLine([], 0)).toBe(-1);
  });
});

describe('lineStartTime', () => {
  const { results } = transcript(1, 2, 3, 4);

  test('starts the first line at zero', () => {
    const [first] = buildDisplayLines(transcript(1, 2, 3, 4), null);

    expect(lineStartTime(results, first)).toBe(0);
  });

  test('starts a later line where the previous result ended', () => {
    const lines = buildDisplayLines(transcript(1, 2, 3, 4), null);

    expect(lineStartTime(results, lines[1])).toBe(1);
    expect(lineStartTime(results, lines[3])).toBe(3);
  });

  test('uses the start of a span, not its end', () => {
    const [, second] = buildDisplayLines(transcript(1, 2, 3, 4), [
      edited('first', 0, 1),
      edited('second', 2, 3),
    ]);

    expect(lineStartTime(results, second)).toBe(2);
  });

  test('falls back to zero when the previous result is missing', () => {
    expect(lineStartTime([], {
      text: '', tags: [], rawStart: 5, rawEnd: 5,
    })).toBe(0);
  });
});

describe('seedEditedFromRaw', () => {
  test('creates one line per result, each mapped onto its own result', () => {
    const seeded = seedEditedFromRaw(transcript(1, 2, 3));

    expect(seeded).toHaveLength(3);
    expect(seeded.map((l) => l.text)).toEqual(['line 0', 'line 1', 'line 2']);
    expect(seeded.map((l) => [l.transcriptMappingStart, l.transcriptMappingEnd])).toEqual([[0, 0], [1, 1], [2, 2]]);
  });

  test('starts with no tags or annotation', () => {
    const [first] = seedEditedFromRaw(transcript(1));

    expect(first.selectedTags).toEqual([]);
    expect(first.annotation).toBe('');
  });

  test('returns nothing when there is no raw transcript', () => {
    expect(seedEditedFromRaw(null)).toEqual([]);
  });
});

describe('applyLineEdit', () => {
  const base = [
    { ...edited('first', 0, 1, [tag]), annotation: 'rubber-stamping' },
    edited('second', 2, 3),
  ];

  test('replaces only the targeted line\'s text', () => {
    const next = applyLineEdit(base, 0, 'corrected');

    expect(next.map((l) => l.text)).toEqual(['corrected', 'second']);
  });

  test('keeps tags, annotation and mapping on the edited line', () => {
    const [first] = applyLineEdit(base, 0, 'corrected');

    expect(first.selectedTags).toEqual([tag]);
    expect(first.annotation).toBe('rubber-stamping');
    expect([first.transcriptMappingStart, first.transcriptMappingEnd]).toEqual([0, 1]);
  });

  test('leaves the other lines untouched, so their times still resolve', () => {
    const next = applyLineEdit(base, 0, 'corrected');

    expect(next[1]).toBe(base[1]);
  });

  test('keeps every mapping intact when editing a freshly seeded array', () => {
    const seeded = seedEditedFromRaw(transcript(1, 2, 3));

    const next = applyLineEdit(seeded, 1, 'fixed');

    expect(next.map((l) => [l.transcriptMappingStart, l.transcriptMappingEnd])).toEqual([[0, 0], [1, 1], [2, 2]]);
    expect(next).toHaveLength(3);
  });

  test('ignores an index that is out of range', () => {
    expect(applyLineEdit(base, 9, 'nope')).toBe(base);
    expect(applyLineEdit(base, -1, 'nope')).toBe(base);
  });
});
