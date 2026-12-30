import { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  render, act, cleanup, screen, fireEvent,
} from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, test, vi,
} from 'vitest';
import { DownloadButtons } from '../DownloadButtons';
import { download } from '../DownloadTidy';
import { showNotification } from '../../../utils/notifications';
import { downloadParticipantsAudioZip, downloadParticipantsScreenRecordingZip } from '../../../utils/handleDownloadFiles';
import type { ParticipantDataWithStatus } from '../../../storage/types';
import { makeStoredAnswer } from '../../../tests/utils';

// ── mocks ─────────────────────────────────────────────────────────────────────

const mockState = vi.hoisted(() => ({
  storageEngine: {
    getEngine: vi.fn(() => 'firebase'),
    getParticipantAndTaskTags: vi.fn(),
    getTags: vi.fn(),
    getEditedTranscript: vi.fn(),
    getTranscription: vi.fn(),
  },
}));

vi.mock('../../../storage/storageEngineHooks', () => ({
  useStorageEngine: () => ({ storageEngine: mockState.storageEngine }),
}));

vi.mock('../../../store/hooks/useAuth', () => ({
  useAuth: () => ({
    user: {
      user: { email: 'analyst@example.com' },
    },
  }),
}));

vi.mock('@mantine/hooks', () => ({
  useDisclosure: () => [false, { open: vi.fn(), close: vi.fn() }],
}));

vi.mock('../DownloadTidy', () => ({
  DownloadTidy: () => <div data-testid="download-tidy" />,
  download: vi.fn(),
}));

vi.mock('../../../utils/handleDownloadFiles', () => ({
  downloadParticipantsAudioZip: vi.fn().mockResolvedValue(undefined),
  downloadParticipantsProvenanceZip: vi.fn().mockResolvedValue(undefined),
  downloadParticipantsScreenRecordingZip: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../utils/notifications', () => ({ showNotification: vi.fn() }));

vi.mock('@mantine/core', () => ({
  Button: ({
    children, disabled, loading, onClick,
  }: { children: ReactNode; disabled?: boolean; loading?: boolean; onClick?: () => void }) => (
    <button type="button" disabled={disabled} data-loading={loading} onClick={onClick}>{children}</button>
  ),
  Group: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Tooltip: ({ children, label }: { children: ReactNode; label?: string }) => (
    <div title={label}>{children}</div>
  ),
}));

vi.mock('@tabler/icons-react', () => ({
  IconDatabaseExport: () => <span>json-icon</span>,
  IconDeviceDesktopDown: () => <span>screen-icon</span>,
  IconDownload: () => <span>provenance-icon</span>,
  IconMusicDown: () => <span>audio-icon</span>,
  IconTableExport: () => <span>tidy-icon</span>,
  IconTags: () => <span>segments-icon</span>,
}));

// ── fixtures ──────────────────────────────────────────────────────────────────

const baseProps = {
  studyId: 'test-study',
  visibleParticipants: [] as ParticipantDataWithStatus[],
};

beforeEach(() => {
  mockState.storageEngine.getEngine.mockReturnValue('firebase');
  mockState.storageEngine.getParticipantAndTaskTags.mockResolvedValue({ participantTags: [], taskTags: {} });
  mockState.storageEngine.getTags.mockResolvedValue([{ id: 'timeline-code', name: 'Slider use', color: '#00ff00' }]);
  mockState.storageEngine.getEditedTranscript.mockResolvedValue([]);
  mockState.storageEngine.getTranscription.mockResolvedValue(null);
});

// ── tests ─────────────────────────────────────────────────────────────────────

describe('DownloadButtons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('always renders JSON download button', () => {
    const html = renderToStaticMarkup(<DownloadButtons {...baseProps} />);
    expect(html).toContain('json-icon');
  });

  test('always renders tidy CSV download button', () => {
    const html = renderToStaticMarkup(<DownloadButtons {...baseProps} />);
    expect(html).toContain('tidy-icon');
  });

  test('does not render audio button when hasAudio is false', () => {
    const html = renderToStaticMarkup(<DownloadButtons {...baseProps} hasAudio={false} />);
    expect(html).not.toContain('audio-icon');
  });

  test('renders audio button when hasAudio is true', () => {
    const html = renderToStaticMarkup(<DownloadButtons {...baseProps} hasAudio />);
    expect(html).toContain('audio-icon');
  });

  test('does not render screen recording button when hasScreenRecording is false', () => {
    const html = renderToStaticMarkup(<DownloadButtons {...baseProps} hasScreenRecording={false} />);
    expect(html).not.toContain('screen-icon');
  });

  test('renders screen recording button when hasScreenRecording is true', () => {
    const html = renderToStaticMarkup(<DownloadButtons {...baseProps} hasScreenRecording />);
    expect(html).toContain('screen-icon');
  });

  test('buttons are disabled when participant list is empty', () => {
    const html = renderToStaticMarkup(<DownloadButtons {...baseProps} />);
    expect(html).toContain('disabled');
  });

  test('buttons are enabled when participant list is non-empty', () => {
    const props = {
      ...baseProps,
      visibleParticipants: [{ participantId: 'p1' } as ParticipantDataWithStatus],
    };
    const html = renderToStaticMarkup(<DownloadButtons {...props} />);
    expect(html).not.toContain('disabled=""');
  });

  test('tooltip shows count for array participants', () => {
    const props = {
      ...baseProps,
      visibleParticipants: [{ participantId: 'p1' } as ParticipantDataWithStatus, { participantId: 'p2' } as ParticipantDataWithStatus],
    };
    const html = renderToStaticMarkup(<DownloadButtons {...props} />);
    expect(html).toContain('Download 2 participants');
  });

  test('accepts a function as visibleParticipants', () => {
    const fetchFn = vi.fn().mockResolvedValue([]);
    const html = renderToStaticMarkup(
      <DownloadButtons {...baseProps} visibleParticipants={fetchFn} />,
    );
    expect(html).toContain('json-icon');
    expect(html).toContain('Download participants data');
  });
});

