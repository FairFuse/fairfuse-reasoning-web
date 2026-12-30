import type { ParticipantTags, Tag } from '../../analysis/individualStudy/thinkAloud/types';
import type { StorageEngine } from '../../storage/engines/types';
import type { ParticipantDataWithStatus } from '../../storage/types';
import type { StoredAnswer } from '../../store/types';
import { parseTrialOrder } from '../../utils/parseTrialOrder';

export type DownloadedTag = Pick<Tag, 'id' | 'name'>;

export interface DownloadedQualitativeCodes {
  participantTags: DownloadedTag[];
  taskTags: Record<string, DownloadedTag[]>;
}

const removeTagColor = ({ id, name }: Tag): DownloadedTag => ({ id, name });

export const createEmptyQualitativeCodes = (): DownloadedQualitativeCodes => ({
  participantTags: [],
  taskTags: {},
});

export function getAnswerIdentifier(answer: Pick<StoredAnswer, 'componentName' | 'identifier' | 'trialOrder'>) {
  return answer.identifier || `${answer.componentName}_${answer.trialOrder}`;
}

export function compareAnswersByTrialOrder(a: Pick<StoredAnswer, 'trialOrder'>, b: Pick<StoredAnswer, 'trialOrder'>) {
  const aOrder = parseTrialOrder(a.trialOrder);
  const bOrder = parseTrialOrder(b.trialOrder);
  const aStep = aOrder.step ?? Number.MAX_SAFE_INTEGER;
  const bStep = bOrder.step ?? Number.MAX_SAFE_INTEGER;
  const stepDiff = aStep - bStep;

  if (stepDiff !== 0) {
    return stepDiff;
  }

  return (aOrder.funcIndex ?? -1) - (bOrder.funcIndex ?? -1);
}

export function normalizeQualitativeCodes(
  qualitativeCodes: ParticipantTags | undefined,
  participant: ParticipantDataWithStatus,
): DownloadedQualitativeCodes {
  const storedTaskTags = Object.fromEntries(
    Object.entries(qualitativeCodes?.taskTags ?? {}).map(([identifier, tags]) => [identifier, tags.map(removeTagColor)]),
  );
  const taskTags: DownloadedQualitativeCodes['taskTags'] = {};

  Object.values(participant.answers).sort(compareAnswersByTrialOrder).forEach((answer) => {
    const identifier = getAnswerIdentifier(answer);
    taskTags[identifier] = storedTaskTags[identifier] ?? [];
  });

  Object.entries(storedTaskTags).forEach(([identifier, tags]) => {
    taskTags[identifier] ??= tags;
  });

  return {
    participantTags: qualitativeCodes?.participantTags.map(removeTagColor) ?? [],
    taskTags,
  };
}

/** The analyst's stored tags for a participant, or undefined when they cannot be loaded. */
export async function getStoredParticipantTags(
  storageEngine: StorageEngine | undefined,
  authEmail: string,
  participantId: string,
): Promise<ParticipantTags | undefined> {
  try {
    return await storageEngine?.getParticipantAndTaskTags(authEmail, participantId, false);
  } catch {
    return undefined;
  }
}

export async function getParticipantQualitativeCodes(
  storageEngine: StorageEngine | undefined,
  authEmail: string,
  participant: ParticipantDataWithStatus,
) {
  return normalizeQualitativeCodes(await getStoredParticipantTags(storageEngine, authEmail, participant.participantId), participant);
}
