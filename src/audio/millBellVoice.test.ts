import { beforeEach, describe, expect, it, vi } from 'vitest';

const manager = vi.hoisted(() => ({ muted: false, state: 'running', made: 0, resumed: 0 }));
vi.mock('../utils/audioManager', () => {
  const make = () => {
    manager.made += 1;
    throw new Error('stop after the first node');
  };
  return {
    audioManager: {
      get muted() {
        return manager.muted;
      },
      resume: () => {
        manager.resumed += 1;
        return Promise.resolve();
      },
      getAudioContext: () => ({ state: manager.state, currentTime: 1, createGain: make }),
      getAnalyzerMasterGain: () => ({}),
    },
  };
});

import {
  MILL_BELL_EARSHOT,
  MILL_BELL_PRIME_HZ,
  millBellLevel,
  playMillBell,
} from './millBellVoice';
import { SCHOOL_BELL_PRIME_HZ } from './schoolBellVoice';

const NEAR = { distance: 40, pan: 0, indoors: false };

describe("the mill bell's voice", () => {
  beforeEach(() => Object.assign(manager, { muted: false, state: 'running', made: 0, resumed: 0 }));

  it('makes nothing at all while muted, and never wakes sleeping audio', () => {
    playMillBell(NEAR);
    expect(manager.made).toBe(1);
    for (const change of [{ muted: true }, { state: 'suspended' }]) {
      Object.assign(manager, { muted: false, state: 'running', made: 0 }, change);
      expect(playMillBell(NEAR)).toBe(false);
      expect([manager.made, manager.resumed]).toEqual([0, 0]);
    }
  });

  it('is deeper than the school bell, softer indoors, and gone at the edge of earshot', () => {
    expect(MILL_BELL_PRIME_HZ).toBeLessThan(SCHOOL_BELL_PRIME_HZ / 2);
    expect(millBellLevel(60, true)).toBeLessThan(millBellLevel(60) / 2);
    let last = Infinity;
    for (const d of [0, 50, 120, 300, MILL_BELL_EARSHOT - 1]) {
      expect(millBellLevel(d)).toBeLessThanOrEqual(last);
      last = millBellLevel(d);
    }
    expect(playMillBell({ ...NEAR, distance: MILL_BELL_EARSHOT })).toBe(false);
    expect(manager.made).toBe(0);
  });
});
