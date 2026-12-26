import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { useUIStore } from '../../stores/uiStore';
import { MillOSMusicPlayer } from '../ui-new/MillOSMusicPlayer';
import { MobileControlsOverlay } from './MobileControlsOverlay';

const phone = vi.hoisted(() => ({ isMobile: true, isUpright: false, isCompactLayout: true }));
const music = vi.hoisted(() => ({ playing: false, togglePlayback: vi.fn() }));
vi.mock('../../hooks/useMobileDetection', () => ({
  useMobileDetection: () => phone,
  getMobileDetection: () => phone,
}));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('../../hooks/useAudioState', () => ({
  useMusicPlayerState: () => ({
    currentTrack: { id: 'wakes', name: 'The Mill Wakes', artist: 'Nell Watson', trackNumber: 1 },
    availableTracks: [{ id: 'wakes', name: 'The Mill Wakes', durationSeconds: 289 }],
    hiddenTracks: [],
    shuffle: false,
    positionSeconds: 0,
    durationSeconds: 289,
    nextTrack: vi.fn(),
    prevTrack: vi.fn(),
    selectTrack: vi.fn(),
    setShuffle: vi.fn(),
    setTrackHidden: vi.fn(),
    seek: vi.fn(),
    ...music,
  }),
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: null, gl: { domElement: document.createElement('canvas') } }),
  useFrame: () => undefined,
}));
vi.mock('./MobilePanel', () => ({ MobilePanel: () => null }));

const height = window.innerHeight;
beforeEach(() => {
  phone.isUpright = false;
  music.playing = false;
  music.togglePlayback.mockClear();
  window.innerHeight = 340;
  useUIStore.getState().setFpsMode(true);
});
afterEach(() => {
  cleanup();
  window.innerHeight = height;
  localStorage.removeItem('millos-music-live-lyrics');
  useForkliftDriveStore.setState({ drivenId: null, workOffer: null, workRefusal: null });
  useUIStore.getState().setFpsMode(false);
});

const button = (name: string) => screen.getByRole('button', { name });
/** The px in a class such as bottom-[96px], left-[max(0.75rem,…)] or size-12, at 16 px a rem. */
const px = (element: Element, name: string): number => {
  const [, value, unit, step] =
    new RegExp(`(?:^|\\s)${name}-(?:\\[(?:max\\()?([\\d.]+)(px|rem)|(\\d+)(?=\\s|$))`).exec(
      element.className
    ) ?? [];
  expect(value ?? step, `${name} on ${element.className}`).toBeDefined();
  return step ? Number(step) * 4 : Number(value) * (unit === 'rem' ? 16 : 1);
};
interface Box {
  left: number;
  top: number;
  size: number;
}
const meet = (a: Box, b: Box) =>
  a.left < b.left + b.size &&
  b.left < a.left + a.size &&
  a.top < b.top + b.size &&
  b.top < a.top + a.size;