// ── interactive tests (click handlers) ────────────────────────────────────────

const participant: ParticipantDataWithStatus = {
  participantId: 'p1',
  participantConfigHash: 'hash1',
  participantIndex: 0,
  sequence: {
    orderPath: 'root', order: 'fixed', components: [], skip: [],
  },
  answers: {},
  searchParams: {},
  metadata: {
    userAgent: '', resolution: { width: 0, height: 0 }, language: '', ip: '',
  },
  completed: false,
  rejected: false,
  participantTags: [],
  stage: 'DEFAULT',
};

describe('DownloadButtons click handlers', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  test('JSON button click calls download with participant JSON', async () => {
    await act(async () => {
      render(<DownloadButtons studyId="test-study" visibleParticipants={[participant]} />);
    });

    const jsonBtn = screen.getByText('json-icon').closest('button')!;
    await act(async () => { fireEvent.click(jsonBtn); });

    expect(vi.mocked(download)).toHaveBeenCalledWith(
      expect.stringContaining('p1'),
      'test-study_all.json',
    );
  });

  test('JSON button includes TA participant and task qualitative codes', async () => {
    const participantTag = { id: 'participant-code', name: 'Hesitation', color: '#ff0000' };
    const taskTag = { id: 'task-code', name: 'Chart Reading', color: '#0000ff' };
    const participantWithAnswers = {
      ...participant,
      answers: {
        trial_1: makeStoredAnswer({ identifier: 'trial_1', trialOrder: '1' }),
        trial_0: makeStoredAnswer({ identifier: 'trial_0', trialOrder: '0' }),
      },
    };
    mockState.storageEngine.getParticipantAndTaskTags.mockResolvedValueOnce({
      participantTags: [participantTag],
      taskTags: {
        trial_1: [],
        trial_0: [taskTag],
      },
    });

    await act(async () => {
      render(<DownloadButtons studyId="test-study" visibleParticipants={[participantWithAnswers]} />);
    });

    const jsonBtn = screen.getByText('json-icon').closest('button')!;
    await act(async () => { fireEvent.click(jsonBtn); });

    expect(mockState.storageEngine.getParticipantAndTaskTags).toHaveBeenCalledWith('analyst@example.com', 'p1', false);
    const exportedJson = vi.mocked(download).mock.calls[0][0];
    expect(JSON.parse(exportedJson)[0].qualitativeCodes).toEqual({
      participantTags: [{ id: participantTag.id, name: participantTag.name }],
      taskTags: {
        trial_0: [{ id: taskTag.id, name: taskTag.name }],
        trial_1: [],
      },
      timelineTags: {},
      transcriptTags: {},
    });
    expect(Object.keys(JSON.parse(exportedJson)[0].qualitativeCodes.taskTags)).toEqual(['trial_0', 'trial_1']);
  });

  const timelineTags = {
    trial_0: [{
      id: 'region', tagId: 'timeline-code', start: 1, end: 3, duration: 2, comment: '',
    }],
  };
  const codedParticipant = {
    ...participant,
    answers: { trial_0: makeStoredAnswer({ identifier: 'trial_0', trialOrder: '0' }) },
  };

  test('JSON button includes timeline segments', async () => {
    mockState.storageEngine.getParticipantAndTaskTags.mockResolvedValueOnce({ participantTags: [], taskTags: {}, timelineTags });

    render(<DownloadButtons studyId="test-study" visibleParticipants={[codedParticipant]} />);
    await act(async () => { fireEvent.click(screen.getByText('json-icon').closest('button')!); });

    expect(JSON.parse(vi.mocked(download).mock.calls[0][0])[0].qualitativeCodes.timelineTags).toEqual({
      trial_0: [{
        tags: [{ id: 'timeline-code', name: 'Slider use' }], start: 1, end: 3, duration: 2, comment: '',
      }],
    });
  });

  test('JSON still downloads, without the segment keys, when segment tags cannot be loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockState.storageEngine.getTags.mockRejectedValueOnce(new Error('offline'));

    render(<DownloadButtons studyId="test-study" visibleParticipants={[codedParticipant]} />);
    await act(async () => { fireEvent.click(screen.getByText('json-icon').closest('button')!); });

    expect(JSON.parse(vi.mocked(download).mock.calls[0][0])[0].qualitativeCodes).toEqual({ participantTags: [], taskTags: { trial_0: [] } });
    warn.mockRestore();
  });

  test('coded segments button downloads a CSV', async () => {
    mockState.storageEngine.getParticipantAndTaskTags.mockResolvedValueOnce({ participantTags: [], taskTags: {}, timelineTags });

    render(<DownloadButtons studyId="test-study" visibleParticipants={[codedParticipant]} hasAudio />);
    await act(async () => { fireEvent.click(screen.getByText('segments-icon').closest('button')!); });

    expect(vi.mocked(download)).toHaveBeenCalledWith(expect.stringContaining('"Slider use"'), 'test-study_all_coded_segments.csv');
  });

  test('coded segments button says so when nothing is tagged', async () => {
    render(<DownloadButtons studyId="test-study" visibleParticipants={[codedParticipant]} hasAudio />);
    await act(async () => { fireEvent.click(screen.getByText('segments-icon').closest('button')!); });

    expect(vi.mocked(download)).not.toHaveBeenCalled();
    expect(vi.mocked(showNotification)).toHaveBeenCalledWith(expect.objectContaining({ title: 'No coded segments' }));
  });

  test('coded segments button is hidden for studies without audio', () => {
    render(<DownloadButtons studyId="test-study" visibleParticipants={[codedParticipant]} hasAudio={false} />);
    expect(screen.queryByText('segments-icon')).toBeNull();
  });

  test('JSON button uses custom fileName when provided', async () => {
    await act(async () => {
      render(<DownloadButtons studyId="test-study" visibleParticipants={[participant]} fileName="custom" />);
    });

    const jsonBtn = screen.getByText('json-icon').closest('button')!;
    await act(async () => { fireEvent.click(jsonBtn); });

    expect(vi.mocked(download)).toHaveBeenCalledWith(expect.any(String), 'custom.json');
  });

  test('audio button click calls downloadParticipantsAudioZip', async () => {
    await act(async () => {
      render(<DownloadButtons studyId="test-study" visibleParticipants={[participant]} hasAudio />);
    });

    const audioBtn = screen.getByText('audio-icon').closest('button')!;
    await act(async () => { fireEvent.click(audioBtn); });

    expect(vi.mocked(downloadParticipantsAudioZip)).toHaveBeenCalledWith(
      expect.objectContaining({ studyId: 'test-study' }),
    );
  });

  test('screen recording button click calls downloadParticipantsScreenRecordingZip', async () => {
    await act(async () => {
      render(<DownloadButtons studyId="test-study" visibleParticipants={[participant]} hasScreenRecording />);
    });

    const screenBtn = screen.getByText('screen-icon').closest('button')!;
    await act(async () => { fireEvent.click(screenBtn); });

    expect(vi.mocked(downloadParticipantsScreenRecordingZip)).toHaveBeenCalledWith(
      expect.objectContaining({ studyId: 'test-study' }),
    );
  });

  test('visibleParticipants as function is called when JSON button clicked', async () => {
    const fetchFn = vi.fn().mockResolvedValue([participant]);

    await act(async () => {
      render(<DownloadButtons studyId="test-study" visibleParticipants={fetchFn} />);
    });

    const jsonBtn = screen.getByText('json-icon').closest('button')!;
    await act(async () => { fireEvent.click(jsonBtn); });

    expect(fetchFn).toHaveBeenCalled();
    expect(vi.mocked(download)).toHaveBeenCalled();
  });
});
