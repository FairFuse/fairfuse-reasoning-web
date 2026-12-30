import {
  beforeEach, describe, expect, test,
} from 'vitest';
import { LocalStorageEngine } from '../engines/LocalStorageEngine';
import type { EditedText, TranscribedAudio } from '../../analysis/individualStudy/thinkAloud/types';

/**
 * Think-aloud transcripts and coding used to live on FirebaseStorageEngine, which gated
 * the whole Coding tab on Firebase. They are built only out of `_getFromStorage` and
 * `_pushToStorage`, which every engine implements, so they now live on the base class.
 * These tests pin that down against the engine that has no backend at all.
 */

const studyId = 'test-study';

describe('transcripts and coding on a non-Firebase engine', () => {
  let storageEngine: LocalStorageEngine;

  beforeEach(async () => {
    storageEngine = new LocalStorageEngine(true);
    await storageEngine.connect();
    await storageEngine.initializeStudyDb(studyId);
  });

  const transcript: TranscribedAudio = {
    results: [
      { alternatives: [{ confidence: 1, transcript: 'That seems fair.' }], languageCode: 'en', resultEndTime: '0.9s' },
      { alternatives: [{ confidence: 1, transcript: 'But wait.' }], languageCode: 'en', resultEndTime: '1.7s' },
    ],
  };

  test('round-trips a transcript saved for a task', async () => {
    await storageEngine.saveTranscription('trial1', 'p1', transcript);

    expect(await storageEngine.getTranscription('trial1', 'p1')).toEqual(transcript);
  });

  test('returns null for a task with no transcript', async () => {
    expect(await storageEngine.getTranscription('never-transcribed', 'p1')).toBeNull();
  });

  test('keeps transcripts of different tasks and participants apart', async () => {
    await storageEngine.saveTranscription('trial1', 'p1', transcript);

    expect(await storageEngine.getTranscription('trial2', 'p1')).toBeNull();
    expect(await storageEngine.getTranscription('trial1', 'p2')).toBeNull();
  });

  test('round-trips an analyst\'s edited transcript', async () => {
    const edited: EditedText[] = [{
      transcriptMappingStart: 0,
      transcriptMappingEnd: 0,
      text: 'That seems fair.',
      selectedTags: [],
      annotation: 'accepts without checking',
    }];

    await storageEngine.saveEditedTranscript('p1', 'analyst@example.com', 'trial1', edited);

    expect(await storageEngine.getEditedTranscript('p1', 'analyst@example.com', 'trial1')).toEqual(edited);
  });

  test('keeps one analyst\'s coding separate from another\'s', async () => {
    await storageEngine.saveEditedTranscript('p1', 'first@example.com', 'trial1', [{
      transcriptMappingStart: 0,
      transcriptMappingEnd: 0,
      text: 'first pass',
      selectedTags: [],
      annotation: '',
    }]);

    expect(await storageEngine.getEditedTranscript('p1', 'second@example.com', 'trial1')).toEqual([]);
  });
});
