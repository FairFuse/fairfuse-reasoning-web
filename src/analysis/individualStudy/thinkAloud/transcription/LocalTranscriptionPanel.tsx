import {
  Alert, Button, Group, Progress, Select, Stack, Text,
} from '@mantine/core';
import { IconAlertCircle, IconFileText } from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import type { TranscribedAudio } from '../types';
import { DEFAULT_TINYASR_MODEL_ID, TINYASR_MODELS } from './constants';
import { useLocalTranscription } from './useLocalTranscription';

/**
 * Offered when a task has audio but no transcript. Runs tinyasr in the browser so that
 * coding does not depend on the storage engine having generated one: at the time of
 * writing only Firebase does.
 */
export function LocalTranscriptionPanel({
  getAudioUrl,
  onTranscribed,
}: {
  getAudioUrl: () => Promise<string | null>,
  onTranscribed: (transcript: TranscribedAudio) => void,
}) {
  const { transcribe, progress, running } = useLocalTranscription();
  const [modelId, setModelId] = useState<string>(DEFAULT_TINYASR_MODEL_ID);
  const [lang, setLang] = useState<string>('en');
  const [failed, setFailed] = useState<string | null>(null);

  const model = useMemo(() => TINYASR_MODELS.find((m) => m.id === modelId), [modelId]);

  const modelOptions = useMemo(
    () => TINYASR_MODELS.map((m) => ({ value: m.id, label: `${m.label} — ${Math.round(m.bytes / 1e6)} MB` })),
    [],
  );

  const langOptions = useMemo(
    () => (model?.langs ?? []).map((l) => ({ value: l, label: l })),
    [model],
  );

  const onPickModel = useCallback((value: string | null) => {
    if (!value) {
      return;
    }
    setModelId(value);
    const picked = TINYASR_MODELS.find((m) => m.id === value);
    setLang(picked?.langs[0] ?? 'en');
  }, []);

  const onRun = useCallback(async () => {
    setFailed(null);
    try {
      const url = await getAudioUrl();
      if (!url) {
        setFailed('No recording is stored for this task.');
        return;
      }
      onTranscribed(await transcribe(url, modelId, lang));
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
    }
  }, [getAudioUrl, lang, modelId, onTranscribed, transcribe]);

  return (
    <Stack gap="sm" maw={620} mx="auto" my="xl">
      <Text c="dimmed" size="lg" ta="center">No transcript is stored for this task</Text>
      <Text c="dimmed" size="sm" ta="center">
        You can transcribe the recording in this browser. The audio is not uploaded anywhere;
        the model is downloaded once and then reused.
      </Text>

      <Group grow align="flex-end">
        <Select
          label="Model"
          data={modelOptions}
          value={modelId}
          onChange={onPickModel}
          disabled={running}
          allowDeselect={false}
        />
        <Select
          label="Language"
          data={langOptions}
          value={lang}
          onChange={(value) => setLang(value ?? 'en')}
          disabled={running || langOptions.length < 2}
          allowDeselect={false}
        />
      </Group>

      <Button
        leftSection={<IconFileText size={16} />}
        onClick={onRun}
        loading={running}
        disabled={running}
      >
        Transcribe in browser
      </Button>

      {running && (
        <Stack gap={4}>
          <Text size="sm">{progress.message}</Text>
          <Progress
            value={progress.done === null ? 100 : progress.done * 100}
            animated={progress.done === null}
            striped={progress.done === null}
          />
        </Stack>
      )}

      {failed && (
        <Alert color="red" icon={<IconAlertCircle size={16} />} title="Transcription failed">
          {failed}
        </Alert>
      )}
    </Stack>
  );
}
