import { describe, expect, it } from 'vitest';
import { getShiftForHour } from '../../stores/gameSimulationStore';
import {
  FIRST_STROKE_S,
  MILL_BELL_HOURS,
  SWING_MOST,
  SWING_S,
  createMillBell,
  millBellAngle,
  stepMillBell,
  strokesAt,
} from './millBellClock';
import { PIGEONS, createPigeonPose, flightOver, pigeonAt } from './pigeonFlight';

/** Run the plant's clock from `from` for `seconds` at `pace`; the hours at which strokes fell. */
function run(from: number, seconds: number, pace: number, frame = 1 / 60) {
  const bell = createMillBell();
  const fell: number[] = [];
  for (let t = 0; t <= seconds; t += frame) {
    const hour = (from + (t * pace) / 3600) % 24;
    if (stepMillBell(bell, hour, pace, frame)) fell.push(hour);
  }
  return { bell, fell };
}

describe("the mill's bell", () => {
  it('strikes at noon and at every change of shift, and at no other hour', () => {
    const changes = Array.from({ length: 24 }, (_, h) => h).filter(
      (h) => getShiftForHour(h) !== getShiftForHour((h + 23) % 24)
    );
    expect([...MILL_BELL_HOURS]).toEqual([...changes, 12].sort((a, b) => a - b));
    for (let h = 0; h < 24; h++) {
      const { fell } = run((h + 23.97) % 24, 40, 30);
      const due = (MILL_BELL_HOURS as readonly number[]).includes(h);
      expect(fell.length, `${h}:00`).toBe(due ? strokesAt(h) : 0);
    }
    expect(MILL_BELL_HOURS.map(strokesAt)).toEqual([6, 12, 2, 10]);
  });

  it('lets the first stroke fall on the hour at every pace', () => {
    for (const pace of [15, 30, 60, 120]) {
      const { fell } = run(11.8, (0.25 * 3600) / pace + 40, pace);
      expect(fell.length, `pace ${pace}`).toBe(12);
      // Within a tenth of a second on the player's side of the screen.
      expect((Math.abs(fell[0] - 12) * 3600) / pace, `pace ${pace}`).toBeLessThan(0.1);
    }
  });

  it('rings nothing after a jump, quiets a ringing bell, and waits through a pause', () => {
    const bell = createMillBell();
    stepMillBell(bell, 9, 30, 0.016);
    expect(stepMillBell(bell, 12.01, 30, 0.016)).toBe(false);
    expect(bell.moving).toBe(false);
    const ringing = run(11.99, 6, 30).bell;
    expect(ringing.striking).toBe(true);
    const { since, struck } = ringing;
    for (let i = 0; i < 300; i++) expect(stepMillBell(ringing, ringing.hour, 0, 0.016)).toBe(false);
    expect([ringing.since, ringing.struck]).toEqual([since, struck]);
    stepMillBell(ringing, 15, 30, 0.016);
    expect([ringing.striking, ringing.moving]).toEqual([false, false]);
  });

  it('hangs still again, and meets the clapper at the end of a swing', () => {
    for (const strokes of [2, 6, 10, 12]) {
      expect(Math.abs(millBellAngle(-FIRST_STROKE_S, strokes))).toBeLessThan(1e-6);
      for (let k = 0; k < strokes; k++)
        expect(Math.abs(millBellAngle(k * SWING_S, strokes))).toBeGreaterThan(SWING_MOST * 0.97);
      expect(millBellAngle((strokes - 1) * SWING_S + 23, strokes)).toBe(0);
      for (let t = -3; t < 60; t += 0.05)
        expect(Math.abs(millBellAngle(t, strokes))).toBeLessThanOrEqual(SWING_MOST);
    }
  });
});

describe('the pigeons on the clock tower', () => {
  const pose = createPigeonPose();
  /** The clock house with its roof, and the lantern on it: half width, back, front, top. */
  const solid = [
    { half: 3.6, back: 43, front: 51.0, top: 31 },
    { half: 2.0, back: 44.3, front: 48.2, top: 41.7 },
  ];

  it('sit in their own places before the first stroke and after the flight, before the bell is still', () => {
    for (const strokes of [2, 6, 10, 12]) {
      const over = flightOver(strokes);
      expect(over).toBeLessThan((strokes - 1) * SWING_S + 22);
      PIGEONS.forEach((perch, i) => {
        for (const t of [-1, 0, over]) {
          pigeonAt(i, t, strokes, pose);
          expect([pose.x, pose.y, pose.z, pose.fold]).toEqual([perch.x, perch.y, perch.z, 1]);
        }
      });
    }
  });

  it('are all in the air in two seconds, never leap, and keep clear of the tower', () => {
    for (const strokes of [2, 12])
      PIGEONS.forEach((perch, i) => {
        pigeonAt(i, 2, strokes, pose);
        expect(Math.hypot(pose.x - perch.x, pose.y - perch.y, pose.z - perch.z)).toBeGreaterThan(2);
        let { x, y, z } = perch;
        for (let t = 0; t < flightOver(strokes); t += 1 / 30) {
          pigeonAt(i, t, strokes, pose);
          const step = Math.hypot(pose.x - x, pose.y - y, pose.z - z) * 30;
          expect(step, `bird ${i} at ${t.toFixed(2)}`).toBeLessThan(24);
          ({ x, y, z } = pose);
          for (const { half, back, front, top } of solid)
            expect(
              Math.abs(x) < half && z > back && z < front && y < top,
              `bird ${i} inside the tower at ${t.toFixed(2)}: ${x} ${y} ${z}`
            ).toBe(false);
        }
      });
  });
});
