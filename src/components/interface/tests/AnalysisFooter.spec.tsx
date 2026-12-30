import { renderToStaticMarkup } from 'react-dom/server';
import {
  beforeEach, describe, expect, test, vi,
} from 'vitest';
import { AnalysisFooter } from '../AnalysisFooter';

// ── mutable state ─────────────────────────────────────────────────────────────

let mockStorageEngine: Record<string, ReturnType<typeof vi.fn>> | undefined;

// ── mocks ─────────────────────────────────────────────────────────────────────

vi.mock('../../../storage/storageEngineHooks', () => ({
  useStorageEngine: () => ({ storageEngine: mockStorageEngine }),
}));

vi.mock('../../../store/hooks/useAsync', () => ({
  useAsync: (fn: (...args: unknown[]) => Promise<unknown>, deps: unknown[]) => {
    fn(...(deps ?? [])).catch(() => { });
    return { value: ['p1', 'p2'], status: 'success' };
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
}));

vi.mock('../../../store/hooks/useAuth', () => ({
  useAuth: () => ({ user: { user: { email: 'analyst@example.com' } } }),
}));

vi.mock('../../../store/hooks/useEvent', () => ({
  useEvent: (fn: unknown) => fn,
}));

const mockSetSeekTime = vi.fn();
vi.mock('../../../store/hooks/useReplay', () => ({
  useReplayContext: () => ({ setSeekTime: mockSetSeekTime }),
}));

vi.mock('../../../analysis/individualStudy/thinkAloud/ReplayTranscriptOverlay', () => ({
  ReplayTranscriptOverlay: ({ lines, activeIndex, onSeekToLine }: { lines: unknown[], activeIndex: number, onSeekToLine?: (i: number) => void }) => (
    <div
      data-testid="replay-transcript-overlay"
      data-lines={lines.length}
      data-active={activeIndex}
      data-seekable={onSeekToLine ? 'yes' : 'no'}
    />
  ),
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
    mockStorageEngine = { getAllParticipantIds: vi.fn().mockResolvedValue(['p1', 'p2']) };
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
});
