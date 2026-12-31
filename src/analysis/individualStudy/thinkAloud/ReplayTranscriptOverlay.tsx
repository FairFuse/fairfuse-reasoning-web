import {
  ActionIcon, Box, ColorSwatch, Group, Paper, Text, Textarea, Tooltip, UnstyledButton,
} from '@mantine/core';
import { IconChevronLeft, IconGripVertical, IconX } from '@tabler/icons-react';
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import type { DisplayLine } from './transcriptSync';
import classes from './ReplayTranscriptOverlay.module.css';

const STORAGE_KEY = 'revisit-replay-transcript-overlay';
const WIDTH = 460;

/** Long enough for a double-click to cancel the seek, short enough not to feel laggy. */
const DOUBLE_CLICK_GRACE = 200;

/** Above the study, which the overlay floats over. */
const OVERLAY_Z = 1000;

/**
 * Tooltips portal to the body with Mantine's default z-index of 300, which puts them
 * behind the overlay. They have to clear it, and the overlay's `overflow: hidden` means
 * they cannot simply be rendered in place instead.
 */
const TOOLTIP_Z = OVERLAY_Z + 1;

/** Kept clear of the window edges so the overlay can always be grabbed again. */
const EDGE_MARGIN = 8;

interface Placement {
  x: number;
  y: number;
  hidden: boolean;
}

function readPlacement(): Placement | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) as Placement : null;
  } catch {
    // Private browsing, or blocked site data: fall back to the default position.
    return null;
  }
}

function writePlacement(placement: Placement) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(placement));
  } catch {
    // Losing the position between sessions is not worth failing a render over.
  }
}

/**
 * Shows the line being spoken during replay, with the one before and after it for
 * context, floating over the study so it can sit next to whatever the participant was
 * looking at. Drag it by the handle; hide it to a tab on the right edge; click a line to
 * jump playback to where it starts, or double-click it to correct the text in place.
 */
