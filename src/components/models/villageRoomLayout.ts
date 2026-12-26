/**
 * Which room stands behind each village window, and the windows' own joinery (ART F3).
 *
 * The delivered school, town hall and pub have each window as a stack of boxes:
 * a black recess, a sheet of glass, four frame bars, a mullion and a transom.
 * In front of the glass they also carry a brown shelf, a black strip and four
 * stiff linen strips. This finds the sheets of glass, takes away what floats in
 * front of them, seats the frame on the wall so no black shows beside it, and
 * writes on the glass where it is in its room. The shader in `villageRooms.ts`
 * does the rest from those numbers.
 *
 * Attributes, all in metres and all zero away from the glass:
 *   roomAt    x and y in the room, the room's width and height
 *   roomPane  x and y from the middle of the sheet, half its width and height
 *   roomKind  kind, depth (below zero: the picture is mirrored), chance, evening
 */
import * as THREE from 'three';
import { ROOM_KINDS, ROOM_LOOKS, type RoomKind } from './villageRoomPictures';

/** What the room shows once the lamps are lit. */
export const EVENING = { dark: 0, lit: 1, drawn: 2, drawnDark: 3 } as const;

export interface VillageRoom {
  kind: RoomKind;
  /** Left end of the room along the wall, seen from the street. */
  left: number;
  /** Height of its floor. */
  floor: number;
  evening: (typeof EVENING)[keyof typeof EVENING];
  depth?: number;
  mirrored?: boolean;
  /** 0 to 1: how the curtains hang and their colour. */
  chance: number;
}

/** One sheet of glass: which way it looks, where it is along its wall and how large. */
export interface VillagePane {
  /** Outward: 'x' or 'z', and its sign. */
  axis: 'x' | 'z';
  out: 1 | -1;
  /** Along the wall to the right, seen from the street. */
  along: number;
  middle: number;
  width: number;
  height: number;
}

type Buildings = 'school' | 'townhall' | 'pub';

/** Slots on the buildings' picture sheets, left to right and bottom to top as delivered. */
const SLOT = { oak: 6, linen: 8, glass: 10, amber: 11, ink: 14 } as const;

const { dark, lit, drawn, drawnDark } = EVENING;

/** Rooms by building. The school's and the town hall's two front rooms have two windows or one. */
const PLANS: Record<Buildings, (pane: VillagePane) => VillageRoom> = {
  school: ({ axis, out, along, middle, height }) => {
    const floor = middle - height / 2 - 0.5;
    const right = along > 0;
    // Front and back: a classroom either side of the hall, two windows each.
    if (axis === 'z')
      return {
        kind: right === out > 0 ? 'classroom' : 'mapRoom',
        left: right ? 0.72 : -4.72,
        floor,
        evening: right === out > 0 ? lit : dark,
        chance: right ? 0.31 : 0.64,
      };
    return {
      kind: right ? 'mapRoom' : 'classroom',
      left: right ? 0.06 : -4.06,
      floor: floor + 0.1,
      evening: right === out > 0 ? drawnDark : lit,
      chance: right ? 0.82 : 0.17,
    };
  },
  townhall: ({ axis, out, along, middle, height }) => {
    const floor = middle - height / 2 - 0.55;
    if (axis === 'z')
      return {
        kind: along > 0 === out > 0 ? 'council' : 'records',
        left: along - 1.8,
        floor,
        evening: lit,
        chance: along > 0 ? 0.42 : 0.77,
      };
    const bay = Math.round(along / 3.2);
    return {
      kind: bay === 0 ? 'council' : 'records',
      left: along - 1.8,
      floor,
      evening: bay === 0 ? lit : bay === out ? drawn : dark,
      mirrored: bay < 0,
      chance: 0.2 + 0.3 * (bay + 1),
    };
  },
  pub: ({ axis, out, along, middle, height }) => {
    const floor = middle - height / 2 - 0.6;
    const chance = Math.abs((along * 0.37 + (axis === 'x' ? 0.21 : 0) + out * 0.13 + middle) % 1);
    if (middle > 3.2)
      return {
        kind: 'bedroom',
        left: along - 1.7,
        floor,
        evening: along > 0 ? drawn : dark,
        chance,
      };
    return {
      kind: along > 0 ? 'bar' : 'parlour',
      left: along - 1.8,
      floor,
      evening: lit,
      mirrored: out < 0,
      chance,
    };
  },
};

