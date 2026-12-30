import type { EditedText, Tag, TranscribedAudio } from './types';

/**
 * Keeping the transcript in step with audio playback. Shared by the Coding tab and the
 * replay overlay so the two cannot drift apart.
 */

/** One line as it is shown to a reader, and the raw results it was built from. */
export interface DisplayLine {
  text: string;
  tags: Tag[];
  /** Index of the first raw result this line covers. */
  rawStart: number;
  /** Index of the last raw result this line covers. */
  rawEnd: number;
}

/**
 * Walks to the result that is playing at `timeInSeconds`, starting from the one that was
 * playing before. Scrubbing backwards is as common as playing forwards, so the search
 * runs in both directions rather than restarting from zero.
 *
 * @param previous The index returned last time, used as the starting point.
 * @returns An index into `results`, clamped to the available range.
 */
export function transcriptIndexForTime(
  results: TranscribedAudio['results'],
  timeInSeconds: number,
  previous: number,
): number {
  if (results.length === 0) {
    return 0;
  }

  const endOf = (index: number) => Number(results[index].resultEndTime);
  let index = Math.min(Math.max(previous, 0), results.length - 1);

  while (index < results.length - 1 && timeInSeconds > endOf(index)) {
    index += 1;
  }
  while (index > 0 && timeInSeconds <= endOf(index - 1)) {
    index -= 1;
  }

  return index;
}

/**
 * Builds the lines to display, preferring the analyst's edited transcript so that
 * corrections and tags are what a reader sees, and falling back to the generated one for
 * a task that has not been coded yet.
 *
 * An edited line can span several raw results, which is why each one carries the range
 * it covers: the active line is the one whose range contains the playing result.
 */
export function buildDisplayLines(
  raw: TranscribedAudio | null,
  edited: EditedText[] | null | undefined,
): DisplayLine[] {
  if (edited && edited.length > 0) {
    return edited.map((line) => ({
      text: line.text,
      tags: line.selectedTags?.filter(Boolean) ?? [],
      rawStart: line.transcriptMappingStart,
      rawEnd: line.transcriptMappingEnd,
    }));
  }

  if (!raw) {
    return [];
  }

  return raw.results.map((result, index) => ({
    text: result.alternatives[0]?.transcript?.trim() ?? '',
    tags: [],
    rawStart: index,
    rawEnd: index,
  }));
}

/** The display line covering `rawIndex`, or -1 when none does. */
export function activeDisplayLine(lines: DisplayLine[], rawIndex: number): number {
  return lines.findIndex((line) => rawIndex >= line.rawStart && rawIndex <= line.rawEnd);
}

/**
 * When a display line starts, in seconds from the task's start: the moment the previous
 * result finished. Mirrors how ThinkAloudFooter times its timeline segments, so clicking
 * a line lands where that segment begins.
 */
export function lineStartTime(
  results: TranscribedAudio['results'],
  line: DisplayLine,
): number {
  if (line.rawStart <= 0 || !results[line.rawStart - 1]) {
    return 0;
  }
  return Number(results[line.rawStart - 1].resultEndTime);
}
