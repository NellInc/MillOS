// The finishing round of the staff rooms and the quiet room (`finRooms`), and the tests of
// their plan once more with it on.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=finRooms'));
await import('./facilityLayout.test');
await import('./facilityAccess.test');
await import('../infrastructure/roomsCraft.test');
await import('../../constants/hallWalkingWays.test');

const { ATLAS, ATLAS_SIZE, buildFacilityAtlas } = await import('./facilityTextures');
const { LOCKER_BOARD, NOTICE_AT, STAFF_BOARD, noticeSize } = await import('./facilityNotices');
const { getFacilityGeometry } = await import('./facilityGeometry');
const { FACILITY_CEILING, FACILITY_ROOMS, FACILITY_SEATS } = await import('./facilityLayout');
const { ROOM_LAMPS, ROOM_TABLES, ROOM_WINDOWS, drawFloorShade } = await import('./roomLight');
const { ROOM_MIRRORS, drawMirrorViews } = await import('./roomMirror');
const { bush, hangsFrom, leaf, trail } = await import('./roomLeaves');
const { QUIET_ROOM } = await import('../../constants/accessibilityLayout');
const { QUIET_BENCH, QUIET_WINDOW, quietRoomSolids } =
  await import('../../constants/quietRoomLayout');
const { createFurnishedQuietRoom } = await import('../accessibility/quietRoomCraft');

type Rect = readonly [number, number, number, number];
const apart = (a: Rect, b: Rect) =>
  a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1];

describe('the notices', () => {
  it('are printed clear of every other print, and with something on them', () => {
    const papers = Object.entries(NOTICE_AT) as [string, Rect][];
    const atlas = buildFacilityAtlas();
    papers.forEach(([id, at], i) => {
      expect(at[0] + at[2] <= ATLAS_SIZE && at[1] + at[3] <= ATLAS_SIZE, id).toBe(true);
      for (const [other, rect] of Object.entries(ATLAS) as [string, Rect][])
        expect(apart(at, rect), `${id} over ${other}`).toBe(true);
      for (const [other, rect] of papers.slice(i + 1))
        expect(apart(at, rect), `${id} over ${other}`).toBe(true);
      // Ink and paper: a print with no letters on it has one tone.
      const tones = new Set<number>();
      for (let y = at[1]; y < at[1] + at[3]; y += 2)
        for (let x = at[0]; x < at[0] + at[2]; x += 2)
          tones.add(atlas.data[(y * ATLAS_SIZE + x) * 4] >> 5);
      expect(tones.size, id).toBeGreaterThan(3);
    });
  });

  it('hang inside their boards, off one another', () => {
    for (const [board, width, height] of [
      [STAFF_BOARD, 1.5, 1],
      [LOCKER_BOARD, 1, 0.4],
    ] as const) {
      const rects = board.map(({ id, u, v }): Rect => {
        const [w, h] = noticeSize(id);
        expect(Math.abs(u) + w / 2, id).toBeLessThan(width / 2);
        expect(Math.abs(v) + h / 2, id).toBeLessThan(height / 2);
        return [u - w / 2, v - h / 2, w, h];
      });
      rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => expect(apart(a, b)).toBe(true)));
    }
  });
});

describe('the lamplight', () => {
  it('comes from lamps, tables and windows that are in the rooms they light', () => {
    const inside = (id: string, x: number, z: number) => {
      const room = FACILITY_ROOMS.find((r) => r.id === id)!;
      return x > room.minX && x < room.maxX && z > room.minZ && z < room.maxZ;
    };
    for (const { room, at } of ROOM_LAMPS) {
      expect(inside(room, at[0], at[2]), `${room} ${at}`).toBe(true);
      expect(at[1]).toBeLessThan(FACILITY_CEILING);
    }
    for (const { room, x, z } of ROOM_TABLES) expect(inside(room, x, z)).toBe(true);
    for (const { room, at } of ROOM_WINDOWS) expect(inside(room, at[0], at[2])).toBe(true);
    // No room is left without a lamp: outside the glow there is no other light in them.
    for (const { id } of FACILITY_ROOMS)
      expect(
        ROOM_LAMPS.some(({ room }) => room === id),
        id
      ).toBe(true);
  });

  it('leaves shade on the floor under every chair of the staff room, and none on open floor', () => {
    const plan = drawFloorShade(getFacilityGeometry().merged);
    const shade = (x: number, z: number) =>
      plan[Math.floor((z + 36.6) * 50) * 720 + Math.floor((x + 25) * 50)];
    const chairs = FACILITY_SEATS.filter((s) => s.room === 'staff-room');
    expect(chairs.length).toBeGreaterThan(4);
    for (const { id, position } of chairs)
      expect(shade(position[0], position[2]), id).toBeGreaterThan(60);
    expect(shade(-13.5, -34)).toBe(0);
  });
});

