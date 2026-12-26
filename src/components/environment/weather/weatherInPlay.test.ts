import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WEATHER_FRONT } from '../../../shaders/weatherFront';
import { LIVE_SKY } from '../../../simulation/liveSky';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { WeatherDriver } from './WeatherDriver';

const driver = vi.hoisted(() => ({
  frame: null as ((state: unknown, delta: number) => void) | null,
  leave: null as (() => void) | null,
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useMemo: (make: () => unknown) => make(),
  useEffect: (effect: () => () => void) => {
    driver.leave = effect();
  },
}));
vi.mock('@react-three/fiber', () => ({
  useFrame: (frame: typeof driver.frame) => {
    driver.frame = frame;
  },
  useThree: () => null,
}));
vi.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));

const game = useGameSimulationStore;
const original = game.getState();
let seconds = 0;
/** One look at the sky, `pass` seconds of real play later. */
function play(pass: number): void {
  game.getState().tickGameTime(pass);
  seconds += pass;
  driver.frame?.({ clock: { elapsedTime: seconds } }, pass);
}

beforeEach(() => {
  game.setState({ gameDay: 0, gameTime: 6, weather: 'clear', timeOfDayHeld: false });
  game.getState().setGameSpeed(180);
  seconds = 0;
  WeatherDriver();
});
afterEach(() => {
  driver.leave?.();
  game.setState(original);
});

it('gives three days of play cloud, rain and a clearing sky, and writes nothing but the weather', () => {
  const words: string[] = [];
  let bright = 0;
  let grey = 0;
  while (game.getState().gameDay < 3) {
    game.getState().tickGameTime(0.25);
    seconds += 0.25;
    const { weather: _was, ...before } = game.getState();
    driver.frame?.({ clock: { elapsedTime: seconds } }, 0.25);
    const { weather, ...after } = game.getState();
    expect(after).toEqual(before);
    if (words.at(-1) !== weather) words.push(weather);
    bright = Math.max(bright, LIVE_SKY.lightMultiplier);
    grey = Math.max(grey, LIVE_SKY.cloudCoverage);
  }
  // Day 1: a shower and out again. Day 2: a grey morning that lifts. Day 3: a wet evening that clears.
  expect(words.join(' ')).toBe(
    'clear cloudy rain cloudy clear cloudy clear cloudy rain cloudy clear'
  );
  expect(bright).toBeGreaterThan(0.95);
  expect(grey).toBeGreaterThan(0.65);
});

it('moves a front in every frame, not only when the hour ticks', () => {
  game.setState({ gameTime: 14.8 });
  game.getState().setGameSpeed(30);
  const edge = WEATHER_FRONT.uFrontA.value;
  let last = 0;
  for (let i = 0; i < 90; i += 1) {
    if (i % 30 === 0) game.getState().tickGameTime(0.5);
    driver.frame?.({ clock: { elapsedTime: i / 60 } }, 1 / 60);
    // It starts on the first tick and has something to follow from the second.
    if (i >= 30) {
      expect(last - edge.x).toBeGreaterThan(0);
      expect(last - edge.x).toBeLessThan(0.01);
    }
    last = edge.x;
  }
});

it('leaves the storm to the incident: it neither starts one nor lifts one', () => {
  play(0.25);
  game.getState().setWeather('storm');
  for (let i = 0; i < 400; i += 1) {
    play(0.25);
    expect(game.getState().weather).toBe('storm');
  }
  expect(LIVE_SKY.stormHere).toBeGreaterThan(0.9);
  // The incident is over: its last rain falls and then the sky is the calendar's again.
  game.getState().setWeather('clear');
  play(0.25);
  expect(game.getState().weather).toBe('rain');
  for (let i = 0; i < 400; i += 1) play(0.25);
  expect(game.getState().weather).not.toBe('rain');
});
