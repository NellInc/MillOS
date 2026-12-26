import { useLayoutEffect, useState } from 'react';

/** What `read` finds, found again whenever the window or a part named by `parts` changes size. */
function useReading(active: boolean, parts: string, read: () => string | null): string | null {
  const [reading, setReading] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!active) {
      setReading(null);
      return;
    }
    const measure = () => setReading(read());
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    document.querySelectorAll(parts).forEach((part) => observer?.observe(part));
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [active, parts, read]);
  return reading;
}

const CLOCK = '[data-compact-hud] [data-testid="hud-clock"]';
const FOLDED_PLAYER = '[data-music-player][data-folded]';
function readRoom(): string | null {
  const to = document.querySelector(CLOCK)?.getBoundingClientRect().left ?? 0;
  if (to <= 0) return null;
  const from = document.querySelector(FOLDED_PLAYER)?.getBoundingClientRect().right ?? 0;
  return `${Math.ceil(from)} ${Math.floor(to)}`;
}

/**
 * The room before the centred clock and bell of a phone held sideways or a small
 * window, in px from the left: from the edge, or the folded music player, to the
 * clock. Null while they are not on screen or not measured. The clock's row widens
 * when a pause is named in it, and moves over for a machine's Inspector, so its
 * place is read, not assumed.
 * Working if a public address line between the two never lies over either.
 */
export function useRoomBeforeClock(active: boolean): { from: number; to: number } | null {
  const room = useReading(active, `[data-compact-hud], ${CLOCK}, [data-music-player]`, readRoom);
  if (room === null) return null;
  const [from, to] = room.split(' ').map(Number);
  return { from, to };
}

/**
 * Where the notes of a wide window start (HudResult: the partner's question and the
 * last result, or neither), and with them an announcement's caption, their next row.
 * A window under 80rem across has no room beside the music player (left) or an open
 * workspace (right): below the one, and below a stop's title there (EmergencyOverlay),
 * centred clear of the other. In rem, as no media query counts it, since large
 * interface text takes the room as a smaller window does; the middle of each clamp is
 * far under its first length or far over its last. src/index.css adds what moves both:
 * a status bar of two rows, a walk, a stop's title of two lines.
 */
export const notesTop = (stopped: boolean): string =>
  stopped
    ? 'top-[6.75rem] [:where(html)_&]:top-[clamp(6.75rem,calc((80rem-100vw)*1000),10.75rem)]'
    : 'top-14 [:where(html)_&]:top-[clamp(3.5rem,calc((80rem-100vw)*1000),8rem)]';

const NOTES = '[data-hud-notes]';
const readNotesHeight = (): string | null => {
  const height = document.querySelector(NOTES)?.getBoundingClientRect().height ?? 0;
  return height > 0 ? `calc(${Math.ceil(height)}px + 0.375rem)` : null;
};

/**
 * How far under the notes' start their next row begins. Their rows wrap with the
 * language, the text size and the room, so their height is read, not assumed.
 * Working if a late order's three rows in Portuguese keep clear of the caption.
 */
export function useNotesHeight(active: boolean): string | null {
  return useReading(active, NOTES, readNotesHeight);
}