/** The five cottages: a kitchen and a parlour below, bedrooms above. */
export function cottageRoom(index: number, pane: VillagePane): VillageRoom {
  const { axis, out, along, middle, height } = pane;
  const floor = middle - height / 2 - 0.55;
  const spot = index * 7 + (axis === 'x' ? 3 : 0) + (out > 0 ? 0 : 5) + (along > 0.2 ? 1 : 0);
  const n = Math.sin(spot * 12.9898 + Math.round(middle * 4) * 4.37) * 43758.5453;
  const chance = n - Math.floor(n);
  if (middle > 2.7)
    return {
      kind: 'bedroom',
      left: along - (along > 0.2 ? 2.1 : 1.3),
      floor,
      evening: chance > 0.6 ? drawn : chance > 0.3 ? dark : drawnDark,
      mirrored: chance > 0.5,
      chance,
    };
  const kitchen = along > 0.2 === (index % 2 === 0);
  return {
    kind: kitchen ? 'kitchen' : 'parlour',
    left: along - 1.75,
    floor,
    evening: kitchen ? lit : chance > 0.45 ? drawn : lit,
    mirrored: index > 1,
    chance,
  };
}

export interface Part {
  box: THREE.Box3;
  slot: number;
  triangles: number[];
}

/** The separate solids of a delivered building, each with the slot its picture comes from. */
export function solids(geometry: THREE.BufferGeometry, weld = 0.001): Part[] {
  const index = geometry.index!;
  const p = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const root = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const corner = (i: number) => {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => Math.round(n / weld)).join();
    let id = ids.get(key);
    if (id === undefined) {
      id = parent.length;
      ids.set(key, id);
      parent.push(id);
    }
    return id;
  };
  const first: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(index.getX(i + k)));
    parent[root(b)] = root(a);
    parent[root(c)] = root(a);
    first.push(a);
  }
  const parts = new Map<number, Part>();
  const v = new THREE.Vector3();
  first.forEach((a, triangle) => {
    const id = root(a);
    let part = parts.get(id);
    let u = 0;
    let w = 0;
    if (!part) parts.set(id, (part = { box: new THREE.Box3(), slot: -1, triangles: [] }));
    for (let k = 0; k < 3; k++) {
      const i = index.getX(triangle * 3 + k);
      part.box.expandByPoint(v.fromBufferAttribute(p, i));
      u += uv.getX(i) / 3;
      w += uv.getY(i) / 3;
    }
    const slot = Math.floor(u * 4) + 4 * (3 - Math.floor(w * 4));
    if (part.triangles.length && part.slot !== slot) part.slot = -2;
    else if (part.slot !== -2) part.slot = slot;
    part.triangles.push(triangle);
  });
  return [...parts.values()];
}

/** A thin upright box as a sheet of glass, or null. */
function paneOf(box: THREE.Box3): VillagePane | null {
  const size = box.getSize(new THREE.Vector3());
  const axis = size.x < 0.04 ? 'x' : size.z < 0.04 ? 'z' : null;
  if (!axis || size.y < 0.5) return null;
  const middle = box.getCenter(new THREE.Vector3());
  const out = (axis === 'x' ? middle.x : middle.z) > 0 ? 1 : -1;
  return {
    axis,
    out,
    along: axis === 'x' ? -middle.z * out : middle.x * out,
    middle: middle.y,
    width: axis === 'x' ? size.z : size.x,
    height: size.y,
  };
}

/** Zeroed room attributes, and a way to write one sheet's numbers on its corners. */
function roomWriter(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position');
  const at = new Float32Array(p.count * 4);
  const pane = new Float32Array(p.count * 4);
  const kind = new Float32Array(p.count * 4);
  return {
    write(i: number, sheet: VillagePane, room: VillageRoom) {
      const look = ROOM_LOOKS[room.kind];
      const along = (sheet.axis === 'x' ? -p.getZ(i) : p.getX(i)) * sheet.out;
      at.set([along - room.left, p.getY(i) - room.floor, look.width, look.height], i * 4);
      pane.set(
        [along - sheet.along, p.getY(i) - sheet.middle, sheet.width / 2, sheet.height / 2],
        i * 4
      );
      // Each window its own blind and folds, though two share a room.
      const own = Math.abs(room.chance + sheet.along * 0.377 + sheet.middle * 0.21) % 1;
      const depth = room.depth ?? (look.height > 3 ? 3.2 : 2.7);
      kind.set(
        [ROOM_KINDS.indexOf(room.kind), room.mirrored ? -depth : depth, own, room.evening],
        i * 4
      );
    },
    finish(target: THREE.BufferGeometry) {
      target.setAttribute('roomAt', new THREE.BufferAttribute(at, 4));
      target.setAttribute('roomPane', new THREE.BufferAttribute(pane, 4));
      target.setAttribute('roomKind', new THREE.BufferAttribute(kind, 4));
      return target;
    },
  };
}

/** Windows each delivered building has; another number means another export. */
export const VILLAGE_WINDOWS: Record<Buildings, number> = { school: 12, townhall: 10, pub: 12 };

/**
 * The building with rooms behind its glass, or the same geometry untouched if
 * its windows are not the ones this module knows.
 */
