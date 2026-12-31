import { renderToStaticMarkup } from 'react-dom/server';
import {
  beforeEach, describe, expect, test, vi,
} from 'vitest';
import { AnalysisFooter } from '../AnalysisFooter';

// ── mutable state ─────────────────────────────────────────────────────────────

let mockStorageEngine: Record<string, ReturnType<typeof vi.fn>> | undefined;
let capturedOnEditLine: ((index: number, text: string) => void) | undefined;
let capturedOnEditEnd: (() => void) | undefined;

// ── mocks ─────────────────────────────────────────────────────────────────────

vi.mock('../../../storage/storageEngineHooks', () => ({
  useStorageEngine: () => ({ storageEngine: mockStorageEngine }),
}));

// Keyed by loader name so each one can be given its own value; anything not listed keeps
// the participant-list default the older tests rely on.
let asyncValues: Record<string, unknown> = {};

vi.mock('../../../store/hooks/useAsync', () => ({
  useAsync: (fn: (...args: unknown[]) => Promise<unknown>, deps: unknown[]) => {
    fn(...(deps ?? [])).catch(() => { });
    const value = fn.name in asyncValues ? asyncValues[fn.name] : ['p1', 'p2'];
    return { value, status: 'success' };
  },
}));

vi.mock('../../../routes/utils', () => ({
  useCurrentIdentifier: () => 'trial1_0',
}));

vi.mock('../../../store/store', () => ({
  useStoreActions: () => ({ saveAnalysisState: vi.fn() }),
  useStoreDispatch: () => vi.fn(),
}));

vi.mock('react-router', () => ({
  useParams: () => ({ studyId: 'test-study' }),
  useSearchParams: () => [new URLSearchParams('participantId=p1'), vi.fn()],
}));

vi.mock('../../../store/hooks/useAuth', () => ({
  useAuth: () => ({ user: { user: { email: 'analyst@example.com' } } }),
}));

vi.mock('../../../store/hooks/useEvent', () => ({
  useEvent: (fn: unknown) => fn,
}));

const mockSetSeekTime = vi.fn();
const mockSetIsPlaying = vi.fn();
vi.mock('../../../store/hooks/useReplay', () => ({
  useReplayContext: () => ({ setSeekTime: mockSetSeekTime, setIsPlaying: mockSetIsPlaying }),
}));

vi.mock('../../../analysis/individualStudy/thinkAloud/ReplayTranscriptOverlay', () => ({
  ReplayTranscriptOverlay: ({
    lines, activeIndex, onSeekToLine, onEditLine, onEditEnd,
  }: { lines: unknown[], activeIndex: number, onSeekToLine?: (i: number) => void, onEditLine?: (i: number, t: string) => void, onEditEnd?: () => void }) => {
    capturedOnEditLine = onEditLine;
    capturedOnEditEnd = onEditEnd;
    return (
      <div
        data-testid="replay-transcript-overlay"
        data-lines={lines.length}
        data-active={activeIndex}
        data-seekable={onSeekToLine ? 'yes' : 'no'}
        data-editable={onEditLine ? 'yes' : 'no'}
      />
    );
  },
}));

vi.mock('../../../analysis/individualStudy/thinkAloud/ThinkAloudFooter', () => ({
  ThinkAloudFooter: ({
    studyId,
    currentTrial,
    visibleParticipants,
  }: { studyId: string; currentTrial: string; visibleParticipants: string[] }) => (
    <div
      data-testid="think-aloud-footer"
      data-study-id={studyId}
      data-trial={currentTrial}
      data-participants={visibleParticipants.join(',')}
    />
  ),
}));

// ── tests ─────────────────────────────────────────────────────────────────────

describe('AnalysisFooter', () => {
  beforeEach(() => {
    // The default below stands in for the participant list; the transcript loaders need
    // their own empty defaults or they would be handed that array.
    asyncValues = { getRawTranscript: null, getEditedTranscript: [], getParticipant: null };
    capturedOnEditLine = undefined;
    capturedOnEditEnd = undefined;
    mockStorageEngine = {
      getAllParticipantIds: vi.fn().mockResolvedValue(['p1', 'p2']),
      saveEditedTranscript: vi.fn().mockResolvedValue(undefined),
    };
  });

  test('renders ThinkAloudFooter', () => {
    const html = renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    expect(html).toContain('data-testid="think-aloud-footer"');
  });

  test('passes studyId to ThinkAloudFooter', () => {
    const html = renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    expect(html).toContain('data-study-id="test-study"');
  });

  test('passes currentTrial identifier to ThinkAloudFooter', () => {
    const html = renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    expect(html).toContain('data-trial="trial1_0"');
  });

  test('passes participant list to ThinkAloudFooter', () => {
    const html = renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    expect(html).toContain('data-participants="p1,p2"');
  });

  test('renders with no storageEngine', () => {
    mockStorageEngine = undefined;
    const html = renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    expect(html).toContain('data-testid="think-aloud-footer"');
  });

  test('renders the transcript overlay alongside the timeline', () => {
    const html = renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    expect(html).toContain('data-testid="replay-transcript-overlay"');
  });

  test('gives the overlay a way to seek playback', () => {
    const html = renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    expect(html).toContain('data-seekable="yes"');
  });

  test('gives the overlay a way to edit lines', () => {
    const html = renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    expect(html).toContain('data-editable="yes"');
  });

  test('a first edit on an uncoded task saves the whole transcript, not one line', () => {
    asyncValues = {
      ...asyncValues,
      getRawTranscript: {
        results: [0.9, 1.7, 2.4].map((end, i) => ({
          alternatives: [{ confidence: 1, transcript: `line ${i}` }],
          languageCode: 'en',
          resultEndTime: end,
        })),
      },
      getEditedTranscript: [],
    };

    renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    capturedOnEditLine?.(1, 'corrected');
    capturedOnEditEnd?.();

    const saved = mockStorageEngine?.saveEditedTranscript.mock.calls.at(-1)?.[3];
    expect(saved).toHaveLength(3);
    expect(saved.map((l: { text: string }) => l.text)).toEqual(['line 0', 'corrected', 'line 2']);
    // Every line keeps the mapping its timeline segment and seek target depend on.
    expect(saved.map((l: { transcriptMappingStart: number }) => l.transcriptMappingStart)).toEqual([0, 1, 2]);
  });

  test('saves under the signed-in analyst and the current trial', () => {
    asyncValues = {
      ...asyncValues,
      getRawTranscript: {
        results: [{ alternatives: [{ confidence: 1, transcript: 'one' }], languageCode: 'en', resultEndTime: 1 }],
      },
      getEditedTranscript: [],
    };

    renderToStaticMarkup(<AnalysisFooter setHasAudio={vi.fn()} />);
    capturedOnEditLine?.(0, 'fixed');
    capturedOnEditEnd?.();

    const call = mockStorageEngine?.saveEditedTranscript.mock.calls.at(-1);
    expect(call?.[1]).toBe('analyst@example.com');
    expect(call?.[2]).toBe('trial1_0');
  });
});