describe('the mirrors', () => {
  it('are one draw, on Low too', () => {
    const keys = [...getFacilityGeometry().merged.keys()];
    expect(keys.filter((id) => id.endsWith(':mirror')).sort()).toEqual([
      'dressing:mirror',
      'homely:mirror',
    ]);
    expect(keys.filter((id) => id.startsWith('homely:'))).toHaveLength(4);
  });

  it('each show a room: many colours, and no two the same', () => {
    const views = drawMirrorViews(getFacilityGeometry().merged);
    const size = Math.sqrt(views.length / 4 / ROOM_MIRRORS.length);
    const wide = size * ROOM_MIRRORS.length;
    const seen = ROOM_MIRRORS.map((_, m) => {
      const tones = new Set<number>();
      for (let y = 0; y < size; y += 2)
        for (let x = 0; x < size; x += 2) {
          const at = (y * wide + m * size + x) * 4;
          tones.add(((views[at] >> 4) << 8) | ((views[at + 1] >> 4) << 4) | (views[at + 2] >> 4));
        }
      return tones;
    });
    for (const tones of seen) expect(tones.size).toBeGreaterThan(12);
    expect(new Set(seen.map((tones) => [...tones].sort().join())).size).toBe(ROOM_MIRRORS.length);
  });
});

describe('the leaves', () => {
  it('are creased and arched, and a vine hangs from its own leaf', () => {
    const one = leaf(0.2, 0.08, 0.4);
    one.computeBoundingBox();
    const size = one.boundingBox!.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(0.15);
    expect(size.y).toBeGreaterThan(0.02);
    let count = 0;
    bush(() => count++, [0, 0, 0], 0.5, 1);
    expect(count).toBeGreaterThan(15);
    expect(hangsFrom([0, 1, 0], [0.05, 0.93, 0])).toBe(true);
    expect(hangsFrom([0, 1, 0], [0.05, 1.02, 0])).toBe(false);
    expect(hangsFrom([0, 1, 0], [0.12, 0.95, 0])).toBe(false);
    for (const part of trail([0, 1, 0], [0.05, 0.93, 0], 0.036)) {
      part.computeBoundingBox();
      expect(part.boundingBox!.max.y).toBeLessThan(1.04);
      expect(part.boundingBox!.min.y).toBeGreaterThan(0.84);
    }
  });
});

describe('the quiet room outside', () => {
  it('stands inside its own footprint but for its cornice and bench, with door and window clear', () => {
    const room = createFurnishedQuietRoom();
    const { width, depth, doorWidth } = QUIET_ROOM;
    const p = new THREE.Vector3();
    for (const [name, geometry] of Object.entries(room)) {
      if (!(geometry instanceof THREE.BufferGeometry)) continue;
      const at = geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        p.fromBufferAttribute(at, i);
        // Under head height only the bench and what hangs on the pegs come out into the hall.
        if (p.y > 0.02 && p.y < 2.0 && p.x > width / 2 + 0.06) expect.fail(`${name} east ${p.x}`);
        if (p.y < 2.0 && p.x < -width / 2 - QUIET_BENCH.depth - 0.02)
          expect.fail(`${name} west ${p.x}`);
        if (p.y < 2.0 && p.y > 0.03 && p.z < -depth / 2 - 0.02 && Math.abs(p.x) < doorWidth / 2)
          expect.fail(`${name} in the doorway ${p.x} ${p.y}`);
      }
    }
    // The bench stops a walker, and is nowhere near the way in.
    const bench = quietRoomSolids().find(({ id }) => id === 'quiet-room-bench')!;
    expect(bench.maxX - bench.minX).toBeCloseTo(QUIET_BENCH.depth);
    expect(bench.height).toBeLessThan(QUIET_WINDOW.sill);
  });
});