// Seen on a phone held sideways: the music player lay over the walking pad at
// large text and, in a browser, whose own bars leave the page about 340 px, over
// its forward button at any size. In a forklift "raise" was off the top.
describe('the touch controls of a phone held sideways', () => {
  /** What the pad and the driving buttons stand off the edges by, a notch aside. */
  const MARGIN = 16;

  it.each([320, 340, 390])('leave the whole pad free of the music player at %i px', (screenPx) => {
    render(
      <>
        <MobileControlsOverlay />
        <MillOSMusicPlayer />
      </>
    );
    const player: Box = {
      left: px(document.querySelector('[data-music-player]')!, 'left'),
      top: px(document.querySelector('[data-music-player]')!, 'top'),
      size: px(button('Expand playlist'), 'size'),
    };
    const pad = button('Move forward').parentElement!;
    const side = px(pad, 'size');
    const left = px(pad.parentElement!, 'left') + MARGIN;
    const top = screenPx - px(pad.parentElement!, 'bottom') - MARGIN - side;
    const key = px(button('Move forward'), 'size');
    const middle = (side - key) / 2;
    for (const [name, x, y] of [
      ['forward', middle, 0],
      ['left', 0, middle],
      ['right', side - key, middle],
      ['back', middle, side - key],
    ] as const)
      expect(meet({ left: left + x, top: top + y, size: key }, player), name).toBe(false);
    expect(top).toBeGreaterThanOrEqual(0);
  });

  it.each([320, 340, 390])(
    'keep the forks on the screen, under the view buttons, at %i px',
    (h) => {
      useForkliftDriveStore.setState({ drivenId: 'forklift-2', workOffer: 'pickup' });
      render(<MobileControlsOverlay />);
      const raise = button('Raise forks');
      const forks = raise.parentElement!;
      const words = button('Pick up pallet').parentElement!;
      expect(forks).toContainElement(button('Lower forks'));
      expect(words).toContainElement(screen.getByTestId('forklift-touch-leave'));
      expect(words).not.toContainElement(raise);
      const row = forks.parentElement!;
      expect(row).toBe(words.parentElement);
      expect(row).toHaveClass('flex-row-reverse');
      const corner = row.parentElement!;
      const top = h - px(corner, 'bottom') - MARGIN - 2 * px(raise, 'size') - px(forks, 'gap');
      // The view buttons: 16 px down, 8 px more, 44 px tall.
      expect(top).toBeGreaterThanOrEqual(16 + 8 + 44);
    }
  );

  // A machine's Inspector has the right side there: the buttons it would lie on wait.
  it.each(['data-view-buttons', 'data-walk-buttons'])('%s is what the styles hide', (hook) => {
    render(<MobileControlsOverlay />);
    expect(document.querySelectorAll(`[${hook}] button`).length).toBeGreaterThan(0);
    expect(readFileSync('src/index.css', 'utf8')).toMatch(
      /:is\(\[data-view-buttons\], \[data-walk-buttons\]\) \{\s+visibility: hidden/
    );
  });

  it.each(['MiniMap', 'WalkGuide'])('%s starts past the pad, beside a notch too', (name) => {
    const source = readFileSync(`src/components/game/${name}.tsx`, 'utf8');
    const start = /landscape:left-\[calc\((\d+)px\+max\(16px,env\(safe-area-inset-left\)\)\)\]/;
    render(<MobileControlsOverlay />);
    const pad = button('Move forward').parentElement!;
    expect(Number(start.exec(source)?.[1])).toBeGreaterThanOrEqual(
      px(pad.parentElement!, 'left') + px(pad, 'size')
    );
  });
});

// Folded, the player is its picture. Working if one press opens all of it, one
// folds it again, and the music can be stopped while an alarm holds the player.
describe('the music player on a phone held sideways', () => {
  const names = () => screen.getAllByRole('button').map((node) => node.getAttribute('aria-label'));

  it('is one button that opens the whole player and folds it again', () => {
    localStorage.setItem('millos-music-live-lyrics', 'on');
    render(<MillOSMusicPlayer />);
    expect(names()).toEqual(['Expand playlist']);
    fireEvent.click(button('Expand playlist'));
    expect(names()).toEqual(
      expect.arrayContaining(['Collapse playlist', 'Show lyrics', 'Play music', 'Next song'])
    );
    expect(screen.getByRole('region', { name: 'Playlist' })).toBeInTheDocument();
    fireEvent.click(button('Collapse playlist'));
    expect(names()).toEqual(['Expand playlist']);
  });

  it('stops and starts the music while it is held', () => {
    music.playing = true;
    const { rerender } = render(<MillOSMusicPlayer distractionFree />);
    expect(names()).toEqual(['Pause music']);
    fireEvent.click(button('Pause music'));
    expect(music.togglePlayback).toHaveBeenCalledTimes(1);
    music.playing = false;
    act(() => rerender(<MillOSMusicPlayer distractionFree />));
    expect(button('Play music')).toBeEnabled();
  });

  it.each([
    ['upright', true, 340, true],
    ['on a tall screen', false, 744, false],
  ])('keeps its whole bar %s', (_where, upright, tall, onFoot) => {
    phone.isUpright = upright;
    window.innerHeight = tall;
    useUIStore.getState().setFpsMode(onFoot);
    render(<MillOSMusicPlayer />);
    expect(names()).toEqual(['Expand playlist', 'Show lyrics', 'Play music', 'Next song']);
  });

  it('is folded on a tall screen too on foot, where the map stands under it', () => {
    window.innerHeight = 744;
    render(<MillOSMusicPlayer />);
    expect(names()).toEqual(['Expand playlist']);
  });
});
