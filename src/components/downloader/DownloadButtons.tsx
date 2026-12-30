import {
  Button, Group, Tooltip,
} from '@mantine/core';
import {
  IconDatabaseExport, IconDeviceDesktopDown, IconDownload, IconMusicDown, IconTableExport, IconTags,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useDisclosure } from '@mantine/hooks';
import { DownloadTidy, download } from './DownloadTidy';
import { ParticipantDataWithStatus } from '../../storage/types';
import { useStorageEngine } from '../../storage/storageEngineHooks';
import { downloadParticipantsAudioZip, downloadParticipantsProvenanceZip, downloadParticipantsScreenRecordingZip } from '../../utils/handleDownloadFiles';
import { useAuth } from '../../store/hooks/useAuth';
import type { StorageEngine } from '../../storage/engines/types';
import { showNotification } from '../../utils/notifications';
import { getStoredParticipantTags, normalizeQualitativeCodes } from './qualitativeCodes';
import type { DownloadedQualitativeCodes } from './qualitativeCodes';
import { getSegmentTags, segmentRowsToCsv, segmentTagsToRows } from './segmentTags';
import type { DownloadedSegmentTags } from './segmentTags';

type ParticipantDataFetcher = ParticipantDataWithStatus[] | (() => Promise<ParticipantDataWithStatus[]>);
type ParticipantDataWithQualitativeCodes = ParticipantDataWithStatus & { qualitativeCodes: DownloadedQualitativeCodes & Partial<DownloadedSegmentTags> };

async function fetchStoredTags(
  participants: ParticipantDataWithStatus[],
  storageEngine: StorageEngine | undefined,
  authEmail: string,
) {
  return Object.fromEntries(await Promise.all(participants.map(async ({ participantId }) => [
    participantId,
    await getStoredParticipantTags(storageEngine, authEmail, participantId),
  ] as const)));
}

async function attachQualitativeCodesToParticipants(
  participants: ParticipantDataWithStatus[],
  storageEngine: StorageEngine | undefined,
  authEmail: string,
  includeTranscripts: boolean,
): Promise<ParticipantDataWithQualitativeCodes[]> {
  const participantTags = await fetchStoredTags(participants, storageEngine, authEmail);
  let segmentTags: Record<string, DownloadedSegmentTags> = {};

  if (storageEngine) {
    try {
      segmentTags = await getSegmentTags({
        storageEngine, authEmail, participants, participantTags, includeTranscripts,
      });
    } catch (error) {
      // The segment keys are then absent rather than empty, so a failure does not read as "no tags".
      console.warn('Failed to load timeline and transcript tags for the JSON download:', error);
    }
  }

  return participants.map((participant) => ({
    ...participant,
    qualitativeCodes: {
      ...normalizeQualitativeCodes(participantTags[participant.participantId], participant),
      ...segmentTags[participant.participantId],
    },
  }));
}

