// @vitest-environment node
import { expect, it } from 'vitest';
import type { BufferAttribute } from 'three';
import { coachCabin, setSaloonClock, stepCoachStrap } from './CoachCabin';
import { COMMUNITY_TRANSIT_GEOMETRY, setCoachWeather } from './CommunityTransit';

it('sweeps only the four wiper parts, clear of the glass and centre pillar', () => {
  const g = COMMUNITY_TRANSIT_GEOMETRY.bus;
  const p = g.attributes.position as BufferAttribute;
  setCoachWeather(0, 0, 0, 'clear', 0);
  const parked = p.array.slice();
  const first = p.count - 4 * 36;
  let gap = Infinity,
    edge = Infinity;
  try {
    for (let i = 0; i <= 60; i++) {
      setCoachWeather(0, 0, 0, 'rain', i / 60);
      for (let j = first; j < p.count; j++) {
        const glass = 3.966 - (p.getY(j) - 1.563) * (0.049 / 0.867);
        gap = Math.min(gap, p.getZ(j) - glass);
        const x = Math.abs(p.getX(j));
        edge = Math.min(edge, x - 0.02, 0.775 - x);
      }
    }
    expect(gap).toBeGreaterThan(0.001);
    expect(edge).toBeGreaterThan(0.01);
    expect(p.array.subarray(0, first * 3).every((n, i) => parked[i] === n)).toBe(true);
    expect(p.array.slice(first * 3)).not.toEqual(parked.slice(first * 3));
    const version = p.version;
    setCoachWeather(0, 0, 0, 'rain', 1);
    expect(p.version).toBe(version);
  } finally {
    setCoachWeather(0, 0, 0, 'clear', 0);
  }
  expect(p.array.every((n, i) => parked[i] === n)).toBe(true);
});

it('shows 03:30 clockwise from the saloon and leaves the doorway clear', () => {
  const asset = coachCabin();
  try {
    setSaloonClock(asset.mount, 3.5);
    const p = asset.mount.attributes.position;
    const hour = p.count - 8,
      minute = p.count - 4;
    expect(p.getX(hour)).toBeLessThan(-0.345);
    expect(p.getY(hour)).toBeLessThan(2.553);
    expect(p.getY(minute)).toBeCloseTo(2.482, 5);
    let clearance = Infinity;
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) >= 1.8 && p.getZ(i) <= 3) clearance = Math.min(clearance, p.getY(i));
    }
    expect(clearance).toBeGreaterThan(2.6);
  } finally {
    for (const part of Object.values(asset)) part.dispose();
  }
});

it('settles the straps at the same rate across frame rates and holds on pause', () => {
  const sample = (fps: number) => {
    const axis = { value: 0, velocity: 0 };
    for (let i = 0; i < fps / 2; i++) stepCoachStrap(axis, 1, 1 / fps);
    return axis;
  };
  const slow = sample(16),
    fast = sample(120);
  expect(slow.value).toBeGreaterThan(1);
  expect(slow.value).toBeCloseTo(fast.value, 10);
  stepCoachStrap(slow, 0, 0);
  expect(slow.velocity).toBeCloseTo(fast.velocity, 10);
  stepCoachStrap(slow, 0, 4);
  expect(slow).toEqual({ value: 0, velocity: 0 });
});
