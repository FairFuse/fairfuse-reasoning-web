import { lineStartTime } from '../../analysis/individualStudy/thinkAloud/transcriptSync';
import { parseResultEndTimes } from '../../analysis/individualStudy/thinkAloud/transcription/adapter';
import type {
  EditedText, ParticipantTags, Tag, TranscribedAudio,
} from '../../analysis/individualStudy/thinkAloud/types';
import type { StorageEngine } from '../../storage/engines/types';
import type { ParticipantDataWithStatus } from '../../storage/types';
import { runWithConcurrencyLimit } from './concurrency';
import { compareAnswersByTrialOrder, getAnswerIdentifier } from './qualitativeCodes';
import type { DownloadedTag } from './qualitativeCodes';

// Cap in-flight transcript requests to avoid flooding the browser and storage on large studies.
const SEGMENT_CONCURRENCY_LIMIT = 50;

export interface DownloadedSegment {
  tags: DownloadedTag[];
  /** Seconds from the start of the task, or null when the original transcript is missing. */
  start: number | null;
  end: number | null;
  duration: number | null;
  /** Transcript text. Only present on transcript lines. */
  text?: string;
  comment: string;
}

/** Tagged segments of one participant, keyed by trial identifier. Trials without any are left out. */
export interface DownloadedSegmentTags {
  timelineTags: Record<string, DownloadedSegment[]>;
  transcriptTags: Record<string, DownloadedSegment[]>;
}

const roundToMs = (seconds: number) => Math.round(seconds * 1000) / 1000;

function toTimelineSegments(
  timelineTags: ParticipantTags['timelineTags'],
  vocabulary: Tag[],
): DownloadedSegmentTags['timelineTags'] {
  return Object.fromEntries(Object.entries(timelineTags ?? {})
    .filter(([, regions]) => regions.length > 0)
    .map(([identifier, regions]) => [
      identifier,
      [...regions].sort((a, b) => a.start - b.start).map((region) => ({
        // A tag deleted from the vocabulary keeps its id, so the segment is not lost.
        tags: [{ id: region.tagId, name: vocabulary.find((tag) => tag.id === region.tagId)?.name ?? '' }],
        start: roundToMs(region.start),
        end: roundToMs(region.end),
        duration: roundToMs(region.end - region.start),
        comment: region.comment,
      })),
    ]));
}

/** Edited lines store which raw results they cover, so their times come from the original transcript. */
export function toTranscriptSegments(
  lines: EditedText[],
  rawTranscript: TranscribedAudio | null,
): DownloadedSegment[] {
  const results = rawTranscript?.results ? parseResultEndTimes(rawTranscript).results : null;

  return lines.flatMap((line) => {
    const tags = line.selectedTags.filter(Boolean).map(({ id, name }) => ({ id, name }));
    if (tags.length === 0) {
      return [];
    }

    const lastResult = results?.[line.transcriptMappingEnd];
    const start = results && lastResult
      ? roundToMs(lineStartTime(results, {
        text: line.text, tags: line.selectedTags, rawStart: line.transcriptMappingStart, rawEnd: line.transcriptMappingEnd,
      }))
      : null;
    const end = lastResult ? roundToMs(Number(lastResult.resultEndTime)) : null;

    return [{
      tags,
      start,
      end,
      duration: start !== null && end !== null ? roundToMs(end - start) : null,
      text: line.text,
      comment: line.annotation,
    }];
  });
}

/**
 * Collects the timeline and transcript-line tags the given analyst made.
 *
 * @param participantTags Each participant's stored tags, keyed by participant id.
 * @param includeTranscripts Set to false for studies without audio, to skip a request per task.
 */
export async function getSegmentTags({
  storageEngine, authEmail, participants, participantTags, includeTranscripts,
}: {
  storageEngine: StorageEngine;
  authEmail: string;
  participants: ParticipantDataWithStatus[];
  participantTags: Record<string, ParticipantTags | undefined>;
  includeTranscripts: boolean;
}): Promise<Record<string, DownloadedSegmentTags>> {
  const storedVocabulary = await storageEngine.getTags('timeline');
  // Cloud engines return an empty object when nothing is stored.
  const vocabulary: Tag[] = Array.isArray(storedVocabulary) ? storedVocabulary : [];

  const segmentTags: Record<string, DownloadedSegmentTags> = Object.fromEntries(participants.map(({ participantId }) => [
    participantId,
    { timelineTags: toTimelineSegments(participantTags[participantId]?.timelineTags, vocabulary), transcriptTags: {} },
  ]));

  if (!includeTranscripts) {
    return segmentTags;
  }

  const tasks = participants.flatMap(({ participantId, answers }) => Object.values(answers)
    .filter((answer) => answer.startTime > 0 || answer.endTime > 0)
    .map((answer) => async () => {
      const identifier = getAnswerIdentifier(answer);
      const lines = await storageEngine.getEditedTranscript(participantId, authEmail, identifier, false);
      if (!lines.some((line) => line.selectedTags.some(Boolean))) {
        return;
      }

      const rawTranscript = await storageEngine.getTranscription(identifier, participantId);
      segmentTags[participantId].transcriptTags[identifier] = toTranscriptSegments(lines, rawTranscript);
    }));
  await runWithConcurrencyLimit(tasks, SEGMENT_CONCURRENCY_LIMIT);

  return segmentTags;
}

const CSV_COLUMNS = [
  'participantId', 'trialId', 'trialOrder', 'source', 'tagId', 'tag', 'start', 'end', 'duration', 'text', 'comment', 'coder',
] as const;

type SegmentRow = Record<(typeof CSV_COLUMNS)[number], string | number | null>;

/** One row per tag on a segment, so a transcript line with two tags gives two rows. */
export function segmentTagsToRows(
  participants: ParticipantDataWithStatus[],
  segmentTags: Record<string, DownloadedSegmentTags>,
  coder: string,
): SegmentRow[] {
  return participants.flatMap(({ participantId, answers }) => {
    const { timelineTags, transcriptTags } = segmentTags[participantId];

    return Object.values(answers).sort(compareAnswersByTrialOrder).flatMap((answer) => {
      const identifier = getAnswerIdentifier(answer);
      const toRows = (source: string, segments: DownloadedSegment[] = []) => segments.flatMap((segment) => segment.tags.map((tag) => ({
        participantId,
        trialId: answer.componentName,
        trialOrder: answer.trialOrder,
        source,
        tagId: tag.id,
        tag: tag.name,
        start: segment.start,
        end: segment.end,
        duration: segment.duration,
        text: segment.text ?? '',
        comment: segment.comment,
        coder,
      })));

      return [...toRows('timeline', timelineTags[identifier]), ...toRows('transcript', transcriptTags[identifier])];
    });
  });
}

export function segmentRowsToCsv(rows: SegmentRow[]): string {
  const serializedRows = rows.map((row) => CSV_COLUMNS
    .map((column) => `"${`${row[column] ?? ''}`.replace(/"/g, '""')}"`)
    .join(','));

  return [CSV_COLUMNS.join(','), ...serializedRows].join('\n');
}