export function ReplayTranscriptOverlay({
  lines, activeIndex, onSeekToLine, onEditLine, onEditStart, onEditEnd,
}: {
  lines: DisplayLine[],
  activeIndex: number,
  onSeekToLine?: (index: number) => void,
  /** Commits a correction. Saving is debounced upstream. */
  onEditLine?: (index: number, text: string) => void,
  /** Called when a field is opened, so playback can be paused. */
  onEditStart?: () => void,
  /** Called when a field is closed, so a pending save can be flushed. */
  onEditEnd?: () => void,
}) {
  const [placement, setPlacement] = useState<Placement>(() => readPlacement() ?? {
    x: Math.max(EDGE_MARGIN, window.innerWidth - WIDTH - 24),
    y: 96,
    hidden: false,
  });
  const dragOffset = useRef<{ x: number, y: number } | null>(null);

  useEffect(() => writePlacement(placement), [placement]);

  const onPointerDown = useCallback((event: React.PointerEvent) => {
    event.preventDefault();
    dragOffset.current = { x: event.clientX - placement.x, y: event.clientY - placement.y };
    (event.target as Element).setPointerCapture(event.pointerId);
  }, [placement.x, placement.y]);

  const onPointerMove = useCallback((event: React.PointerEvent) => {
    const offset = dragOffset.current;
    if (!offset) {
      return;
    }
    // Clamped so the overlay cannot be dropped where it can no longer be reached.
    setPlacement((prev) => ({
      ...prev,
      x: Math.min(Math.max(EDGE_MARGIN, event.clientX - offset.x), window.innerWidth - WIDTH - EDGE_MARGIN),
      y: Math.min(Math.max(EDGE_MARGIN, event.clientY - offset.y), window.innerHeight - 60),
    }));
  }, []);

  const onPointerUp = useCallback(() => {
    dragOffset.current = null;
  }, []);

  const [editing, setEditing] = useState<{ index: number, draft: string, original: string } | null>(null);
  // A double-click fires two clicks first, so the seek waits long enough to be cancelled.
  const seekTimer = useRef<number | null>(null);

  const cancelPendingSeek = useCallback(() => {
    if (seekTimer.current !== null) {
      window.clearTimeout(seekTimer.current);
      seekTimer.current = null;
    }
  }, []);

  useEffect(() => cancelPendingSeek, [cancelPendingSeek]);

  const onLineClick = useCallback((index: number) => {
    if (editing) {
      return;
    }
    cancelPendingSeek();
    seekTimer.current = window.setTimeout(() => {
      seekTimer.current = null;
      onSeekToLine?.(index);
    }, DOUBLE_CLICK_GRACE);
  }, [cancelPendingSeek, editing, onSeekToLine]);

  const onLineDoubleClick = useCallback((index: number) => {
    if (!onEditLine) {
      return;
    }
    cancelPendingSeek();
    onEditStart?.();
    setEditing({ index, draft: lines[index].text, original: lines[index].text });
  }, [cancelPendingSeek, lines, onEditLine, onEditStart]);

  const closeEditor = useCallback(() => {
    setEditing(null);
    onEditEnd?.();
  }, [onEditEnd]);

  const onDraftChange = useCallback((text: string) => {
    setEditing((prev) => {
      if (!prev) {
        return prev;
      }
      onEditLine?.(prev.index, text);
      return { ...prev, draft: text };
    });
  }, [onEditLine]);

  const onEditorKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setEditing((prev) => {
        if (prev) {
          onEditLine?.(prev.index, prev.original);
        }
        return null;
      });
      onEditEnd?.();
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      closeEditor();
    }
  }, [closeEditor, onEditEnd, onEditLine]);

  // Held still while a field is open: a seek or a time update would otherwise slide the
  // line being typed into out from under the cursor.
  const frozenCentre = useRef<number | null>(null);
  if (editing && frozenCentre.current === null) {
    frozenCentre.current = activeIndex;
  } else if (!editing) {
    frozenCentre.current = null;
  }
  const centre = editing ? (frozenCentre.current ?? activeIndex) : activeIndex;

  const window3 = useMemo(() => {
    if (centre < 0) {
      return [];
    }
    return [centre - 1, centre, centre + 1]
      .filter((i) => i >= 0 && i < lines.length)
      .map((i) => ({ index: i, line: lines[i], active: i === activeIndex }));
  }, [centre, activeIndex, lines]);

  if (lines.length === 0) {
    return null;
  }

  if (placement.hidden) {
    return (
      <Tooltip label="Show transcript" position="left" zIndex={TOOLTIP_Z}>
        <ActionIcon
          variant="filled"
          size="lg"
          radius="sm"
          onClick={() => setPlacement((prev) => ({ ...prev, hidden: false }))}
          style={{
            position: 'fixed', right: 0, top: '40%', zIndex: OVERLAY_Z,
          }}
          aria-label="Show transcript"
        >
          <IconChevronLeft size={18} />
        </ActionIcon>
      </Tooltip>
    );
  }

  return (
    <Paper
      shadow="md"
      withBorder
      p={0}
      style={{
        position: 'fixed',
        left: placement.x,
        top: placement.y,
        width: WIDTH,
        zIndex: OVERLAY_Z,
        overflow: 'hidden',
      }}
    >
      <Group
        gap={4}
        px="xs"
        py={4}
        bg="gray.1"
        justify="space-between"
        wrap="nowrap"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ cursor: 'grab', touchAction: 'none', userSelect: 'none' }}
      >
        <Group gap={4} wrap="nowrap">
          <IconGripVertical size={14} />
          <Text size="xs" c="dimmed">Transcript</Text>
        </Group>
        <ActionIcon
          variant="subtle"
          size="sm"
          color="gray"
          onClick={() => setPlacement((prev) => ({ ...prev, hidden: true }))}
          aria-label="Hide transcript"
        >
          <IconX size={14} />
        </ActionIcon>
      </Group>

      <Box px="sm" py="xs">
        {window3.length === 0
          ? <Text size="sm" c="dimmed" fs="italic">Waiting for playback…</Text>
          : window3.map(({ index, line, active }) => (
            <Group key={index} gap={6} wrap="nowrap" align="flex-start" py={2}>
              {line.tags.length > 0 && (
                <Group gap={2} wrap="nowrap" pt={4}>
                  {line.tags.map((tag) => (
                    <Tooltip key={tag.id} label={tag.name} withArrow zIndex={TOOLTIP_Z}>
                      <ColorSwatch size={8} color={tag.color} />
                    </Tooltip>
                  ))}
                </Group>
              )}
              {editing?.index === index ? (
                <Textarea
                  autoFocus
                  rows={2}
                  size="sm"
                  value={editing.draft}
                  onChange={(event) => onDraftChange(event.currentTarget.value)}
                  onKeyDown={onEditorKeyDown}
                  onBlur={closeEditor}
                  style={{ flex: 1 }}
                  aria-label="Edit transcript line"
                />
              ) : (
                <UnstyledButton
                  onClick={() => onLineClick(index)}
                  onDoubleClick={() => onLineDoubleClick(index)}
                  disabled={!onSeekToLine && !onEditLine}
                  className={classes.line}
                  style={{ flex: 1 }}
                >
                  <Text
                    size="sm"
                    c={active ? undefined : 'dimmed'}
                    fw={active ? 600 : 400}
                  >
                    {line.text}
                  </Text>
                </UnstyledButton>
              )}
            </Group>
          ))}
      </Box>
    </Paper>
  );
}
