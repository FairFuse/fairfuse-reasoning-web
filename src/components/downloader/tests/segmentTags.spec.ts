import {
  beforeEach, describe, expect, test, vi,
} from 'vitest';
import { LocalStorageEngine } from '../../../storage/engines/LocalStorageEngine';
import type { EditedText, ParticipantTags, TranscribedAudio } from '../../../analysis/individualStudy/thinkAloud/types';
import { makeParticipant, makeStoredAnswer } from '../../../tests/utils';
import { getSegmentTags, segmentRowsToCsv, segmentTagsToRows } from '../segmentTags';

const coder = 'analyst@example.com';
const unfair = { id: 'x1', name: 'Notices unfairness', color: '#f00' };
const tradeOff = { id: 'x2', name: 'Weighs trade-off', color: '#0f0' };

const transcript: TranscribedAudio = {
  results: ['0.9s', '1.7s', '4.25s'].map((resultEndTime) => ({
    alternatives: [{ confidence: 1, transcript: 'words' }], languageCode: 'en', resultEndTime,
  })),
};

function line(start: number, end: number, selectedTags: EditedText['selectedTags'], text = 'words'): EditedText {
  return {
    transcriptMappingStart: start, transcriptMappingEnd: end, text, selectedTags, annotation: '',
  };
}

const participant = makeParticipant({
  answers: {
    later_10: makeStoredAnswer({
      componentName: 'later', identifier: 'later_10', trialOrder: '10', startTime: 5, endTime: 9,
    }),
    trial_2: makeStoredAnswer({
      componentName: 'trial', identifier: 'trial_2', trialOrder: '2', startTime: 1, endTime: 4,
    }),
  },
});

const region = {
  id: 'r1', tagId: 't1', start: 2, end: 3.5, duration: 1.5, comment: 'drags the "slider"',
};

describe('segment tags download', () => {
  let storageEngine: LocalStorageEngine;

  beforeEach(async () => {
    storageEngine = new LocalStorageEngine(true);
    await storageEngine.connect();
    await storageEngine.initializeStudyDb('segment-tags-study');
    // @ts-expect-error using protected method for testing
    await storageEngine._testingReset('segment-tags-study');
    await storageEngine.initializeStudyDb('segment-tags-study');
    await storageEngine.saveTags([unfair, tradeOff], 'text');
    await storageEngine.saveTags([{ id: 't1', name: 'Slider use', color: '#00f' }], 'timeline');
    await storageEngine.saveTranscription('trial_2', 'p1', transcript);
  });

  const load = (tags?: ParticipantTags, includeTranscripts = true) => getSegmentTags({
    storageEngine, authEmail: coder, participants: [participant], participantTags: { p1: tags }, includeTranscripts,
  });

  test('looks up transcript line times in the original transcript', async () => {
    await storageEngine.saveEditedTranscript('p1', coder, 'trial_2', [
      line(0, 0, [unfair]), line(1, 2, [unfair, tradeOff]), line(2, 2, []),
    ]);

    const { transcriptTags } = (await load()).p1;

    expect(transcriptTags.trial_2).toEqual([
      {
        tags: [{ id: 'x1', name: 'Notices unfairness' }], start: 0, end: 0.9, duration: 0.9, text: 'words', comment: '',
      },
      {
        tags: [{ id: 'x1', name: 'Notices unfairness' }, { id: 'x2', name: 'Weighs trade-off' }], start: 0.9, end: 4.25, duration: 3.35, text: 'words', comment: '',
      },
    ]);
  });

  test('leaves times empty when the original transcript is missing', async () => {
    await storageEngine.saveEditedTranscript('p1', coder, 'later_10', [line(0, 0, [unfair])]);

    const { transcriptTags } = (await load()).p1;
    expect(transcriptTags.later_10[0]).toMatchObject({ start: null, end: null, duration: null });
  });

  test('does not write a transcript for tasks that were never coded', async () => {
    const save = vi.spyOn(storageEngine, 'saveEditedTranscript');

    expect((await load()).p1).toEqual({ timelineTags: {}, transcriptTags: {} });
    expect(save).not.toHaveBeenCalled();
  });

  test('does not read transcripts when they are not wanted', async () => {
    const read = vi.spyOn(storageEngine, 'getEditedTranscript');

    await load(undefined, false);
    expect(read).not.toHaveBeenCalled();
  });

  test('keeps a timeline segment whose tag was deleted', async () => {
    const tags = { participantTags: [], taskTags: {}, timelineTags: { trial_2: [{ ...region, tagId: 'gone' }] } };

    expect((await load(tags)).p1.timelineTags.trial_2[0].tags).toEqual([{ id: 'gone', name: '' }]);
  });

  test('writes one CSV row per tag, in task order, with the coder', async () => {
    await storageEngine.saveEditedTranscript('p1', coder, 'trial_2', [line(0, 0, [unfair, tradeOff], 'so, unfair')]);
    const tags = { participantTags: [], taskTags: {}, timelineTags: { later_10: [region], trial_2: [region] } };

    const csv = segmentRowsToCsv(segmentTagsToRows([participant], await load(tags), coder));

    expect(csv.split('\n')).toEqual([
      'participantId,trialId,trialOrder,source,tagId,tag,start,end,duration,text,comment,coder',
      '"p1","trial","2","timeline","t1","Slider use","2","3.5","1.5","","drags the ""slider""","analyst@example.com"',
      '"p1","trial","2","transcript","x1","Notices unfairness","0","0.9","0.9","so, unfair","","analyst@example.com"',
      '"p1","trial","2","transcript","x2","Weighs trade-off","0","0.9","0.9","so, unfair","","analyst@example.com"',
      '"p1","later","10","timeline","t1","Slider use","2","3.5","1.5","","drags the ""slider""","analyst@example.com"',
    ]);
  });
});
