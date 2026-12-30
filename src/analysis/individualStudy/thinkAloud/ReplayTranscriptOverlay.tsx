import {
  ActionIcon, Box, ColorSwatch, Group, Paper, Text, Tooltip, UnstyledButton,
} from '@mantine/core';
import { IconChevronLeft, IconGripVertical, IconX } from '@tabler/icons-react';
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import type { DisplayLine } from './transcriptSync';
import classes from './ReplayTranscriptOverlay.module.css';

const STORAGE_KEY = 'revisit-replay-transcript-overlay';
const WIDTH = 460;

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
 * jump playback to where it starts.
 */
export function ReplayTranscriptOverlay({
  lines, activeIndex, onSeekToLine,
}: {
  lines: DisplayLine[], activeIndex: number, onSeekToLine?: (index: number) => void,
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

  const window3 = useMemo(() => {
    if (activeIndex < 0) {
      return [];
    }
    return [activeIndex - 1, activeIndex, activeIndex + 1]
      .filter((i) => i >= 0 && i < lines.length)
      .map((i) => ({ index: i, line: lines[i], active: i === activeIndex }));
  }, [activeIndex, lines]);

  if (lines.length === 0) {
    return null;
  }

  if (placement.hidden) {
    return (
      <Tooltip label="Show transcript" position="left">
        <ActionIcon
          variant="filled"
          size="lg"
          radius="sm"
          onClick={() => setPlacement((prev) => ({ ...prev, hidden: false }))}
          style={{
            position: 'fixed', right: 0, top: '40%', zIndex: 1000,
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
        zIndex: 1000,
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
                    <Tooltip key={tag.id} label={tag.name} withArrow>
                      <ColorSwatch size={8} color={tag.color} />
                    </Tooltip>
                  ))}
                </Group>
              )}
              <UnstyledButton
                onClick={() => onSeekToLine?.(index)}
                disabled={!onSeekToLine}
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
            </Group>
          ))}
      </Box>
    </Paper>
  );
}
