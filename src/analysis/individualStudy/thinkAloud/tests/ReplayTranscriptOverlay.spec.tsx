import { MantineProvider } from '@mantine/core';
import {
  act, cleanup, fireEvent, render,
} from '@testing-library/react';
import {
  afterAll, afterEach, beforeEach, describe, expect, test, vi,
} from 'vitest';
import { ReplayTranscriptOverlay } from '../ReplayTranscriptOverlay';
import type { DisplayLine } from '../transcriptSync';

function line(text: string, rawStart: number): DisplayLine {
  return {
    text, tags: [], rawStart, rawEnd: rawStart,
  };
}

const lines = [line('first', 0), line('second', 1), line('third', 2), line('fourth', 3)];

function renderOverlay(props: Partial<Parameters<typeof ReplayTranscriptOverlay>[0]> = {}) {
  return render(
    <MantineProvider>
      <ReplayTranscriptOverlay lines={lines} activeIndex={1} {...props} />
    </MantineProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.localStorage.clear();
  // Mantine reads prefers-reduced-motion; jsdom has no matchMedia.
  vi.stubGlobal('matchMedia', vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('ReplayTranscriptOverlay', () => {
  test('shows the active line with the one before and after it', () => {
    const { container } = renderOverlay();

    expect(container.textContent).toContain('first');
    expect(container.textContent).toContain('second');
    expect(container.textContent).toContain('third');
    expect(container.textContent).not.toContain('fourth');
  });

  test('renders nothing when there is no transcript', () => {
    const { container } = render(
      <MantineProvider>
        <ReplayTranscriptOverlay lines={[]} activeIndex={-1} />
      </MantineProvider>,
    );

    expect(container.querySelector('[aria-label="Hide transcript"]')).toBeNull();
    expect(container.textContent).not.toContain('first');
  });

  test('seeks on a single click, after the window for a double-click has passed', () => {
    const onSeekToLine = vi.fn();
    const { getByText } = renderOverlay({ onSeekToLine });

    fireEvent.click(getByText('second'));
    expect(onSeekToLine).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(250); });
    expect(onSeekToLine).toHaveBeenCalledWith(1);
  });

  test('a double-click opens an editor and does not also seek', () => {
    const onSeekToLine = vi.fn();
    const onEditLine = vi.fn();
    const { getByText, getByLabelText } = renderOverlay({ onSeekToLine, onEditLine });

    fireEvent.click(getByText('second'));
    fireEvent.doubleClick(getByText('second'));
    act(() => { vi.advanceTimersByTime(500); });

    expect(getByLabelText('Edit transcript line')).toBeDefined();
    expect(onSeekToLine).not.toHaveBeenCalled();
  });

  test('pauses playback when editing starts', () => {
    const onEditStart = vi.fn();
    const { getByText } = renderOverlay({ onEditLine: vi.fn(), onEditStart });

    fireEvent.doubleClick(getByText('second'));

    expect(onEditStart).toHaveBeenCalledTimes(1);
  });

  test('reports each change so it can be saved', () => {
    const onEditLine = vi.fn();
    const { getByText, getByLabelText } = renderOverlay({ onEditLine });

    fireEvent.doubleClick(getByText('second'));
    fireEvent.change(getByLabelText('Edit transcript line'), { target: { value: 'corrected' } });

    expect(onEditLine).toHaveBeenCalledWith(1, 'corrected');
  });

  test('Escape restores the original text and closes the editor', () => {
    const onEditLine = vi.fn();
    const onEditEnd = vi.fn();
    const { getByText, getByLabelText, queryByLabelText } = renderOverlay({ onEditLine, onEditEnd });

    fireEvent.doubleClick(getByText('second'));
    const field = getByLabelText('Edit transcript line');
    fireEvent.change(field, { target: { value: 'typo' } });
    fireEvent.keyDown(field, { key: 'Escape' });

    expect(onEditLine).toHaveBeenLastCalledWith(1, 'second');
    expect(queryByLabelText('Edit transcript line')).toBeNull();
    expect(onEditEnd).toHaveBeenCalled();
  });

  test('Enter closes the editor, keeping what was typed', () => {
    const onEditLine = vi.fn();
    const { getByText, getByLabelText, queryByLabelText } = renderOverlay({ onEditLine });

    fireEvent.doubleClick(getByText('second'));
    const field = getByLabelText('Edit transcript line');
    fireEvent.change(field, { target: { value: 'corrected' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(queryByLabelText('Edit transcript line')).toBeNull();
    expect(onEditLine).toHaveBeenLastCalledWith(1, 'corrected');
  });

  test('holds the three-line window still while a line is being edited', () => {
    const onEditLine = vi.fn();
    const { getByText, container, rerender } = renderOverlay({ onEditLine });

    fireEvent.doubleClick(getByText('second'));

    // Playback moves on underneath; the line being typed into must not slide away.
    rerender(
      <MantineProvider>
        <ReplayTranscriptOverlay lines={lines} activeIndex={3} onEditLine={onEditLine} />
      </MantineProvider>,
    );

    expect(container.textContent).toContain('first');
    expect(container.textContent).not.toContain('fourth');
  });

  test('hides to an edge tab and comes back', () => {
    const { getByLabelText, container } = renderOverlay();

    fireEvent.click(getByLabelText('Hide transcript'));
    expect(container.textContent).not.toContain('second');

    fireEvent.click(getByLabelText('Show transcript'));
    expect(container.textContent).toContain('second');
  });
});
