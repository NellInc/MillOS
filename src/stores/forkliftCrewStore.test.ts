import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  forkliftCrewLive,
  forkliftCrewNow,
  isForkliftCrewActive,
  isForkliftRunning,
} from './forkliftCrewStore';

describe('forklift crew heartbeats', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // A held frame (holdFrame) redraws one instant of the render clock while
  // seconds of wall time pass between redraws. Stamped on performance.now(),
  // each side read the other as stopped and the operator stepped off and on
  // the cab between two shots of the same instant (indoor-sky-v4 milling,
  // interior and sifting: 0.03-0.18% of the frame moving under the hold).
  // Working if a held render clock keeps the crew exactly as it was.
  it('stays fresh while the render clock is held, however much wall time passes', () => {
    const entry = forkliftCrewLive('crew-clock-held');
    entry.state = { phase: 'aboard', timer: 0, handover: null };
    const wall = vi.spyOn(performance, 'now');

    wall.mockReturnValue(10_000);
    const held = forkliftCrewNow(42);
    entry.heartbeat = held;
    entry.vehicleHeartbeat = held;

    // Five seconds of wall time, and the next redraw is the same instant.
    wall.mockReturnValue(15_000);
    const redraw = forkliftCrewNow(42);
    expect(isForkliftCrewActive(entry, redraw, 0)).toBe(true);
    expect(isForkliftRunning(entry, redraw, 0)).toBe(true);
    // The DOM inspector reads the last recorded time, not the wall.
    expect(isForkliftCrewActive(entry, forkliftCrewNow(), 0)).toBe(true);
  });

  it('still goes stale when the render clock runs and nobody steps the crew', () => {
    const entry = forkliftCrewLive('crew-clock-stopped');
    entry.state = { phase: 'aboard', timer: 0, handover: null };
    entry.heartbeat = forkliftCrewNow(100);
    entry.vehicleHeartbeat = entry.heartbeat;

    // The forklift keeps drawing for 1.5 s of render time; the crew does not step.
    const later = forkliftCrewNow(101.5);
    expect(isForkliftCrewActive(entry, later, 1000 / 60)).toBe(false);
    // A single long frame (a hitch or a tab return) is not read as a stop.
    expect(isForkliftCrewActive(entry, later, 1500)).toBe(true);
  });

  it('reads a beat stamped by a remounted canvas (a clock that restarted) as stale', () => {
    const entry = forkliftCrewLive('crew-clock-remount');
    entry.state = { phase: 'aboard', timer: 0, handover: null };
    entry.heartbeat = forkliftCrewNow(600);
    entry.vehicleHeartbeat = entry.heartbeat;
    // The new root's clock starts again from zero.
    const restarted = forkliftCrewNow(0.016);
    expect(isForkliftCrewActive(entry, restarted, 16)).toBe(false);
    expect(isForkliftRunning(entry, restarted, 16)).toBe(false);
    entry.heartbeat = restarted;
    expect(isForkliftCrewActive(entry, forkliftCrewNow(0.032), 16)).toBe(true);
  });
});
