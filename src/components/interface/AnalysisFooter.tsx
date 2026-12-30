import { useParams } from 'react-router';

import { useCallback, useMemo, useState } from 'react';
import { useAsync } from '../../store/hooks/useAsync';

import { useStorageEngine } from '../../storage/storageEngineHooks';
import { StorageEngine } from '../../storage/engines/types';
import { ThinkAloudFooter } from '../../analysis/individualStudy/thinkAloud/ThinkAloudFooter';
import { ReplayTranscriptOverlay } from '../../analysis/individualStudy/thinkAloud/ReplayTranscriptOverlay';
import {
  activeDisplayLine, buildDisplayLines, lineStartTime, transcriptIndexForTime,
} from '../../analysis/individualStudy/thinkAloud/transcriptSync';
import { parseResultEndTimes } from '../../analysis/individualStudy/thinkAloud/transcription/adapter';
import { useCurrentIdentifier } from '../../routes/utils';
import { useStoreActions, useStoreDispatch } from '../../store/store';
import { useAuth } from '../../store/hooks/useAuth';
import { useEvent } from '../../store/hooks/useEvent';
import { useReplayContext } from '../../store/hooks/useReplay';
import { EditedText, TranscribedAudio } from '../../analysis/individualStudy/thinkAloud/types';

async function getAllParticipantsNames(storageEngine: StorageEngine | undefined) {
  if (storageEngine) {
    return (await storageEngine.getAllParticipantIds());
  }
  return null;
}

async function getRawTranscript(storageEngine: StorageEngine | undefined, task: string, participantId: string | null) {
  if (!storageEngine || !task || !participantId) {
    return null;
  }
  const stored = await storageEngine.getTranscription(task, participantId);
  return stored?.results ? parseResultEndTimes(stored) : null;
}

async function getEditedTranscript(storageEngine: StorageEngine | undefined, task: string, participantId: string | null, authEmail: string) {
  if (!storageEngine || !task || !participantId) {
    return null;
  }
  return await storageEngine.getEditedTranscript(participantId, authEmail, task);
}

async function getParticipant(storageEngine: StorageEngine | undefined, participantId: string | null) {
  if (!storageEngine || !participantId) {
    return null;
  }
  return await storageEngine.getParticipantData(participantId);
}

export function AnalysisFooter({ setHasAudio, setTimelineLaneCount }: {setHasAudio: (b: boolean) => void, setTimelineLaneCount?: (n: number) => void}) {
  const { storageEngine } = useStorageEngine();
  const auth = useAuth();

  const { value: allParticipants } = useAsync(getAllParticipantsNames, [storageEngine]);

  const identifier = useCurrentIdentifier();

  const storeDispatch = useStoreDispatch();

  const { studyId } = useParams();

  const {
    saveAnalysisState,
  } = useStoreActions();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const saveProvenance = useCallback((prov: any) => storeDispatch(saveAnalysisState(prov)), [storeDispatch, saveAnalysisState]);

  const participantId = useMemo(() => new URLSearchParams(window.location.search).get('participantId'), []);
  const authEmail = auth.user.user?.email || 'temp';

  const { value: participant } = useAsync(getParticipant, [storageEngine, participantId]);
  const { value: rawTranscript } = useAsync(getRawTranscript, [storageEngine, identifier, participantId]);
  const { value: editedTranscript } = useAsync(getEditedTranscript, [storageEngine, identifier, participantId, authEmail]);

  const displayLines = useMemo(
    () => buildDisplayLines(rawTranscript as TranscribedAudio | null, editedTranscript as EditedText[] | null),
    [rawTranscript, editedTranscript],
  );

  const [currentResult, setCurrentResult] = useState(0);

  // The timeline reports absolute play time; results are timed from the task's start.
  const onTimeUpdate = useEvent((playTime: number) => {
    const results = (rawTranscript as TranscribedAudio | null)?.results;
    const startTime = participant?.answers[identifier]?.startTime;
    if (!results || results.length === 0 || !startTime || playTime <= 0) {
      return;
    }
    setCurrentResult((previous) => transcriptIndexForTime(results, Math.abs(playTime - startTime) / 1000, previous));
  });

  const activeIndex = useMemo(
    () => activeDisplayLine(displayLines, currentResult),
    [displayLines, currentResult],
  );

  // AnalysisFooter renders inside StepRenderer's ReplayContext, so it can drive playback.
  const { setSeekTime } = useReplayContext();

  const onSeekToLine = useCallback((index: number) => {
    const results = (rawTranscript as TranscribedAudio | null)?.results;
    const line = displayLines[index];
    if (!results || !line) {
      return;
    }
    // The nudge keeps the seek off the exact boundary, where it could resolve to the
    // previous line; ThinkAloudFooter does the same when jumping from the editor.
    setSeekTime(lineStartTime(results, line) + 0.001);
  }, [displayLines, rawTranscript, setSeekTime]);

  return (
    <>
      <ReplayTranscriptOverlay lines={displayLines} activeIndex={activeIndex} onSeekToLine={onSeekToLine} />
      <ThinkAloudFooter storageEngine={storageEngine} setHasAudio={setHasAudio} setTimelineLaneCount={setTimelineLaneCount} studyId={studyId || ''} currentTrial={identifier} isReplay visibleParticipants={allParticipants || []} rawTranscript={rawTranscript as TranscribedAudio | null} editedTranscript={editedTranscript as EditedText[] | undefined} currentShownTranscription={currentResult} width={3000} onTimeUpdate={onTimeUpdate} saveProvenance={saveProvenance} />
    </>
  );
}