export function DownloadButtons({
  visibleParticipants, studyId, gap, fileName, hasAudio, hasScreenRecording,
}: { visibleParticipants: ParticipantDataFetcher; studyId: string, gap?: string, fileName?: string | null; hasAudio?: boolean; hasScreenRecording?: boolean; }) {
  const [openDownload, { open, close }] = useDisclosure(false);
  const [participants, setParticipants] = useState<ParticipantDataWithStatus[]>([]);
  const [loadingJSON, setLoadingJSON] = useState(false);
  const [loadingSegments, setLoadingSegments] = useState(false);
  const [loadingProvenance, setLoadingProvenance] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [loadingScreenRecording, setLoadingScreenRecording] = useState(false);
  const { storageEngine } = useStorageEngine();
  const auth = useAuth();
  const authEmail = auth.user.user?.email || 'temp';
  // Snapshots do not say whether the study has audio, so only an explicit false rules out think-aloud coding.
  const mayHaveCoding = hasAudio !== false;

  const fetchParticipants = async () => {
    const currParticipants = typeof visibleParticipants === 'function' ? await visibleParticipants() : visibleParticipants;
    return currParticipants;
  };

  const handleDownloadJSON = async () => {
    setLoadingJSON(true);

    try {
      const currParticipants = await fetchParticipants();
      const participantsWithQualitativeCodes = await attachQualitativeCodesToParticipants(
        currParticipants,
        storageEngine,
        authEmail,
        mayHaveCoding,
      );
      const currFileName = fileName ? `${fileName}.json` : `${studyId}_all.json`;
      download(JSON.stringify(participantsWithQualitativeCodes, null, 2), currFileName);
    } finally {
      setLoadingJSON(false);
    }
  };

  const handleDownloadSegments = async () => {
    setLoadingSegments(true);

    try {
      const currParticipants = await fetchParticipants();
      if (!storageEngine) return;
      const segmentTags = await getSegmentTags({
        storageEngine,
        authEmail,
        participants: currParticipants,
        participantTags: await fetchStoredTags(currParticipants, storageEngine, authEmail),
        includeTranscripts: true,
      });
      const rows = segmentTagsToRows(currParticipants, segmentTags, authEmail);

      if (rows.length === 0) {
        showNotification({ title: 'No coded segments', message: 'You have not tagged any timeline segments or transcript lines for these participants.', color: 'yellow' });
        return;
      }

      download(segmentRowsToCsv(rows), `${fileName || `${studyId}_all`}_coded_segments.csv`);
    } catch (error) {
      console.warn('Failed to download coded segments:', error);
      showNotification({ title: 'Download failed', message: 'The coded segments could not be loaded.', color: 'red' });
    } finally {
      setLoadingSegments(false);
    }
  };

  const handleOpenTidy = async () => {
    const currParticipants = await fetchParticipants();
    setParticipants(currParticipants);
    open();
  };

  const handleDownloadAudio = async () => {
    setLoadingAudio(true);

    try {
      const currParticipants = await fetchParticipants();
      if (!storageEngine) return;
      await downloadParticipantsAudioZip({
        storageEngine,
        participants: currParticipants,
        studyId,
        fileName,
      });
    } finally {
      setLoadingAudio(false);
    }
  };

  const handleDownloadProvenance = async () => {
    setLoadingProvenance(true);

    try {
      const currParticipants = await fetchParticipants();
      if (!storageEngine) return;
      await downloadParticipantsProvenanceZip({
        storageEngine,
        participants: currParticipants,
        studyId,
        fileName,
      });
    } finally {
      setLoadingProvenance(false);
    }
  };

  const handleDownloadScreenRecording = async () => {
    setLoadingScreenRecording(true);

    try {
      const currParticipants = await fetchParticipants();
      if (!storageEngine) return;
      await downloadParticipantsScreenRecordingZip({
        storageEngine,
        participants: currParticipants,
        studyId,
        fileName,
      });
    } finally {
      setLoadingScreenRecording(false);
    }
  };

  const tooltipText = typeof visibleParticipants !== 'function' ? `Download ${visibleParticipants.length} participants` : 'Download participants data';

  return (
    <>
      <Group style={{ gap }}>
        <Tooltip label={`${tooltipText} as JSON`}>
          <Button
            variant="light"
            disabled={visibleParticipants.length === 0 && typeof visibleParticipants !== 'function'}
            onClick={handleDownloadJSON}
            px={4}
            loading={loadingJSON}
          >
            <IconDatabaseExport />
          </Button>
        </Tooltip>
        <Tooltip label={`${tooltipText} as tidy CSV`}>
          <Button
            variant="light"
            disabled={visibleParticipants.length === 0 && typeof visibleParticipants !== 'function'}
            onClick={handleOpenTidy}
            px={4}
          >
            <IconTableExport />
          </Button>
        </Tooltip>
        {mayHaveCoding && (
          <Tooltip label={`${tooltipText} coded segments as CSV`}>
            <Button
              variant="light"
              disabled={visibleParticipants.length === 0 && typeof visibleParticipants !== 'function'}
              onClick={handleDownloadSegments}
              px={4}
              loading={loadingSegments}
            >
              <IconTags />
            </Button>
          </Tooltip>
        )}
        <Tooltip label={`${tooltipText} provenance as ZIP`}>
          <Button
            variant="light"
            disabled={visibleParticipants.length === 0 && typeof visibleParticipants !== 'function'}
            onClick={handleDownloadProvenance}
            px={4}
            loading={loadingProvenance}
          >
            <IconDownload />
          </Button>
        </Tooltip>
        {hasAudio && (
          <Tooltip label={`${tooltipText} audio & transcripts as ZIP`}>
            <Button
              variant="light"
              disabled={visibleParticipants.length === 0 && typeof visibleParticipants !== 'function'}
              onClick={handleDownloadAudio}
              px={4}
              loading={loadingAudio}
            >
              <IconMusicDown />
            </Button>
          </Tooltip>
        )}

        {hasScreenRecording && (
          <Tooltip label={`${tooltipText} screen recordings ZIP`}>
            <Button
              variant="light"
              disabled={visibleParticipants.length === 0 && typeof visibleParticipants !== 'function'}
              onClick={handleDownloadScreenRecording}
              px={4}
              loading={loadingScreenRecording}
            >
              <IconDeviceDesktopDown />
            </Button>
          </Tooltip>
        )}

      </Group>

      {openDownload && participants.length > 0 && (
        <DownloadTidy
          opened={openDownload}
          close={close}
          filename={fileName ? `${fileName}_tidy.csv` : `${studyId}_all_tidy.csv`}
          data={participants}
          studyId={studyId}
          hasAudio={hasAudio}
        />
      )}
    </>
  );
}