export function createVillageRoomGeometry(
  source: THREE.BufferGeometry,
  building: Buildings
): THREE.BufferGeometry {
  if (!source.index || !source.getAttribute('uv')) return source;
  const parts = solids(source);
  const glassSlot = building === 'pub' ? SLOT.amber : SLOT.glass;
  const windows = parts.flatMap((part) => {
    const pane = part.slot === glassSlot && part.triangles.length === 12 ? paneOf(part.box) : null;
    return pane ? [{ part, pane }] : [];
  });
  if (windows.length !== VILLAGE_WINDOWS[building]) return source;

  const geometry = source.clone();
  const p = new THREE.Float32BufferAttribute(
    new Float32Array(source.getAttribute('position').count * 3),
    3
  );
  const from = source.getAttribute('position');
  for (let i = 0; i < from.count; i++) p.setXYZ(i, from.getX(i), from.getY(i), from.getZ(i));
  geometry.setAttribute('position', p);
  const writer = roomWriter(geometry);
  const index = source.index;
  const cornersOf = (part: Part) =>
    new Set(part.triangles.flatMap((t) => [0, 1, 2].map((k) => index.getX(t * 3 + k))));
  const gone = new Set<number>();

  for (const { part, pane } of windows) {
    const room = PLANS[building](pane);
    for (const i of cornersOf(part)) writer.write(i, pane, room);
    const { axis, out } = pane;
    const side = axis === 'x' ? 'z' : 'x';
    // Outward from the frame's own plane, 4.6 cm behind the middle of the glass.
    const plane = part.box.getCenter(new THREE.Vector3())[axis] * out - 0.046;
    for (const other of parts) {
      if (other === part || other.triangles.length !== 12) continue;
      const near = Math.min(other.box.min[axis] * out, other.box.max[axis] * out) - plane;
      const far = Math.max(other.box.min[axis] * out, other.box.max[axis] * out) - plane;
      if (near < -0.05 || far > 0.16) continue;
      const g = part.box;
      const inside =
        other.box.min[side] > g.min[side] - 0.002 &&
        other.box.max[side] < g.max[side] + 0.002 &&
        other.box.min.y > g.min.y - 0.002 &&
        other.box.max.y < g.max.y + 0.002;
      const hung = [SLOT.oak, SLOT.linen, SLOT.ink].some((slot) => slot === other.slot);
      // The shelf, the black strip and the linen strips, all in front of the glass.
      if (inside && hung && near > 0.04) {
        other.triangles.forEach((t) => gone.add(t));
        continue;
      }
      const round =
        other.box.min[side] < g.max[side] + 0.08 &&
        other.box.max[side] > g.min[side] - 0.08 &&
        other.box.min.y < g.max.y + 0.08 &&
        other.box.max.y > g.min.y - 0.08;
      if (!round || Math.abs(near + (other.slot === SLOT.ink ? 0.04 : 0)) > 0.006) continue;
      for (const i of cornersOf(other)) {
        if (other.slot === SLOT.ink) {
          // The black box stood 2 cm wider than its frame: bring it in behind the bars.
          const [u, y] = [side === 'x' ? p.getX(i) : p.getZ(i), p.getY(i)];
          const c = (g.min[side] + g.max[side]) / 2;
          const across = c + Math.sign(u - c) * (pane.width / 2 + 0.03);
          const up = pane.middle + Math.sign(y - pane.middle) * (pane.height / 2 + 0.03);
          if (side === 'x') p.setX(i, across);
          else p.setZ(i, across);
          p.setY(i, up);
        } else {
          // The bars' backs hung 4 cm off the wall: let them 2 cm into it.
          const at = axis === 'x' ? p.getX(i) : p.getZ(i);
          if (Math.abs(at * out - plane) < 0.006) {
            if (axis === 'x') p.setX(i, at - out * 0.06);
            else p.setZ(i, at - out * 0.06);
          }
        }
      }
    }
  }
  const kept: number[] = [];
  for (let t = 0; t < index.count / 3; t++)
    if (!gone.has(t)) kept.push(index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2));
  geometry.setIndex(kept);
  return writer.finish(geometry);
}

/** One cottage's sheets of glass (boxes of 24 corners each), with rooms behind them. */
export function createCottageRoomGeometry(
  source: THREE.BufferGeometry,
  index: number
): THREE.BufferGeometry {
  const geometry = source.clone();
  const p = geometry.getAttribute('position');
  const writer = roomWriter(geometry);
  const sheet = new THREE.Box3();
  const v = new THREE.Vector3();
  const corners = geometry.index ? 24 : 36;
  for (let start = 0; start < p.count; start += corners) {
    sheet.makeEmpty();
    for (let i = start; i < start + corners; i++) sheet.expandByPoint(v.fromBufferAttribute(p, i));
    const pane = paneOf(sheet);
    if (!pane) continue;
    const room = cottageRoom(index, pane);
    for (let i = start; i < start + corners; i++) writer.write(i, pane, room);
  }
  return writer.finish(geometry);
}
