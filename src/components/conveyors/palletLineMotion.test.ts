import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { floorOn } from '../../constants/floorFinish';
import { PALLET_LIFT, palletLineSolids } from '../../constants/palletLineLayout';
import { counterCell } from '../machines/PackerCounters';
import { getMillPalletSacks } from '../../utils/millSack';
import { createClingFilm, FILM_TOP } from '../props/clingFilm';
import {
  ARM_FROM,
  CELL_SACK,
  CELL_SACKS,
  cellSack,
  cellState,
  createCellSack,
  createCellState,
  isSack,
  newestSack,
  oldestSack,
  PALLET_SACKS,
  PLACES,
  RIDE,
  SACK_SECONDS,
} from './palletLineMotion';

/** The line's usual setting: `productionSpeed` 0.8 at the standard pace. */
const USUAL = 0.8;
const secondsOf = (places: number) => (places * SACK_SECONDS) / USUAL;

describe('the pallet line (B1)', () => {
  it('carries each sack from its spout to the pallet within fifteen seconds, without a jump', () => {
    const state = createCellState();
    const sack = createCellSack();
    const last = new THREE.Vector3();
    const step = 1 / 120;
    for (let k = PLACES * 4; k < PLACES * 4 + PALLET_SACKS; k += 1) {
      let known = false;
      let laidAt = Infinity;
      for (let at = -RIDE - 0.6; at < PLACES + 6; at += step) {
        cellState(k + at, state);
        if (!cellSack(k, state, sack)) {
          expect(known, `sack ${k} goes out of sight at ${at}`).toBe(false);
          continue;
        }
        // The arm swings a sack at up to 4 m/s; anything past 5 is a jump.
        if (known)
          expect(sack.position.distanceTo(last), `sack ${k} at ${at}`).toBeLessThan(
            5 * secondsOf(step)
          );
        known = true;
        last.copy(sack.position);
        const course = (k % PLACES) >> 1;
        if (laidAt === Infinity && state.courses >= course + 1 && at > 2) laidAt = at;
      }
      expect(secondsOf(laidAt), `sack ${k}`).toBeLessThan(15);
    }
  });

  // ART finFloor: runs with the switch on (`floorFinish.switchedOn.test.ts`); a plain `it` once it is on for good
  it.runIf(floorOn(10))('swings its arm without a jump, home from a finished pallet too', () => {
    const state = createCellState();
    const last = cellState(PLACES * 5, state).arm.pair.clone();
    const step = 1 / 120;
    for (let sent = PLACES * 5 + step; sent < PLACES * 7; sent += step) {
      const { pair } = cellState(sent, state).arm;
      expect(pair.distanceTo(last), `at ${sent}`).toBeLessThan(5 * secondsOf(step));
      last.copy(pair);
    }
  });

  it('never lays one sack inside another, and never has more than it can draw', () => {
    const state = createCellState();
    const sack = createCellSack();
    const flat: { k: number; at: THREE.Vector3 }[] = [];
    for (let sent = PLACES * 5; sent < PLACES * 6; sent += 0.05) {
      cellState(sent, state);
      flat.length = 0;
      let drawn = 0;
      for (let k = oldestSack(state); k <= newestSack(state); k += 1) {
        if (!cellSack(k, state, sack)) continue;
        drawn += 1;
        if (state.sent - k > 0.4) flat.push({ k, at: sack.position.clone() });
      }
      expect(drawn).toBeLessThanOrEqual(CELL_SACKS);
      for (let i = 0; i < flat.length; i += 1)
        for (let j = 0; j < i; j += 1) {
          const gap = flat[i].at.clone().sub(flat[j].at);
          if (Math.abs(gap.y) > CELL_SACK.height * 0.9) continue;
          expect(
            Math.hypot(gap.x, gap.z),
            `sacks ${flat[j].k} and ${flat[i].k} at ${sent}`
          ).toBeGreaterThan(CELL_SACK.width * 0.97);
        }
    }
  });

  it('is the same picture for the same number, and leaves two spouts empty for each pallet', () => {
    const a = cellState(100.25, createCellState());
    const b = createCellState();
    cellState(3, b);
    cellState(100.25, b);
    expect(b.arm.pair).toEqual(a.arm.pair);
    expect(b.pallets).toEqual(a.pallets);
    expect(Array.from({ length: PLACES }, (_, k) => isSack(k)).filter(Boolean)).toHaveLength(
      PALLET_SACKS
    );
    // The arm has the first pair in hand soon after its course begins.
    cellState(PLACES * 5 + ARM_FROM + 1.1, a);
    expect(a.arm.held).toBe(true);
    expect(a.arm.course).toBe(0);
  });

  it('lays film a turn at a time, facing out, and ends with the whole sleeve', () => {
    const film = createClingFilm(true);
    let before = 0;
    for (let i = 0; i <= 100; i += 1) {
      const drawn = film.drawn(i / 100);
      expect(drawn).toBeGreaterThanOrEqual(before);
      before = drawn;
    }
    expect(film.drawn(0)).toBe(0);
    expect(film.drawn(1)).toBe(film.geometry.index!.count);
    const position = film.geometry.getAttribute('position');
    const normal = film.geometry.getAttribute('normal');
    for (let i = 0; i < position.count; i += 1)
      expect(position.getX(i) * normal.getX(i) + position.getZ(i) * normal.getZ(i)).toBeGreaterThan(
        0
      );
  });

  it.each([
    ['the wrapper', true],
    ['the loads about the hall', false],
  ])('lets no corner of a sack out through the film of %s', (_, fine) => {
    const { geometry } = createClingFilm(fine);
    const position = geometry.getAttribute('position');
    const faces = Array.from({ length: geometry.index!.count / 3 }, (_, f) => {
      const corners = [0, 1, 2].map((k) =>
        new THREE.Vector3().fromBufferAttribute(position, geometry.index!.getX(f * 3 + k))
      );
      const heights = corners.map((corner) => corner.y);
      return { corners, low: Math.min(...heights), high: Math.max(...heights) };
    });
    const sacks = getMillPalletSacks('strong').getAttribute('position');
    const ray = new THREE.Ray();
    const hit = new THREE.Vector3();
    let out = 0;
    for (let i = 0; i < sacks.count; i += 1) {
      const [x, y, z] = [sacks.getX(i), sacks.getY(i), sacks.getZ(i)];
      const far = Math.hypot(x, z);
      // The sacks' inner sides, and their tops, which the film leaves open.
      if (far < 0.3 || y > FILM_TOP - 0.01) continue;
      ray.origin.set(0, y, 0);
      ray.direction.set(x / far, 0, z / far);
      let film = 0;
      for (const { corners, low, high } of faces)
        if (
          y >= low &&
          y <= high &&
          ray.intersectTriangle(corners[0], corners[1], corners[2], false, hit)
        )
          film = Math.max(film, Math.hypot(hit.x, hit.z));
      out = Math.max(out, far - film);
    }
    expect(out).toBeLessThan(0.002);
  });

  it('stands west of the arm no further than the old cell, clear of the forklift lane', () => {
    expect(palletLineSolids(false)).toEqual([]);
    for (const { id, minX } of palletLineSolids(true))
      expect(minX, id).toBeGreaterThanOrEqual(PALLET_LIFT.minX);
    expect(PALLET_LIFT.minX).toBeGreaterThanOrEqual(-25.11);
  });

  it('shows a count with no digits before its first', () => {
    const shown = (count: number) => [0, 1, 2, 3, 4].map((place) => counterCell(count, place));
    expect(shown(0)).toEqual([10, 10, 10, 10, 0]);
    expect(shown(1205)).toEqual([10, 1, 2, 0, 5]);
    expect(shown(123456)).toEqual([9, 9, 9, 9, 9]);
  });
});

describe('the B1 switch', () => {
  afterEach(() => {
    vi.resetModules();
  });
  const load = async (on: number) => {
    vi.resetModules();
    const { setVisualTerm } = await import('../../runtime/visualTerms');
    await import('../../runtime/artSwitches');
    for (const entry of ['A13', 'B2']) setVisualTerm(`art${entry}`, 1);
    setVisualTerm('artB1', on);
    return {
      path: await import('./sackPath'),
      solids: (await import('../../constants/sackLineLayout')).sackLineSolids(true),
    };
  };
  it('sends only the other two packers to the main belt, and leaves all three there when off', async () => {
    const off = await load(0);
    expect([0, 1, 2, 3].map(off.path.packerOfSlot)).toEqual([0, 1, 2, 0]);
    expect(off.solids.map(({ id }) => id)).toContain('packer-0-spur');
    const on = await load(1);
    expect([0, 1, 2, 3].map(on.path.packerOfSlot)).toEqual([1, 2, 1, 2]);
    const ids = on.solids.map(({ id }) => id);
    expect(ids).not.toContain('packer-0-spur');
    expect(ids).toContain('sack-bridge');
  });
});
