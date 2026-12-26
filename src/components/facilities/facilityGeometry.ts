import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ACCESSIBLE_WC,
  FACILITY_BLOCKS,
  FACILITY_CEILING,
  FACILITY_DECK_BOTTOM,
  FACILITY_DECK_TOP,
  FACILITY_DOOR_JAMB,
  FACILITY_DOOR_LEAF,
  FACILITY_DOORS,
  FACILITY_FLOOR_TOP,
  FACILITY_PARAPET_TOP,
  FACILITY_PLANTERS,
  FACILITY_ROOMS,
  FACILITY_SEATS,
  FACILITY_WALL,
  FACILITY_WALLS,
  FIRST_AID_ROOM,
  LOCKER_ROOM,
  MANAGER_OFFICE,
  MEETING_ROOM,
  STAFF_ROOM,
  TOILETS,
  doorLeafPlan,
  roomInterior,
  type FacilityDoor,
  type FacilityOpening,
  type FacilityRoom,
  type FacilityWallFinish,
  type FacilityWallLine,
  type PlanRect,
} from './facilityLayout';
import { ATLAS_SIZE, FACILITY_FINISHES, atlasUv, type AtlasRegion } from './facilityTextures';
import {
  LOCKER_BOARD,
  STAFF_BOARD,
  curledPaper,
  noticeSize,
  type PinnedNotice,
} from './facilityNotices';
import { FLOUR_LAB_ON, STAFF_TEA_TABLE } from '../../constants/flourLab';
import { artOn } from '../../runtime/artSwitches';
import { drawDeskLampHead, drawDiningChair, drawFloorLamp, drawPendant } from './roomFittings';
import {
  drawDoorWear,
  drawGatheredCurtain,
  drawJacket,
  drawJugOfFlowers,
  drawScatter,
  drawSettee,
  drawWornChairShells,
} from './softThings';
import { drawPeggedVest, drawSaggingBag } from './pegThings';
import { drawTeaTable, drawTeaThings } from './staffTea';
import { drawRoomClock } from './roomClocks';
import { drawHoseBoard } from './hoseBoard';
import { bush, crown as treeCrown, hangsFrom, isGreen, palm, sprig, trail } from './roomLeaves';

/** Open lamps, joined chairs and uneven grain. ART B19: the other halves go when it is on for good. */
const ROOM_CRAFT_ON = artOn('B19');
/** Every clock on the plant's own time (A18); the hands are drawn by `ClockHands`. */
const CLOCKS_RUN = artOn('A18');
/** Real papers, leaves and mirrors, and a room Low also lives in. ART finRooms: likewise. */
const LIVED_IN = artOn('finRooms');
/** Cloth that is woven and gives, paint that wears, a curtain that hangs (`softThings.ts`). */
const SOFT = ROOM_CRAFT_ON && artOn('endHall');
const MIRROR: FacilityMaterialKey = LIVED_IN ? 'mirror' : 'satin';

/**
 * Geometry for the staff facilities, built once from `facilityLayout.ts`.
 *
 * Every part is baked in world space and merged per material, so the whole of
 * both blocks is a few dozen draws however many mugs and binders it holds.
 * Plain parts share a handful of materials and carry their colour as a vertex
 * attribute; tiled finishes get world-metre UVs (see `facilityTextures.ts`).
 *
 * Three layers, for the quality tiers: `shell` (walls, roof, doors, glazing,
 * floors and ceilings) and `fittings` (furniture, sanitaryware, kitchenette)
 * at every tier; `dressing` (everything small enough to be sub-pixel from the
 * hall: mugs, binders, plants, photographs, hooks) from medium up.
 *
 * Faces that sit on one another are kept at least 3 mm apart (linings stand
 * 3 mm off the blockwork, prints 2-3 mm off their mounts), so no two faces of
 * one merged draw share a plane.
 */

export type FacilityMaterialKey =
  | 'paint'
  | 'satin'
  | 'metal'
  | 'fabric'
  | 'foliage'
  | 'blockwork'
  | 'oakBoards'
  | 'oak'
  | 'tile'
  | 'vinyl'
  | 'metro'
  | 'carpet'
  | 'ceilingGrid'
  | 'stipple'
  | 'rug'
  | 'print'
  | 'screen'
  | 'lamp'
  | 'glass'
  | 'obscured'
  | 'mirror';

/** `homely` (`finRooms`): the dressing that Low keeps. The other levels merge it into `dressing`. */
export type FacilityLayer = 'shell' | 'fittings' | 'dressing' | 'homely';

/** World-metre repeat of each tiled material (absent: UVs are left as authored). */
const TILE_METRES: Partial<Record<FacilityMaterialKey, number>> = {
  blockwork: FACILITY_FINISHES.blockwork.metres,
  oakBoards: FACILITY_FINISHES.oakBoards.metres,
  oak: FACILITY_FINISHES.oakVeneer.metres,
  tile: FACILITY_FINISHES.floorTile.metres,
  vinyl: FACILITY_FINISHES.safetyVinyl.metres,
  metro: FACILITY_FINISHES.metroTile.metres,
  carpet: FACILITY_FINISHES.carpet.metres,
  ceilingGrid: FACILITY_FINISHES.ceilingGrid.metres,
  stipple: FACILITY_FINISHES.paint.metres,
  ...(artOn('endHall') && { fabric: FACILITY_FINISHES.cloth.metres }),
};

type V3 = readonly [number, number, number];
type Facing = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

const _color = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

class FacilityBuilder {
  readonly parts = new Map<string, THREE.BufferGeometry[]>();
  layer: FacilityLayer = 'shell';
  /**
   * How much of the rooms' own lamplight a part receives (the `glow` vertex
   * attribute; see `StaffFacilities`): 1 inside a room, 0 on the hall side,
   * more on a ceiling, which only ever sees light bounced off the floor.
   */
  glow = 1;

  private push(
    key: FacilityMaterialKey,
    geometry: THREE.BufferGeometry,
    color: string,
    uv?: number[]
  ) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (geometry !== g) geometry.dispose();
    const count = g.getAttribute('position').count;
    _color.set(color);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }
    // A leaf's own light and dark (`roomLeaves.ts`).
    const tint = g.getAttribute('tint');
    if (tint) {
      for (let i = 0; i < colors.length; i++) colors[i] *= tint.getX((i / 3) | 0);
      g.deleteAttribute('tint');
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(count).fill(this.glow), 1));
    const tile = TILE_METRES[key];
    if (tile) tileUv(g, tile, key);
    else if (uv) mapUvRect(g, uv);
    const id = `${this.layer}:${key}`;
    const list = this.parts.get(id) ?? [];
    list.push(g);
    this.parts.set(id, list);
  }

  /** Axis-aligned box from centre and size, optionally yawed about its centre. */
  box(key: FacilityMaterialKey, c: V3, s: V3, color = '#ffffff', yaw = 0, pitch = 0, roll = 0) {
    if (s[0] <= 0 || s[1] <= 0 || s[2] <= 0) return;
    const g = new THREE.BoxGeometry(s[0], s[1], s[2]);
    if (yaw || pitch || roll)
      g.applyMatrix4(_m.makeRotationFromEuler(_e.set(pitch, yaw, roll, 'YXZ')));
    g.translate(c[0], c[1], c[2]);
    this.push(key, g, color);
  }

  /** Box from min and max corners. */
  span(key: FacilityMaterialKey, min: V3, max: V3, color = '#ffffff') {
    this.box(
      key,
      [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
      [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
      color
    );
  }

  /** Softly rounded box from centre and size, optionally rotated about its centre. */
  rbox(
    key: FacilityMaterialKey,
    c: V3,
    s: V3,
    color = '#ffffff',
    radius = 0.025,
    segments = 2,
    yaw = 0,
    pitch = 0,
    roll = 0
  ) {
    if (s[0] <= 0 || s[1] <= 0 || s[2] <= 0) return;
    const r = Math.min(radius, Math.min(s[0], s[1], s[2]) * 0.45);
    const g = new RoundedBoxGeometry(s[0], s[1], s[2], segments, r);
    if (yaw || pitch || roll)
      g.applyMatrix4(_m.makeRotationFromEuler(_e.set(pitch, yaw, roll, 'YXZ')));
    g.translate(c[0], c[1], c[2]);
    this.push(key, g, color);
  }

  /** Softly rounded box from min and max corners. */
  rspan(
    key: FacilityMaterialKey,
    min: V3,
    max: V3,
    color = '#ffffff',
    radius = 0.025,
    segments = 2
  ) {
    this.rbox(
      key,
      [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
      [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
      color,
      radius,
      segments
    );
  }

  /** Curved torus arc (mug handles, gooseneck spouts, kettle handles). */
  torus(
    key: FacilityMaterialKey,
    c: V3,
    radius: number,
    tube: number,
    arc: number,
    color: string,
    rot: V3 = [0, 0, 0],
    radialSegments = 6,
    tubularSegments = 12
  ) {
    const g = new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments, arc);
    if (rot[0] || rot[1] || rot[2])
      g.applyMatrix4(_m.makeRotationFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ')));
    g.translate(c[0], c[1], c[2]);
    this.push(key, g, color);
  }

  /** Upright cylinder (or cone frustum) standing on `base`. */
  cylinder(
    key: FacilityMaterialKey,
    base: V3,
    rTop: number,
    rBottom: number,
    height: number,
    color = '#ffffff',
    segments = 16,
    axis: 'y' | 'x' | 'z' = 'y'
  ) {
    const g = new THREE.CylinderGeometry(rTop, rBottom, height, segments);
    g.translate(0, height / 2, 0);
    if (axis === 'x') g.rotateZ(-Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    g.translate(base[0], base[1], base[2]);
    this.push(key, g, color);
  }

  /** Any finished shape with position, normal and uv, in place. */
  shape(
    key: FacilityMaterialKey,
    geometry: THREE.BufferGeometry,
    color = '#ffffff',
    glow = this.glow
  ) {
    const room = this.glow;
    this.glow = glow;
    this.push(key, geometry, color);
    this.glow = room;
  }

  /** A soft lump (leaves, a cushion of soil): a low-poly sphere scaled to `r`. */
  blob(key: FacilityMaterialKey, c: V3, r: V3, color: string, detail = 1) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    g.scale(r[0], r[1], r[2]);
    g.translate(c[0], c[1], c[2]);
    this.push(key, g, color);
  }

  /** The small leaves so far, for the ones that hang from them (`finRooms`). */
  private readonly vine: V3[] = [];

  /** Faceted angular cluster (foliage, soil mounds, blooms): DodecahedronGeometry(1, 0). */
  dodeca(key: FacilityMaterialKey, c: V3, r: V3, color: string, rot: V3 = [0, 0, 0]) {
    if (LIVED_IN && key === 'foliage' && isGreen(color)) {
      _m.makeRotationFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ')).setPosition(c[0], c[1], c[2]);
      const small = Math.max(...r) < 0.045;
      const over = small && this.vine.filter((v) => hangsFrom(v, c)).at(-1);
      if (small) this.vine.push(c);
      if (over) for (const g of trail(over, c, r[0])) this.push(key, g, color);
      else for (const g of sprig(r, c[0] * 7 + c[2])) this.push(key, g.applyMatrix4(_m), color);
      return;
    }
    const g = new THREE.DodecahedronGeometry(1, 0);
    g.scale(r[0], r[1], r[2]);
    if (rot[0] || rot[1] || rot[2])
      g.applyMatrix4(_m.makeRotationFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ')));
    g.translate(c[0], c[1], c[2]);
    this.push(key, g, color);
  }

  /** Upright faceted cone (herb shoots, spikes, finials) standing on `base`. */
  cone(
    key: FacilityMaterialKey,
    base: V3,
    r: number,
    h: number,
    color: string,
    segments = 5,
    rot: V3 = [0, 0, 0]
  ) {
    const g = new THREE.ConeGeometry(r, h, segments);
    g.translate(0, h / 2, 0);
    if (rot[0] || rot[1] || rot[2])
      g.applyMatrix4(_m.makeRotationFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ')));
    g.translate(base[0], base[1], base[2]);
    this.push(key, g, color);
  }

  /** Hemisphere dome (a hard hat), open side down. */
  dome(key: FacilityMaterialKey, c: V3, r: number, color: string) {
    const g = new THREE.SphereGeometry(r, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    g.translate(c[0], c[1], c[2]);
    this.push(key, g, color);
  }

  /** A flat quad facing `facing`, `w` across and `h` up (for +-y: `w` along x, `h` along z). */
  quad(
    key: FacilityMaterialKey,
    c: V3,
    w: number,
    h: number,
    facing: Facing,
    color = '#ffffff',
    region?: AtlasRegion | [number, number, number, number]
  ) {
    const g = new THREE.PlaneGeometry(w, h);
    switch (facing) {
      case '-z':
        g.rotateY(Math.PI);
        break;
      case '+x':
        g.rotateY(Math.PI / 2);
        break;
      case '-x':
        g.rotateY(-Math.PI / 2);
        break;
      case '+y':
        g.rotateX(-Math.PI / 2);
        break;
      case '-y':
        g.rotateX(Math.PI / 2);
        break;
    }
    g.translate(c[0], c[1], c[2]);
    const uv =
      region === undefined ? undefined : typeof region === 'string' ? atlasUv(region) : region;
    this.push(key, g, color, uv);
  }

  /** Run `fn` with geometry built about a local origin, then placed by `at` and `yaw`. */
  local(at: V3, yaw: number, fn: (b: FacilityBuilder) => void) {
    const inner = new FacilityBuilder();
    inner.layer = this.layer;
    inner.glow = this.glow;
    fn(inner);
    _m.compose(_p.set(at[0], at[1], at[2]), _q.setFromEuler(_e.set(0, yaw, 0)), _s.set(1, 1, 1));
    for (const [id, list] of inner.parts) {
      const mine = this.parts.get(id) ?? [];
      for (const g of list) {
        g.applyMatrix4(_m);
        // World UVs must follow the move; prints keep their authored rectangle.
        const key = id.split(':')[1] as FacilityMaterialKey;
        const tile = TILE_METRES[key];
        if (tile) tileUv(g, tile, key);
        mine.push(g);
      }
      this.parts.set(id, mine);
    }
  }
}

function tileUv(g: THREE.BufferGeometry, metres: number, key: FacilityMaterialKey) {
  if (key === 'fabric') clothUv(g, metres);
  else worldUv(g, metres, ROOM_CRAFT_ON && key === 'oak');
}

/** The same as `worldUv` with one axis to a triangle, so that no thread is torn on a round edge. */
function clothUv(g: THREE.BufferGeometry, metres: number) {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1).sub(a);
    c.fromBufferAttribute(pos, i + 2).sub(a);
    const n = b.cross(c);
    const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const across = ax > ay && ax > az ? 2 : 0;
    const up = ay >= ax && ay >= az ? 2 : 1;
    for (let k = i; k < i + 3; k++) {
      uv[k * 2] = pos.getComponent(k, across) / metres;
      uv[k * 2 + 1] = pos.getComponent(k, up) / metres;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** UVs from world position, per face axis: walls (z|x, y), floors (x, z). */
function worldUv(g: THREE.BufferGeometry, metres: number, grained = false) {
  if (grained) return grainUv(g, metres);
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    const az = Math.abs(nrm.getZ(i));
    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) {
      u = pos.getX(i);
      v = pos.getZ(i);
    } else if (ax >= az) {
      u = pos.getZ(i);
      v = pos.getY(i);
    } else {
      u = pos.getX(i);
      v = pos.getY(i);
    }
    uv[i * 2] = u / metres;
    uv[i * 2 + 1] = v / metres;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** The same, with the grain (the texture's v) running down the length of the piece. */
function grainUv(g: THREE.BufferGeometry, metres: number) {
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(_s);
  const along = size.y >= size.x && size.y >= size.z ? 1 : size.x >= size.z ? 0 : 2;
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const n = [Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i))];
    // The end of a board shows its last inch of grain, cut across.
    n[along] *= 0.5;
    const facing = n[0] >= n[1] && n[0] >= n[2] ? 0 : n[1] >= n[2] ? 1 : 2;
    const across = 3 - along - (facing === along ? (along + 1) % 3 : facing);
    uv[i * 2] = pos.getComponent(i, across) / metres;
    uv[i * 2 + 1] = pos.getComponent(i, along) / metres;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.boundingBox = null;
}

/** Remap a 0-1 UV quad onto an atlas rectangle. */
function mapUvRect(g: THREE.BufferGeometry, [u0, v0, u1, v1]: number[]) {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  uv.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Palette (sRGB display hexes)
// ---------------------------------------------------------------------------

const C = {
  white: '#f7f5ef',
  porcelain: '#fbfbf9',
  partition: '#eeeae2',
  plinthBand: '#4e5c56',
  coping: '#8d9496',
  roof: '#596063',
  frame: '#2f3a3c',
  doorFrame: '#2f5d5a',
  steel: '#c7ccce',
  darkSteel: '#3a4245',
  navy: '#1f3e6e',
  red: '#c62828',
  oak: '#ffffff',
  sage: '#9fb39a',
  cream: '#f3e9d6',
  kitchen: '#7d9a83',
  signBoard: '#2f4a45',
  soil: '#3e2c20',
  terracotta: '#b8643f',
  leaf: '#4f7a3a',
  leafLight: '#6f9a4a',
  leafDark: '#3c5f2e',
};

interface WallFinishSpec {
  /** Bands from the floor up: [top, material, colour]. The last band runs to the ceiling. */
  readonly bands: readonly (readonly [number, FacilityMaterialKey, string])[];
  readonly skirting?: string;
  readonly dado?: number;
}

const WALL_FINISHES: Record<FacilityWallFinish, WallFinishSpec> = {
  staff: {
    bands: [
      [1.0, 'satin', C.sage],
      [FACILITY_CEILING, 'stipple', C.cream],
    ],
    skirting: '#f4efe4',
    dado: 1.0,
  },
  tiled: {
    bands: [
      [2.0, 'metro', '#ffffff'],
      [FACILITY_CEILING, 'stipple', '#f4f1ea'],
    ],
  },
  lockers: {
    bands: [
      [1.2, 'satin', '#a7bcc0'],
      [FACILITY_CEILING, 'stipple', '#e3eaeb'],
    ],
    skirting: '#5f7f86',
    dado: 1.2,
  },
  office: {
    bands: [[FACILITY_CEILING, 'stipple', '#dfe6d9']],
    skirting: '#f4efe4',
  },
  meeting: {
    bands: [[FACILITY_CEILING, 'stipple', '#f2ece1']],
    skirting: '#f4efe4',
  },
  clinic: {
    bands: [
      [1.2, 'satin', '#cfe3db'],
      [FACILITY_CEILING, 'stipple', '#f3f6f4'],
    ],
    skirting: '#5c8f7d',
    dado: 1.2,
  },
};

// ---------------------------------------------------------------------------
// Walls, openings and linings
// ---------------------------------------------------------------------------

const H = FACILITY_WALL / 2;

/** Pieces of [from, to] left after cutting the openings out (each with its opening, if any). */
function runPieces(
  from: number,
  to: number,
  openings: readonly FacilityOpening[]
): { a: number; b: number; opening?: FacilityOpening }[] {
  const sorted = [...openings]
    .filter((o) => o.to > from && o.from < to)
    .sort((p, q) => p.from - q.from);
  const out: { a: number; b: number; opening?: FacilityOpening }[] = [];
  let start = from;
  for (const o of sorted) {
    const a = Math.max(from, o.from);
    const b = Math.min(to, o.to);
    if (a > start) out.push({ a: start, b: a });
    out.push({ a, b, opening: o });
    start = b;
  }
  if (to > start) out.push({ a: start, b: to });
  return out;
}

/** Box of a wall-parallel slab: along [a, b], across [c0, c1] from the centre line, y [y0, y1]. */
function wallSlab(
  b: FacilityBuilder,
  wall: FacilityWallLine,
  key: FacilityMaterialKey,
  a0: number,
  a1: number,
  c0: number,
  c1: number,
  y0: number,
  y1: number,
  color: string
) {
  if (a1 - a0 < 1e-4 || y1 - y0 < 1e-4) return;
  const lo = Math.min(c0, c1);
  const hi = Math.max(c0, c1);
  if (wall.runs === 'x') b.span(key, [a0, y0, wall.at + lo], [a1, y1, wall.at + hi], color);
  else b.span(key, [wall.at + lo, y0, a0], [wall.at + hi, y1, a1], color);
}

function buildWalls(b: FacilityBuilder) {
  b.layer = 'shell';
  // The blockwork's room faces are all behind linings; what shows is the hall side.
  b.glow = 0;
  for (const wall of FACILITY_WALLS) {
    const top = wall.outer ? FACILITY_PARAPET_TOP : FACILITY_DECK_BOTTOM;
    const key: FacilityMaterialKey = wall.outer ? 'blockwork' : 'paint';
    const color = wall.outer ? '#ffffff' : C.partition;
    for (const piece of runPieces(wall.from, wall.to, wall.openings)) {
      const o = piece.opening;
      if (!o) {
        wallSlab(b, wall, key, piece.a, piece.b, -H, H, 0, top, color);
        continue;
      }
      if (o.sill > 0) wallSlab(b, wall, key, piece.a, piece.b, -H, H, 0, o.sill, color);
      wallSlab(b, wall, key, piece.a, piece.b, -H, H, o.head, top, color);
    }
    if (wall.outer) {
      // Coping along the parapet and a painted plinth band on both faces,
      // broken at each door.
      // Coping over the parapet; along x it oversails the corners.
      const reach = wall.runs === 'x' ? 0.03 : 0;
      wallSlab(
        b,
        wall,
        'metal',
        wall.from - reach,
        wall.to + reach,
        -H - 0.03,
        H + 0.03,
        top,
        top + 0.05,
        C.coping
      );
      // Plinth band on the hall face only, turning each corner, broken at each door.
      const turn = wall.runs === 'x' ? 0.012 : H + 0.012;
      const side = isHallSide(wall, 1) ? 1 : -1;
      for (const piece of runPieces(
        wall.from - turn,
        wall.to + turn,
        wall.openings.filter((o) => o.kind === 'door')
      )) {
        if (piece.opening) continue;
        wallSlab(
          b,
          wall,
          'satin',
          piece.a,
          piece.b,
          side * (H + 0.004),
          side * (H + 0.012),
          0,
          0.15,
          C.plinthBand
        );
      }
    }
    for (const o of wall.openings) {
      if (o.kind === 'door') buildDoor(b, wall, o as FacilityDoor);
      else buildWindow(b, wall, o);
    }
  }
}

function buildWindow(b: FacilityBuilder, wall: FacilityWallLine, o: FacilityOpening) {
  const f = 0.05;
  const depth = FACILITY_WALL + 0.035;
  b.layer = 'shell';
  // Frame round the opening (head, sill rail and jambs) and mullions under 1.3 m.
  wallSlab(b, wall, 'satin', o.from, o.to, -depth / 2, depth / 2, o.head - f, o.head, C.frame);
  wallSlab(b, wall, 'satin', o.from, o.to, -depth / 2, depth / 2, o.sill, o.sill + f, C.frame);
  wallSlab(
    b,
    wall,
    'satin',
    o.from,
    o.from + f,
    -depth / 2,
    depth / 2,
    o.sill + f,
    o.head - f,
    C.frame
  );
  wallSlab(
    b,
    wall,
    'satin',
    o.to - f,
    o.to,
    -depth / 2,
    depth / 2,
    o.sill + f,
    o.head - f,
    C.frame
  );
  const bays = Math.max(1, Math.round((o.to - o.from) / 1.3));
  const bay = (o.to - o.from) / bays;
  for (let i = 1; i < bays; i++) {
    const m = o.from + i * bay;
    wallSlab(b, wall, 'satin', m - 0.03, m + 0.03, -0.04, 0.04, o.sill + f, o.head - f, C.frame);
  }
  // Glass on the centre line, 3 mm clear of the frame faces it meets.
  wallSlab(
    b,
    wall,
    o.kind === 'obscured-window' ? 'obscured' : 'glass',
    o.from + f,
    o.to - f,
    -0.006,
    0.006,
    o.sill + f,
    o.head - f,
    '#ffffff'
  );
  // Sill boards: oak inside, a pressed-metal cill outside (outer walls only).
  if (o.sill > 0.3) {
    for (const side of [-1, 1] as const) {
      const outward = isHallSide(wall, side);
      b.glow = outward ? 0 : 1;
      wallSlab(
        b,
        wall,
        outward ? 'metal' : 'oak',
        o.from - 0.04,
        o.to + 0.04,
        side * (depth / 2),
        side * (depth / 2 + (outward ? 0.05 : 0.12)),
        o.sill - 0.03,
        o.sill + (outward ? 0 : 0.004),
        outward ? C.coping : C.oak
      );
    }
    b.glow = 0;
  }
}

/** True when `side` (+1/-1 along the wall normal) of an outer wall faces the hall. */
function isHallSide(wall: FacilityWallLine, side: 1 | -1): boolean {
  if (!wall.outer) return false;
  const block = FACILITY_BLOCKS.find((k) => k.id === wall.block)!;
  const centre = wall.runs === 'x' ? (block.minZ + block.maxZ) / 2 : (block.minX + block.maxX) / 2;
  return Math.sign(wall.at - centre) === side;
}

function buildDoor(b: FacilityBuilder, wall: FacilityWallLine, d: FacilityDoor) {
  const j = FACILITY_DOOR_JAMB;
  const depth = FACILITY_WALL + 0.035;
  b.layer = 'shell';
  // Contrasting frame: two jambs and the head (Approved Document M asks for it).
  wallSlab(b, wall, 'satin', d.from, d.from + j, -depth / 2, depth / 2, 0, d.head, C.doorFrame);
  wallSlab(b, wall, 'satin', d.to - j, d.to, -depth / 2, depth / 2, 0, d.head, C.doorFrame);
  wallSlab(
    b,
    wall,
    'satin',
    d.from,
    d.to,
    -depth / 2,
    depth / 2,
    d.head - j,
    d.head + 0.02,
    C.doorFrame
  );
  // Level threshold: a flush 12 mm plate across the opening, the room finish height.
  // It stops 3 mm short of each room's floor sheet so their tops never share a plane edge-on.
  wallSlab(
    b,
    wall,
    'metal',
    d.from + j,
    d.to - j,
    -H - 0.012,
    H + 0.012,
    0,
    FACILITY_FLOOR_TOP,
    '#9aa0a3'
  );
  // The leaf, open at a right angle.
  const leaf = doorLeafPlan({ ...d, wall });
  const top = d.head - 0.02;
  const glazed =
    d.room === 'staff-room' || d.room === 'manager-office' || d.room === 'meeting-room';
  // A leaf standing open into its room shares the room's light; one open into the hall does not.
  b.glow = wall.outer && d.swing > 0 ? 0 : 1;
  const along0 = wall.runs === 'x' ? leaf.minX : leaf.minZ;
  const along1 = wall.runs === 'x' ? leaf.maxX : leaf.maxZ;
  // Across the leaf's width, measured from the hinge.
  const across = (from: number, to: number): [number, number] =>
    d.swing > 0 ? [H + from, H + to] : [-H - to, -H - from];
  const leafSlab = (
    key: FacilityMaterialKey,
    w0: number,
    w1: number,
    y0: number,
    y1: number,
    color: string,
    proud = 0
  ) => {
    const [a, bb] = across(w0, w1);
    wallSlab(b, wall, key, along0 - proud, along1 + proud, a, bb, y0, y1, color);
  };
  if (glazed) {
    // Vision panel 150 mm wide, 500 mm from the lock edge, at seated and standing eye heights.
    const w = FACILITY_DOOR_LEAF.width;
    const p0 = w - 0.42;
    const p1 = w - 0.27;
    leafSlab('oak', 0, w, 0.02, 0.6, C.oak);
    leafSlab('oak', 0, w, 1.75, top, C.oak);
    leafSlab('oak', 0, p0, 0.6, 1.75, C.oak);
    leafSlab('oak', p1, w, 0.6, 1.75, C.oak);
    leafSlab('glass', p0, p1, 0.6, 1.75, '#ffffff');
  } else {
    leafSlab('oak', 0, FACILITY_DOOR_LEAF.width, 0.02, top, C.oak);
  }
  // Kick plates and lever handles on both faces.
  leafSlab('metal', 0.04, FACILITY_DOOR_LEAF.width - 0.04, 0.03, 0.25, '#c9ced0', 0.003);
  const lock = FACILITY_DOOR_LEAF.width - 0.07;
  leafSlab('metal', lock - 0.02, lock + 0.02, 0.95, 1.1, '#c9ced0', 0.008);
  leafSlab('metal', lock - 0.14, lock, 1.01, 1.03, '#c9ced0', 0.04);
  if (d.room === 'accessible-wc')
    // A horizontal pull rail across the leaf, in the rail colour.
    leafSlab('satin', 0.15, FACILITY_DOOR_LEAF.width - 0.2, 0.88, 0.92, C.navy, 0.04);
  b.glow = 0;
}

/** Room linings, skirting, dado rails, floors and ceilings. */
function buildRoomFinishes(b: FacilityBuilder) {
  b.layer = 'shell';
  b.glow = 1;
  for (const room of FACILITY_ROOMS) {
    const inner = roomInterior(room);
    const spec = WALL_FINISHES[room.walls];
    const floorKey: FacilityMaterialKey =
      room.floor === 'oak'
        ? 'oakBoards'
        : room.floor === 'tile'
          ? 'tile'
          : room.floor === 'carpet'
            ? 'carpet'
            : 'vinyl';
    const floorTint =
      room.id === 'accessible-wc'
        ? '#8fa6b2'
        : room.id === 'lockers'
          ? '#bccbc4'
          : room.id === 'first-aid'
            ? '#cfe2d9'
            : '#ffffff';
    b.span(
      floorKey,
      [inner.minX, 0, inner.minZ],
      [inner.maxX, FACILITY_FLOOR_TOP, inner.maxZ],
      floorTint
    );
    // A ceiling sees only light bounced off the floor and walls, so it takes more of the glow.
    b.glow = 2.2;
    b.span(
      room.gridCeiling ? 'ceilingGrid' : 'stipple',
      [inner.minX, FACILITY_CEILING, inner.minZ],
      [inner.maxX, FACILITY_CEILING + 0.02, inner.maxZ],
      '#fbfaf6'
    );
    b.glow = 1;
    for (const side of ['north', 'south', 'east', 'west'] as const)
      buildLining(b, room, inner, side, spec);
  }
}

function sideWall(
  room: FacilityRoom,
  side: 'north' | 'south' | 'east' | 'west'
): FacilityWallLine | undefined {
  const runs = side === 'north' || side === 'south' ? 'x' : 'z';
  const at =
    side === 'north'
      ? room.maxZ
      : side === 'south'
        ? room.minZ
        : side === 'east'
          ? room.maxX
          : room.minX;
  const [lo, hi] = runs === 'x' ? [room.minX, room.maxX] : [room.minZ, room.maxZ];
  return FACILITY_WALLS.find(
    (w) => w.runs === runs && Math.abs(w.at - at) < 1e-6 && w.from < hi - 1e-6 && w.to > lo + 1e-6
  );
}

function buildLining(
  b: FacilityBuilder,
  room: FacilityRoom,
  inner: PlanRect,
  side: 'north' | 'south' | 'east' | 'west',
  spec: WallFinishSpec
) {
  const wall = sideWall(room, side);
  if (!wall) return;
  // The lining sits on the room's side of the wall: -normal for north/east, +normal otherwise.
  const s = side === 'north' || side === 'east' ? -1 : 1;
  const c0 = s * (H + 0.003);
  const c1 = s * (H + 0.015);
  const alongX = side === 'north' || side === 'south';
  const from = alongX ? room.minX + H + 0.003 : inner.minZ;
  const to = alongX ? room.maxX - H - 0.003 : inner.maxZ;
  const pieces = runPieces(from, to, wall.openings);
  let y = FACILITY_FLOOR_TOP;
  for (const [top, key, color] of spec.bands) {
    for (const p of pieces) {
      const o = p.opening;
      if (!o) wallSlab(b, wall, key, p.a, p.b, c0, c1, y, top, color);
      else {
        wallSlab(b, wall, key, p.a, p.b, c0, c1, y, Math.min(top, o.sill), color);
        wallSlab(b, wall, key, p.a, p.b, c0, c1, Math.max(y, o.head), top, color);
      }
    }
    y = top;
  }
  const trim = (y0: number, y1: number, proud: number, key: FacilityMaterialKey, color: string) => {
    for (const p of pieces) {
      const o = p.opening;
      if (o && (o.kind === 'door' || (o.sill < y1 && o.head > y0))) continue;
      wallSlab(b, wall, key, p.a, p.b, c1, c1 + s * proud, y0, y1, color);
    }
  };
  if (spec.skirting) trim(FACILITY_FLOOR_TOP, 0.11, 0.012, 'satin', spec.skirting);
  if (spec.dado) trim(spec.dado - 0.025, spec.dado + 0.025, 0.02, 'oak', C.oak);
}

function buildRoofs(b: FacilityBuilder) {
  b.layer = 'shell';
  b.glow = 0;
  for (const block of FACILITY_BLOCKS) {
    b.span(
      'paint',
      [block.minX + H, FACILITY_DECK_BOTTOM, block.minZ + H],
      [block.maxX - H, FACILITY_DECK_TOP, block.maxZ - H],
      C.roof
    );
  }
  // Rooftop plant: the office's condenser and the welfare block's extract cowl.
  b.span(
    'satin',
    [22.0, FACILITY_DECK_TOP, -33.9],
    [23.0, FACILITY_DECK_TOP + 0.62, -33.5],
    '#d5d8d6'
  );
  b.cylinder(
    'satin',
    [22.5, FACILITY_DECK_TOP + 0.31, -33.497],
    0.24,
    0.24,
    0.005,
    '#3b4144',
    20,
    'z'
  );
  b.cylinder('metal', [-21.0, FACILITY_DECK_TOP, -30.2], 0.16, 0.16, 0.5, '#a9afb2');
  b.cylinder('metal', [-21.0, FACILITY_DECK_TOP + 0.5, -30.2], 0.02, 0.3, 0.14, '#a9afb2');
  b.cylinder('metal', [-13.2, FACILITY_DECK_TOP, -33.2], 0.11, 0.11, 0.38, '#a9afb2');
  b.cylinder('metal', [-13.2, FACILITY_DECK_TOP + 0.38, -33.2], 0.02, 0.2, 0.1, '#a9afb2');

  // Milestone Round 80 industrial rooftop plant & safety-yellow roof-edge maintenance guardrails
  // Strictly inside each block footprint and below facilityLayout.test.ts cap (`max.y < 4.2`).
  const deckY = FACILITY_DECK_TOP;
  const railTop = FACILITY_PARAPET_TOP + 0.58; // 4.03 m (< 4.2 m cap)
  const railMid = FACILITY_PARAPET_TOP + 0.29;
  const safetyYellow = '#eab308';
  const ductGalv = '#9fa8ad';
  const ahuBody = '#cfd4d6';
  const ahuDark = '#2d373d';

  // Office block rooftop Air-Handling Unit (AHU), galvanized rectangular HVAC ductwork & cable tray
  b.span('satin', [16.2, deckY, -33.2], [19.0, deckY + 0.78, -31.5], ahuBody);
  b.span('satin', [16.15, deckY + 0.78, -33.25], [19.05, deckY + 0.85, -31.45], ahuDark);
  // Dark louvered intake grille on north AHU face (+Z)
  b.span('satin', [16.55, deckY + 0.16, -31.5], [17.75, deckY + 0.64, -31.46], ahuDark);
  // Twin galvanized rectangular supply duct trunks running east & west across the Office roof deck
  b.span('metal', [12.0, deckY + 0.18, -32.6], [16.2, deckY + 0.52, -32.1], ductGalv);
  b.span('metal', [19.0, deckY + 0.18, -32.6], [22.0, deckY + 0.52, -32.1], ductGalv);
  for (const dx of [12.3, 14.5, 20.4]) {
    b.span('metal', [dx - 0.18, deckY, -32.55], [dx + 0.18, deckY + 0.22, -32.15], ahuDark);
  }
  // Rear galvanized rooftop electrical cable tray along Office south parapet
  b.span('metal', [11.2, deckY + 0.08, -34.15], [24.4, deckY + 0.16, -33.85], ductGalv);

  // Welfare block rooftop extract duct header linking the two roof cowls
  b.span('metal', [-21.0, deckY + 0.14, -32.0], [-13.2, deckY + 0.44, -31.55], ductGalv);
  b.span('satin', [-18.4, deckY, -32.5], [-16.2, deckY + 0.68, -31.1], ahuBody);
  b.span('satin', [-18.45, deckY + 0.68, -32.55], [-16.15, deckY + 0.74, -31.05], ahuDark);

  // Matte safety-yellow industrial roof-edge maintenance guardrails around both block parapets
  for (const block of FACILITY_BLOCKS) {
    const x0 = block.minX + 0.12;
    const x1 = block.maxX - 0.12;
    const z0 = block.minZ + 0.12;
    const z1 = block.maxZ - 0.12;
    // North (+Z) & South (-Z) horizontal top & mid rails
    for (const rz of [z0, z1]) {
      b.span('satin', [x0, railTop - 0.035, rz - 0.025], [x1, railTop, rz + 0.025], safetyYellow);
      b.span('satin', [x0, railMid - 0.028, rz - 0.022], [x1, railMid, rz + 0.022], safetyYellow);
    }
    // West (-X) & East (+X) horizontal top & mid rails
    for (const rx of [x0, x1]) {
      b.span('satin', [rx - 0.025, railTop - 0.035, z0], [rx + 0.025, railTop, z1], safetyYellow);
      b.span('satin', [rx - 0.022, railMid - 0.028, z0], [rx + 0.022, railMid, z1], safetyYellow);
    }
    // Perimeter vertical rail stanchions seated solidly into parapet coping
    const steps = 6;
    for (let i = 0; i <= steps; i += 1) {
      const sx = x0 + (i / steps) * (x1 - x0);
      for (const rz of [z0, z1]) {
        b.span(
          'satin',
          [sx - 0.025, FACILITY_PARAPET_TOP - 0.02, rz - 0.025],
          [sx + 0.025, railTop, rz + 0.025],
          safetyYellow
        );
      }
    }
    for (const sz of [z0 + (z1 - z0) * 0.33, z0 + (z1 - z0) * 0.67]) {
      for (const rx of [x0, x1]) {
        b.span(
          'satin',
          [rx - 0.025, FACILITY_PARAPET_TOP - 0.02, sz - 0.025],
          [rx + 0.025, railTop, sz + 0.025],
          safetyYellow
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Small reusable pieces
// ---------------------------------------------------------------------------

/** A potted plant: saucered terracotta pot, proud dark soil, stems and faceted leaf clusters. */
function plant(b: FacilityBuilder, at: V3, size: number, seed: number, tall = false) {
  const potR = 0.12 * size + 0.04;
  const potH = 0.22 * size + 0.06;
  // Glazed saucer & tapered terracotta pot with flared rim collar.
  b.cylinder('satin', at, potR * 0.96, potR * 0.86, 0.016, '#8f4c30', 14);
  b.cylinder(
    'satin',
    [at[0], at[1] + 0.014, at[2]],
    potR,
    potR * 0.78,
    potH - 0.014,
    C.terracotta,
    14
  );
  b.cylinder(
    'satin',
    [at[0], at[1] + potH - 0.012, at[2]],
    potR + 0.012,
    potR + 0.012,
    0.03,
    '#a4583a',
    14
  );
  // Proud dark soil bed + faceted soil mound inside the rim.
  b.cylinder(
    'fabric',
    [at[0], at[1] + potH - 0.004, at[2]],
    potR * 0.94,
    potR * 0.94,
    0.012,
    C.soil,
    12
  );
  b.dodeca(
    'fabric',
    [at[0], at[1] + potH + 0.012 * size, at[2]],
    [potR * 0.78, 0.022 * size + 0.008, potR * 0.78],
    '#342419',
    [0, seed * 0.9, 0]
  );
  const crown = at[1] + potH + (tall ? 0.54 * size : 0.09 * size);
  // ART finRooms: the lumps below go when finRooms is on for good.
  if (LIVED_IN) {
    const put = (geometry: THREE.BufferGeometry, colour: string) =>
      b.shape('foliage', geometry, colour);
    if (!tall) return bush(put, [at[0], at[1] + potH + 0.01, at[2]], size, seed);
    b.cylinder(
      'oak',
      [at[0], at[1] + potH, at[2]],
      0.011,
      0.019,
      crown - at[1] - potH + 0.2 * size,
      '#6a4a2e',
      7
    );
    return treeCrown(put, [at[0], crown + 0.2 * size, at[2]], size, seed);
  }
  if (tall) {
    b.cylinder(
      'oak',
      [at[0], at[1] + potH, at[2]],
      0.012,
      0.02,
      crown - at[1] - potH + 0.08 * size,
      '#6a4a2e',
      6
    );
  } else {
    // Slender branching botanical stems emerging from the dark soil.
    for (let s = 0; s < 4; s++) {
      const sa = seed * 1.9 + (s / 4) * Math.PI * 2;
      b.cylinder(
        'foliage',
        [
          at[0] + Math.cos(sa) * 0.025 * size,
          at[1] + potH + 0.004,
          at[2] + Math.sin(sa) * 0.025 * size,
        ],
        0.005,
        0.007,
        0.08 * size + 0.035,
        '#365a2a',
        5
      );
    }
  }
  const greens = [C.leafDark, C.leaf, C.leafLight, '#3d6b34'];
  // Lower radiating whorl of angled faceted leaf clusters (DodecahedronGeometry detail 0).
  const nLower = tall ? 7 : 6;
  for (let i = 0; i < nLower; i++) {
    const a = seed * 2.3 + (i / nLower) * Math.PI * 2;
    const dist = (tall ? 0.16 : 0.088) * size + 0.018;
    const y = crown + (i % 3) * 0.045 * size + (tall ? 0.08 * size : 0.02);
    const sx = (0.095 * size + 0.032) * (i % 2 === 0 ? 1.15 : 0.92);
    const sy = 0.046 * size + 0.018;
    const sz = 0.068 * size + 0.024;
    b.dodeca(
      'foliage',
      [at[0] + Math.cos(a) * dist, y, at[2] + Math.sin(a) * dist],
      [sx, sy, sz],
      greens[(i + seed) % greens.length],
      [0.32, a, (i % 2 ? 1 : -1) * 0.22]
    );
  }
  // Upper faceted foliage crown (IcosahedronGeometry detail 0 + upright 5-sided leaf tips).
  const nUpper = tall ? 5 : 4;
  for (let i = 0; i < nUpper; i++) {
    const a = seed * 1.4 + (i / nUpper) * Math.PI * 2 + 0.45;
    const dist = (tall ? 0.09 : 0.046) * size + 0.01;
    const y = crown + (tall ? 0.24 * size : 0.085 * size) + (i % 2) * 0.028 * size;
    b.dodeca(
      'foliage',
      [at[0] + Math.cos(a) * dist, y, at[2] + Math.sin(a) * dist],
      [0.068 * size + 0.022, 0.052 * size + 0.018, 0.064 * size + 0.02],
      greens[(i + seed + 1) % greens.length],
      [-0.25, a, 0.18]
    );
    b.cone(
      'foliage',
      [at[0] + Math.cos(a) * dist * 0.75, y + 0.015 * size, at[2] + Math.sin(a) * dist * 0.75],
      0.022 * size + 0.008,
      0.075 * size + 0.028,
      greens[(i + 2) % greens.length],
      5,
      [0.22, a, 0.15]
    );
  }
  b.blob(
    'foliage',
    [at[0], crown + (tall ? 0.34 * size : 0.125 * size), at[2]],
    [0.075 * size + 0.018, 0.06 * size + 0.014, 0.075 * size + 0.018],
    C.leafLight,
    0
  );
}

/** Papers on a board whose middle is `at`, each held by a round-headed pin. */
function pinUp(b: FacilityBuilder, at: V3, yaw: number, papers: readonly PinnedNotice[]) {
  b.local(at, yaw, (l) =>
    papers.forEach(({ id, u, v, tilt, pin }, n) => {
      const top = noticeSize(id)[1] / 2 - 0.016;
      l.shape(
        'print',
        curledPaper(id, ATLAS_SIZE, n + at[2])
          .rotateZ(tilt)
          .translate(u, v, 0.002)
      );
      const [x, y] = [u - top * Math.sin(tilt), v + top * Math.cos(tilt)];
      l.shape(
        'satin',
        new THREE.SphereGeometry(0.0095, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)
          .rotateX(Math.PI / 2)
          .translate(x, y, 0.006),
        pin
      );
    })
  );
}

/** A framed print on a wall: frame box, mount and the print itself 3 mm proud. */
function framedPrint(
  b: FacilityBuilder,
  c: V3,
  facing: Facing,
  w: number,
  h: number,
  region: AtlasRegion,
  frameColor = '#3a2f26'
) {
  const n = facingVector(facing);
  const d = 0.025;
  const centre: V3 = [c[0] + n[0] * (d / 2), c[1], c[2] + n[2] * (d / 2)];
  const size: V3 = n[0] !== 0 ? [d, h + 0.06, w + 0.06] : [w + 0.06, h + 0.06, d];
  b.box('satin', centre, size, frameColor);
  b.quad(
    'print',
    [c[0] + n[0] * (d + 0.003), c[1], c[2] + n[2] * (d + 0.003)],
    w,
    h,
    facing,
    '#ffffff',
    region
  );
}

function facingVector(f: Facing): V3 {
  return f === '+x'
    ? [1, 0, 0]
    : f === '-x'
      ? [-1, 0, 0]
      : f === '+z'
        ? [0, 0, 1]
        : f === '-z'
          ? [0, 0, -1]
          : f === '+y'
            ? [0, 1, 0]
            : [0, -1, 0];
}

/** A dining chair in its own frame: seat centre at the origin, facing +z. */
function diningChair(b: FacilityBuilder, shell: string, worn = -1) {
  if (SOFT && worn >= 0) {
    drawDiningChair(b.shape.bind(b), shell, FACILITY_FLOOR_TOP, C.oak, false);
    drawWornChairShells(b.shape.bind(b), shell, worn);
    return;
  }
  if (ROOM_CRAFT_ON) {
    drawDiningChair(b.shape.bind(b), shell, FACILITY_FLOOR_TOP, C.oak);
    return;
  }
  // ART B19: this chair, its back clear of its seat, goes when B19 is on for good.
  for (const [x, z] of [
    [-0.18, -0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
    [0.18, 0.18],
  ]) {
    b.cylinder('oak', [x, FACILITY_FLOOR_TOP + 0.012, z], 0.017, 0.013, 0.43, C.oak, 8);
    b.cylinder('satin', [x, FACILITY_FLOOR_TOP, z], 0.015, 0.015, 0.014, '#2b2d30', 8);
  }
  b.rbox('satin', [0, 0.464, 0], [0.44, 0.044, 0.42], shell, 0.016, 2);
  b.rbox('satin', [0, 0.695, -0.198], [0.42, 0.31, 0.042], shell, 0.018, 2, 0, -0.12);
  b.rbox('fabric', [0, 0.494, 0.01], [0.38, 0.024, 0.36], '#e9dfcc', 0.01, 2);
}

/** A hard hat set down on a table: dome, ridge, and a brim that is longer over the eyes. */
function hardHat(b: FacilityBuilder, [x, y, z]: V3, yaw: number, colour: string) {
  b.local([x, y, z], yaw, (l) => {
    l.shape(
      'satin',
      new THREE.LatheGeometry(
        [
          [0.127, 0.012],
          [0.126, 0.02],
          [0.113, 0.026],
          [0.112, 0.06],
          [0.1, 0.1],
          [0.072, 0.13],
          [0.036, 0.145],
          [0.0001, 0.149],
        ].map(([r, h]) => new THREE.Vector2(r, h)),
        20
      ).scale(0.92, 1, 1.12),
      colour
    );
    const peak = new THREE.CylinderGeometry(0.108, 0.114, 0.008, 14, 1, false, -1, 2);
    l.shape('satin', peak.scale(0.95, 1, 1.5).translate(0, 0.016, 0.012), colour);
    for (const dx of [-0.02, 0, 0.02]) {
      const ridge = new THREE.TorusGeometry(0.122, 0.006, 4, 10, Math.PI * 0.8)
        .rotateZ(Math.PI * 0.1)
        .rotateY(Math.PI / 2);
      l.shape('satin', ridge.translate(dx, 0.026, 0), colour);
    }
  });
}

/** The sofa along the east wall and the armchair across from it, with the cushions thrown on them. */
function drawSofaCorner(b: FacilityBuilder) {
  const { sofa: so, armchair } = STAFF_ROOM;
  const floor = FACILITY_FLOOR_TOP;
  const own = (g: THREE.BufferGeometry) => g;
  const tilt = (at: V3, yaw: number, roll: number) => (g: THREE.BufferGeometry) =>
    g
      .rotateX(Math.PI / 2 - 0.42)
      .rotateZ(roll)
      .rotateY(yaw)
      .translate(...at);
  b.local([so.maxX, 0, (so.minZ + so.maxZ) / 2], -Math.PI / 2, (l) => {
    const put = l.shape.bind(l);
    drawSettee(put, own, { wide: so.maxZ - so.minZ, deep: so.maxX - so.minX, places: 2, floor }, [
      '#486584',
      '#5b7a99',
      '#557392',
      '#37506a',
    ]);
    drawScatter(put, tilt([-0.6, 0.69, 0.33], 0.12, 0.16), 0.36, '#d39a45', '#8f6424');
    drawScatter(put, tilt([0.57, 0.685, 0.34], -0.16, -0.24), 0.34, '#b5573c', '#7c3725');
  });
  b.local([armchair.x, 0, armchair.z], (Math.PI * 3) / 4, (l) => {
    const put = l.shape.bind(l);
    const back = (g: THREE.BufferGeometry) => g.translate(0, 0, -0.38);
    drawSettee(put, back, { wide: 0.8, deep: 0.77, places: 1, floor }, [
      '#bd8b33',
      '#d6a54d',
      '#c9963a',
      '#8a621f',
    ]);
    drawScatter(put, tilt([0.03, 0.66, -0.06], 0.1, 0.12), 0.31, '#4f6d8c', '#31475d');
  });
}

/**
 * The shadow line round a door's panel: the step itself is a few millimetres, less than a pixel
 * from across the room, and broke into dashes.
 */
function panelLine(
  b: FacilityBuilder,
  [x0, x1, y0, y1]: readonly [number, number, number, number],
  z: number
) {
  const wide = 0.012;
  for (const [ax, ay, bx, by] of [
    [x0, y0, x0 + wide, y1],
    [x1 - wide, y0, x1, y1],
    [x0 + wide, y0, x1 - wide, y0 + wide],
    [x0 + wide, y1 - wide, x1 - wide, y1],
  ])
    b.span('satin', [ax, ay, z - 0.004], [bx, by, z + 0.001], '#5c7663');
}

/** A framed front for a flat wall-cupboard door, its paint worn about the pull and along its foot. */
function shakerDoor(b: FacilityBuilder, x0: number, x1: number, z: number, seed: number) {
  const [y0, y1, rail, out] = [1.455, 2.145, 0.062, 0.007];
  for (const [ax, ay, bx, by] of [
    [x0, y0, x0 + rail, y1],
    [x1 - rail, y0, x1, y1],
    [x0 + rail, y0, x1 - rail, y0 + rail],
    [x0 + rail, y1 - rail, x1 - rail, y1],
  ])
    b.span('satin', [ax, ay, z - 0.004], [bx, by, z + out], C.kitchen);
  panelLine(b, [x0 + rail, x1 - rail, y0 + rail, y1 - rail], z);
  const pull = [(x0 + x1) / 2, 1.56] as const;
  drawDoorWear(b.shape.bind(b), { x0, x1, y0, y1, z: z + out + 0.0008, pull }, seed);
}

/** A table: oak top on four legs, centred at the origin. */
function table(b: FacilityBuilder, halfX: number, halfZ: number, top: number) {
  b.box('oak', [0, top - 0.02, 0], [halfX * 2, 0.04, halfZ * 2], C.oak);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      b.box(
        'oak',
        [sx * (halfX - 0.07), (top - 0.04 + FACILITY_FLOOR_TOP) / 2, sz * (halfZ - 0.07)],
        [0.05, top - 0.04 - FACILITY_FLOOR_TOP, 0.05],
        C.oak
      );
  b.box('oak', [0, top - 0.07, halfZ - 0.07], [halfX * 2 - 0.2, 0.06, 0.02], C.oak);
  b.box('oak', [0, top - 0.07, -halfZ + 0.07], [halfX * 2 - 0.2, 0.06, 0.02], C.oak);
}

/** A ceiling pendant over `x, z`: cord, shade, and its glowing underside. */
function pendant(b: FacilityBuilder, x: number, z: number, drop: number, shade: string) {
  const bottom = FACILITY_CEILING - drop;
  if (ROOM_CRAFT_ON) {
    drawPendant(b.shape.bind(b), x, z, bottom, FACILITY_CEILING, shade);
    return;
  }
  // ART B19: this shut cone goes when B19 is on for good.
  b.cylinder('metal', [x, FACILITY_CEILING - 0.03, z], 0.05, 0.05, 0.03, '#2b2d30', 12);
  b.cylinder('metal', [x, bottom + 0.16, z], 0.004, 0.004, drop - 0.19, '#2b2d30', 4);
  b.cylinder('satin', [x, bottom, z], 0.05, 0.22, 0.16, shade, 20);
  // Circular recessed diffuser seated 8 mm up inside the 0.22 m cone so corners never pierce the shade.
  b.cylinder('lamp', [x, bottom + 0.008, z], 0.185, 0.19, 0.008, '#ffd9a0', 16);
}

/** A flush ceiling panel light. */
function panelLight(b: FacilityBuilder, x: number, z: number, w = 0.58, d = 0.58) {
  b.box('satin', [x, FACILITY_CEILING - 0.006, z], [w + 0.04, 0.012, d + 0.04], '#f2f2f0');
  b.quad('lamp', [x, FACILITY_CEILING - 0.013, z], w, d, '-y', '#fff1d8');
}

// ---------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------

const SEAT_SHELLS = ['#3f7f7a', '#d5a03a', '#d9725a', '#8fae8a', '#4f6d8c'];

function buildStaffRoom(b: FacilityBuilder) {
  b.glow = 1;
  const S = STAFF_ROOM;
  const i = S.interior;
  const F = FACILITY_FLOOR_TOP;
  b.layer = 'fittings';
  // Kitchenette base units with shaker doors, and the oak worktop round the sink.
  const c = S.counter;
  const units0 = S.loweredCounter.maxX;
  b.span('satin', [units0, F, c.minZ], [c.maxX, 0.1, c.maxZ - 0.06], '#2b2d30');
  b.span('satin', [units0, 0.1, c.minZ], [c.maxX, 0.86, c.maxZ - 0.02], '#e7e2d7');
  const doors = Math.round((c.maxX - units0) / 0.6);
  const dw = (c.maxX - units0) / doors;
  for (let k = 0; k < doors; k++) {
    const x0 = units0 + k * dw + 0.003;
    const x1 = units0 + (k + 1) * dw - 0.003;
    b.span('satin', [x0, 0.105, c.maxZ - 0.02], [x1, 0.855, c.maxZ - 0.002], C.kitchen);
    b.span(
      'satin',
      [x0 + 0.06, 0.17, c.maxZ - 0.002],
      [x1 - 0.06, 0.79, c.maxZ + 0.004],
      '#86a38c'
    );
    b.span(
      'metal',
      [x1 - 0.06, 0.62, c.maxZ + 0.004],
      [x1 - 0.045, 0.78, c.maxZ + 0.022],
      '#b08d57'
    );
    if (SOFT) {
      panelLine(b, [x0 + 0.048, x1 - 0.048, 0.158, 0.802], c.maxZ - 0.002);
      drawDoorWear(
        b.shape.bind(b),
        { x0, x1, y0: 0.105, y1: 0.855, z: c.maxZ - 0.0008, pull: [x1 - 0.05, 0.7] },
        k + 1
      );
    }
  }
  const top = S.worktopTop;
  const sinkX0 = S.sinkCentreX - 0.25;
  const sinkX1 = S.sinkCentreX + 0.25;
  const sz0 = c.minZ + 0.1;
  const sz1 = c.maxZ - 0.1;
  const tz1 = c.maxZ + 0.02;
  b.span('oak', [units0, top - 0.04, c.minZ], [sinkX0, top, tz1], C.oak);
  b.span('oak', [sinkX1, top - 0.04, c.minZ], [c.maxX, top, tz1], C.oak);
  b.span('oak', [sinkX0, top - 0.04, c.minZ], [sinkX1, top, sz0], C.oak);
  b.span('oak', [sinkX0, top - 0.04, sz1], [sinkX1, top, tz1], C.oak);
  // The bowl: an open steel box.
  b.span('metal', [sinkX0, top - 0.2, sz0], [sinkX1, top - 0.19, sz1], '#b9bfc2');
  b.span('metal', [sinkX0, top - 0.19, sz0], [sinkX0 + 0.01, top - 0.003, sz1], '#c7ccce');
  b.span('metal', [sinkX1 - 0.01, top - 0.19, sz0], [sinkX1, top - 0.003, sz1], '#c7ccce');
  b.span(
    'metal',
    [sinkX0 + 0.01, top - 0.19, sz0],
    [sinkX1 - 0.01, top - 0.003, sz0 + 0.01],
    '#c7ccce'
  );
  b.span(
    'metal',
    [sinkX0 + 0.01, top - 0.19, sz1 - 0.01],
    [sinkX1 - 0.01, top - 0.003, sz1],
    '#c7ccce'
  );
  b.span(
    'metal',
    [sinkX1 + 0.02, top, c.minZ + 0.08],
    [sinkX1 + 0.42, top + 0.006, c.maxZ - 0.06],
    '#c7ccce'
  );
  // Lowered worktop with knee space below it, its apron rail at the front.
  const lw = S.loweredWorktopTop;
  b.span('oak', [c.minX, lw - 0.04, c.minZ], [units0, lw, tz1], C.oak);
  b.span('oak', [c.minX, lw - 0.1, tz1 - 0.03], [units0, lw - 0.04, tz1], C.oak);
  // Tiled splashback in sage-green metro, round the sink window.
  const back = c.minZ + 0.008;
  b.span('metro', [c.minX, top, c.minZ + 0.002], [-15.75, 1.45, back], '#a9cbbd');
  b.span('metro', [-15.75, top, c.minZ + 0.002], [-14.25, 1.2 - 0.03, back], '#a9cbbd');
  b.span('metro', [-14.25, top, c.minZ + 0.002], [c.maxX, 1.45, back], '#a9cbbd');
  b.span('metro', [c.minX, lw, c.minZ + 0.002], [units0, top, back], '#a9cbbd');
  // Wall cupboards either side of the window, with a warm strip light under them.
  for (const [x0, x1] of [
    [c.minX, -15.9],
    [-14.1, c.maxX],
  ]) {
    b.span('satin', [x0, 1.45, c.minZ], [x1, 2.15, c.minZ + 0.31], '#e7e2d7');
    const n = Math.max(1, Math.round((x1 - x0) / 0.5));
    const w = (x1 - x0) / n;
    for (let k = 0; k < n; k++) {
      b.span(
        'satin',
        [x0 + k * w + 0.003, 1.455, c.minZ + 0.31],
        [x0 + (k + 1) * w - 0.003, 2.145, c.minZ + 0.328],
        C.kitchen
      );
      b.span(
        'metal',
        [x0 + k * w + w / 2 - 0.008, 1.5, c.minZ + 0.328],
        [x0 + k * w + w / 2 + 0.008, 1.62, c.minZ + 0.345],
        '#b08d57'
      );
      if (SOFT) shakerDoor(b, x0 + k * w + 0.003, x0 + (k + 1) * w - 0.003, c.minZ + 0.328, k + x0);
    }
    b.quad('lamp', [(x0 + x1) / 2, 1.444, c.minZ + 0.26], x1 - x0 - 0.1, 0.04, '-y', '#ffdca8');
  }
  // Retro fridge with rounded doors, chrome badge bar, and tubular pull handles.
  const fr = S.fridge;
  b.span(
    'satin',
    [fr.minX + 0.03, F, fr.minZ + 0.03],
    [fr.maxX - 0.03, 0.06, fr.maxZ - 0.05],
    '#2b2d30'
  );
  b.rspan('satin', [fr.minX, 0.055, fr.minZ], [fr.maxX, 1.8, fr.maxZ - 0.035], '#bfd8cc', 0.024, 2);
  b.rspan(
    'satin',
    [fr.minX + 0.006, 0.072, fr.maxZ - 0.042],
    [fr.maxX - 0.006, 1.195, fr.maxZ + 0.004],
    '#c9e0d5',
    0.022,
    2
  );
  b.rspan(
    'satin',
    [fr.minX + 0.006, 1.215, fr.maxZ - 0.042],
    [fr.maxX - 0.006, 1.79, fr.maxZ + 0.004],
    '#c9e0d5',
    0.022,
    2
  );
  // Chrome retro emblem strip on the upper freezer door.
  b.span(
    'metal',
    [(fr.minX + fr.maxX) / 2 - 0.09, 1.58, fr.maxZ + 0.004],
    [(fr.minX + fr.maxX) / 2 + 0.09, 1.605, fr.maxZ + 0.014],
    '#dfe3e5'
  );
  // Curved tubular chrome pull handles with top/bottom mounting standoffs.
  for (const [y0, y1] of [
    [0.95, 1.15],
    [1.26, 1.46],
  ]) {
    const hx = fr.maxX - 0.062;
    b.cylinder('metal', [hx, y0, fr.maxZ + 0.036], 0.01, 0.01, y1 - y0, '#dfe3e5', 10);
    b.cylinder('metal', [hx, y0 + 0.01, fr.maxZ + 0.004], 0.009, 0.009, 0.034, '#cfd5d8', 8, 'z');
    b.cylinder('metal', [hx, y1 - 0.01, fr.maxZ + 0.004], 0.009, 0.009, 0.034, '#cfd5d8', 8, 'z');
  }
  // Tables and their chairs; each table end is left free for a wheelchair.
  for (const t of S.tables)
    b.local([t.x, 0, t.z], 0, (l) => table(l, S.tableHalf[0], S.tableHalf[1], 0.74));
  if (FLOUR_LAB_ON)
    b.local(STAFF_TEA_TABLE.centre, 0, (l) =>
      drawTeaTable((key, g, colour) => l.shape(key, g, colour), F)
    );
  FACILITY_SEATS.filter((s) => s.room === 'staff-room' && s.kind === 'chair').forEach((s, k) =>
    b.local(s.position, s.rotation, (l) => {
      diningChair(l, SEAT_SHELLS[k % SEAT_SHELLS.length], k);
      if (SOFT && s.id === 'staff-table-south-ne')
        drawJacket(l.shape.bind(l), '#4a5d6b', '#7d7a70');
    })
  );
  // The sofa corner: sculpted rounded cushions, rolled arms, and plump throw pillows.
  const so = S.sofa;
  if (SOFT) drawSofaCorner(b);
  // ART endHall: these plain blocks go when endHall is on for good.
  else {
    const soMidZ = (so.minZ + so.maxZ) / 2;
    b.rspan(
      'fabric',
      [so.minX + 0.04, 0.1, so.minZ + 0.01],
      [so.maxX, 0.39, so.maxZ - 0.01],
      '#4c6988',
      0.03,
      2
    );
    for (const [z0, z1] of [
      [so.minZ + 0.15, soMidZ - 0.008],
      [soMidZ + 0.008, so.maxZ - 0.15],
    ]) {
      // Plump rounded seat cushions and contoured back cushions.
      b.rspan(
        'fabric',
        [so.minX + 0.025, 0.385, z0],
        [so.maxX - 0.19, 0.525, z1],
        '#5b7a99',
        0.038,
        2
      );
      b.rbox(
        'fabric',
        [so.maxX - 0.14, 0.67, (z0 + z1) / 2],
        [0.16, 0.38, z1 - z0 - 0.01],
        '#557392',
        0.042,
        2,
        0,
        0,
        -0.12
      );
    }
    // Rear upholstered back shell behind the back cushions.
    b.rspan(
      'fabric',
      [so.maxX - 0.11, 0.38, so.minZ + 0.12],
      [so.maxX, 0.85, so.maxZ - 0.12],
      '#46617e',
      0.03,
      2
    );
    // Rolled armrests flanking both ends.
    for (const z of [so.minZ, so.maxZ - 0.15])
      b.rspan('fabric', [so.minX + 0.035, 0.36, z], [so.maxX, 0.65, z + 0.15], '#486584', 0.044, 2);
    for (const z of [so.minZ + 0.06, so.maxZ - 0.06])
      for (const x of [so.minX + 0.09, so.maxX - 0.08]) {
        b.cylinder('oak', [x, F + 0.015, z], 0.022, 0.015, 0.09, '#6a4a2e', 8);
        b.cylinder('metal', [x, F, z], 0.016, 0.015, 0.018, '#b08d57', 8);
      }
    // Plump rounded scatter cushions.
    b.rbox(
      'fabric',
      [so.maxX - 0.27, 0.65, so.minZ + 0.42],
      [0.13, 0.34, 0.34],
      '#d39a45',
      0.04,
      2,
      0.12,
      0,
      0.28
    );
    b.rbox(
      'fabric',
      [so.maxX - 0.27, 0.65, so.maxZ - 0.45],
      [0.13, 0.32, 0.32],
      '#b5573c',
      0.04,
      2,
      -0.1,
      0,
      0.28
    );
    // Armchair, angled at the coffee table: rounded seat, winged contoured back, rolled arms.
    b.local([S.armchair.x, 0, S.armchair.z], (Math.PI * 3) / 4, (l) => {
      l.rspan('fabric', [-0.38, 0.1, -0.36], [0.38, 0.39, 0.38], '#c49236', 0.032, 2);
      l.rspan('fabric', [-0.28, 0.385, -0.25], [0.28, 0.51, 0.34], '#d6a54d', 0.038, 2);
      l.rbox('fabric', [0, 0.65, -0.29], [0.62, 0.46, 0.17], '#c9963a', 0.045, 2, 0, -0.14);
      l.rspan('fabric', [-0.385, 0.36, -0.26], [-0.255, 0.63, 0.37], '#bd8b33', 0.042, 2);
      l.rspan('fabric', [0.255, 0.36, -0.26], [0.385, 0.63, 0.37], '#bd8b33', 0.042, 2);
      l.rbox('fabric', [0, 0.6, -0.17], [0.36, 0.22, 0.11], '#4f6d8c', 0.035, 2, 0, -0.24);
      for (const [x, z] of [
        [-0.31, -0.31],
        [0.31, -0.31],
        [-0.31, 0.31],
        [0.31, 0.31],
      ]) {
        l.cylinder('oak', [x, FACILITY_FLOOR_TOP + 0.015, z], 0.022, 0.015, 0.09, '#6a4a2e', 8);
        l.cylinder('metal', [x, FACILITY_FLOOR_TOP, z], 0.016, 0.015, 0.018, '#b08d57', 8);
      }
    });
  }
  // Coffee table on the rug.
  b.local([S.coffeeTable.x, 0, S.coffeeTable.z], 0, (l) => table(l, 0.45, 0.27, 0.42));
  const rug = S.rug;
  b.quad(
    'rug',
    [rug.x, F + 0.004, rug.z],
    rug.halfX * 2,
    rug.halfZ * 2,
    '+y',
    '#ffffff',
    [0, 0, 1, 1]
  );
  // Notice board, photographs of the mill's history, clock.
  b.layer = LIVED_IN ? 'homely' : 'dressing';
  b.box('oak', [i.minX + 0.015, 1.55, -32.8], [0.03, 1.06, 1.56], C.oak);
  b.quad('print', [i.minX + 0.033, 1.55, -32.8], 1.5, 1.0, '+x', '#ffffff', 'noticeBoard');
  if (LIVED_IN) pinUp(b, [i.minX + 0.033, 1.55, -32.8], Math.PI / 2, STAFF_BOARD);
  framedPrint(b, [i.minX, 1.55, -31.15], '+x', 0.48, 0.36, 'photoWaterMill');
  framedPrint(b, [i.minX, 1.55, -30.25], '+x', 0.48, 0.36, 'photoWagons');
  framedPrint(b, [-15.72, 1.6, i.maxZ], '-z', 0.4, 0.3, 'photoRollerHall');
  // ART A18: one clock to a room; this second one goes when A18 is on for good.
  if (!CLOCKS_RUN) {
    b.cylinder('satin', [-13.35, 2.52, i.maxZ - 0.03], 0.17, 0.17, 0.03, '#2c3b35', 28, 'z');
    b.quad('print', [-13.35, 2.52, i.maxZ - 0.033], 0.3, 0.3, '-z', '#ffffff', 'clock');
  }
  // Kitchen things: sculpted electric kettle, mugs with curved handles, tea tins, rounded microwave.
  b.cylinder('satin', [-13.7, top, -36.2], 0.098, 0.102, 0.018, '#2b2d30', 18);
  b.cylinder('metal', [-13.7, top + 0.018, -36.2], 0.092, 0.095, 0.022, '#cfd5d8', 18);
  b.cylinder('satin', [-13.7, top + 0.04, -36.2], 0.072, 0.092, 0.165, '#e8dcc2', 18);
  b.cylinder('metal', [-13.7, top + 0.205, -36.2], 0.056, 0.07, 0.028, '#cfd5d8', 16);
  b.cylinder('satin', [-13.7, top + 0.233, -36.2], 0.018, 0.016, 0.022, '#2b2d30', 12);
  b.torus('satin', [-13.62, top + 0.135, -36.2], 0.052, 0.011, Math.PI, '#2b2d30', [
    0,
    0,
    -Math.PI / 2,
  ]);
  b.box('metal', [-13.795, top + 0.175, -36.2], [0.075, 0.022, 0.026], '#cfd5d8', 0, 0, -0.45);
  ['#d9725a', '#3f7f7a', '#d5a03a'].forEach((col, k) => {
    const x = -13.2 + k * 0.11;
    b.cylinder('satin', [x, top, -36.05], 0.041, 0.037, 0.096, col, 14);
    b.cylinder('satin', [x, top + 0.091, -36.05], 0.035, 0.035, 0.006, '#4a2c1a', 12);
    b.torus(
      'satin',
      [x + 0.039, top + 0.05, -36.05],
      0.023,
      0.006,
      Math.PI,
      col,
      [0, 0, -Math.PI / 2],
      6,
      10
    );
  });
  b.layer = 'dressing';
  ['#2f5d8a', '#b5352b', '#e2b12f'].forEach((col, k) => {
    const x = -16.1 + k * 0.13;
    const h = 0.15 - k * 0.02;
    b.cylinder('satin', [x, top, -36.38], 0.05, 0.05, h, col, 14);
    b.cylinder('metal', [x, top + h, -36.38], 0.053, 0.053, 0.018, '#cfd5d8', 14);
  });
  b.rspan('satin', [-17.17, lw, -36.47], [-16.62, lw + 0.3, -36.08], '#2f3335', 0.018, 2);
  b.span('glass', [-17.12, lw + 0.05, -36.08], [-16.8, lw + 0.26, -36.074], '#ffffff');
  b.span('satin', [-16.76, lw + 0.06, -36.08], [-16.66, lw + 0.25, -36.075], '#8a9194');
  b.cylinder('metal', [-16.71, lw + 0.18, -36.074], 0.022, 0.022, 0.016, '#cfd5d8', 12, 'z');
  b.cylinder('metal', [-16.71, lw + 0.11, -36.074], 0.018, 0.018, 0.016, '#cfd5d8', 12, 'z');
  // Gooseneck chrome mixer tap.
  b.cylinder('metal', [S.sinkCentreX, top, -36.43], 0.028, 0.032, 0.02, '#cfd5d8', 12);
  b.cylinder('metal', [S.sinkCentreX, top + 0.02, -36.43], 0.014, 0.018, 0.21, '#dfe3e5', 10);
  b.torus(
    'metal',
    [S.sinkCentreX, top + 0.23, -36.35],
    0.08,
    0.012,
    Math.PI,
    '#dfe3e5',
    [0, Math.PI / 2, 0],
    8,
    14
  );
  b.box(
    'metal',
    [S.sinkCentreX + 0.045, top + 0.09, -36.43],
    [0.08, 0.012, 0.016],
    '#dfe3e5',
    0,
    0,
    0.35
  );
  // A shelf over the sink window with oak-lidded ceramic canisters, recipe books, oak board & trailing pothos.
  b.span('oak', [-15.95, 2.28, c.minZ], [-14.05, 2.31, c.minZ + 0.22], C.oak);
  ['#c9d8cd', '#d8b794', '#ebe4d4'].forEach((col, k) => {
    const cx2 = -15.62 + k * 0.22;
    const h = 0.16 - (k % 2) * 0.02;
    b.cylinder('satin', [cx2, 2.31, c.minZ + 0.11], 0.052, 0.05, h, col, 14);
    b.cylinder('oak', [cx2, 2.31 + h, c.minZ + 0.11], 0.055, 0.055, 0.018, C.oak, 14);
  });
  // Stack of mill recipe books & leaning circular oak serving board on the window shelf
  for (const [k, bkCol] of ['#b8563c', '#3b6d68', '#c9963a'].entries()) {
    const by0 = 2.31 + k * 0.028;
    b.rspan(
      'satin',
      [-15.0 + k * 0.008, by0, c.minZ + 0.03],
      [-14.76 - k * 0.006, by0 + 0.025, c.minZ + 0.19],
      bkCol,
      0.004,
      1
    );
    b.span(
      'paint',
      [-14.99 + k * 0.008, by0 + 0.004, c.minZ + 0.188],
      [-14.77 - k * 0.006, by0 + 0.021, c.minZ + 0.194],
      '#f3ede0'
    );
  }
  b.cylinder('oak', [-14.62, 2.42, c.minZ + 0.032], 0.11, 0.11, 0.018, '#b88a56', 16, 'z');
  b.span('oak', [-14.64, 2.52, c.minZ + 0.032], [-14.6, 2.58, c.minZ + 0.05], '#b88a56');
  plant(b, [-14.35, 2.31, c.minZ + 0.11], 0.5, 3);
  // Cascading faceted pothos vine leaves spilling gently over the front lip of the oak window shelf
  for (const [vx, vy, vz, rad, col, yaw] of [
    [-14.44, 2.41, c.minZ + 0.21, 0.038, '#48764a', 0.4],
    [-14.36, 2.34, c.minZ + 0.24, 0.04, '#365f3b', -0.3],
    [-14.28, 2.27, c.minZ + 0.245, 0.036, '#568854', 0.8],
    [-14.24, 2.18, c.minZ + 0.24, 0.034, '#3d6b42', -0.6],
    [-14.41, 2.25, c.minZ + 0.24, 0.032, '#4e7e4f', 1.1],
    [-14.32, 2.13, c.minZ + 0.238, 0.03, '#467443', 0.2],
  ] as const) {
    b.dodeca('foliage', [vx, vy, vz], [rad, rad * 0.55, rad * 0.85], col, [0.35, yaw, 0.2]);
  }
  // Upper wall cupboard tops (y = 2.15): woven rattan baskets, vintage tea tin, ceramic pitcher & trailing ivy
  for (const [bx0, bx1, bCol] of [
    [-17.16, -16.74, '#a67f52'],
    [-16.66, -16.26, '#967046'],
    [-13.96, -13.52, '#a27b4f'],
  ] as const) {
    b.rspan('fabric', [bx0, 2.15, c.minZ + 0.04], [bx1, 2.36, c.minZ + 0.28], bCol, 0.016, 1);
    b.rspan(
      'fabric',
      [bx0 - 0.006, 2.33, c.minZ + 0.035],
      [bx1 + 0.006, 2.37, c.minZ + 0.286],
      '#785836',
      0.008,
      1
    );
    b.span(
      'satin',
      [(bx0 + bx1) / 2 - 0.045, 2.24, c.minZ + 0.28],
      [(bx0 + bx1) / 2 + 0.045, 2.29, c.minZ + 0.288],
      '#e8e0cf'
    );
  }
  b.cylinder('satin', [-16.08, 2.15, c.minZ + 0.16], 0.068, 0.068, 0.2, '#3d6b68', 14);
  b.cylinder('metal', [-16.08, 2.35, c.minZ + 0.16], 0.072, 0.072, 0.022, '#b08d57', 14);
  b.cylinder('satin', [-13.36, 2.15, c.minZ + 0.16], 0.055, 0.072, 0.22, '#ede6d6', 14);
  b.torus(
    'satin',
    [-13.29, 2.27, c.minZ + 0.16],
    0.048,
    0.009,
    Math.PI,
    '#ede6d6',
    [0, 0, -Math.PI / 2],
    6,
    10
  );
  plant(b, [-13.1, 2.15, c.minZ + 0.16], 0.44, 7);
  for (const [vx, vy, vz, col] of [
    [-13.16, 2.18, c.minZ + 0.31, '#467443'],
    [-13.06, 2.11, c.minZ + 0.32, '#365f3b'],
    [-13.12, 2.02, c.minZ + 0.32, '#568854'],
  ] as const) {
    b.dodeca('foliage', [vx, vy, vz], [0.036, 0.022, 0.032], col, [0.4, 0.5, 0.15]);
  }
  // Sink window sill (y = 1.204): miniature glazed herb pots (basil & rosemary), dish-soap pump & sponge
  for (const [hx, potCol, isRosemary] of [
    [-15.52, '#87a89a', false],
    [-14.46, C.terracotta, true],
  ] as const) {
    b.cylinder('satin', [hx, 1.204, -36.445], 0.044, 0.035, 0.072, potCol, 12);
    b.cylinder('fabric', [hx, 1.272, -36.445], 0.04, 0.04, 0.008, C.soil, 10);
    for (let lf = 0; lf < 5; lf++) {
      const a = (lf / 5) * Math.PI * 2 + (isRosemary ? 0.4 : 0.0);
      if (isRosemary) {
        b.cone(
          'foliage',
          [hx + Math.cos(a) * 0.02, 1.276, -36.445 + Math.sin(a) * 0.02],
          0.015,
          0.088 + (lf % 2) * 0.02,
          lf % 2 ? '#456f42' : '#56854d',
          5,
          [0.22, a, 0.12]
        );
      } else {
        b.dodeca(
          'foliage',
          [hx + Math.cos(a) * 0.028, 1.305 + (lf % 2) * 0.018, -36.445 + Math.sin(a) * 0.028],
          [0.028, 0.016, 0.024],
          lf % 2 ? C.leaf : C.leafLight,
          [0.3, a, 0.2]
        );
      }
    }
  }
  b.cylinder('satin', [-14.76, 1.204, -36.445], 0.028, 0.03, 0.12, '#8b572a', 12);
  b.cylinder('satin', [-14.76, 1.324, -36.445], 0.012, 0.014, 0.034, '#2b2d30', 10);
  b.box('satin', [-14.745, 1.352, -36.445], [0.042, 0.01, 0.012], '#2b2d30');
  b.rspan('fabric', [-14.68, 1.204, -36.47], [-14.59, 1.226, -36.41], '#e2bd38', 0.004, 1);
  b.span('fabric', [-14.68, 1.226, -36.47], [-14.59, 1.233, -36.41], '#397542');
  // Lowered counter beside microwave: stoneware utensil crock with wooden spoons
  b.cylinder('satin', [-16.46, lw, -36.32], 0.056, 0.052, 0.138, '#d8cfc0', 14);
  b.cylinder('satin', [-16.46, lw + 0.132, -36.32], 0.048, 0.048, 0.01, '#4a4138', 12);
  for (const [ux, uz, roll] of [
    [-16.48, -36.33, 0.18],
    [-16.45, -36.31, -0.14],
    [-16.44, -36.34, 0.08],
  ] as const) {
    b.box('oak', [ux, lw + 0.16, uz], [0.014, 0.19, 0.01], '#b88a56', 0, 0, roll);
    b.rbox(
      'oak',
      [ux - roll * 0.09, lw + 0.255, uz],
      [0.034, 0.052, 0.01],
      '#c89b64',
      0.004,
      1,
      0,
      0,
      roll
    );
  }
  // Kitchenette worktop craft: brushed-steel 2-slice toaster with golden toast, oak chopping board with sliced loaf & butter dish,
  // chrome dish-drying rack with stacked white ceramic plates, kitchen-roll stand, tea-caddy tray & splashback utensil rail.
  b.rspan('metal', [-16.32, top, -36.34], [-16.06, top + 0.18, -36.15], '#cfd6d9', 0.016, 2);
  for (const tz of [-36.28, -36.21] as const) {
    b.span(
      'satin',
      [-16.29, top + 0.175, tz - 0.014],
      [-16.09, top + 0.184, tz + 0.014],
      '#1f2427'
    );
    b.rspan(
      'paint',
      [-16.265, top + 0.178, tz - 0.008],
      [-16.125, top + 0.214, tz + 0.008],
      '#c98d48',
      0.004,
      1
    );
  }
  b.span('satin', [-16.06, top + 0.11, -36.26], [-16.04, top + 0.135, -36.23], '#2b2d30');
  // Oak chopping board, artisan flour-dusted bread loaf, cut slices, bread knife & butter dish beside sink
  b.rspan('oak', [-15.86, top, -36.34], [-15.48, top + 0.024, -36.06], '#b88a56', 0.008, 2);
  b.rspan('satin', [-15.81, top + 0.024, -36.28], [-15.6, top + 0.11, -36.13], '#c68a4b', 0.036, 2);
  for (const sx of [-15.575, -15.545] as const) {
    b.rspan(
      'paint',
      [sx, top + 0.024, -36.275],
      [sx + 0.018, top + 0.104, -36.135],
      '#e7d5b0',
      0.006,
      1
    );
  }
  b.span('metal', [-15.82, top + 0.024, -36.105], [-15.61, top + 0.031, -36.085], '#d0d6d9');
  b.rspan(
    'oak',
    [-15.61, top + 0.024, -36.108],
    [-15.51, top + 0.038, -36.082],
    '#6b472b',
    0.005,
    1
  );
  b.rspan('satin', [-15.44, top, -36.3], [-15.32, top + 0.014, -36.19], '#f2ede2', 0.004, 1);
  b.rspan(
    'satin',
    [-15.425, top + 0.014, -36.285],
    [-15.335, top + 0.056, -36.205],
    '#f6f2e8',
    0.012,
    1
  );
  // Chrome dish-drying rack with 4 upright white ceramic plates on the stainless drainer
  b.span(
    'metal',
    [sinkX1 + 0.06, top + 0.006, -36.44],
    [sinkX1 + 0.38, top + 0.018, -36.12],
    '#aeb6ba'
  );
  for (let p = 0; p < 4; p++) {
    b.cylinder(
      'satin',
      [sinkX1 + 0.12 + p * 0.065, top + 0.1, -36.28],
      0.088,
      0.088,
      0.014,
      '#f4f1ea',
      14,
      'x'
    );
  }
  // Right worktop gap: upright oak kitchen-roll holder + dark slate tea-caddy tray with sugar pot & milk jug
  b.cylinder('oak', [-14.24, top, -36.34], 0.072, 0.074, 0.018, '#b88a56', 14);
  b.cylinder('paint', [-14.24, top + 0.018, -36.34], 0.056, 0.056, 0.215, '#f4f0e6', 16);
  b.cylinder('oak', [-14.24, top + 0.233, -36.34], 0.016, 0.016, 0.022, '#9a6d3f', 10);
  b.rspan('satin', [-14.12, top, -36.22], [-13.86, top + 0.014, -35.98], '#364046', 0.004, 1);
  b.rspan('oak', [-14.1, top + 0.014, -36.2], [-13.94, top + 0.084, -36.08], '#8d6239', 0.006, 1);
  b.cylinder('satin', [-14.04, top + 0.014, -36.03], 0.036, 0.034, 0.068, '#d4e0d9', 12);
  b.cylinder('oak', [-14.04, top + 0.082, -36.03], 0.038, 0.038, 0.012, '#b88a56', 12);
  b.cylinder('satin', [-13.93, top + 0.014, -36.05], 0.03, 0.036, 0.082, '#f5f0e6', 12);
  // Brushed-steel splashback utensil rail under right wall cupboards with hanging utensils & striped tea towel
  b.cylinder('metal', [-14.0, 1.32, c.minZ + 0.038], 0.008, 0.008, 0.96, '#c7ccce', 8, 'x');
  for (const rx of [-13.96, -13.08] as const) {
    b.cylinder('metal', [rx, 1.32, c.minZ + 0.008], 0.012, 0.012, 0.032, '#9da4a8', 8, 'z');
  }
  for (const [ux, headH, col] of [
    [-13.84, 0.07, '#c7ccce'],
    [-13.66, 0.08, '#b08d57'],
    [-13.48, 0.065, '#c7ccce'],
  ] as const) {
    b.span(
      'metal',
      [ux - 0.006, 1.15, c.minZ + 0.034],
      [ux + 0.006, 1.32, c.minZ + 0.044],
      '#aeb6ba'
    );
    b.rspan(
      'metal',
      [ux - 0.028, 1.15 - headH, c.minZ + 0.032],
      [ux + 0.028, 1.16, c.minZ + 0.046],
      col,
      0.008,
      1
    );
  }
  b.rspan(
    'fabric',
    [-13.24, 1.03, c.minZ + 0.034],
    [-13.08, 1.315, c.minZ + 0.056],
    '#ebe4d6',
    0.008,
    1
  );
  b.span('fabric', [-13.242, 1.07, c.minZ + 0.054], [-13.078, 1.11, c.minZ + 0.059], '#6c8c76');
  b.span('fabric', [-13.242, 1.14, c.minZ + 0.054], [-13.078, 1.16, c.minZ + 0.059], '#b86342');
  // Retro fridge craft: rattan towel basket + cereal box on top (y = 1.80) and pinned magnet memos on front door
  b.rspan('fabric', [-12.78, 1.8, -36.42], [-12.44, 1.98, -36.02], '#a47e52', 0.016, 1);
  b.cylinder('fabric', [-12.68, 1.95, -36.36], 0.048, 0.048, 0.28, '#e8e0cf', 10, 'z');
  b.cylinder('fabric', [-12.56, 1.96, -36.36], 0.046, 0.046, 0.28, '#b86342', 10, 'z');
  b.rspan('satin', [-12.39, 1.8, -36.34], [-12.25, 2.08, -36.12], '#d49a3a', 0.008, 1);
  b.span('paint', [-12.37, 1.89, -36.118], [-12.27, 2.02, -36.112], '#f5efe2');
  const fz = fr.maxZ + 0.006;
  b.span('paint', [-12.74, 1.32, fz], [-12.56, 1.48, fz + 0.003], '#f7f3e8');
  b.cylinder('satin', [-12.65, 1.46, fz + 0.003], 0.014, 0.014, 0.007, '#c83c32', 10, 'z');
  b.span('paint', [-12.68, 1.0, fz], [-12.55, 1.12, fz + 0.003], '#f4dd6b');
  b.cylinder('satin', [-12.615, 1.105, fz + 0.003], 0.013, 0.013, 0.007, '#2d7a78', 10, 'z');
  b.span('paint', [-12.5, 0.84, fz], [-12.35, 0.98, fz + 0.003], '#d5e4ec');
  b.cylinder('satin', [-12.425, 0.965, fz + 0.003], 0.013, 0.013, 0.007, '#d5a03a', 10, 'z');
  // Framed calendar on the south wall above the recycling bins
  framedPrint(b, [-11.82, 1.44, i.minZ], '+z', 0.36, 0.36, 'calendar', '#4a3a2c');
  b.layer = LIVED_IN ? 'homely' : 'dressing';
  // West wall architectural craft: fluted panel radiator under noticeboard + oak coat-hook rail with draped hi-vis jacket & tote
  const radX0 = i.minX + 0.022;
  const radX1 = i.minX + 0.095;
  b.rspan('paint', [radX0, 0.2, -33.42], [radX1, 0.74, -32.18], '#ede9df', 0.012, 1);
  for (let rf = 0; rf < 11; rf++) {
    const rz = -33.34 + rf * 0.114;
    b.span(
      'satin',
      [radX1 - 0.004, 0.23, rz - 0.012],
      [radX1 + 0.008, 0.71, rz + 0.012],
      '#dcd7cb'
    );
  }
  b.span('satin', [radX0 + 0.008, 0.74, -33.4], [radX1 - 0.008, 0.752, -32.2], '#4b5358');
  for (const bz of [-33.24, -32.36] as const) {
    b.span('metal', [i.minX, 0.32, bz - 0.015], [radX0 + 0.004, 0.64, bz + 0.015], '#9ea6aa');
  }
  b.cylinder('metal', [radX0 + 0.036, F, -33.48], 0.012, 0.012, 0.28, '#c7ccce', 8);
  b.cylinder('metal', [radX0 + 0.036, 0.27, -33.48], 0.014, 0.014, 0.065, '#c7ccce', 8, 'z');
  b.cylinder('satin', [radX0 + 0.036, 0.3, -33.5], 0.022, 0.018, 0.055, '#f4f1ea', 10);
  b.cylinder('metal', [radX0 + 0.036, F, -32.12], 0.012, 0.012, 0.26, '#c7ccce', 8);
  b.cylinder('metal', [radX0 + 0.036, 0.25, -32.18], 0.014, 0.014, 0.065, '#c7ccce', 8, 'z');
  // Coat-hook rail between noticeboard (-33.58) and locker doorway (-34.35) + framed shift rota above
  b.rspan('oak', [i.minX, 1.56, -34.24], [i.minX + 0.024, 1.64, -33.68], C.oak, 0.005, 1);
  for (const pz of [-34.12, -33.96, -33.78] as const) {
    b.cylinder('metal', [i.minX + 0.024, 1.6, pz], 0.01, 0.01, 0.036, '#b08d57', 8, 'x');
    b.cylinder('metal', [i.minX + 0.058, 1.6, pz], 0.015, 0.015, 0.01, '#b08d57', 8, 'x');
  }
  if (LIVED_IN) {
    drawPeggedVest(b.shape.bind(b), [i.minX, 1.6, -34.12], '#e5c136', '#a78d24', '#d6dde0');
    drawSaggingBag(b.shape.bind(b), [i.minX, 1.6, -33.78], '#e6dcc8', '#b56042', '#8a5d3b');
  } else {
    // ART finRooms: these flat pieces go when finRooms is on for good.
    // Draped hi-vis safety jacket on hook 1 (strictly proud of 0.02 m dado rail)
    b.rspan(
      'fabric',
      [i.minX + 0.028, 1.06, -34.23],
      [i.minX + 0.112, 1.58, -33.99],
      '#e5c136',
      0.022,
      2
    );
    b.rspan(
      'fabric',
      [i.minX + 0.028, 0.96, -34.23],
      [i.minX + 0.112, 1.1, -33.99],
      '#2a3846',
      0.016,
      1
    );
    for (const ry of [1.14, 1.32] as const) {
      b.span('satin', [i.minX + 0.108, ry, -34.22], [i.minX + 0.117, ry + 0.038, -34.0], '#d6dde0');
    }
    // Woven canvas tote bag hanging on hook 3
    b.rspan(
      'fabric',
      [i.minX + 0.028, 1.12, -33.89],
      [i.minX + 0.092, 1.44, -33.67],
      '#e6dcc8',
      0.014,
      1
    );
    b.rspan(
      'fabric',
      [i.minX + 0.03, 1.12, -33.888],
      [i.minX + 0.095, 1.24, -33.672],
      '#b56042',
      0.01,
      1
    );
    b.torus(
      'fabric',
      [i.minX + 0.056, 1.49, -33.78],
      0.075,
      0.008,
      Math.PI,
      '#8a5d3b',
      [0, Math.PI / 2, 0],
      6,
      10
    );
  }
  framedPrint(b, [i.minX, 2.02, -33.96], '+x', 0.44, 0.3, 'rota', '#4a3a2c');
  // Woven cotton floor runners: kitchenette runner rug & muted bordered dining area rug under center table
  b.rspan('fabric', [-16.1, F, -35.8], [-13.0, F + 0.007, -35.12], '#2d3a3e', 0.003, 1);
  b.span('fabric', [-15.96, F + 0.007, -35.72], [-13.14, F + 0.01, -35.2], '#4b5f5c');
  for (const rx of [-15.82, -13.28] as const) {
    b.span('fabric', [rx - 0.05, F + 0.01, -35.72], [rx + 0.05, F + 0.012, -35.2], '#b86342');
    b.span(
      'fabric',
      [rx + (rx < -14.5 ? 0.07 : -0.11), F + 0.01, -35.72],
      [rx + (rx < -14.5 ? 0.11 : -0.07), F + 0.012, -35.2],
      '#cfa14a'
    );
  }
  for (const fx of [-16.14, -13.0] as const) {
    b.span('fabric', [fx, F, -35.76], [fx + 0.04, F + 0.005, -35.16], '#dfd5c2');
  }
  b.rspan('fabric', [-15.55, F, -34.62], [-13.65, F + 0.006, -32.78], '#31424e', 0.003, 1);
  b.span('fabric', [-15.42, F + 0.006, -34.49], [-13.78, F + 0.009, -32.91], '#c7baa3');
  b.span('fabric', [-15.35, F + 0.009, -34.42], [-13.85, F + 0.011, -32.98], '#d8ceb9');
  b.layer = 'dressing';
  // Linen table runners (0.26 m wide), fruit bowl with banana & apples, teapot, biscuit plate, mugs with handles & grounded vase flowers.
  // ART B18: the north table (tn) and everything on it goes when B18 is on for good.
  const ts = S.tables[0];
  const tn: { readonly x: number; readonly z: number } | undefined = S.tables[1];
  if (FLOUR_LAB_ON)
    b.local(STAFF_TEA_TABLE.centre, 0, (l) =>
      drawTeaThings((key, g, colour) => l.shape(key, g, colour))
    );
  for (const tb of tn ? [tn, ts] : [ts]) {
    b.span(
      'fabric',
      [tb.x - 0.56, 0.74, tb.z - 0.13],
      [tb.x + 0.56, 0.745, tb.z + 0.13],
      '#dfd5c2'
    );
    for (const dx of [-0.48, 0.48] as const) {
      b.span(
        'fabric',
        [tb.x + dx - 0.022, 0.745, tb.z - 0.128],
        [tb.x + dx + 0.022, 0.747, tb.z + 0.128],
        '#b55d42'
      );
    }
  }
  if (tn) {
    b.cylinder('satin', [tn.x, 0.745, tn.z], 0.14, 0.08, 0.07, '#f1ebe0', 18);
    for (const [dx, dz, col] of [
      [0.04, 0.02, '#e88a2a'],
      [-0.05, 0.03, '#e88a2a'],
      [0.0, -0.05, '#9cbf3a'],
      [-0.04, -0.03, '#c84232'],
    ] as const)
      b.dodeca('satin', [tn.x + dx, 0.822, tn.z + dz], [0.038, 0.036, 0.038], col);
    // Curved yellow banana resting along the fruit bowl rim
    b.torus(
      'satin',
      [tn.x + 0.045, 0.825, tn.z - 0.03],
      0.068,
      0.016,
      Math.PI * 0.72,
      '#e8c436',
      [Math.PI / 2 - 0.25, 0.3, 0.6],
      6,
      10
    );
    // Glazed teal ceramic teapot on oak trivet & small biscuit plate on the foreground dining table
    b.cylinder('oak', [tn.x - 0.26, 0.74, tn.z - 0.24], 0.085, 0.085, 0.008, '#9a6d3f', 14);
    b.dodeca('satin', [tn.x - 0.26, 0.812, tn.z - 0.24], [0.076, 0.062, 0.076], '#3f7f7a');
    b.cylinder('satin', [tn.x - 0.26, 0.868, tn.z - 0.24], 0.034, 0.042, 0.018, '#3f7f7a', 12);
    b.cylinder('satin', [tn.x - 0.26, 0.886, tn.z - 0.24], 0.014, 0.012, 0.014, '#e6dcc8', 10);
    b.torus(
      'satin',
      [tn.x - 0.19, 0.818, tn.z - 0.24],
      0.04,
      0.009,
      Math.PI,
      '#3f7f7a',
      [0, 0, -Math.PI / 2],
      6,
      10
    );
    b.box(
      'satin',
      [tn.x - 0.34, 0.835, tn.z - 0.24],
      [0.065, 0.018, 0.018],
      '#3f7f7a',
      0,
      0,
      -0.55
    );
    b.cylinder('satin', [tn.x + 0.06, 0.74, tn.z + 0.24], 0.078, 0.056, 0.012, '#f5f1e8', 16);
    b.cylinder('paint', [tn.x + 0.04, 0.752, tn.z + 0.23], 0.028, 0.028, 0.009, '#b88346', 12);
    b.cylinder('paint', [tn.x + 0.08, 0.754, tn.z + 0.25], 0.028, 0.028, 0.009, '#6e4228', 12);
  }
  // Round biscuit tin & four tea mugs (with curved handles) on cork coasters on both dining tables
  if (tn) {
    b.cylinder('satin', [tn.x + 0.34, 0.74, tn.z - 0.24], 0.095, 0.095, 0.072, '#345e78', 16);
    b.cylinder('metal', [tn.x + 0.34, 0.812, tn.z - 0.24], 0.098, 0.098, 0.016, '#dfd6be', 16);
  }
  for (const [mx, mz, mCol, hYaw] of [
    ...(tn
      ? ([
          [tn.x - 0.34, tn.z + 0.22, '#c65c44', 0.4],
          [tn.x + 0.28, tn.z + 0.23, '#e8e2d4', -0.5],
        ] as const)
      : []),
    [ts.x - 0.32, ts.z - 0.22, '#46746e', 0.2],
    [ts.x + 0.34, ts.z + 0.21, '#d9a438', -0.7],
  ] as const) {
    b.cylinder('oak', [mx, 0.74, mz], 0.052, 0.052, 0.006, '#a67b4c', 12);
    b.cylinder('satin', [mx, 0.746, mz], 0.038, 0.035, 0.086, mCol, 12);
    b.cylinder('satin', [mx, SOFT ? 0.8275 : 0.826, mz], 0.032, 0.032, 0.006, '#4a2c1a', 10);
    b.torus(
      'satin',
      [mx + Math.cos(hYaw) * 0.036, 0.79, mz + Math.sin(hYaw) * 0.036],
      0.021,
      0.0055,
      Math.PI,
      mCol,
      [0, -hYaw, -Math.PI / 2],
      6,
      10
    );
  }
  // Wooden napkin holder, salt & pepper mills, folded mill-newsletter stack & grounded vase flowers on center table
  b.span('oak', [ts.x + 0.28, 0.74, ts.z - 0.25], [ts.x + 0.4, 0.84, ts.z - 0.19], C.oak);
  b.span(
    'satin',
    [ts.x + 0.295, 0.755, ts.z - 0.235],
    [ts.x + 0.385, 0.855, ts.z - 0.205],
    '#f6f3ec'
  );
  for (const [px, pz, pCol] of [
    [ts.x + 0.14, ts.z + 0.23, '#b88a56'],
    [ts.x + 0.21, ts.z + 0.2, '#5c3c24'],
  ] as const) {
    b.cylinder('oak', [px, 0.74, pz], 0.02, 0.024, 0.095, pCol, 10);
    b.dodeca('oak', [px, 0.848, pz], [0.021, 0.018, 0.021], pCol);
    b.cylinder('metal', [px, 0.864, pz], 0.007, 0.007, 0.008, '#b08d57', 8);
  }
  b.span('satin', [ts.x - 0.44, 0.74, ts.z + 0.15], [ts.x - 0.2, 0.754, ts.z + 0.33], '#3a627c');
  b.span('satin', [ts.x - 0.41, 0.754, ts.z + 0.17], [ts.x - 0.19, 0.764, ts.z + 0.32], '#f2ece0');
  if (SOFT) {
    drawJugOfFlowers(b.shape.bind(b), [ts.x, 0.745, ts.z]);
    hardHat(b, [ts.x + 0.02, 0.74, ts.z - 0.268], 0.4, '#e9c23c');
  }
  // ART endHall: this vase of lumps goes when endHall is on for good.
  else {
    b.cylinder('glass', [ts.x, 0.745, ts.z], 0.05, 0.06, 0.16, '#cfe3e8', 12);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05;
      const tipX = ts.x + Math.cos(a) * 0.055;
      const tipZ = ts.z + Math.sin(a) * 0.055;
      const tipY = 0.945 + (k % 2) * 0.036;
      // Green stem seated inside the glass vase reaching directly to the flower bloom
      b.cylinder(
        'foliage',
        [ts.x + Math.cos(a) * 0.016, 0.755, ts.z + Math.sin(a) * 0.016],
        0.004,
        0.005,
        tipY - 0.755,
        '#365f32',
        5
      );
      // Angular faceted green foliage collar at the vase mouth
      b.dodeca(
        'foliage',
        [ts.x + Math.cos(a + 0.5) * 0.052, 0.912, ts.z + Math.sin(a + 0.5) * 0.052],
        [0.034, 0.016, 0.024],
        k % 2 ? C.leaf : C.leafDark,
        [0.35, a, 0.2]
      );
      // Faceted flower head mounted on the stem tip
      b.dodeca(
        'foliage',
        [tipX, tipY, tipZ],
        [0.028, 0.024, 0.028],
        ['#e8c33c', '#f4f0e6', '#d9725a'][k % 3],
        [0.2, a, 0.15]
      );
    }
  }
  // Magazines and a mug on the coffee table.
  b.span('satin', [-12.7, 0.42, -31.0], [-12.42, 0.43, -30.8], '#2f5d8a');
  b.span('satin', [-12.66, 0.43, -30.98], [-12.4, 0.438, -30.79], '#e3b341');
  b.cylinder('satin', [-12.15, 0.42, -30.9], 0.041, 0.037, 0.092, '#f4efe4', 14);
  b.cylinder('satin', [-12.15, SOFT ? 0.5075 : 0.506, -30.9], 0.034, 0.034, 0.006, '#4a2c1a', 12);
  b.torus(
    'satin',
    [-12.111, 0.466, -30.9],
    0.022,
    0.006,
    Math.PI,
    '#f4efe4',
    [0, 0, -Math.PI / 2],
    6,
    10
  );
  // Floor lamp by the sofa.
  if (ROOM_CRAFT_ON) drawFloorLamp(b.shape.bind(b), [-11.05, F, -29.25]);
  else {
    // ART B19: this solid shade goes when B19 is on for good.
    b.cylinder('metal', [-11.05, F, -29.25], 0.14, 0.15, 0.025, '#2b2d30', 18);
    b.cylinder('metal', [-11.05, F, -29.25], 0.012, 0.012, 1.42, '#b08d57', 8);
    b.cylinder('lamp', [-11.05, 1.32, -29.25], 0.14, 0.2, 0.26, '#ffd9a0', 20);
  }
  // Plants: a tall one in the south-east corner, small ones on the north sill.
  plant(b, [-11.05, F, -36.08], 1.2, 1, true);
  for (const [k, x] of [-14.9, -13.35, -11.8].entries())
    plant(b, [x, 0.904, i.maxZ - 0.06], 0.4, k + 5);
  // Recycling bins beside the fridge with chamfered dark-charcoal flip-hood lids & recycling badges.
  for (const [bx0, bx1, col] of [
    [-12.15, -11.82, '#3c7a46'],
    [-11.8, -11.47, '#2f5d8a'],
  ] as const) {
    const mid = (bx0 + bx1) / 2;
    b.rspan('satin', [bx0, F, -36.48], [bx1, 0.62, -36.12], col, 0.016, 2);
    b.rspan(
      'satin',
      [bx0 - 0.008, 0.615, -36.49],
      [bx1 + 0.008, 0.67, -36.11],
      '#2b3135',
      0.014,
      2
    );
    b.span('satin', [mid - 0.075, 0.655, -36.34], [mid + 0.075, 0.676, -36.24], '#171b1e');
    b.span('satin', [mid - 0.055, 0.42, -36.118], [mid + 0.055, 0.51, -36.112], '#f2eee6');
  }
  // Round Retro Cream & Mill-Teal Kitchen Wall Clock mounted cleanly above the left-wall noticeboard
  // Strictly X-separated layers facing +x (bezel -> collar -> dial -> pips -> hands -> cap).
  if (CLOCKS_RUN) {
    if (LIVED_IN) b.layer = 'homely';
    drawRoomClock(b.shape.bind(b), 'staff-room');
    b.layer = 'dressing';
  } else {
    // ART A18: the stopped clock goes when A18 is on for good.
    const wClkX = i.minX + 0.004;
    const wClkY = 2.46;
    const wClkZ = -32.8;
    b.cylinder('satin', [wClkX, wClkY, wClkZ], 0.19, 0.19, 0.038, '#2f6b68', 24, 'x');
    b.cylinder('satin', [wClkX + 0.038, wClkY, wClkZ], 0.172, 0.172, 0.006, '#e8dec9', 24, 'x');
    b.cylinder('paint', [wClkX + 0.044, wClkY, wClkZ], 0.16, 0.16, 0.006, '#f7f0df', 24, 'x');
    for (let h = 0; h < 12; h += 1) {
      const ang = (h / 12) * Math.PI * 2;
      const isQ = h % 3 === 0;
      const rad = 0.132;
      const hw = isQ ? 0.009 : 0.0045;
      b.span(
        'satin',
        [wClkX + 0.05, wClkY + Math.cos(ang) * rad - hw, wClkZ + Math.sin(ang) * rad - hw],
        [wClkX + 0.054, wClkY + Math.cos(ang) * rad + hw, wClkZ + Math.sin(ang) * rad + hw],
        isQ ? '#254f4d' : '#758582'
      );
    }
    b.box(
      'satin',
      [wClkX + 0.057, wClkY + 0.017, wClkZ - 0.024],
      [0.004, 0.078, 0.011],
      '#1f2c2e',
      0,
      -0.95
    );
    b.box(
      'satin',
      [wClkX + 0.062, wClkY + 0.036, wClkZ + 0.026],
      [0.004, 0.116, 0.008],
      '#1f2c2e',
      0,
      0.62
    );
    b.box(
      'satin',
      [wClkX + 0.067, wClkY - 0.032, wClkZ + 0.022],
      [0.003, 0.105, 0.004],
      '#b83a32',
      0,
      2.55
    );
    b.cylinder('satin', [wClkX + 0.069, wClkY, wClkZ], 0.014, 0.014, 0.006, '#c4a050', 12, 'x');
  }
  // Paired Retro Mint-Green & Charcoal Pedal Recycling and Compost Bins along east kitchenette return wall
  // Strictly clear of fridge door, kitchenette runner rug, corner plant, sofa and walking aisles.
  for (const [bz, rad, h, bodyCol, lidCol, badgeCol, isCompost] of [
    [-35.21, 0.135, 0.5, '#8fc2ae', '#c8d0d2', '#f4efe2', false],
    [-34.88, 0.125, 0.41, '#363d42', '#282e33', '#5f9a6b', true],
  ] as const) {
    const bx = -10.865;
    b.cylinder('satin', [bx, F, bz], rad * 0.96, rad * 1.02, 0.022, '#24292d', 18);
    b.cylinder('satin', [bx, F + 0.022, bz], rad, rad * 0.98, h - 0.022, bodyCol, 18);
    b.cylinder('satin', [bx, F + h, bz], rad * 0.94, rad + 0.006, 0.036, lidCol, 18);
    b.cylinder('satin', [bx, F + h + 0.036, bz], rad * 0.52, rad * 0.94, 0.022, lidCol, 18);
    if (isCompost) {
      b.rspan(
        'oak',
        [bx - 0.014, F + h + 0.056, bz - 0.055],
        [bx + 0.014, F + h + 0.072, bz + 0.055],
        '#9a6d3f',
        0.005,
        1
      );
    } else {
      b.cylinder('satin', [bx, F + h + 0.058, bz], 0.018, 0.022, 0.014, '#dfe4e6', 12);
    }
    // Front foot pedal projecting into room (-x) and crisp front sorting emblem
    b.rspan(
      'satin',
      [bx - rad - 0.035, F + 0.02, bz - 0.038],
      [bx - rad + 0.006, F + 0.042, bz + 0.038],
      '#cfd6d9',
      0.005,
      1
    );
    b.span(
      'paint',
      [bx - rad - 0.006, F + h * 0.56, bz - 0.045],
      [bx - rad - 0.002, F + h * 0.74, bz + 0.045],
      badgeCol
    );
  }
  // Kitchen sink windowsill craft (y = 1.204, z in [-36.5075, -36.3875]):
  // Wooden countertop mug-tree stand holding 4 ceramic mugs, plus trailing potted ivy & sweet basil pair.
  const mtX = -15.26;
  const mtY = 1.204;
  const mtZ = -36.445;
  b.cylinder('oak', [mtX, mtY, mtZ], 0.052, 0.056, 0.02, '#a87848', 16);
  b.cylinder('oak', [mtX, mtY + 0.02, mtZ], 0.013, 0.017, 0.305, '#b88a56', 12);
  b.dodeca('oak', [mtX, mtY + 0.335, mtZ], [0.018, 0.02, 0.018], '#a87848');
  for (const [py, ang, mugCol] of [
    [mtY + 0.135, 0.32, '#3b7670'],
    [mtY + 0.145, Math.PI - 0.32, '#c66446'],
    [mtY + 0.235, 0.88, '#deb038'],
    [mtY + 0.245, Math.PI - 0.88, '#f3ede0'],
  ] as const) {
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    b.box(
      'oak',
      [mtX + dx * 0.032, py + 0.012, mtZ + dz * 0.032],
      [0.01, 0.01, 0.062],
      '#a87848',
      Math.atan2(dx, dz),
      -0.42
    );
    const mx = mtX + dx * 0.062;
    const mz = mtZ + dz * 0.062;
    b.cylinder('satin', [mx, py - 0.036, mz], 0.032, 0.029, 0.072, mugCol, 12);
    b.cylinder('satin', [mx, py + 0.032, mz], 0.027, 0.027, 0.005, '#ded7c8', 10);
    b.torus(
      'satin',
      [mx - dx * 0.028, py + 0.002, mz - dz * 0.028],
      0.017,
      0.0045,
      Math.PI,
      mugCol,
      [0, -Math.atan2(dz, dx) + Math.PI, -Math.PI / 2],
      6,
      10
    );
  }
  // Trailing potted ivy on left sill end (-15.66) & bushy sweet basil on right sill end (-14.31)
  const ivyX = -15.66;
  b.cylinder('satin', [ivyX, 1.204, -36.445], 0.044, 0.035, 0.076, '#ebe4d6', 12);
  b.cylinder('satin', [ivyX, 1.246, -36.445], 0.045, 0.044, 0.016, '#6f9182', 12);
  b.cylinder('fabric', [ivyX, 1.276, -36.445], 0.04, 0.04, 0.008, C.soil, 10);
  for (let k = 0; k < 5; k += 1) {
    const a = (k / 5) * Math.PI * 2 + 0.25;
    b.dodeca(
      'foliage',
      [ivyX + Math.cos(a) * 0.028, 1.302 + (k % 2) * 0.016, -36.445 + Math.sin(a) * 0.028],
      [0.026, 0.015, 0.024],
      k % 2 === 0 ? '#365f3b' : '#4a7a46',
      [0.3, a, 0.2]
    );
  }
  for (const [dx, vy, vz, rad, col, yaw] of [
    [-0.018, 1.26, -36.392, 0.022, '#3d6b42', 0.4],
    [0.012, 1.225, -36.382, 0.024, '#4e7e4f', -0.35],
    [-0.01, 1.185, -36.378, 0.022, '#365f3b', 0.7],
    [0.018, 1.15, -36.376, 0.02, '#568854', -0.5],
    [-0.006, 1.115, -36.378, 0.019, '#467443', 0.25],
    [0.008, 1.08, -36.38, 0.017, '#3d6b42', -0.2],
  ] as const) {
    b.dodeca('foliage', [ivyX + dx, vy, vz], [rad, rad * 0.55, rad * 0.85], col, [0.42, yaw, 0.18]);
  }
  const basX = -14.31;
  b.cylinder('satin', [basX, 1.204, -36.445], 0.044, 0.035, 0.074, C.terracotta, 12);
  b.cylinder('satin', [basX, 1.264, -36.445], 0.047, 0.046, 0.014, '#ebe4d6', 12);
  b.cylinder('fabric', [basX, 1.274, -36.445], 0.04, 0.04, 0.008, C.soil, 10);
  for (let k = 0; k < 7; k += 1) {
    const a = (k / 7) * Math.PI * 2 + 0.15;
    const r = k < 4 ? 0.028 : 0.016;
    const hy = k < 4 ? 1.304 : 1.334;
    b.dodeca(
      'foliage',
      [basX + Math.cos(a) * r, hy, -36.445 + Math.sin(a) * r],
      [0.027, 0.016, 0.023],
      k % 2 === 0 ? '#4d853c' : '#66a14a',
      [0.28, a, 0.22]
    );
  }
  for (const [dx, dz, tilt] of [
    [-0.014, -0.008, 0.18],
    [0.015, 0.01, -0.15],
    [0.002, -0.014, 0.12],
  ] as const) {
    b.cone('foliage', [basX + dx, 1.336, -36.445 + dz], 0.008, 0.028, '#ebe5d2', 5, [
      tilt,
      dx * 40,
      -tilt,
    ]);
  }
  if (tn) {
    // Foreground break table (tn) craft: knitted teal tea-cozy over ceramic teapot,
    // folded morning newspaper, and walnut-framed checkerboard coasters.
    const tcX = tn.x - 0.26;
    const tcZ = tn.z - 0.24;
    b.cylinder('fabric', [tcX, 0.748, tcZ], 0.086, 0.089, 0.026, '#efe7d6', 16);
    b.cylinder('fabric', [tcX, 0.774, tcZ], 0.075, 0.086, 0.084, '#2a6662', 16);
    b.cylinder('fabric', [tcX, 0.822, tcZ], 0.083, 0.085, 0.018, '#e6dbc6', 16);
    b.cylinder('fabric', [tcX, 0.858, tcZ], 0.024, 0.075, 0.038, '#2a6662', 16);
    for (const ribAng of [0.55, 1.15, 2.0, 2.6, -0.55, -1.15, -2.0, -2.6] as const) {
      b.box(
        'fabric',
        [tcX + Math.cos(ribAng) * 0.081, 0.816, tcZ + Math.sin(ribAng) * 0.081],
        [0.01, 0.078, 0.012],
        '#357a75',
        -ribAng
      );
    }
    b.dodeca('fabric', [tcX, 0.908, tcZ], [0.022, 0.02, 0.022], '#d99a3a', [0.2, 0.6, 0.1]);
    // Folded morning newspaper resting cleanly on east-center runner (strictly clear of fruit bowl, tin & mugs)
    b.local([tn.x + 0.38, 0.748, tn.z + 0.015], 0.12, (l) => {
      l.rspan('paint', [-0.125, 0, -0.1], [0.125, 0.008, 0.1], '#e6decc', 0.002, 1);
      l.rspan('paint', [-0.122, 0.008, -0.097], [0.122, 0.015, 0.097], '#f4efe2', 0.002, 1);
      l.span('satin', [-0.108, 0.015, -0.084], [0.108, 0.018, -0.056], '#233038');
      l.span('satin', [-0.104, 0.015, -0.044], [-0.012, 0.018, 0.038], '#7c868c');
      for (const cz of [-0.04, -0.012, 0.016, 0.044, 0.07] as const) {
        l.span('satin', [0.006, 0.015, cz], [0.104, 0.018, cz + 0.012], '#5f696e');
      }
      l.span('satin', [-0.104, 0.015, 0.054], [-0.012, 0.018, 0.078], '#5f696e');
    });
    // Walnut-framed mill-teal & cream checkerboard coasters (stack of 2 + 1 visitor coaster)
    for (const [cx, cy, cz, cyaw] of [
      [tn.x + 0.03, 0.74, tn.z - 0.26, 0.04],
      [tn.x + 0.032, 0.748, tn.z - 0.258, 0.22],
      [tn.x - 0.44, 0.748, tn.z - 0.02, -0.08],
    ] as const) {
      b.local([cx, cy, cz], cyaw, (l) => {
        l.rspan('oak', [-0.046, 0, -0.046], [0.046, 0.005, 0.046], '#5c3c24', 0.002, 1);
        for (let gx = 0; gx < 3; gx += 1) {
          for (let gz = 0; gz < 3; gz += 1) {
            const x0 = -0.039 + gx * 0.026;
            const z0 = -0.039 + gz * 0.026;
            l.span(
              'satin',
              [x0, 0.005, z0],
              [x0 + 0.025, 0.008, z0 + 0.025],
              (gx + gz) % 2 === 0 ? '#2f6b68' : '#f3ede0'
            );
          }
        }
      });
    }
  }
  // Slatted Oak Water-Cooler & Paper-Cup Dispenser Pedestal tucked beside left-wall radiator
  // Centered at (-17.09, -31.72), facing +x: clear of door swing, chairs, radiator, noticeboard & framed prints.
  const wcX = -17.09;
  const wcZ = -31.72;
  b.rspan(
    'satin',
    [wcX - 0.175, F, wcZ - 0.175],
    [wcX + 0.17, 0.045, wcZ + 0.175],
    '#24292d',
    0.008,
    1
  );
  b.span('satin', [wcX - 0.17, 0.045, wcZ - 0.168], [wcX + 0.152, 0.9, wcZ + 0.168], '#2d3338');
  for (let sl = 0; sl < 7; sl += 1) {
    const sz = wcZ - 0.15 + sl * 0.05;
    b.rspan(
      'oak',
      [wcX + 0.15, 0.048, sz - 0.016],
      [wcX + 0.174, 0.67, sz + 0.016],
      '#b88a56',
      0.004,
      1
    );
  }
  for (const sideZ of [wcZ - 0.174, wcZ + 0.154] as const) {
    b.rspan(
      'oak',
      [wcX - 0.174, 0.048, sideZ],
      [wcX + 0.174, 0.9, sideZ + 0.02],
      '#b88a56',
      0.004,
      1
    );
  }
  b.rspan(
    'oak',
    [wcX - 0.18, 0.9, wcZ - 0.18],
    [wcX + 0.18, 0.935, wcZ + 0.18],
    '#c49662',
    0.008,
    2
  );
  // Recessed dispensing bay, drip grate & chilled/ambient push spigots (+x face)
  b.span('satin', [wcX + 0.11, 0.67, wcZ - 0.13], [wcX + 0.172, 0.692, wcZ + 0.13], '#3d454a');
  b.span('satin', [wcX + 0.135, 0.692, wcZ - 0.11], [wcX + 0.174, 0.698, wcZ + 0.11], '#7f8990');
  for (const [tz, tapCol] of [
    [wcZ - 0.055, '#2f6f9e'],
    [wcZ + 0.055, '#c44738'],
  ] as const) {
    b.rspan(
      'satin',
      [wcX + 0.145, 0.835, tz - 0.018],
      [wcX + 0.185, 0.87, tz + 0.018],
      '#ebe6da',
      0.004,
      1
    );
    b.span('satin', [wcX + 0.168, 0.855, tz - 0.012], [wcX + 0.194, 0.882, tz + 0.012], tapCol);
  }
  // 19-litre water carboy seated cleanly on the oak collar
  b.cylinder('satin', [wcX, 0.935, wcZ], 0.088, 0.096, 0.032, '#ebe6da', 16);
  b.cylinder('satin', [wcX, 0.967, wcZ], 0.118, 0.118, 0.28, '#a6d2dc', 18);
  b.cylinder('glass', [wcX, 0.962, wcZ], 0.128, 0.128, 0.36, '#d6eff5', 18);
  b.cylinder('glass', [wcX, 1.322, wcZ], 0.048, 0.128, 0.065, '#d6eff5', 16);
  b.cylinder('satin', [wcX, 1.385, wcZ], 0.034, 0.038, 0.022, '#2f6f9e', 12);
  // Side-mounted cylindrical paper-cup dispenser tube (+z flank, south of photoWaterMill)
  const cupX = wcX + 0.04;
  const cupZ = wcZ + 0.21;
  b.span('satin', [cupX - 0.018, 0.72, wcZ + 0.17], [cupX + 0.018, 0.84, cupZ - 0.028], '#2f6b68');
  b.cylinder('satin', [cupX, 0.62, cupZ], 0.034, 0.034, 0.31, '#e8e2d4', 14);
  b.cylinder('satin', [cupX, 0.93, cupZ], 0.037, 0.037, 0.016, '#2f6b68', 14);
  b.cylinder('paint', [cupX, 0.565, cupZ], 0.029, 0.023, 0.06, '#f6f3eb', 12);
  b.layer = 'shell';
  for (const t of S.tables) pendant(b, t.x, t.z, 0.6, '#3f6f68');
  if (FLOUR_LAB_ON)
    pendant(b, STAFF_TEA_TABLE.centre[0], STAFF_TEA_TABLE.centre[2], 0.6, '#3f6f68');
  panelLight(b, -12.3, -30.8, 0.9, 0.3);
  panelLight(b, -15.6, -35.4, 0.9, 0.3);
}

function buildLockers(b: FacilityBuilder) {
  b.glow = 1;
  const L = LOCKER_ROOM;
  const F = FACILITY_FLOOR_TOP;
  const doorColours = ['#7fa39a', '#5f8796', '#a9b9a3', '#d8c8a6'];
  b.layer = 'fittings';
  // Two-tier lockers, so the lower tier is at a seated reach.
  const bank = (r: PlanRect, facing: '+x' | '+z') => {
    const count = 8;
    const alongX = facing === '+z';
    const [a0, a1] = alongX ? [r.minX, r.maxX] : [r.minZ, r.maxZ];
    const w = (a1 - a0) / count;
    const front = alongX ? r.maxZ : r.maxX;
    b.span('satin', [r.minX, F, r.minZ], [r.maxX, 0.1, r.maxZ], '#2b2d30');
    b.span(
      'satin',
      [r.minX, 0.1, r.minZ],
      alongX ? [r.maxX, 1.85, r.maxZ - 0.02] : [r.maxX - 0.02, 1.85, r.maxZ],
      '#e6e2d6'
    );
    for (let k = 0; k < count; k++) {
      for (const [t, y0, y1] of [
        [0, 0.11, 0.97],
        [1, 0.99, 1.84],
      ] as const) {
        const col = doorColours[(k + t * 2) % doorColours.length];
        const p0 = a0 + k * w + 0.004;
        const p1 = a0 + (k + 1) * w - 0.004;
        if (alongX) {
          b.span('satin', [p0, y0, front - 0.02], [p1, y1, front - 0.002], col);
          b.layer = 'dressing';
          // 3 crisp ventilation louver slats instead of a solid black block
          for (let lv = 0; lv < 3; lv++) {
            const ly = y1 - 0.066 - lv * 0.026;
            b.span(
              'satin',
              [p0 + 0.07, ly - 0.01, front - 0.002],
              [p1 - 0.07, ly, front + 0.003],
              '#354044'
            );
          }
          b.quad(
            'print',
            [(p0 + p1) / 2, y1 - 0.2, front + 0.002],
            0.07,
            0.07,
            '+z',
            '#ffffff',
            'lockerTag'
          );
          // Dark recessed handle pocket with brushed-chrome latch pull & key cylinder
          const midY = y0 + (y1 - y0) / 2;
          b.span(
            'satin',
            [p1 - 0.074, midY - 0.068, front - 0.002],
            [p1 - 0.028, midY + 0.068, front + 0.006],
            '#263034'
          );
          b.span(
            'metal',
            [p1 - 0.056, midY - 0.044, front + 0.004],
            [p1 - 0.044, midY + 0.044, front + 0.022],
            '#cfd5d8'
          );
          b.cylinder(
            'metal',
            [p1 - 0.05, midY + 0.088, front + 0.004],
            0.011,
            0.011,
            0.008,
            '#cfd5d8',
            8,
            'z'
          );
          b.layer = 'fittings';
        } else {
          b.span('satin', [front - 0.02, y0, p0], [front - 0.002, y1, p1], col);
          b.layer = 'dressing';
          // 3 crisp ventilation louver slats
          for (let lv = 0; lv < 3; lv++) {
            const ly = y1 - 0.066 - lv * 0.026;
            b.span(
              'satin',
              [front - 0.002, ly - 0.01, p0 + 0.07],
              [front + 0.003, ly, p1 - 0.07],
              '#354044'
            );
          }
          b.quad(
            'print',
            [front + 0.002, y1 - 0.2, (p0 + p1) / 2],
            0.07,
            0.07,
            '+x',
            '#ffffff',
            'lockerTag'
          );
          // Dark recessed handle pocket with brushed-chrome latch pull & key cylinder
          const midY = y0 + (y1 - y0) / 2;
          b.span(
            'satin',
            [front - 0.002, midY - 0.068, p1 - 0.074],
            [front + 0.006, midY + 0.068, p1 - 0.028],
            '#263034'
          );
          b.span(
            'metal',
            [front + 0.004, midY - 0.044, p1 - 0.056],
            [front + 0.022, midY + 0.044, p1 - 0.044],
            '#cfd5d8'
          );
          b.cylinder(
            'metal',
            [front + 0.004, midY + 0.088, p1 - 0.05],
            0.011,
            0.011,
            0.008,
            '#cfd5d8',
            8,
            'x'
          );
          b.layer = 'fittings';
        }
      }
    }
    b.span('satin', [r.minX, 1.85, r.minZ], [r.maxX, 1.88, r.maxZ], '#d8d3c6');
  };
  bank(L.southBank, '+z');
  bank(L.westBank, '+x');
  // Slatted oak bench with chamfered slats, steel frame stretchers, and a boot shelf.
  const be = L.bench;
  for (let k = 0; k < 3; k++) {
    const z0 = be.minZ + k * 0.135;
    b.rspan('oak', [be.minX, 0.41, z0], [be.maxX, 0.45, z0 + 0.12], C.oak, 0.01, 2);
  }
  for (const x of [be.minX + 0.15, be.maxX - 0.15]) {
    b.span('satin', [x - 0.02, F, be.minZ + 0.02], [x + 0.02, 0.41, be.minZ + 0.06], '#2b2d30');
    b.span('satin', [x - 0.02, F, be.maxZ - 0.06], [x + 0.02, 0.41, be.maxZ - 0.02], '#2b2d30');
    b.span('satin', [x - 0.02, 0.37, be.minZ + 0.02], [x + 0.02, 0.41, be.maxZ - 0.02], '#2b2d30');
    b.span('satin', [x - 0.02, 0.11, be.minZ + 0.02], [x + 0.02, 0.145, be.maxZ - 0.02], '#2b2d30');
  }
  b.rspan(
    'oak',
    [be.minX + 0.1, 0.12, be.minZ + 0.03],
    [be.maxX - 0.1, 0.148, be.maxZ - 0.03],
    C.oak,
    0.007,
    1
  );
  // Worker canvas kit bag with webbing straps, leather gloves, thermos, folded hi-vis vest & hard hat on bench.
  b.layer = 'dressing';
  b.rspan(
    'fabric',
    [be.minX + 0.24, 0.45, be.minZ + 0.06],
    [be.minX + 0.66, 0.65, be.maxZ - 0.07],
    '#334d5c',
    0.038,
    2
  );
  // Twin dark webbing carry straps & brass top zipper seam on the kit bag
  for (const sx of [be.minX + 0.34, be.minX + 0.56] as const) {
    b.span(
      'fabric',
      [sx - 0.016, 0.454, be.minZ + 0.056],
      [sx + 0.016, 0.654, be.maxZ - 0.066],
      '#1c2830'
    );
  }
  b.rspan(
    'fabric',
    [be.minX + 0.34, 0.64, be.minZ + 0.12],
    [be.minX + 0.56, 0.69, be.maxZ - 0.13],
    '#1f2d36',
    0.012,
    1
  );
  b.span(
    'metal',
    [be.minX + 0.28, 0.648, be.minZ + 0.19],
    [be.minX + 0.62, 0.656, be.minZ + 0.205],
    '#b08d57'
  );
  // Pair of folded tan leather work gloves resting at the west end of the oak bench
  for (const [gx, gz, yaw] of [
    [be.minX + 0.11, be.minZ + 0.16, 0.22],
    [be.minX + 0.14, be.minZ + 0.23, -0.18],
  ] as const) {
    b.rbox('fabric', [gx, 0.464, gz], [0.16, 0.026, 0.088], '#9e7446', 0.008, 1, yaw);
    b.rbox('fabric', [gx - 0.06, 0.465, gz], [0.04, 0.024, 0.09], '#2f383e', 0.006, 1, yaw);
  }
  b.cylinder('metal', [be.minX + 0.78, 0.45, be.minZ + 0.19], 0.042, 0.042, 0.22, '#bcc4c8', 14);
  b.cylinder('satin', [be.minX + 0.78, 0.67, be.minZ + 0.19], 0.044, 0.044, 0.055, '#263034', 14);
  // Folded hi-vis safety vest with silver reflective bands & brimmed yellow hard hat beside the thermos
  b.rspan(
    'fabric',
    [be.minX + 0.9, 0.45, be.minZ + 0.06],
    [be.minX + 1.24, 0.502, be.maxZ - 0.06],
    '#e6c838',
    0.012,
    1
  );
  for (const rz of [be.minZ + 0.12, be.maxZ - 0.16] as const) {
    b.span('satin', [be.minX + 0.898, 0.496, rz], [be.minX + 1.242, 0.506, rz + 0.036], '#d6dce0');
  }
  b.dome('satin', [be.minX + 1.07, 0.508, be.minZ + 0.2], 0.118, '#e8c436');
  b.cylinder('satin', [be.minX + 1.07, 0.502, be.minZ + 0.2], 0.144, 0.148, 0.014, '#e8c436', 16);
  b.rbox(
    'satin',
    [be.minX + 1.07, 0.51, be.minZ + 0.08],
    [0.145, 0.014, 0.08],
    '#e8c436',
    0.005,
    1,
    0,
    0.06
  );
  b.rbox('satin', [be.minX + 1.07, 0.618, be.minZ + 0.2], [0.03, 0.022, 0.19], '#e8c436', 0.007, 1);
  // Extra pair of work boots stowed neatly on the lower oak boot shelf under the kit bag
  for (const dx of [-0.072, 0.072] as const) {
    const bx = be.minX + 0.38 + dx;
    b.rspan(
      'fabric',
      [bx - 0.048, 0.148, be.minZ + 0.06],
      [bx + 0.048, 0.184, be.maxZ - 0.06],
      '#1e1d1c',
      0.008,
      1
    );
    b.rspan(
      'satin',
      [bx - 0.044, 0.18, be.minZ + 0.08],
      [bx + 0.044, 0.258, be.maxZ - 0.08],
      '#5c4028',
      0.02,
      2
    );
    b.cylinder('satin', [bx, 0.245, be.minZ + 0.13], 0.042, 0.046, 0.125, '#5c4028', 12);
  }
  // Spare lunchbox stowed cleanly on the lower oak boot shelf
  b.rspan(
    'satin',
    [be.maxX - 0.62, 0.148, be.minZ + 0.08],
    [be.maxX - 0.34, 0.28, be.maxZ - 0.08],
    '#b84232',
    0.018,
    2
  );
  b.rspan(
    'satin',
    [be.maxX - 0.63, 0.255, be.minZ + 0.075],
    [be.maxX - 0.33, 0.295, be.maxZ - 0.075],
    '#e9e6df',
    0.01,
    1
  );
  // Coat hooks on the north wall, contoured hi-vis vests, brimmed hard hats on the shelf above.
  b.layer = 'dressing';
  const wallZ = L.interior.maxZ;
  const [hx0, hx1] = L.hookRailX;
  b.rspan('oak', [hx0, 1.6, wallZ - 0.024], [hx1, 1.7, wallZ], C.oak, 0.006, 1);
  b.rspan('oak', [hx0, 1.93, wallZ - 0.26], [hx1, 1.964, wallZ], C.oak, 0.007, 1);
  for (let k = 0; k < 8; k++) {
    const x = hx0 + 0.25 + k * 0.5;
    b.cylinder('metal', [x, 1.65, wallZ - 0.032], 0.014, 0.014, 0.018, '#c7ccce', 10, 'z');
    b.torus(
      'metal',
      [x, 1.635, wallZ - 0.055],
      0.025,
      0.006,
      Math.PI,
      '#c7ccce',
      [0, Math.PI / 2, Math.PI],
      6,
      10
    );
    if (k % 3 !== 1) {
      // Draped contoured hi-vis vest with rounded shoulder yoke, V-neck collar, and reflective bands.
      const vestCol = k % 2 ? '#e8d33a' : '#ec7a2a';
      b.rspan(
        'fabric',
        [x - 0.18, 1.44, wallZ - 0.105],
        [x + 0.18, 1.615, wallZ - 0.045],
        vestCol,
        0.024,
        2
      );
      b.rspan(
        'fabric',
        [x - 0.205, 0.99, wallZ - 0.112],
        [x + 0.205, 1.48, wallZ - 0.042],
        vestCol,
        0.022,
        2
      );
      // Dark collar opening & front zip seam so the vest reads as draped fabric.
      b.rspan(
        'satin',
        [x - 0.055, 1.54, wallZ - 0.11],
        [x + 0.055, 1.618, wallZ - 0.07],
        '#2b3236',
        0.008,
        1
      );
      b.span('satin', [x - 0.006, 1.0, wallZ - 0.115], [x + 0.006, 1.54, wallZ - 0.111], '#394246');
      for (const y of [1.12, 1.29])
        b.rspan(
          'satin',
          [x - 0.206, y, wallZ - 0.117],
          [x + 0.206, y + 0.042, wallZ - 0.108],
          '#d4dade',
          0.005,
          1
        );
      for (const sx of [-0.11, 0.11])
        b.rspan(
          'satin',
          [x + sx - 0.02, 1.33, wallZ - 0.115],
          [x + sx + 0.02, 1.59, wallZ - 0.105],
          '#d4dade',
          0.004,
          1
        );
    } else {
      // Draped navy work jacket/overalls with rounded shoulders, collar flap, and pockets.
      b.rspan(
        'fabric',
        [x - 0.21, 1.44, wallZ - 0.125],
        [x + 0.21, 1.615, wallZ - 0.04],
        '#2b3a52',
        0.028,
        2
      );
      b.rspan(
        'fabric',
        [x - 0.23, 0.84, wallZ - 0.135],
        [x + 0.23, 1.48, wallZ - 0.04],
        '#26344a',
        0.026,
        2
      );
      b.rspan(
        'fabric',
        [x - 0.08, 1.55, wallZ - 0.132],
        [x + 0.08, 1.62, wallZ - 0.08],
        '#1f2b3d',
        0.012,
        1
      );
      for (const sx of [-0.12, 0.12])
        b.rspan(
          'fabric',
          [x + sx - 0.045, 1.32, wallZ - 0.14],
          [x + sx + 0.045, 1.42, wallZ - 0.13],
          '#354866',
          0.006,
          1
        );
    }
    if (k % 2 === 0) {
      // Industrial hard hat with flared protective brim, front peak visor, and raised crown ridge.
      const hatCol = k % 4 ? '#f4f1ea' : '#e8d33a';
      b.dome('satin', [x, 1.968, wallZ - 0.13], 0.128, hatCol);
      b.cylinder('satin', [x, 1.964, wallZ - 0.13], 0.152, 0.156, 0.014, hatCol, 18);
      b.rbox('satin', [x, 1.972, wallZ - 0.245], [0.155, 0.014, 0.085], hatCol, 0.006, 1, 0, 0.08);
      b.rbox('satin', [x, 2.088, wallZ - 0.13], [0.032, 0.024, 0.21], hatCol, 0.008, 1);
    }
  }
  // Sculpted ankle-high leather safety boots with lugged rubber soles and padded collars under the hooks.
  for (let k = 0; k < 5; k++) {
    const x = hx0 + 0.4 + k * 0.7;
    for (const dx of [-0.072, 0.072]) {
      const bx = x + dx;
      // Thick dark lugged rubber sole & heel welt.
      b.rspan(
        'satin',
        [bx - 0.052, F, wallZ - 0.405],
        [bx + 0.052, 0.044, wallZ - 0.115],
        '#1e1d1c',
        0.01,
        2
      );
      // Rounded oiled-leather boot vamp and reinforced safety toe cap.
      b.rspan(
        'satin',
        [bx - 0.048, 0.038, wallZ - 0.39],
        [bx + 0.048, 0.13, wallZ - 0.135],
        '#3b2c22',
        0.026,
        2
      );
      b.rspan(
        'satin',
        [bx - 0.046, 0.042, wallZ - 0.4],
        [bx + 0.046, 0.115, wallZ - 0.3],
        '#2d221b',
        0.028,
        2
      );
      // Tapered cylindrical leather ankle shaft + padded tan ankle collar + rear pull tab.
      b.cylinder('satin', [bx, 0.115, wallZ - 0.185], 0.048, 0.052, 0.175, '#3b2c22', 14);
      b.torus(
        'fabric',
        [bx, 0.285, wallZ - 0.185],
        0.047,
        0.013,
        Math.PI * 2,
        '#694e3a',
        [Math.PI / 2, 0, 0],
        6,
        14
      );
      b.rbox(
        'satin',
        [bx, 0.22, wallZ - 0.232],
        [0.034, 0.095, 0.018],
        '#261d17',
        0.005,
        1,
        0,
        -0.18
      );
      b.box('fabric', [bx, 0.305, wallZ - 0.136], [0.016, 0.03, 0.012], '#8c694c');
    }
  }
  // Full-length bevelled-frame mirror and a trailing plant on the lockers.
  const ex = L.interior.maxX;
  b.rspan('oak', [ex - 0.034, 0.45, -33.46], [ex, 1.95, -32.64], '#4a3a2c', 0.01, 2);
  b.span(MIRROR, [ex - 0.038, 0.5, -33.4], [ex - 0.033, 1.9, -32.7], '#b7c3c8');
  plant(b, [L.westBank.minX + 0.22, 1.88, -33.0], 0.5, 2);
  // Wave CA + CN locker-room craft: faceted trailing vines on locker-top plants, detailed hard hats & PPE crates,
  // holdall straps, ear defenders, south-wall framed safety/rota prints flanking the clock, detailed west-wall notice board,
  // slatted rubber duckboard changing mat, corner utility caddy, wall-mounted PPE dispenser station,
  // soiled-overalls hamper bin & galvanized steel boot-tray rack with 3 pairs of mud-rimmed work boots.
  const wTop = 1.88;
  // Faceted trailing vine leaves softening the west-bank locker-top plant
  for (let v = 0; v < 6; v += 1) {
    const ang = (v / 6) * Math.PI * 2 + 0.3;
    b.dodeca(
      'foliage',
      [
        L.westBank.minX + 0.22 + Math.cos(ang) * 0.105,
        wTop + 0.175 - (v % 3) * 0.032,
        -33.0 + Math.sin(ang) * 0.105,
      ],
      [0.036, 0.018, 0.03],
      v % 2 === 0 ? '#346638' : '#4a7f46',
      [0.35, ang, 0.2]
    );
  }
  // West locker bank top: twin brimmed hard hats (yellow & white), folded hi-vis vest & labeled PPE crates
  for (const [hz, col] of [
    [-33.85, '#e8c436'],
    [-34.32, '#f2efe6'],
  ] as const) {
    const hx2 = L.westBank.minX + 0.24;
    b.dome('satin', [hx2, wTop + 0.005, hz], 0.12, col);
    b.cylinder('satin', [hx2, wTop, hz], 0.145, 0.148, 0.014, col, 16);
    b.rbox('satin', [hx2 + 0.1, wTop + 0.01, hz], [0.08, 0.014, 0.14], col, 0.005, 1);
    b.rbox('satin', [hx2, wTop + 0.122, hz], [0.19, 0.02, 0.03], col, 0.006, 1);
  }
  // Folded orange hi-vis vest resting neatly beside the white hard hat
  b.rspan(
    'fabric',
    [L.westBank.minX + 0.08, wTop, -34.76],
    [L.westBank.maxX - 0.06, wTop + 0.056, -34.48],
    '#ec7a2a',
    0.012,
    1
  );
  b.span(
    'satin',
    [L.westBank.minX + 0.078, wTop + 0.048, -34.68],
    [L.westBank.maxX - 0.056, wTop + 0.059, -34.56],
    '#d6dce0'
  );
  // Stacked industrial PPE storage crates with recessed grab handles & front inventory labels
  b.rspan(
    'satin',
    [L.westBank.minX + 0.06, wTop, -35.38],
    [L.westBank.maxX - 0.06, wTop + 0.22, -34.86],
    '#315d7a',
    0.012,
    1
  );
  b.span(
    'satin',
    [L.westBank.maxX - 0.064, wTop + 0.145, -35.2],
    [L.westBank.maxX - 0.054, wTop + 0.185, -35.04],
    '#1b2a34'
  );
  b.span(
    'paint',
    [L.westBank.maxX - 0.062, wTop + 0.05, -35.24],
    [L.westBank.maxX - 0.055, wTop + 0.12, -35.0],
    '#f2ede2'
  );
  b.rspan(
    'satin',
    [L.westBank.minX + 0.08, wTop + 0.22, -35.34],
    [L.westBank.maxX - 0.08, wTop + 0.38, -34.92],
    '#c9882c',
    0.01,
    1
  );
  b.span(
    'satin',
    [L.westBank.maxX - 0.084, wTop + 0.315, -35.2],
    [L.westBank.maxX - 0.074, wTop + 0.35, -35.06],
    '#5e3b14'
  );
  b.span(
    'paint',
    [L.westBank.maxX - 0.082, wTop + 0.25, -35.22],
    [L.westBank.maxX - 0.075, wTop + 0.3, -35.04],
    '#f2ede2'
  );
  // South locker bank top: ear defenders, strapped holdall, brimmed teal hard hat, lunchbox, capped thermos & faceted plant
  const sMidZ = (L.southBank.minZ + L.southBank.maxZ) / 2;
  // Industrial yellow & charcoal ear-defenders resting on the west end of southBank top
  for (const exOff of [-0.075, 0.075] as const) {
    b.rbox(
      'satin',
      [-24.58 + exOff, wTop + 0.048, sMidZ],
      [0.042, 0.088, 0.072],
      '#e2b62c',
      0.014,
      1
    );
    b.rbox(
      'fabric',
      [-24.58 + exOff * 0.72, wTop + 0.048, sMidZ],
      [0.018, 0.078, 0.062],
      '#22282c',
      0.006,
      1
    );
  }
  b.torus(
    'satin',
    [-24.58, wTop + 0.075, sMidZ],
    0.078,
    0.011,
    Math.PI,
    '#262d32',
    [0, 0, 0],
    6,
    12
  );
  b.rspan(
    'fabric',
    [-24.32, wTop, sMidZ - 0.15],
    [-23.82, wTop + 0.24, sMidZ + 0.15],
    '#3d5848',
    0.036,
    2
  );
  for (const sx of [-24.2, -23.94] as const) {
    b.span(
      'fabric',
      [sx - 0.016, wTop + 0.004, sMidZ - 0.154],
      [sx + 0.016, wTop + 0.244, sMidZ + 0.154],
      '#203028'
    );
  }
  b.rspan(
    'fabric',
    [-24.2, wTop + 0.23, sMidZ - 0.08],
    [-23.94, wTop + 0.28, sMidZ + 0.08],
    '#24362c',
    0.01,
    1
  );
  b.dome('satin', [-23.45, wTop + 0.005, sMidZ], 0.12, '#2d7a78');
  b.cylinder('satin', [-23.45, wTop, sMidZ], 0.145, 0.148, 0.014, '#2d7a78', 16);
  b.rbox('satin', [-23.45, wTop + 0.01, sMidZ + 0.1], [0.14, 0.014, 0.08], '#2d7a78', 0.005, 1);
  b.rbox('satin', [-23.45, wTop + 0.122, sMidZ], [0.03, 0.02, 0.19], '#2d7a78', 0.006, 1);
  b.rspan(
    'satin',
    [-23.1, wTop, sMidZ - 0.12],
    [-22.74, wTop + 0.16, sMidZ + 0.12],
    '#b84232',
    0.014,
    1
  );
  b.rspan(
    'satin',
    [-23.11, wTop + 0.138, sMidZ - 0.126],
    [-22.73, wTop + 0.172, sMidZ + 0.126],
    '#ede8dc',
    0.008,
    1
  );
  b.rspan(
    'satin',
    [-22.98, wTop + 0.172, sMidZ - 0.022],
    [-22.86, wTop + 0.205, sMidZ + 0.022],
    '#2b3135',
    0.006,
    1
  );
  b.cylinder('metal', [-22.6, wTop, sMidZ + 0.02], 0.04, 0.04, 0.19, '#bcc4c8', 12);
  b.cylinder('satin', [-22.6, wTop + 0.19, sMidZ + 0.02], 0.042, 0.042, 0.05, '#263034', 12);
  plant(b, [-22.15, wTop, sMidZ], 0.44, 5);
  for (let v = 0; v < 6; v += 1) {
    const ang = (v / 6) * Math.PI * 2 + 0.7;
    b.dodeca(
      'foliage',
      [
        -22.15 + Math.cos(ang) * 0.095,
        wTop + 0.16 - (v % 3) * 0.028,
        sMidZ + Math.sin(ang) * 0.095,
      ],
      [0.034, 0.018, 0.028],
      v % 2 === 0 ? '#346638' : '#4a7f46',
      [0.35, ang, 0.2]
    );
  }
  // Strictly Z-separated brushed-steel wall clock & flanking framed safety/rota prints on south wall above southBank
  const lMinZ = L.interior.minZ;
  if (CLOCKS_RUN) drawRoomClock(b.shape.bind(b), 'lockers');
  else {
    // ART A18: the stopped clock goes when A18 is on for good.
    const lClkX = -23.35;
    const lClkY = 2.28;
    b.cylinder('metal', [lClkX, lClkY, lMinZ + 0.002], 0.145, 0.145, 0.024, '#98a2a8', 20, 'z');
    b.cylinder('satin', [lClkX, lClkY, lMinZ + 0.027], 0.126, 0.126, 0.005, '#f6f4ec', 20, 'z');
    for (let h = 0; h < 12; h += 1) {
      const ang = (h / 12) * Math.PI * 2;
      const isQ = h % 3 === 0;
      b.span(
        'satin',
        [
          lClkX + Math.sin(ang) * 0.102 - (isQ ? 0.009 : 0.005),
          lClkY + Math.cos(ang) * 0.102 - (isQ ? 0.009 : 0.005),
          lMinZ + 0.033,
        ],
        [
          lClkX + Math.sin(ang) * 0.102 + (isQ ? 0.009 : 0.005),
          lClkY + Math.cos(ang) * 0.102 + (isQ ? 0.009 : 0.005),
          lMinZ + 0.036,
        ],
        isQ ? '#1c2428' : '#707b82'
      );
    }
    b.box(
      'satin',
      [lClkX + 0.024, lClkY + 0.028, lMinZ + 0.039],
      [0.008, 0.072, 0.004],
      '#1c2428',
      0,
      0,
      -0.58
    );
    b.box(
      'satin',
      [lClkX - 0.032, lClkY + 0.012, lMinZ + 0.041],
      [0.086, 0.007, 0.004],
      '#2c5a6e',
      0,
      0,
      -0.22
    );
    b.cylinder('metal', [lClkX, lClkY, lMinZ + 0.042], 0.01, 0.01, 0.006, '#7a848a', 10, 'z');
  }
  framedPrint(b, [-24.22, 2.42, lMinZ], '+z', 0.34, 0.48, 'firstAidPoster', '#31424c');
  framedPrint(b, [-22.52, 2.38, lMinZ], '+z', 0.48, 0.32, 'rota', '#31424c');
  // Wall-mounted steel PPE Dispenser Station (earplugs & safety glasses/masks) above the hamper bin, below the high window sill
  b.rspan(
    'metal',
    [-21.74, 1.0, lMinZ + 0.004],
    [-20.88, 1.58, lMinZ + 0.022],
    '#9ea7ac',
    0.006,
    1
  );
  b.span('satin', [-21.72, 1.48, lMinZ + 0.022], [-20.9, 1.565, lMinZ + 0.028], '#1f4f86');
  b.span('paint', [-21.62, 1.512, lMinZ + 0.028], [-21.0, 1.535, lMinZ + 0.032], '#f2f5f8');
  // Left dispenser: hollow white-framed clear-front foam earplug hopper with vibrant orange/yellow fill & dispensing chute
  b.span('satin', [-21.68, 1.06, lMinZ + 0.022], [-21.34, 1.44, lMinZ + 0.036], '#eceae3');
  b.span('satin', [-21.68, 1.06, lMinZ + 0.036], [-21.652, 1.44, lMinZ + 0.14], '#eceae3');
  b.span('satin', [-21.368, 1.06, lMinZ + 0.036], [-21.34, 1.44, lMinZ + 0.14], '#eceae3');
  b.span('satin', [-21.68, 1.412, lMinZ + 0.036], [-21.34, 1.44, lMinZ + 0.14], '#eceae3');
  b.span('satin', [-21.68, 1.06, lMinZ + 0.036], [-21.34, 1.12, lMinZ + 0.14], '#eceae3');
  b.span('satin', [-21.65, 1.122, lMinZ + 0.036], [-21.37, 1.41, lMinZ + 0.044], '#2c363c');
  b.rspan(
    'fabric',
    [-21.64, 1.13, lMinZ + 0.046],
    [-21.38, 1.32, lMinZ + 0.124],
    '#eb7d2b',
    0.014,
    1
  );
  b.dodeca('fabric', [-21.56, 1.325, lMinZ + 0.088], [0.05, 0.024, 0.028], '#e8c436');
  b.dodeca('fabric', [-21.46, 1.315, lMinZ + 0.088], [0.048, 0.022, 0.028], '#ec7a2a');
  b.span('glass', [-21.652, 1.12, lMinZ + 0.134], [-21.368, 1.412, lMinZ + 0.142], '#ffffff');
  b.rspan(
    'satin',
    [-21.66, 1.055, lMinZ + 0.125],
    [-21.36, 1.118, lMinZ + 0.168],
    '#313b42',
    0.005,
    1
  );
  // Right dispenser: hollow white-framed clear-front safety glasses & dust mask box with pale-blue mask stack & bottom chute
  b.span('satin', [-21.28, 1.06, lMinZ + 0.022], [-20.94, 1.44, lMinZ + 0.036], '#eceae3');
  b.span('satin', [-21.28, 1.06, lMinZ + 0.036], [-21.252, 1.44, lMinZ + 0.14], '#eceae3');
  b.span('satin', [-20.968, 1.06, lMinZ + 0.036], [-20.94, 1.44, lMinZ + 0.14], '#eceae3');
  b.span('satin', [-21.28, 1.412, lMinZ + 0.036], [-20.94, 1.44, lMinZ + 0.14], '#eceae3');
  b.span('satin', [-21.28, 1.06, lMinZ + 0.036], [-20.94, 1.12, lMinZ + 0.14], '#eceae3');
  b.span('satin', [-21.25, 1.122, lMinZ + 0.036], [-20.97, 1.41, lMinZ + 0.044], '#2c363c');
  for (let ms = 0; ms < 4; ms += 1) {
    b.rspan(
      'fabric',
      [-21.23, 1.135 + ms * 0.046, lMinZ + 0.048],
      [-20.99, 1.17, lMinZ + 0.122],
      ms % 2 === 0 ? '#a9cde0' : '#d8e9f2',
      0.006,
      1
    );
  }
  b.span('glass', [-21.252, 1.12, lMinZ + 0.134], [-20.968, 1.412, lMinZ + 0.142], '#ffffff');
  b.rspan(
    'satin',
    [-21.26, 1.055, lMinZ + 0.125],
    [-20.96, 1.118, lMinZ + 0.168],
    '#313b42',
    0.005,
    1
  );
  // Framed PPE Safety Notice & Shift Roster Board on west wall above westBank (`x = L.interior.minX`)
  const lMinX = L.interior.minX;
  b.rspan('oak', [lMinX, 2.04, -34.55], [lMinX + 0.032, 2.52, -33.45], '#6b4d32', 0.006, 1);
  b.span('satin', [lMinX + 0.03, 2.08, -34.5], [lMinX + 0.038, 2.48, -33.5], '#c7a474');
  // Pinned safety notice sheets with crisp text-rule lines & colorful pushpins strictly stepped along +X
  // ART finRooms: the ruled sheets go when finRooms is on for good.
  if (LIVED_IN) pinUp(b, [lMinX + 0.038, 2.28, -34], Math.PI / 2, LOCKER_BOARD);
  else {
    b.span('paint', [lMinX + 0.038, 2.15, -34.44], [lMinX + 0.044, 2.45, -34.14], '#f6f5ef');
    b.span('satin', [lMinX + 0.044, 2.39, -34.42], [lMinX + 0.048, 2.435, -34.16], '#267d4a');
    for (let rl = 0; rl < 4; rl += 1) {
      b.span(
        'paint',
        [lMinX + 0.044, 2.34 - rl * 0.044, -34.41],
        [lMinX + 0.047, 2.354 - rl * 0.044, -34.19 - (rl % 2) * 0.04],
        '#6a7075'
      );
    }
    b.cylinder('satin', [lMinX + 0.048, 2.435, -34.29], 0.011, 0.011, 0.008, '#c83c32', 8, 'x');
    b.span('paint', [lMinX + 0.038, 2.12, -34.08], [lMinX + 0.044, 2.43, -33.8], '#f8f2cf');
    b.span('satin', [lMinX + 0.044, 2.37, -34.06], [lMinX + 0.048, 2.415, -33.82], '#d99a26');
    for (let rl = 0; rl < 5; rl += 1) {
      b.span(
        'paint',
        [lMinX + 0.044, 2.33 - rl * 0.04, -34.05],
        [lMinX + 0.047, 2.342 - rl * 0.04, -33.83],
        '#847f72'
      );
    }
    b.cylinder('satin', [lMinX + 0.048, 2.415, -33.94], 0.011, 0.011, 0.008, '#2a6bb0', 8, 'x');
    b.span('paint', [lMinX + 0.038, 2.16, -33.75], [lMinX + 0.044, 2.41, -33.54], '#edf3f6');
    b.span('satin', [lMinX + 0.044, 2.355, -33.73], [lMinX + 0.048, 2.395, -33.56], '#2f5d8a');
    for (let rl = 0; rl < 3; rl += 1) {
      b.span(
        'paint',
        [lMinX + 0.044, 2.305 - rl * 0.044, -33.72],
        [lMinX + 0.047, 2.319 - rl * 0.044, -33.58],
        '#6e7b84'
      );
    }
    b.cylinder('satin', [lMinX + 0.048, 2.395, -33.645], 0.011, 0.011, 0.008, '#2d8a4e', 8, 'x');
  }
  // Compact 2-tier steel corner utility caddy filling the recess between westBank (-35.60) and southBank (-36.06)
  for (const [cx, cz] of [
    [-24.87, -36.01],
    [-24.51, -36.01],
    [-24.87, -35.65],
    [-24.51, -35.65],
  ] as const) {
    b.span('satin', [cx - 0.014, F, cz - 0.014], [cx + 0.014, 0.9, cz + 0.014], '#2c353a');
  }
  for (const sy of [0.24, 0.6] as const) {
    b.rspan('oak', [-24.88, sy, -36.02], [-24.5, sy + 0.026, -35.64], C.oak, 0.005, 1);
  }
  // Coiled yellow safety lanyard resting on the lower corner shelf + galvanized broom/umbrella cylinder on upper shelf
  b.torus(
    'satin',
    [-24.69, 0.285, -35.83],
    0.095,
    0.016,
    Math.PI * 2,
    '#e2b62c',
    [Math.PI / 2, 0, 0],
    6,
    14
  );
  b.torus(
    'satin',
    [-24.69, 0.312, -35.83],
    0.088,
    0.014,
    Math.PI * 2,
    '#d4a322',
    [Math.PI / 2, 0, 0],
    6,
    14
  );
  b.cylinder('metal', [-24.69, 0.626, -35.83], 0.115, 0.105, 0.36, '#8d969b', 14);
  b.cylinder('satin', [-24.69, 0.98, -35.83], 0.104, 0.104, 0.01, '#262d32', 12);
  // Long oak broom handle seated inside the stand with bristle head mounted cleanly on top
  b.cylinder('oak', [-24.7, 0.68, -35.84], 0.014, 0.014, 0.86, '#b88a56', 8);
  b.rbox('oak', [-24.7, 1.545, -35.84], [0.16, 0.036, 0.048], '#9a6d3f', 0.006, 1, 0.55);
  b.rbox('fabric', [-24.7, 1.595, -35.84], [0.17, 0.068, 0.052], '#4d4136', 0.008, 1, 0.55);
  // Slatted anti-fatigue rubber duckboard changing mat with safety-yellow bevel frame & raised drainage ribs
  b.rspan('satin', [-24.08, F, -35.58], [-22.42, F + 0.012, -33.92], '#dca424', 0.004, 1);
  b.span('fabric', [-24.02, F + 0.01, -35.52], [-22.48, F + 0.015, -33.98], '#1c2125');
  for (let sl = 0; sl < 11; sl += 1) {
    const sz = -35.48 + sl * 0.138;
    b.rspan(
      'fabric',
      [-23.98, F + 0.015, sz],
      [-22.52, F + 0.023, sz + 0.098],
      '#353e44',
      0.003,
      1
    );
  }
  for (const cx of [-23.76, -23.25, -22.74] as const) {
    b.span('fabric', [cx - 0.025, F + 0.014, -35.5], [cx + 0.025, F + 0.018, -34.0], '#272e33');
  }
  // Dark-steel soiled-overalls laundry hamper bin tucked beside east end of southBank (`[-21.48, F, minZ + 0.24]`)
  b.rspan('satin', [-21.68, F, lMinZ + 0.04], [-21.26, 0.78, lMinZ + 0.44], '#3d4a52', 0.014, 2);
  b.rspan('satin', [-21.7, 0.78, lMinZ + 0.03], [-21.24, 0.86, lMinZ + 0.46], '#283238', 0.01, 1);
  b.span('satin', [-21.6, 0.62, lMinZ + 0.44], [-21.34, 0.72, lMinZ + 0.452], '#e2a922');
  // Hollow galvanized steel drip-lip boot-tray rack with ribbed rubber grate, 3 pairs of mud-rimmed work boots & boot brush
  b.span('metal', [-23.92, F, -36.03], [-22.56, F + 0.01, -35.64], '#8b9499');
  b.span('metal', [-23.92, F + 0.008, -36.03], [-22.56, F + 0.034, -36.008], '#98a1a6');
  b.span('metal', [-23.92, F + 0.008, -35.662], [-22.56, F + 0.034, -35.64], '#98a1a6');
  b.span('metal', [-23.92, F + 0.008, -36.008], [-23.898, F + 0.034, -35.662], '#98a1a6');
  b.span('metal', [-22.582, F + 0.008, -36.008], [-22.56, F + 0.034, -35.662], '#98a1a6');
  b.span('fabric', [-23.896, F + 0.01, -36.006], [-22.584, F + 0.016, -35.664], '#22282c');
  for (let gr = 0; gr < 5; gr += 1) {
    const gz = -35.98 + gr * 0.068;
    b.span('fabric', [-23.88, F + 0.016, gz], [-22.6, F + 0.022, gz + 0.022], '#374046');
  }
  const bootY = F + 0.022;
  for (const [cx, upperCol, shaftH, soleRim, collarCol] of [
    [-23.66, '#4a3525', 0.165, '#3b2e22', '#7a5b40'],
    [-23.25, '#2b3e33', 0.265, '#d4a22a', '#23332a'],
    [-22.86, '#966d42', 0.155, '#3a2d22', '#4c3828'],
  ] as const) {
    for (const dx of [-0.072, 0.072] as const) {
      const bx = cx + dx;
      b.rspan(
        'fabric',
        [bx - 0.05, bootY, -35.95],
        [bx + 0.05, bootY + 0.028, -35.69],
        '#1c1b1a',
        0.008,
        1
      );
      b.span(
        'fabric',
        [bx - 0.051, bootY + 0.022, -35.945],
        [bx + 0.051, bootY + 0.036, -35.695],
        soleRim
      );
      b.rspan(
        'satin',
        [bx - 0.046, bootY + 0.032, -35.93],
        [bx + 0.046, bootY + 0.116, -35.71],
        upperCol,
        0.022,
        2
      );
      b.cylinder('satin', [bx, bootY + 0.104, -35.87], 0.045, 0.049, shaftH, upperCol, 14);
      b.torus(
        'fabric',
        [bx, bootY + 0.104 + shaftH, -35.87],
        0.044,
        0.011,
        Math.PI * 2,
        collarCol,
        [Math.PI / 2, 0, 0],
        6,
        12
      );
    }
  }
  // Wooden boot-scraper brush resting in the east corner of the drip tray
  b.rspan('oak', [-22.7, bootY, -35.82], [-22.61, bootY + 0.026, -35.7], '#a87d4b', 0.005, 1);
  b.span('fabric', [-22.695, bootY + 0.026, -35.815], [-22.615, bootY + 0.052, -35.705], '#2e2a26');
  // Wave CY locker-room micro-craft (strictly dielectric, zero 'metal' keys):
  // 1. Brushed-brass & mill-teal locker-bank header plaques ("BAY A" on westBank, "BAY B" on southBank)
  // mounted flush on each bank's upper frieze front lip (clear of hard hats, plants & crates).
  const drawBayPlaque = (at: V3, yaw: number, isBayB: boolean) => {
    b.local(at, yaw, (l) => {
      // Brass backing plate (faces +z in local frame) + 4 corner brass pins
      l.rbox('satin', [0, 0, 0.008], [0.56, 0.094, 0.016], '#b89448', 0.004, 1);
      // Mill-teal enameled plaque face 3 mm proud of backing
      l.box('satin', [0, 0, 0.019], [0.52, 0.072, 0.006], '#224d4a');
      for (const sx of [-0.242, 0.242] as const) {
        for (const sy of [-0.028, 0.028] as const) {
          l.cylinder('satin', [sx, sy, 0.022], 0.0055, 0.0055, 0.005, '#d6b666', 8, 'z');
        }
      }
      // Subtle flanking horizontal brass-cream accent rules
      for (const sx of [-0.195, 0.195] as const) {
        l.box('satin', [sx, 0, 0.024], [0.058, 0.006, 0.004], '#d6b666');
      }
      // Geometric cream-brass block lettering ("BAY A" / "BAY B") at z = 0.024 (3 mm proud of teal face)
      const col = '#f4ead0';
      const pz = 0.0245;
      const stroke = (cx: number, cy: number, w: number, h: number) =>
        l.box('satin', [cx, cy, pz], [w, h, 0.004], col);
      // B (x ~ -0.125)
      stroke(-0.14, 0, 0.007, 0.042);
      stroke(-0.125, 0.0175, 0.026, 0.007);
      stroke(-0.125, 0, 0.024, 0.006);
      stroke(-0.125, -0.0175, 0.026, 0.007);
      stroke(-0.114, 0.009, 0.007, 0.015);
      stroke(-0.114, -0.009, 0.007, 0.015);
      // A (x ~ -0.072)
      stroke(-0.085, 0, 0.007, 0.042);
      stroke(-0.059, 0, 0.007, 0.042);
      stroke(-0.072, 0.0175, 0.026, 0.007);
      stroke(-0.072, -0.002, 0.024, 0.006);
      // Y (x ~ -0.020)
      stroke(-0.02, -0.01, 0.007, 0.022);
      stroke(-0.031, 0.01, 0.007, 0.022);
      stroke(-0.009, 0.01, 0.007, 0.022);
      stroke(-0.02, 0.001, 0.022, 0.006);
      // Final Bay Letter: A or B (x ~ +0.068)
      if (!isBayB) {
        stroke(0.052, 0, 0.008, 0.044);
        stroke(0.084, 0, 0.008, 0.044);
        stroke(0.068, 0.018, 0.032, 0.008);
        stroke(0.068, -0.002, 0.028, 0.007);
      } else {
        stroke(0.052, 0, 0.008, 0.044);
        stroke(0.068, 0.018, 0.03, 0.008);
        stroke(0.068, 0, 0.028, 0.007);
        stroke(0.068, -0.018, 0.03, 0.008);
        stroke(0.082, 0.009, 0.008, 0.016);
        stroke(0.082, -0.009, 0.008, 0.016);
      }
      // Subtle bay-number indicator pip bar to the right
      l.box('satin', [0.125, 0.007, pz], [0.026, 0.005, 0.004], '#d6b666');
      l.box('satin', [0.125, -0.007, pz], [0.026, 0.005, 0.004], '#d6b666');
    });
  };
  drawBayPlaque([L.westBank.maxX, 1.896, -34.08], Math.PI / 2, false);
  drawBayPlaque([-23.39, 1.896, L.southBank.maxZ], 0, true);
  // 2. Framed tall mill-teal changing-room mirror mounted flush on the open south wall right of PPE dispenser
  // (x in [-20.72, -20.16], y in [0.46, 1.60], strictly below clerestory window sill 1.67 & clearing dado rail).
  for (const sy of [0.54, 1.48] as const) {
    b.span('oak', [-20.68, sy, lMinZ], [-20.2, sy + 0.04, lMinZ + 0.024], '#5c422c');
  }
  b.rspan(
    'satin',
    [-20.72, 0.46, lMinZ + 0.022],
    [-20.16, 1.6, lMinZ + 0.054],
    '#265855',
    0.008,
    1
  );
  b.span('satin', [-20.665, 0.515, lMinZ + 0.054], [-20.215, 1.545, lMinZ + 0.058], '#b89448');
  b.span(MIRROR, [-20.65, 0.53, lMinZ + 0.058], [-20.23, 1.53, lMinZ + 0.062], '#b8cad2');
  // Subtle diagonal pale reflection highlight bands on the mirror face (+3 mm proud)
  // ART finRooms: these go when finRooms is on for good.
  if (!LIVED_IN) {
    b.box('paint', [-20.49, 1.24, lMinZ + 0.065], [0.22, 0.028, 0.003], '#d8e6ec', 0, 0, 0.62);
    b.box('paint', [-20.38, 0.88, lMinZ + 0.065], [0.26, 0.018, 0.003], '#d0e0e7', 0, 0, 0.62);
  }
  // Slim oak bottom vanity lip beneath the mirror frame
  b.rspan('oak', [-20.73, 0.432, lMinZ], [-20.15, 0.46, lMinZ + 0.095], C.oak, 0.005, 1);
  // 3. Slatted oak & canvas work-coverall laundry hamper seated neatly beside the dark-blue PPE bin
  // (x in [-21.18, -20.74], z in [-36.47, -36.07], y in [F, F + 0.66], clear of dispenser, door & aisle).
  const hmX0 = -21.18;
  const hmX1 = -20.74;
  const hmZ0 = lMinZ + 0.04;
  const hmZ1 = lMinZ + 0.44;
  const hmTop = F + 0.64;
  for (const hx of [hmX0 + 0.018, hmX1 - 0.018] as const) {
    for (const hz of [hmZ0 + 0.018, hmZ1 - 0.018] as const) {
      b.rspan(
        'oak',
        [hx - 0.018, F, hz - 0.018],
        [hx + 0.018, hmTop, hz + 0.018],
        '#7d5632',
        0.004,
        1
      );
    }
  }
  // Top & bottom oak frame rails
  for (const ry of [F + 0.04, hmTop - 0.045] as const) {
    b.span('oak', [hmX0, ry, hmZ1 - 0.028], [hmX1, ry + 0.036, hmZ1], '#8c623b');
    b.span('oak', [hmX0, ry, hmZ0], [hmX1, ry + 0.036, hmZ0 + 0.028], '#8c623b');
    b.span('oak', [hmX0, ry, hmZ0], [hmX0 + 0.028, ry + 0.036, hmZ1], '#8c623b');
    b.span('oak', [hmX1 - 0.028, ry, hmZ0], [hmX1, ry + 0.036, hmZ1], '#8c623b');
  }
  // Vertical warm-oak slats along front (+z) and exposed sides
  for (let sl = 0; sl < 5; sl += 1) {
    const sx = hmX0 + 0.056 + sl * 0.082;
    b.rspan(
      'oak',
      [sx - 0.022, F + 0.06, hmZ1 - 0.024],
      [sx + 0.022, hmTop - 0.03, hmZ1 - 0.002],
      C.oak,
      0.003,
      1
    );
    const sz = hmZ0 + 0.056 + sl * 0.072;
    b.rspan(
      'oak',
      [hmX1 - 0.024, F + 0.06, sz - 0.02],
      [hmX1 - 0.002, hmTop - 0.03, sz + 0.02],
      C.oak,
      0.003,
      1
    );
    b.rspan(
      'oak',
      [hmX0 + 0.002, F + 0.06, sz - 0.02],
      [hmX0 + 0.024, hmTop - 0.03, sz + 0.02],
      C.oak,
      0.003,
      1
    );
  }
  // Removable natural canvas liner bag tucked inside with folded cuff over the rim & peeking work coveralls
  b.rspan(
    'fabric',
    [hmX0 + 0.034, F + 0.04, hmZ0 + 0.034],
    [hmX1 - 0.034, hmTop - 0.02, hmZ1 - 0.034],
    '#e4dac6',
    0.016,
    1
  );
  b.rspan(
    'fabric',
    [hmX0 - 0.008, hmTop - 0.025, hmZ0 - 0.008],
    [hmX1 + 0.008, hmTop + 0.028, hmZ1 + 0.008],
    '#dfd4bd',
    0.012,
    1
  );
  b.rspan(
    'fabric',
    [hmX0 + 0.05, hmTop - 0.02, hmZ0 + 0.05],
    [hmX1 - 0.05, hmTop + 0.016, hmZ1 - 0.05],
    '#343c44',
    0.008,
    1
  );
  b.rbox(
    'fabric',
    [(hmX0 + hmX1) / 2 - 0.06, hmTop + 0.038, (hmZ0 + hmZ1) / 2],
    [0.22, 0.065, 0.24],
    '#2b3e58',
    0.022,
    2,
    0.18
  );
  b.rbox(
    'fabric',
    [(hmX0 + hmX1) / 2 + 0.07, hmTop + 0.046, (hmZ0 + hmZ1) / 2 + 0.02],
    [0.18, 0.052, 0.2],
    '#e2c238',
    0.018,
    2,
    -0.25
  );
  // Mill-teal stencil label plaque mounted cleanly on the front oak slats below the canvas cuff
  b.span(
    'satin',
    [(hmX0 + hmX1) / 2 - 0.085, hmTop - 0.145, hmZ1 + 0.002],
    [(hmX0 + hmX1) / 2 + 0.085, hmTop - 0.085, hmZ1 + 0.008],
    '#265855'
  );
  b.span(
    'paint',
    [(hmX0 + hmX1) / 2 - 0.06, hmTop - 0.123, hmZ1 + 0.008],
    [(hmX0 + hmX1) / 2 + 0.06, hmTop - 0.107, hmZ1 + 0.012],
    '#f2ece0'
  );
  // 4. Wall-mounted safety-goggles & ear-defender peg rack on the bare left dado wall (x = lMinX, z in [-32.46, -31.82])
  // cleanly beside westBank and above the brown safety-boot & dado line (clear of vests & shelf).
  b.rspan('oak', [lMinX, 1.52, -32.46], [lMinX + 0.024, 1.62, -31.82], C.oak, 0.005, 1);
  b.span('satin', [lMinX + 0.024, 1.592, -32.44], [lMinX + 0.028, 1.612, -31.84], '#265855');
  b.rspan('oak', [lMinX, 1.62, -32.46], [lMinX + 0.11, 1.644, -31.82], C.oak, 0.005, 1);
  // Lens-wipe dispenser box & amber ear-plug jar resting neatly on the upper peg-rack ledge
  b.rspan(
    'satin',
    [lMinX + 0.016, 1.644, -32.36],
    [lMinX + 0.095, 1.72, -32.16],
    '#f2efe6',
    0.006,
    1
  );
  b.span('satin', [lMinX + 0.092, 1.662, -32.33], [lMinX + 0.099, 1.702, -32.19], '#265855');
  b.cylinder('glass', [lMinX + 0.056, 1.644, -31.98], 0.036, 0.036, 0.096, '#e2b85c', 12);
  b.cylinder('satin', [lMinX + 0.056, 1.74, -31.98], 0.039, 0.039, 0.018, '#28333a', 12);
  for (const [pz, idx] of [
    [-32.38, 0],
    [-32.22, 1],
    [-32.06, 2],
    [-31.9, 3],
  ] as const) {
    b.cylinder('satin', [lMinX + 0.024, 1.565, pz], 0.009, 0.009, 0.044, '#b8c0c6', 8, 'x');
    b.cylinder('satin', [lMinX + 0.066, 1.565, pz], 0.014, 0.014, 0.01, '#c8d0d5', 8, 'x');
    if (idx < 2) {
      // Hanging safety goggles: dark elastic strap + teal/charcoal goggle body + clear visor lens
      const gCol = idx === 0 ? '#2b6a68' : '#354552';
      b.torus(
        'fabric',
        [lMinX + 0.046, 1.515, pz],
        0.048,
        0.006,
        Math.PI * 1.15,
        '#242a30',
        [0, Math.PI / 2, -0.25],
        6,
        12
      );
      b.rspan(
        'satin',
        [lMinX + 0.034, 1.4, pz - 0.062],
        [lMinX + 0.072, 1.468, pz + 0.062],
        gCol,
        0.014,
        2
      );
      b.rspan(
        'glass',
        [lMinX + 0.068, 1.412, pz - 0.052],
        [lMinX + 0.082, 1.458, pz + 0.052],
        '#dceef4',
        0.006,
        1
      );
    } else {
      // Hanging industrial ear defenders: curved charcoal headband + plump yellow/crimson ear cups
      const cupCol = idx === 2 ? '#e2b62c' : '#c23e32';
      b.torus(
        'satin',
        [lMinX + 0.052, 1.485, pz],
        0.068,
        0.009,
        Math.PI,
        '#262e34',
        [0, Math.PI / 2, 0],
        6,
        12
      );
      for (const dz of [-0.058, 0.058] as const) {
        b.rbox('satin', [lMinX + 0.056, 1.41, pz + dz], [0.052, 0.084, 0.042], cupCol, 0.014, 1);
        b.rbox(
          'fabric',
          [lMinX + 0.056, 1.41, pz + dz * 0.72],
          [0.046, 0.074, 0.018],
          '#22282d',
          0.006,
          1
        );
      }
    }
  }
  b.layer = 'shell';
  panelLight(b, -22.9, -34.0, 1.2, 0.25);
  panelLight(b, -19.6, -34.0, 1.2, 0.25);
}

function buildToilets(b: FacilityBuilder) {
  b.glow = 1;
  const T = TOILETS;
  const i = T.interior;
  const F = FACILITY_FLOOR_TOP;
  const panel = '#b4cfdc';
  b.layer = 'fittings';
  const xs = T.cubicleXs;
  const front = T.cubicleFrontZ;
  for (let k = 0; k < 3; k++) {
    const x0 = xs[k];
    const x1 = xs[k + 1];
    const xc = (x0 + x1) / 2;
    // Side panel on the east of each cubicle, raised 150 mm off the floor.
    b.span('satin', [x1 - 0.015, 0.15, i.minZ], [x1 + 0.015, 2.0, front], panel);
    // Stainless wall-mounting L-brackets tying each partition panel into the tiled south wall
    for (const by of [0.42, 1.08, 1.74]) {
      b.span(
        'metal',
        [x1 - 0.04, by - 0.025, i.minZ],
        [x1 + 0.04, by + 0.025, i.minZ + 0.045],
        '#c7ccce'
      );
    }
    // Front pilasters and an inward-standing door, ajar, with 3 stainless barrel hinges & indicator lock.
    b.span(
      'satin',
      [x0 + (k === 0 ? 0.0 : 0.015), 0.15, front - 0.015],
      [x0 + 0.18, 2.0, front + 0.015],
      panel
    );
    b.span('satin', [x1 - 0.14, 0.15, front - 0.015], [x1 - 0.015, 2.0, front + 0.015], panel);
    for (const hy of [0.38, 1.05, 1.72]) {
      b.cylinder('metal', [x0 + 0.18, hy, front], 0.012, 0.012, 0.075, '#cfd5d8', 10);
    }
    b.local([x0 + 0.18, 0, front], 1.2, (l) => {
      l.span('satin', [0, 0.15, -0.012], [0.66, 1.98, 0.012], panel);
      // Circular stainless occupancy-indicator rose, green vacant window, and curved pull handle
      l.cylinder('metal', [0.59, 1.06, 0.012], 0.028, 0.028, 0.014, '#cfd5d8', 14, 'z');
      l.cylinder('satin', [0.59, 1.06, 0.024], 0.014, 0.014, 0.005, '#2f9e55', 12, 'z');
      l.cylinder('metal', [0.59, 0.94, 0.012], 0.014, 0.014, 0.024, '#cfd5d8', 10, 'z');
      l.rspan('metal', [0.578, 0.87, 0.028], [0.602, 0.99, 0.044], '#dfe3e5', 0.005, 1);
    });
    for (const x of [x0 + 0.1, x1 - 0.08]) {
      b.cylinder('metal', [x, F, front], 0.036, 0.038, 0.018, '#b8c0c4', 12);
      b.cylinder('metal', [x, F + 0.018, front], 0.018, 0.018, 0.132, '#cfd5d8', 12);
    }
    // Sculpted porcelain pan, rounded cistern with stepped lid & chrome dual-flush button.
    b.rspan(
      'satin',
      [xc - 0.2, 0.42, i.minZ],
      [xc + 0.2, 0.79, i.minZ + 0.165],
      C.porcelain,
      0.02,
      2
    );
    b.rspan(
      'satin',
      [xc - 0.212, 0.785, i.minZ],
      [xc + 0.212, 0.818, i.minZ + 0.175],
      '#faf9f5',
      0.01,
      2
    );
    b.cylinder('metal', [xc, 0.818, i.minZ + 0.09], 0.026, 0.028, 0.01, '#cfd5d8', 14);
    b.rspan(
      'satin',
      [xc - 0.155, F, i.minZ + 0.16],
      [xc + 0.155, 0.38, i.minZ + 0.42],
      C.porcelain,
      0.022,
      2
    );
    b.cylinder('satin', [xc, F, i.minZ + 0.45], 0.16, 0.13, 0.38, C.porcelain, 20);
    b.torus(
      'satin',
      [xc, 0.395, i.minZ + 0.43],
      0.155,
      0.024,
      Math.PI * 2,
      '#f5f4f0',
      [Math.PI / 2, 0, 0],
      8,
      20
    );
    b.layer = 'dressing';
    b.cylinder('metal', [x1 - 0.02, 0.75, i.minZ + 0.55], 0.024, 0.024, 0.012, '#c7ccce', 10, 'x');
    b.cylinder('metal', [x1 - 0.13, 0.75, i.minZ + 0.55], 0.008, 0.008, 0.115, '#c7ccce', 8, 'x');
    b.cylinder('satin', [x1 - 0.135, 0.75, i.minZ + 0.55], 0.055, 0.055, 0.1, '#ffffff', 16, 'x');
    b.layer = 'fittings';
  }
  b.span('metal', [xs[0], 1.99, front - 0.03], [xs[3], 2.03, front + 0.01], '#c7ccce');
  // Vanity with two vessel basins, gooseneck chrome mixers, panelled cabinet doors, framed mirror, and stainless hand dryer.
  const v = T.vanity;
  const vMidX = (v.minX + v.maxX) / 2;
  // Glazed slate-teal ceramic tile-cap dado trim along the 2.0 m metro-tile edge & coved skirting on open tiled walls.
  b.span('satin', [i.minX, 1.982, i.minZ], [i.maxX, 2.004, i.minZ + 0.014], '#3e5b63');
  b.span('metal', [i.minX, 2.004, i.minZ], [i.maxX, 2.012, i.minZ + 0.016], '#c7ccce');
  b.span('satin', [i.maxX - 0.014, 1.982, i.minZ], [i.maxX, 2.006, i.maxZ], '#3e5b63');
  b.span('metal', [i.maxX - 0.016, 2.006, i.minZ], [i.maxX, 2.016, i.maxZ], '#c7ccce');
  b.span('satin', [-21.1, 1.982, i.maxZ - 0.014], [i.maxX, 2.006, i.maxZ], '#3e5b63');
  b.span('metal', [-21.1, 2.006, i.maxZ - 0.016], [i.maxX, 2.016, i.maxZ], '#c7ccce');
  // Mid-wall ceramic wainscoting dado rail along east wall aligned with the vanity splashback height (broken around hand dryer).
  b.span('satin', [i.maxX - 0.01, 1.066, i.minZ], [i.maxX, 1.092, -29.96], '#4b6b73');
  b.span('metal', [i.maxX - 0.012, 1.092, i.minZ], [i.maxX, 1.098, -29.96], '#c7ccce');
  b.span('satin', [i.maxX - 0.01, 1.066, -29.64], [i.maxX, 1.092, i.maxZ], '#4b6b73');
  b.span('metal', [i.maxX - 0.012, 1.092, -29.64], [i.maxX, 1.098, i.maxZ], '#c7ccce');
  // Dark-slate porcelain floor skirting along exposed east & north walls (clear of vanity & door opening).
  b.span('satin', [i.maxX - 0.009, F, v.maxZ], [i.maxX, F + 0.085, i.maxZ - 0.009], '#4a575d');
  b.span('satin', [-21.1, F, i.maxZ - 0.009], [i.maxX, F + 0.085, i.maxZ], '#4a575d');
  b.rspan('satin', [v.minX, 0.82, v.minZ], [v.maxX, 0.86, v.maxZ], '#e9e6df', 0.008, 2);
  // Brushed-steel under-counter reveal trim strip
  b.span(
    'metal',
    [v.minX + 0.01, 0.808, v.maxZ - 0.084],
    [v.maxX - 0.01, 0.82, v.maxZ - 0.055],
    '#bcc4c8'
  );
  b.span('satin', [v.minX + 0.03, F, v.minZ], [v.maxX - 0.03, 0.1, v.maxZ - 0.14], '#2b3438');
  b.span('satin', [v.minX, 0.1, v.minZ], [v.maxX, 0.82, v.maxZ - 0.08], '#d8d3c6');
  // Twin shaker-panelled vanity cupboard doors with brushed-chrome vertical D-handles
  for (const [d0, d1, hx] of [
    [v.minX + 0.03, vMidX - 0.015, vMidX - 0.065],
    [vMidX + 0.015, v.maxX - 0.03, vMidX + 0.065],
  ] as const) {
    b.rspan('satin', [d0, 0.13, v.maxZ - 0.082], [d1, 0.795, v.maxZ - 0.06], '#e6e2d8', 0.008, 1);
    // Recessed shaker inner panel shadow inset & stile trim
    b.span(
      'satin',
      [d0 + 0.055, 0.19, v.maxZ - 0.061],
      [d1 - 0.055, 0.735, v.maxZ - 0.056],
      '#dcd7cb'
    );
    b.cylinder('metal', [hx, 0.62, v.maxZ - 0.044], 0.007, 0.007, 0.12, '#bcc4c8', 8);
    for (const hy of [0.63, 0.73]) {
      b.cylinder('metal', [hx, hy, v.maxZ - 0.06], 0.006, 0.006, 0.018, '#bcc4c8', 8, 'z');
    }
  }
  for (const x of [v.minX + 0.42, v.maxX - 0.42]) {
    const bz = (v.minZ + v.maxZ) / 2;
    b.cylinder('satin', [x, 0.86, bz], 0.2, 0.14, 0.12, C.porcelain, 24);
    b.cylinder('metal', [x, 0.975, bz], 0.024, 0.024, 0.006, '#9aa0a3', 12);
    // Arched gooseneck chrome mixer tap.
    b.cylinder('metal', [x, 0.86, v.minZ + 0.06], 0.022, 0.026, 0.018, '#cfd5d8', 12);
    b.cylinder('metal', [x, 0.878, v.minZ + 0.06], 0.012, 0.014, 0.175, '#dfe3e5', 10);
    b.torus(
      'metal',
      [x, 1.053, v.minZ + 0.125],
      0.065,
      0.01,
      Math.PI,
      '#dfe3e5',
      [0, Math.PI / 2, 0],
      8,
      14
    );
    b.box('metal', [x + 0.04, 0.935, v.minZ + 0.06], [0.068, 0.01, 0.014], '#dfe3e5', 0, 0, 0.35);
  }
  // Framed vanity mirror with chamfered dark-oak trim, brushed-steel inner bezel, stainless gallery shelf & LED bar above
  b.rspan(
    'oak',
    [v.minX + 0.02, 1.12, i.minZ],
    [v.maxX - 0.02, 1.98, i.minZ + 0.032],
    '#4a3a2c',
    0.01,
    2
  );
  b.span(
    MIRROR,
    [v.minX + 0.065, 1.165, i.minZ + 0.031],
    [v.maxX - 0.065, 1.935, i.minZ + 0.036],
    '#b7c3c8'
  );
  // Crisp brushed-steel inner mirror bezel fillet
  b.span(
    'metal',
    [v.minX + 0.06, 1.16, i.minZ + 0.032],
    [v.maxX - 0.06, 1.17, i.minZ + 0.04],
    '#c7ccce'
  );
  b.span(
    'metal',
    [v.minX + 0.06, 1.93, i.minZ + 0.032],
    [v.maxX - 0.06, 1.94, i.minZ + 0.04],
    '#c7ccce'
  );
  b.span(
    'metal',
    [v.minX + 0.06, 1.17, i.minZ + 0.032],
    [v.minX + 0.07, 1.93, i.minZ + 0.04],
    '#c7ccce'
  );
  b.span(
    'metal',
    [v.maxX - 0.07, 1.17, i.minZ + 0.032],
    [v.maxX - 0.06, 1.93, i.minZ + 0.04],
    '#c7ccce'
  );
  // Sleek brushed-steel LED vanity mirror bar light centered above mirror frame with wall backplate & dark end caps
  b.span('metal', [v.minX + 0.12, 2.016, i.minZ], [v.maxX - 0.12, 2.07, i.minZ + 0.012], '#b6bfc4');
  b.rspan(
    'metal',
    [v.minX + 0.14, 2.018, i.minZ + 0.008],
    [v.maxX - 0.14, 2.068, i.minZ + 0.088],
    '#cfd5d8',
    0.008,
    1
  );
  b.span(
    'satin',
    [v.minX + 0.132, 2.018, i.minZ + 0.01],
    [v.minX + 0.144, 2.068, i.minZ + 0.088],
    '#31393d'
  );
  b.span(
    'satin',
    [v.maxX - 0.144, 2.018, i.minZ + 0.01],
    [v.maxX - 0.132, 2.068, i.minZ + 0.088],
    '#31393d'
  );
  b.span(
    'lamp',
    [v.minX + 0.18, 2.012, i.minZ + 0.02],
    [v.maxX - 0.18, 2.024, i.minZ + 0.078],
    '#fff4de'
  );
  // Subtle slate-teal ceramic splashback border band behind both gooseneck mixers & brushed-steel gallery rail
  b.span('satin', [v.minX, 0.86, i.minZ], [v.maxX, 1.07, i.minZ + 0.014], '#4b6b73');
  b.rspan(
    'metal',
    [v.minX + 0.04, 1.07, i.minZ],
    [v.maxX - 0.04, 1.092, i.minZ + 0.095],
    '#cfd5d8',
    0.005,
    1
  );
  // Slim chrome gallery guard rail across the front edge of the vanity shelf
  b.cylinder(
    'metal',
    [v.minX + 0.08, 1.112, i.minZ + 0.088],
    0.004,
    0.004,
    v.maxX - v.minX - 0.16,
    '#dce1e4',
    8,
    'x'
  );
  for (const gx of [v.minX + 0.08, vMidX, v.maxX - 0.08]) {
    b.cylinder('metal', [gx, 1.092, i.minZ + 0.088], 0.004, 0.005, 0.022, '#cfd5d8', 8);
  }
  // Brushed-stainless commercial warm-air hand dryer with dark intake grille & chrome directional nozzle on east wall
  b.span('metal', [i.maxX - 0.012, 0.99, -29.965], [i.maxX, 1.33, -29.635], '#aeb7bc');
  b.rspan(
    'metal',
    [i.maxX - 0.158, 1.0, -29.95],
    [i.maxX - 0.008, 1.32, -29.65],
    '#cfd5d8',
    0.026,
    2
  );
  b.rspan(
    'satin',
    [i.maxX - 0.163, 1.16, -29.88],
    [i.maxX - 0.154, 1.24, -29.72],
    '#2a3236',
    0.006,
    1
  );
  b.cylinder('satin', [i.maxX - 0.162, 1.11, -29.8], 0.008, 0.008, 0.006, '#2f9e55', 10, 'x');
  // Downward chrome directional air nozzle & dark vent recess under hand dryer
  b.rspan(
    'satin',
    [i.maxX - 0.135, 0.996, -29.88],
    [i.maxX - 0.075, 1.012, -29.72],
    '#242a2d',
    0.005,
    1
  );
  b.cylinder('metal', [i.maxX - 0.105, 0.962, -29.8], 0.028, 0.022, 0.04, '#dfe4e7', 14);
  // Recessed brushed-stainless wall-mounted soap dispenser with chrome drip lip on east wall beside vanity
  b.span('metal', [i.maxX - 0.014, 1.125, -31.28], [i.maxX, 1.315, -31.14], '#b6bfc4');
  b.rspan(
    'metal',
    [i.maxX - 0.088, 1.135, -31.265],
    [i.maxX - 0.01, 1.305, -31.155],
    '#cfd5d8',
    0.012,
    2
  );
  b.span('satin', [i.maxX - 0.092, 1.195, -31.225], [i.maxX - 0.086, 1.265, -31.195], '#2e5f6b');
  b.rspan(
    'metal',
    [i.maxX - 0.098, 1.132, -31.245],
    [i.maxX - 0.05, 1.15, -31.175],
    '#dfe4e7',
    0.004,
    1
  );
  b.cylinder('metal', [i.maxX - 0.068, 1.112, -31.21], 0.008, 0.007, 0.024, '#dfe4e7', 10);
  // Pair the towels and bin beyond the dryer, clear of the east basin.
  const towelZ = -29.14;
  b.span(
    'metal',
    [i.maxX - 0.014, 1.305, towelZ - 0.16],
    [i.maxX, 1.675, towelZ + 0.16],
    '#b3bcc1'
  );
  b.rspan(
    'metal',
    [i.maxX - 0.115, 1.32, towelZ - 0.14],
    [i.maxX - 0.01, 1.66, towelZ + 0.14],
    '#cfd5d8',
    0.014,
    2
  );
  b.span(
    'satin',
    [i.maxX - 0.119, 1.44, towelZ - 0.025],
    [i.maxX - 0.112, 1.56, towelZ + 0.025],
    '#273034'
  );
  b.rspan(
    'metal',
    [i.maxX - 0.112, 1.312, towelZ - 0.115],
    [i.maxX - 0.032, 1.328, towelZ + 0.115],
    '#dfe4e7',
    0.004,
    1
  );
  b.span(
    'satin',
    [i.maxX - 0.09, 1.288, towelZ - 0.08],
    [i.maxX - 0.045, 1.316, towelZ + 0.08],
    '#f6f4ee'
  );
  // Framed enameled blue-and-white "Please Wash Hands" hygiene plaque beside mirror on east wall
  b.rspan('oak', [i.maxX - 0.024, 1.44, -31.2], [i.maxX, 1.69, -30.86], '#4a3a2c', 0.005, 1);
  b.span('metal', [i.maxX - 0.026, 1.458, -31.182], [i.maxX - 0.021, 1.672, -30.878], '#c4ccd0');
  b.span('satin', [i.maxX - 0.029, 1.466, -31.172], [i.maxX - 0.024, 1.664, -30.888], '#f5f4f0');
  b.span('satin', [i.maxX - 0.032, 1.596, -31.15], [i.maxX - 0.028, 1.648, -30.91], '#1f5a8a');
  b.span('satin', [i.maxX - 0.032, 1.542, -31.13], [i.maxX - 0.028, 1.562, -30.93], '#3d4c54');
  b.span('satin', [i.maxX - 0.032, 1.5, -31.11], [i.maxX - 0.028, 1.52, -30.95], '#3d4c54');
  // Framed acrylic & brushed-steel Washroom Cleaning-Rota Log Sleeve below hygiene plaque on east wall
  b.rspan('metal', [i.maxX - 0.018, 1.125, -31.08], [i.maxX, 1.385, -30.78], '#b8c1c6', 0.004, 1);
  b.span('satin', [i.maxX - 0.022, 1.14, -31.06], [i.maxX - 0.016, 1.368, -30.8], '#f6f5f0');
  b.quad('print', [i.maxX - 0.025, 1.254, -30.93], 0.23, 0.2, '-x', '#ffffff', 'rota');
  // Brushed-steel top clipboard spring clamp & tiny checking pen on bottom ledge
  b.rspan(
    'metal',
    [i.maxX - 0.028, 1.356, -30.985],
    [i.maxX - 0.014, 1.394, -30.875],
    '#dce1e4',
    0.003,
    1
  );
  b.span('metal', [i.maxX - 0.034, 1.122, -31.04], [i.maxX - 0.014, 1.132, -30.82], '#c4ccd0');
  b.cylinder('satin', [i.maxX - 0.026, 1.134, -30.99], 0.004, 0.004, 0.11, '#1f4e84', 8, 'z');
  b.layer = 'dressing';
  // Tall brushed-stainless commercial washroom waste bin with dark plinth & swing-top hood beneath towel dispenser
  b.cylinder('satin', [i.maxX - 0.17, F, towelZ], 0.128, 0.132, 0.024, '#252c30', 18);
  b.cylinder('metal', [i.maxX - 0.17, F + 0.024, towelZ], 0.126, 0.122, 0.35, '#bec6ca', 18);
  b.cylinder('satin', [i.maxX - 0.17, F + 0.372, towelZ], 0.13, 0.128, 0.018, '#283034', 18);
  b.dome('metal', [i.maxX - 0.17, F + 0.388, towelZ], 0.126, '#d4dbde');
  // Dark recessed swing-flap opening facing -x into the washroom
  b.rspan(
    'satin',
    [i.maxX - 0.294, F + 0.398, towelZ - 0.07],
    [i.maxX - 0.255, F + 0.468, towelZ + 0.07],
    '#22282c',
    0.008,
    1
  );
  b.rspan(
    'metal',
    [i.maxX - 0.298, F + 0.408, towelZ - 0.058],
    [i.maxX - 0.282, F + 0.456, towelZ + 0.058],
    '#b8c0c4',
    0.004,
    1
  );
  // Twin pump soap & hand-lotion bottles flanking both basins + oak vanity towel tray & reed diffuser on shelf
  b.cylinder('satin', [v.minX + 0.085, 0.86, v.minZ + 0.075], 0.032, 0.036, 0.115, '#f4f4f2', 14);
  b.cylinder('metal', [v.minX + 0.085, 0.975, v.minZ + 0.075], 0.012, 0.015, 0.028, '#cfd5d8', 10);
  b.box('metal', [v.minX + 0.085, 1.005, v.minZ + 0.095], [0.012, 0.01, 0.042], '#cfd5d8');
  // Centre amber-glass foaming soap bottle between basins
  b.cylinder('satin', [vMidX, 0.86, v.minZ + 0.09], 0.034, 0.038, 0.12, '#7d4d2a', 14);
  b.cylinder('metal', [vMidX, 0.98, v.minZ + 0.09], 0.013, 0.016, 0.028, '#cfd5d8', 10);
  b.box('metal', [vMidX, 1.01, v.minZ + 0.11], [0.012, 0.01, 0.042], '#cfd5d8');
  // Layered folded cream cotton hand-towel stack on an oak tray & brass-collared ceramic reed diffuser on mirror shelf
  b.rspan(
    'oak',
    [vMidX - 0.16, 1.092, i.minZ + 0.015],
    [vMidX + 0.08, 1.108, i.minZ + 0.084],
    '#6a4c32',
    0.003,
    1
  );
  b.rspan(
    'fabric',
    [vMidX - 0.145, 1.108, i.minZ + 0.022],
    [vMidX + 0.065, 1.132, i.minZ + 0.08],
    '#efe9dc',
    0.007,
    1
  );
  b.rspan(
    'fabric',
    [vMidX - 0.14, 1.131, i.minZ + 0.024],
    [vMidX + 0.06, 1.154, i.minZ + 0.078],
    '#f6f1e6',
    0.007,
    1
  );
  b.span(
    'fabric',
    [vMidX - 0.135, 1.14, i.minZ + 0.077],
    [vMidX + 0.055, 1.147, i.minZ + 0.081],
    '#4b6b73'
  );
  b.cylinder('satin', [vMidX + 0.2, 1.092, i.minZ + 0.052], 0.024, 0.028, 0.068, '#365b5e', 12);
  b.cylinder('metal', [vMidX + 0.2, 1.158, i.minZ + 0.052], 0.014, 0.016, 0.014, '#c09b56', 12);
  for (const [rx, rz, tiltX] of [
    [-0.016, 0.24, 0.08],
    [-0.007, 0.11, -0.09],
    [0.0, 0.0, 0.05],
    [0.008, -0.12, -0.07],
    [0.017, -0.25, 0.09],
  ] as const) {
    b.box(
      'oak',
      [vMidX + 0.2 + rx, 1.192, i.minZ + 0.052],
      [0.0035, 0.115, 0.0035],
      '#9c7a4c',
      0,
      tiltX,
      rz
    );
  }
  // Sculpted terracotta saucer & fluted ceramic herb pot with proud dark soil & faceted botanical shoots
  const hpX = v.maxX - 0.095;
  const hpZ = v.minZ + 0.135;
  b.cylinder('satin', [hpX, 0.86, hpZ], 0.066, 0.058, 0.014, '#9a4629', 14);
  b.cylinder('satin', [hpX, 0.874, hpZ], 0.062, 0.048, 0.104, '#b55635', 14);
  b.cylinder('satin', [hpX, 0.968, hpZ], 0.066, 0.064, 0.018, '#a0492b', 14);
  b.dodeca('fabric', [hpX, 0.986, hpZ], [0.052, 0.018, 0.052], C.soil, [0.1, 0.4, 0]);
  // Layered faceted foliage clusters + tapered 5-sided rosemary/herb spikes + tiny faceted blooms
  for (const [dx, dy, dz, r, c, rot] of [
    [-0.022, 1.022, 0.016, [0.036, 0.03, 0.034] as V3, '#386234', [0.2, 0.5, 0.1] as V3],
    [0.024, 1.024, 0.012, [0.034, 0.028, 0.032] as V3, '#4e7c3e', [-0.15, 1.2, 0.2] as V3],
    [0.0, 1.032, -0.02, [0.038, 0.034, 0.034] as V3, '#2d5029', [0.1, 2.1, -0.15] as V3],
    [0.004, 1.055, 0.004, [0.032, 0.028, 0.03] as V3, '#618c48', [0.25, 0.8, 0.15] as V3],
  ] as const) {
    b.dodeca('foliage', [hpX + dx, dy, hpZ + dz], r, c, rot);
  }
  for (let s = 0; s < 6; s++) {
    const a = (s * Math.PI * 2) / 6 + 0.3;
    const rad = 0.022 + (s % 2) * 0.01;
    const h = 0.088 + (s % 3) * 0.018;
    b.cone(
      'foliage',
      [hpX + Math.cos(a) * rad, 1.015, hpZ + Math.sin(a) * rad],
      0.015,
      h,
      s % 2 === 0 ? '#437039' : '#588644',
      5,
      [Math.sin(a) * 0.26, a, -Math.cos(a) * 0.26]
    );
  }
  for (const [dx, dy, dz, col] of [
    [-0.018, 1.095, 0.018, '#b99ad6'],
    [0.022, 1.102, -0.006, '#efe9da'],
    [-0.004, 1.116, -0.016, '#9f7cc4'],
  ] as const) {
    b.dodeca('foliage', [hpX + dx, dy, hpZ + dz], [0.011, 0.013, 0.011], col, [0.3, 0.6, 0.2]);
  }
  b.layer = 'shell';
  b.cylinder('lamp', [-23.4, FACILITY_CEILING - 0.01, -29.3], 0.09, 0.09, 0.008, '#fff1d8', 18);
  b.cylinder('lamp', [-21.3, FACILITY_CEILING - 0.01, -30.4], 0.09, 0.09, 0.008, '#fff1d8', 18);
  b.span(
    'satin',
    [-24.0, FACILITY_CEILING - 0.01, -29.25],
    [-23.8, FACILITY_CEILING, -29.05],
    '#9aa0a3'
  );
}

function buildAccessibleWc(b: FacilityBuilder) {
  b.glow = 1;
  const A = ACCESSIBLE_WC;
  const i = A.interior;
  const F = FACILITY_FLOOR_TOP;
  const rail = (from: V3, to: V3) => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const axis =
      Math.abs(to[1] - from[1]) > 0.01 ? 'y' : Math.abs(to[0] - from[0]) > 0.01 ? 'x' : 'z';
    const base: V3 = [Math.min(from[0], to[0]), Math.min(from[1], to[1]), Math.min(from[2], to[2])];
    if (axis === 'y') b.cylinder('satin', base, 0.016, 0.016, len, C.navy, 10);
    else if (axis === 'x')
      b.cylinder('satin', [base[0], base[1], base[2]], 0.016, 0.016, len, C.navy, 10, 'x');
    else b.cylinder('satin', [base[0], base[1], base[2]], 0.016, 0.016, len, C.navy, 10, 'z');
  };
  const wallBracketEast = (y: number, z: number) => {
    b.cylinder('satin', [i.maxX - 0.06, y, z], 0.016, 0.016, 0.06, C.navy, 10, 'x');
    b.cylinder('satin', [i.maxX - 0.012, y, z], 0.036, 0.036, 0.012, C.navy, 14, 'x');
  };
  const wallBracketNorth = (x: number, y: number) => {
    b.cylinder('satin', [x, y, i.maxZ - 0.06], 0.016, 0.016, 0.06, C.navy, 10, 'z');
    b.cylinder('satin', [x, y, i.maxZ - 0.012], 0.036, 0.036, 0.012, C.navy, 14, 'z');
  };
  b.layer = 'fittings';
  // Glazed slate-teal ceramic tile-cap dado trim along the 2.0 m tile line & coved safety-vinyl floor skirting.
  b.span('satin', [i.minX, 1.982, i.minZ], [i.maxX, 2.006, i.minZ + 0.014], '#3e5b63');
  b.span('metal', [i.minX, 2.006, i.minZ], [i.maxX, 2.016, i.minZ + 0.016], '#c7ccce');
  b.span('satin', [i.minX, 1.982, i.minZ], [i.minX + 0.014, 2.006, i.maxZ], '#3e5b63');
  b.span('metal', [i.minX, 2.006, i.minZ], [i.minX + 0.016, 2.016, i.maxZ], '#c7ccce');
  // East wall tile-cap trim split cleanly around the mirror LED bar (-30.55..-30.00).
  b.span('satin', [i.maxX - 0.014, 1.982, i.minZ], [i.maxX, 2.006, -30.55], '#3e5b63');
  b.span('metal', [i.maxX - 0.016, 2.006, i.minZ], [i.maxX, 2.016, -30.55], '#c7ccce');
  b.span('satin', [i.maxX - 0.014, 1.982, -30.0], [i.maxX, 2.006, i.maxZ], '#3e5b63');
  b.span('metal', [i.maxX - 0.016, 2.006, -30.0], [i.maxX, 2.016, i.maxZ], '#c7ccce');
  b.span('satin', [-18.95, 1.982, i.maxZ - 0.014], [i.maxX, 2.006, i.maxZ], '#3e5b63');
  b.span('metal', [-18.95, 2.006, i.maxZ - 0.016], [i.maxX, 2.016, i.maxZ], '#c7ccce');
  // Coved dark-slate safety-vinyl skirting (9 mm thin, completely clear of the 1.5 m wheelchair turning circle).
  const px = A.panCentreX;
  const hw = A.panHalfWidth;
  b.span('satin', [i.minX, F, i.minZ], [px - 0.185, F + 0.085, i.minZ + 0.009], '#384e57');
  b.span('satin', [px + 0.185, F, i.minZ], [i.maxX, F + 0.085, i.minZ + 0.009], '#384e57');
  b.span(
    'satin',
    [i.maxX - 0.009, F, i.minZ + 0.009],
    [i.maxX, F + 0.085, i.maxZ - 0.009],
    '#384e57'
  );
  b.span(
    'satin',
    [i.minX, F, i.minZ + 0.009],
    [i.minX + 0.009, F + 0.085, i.maxZ - 0.009],
    '#384e57'
  );
  b.span('satin', [-18.95, F, i.maxZ - 0.009], [i.maxX, F + 0.085, i.maxZ], '#384e57');
  // Pan: 450 mm from the east wall, front 750 mm from the back wall, seat 480 mm.
  b.rspan(
    'satin',
    [px - 0.2, 0.48, i.minZ],
    [px + 0.2, 0.85, i.minZ + 0.18],
    C.porcelain,
    0.022,
    2
  );
  b.rspan(
    'satin',
    [px - 0.212, 0.845, i.minZ],
    [px + 0.212, 0.878, i.minZ + 0.19],
    '#faf9f5',
    0.01,
    2
  );
  b.rspan(
    'satin',
    [px - 0.165, F, i.minZ + 0.175],
    [px + 0.165, 0.44, A.panFrontZ - 0.18],
    C.porcelain,
    0.022,
    2
  );
  b.cylinder('satin', [px, F, A.panFrontZ - 0.18], hw, 0.15, 0.43, C.porcelain, 22);
  b.torus(
    'satin',
    [px, 0.462, A.panFrontZ - 0.19],
    hw - 0.012,
    0.022,
    Math.PI * 2,
    '#f5f4f0',
    [Math.PI / 2, 0, 0],
    8,
    22
  );
  // Cushioned navy backrest on twin chrome standoffs + flush paddle lever on the transfer side.
  b.rspan(
    'fabric',
    [px - 0.185, 0.9, i.minZ + 0.03],
    [px + 0.185, 1.1, i.minZ + 0.095],
    C.navy,
    0.025,
    2
  );
  for (const sx of [-0.11, 0.11]) {
    b.cylinder('metal', [px + sx, 1.0, i.minZ], 0.012, 0.012, 0.035, '#c7ccce', 10, 'z');
    b.cylinder('metal', [px + sx, 1.0, i.minZ], 0.024, 0.024, 0.01, '#c7ccce', 12, 'z');
  }
  b.cylinder('metal', [px - 0.24, 0.79, i.minZ + 0.12], 0.01, 0.01, 0.05, '#cfd5d8', 8, 'x');
  b.rspan(
    'metal',
    [px - 0.27, 0.775, i.minZ + 0.08],
    [px - 0.225, 0.805, i.minZ + 0.19],
    '#cfd5d8',
    0.008,
    1
  );
  // Grab rails in navy against white tile, every rail bolted solidly with circular wall flanges.
  const ex = i.maxX - 0.06;
  rail([ex, 0.68, i.minZ + 0.2], [ex, 0.68, A.panFrontZ + 0.15]);
  wallBracketEast(0.68, i.minZ + 0.2);
  wallBracketEast(0.68, A.panFrontZ + 0.15);
  rail([ex, 0.8, -30.62], [ex, 1.4, -30.62]);
  wallBracketEast(0.8, -30.62);
  wallBracketEast(1.4, -30.62);
  rail([ex, 0.8, -29.92], [ex, 1.4, -29.92]);
  wallBracketEast(0.8, -29.92);
  wallBracketEast(1.4, -29.92);
  // Brushed-steel Document M colostomy & personal belongings shelf on east wall above horizontal grab rail.
  b.span('metal', [i.maxX - 0.01, 0.942, -31.26], [i.maxX, 1.004, -30.72], '#b6bfc4');
  b.rspan(
    'metal',
    [i.maxX - 0.125, 0.96, -31.26],
    [i.maxX - 0.008, 0.98, -30.72],
    '#cfd5d8',
    0.004,
    1
  );
  // Upturned front safety retaining lip along the personal shelf edge
  b.span('metal', [i.maxX - 0.125, 0.98, -31.258], [i.maxX - 0.115, 0.996, -30.722], '#dfe4e7');
  for (const sz of [-31.18, -30.8]) {
    b.span(
      'metal',
      [i.maxX - 0.098, 0.895, sz - 0.01],
      [i.maxX - 0.008, 0.96, sz + 0.01],
      '#b6bfc4'
    );
  }
  // Drop-down rail on the transfer side with rounded wall hinge plate & chrome pivot pin.
  rail([A.dropRailX, 0.68, i.minZ + 0.08], [A.dropRailX, 0.68, A.panFrontZ + 0.05]);
  b.rspan(
    'satin',
    [A.dropRailX - 0.055, 0.6, i.minZ],
    [A.dropRailX + 0.055, 0.78, i.minZ + 0.08],
    C.navy,
    0.014,
    2
  );
  b.cylinder(
    'metal',
    [A.dropRailX - 0.03, 0.68, i.minZ + 0.075],
    0.01,
    0.01,
    0.06,
    '#cfd5d8',
    10,
    'x'
  );
  // Lowered sculpted porcelain basin, open below for knee space, with gooseneck accessibility lever mixer.
  const ba = A.basin;
  const baZ = (ba.minZ + ba.maxZ) / 2;
  b.rspan(
    'satin',
    [ba.minX, A.basinRim - 0.14, ba.minZ],
    [ba.maxX, A.basinRim, ba.maxZ],
    C.porcelain,
    0.022,
    2
  );
  b.rspan(
    'satin',
    [ba.minX + 0.045, A.basinRim - 0.003, ba.minZ + 0.05],
    [ba.maxX - 0.085, A.basinRim + 0.002, ba.maxZ - 0.05],
    '#e4e8e9',
    0.008,
    1
  );
  b.cylinder(
    'metal',
    [(ba.minX + ba.maxX) / 2 - 0.02, A.basinRim + 0.002, baZ],
    0.02,
    0.02,
    0.004,
    '#9aa0a3',
    12
  );
  // Compact chrome bottle trap & isolation valves tucked flush against east wall to preserve full knee clearance.
  b.cylinder('metal', [i.maxX - 0.125, 0.45, baZ], 0.018, 0.018, 0.13, '#cfd5d8', 10);
  b.cylinder('metal', [i.maxX - 0.125, 0.43, baZ], 0.03, 0.028, 0.065, '#bfc7cb', 12);
  b.cylinder('metal', [i.maxX - 0.125, 0.465, baZ], 0.016, 0.016, 0.125, '#cfd5d8', 10, 'x');
  b.cylinder('metal', [i.maxX - 0.012, 0.465, baZ], 0.03, 0.03, 0.012, '#b6bfc4', 12, 'x');
  for (const vz of [baZ - 0.075, baZ + 0.075]) {
    b.cylinder('metal', [i.maxX - 0.055, 0.51, vz], 0.008, 0.008, 0.055, '#cfd5d8', 8, 'x');
    b.cylinder('metal', [i.maxX - 0.055, 0.51, vz], 0.007, 0.007, 0.07, '#cfd5d8', 8);
  }
  b.cylinder('metal', [ba.maxX - 0.05, A.basinRim, baZ], 0.022, 0.026, 0.018, '#cfd5d8', 12);
  b.cylinder(
    'metal',
    [ba.maxX - 0.05, A.basinRim + 0.018, baZ],
    0.012,
    0.014,
    0.125,
    '#dfe3e5',
    10
  );
  b.torus(
    'metal',
    [ba.maxX - 0.11, A.basinRim + 0.143, baZ],
    0.06,
    0.01,
    Math.PI,
    '#dfe3e5',
    [0, 0, 0],
    8,
    14
  );
  b.rbox(
    'metal',
    [ba.maxX - 0.11, A.basinRim + 0.095, baZ + 0.042],
    [0.12, 0.014, 0.018],
    '#dfe3e5',
    0.004,
    1
  );
  // Framed seated-height mirror with chamfered dark-oak trim, brushed-steel inner bezel, flush LED bar & slate-teal splashback
  b.rspan('oak', [i.maxX - 0.026, 0.87, -30.58], [i.maxX, 1.93, -29.97], '#4a3a2c', 0.008, 2);
  b.span(MIRROR, [i.maxX - 0.03, 0.9, -30.55], [i.maxX - 0.024, 1.9, -30.0], '#b7c3c8');
  b.span('metal', [i.maxX - 0.033, 0.896, -30.554], [i.maxX - 0.026, 0.905, -29.996], '#c7ccce');
  b.span('metal', [i.maxX - 0.033, 1.895, -30.554], [i.maxX - 0.026, 1.904, -29.996], '#c7ccce');
  b.span('metal', [i.maxX - 0.033, 0.905, -30.554], [i.maxX - 0.026, 1.895, -30.545], '#c7ccce');
  b.span('metal', [i.maxX - 0.033, 0.905, -30.005], [i.maxX - 0.026, 1.895, -29.996], '#c7ccce');
  // Flush wall-mounted brushed-steel LED mirror bar light with dark end caps
  b.span('metal', [i.maxX - 0.012, 1.954, -30.54], [i.maxX, 2.018, -30.01], '#b6bfc4');
  b.rspan(
    'metal',
    [i.maxX - 0.088, 1.96, -30.52],
    [i.maxX - 0.008, 2.012, -30.03],
    '#cfd5d8',
    0.008,
    1
  );
  b.span('satin', [i.maxX - 0.088, 1.96, -30.528], [i.maxX - 0.01, 2.012, -30.516], '#31393d');
  b.span('satin', [i.maxX - 0.088, 1.96, -30.034], [i.maxX - 0.01, 2.012, -30.022], '#31393d');
  b.span('lamp', [i.maxX - 0.075, 1.955, -30.49], [i.maxX - 0.02, 1.97, -30.06], '#fff4de');
  // Slate-teal ceramic splashback border band & slim stainless vanity shelf behind lowered basin
  b.span('satin', [i.maxX - 0.014, 0.68, -30.6], [i.maxX, 0.86, -29.95], '#4b6b73');
  b.rspan('metal', [i.maxX - 0.088, 0.848, -30.56], [i.maxX, 0.868, -29.99], '#cfd5d8', 0.005, 1);
  // Emergency pull cord to the floor, two crisp Document M triangular red grab bangles, ceiling pull switch.
  const cord = A.pullCord;
  b.rspan(
    'satin',
    [cord.x - 0.044, FACILITY_CEILING - 0.034, cord.z - 0.044],
    [cord.x + 0.044, FACILITY_CEILING, cord.z + 0.044],
    '#f4f4f2',
    0.008,
    1
  );
  b.cylinder(
    'satin',
    [cord.x, FACILITY_CEILING - 0.044, cord.z],
    0.014,
    0.018,
    0.014,
    '#d8d4ca',
    12
  );
  b.cylinder('satin', [cord.x, 0.06, cord.z], 0.004, 0.004, FACILITY_CEILING - 0.095, C.red, 6);
  for (const y of cord.bangles) {
    // Open-frame equilateral red Document M grab triangle (75 mm tall) with top cord grommet.
    b.local([cord.x, y, cord.z], 0.65, (l) => {
      l.cylinder('satin', [0, 0.068, 0], 0.009, 0.009, 0.016, C.red, 10);
      l.rbox('satin', [0, 0.008, 0], [0.072, 0.011, 0.012], C.red, 0.003, 1);
      l.rbox('satin', [-0.018, 0.039, 0], [0.011, 0.07, 0.012], C.red, 0.003, 1, 0, 0, -0.49);
      l.rbox('satin', [0.018, 0.039, 0], [0.011, 0.07, 0.012], C.red, 0.003, 1, 0, 0, 0.49);
    });
  }
  // Wall-mounted Document M "ALARM RESET" switch box & alarm pictogram on south wall beside pull cord
  b.span('metal', [-18.545, 0.975, i.minZ], [-18.395, 1.125, i.minZ + 0.01], '#b8c1c6');
  b.rspan(
    'satin',
    [-18.535, 0.985, i.minZ + 0.008],
    [-18.405, 1.115, i.minZ + 0.028],
    '#f4f2ec',
    0.006,
    1
  );
  b.span('satin', [-18.525, 1.078, i.minZ + 0.026], [-18.415, 1.106, i.minZ + 0.032], C.red);
  b.rspan(
    'satin',
    [-18.505, 1.005, i.minZ + 0.026],
    [-18.455, 1.055, i.minZ + 0.04],
    C.red,
    0.006,
    1
  );
  b.cylinder('lamp', [-18.432, 1.03, i.minZ + 0.026], 0.009, 0.009, 0.008, '#ffbe44', 10, 'z');
  // Mini red-and-white pull-cord alarm pictogram cleanly above the reset switch + vertical surface conduit riser
  b.rspan('satin', [-18.54, 1.16, i.minZ], [-18.4, 1.3, i.minZ + 0.012], '#f4f1ea', 0.004, 1);
  b.quad('print', [-18.47, 1.23, i.minZ + 0.015], 0.12, 0.12, '+z', '#ffffff', 'signAlarm');
  b.span('satin', [-18.478, 1.125, i.minZ], [-18.462, 1.16, i.minZ + 0.011], '#eceae3');
  b.span('satin', [-18.478, 1.3, i.minZ], [-18.462, 1.982, i.minZ + 0.011], '#eceae3');
  b.span('satin', [-18.478, 2.016, i.minZ], [-18.462, FACILITY_CEILING, i.minZ + 0.011], '#eceae3');
  // Alarm reset beside the door and a flanged door-closing rail on the north wall.
  b.rspan('satin', [-18.66, 1.0, i.maxZ - 0.022], [-18.56, 1.1, i.maxZ], C.red, 0.008, 1);
  rail([-18.85, 0.9, i.maxZ - 0.06], [-18.25, 0.9, i.maxZ - 0.06]);
  wallBracketNorth(-18.85, 0.9);
  wallBracketNorth(-18.25, 0.9);
  b.layer = 'dressing';
  // Clean-wipes carton & spare rolled paper pack neatly seated on the brushed-steel colostomy/personal shelf
  b.rspan(
    'satin',
    [i.maxX - 0.108, 0.98, -31.18],
    [i.maxX - 0.02, 1.045, -30.95],
    '#f5f3ec',
    0.008,
    1
  );
  b.span('satin', [i.maxX - 0.111, 1.004, -31.16], [i.maxX - 0.105, 1.028, -30.97], C.navy);
  b.cylinder('satin', [i.maxX - 0.065, 0.98, -30.82], 0.044, 0.044, 0.095, '#fbfaf6', 14);
  b.cylinder('satin', [i.maxX - 0.065, 1.074, -30.82], 0.018, 0.018, 0.004, '#8c8376', 10);
  // Amber foaming soap bottle & folded cream hand-towel stack on the stainless basin shelf
  b.cylinder('satin', [i.maxX - 0.045, 0.868, -30.48], 0.026, 0.028, 0.095, '#7d4d2a', 12);
  b.cylinder('metal', [i.maxX - 0.045, 0.963, -30.48], 0.01, 0.012, 0.022, '#cfd5d8', 8);
  b.rspan(
    'oak',
    [i.maxX - 0.08, 0.868, -30.18],
    [i.maxX - 0.015, 0.882, -30.01],
    '#6a4c32',
    0.003,
    1
  );
  b.rspan(
    'fabric',
    [i.maxX - 0.072, 0.882, -30.165],
    [i.maxX - 0.022, 0.916, -30.025],
    '#f2ede2',
    0.006,
    1
  );
  // Framed clean-hands & accessibility graphic sign on east wall above soap and towel dispensers
  b.rspan('oak', [i.maxX - 0.024, 1.38, -29.72], [i.maxX, 1.72, -29.3], '#3f3126', 0.005, 1);
  b.span('metal', [i.maxX - 0.026, 1.398, -29.702], [i.maxX - 0.021, 1.702, -29.318], '#c4ccd0');
  b.span('satin', [i.maxX - 0.029, 1.406, -29.692], [i.maxX - 0.024, 1.694, -29.328], '#f5f3ec');
  b.quad('print', [i.maxX - 0.032, 1.55, -29.6], 0.145, 0.145, '-x', '#ffffff', 'signAccessible');
  b.span('satin', [i.maxX - 0.032, 1.615, -29.5], [i.maxX - 0.028, 1.655, -29.35], C.navy);
  b.span('satin', [i.maxX - 0.032, 1.565, -29.5], [i.maxX - 0.028, 1.585, -29.36], '#3a4b54');
  b.span('satin', [i.maxX - 0.032, 1.525, -29.5], [i.maxX - 0.028, 1.545, -29.375], '#3a4b54');
  b.span('satin', [i.maxX - 0.032, 1.46, -29.5], [i.maxX - 0.028, 1.49, -29.36], '#266858');
  // Detailed soap & brushed-stainless C-fold towel dispensers on east wall + slim stainless pedal waste bin below
  b.span('metal', [i.maxX - 0.012, 0.99, -29.76], [i.maxX, 1.17, -29.61], '#b6bfc4');
  b.rspan(
    'satin',
    [i.maxX - 0.085, 1.0, -29.75],
    [i.maxX - 0.008, 1.16, -29.62],
    '#f4f4f2',
    0.016,
    2
  );
  b.span('satin', [i.maxX - 0.089, 1.058, -29.708], [i.maxX - 0.082, 1.122, -29.662], '#32636e');
  b.rspan(
    'metal',
    [i.maxX - 0.092, 0.998, -29.72],
    [i.maxX - 0.045, 1.015, -29.65],
    '#dfe4e7',
    0.004,
    1
  );
  b.cylinder('metal', [i.maxX - 0.055, 0.978, -29.685], 0.009, 0.009, 0.024, '#cfd5d8', 8);
  b.span('metal', [i.maxX - 0.014, 0.888, -29.565], [i.maxX, 1.262, -29.235], '#b3bcc1');
  b.rspan('metal', [i.maxX - 0.1, 0.9, -29.55], [i.maxX - 0.01, 1.25, -29.25], '#cfd5d8', 0.018, 2);
  b.span('satin', [i.maxX - 0.104, 1.025, -29.422], [i.maxX - 0.097, 1.155, -29.378], '#273034');
  b.rspan(
    'metal',
    [i.maxX - 0.098, 0.892, -29.52],
    [i.maxX - 0.028, 0.908, -29.28],
    '#dfe4e7',
    0.004,
    1
  );
  b.span('satin', [i.maxX - 0.082, 0.87, -29.485], [i.maxX - 0.038, 0.896, -29.315], '#f6f4ee');
  // Slim cylindrical brushed-stainless pedal bin tucked cleanly in east-wall bay (clear of 1.5 m turning circle)
  b.cylinder('satin', [i.maxX - 0.145, F, -29.4], 0.118, 0.122, 0.022, '#252c30', 16);
  b.cylinder('metal', [i.maxX - 0.145, F + 0.022, -29.4], 0.115, 0.112, 0.295, '#b8c1c5', 16);
  b.cylinder('satin', [i.maxX - 0.145, F + 0.316, -29.4], 0.119, 0.117, 0.016, '#272f33', 16);
  b.cylinder('metal', [i.maxX - 0.145, F + 0.332, -29.4], 0.108, 0.118, 0.022, '#d8dfe2', 16);
  b.rspan(
    'metal',
    [i.maxX - 0.042, F + 0.312, -29.425],
    [i.maxX - 0.02, F + 0.348, -29.375],
    '#9fa8ad',
    0.004,
    1
  );
  b.rspan(
    'metal',
    [i.maxX - 0.282, F + 0.018, -29.436],
    [i.maxX - 0.23, F + 0.038, -29.364],
    '#c4ccd0',
    0.004,
    1
  );
  b.box('satin', [i.maxX - 0.268, F + 0.036, -29.4], [0.032, 0.008, 0.056], '#23282c');
  // Stainless toilet-roll dispenser reachable from the transfer side on the south wall
  b.cylinder('metal', [px - 0.42, 0.72, i.minZ], 0.024, 0.024, 0.014, '#c7ccce', 10, 'z');
  b.cylinder('metal', [px - 0.42, 0.72, i.minZ + 0.014], 0.008, 0.008, 0.095, '#c7ccce', 8, 'z');
  b.cylinder('satin', [px - 0.42, 0.72, i.minZ + 0.075], 0.052, 0.052, 0.096, '#ffffff', 16, 'x');
  // Compact stowed white-and-navy fold-down carer/baby-changing station & framed Document M plaque on south wall
  const swX = px - 1.02;
  b.rspan(
    'satin',
    [swX - 0.36, 0.82, i.minZ],
    [swX + 0.36, 1.24, i.minZ + 0.095],
    '#eceae3',
    0.02,
    2
  );
  b.rspan(
    'satin',
    [swX - 0.3, 0.88, i.minZ + 0.088],
    [swX + 0.3, 1.18, i.minZ + 0.102],
    '#f6f5f0',
    0.012,
    1
  );
  b.span('satin', [swX - 0.24, 1.12, i.minZ + 0.1], [swX + 0.24, 1.155, i.minZ + 0.106], C.navy);
  b.rspan(
    'metal',
    [swX - 0.12, 1.205, i.minZ + 0.085],
    [swX + 0.12, 1.225, i.minZ + 0.11],
    '#cfd5d8',
    0.005,
    1
  );
  // Framed oak blue-and-white "ACCESSIBLE WC / ASSISTANCE ALARM" plaque above stowed shelf
  b.rspan(
    'oak',
    [swX - 0.22, 1.38, i.minZ],
    [swX + 0.22, 1.66, i.minZ + 0.024],
    '#4a3a2c',
    0.004,
    1
  );
  b.span(
    'satin',
    [swX - 0.19, 1.405, i.minZ + 0.02],
    [swX + 0.19, 1.635, i.minZ + 0.026],
    '#f5f4f0'
  );
  b.span(
    'satin',
    [swX - 0.165, 1.565, i.minZ + 0.024],
    [swX + 0.165, 1.615, i.minZ + 0.029],
    C.navy
  );
  b.span(
    'satin',
    [swX - 0.145, 1.5, i.minZ + 0.024],
    [swX + 0.145, 1.522, i.minZ + 0.029],
    '#3d4c54'
  );
  b.span('satin', [swX - 0.12, 1.45, i.minZ + 0.024], [swX + 0.12, 1.472, i.minZ + 0.029], C.red);
  // Wall-mounted Document M dual-height brushed-steel coat hooks on visible south-east wall pier (low 1.05 m & high 1.40 m)
  b.rspan('metal', [-17.645, 0.99, i.minZ], [-17.575, 1.47, i.minZ + 0.01], '#b8c1c6', 0.003, 1);
  for (const y of [1.05, 1.4]) {
    b.cylinder('metal', [-17.61, y, i.minZ + 0.009], 0.02, 0.022, 0.008, '#c7ccce', 12, 'z');
    b.cylinder('metal', [-17.61, y, i.minZ + 0.016], 0.007, 0.009, 0.044, '#cfd5d8', 8, 'z');
    b.cylinder('metal', [-17.61, y, i.minZ + 0.056], 0.008, 0.007, 0.036, '#dfe3e5', 8);
  }
  // Mounted stainless coat hooks (circular rosette + neck + upturned peg) at two heights on west wall.
  for (const y of [1.05, 1.4]) {
    b.cylinder('metal', [i.minX, y, -30.89], 0.026, 0.026, 0.008, '#b8c0c4', 12, 'x');
    b.cylinder('metal', [i.minX + 0.008, y, -30.89], 0.008, 0.01, 0.048, '#cfd5d8', 8, 'x');
    b.cylinder('metal', [i.minX + 0.052, y, -30.89], 0.009, 0.008, 0.036, '#dfe3e5', 8);
  }
  // Pedal-operated sanitary bin with recessed dark plinth, chrome foot pedal, and hooded lid.
  const bx = i.minX + 0.16;
  const bz = i.minZ + 0.15;
  b.cylinder('satin', [bx, F, bz], 0.115, 0.115, 0.024, '#2a3338', 16);
  b.cylinder('satin', [bx, F + 0.024, bz], 0.11, 0.105, 0.33, '#d8d3c6', 16);
  b.cylinder('satin', [bx, F + 0.354, bz], 0.114, 0.112, 0.022, '#2a3338', 16);
  b.cylinder('satin', [bx, F + 0.376, bz], 0.095, 0.11, 0.04, '#c4bfb2', 16);
  b.span(
    'metal',
    [bx + 0.09, F + 0.015, bz - 0.032],
    [bx + 0.145, F + 0.035, bz + 0.032],
    '#b8c0c4'
  );
  b.layer = 'shell';
  b.cylinder('lamp', [-18.9, FACILITY_CEILING - 0.01, -29.9], 0.1, 0.1, 0.008, '#fff1d8', 18);
  // Outside: the alarm indicator lamp over the door (a red lens, lit only in use).
  b.glow = 0;
  b.span('satin', [-19.65, 2.3, -28.6 + H], [-19.35, 2.42, -28.6 + H + 0.05], '#f4f4f2');
  b.cylinder('satin', [-19.5, 2.36, -28.6 + H + 0.05], 0.045, 0.045, 0.04, '#a8211b', 16, 'z');
}

function buildManagerOffice(b: FacilityBuilder) {
  b.glow = 1;
  const M = MANAGER_OFFICE;
  const i = M.interior;
  const F = FACILITY_FLOOR_TOP;
  const d = M.desk;
  b.layer = 'fittings';
  // Desk: oak top on dark steel frames, a modesty panel to the window side, a drawer pedestal.
  b.span(
    'oak',
    [d.x - d.halfX, d.top - 0.035, d.z - d.halfZ],
    [d.x + d.halfX, d.top, d.z + d.halfZ],
    C.oak
  );
  for (const sx of [-1, 1]) {
    const x = d.x + sx * (d.halfX - 0.06);
    b.span(
      'satin',
      [x - 0.025, F, d.z - d.halfZ + 0.05],
      [x + 0.025, d.top - 0.035, d.z - d.halfZ + 0.1],
      C.darkSteel
    );
    b.span(
      'satin',
      [x - 0.025, F, d.z + d.halfZ - 0.1],
      [x + 0.025, d.top - 0.035, d.z + d.halfZ - 0.05],
      C.darkSteel
    );
    b.span(
      'satin',
      [x - 0.025, F, d.z - d.halfZ + 0.05],
      [x + 0.025, 0.06, d.z + d.halfZ - 0.05],
      C.darkSteel
    );
  }
  b.span(
    'satin',
    [d.x - d.halfX + 0.1, 0.3, d.z + d.halfZ - 0.06],
    [d.x + d.halfX - 0.1, d.top - 0.04, d.z + d.halfZ - 0.04],
    '#29373a'
  );
  // Bespoke executive desk modesty panel trim: recessed slate inset with vertical oak battens
  b.span(
    'satin',
    [d.x - d.halfX + 0.15, 0.34, d.z + d.halfZ - 0.04],
    [d.x + d.halfX - 0.15, d.top - 0.08, d.z + d.halfZ - 0.032],
    '#1f2d30'
  );
  for (const bx of [d.x - 0.6, d.x, d.x + 0.6] as const) {
    b.span(
      'oak',
      [bx - 0.022, 0.32, d.z + d.halfZ - 0.035],
      [bx + 0.022, d.top - 0.06, d.z + d.halfZ - 0.022],
      C.oak
    );
  }
  for (const by of [0.31, d.top - 0.075] as const) {
    b.span(
      'oak',
      [d.x - d.halfX + 0.12, by, d.z + d.halfZ - 0.035],
      [d.x + d.halfX - 0.12, by + 0.024, d.z + d.halfZ - 0.024],
      C.oak
    );
  }
  b.span('satin', [d.x + 0.25, 0.06, d.z - 0.3], [d.x + 0.7, d.top - 0.04, d.z + 0.3], '#d8d3c6');
  for (const y of [0.25, 0.45, 0.6])
    b.span('metal', [d.x + 0.4, y, d.z - 0.302], [d.x + 0.55, y + 0.015, d.z - 0.32], '#c7ccce');
  // Woven bordered heritage office rug beneath the desk, swivel chair, and visitor chairs.
  b.rspan('fabric', [11.98, F, -33.56], [14.48, F + 0.004, -30.86], '#223640', 0.002, 1);
  b.span('fabric', [12.1, F + 0.004, -33.44], [14.36, F + 0.0065, -30.98], '#b48d44');
  b.quad('rug', [13.23, F + 0.009, -32.21], 2.16, 2.36, '+y', '#e8dfd0', [0, 0, 1, 1]);
  for (const fz of [-33.61, -30.86] as const) {
    b.span('fabric', [12.04, F, fz], [14.42, F + 0.003, fz + 0.05], '#d8cfc0');
  }
  // Ergonomic swivel desk chair, facing the window.
  b.local([M.chair.x, 0, M.chair.z], 0, (l) => {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      l.box(
        'satin',
        [Math.sin(a) * 0.165, 0.06, Math.cos(a) * 0.165],
        [0.038, 0.028, 0.33],
        '#2b2d30',
        a
      );
      l.cylinder(
        'satin',
        [Math.sin(a) * 0.31, FACILITY_FLOOR_TOP, Math.cos(a) * 0.31],
        0.024,
        0.024,
        0.048,
        '#1d2023',
        10
      );
    }
    l.cylinder('metal', [0, 0.07, 0], 0.026, 0.03, 0.37, '#9aa0a3', 12);
    l.rspan('fabric', [-0.26, 0.435, -0.25], [0.26, 0.525, 0.25], '#3d4b56', 0.028, 2);
    l.box('satin', [0, 0.54, -0.27], [0.06, 0.18, 0.035], '#2b2d30', 0, -0.15);
    l.rbox('fabric', [0, 0.84, -0.28], [0.46, 0.52, 0.075], '#2f3a44', 0.028, 2, 0, -0.08);
    for (const sx of [-1, 1]) {
      l.box('satin', [sx * 0.27, 0.58, -0.02], [0.03, 0.14, 0.04], '#2b2d30');
      l.rbox('satin', [sx * 0.27, 0.665, -0.02], [0.058, 0.032, 0.27], '#2b2d30', 0.012, 2);
    }
  });
  // Visitor chairs between the desk and the window.
  FACILITY_SEATS.filter((s) => s.id.startsWith('manager-visitor')).forEach((s, k) =>
    b.local(s.position, s.rotation, (l) => diningChair(l, k ? '#3f7f7a' : '#4f6d8c'))
  );
  // Bookcases of binders on the south wall, a low credenza between them.
  for (const s of M.shelves) {
    const z0 = i.minZ;
    const z1 = i.minZ + M.shelfDepth;
    b.span('oak', [s.minX, F, z0], [s.minX + 0.02, 2.0, z1], C.oak);
    b.span('oak', [s.maxX - 0.02, F, z0], [s.maxX, 2.0, z1], C.oak);
    b.span('oak', [s.minX + 0.02, F, z0], [s.maxX - 0.02, 2.0, z0 + 0.012], '#e8d9bf');
    for (const y of [F, 0.42, 0.82, 1.22, 1.62, 1.98])
      b.span('oak', [s.minX + 0.02, y, z0 + 0.012], [s.maxX - 0.02, y + 0.02, z1], C.oak);
  }
  b.span('oak', [12.1, F, i.minZ], [14.2, 0.75, i.minZ + 0.45], C.oak);
  for (let k = 0; k < 3; k++)
    b.span(
      'oak',
      [12.12 + k * 0.693, 0.08, i.minZ + 0.45],
      [12.11 + (k + 1) * 0.693, 0.73, i.minZ + 0.462],
      '#d4b088'
    );
  // Credenza top dressing: compact desktop laser printer, brushed-brass mill safety trophy & oak tea tray.
  const crY = 0.75;
  const crZ = i.minZ + 0.23;
  // Compact desktop laser printer / scanner (left bay of credenza)
  b.rspan('satin', [12.26, crY, crZ - 0.16], [12.74, crY + 0.22, crZ + 0.16], '#e6e2d8', 0.012, 2);
  b.rspan(
    'satin',
    [12.29, crY + 0.22, crZ - 0.15],
    [12.71, crY + 0.255, crZ + 0.14],
    '#343a40',
    0.008,
    1
  );
  b.span('satin', [12.34, crY + 0.02, crZ + 0.16], [12.66, crY + 0.09, crZ + 0.19], '#4a5056');
  b.span('satin', [12.37, crY + 0.14, crZ + 0.16], [12.63, crY + 0.155, crZ + 0.22], '#f6f4ec');
  b.span('satin', [12.63, crY + 0.18, crZ + 0.158], [12.71, crY + 0.21, crZ + 0.168], '#222629');
  b.span('satin', [12.65, crY + 0.19, crZ + 0.168], [12.67, crY + 0.2, crZ + 0.172], '#2d9a54');
  // Stepped walnut & brushed-brass Mill Safety Excellence Trophy centered under framed prints
  const trX = 13.18;
  b.rspan(
    'oak',
    [trX - 0.08, crY, crZ - 0.07],
    [trX + 0.08, crY + 0.055, crZ + 0.07],
    '#5c3c24',
    0.006,
    1
  );
  b.span(
    'metal',
    [trX - 0.055, crY + 0.012, crZ + 0.07],
    [trX + 0.055, crY + 0.042, crZ + 0.076],
    '#c8a452'
  );
  b.cylinder('metal', [trX, crY + 0.055, crZ], 0.02, 0.036, 0.06, '#c8a452', 14);
  b.cylinder('metal', [trX, crY + 0.115, crZ], 0.062, 0.03, 0.125, '#d4b260', 16);
  for (const sx of [-1, 1] as const) {
    b.torus(
      'metal',
      [trX + sx * 0.058, crY + 0.185, crZ],
      0.028,
      0.006,
      Math.PI,
      '#c8a452',
      [0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2],
      6,
      10
    );
  }
  // Oak hospitality tray with ceramic teapot, two visitor cups & stacked ledger binders (right bay)
  b.rspan('oak', [13.48, crY, crZ - 0.14], [13.94, crY + 0.024, crZ + 0.14], '#8f653d', 0.006, 1);
  b.cylinder('satin', [13.62, crY + 0.024, crZ - 0.02], 0.058, 0.068, 0.11, '#2f5d5a', 14);
  b.cylinder('satin', [13.62, crY + 0.134, crZ - 0.02], 0.042, 0.048, 0.02, '#f2ede2', 14);
  b.cylinder('satin', [13.62, crY + 0.154, crZ - 0.02], 0.014, 0.014, 0.018, '#c8a452', 10);
  for (const [cx2, cz2] of [
    [13.8, crZ - 0.05],
    [13.83, crZ + 0.06],
  ] as const) {
    b.cylinder('satin', [cx2, crY + 0.024, cz2], 0.032, 0.028, 0.068, '#f4efe4', 12);
    b.cylinder('satin', [cx2, crY + 0.048, cz2], 0.033, 0.033, 0.012, '#2f5d5a', 12);
  }
  b.span('satin', [13.98, crY, crZ - 0.13], [14.16, crY + 0.042, crZ + 0.11], '#24476e');
  b.span('satin', [13.99, crY + 0.042, crZ - 0.12], [14.15, crY + 0.078, crZ + 0.1], '#8e382e');
  // Filing cabinet.
  const fl = M.filing;
  b.span('satin', [fl.minX, F, fl.minZ], [fl.maxX, 1.32, fl.maxZ - 0.02], '#8a9a8e');
  for (let k = 0; k < 4; k++) {
    const y0 = 0.04 + k * 0.32;
    b.span(
      'satin',
      [fl.minX + 0.01, y0, fl.maxZ - 0.02],
      [fl.maxX - 0.01, y0 + 0.3, fl.maxZ],
      '#95a699'
    );
    b.span(
      'metal',
      [(fl.minX + fl.maxX) / 2 - 0.07, y0 + 0.22, fl.maxZ],
      [(fl.minX + fl.maxX) / 2 + 0.07, y0 + 0.24, fl.maxZ + 0.02],
      '#c7ccce'
    );
  }
  // Whiteboard with the week's production chart, on the east wall.
  const wb = M.whiteboard;
  const wx = i.maxX;
  b.span(
    'metal',
    [wx - 0.025, wb.bottom - 0.03, wb.minZ - 0.03],
    [wx, wb.top + 0.03, wb.maxZ + 0.03],
    '#b9bfc2'
  );
  b.quad(
    'print',
    [wx - 0.028, (wb.bottom + wb.top) / 2, (wb.minZ + wb.maxZ) / 2],
    wb.maxZ - wb.minZ,
    wb.top - wb.bottom,
    '-x',
    '#ffffff',
    'whiteboard'
  );
  b.span(
    'metal',
    [wx - 0.08, wb.bottom - 0.05, wb.minZ + 0.3],
    [wx - 0.025, wb.bottom - 0.03, wb.maxZ - 0.3],
    '#b9bfc2'
  );
  b.layer = 'dressing';
  for (const [k, col] of ['#2350a0', '#c83a32', '#2b8a4a', '#2b2d30'].entries())
    b.cylinder(
      'satin',
      [wx - 0.055, wb.bottom - 0.03, wb.minZ + 0.4 + k * 0.14],
      0.009,
      0.009,
      0.12,
      col,
      8,
      'z'
    );
  // Magnetic felt whiteboard eraser on marker tray & pinned shift-target memo on upper-left whiteboard
  b.rspan(
    'satin',
    [wx - 0.072, wb.bottom - 0.03, -31.92],
    [wx - 0.036, wb.bottom + 0.004, -31.8],
    '#2a3136',
    0.005,
    1
  );
  b.span(
    'oak',
    [wx - 0.074, wb.bottom - 0.018, -31.915],
    [wx - 0.068, wb.bottom + 0.002, -31.805],
    '#c29964'
  );
  b.span('paint', [wx - 0.034, 1.72, -33.14], [wx - 0.031, 1.98, -32.88], '#f6f2e4');
  b.span('satin', [wx - 0.036, 1.91, -33.11], [wx - 0.034, 1.95, -32.91], '#275a4c');
  for (const [my, mz, mc] of [
    [1.96, -33.11, '#c83a32'],
    [1.96, -32.91, '#2350a0'],
  ] as const) {
    b.cylinder('satin', [wx - 0.04, my, mz], 0.014, 0.014, 0.008, mc, 10, 'x');
  }
  // Binders on every shelf with brushed-brass spine finger-pull rings.
  const binderColours = [
    '#1f3e6e',
    '#b5352b',
    '#2f7a4a',
    '#e2b12f',
    '#2b2d30',
    '#2f5d8a',
    '#7a4a8a',
  ];
  let n = 0;
  for (const s of M.shelves)
    for (const y of [F + 0.02, 0.44, 0.84, 1.24]) {
      let x = s.minX + 0.04;
      while (x < s.maxX - 0.1) {
        const w = 0.065;
        const h = 0.3 - (n % 4 === 3 ? 0.04 : 0);
        b.span(
          'satin',
          [x, y, i.minZ + 0.05],
          [x + w, y + h, i.minZ + 0.33],
          binderColours[n % binderColours.length]
        );
        b.quad(
          'print',
          [x + w / 2, y + h * 0.62, i.minZ + 0.333],
          0.045,
          0.06,
          '+z',
          '#ffffff',
          'binderLabel'
        );
        b.cylinder(
          'metal',
          [x + w / 2, y + 0.065, i.minZ + 0.33],
          0.012,
          0.012,
          0.006,
          '#c4a050',
          8,
          'z'
        );
        x += w + 0.006;
        n++;
        if (n % 9 === 0) x += 0.06;
      }
    }
  for (const s of M.shelves) {
    plant(b, [(s.minX + s.maxX) / 2, 1.64, i.minZ + 0.18], 0.45, 7);
    // Vintage glass grain-sample jars with brass lids on left of top open shelf
    for (const [jx, fillCol] of [
      [s.minX + 0.11, '#cfa652'],
      [s.minX + 0.23, '#e6dfd0'],
    ] as const) {
      b.cylinder('satin', [jx, 1.645, i.minZ + 0.19], 0.036, 0.038, 0.11, fillCol, 12);
      b.cylinder('glass', [jx, 1.64, i.minZ + 0.19], 0.044, 0.046, 0.14, '#d9eef2', 14);
      b.cylinder('metal', [jx, 1.78, i.minZ + 0.19], 0.047, 0.047, 0.02, '#c4a050', 14);
    }
    // Leather-bound mill reference volumes braced by a stepped brushed-brass bookend on right of top shelf
    b.span(
      'metal',
      [s.maxX - 0.29, 1.64, i.minZ + 0.1],
      [s.maxX - 0.275, 1.82, i.minZ + 0.26],
      '#c4a050'
    );
    b.span(
      'metal',
      [s.maxX - 0.34, 1.64, i.minZ + 0.1],
      [s.maxX - 0.275, 1.652, i.minZ + 0.26],
      '#c4a050'
    );
    for (const [k, bkCol, bkH] of [
      [0, '#5c2824', 0.26],
      [1, '#1f3e5a', 0.24],
      [2, '#2f5242', 0.27],
    ] as const) {
      const bx0 = s.maxX - 0.27 + k * 0.068;
      b.rspan(
        'satin',
        [bx0, 1.64, i.minZ + 0.07],
        [bx0 + 0.06, 1.64 + bkH, i.minZ + 0.29],
        bkCol,
        0.005,
        1
      );
      b.span(
        'metal',
        [bx0 + 0.008, 1.64 + bkH - 0.055, i.minZ + 0.288],
        [bx0 + 0.052, 1.64 + bkH - 0.045, i.minZ + 0.294],
        '#c4a050'
      );
    }
    // Archival box with lid rim & label + tied rolled mill blueprint tubes on bookcase top (y = 2.0)
    b.span(
      'satin',
      [s.minX + 0.05, 2.0, i.minZ + 0.03],
      [s.minX + 0.4, 2.2, i.minZ + 0.33],
      '#b4997a'
    );
    b.span(
      'satin',
      [s.minX + 0.042, 2.165, i.minZ + 0.024],
      [s.minX + 0.408, 2.208, i.minZ + 0.336],
      '#9f8465'
    );
    b.span(
      'paint',
      [s.minX + 0.14, 2.06, i.minZ + 0.33],
      [s.minX + 0.31, 2.13, i.minZ + 0.335],
      '#f4f0e4'
    );
    for (const [rx, ry] of [
      [s.maxX - 0.32, 2.036],
      [s.maxX - 0.22, 2.036],
      [s.maxX - 0.27, 2.11],
    ] as const) {
      b.cylinder('paint', [rx, ry, i.minZ + 0.05], 0.034, 0.034, 0.28, '#ebe5d6', 12, 'z');
      b.cylinder('satin', [rx, ry, i.minZ + 0.175], 0.036, 0.036, 0.032, '#234a78', 12, 'z');
    }
  }
  // On the desk: forest-green leather blotter pad, brass nameplate, bevelled monitor, keyboard, mouse, mugs, open mill ledger, brass pen-stand, lamp & phone.
  const top = d.top;
  b.rspan(
    'satin',
    [d.x - 0.36, top, d.z - 0.28],
    [d.x + 0.4, top + 0.006, d.z + 0.06],
    '#22443a',
    0.002,
    1
  );
  for (const [bx2, bz2] of [
    [d.x - 0.35, d.z - 0.27],
    [d.x + 0.39, d.z - 0.27],
    [d.x - 0.35, d.z + 0.05],
    [d.x + 0.39, d.z + 0.05],
  ] as const) {
    b.span(
      'metal',
      [bx2 - 0.015, top + 0.004, bz2 - 0.015],
      [bx2 + 0.015, top + 0.009, bz2 + 0.015],
      '#c2a054'
    );
  }
  // Visitor-facing walnut & brushed-brass manager nameplate wedge on front desk edge
  b.rspan(
    'oak',
    [d.x - 0.11, top, d.z + 0.315],
    [d.x + 0.11, top + 0.044, d.z + 0.375],
    '#4d321f',
    0.006,
    1
  );
  b.box('metal', [d.x, top + 0.025, d.z + 0.378], [0.19, 0.026, 0.006], '#c8a452', 0, -0.22);
  // Stepped walnut & brushed-brass pen-stand with coloured pens beside desk lamp
  const penX = d.x - 0.33;
  const penZ = d.z + 0.24;
  b.rspan(
    'oak',
    [penX - 0.055, top, penZ - 0.055],
    [penX + 0.085, top + 0.014, penZ + 0.055],
    '#523522',
    0.004,
    1
  );
  b.cylinder('metal', [penX, top + 0.014, penZ], 0.036, 0.034, 0.095, '#b89448', 14);
  b.box('metal', [penX + 0.058, top + 0.022, penZ], [0.009, 0.009, 0.095], '#c8a452', 0.12);
  b.box(
    'satin',
    [penX - 0.012, top + 0.124, penZ - 0.006],
    [0.009, 0.075, 0.009],
    '#2350a0',
    0.1,
    0.18
  );
  b.box(
    'satin',
    [penX + 0.011, top + 0.119, penZ + 0.008],
    [0.009, 0.07, 0.009],
    '#b5352b',
    -0.14,
    -0.16
  );
  b.box('satin', [penX, top + 0.129, penZ + 0.012], [0.008, 0.08, 0.008], '#d8b24c', 0.06, -0.12);
  // Visitor glazed cream & forest-teal ceramic coffee mug with curved handle on cork coaster (foreground desk edge)
  const vmX = d.x - 0.175;
  const vmZ = d.z + 0.32;
  b.cylinder('oak', [vmX, top, vmZ], 0.048, 0.048, 0.006, '#a67b4c', 12);
  b.cylinder('satin', [vmX, top + 0.006, vmZ], 0.038, 0.035, 0.086, '#f4efe4', 14);
  b.cylinder('satin', [vmX, top + 0.034, vmZ], 0.039, 0.039, 0.016, '#2f5d5a', 14);
  b.cylinder(
    'satin',
    [vmX, top + (SOFT ? 0.0895 : 0.086), vmZ],
    0.032,
    0.032,
    0.004,
    '#4a2c1a',
    12
  );
  b.torus(
    'satin',
    [vmX, top + 0.048, vmZ + 0.036],
    0.021,
    0.0055,
    Math.PI,
    '#f4efe4',
    [0, -Math.PI / 2, -Math.PI / 2],
    6,
    10
  );
  // Open leather-bound mill ledger resting over shift sheets with cream double-page spread, ruled lines, ribbon & brass pen
  b.rspan(
    'satin',
    [d.x - 0.74, top + 0.034, d.z - 0.25],
    [d.x - 0.44, top + 0.052, d.z + 0.02],
    '#5a2e26',
    0.005,
    1
  );
  b.span(
    'paint',
    [d.x - 0.725, top + 0.052, d.z - 0.238],
    [d.x - 0.594, top + 0.062, d.z + 0.006],
    '#f6f1e4'
  );
  b.span(
    'paint',
    [d.x - 0.586, top + 0.052, d.z - 0.238],
    [d.x - 0.455, top + 0.062, d.z + 0.006],
    '#f6f1e4'
  );
  b.span(
    'satin',
    [d.x - 0.594, top + 0.052, d.z - 0.238],
    [d.x - 0.586, top + 0.059, d.z + 0.006],
    '#3e221b'
  );
  for (let rl = 0; rl < 4; rl += 1) {
    const rz = d.z - 0.195 + rl * 0.048;
    b.span(
      'satin',
      [d.x - 0.705, top + 0.062, rz],
      [d.x - 0.615, top + 0.064, rz + 0.008],
      '#636e76'
    );
    b.span(
      'satin',
      [d.x - 0.568, top + 0.062, rz],
      [d.x - 0.48, top + 0.064, rz + 0.008],
      '#636e76'
    );
  }
  b.span(
    'fabric',
    [d.x - 0.55, top + 0.062, d.z - 0.23],
    [d.x - 0.535, top + 0.066, d.z + 0.015],
    '#a8322c'
  );
  b.box('metal', [d.x - 0.47, top + 0.068, d.z - 0.1], [0.009, 0.009, 0.135], '#c8a452', 0.24);
  b.rspan(
    'satin',
    [d.x - 0.11, top, d.z + 0.12],
    [d.x + 0.11, top + 0.014, d.z + 0.3],
    '#2b2d30',
    0.005,
    1
  );
  b.rspan(
    'satin',
    [d.x - 0.024, top + 0.014, d.z + 0.22],
    [d.x + 0.024, top + 0.22, d.z + 0.252],
    '#2b2d30',
    0.006,
    1
  );
  b.rspan(
    'satin',
    [d.x - 0.31, top + 0.18, d.z + 0.2],
    [d.x + 0.31, top + 0.54, d.z + 0.236],
    '#1d2023',
    0.012,
    2
  );
  // Rear brushed-aluminum VESA mount plate & ventilation strip on the visitor-facing back of the monitor
  b.rspan(
    'metal',
    [d.x - 0.075, top + 0.3, d.z + 0.234],
    [d.x + 0.075, top + 0.42, d.z + 0.244],
    '#7c848a',
    0.006,
    1
  );
  b.span(
    'metal',
    [d.x - 0.055, top + 0.48, d.z + 0.236],
    [d.x + 0.055, top + 0.494, d.z + 0.241],
    '#a8b0b6'
  );
  b.span(
    'satin',
    [d.x - 0.22, top + 0.445, d.z + 0.236],
    [d.x + 0.22, top + 0.456, d.z + 0.239],
    '#121518'
  );
  b.quad('screen', [d.x, top + 0.36, d.z + 0.197], 0.58, 0.33, '-z', '#ffffff', 'monitor');
  b.rspan(
    'satin',
    [d.x - 0.22, top, d.z - 0.22],
    [d.x + 0.22, top + 0.018, d.z - 0.08],
    '#3a3f43',
    0.005,
    1
  );
  b.rspan(
    'satin',
    [d.x + 0.3, top, d.z - 0.18],
    [d.x + 0.36, top + 0.024, d.z - 0.095],
    '#3a3f43',
    0.01,
    2
  );
  b.cylinder('satin', [d.x + 0.5, top, d.z - 0.12], 0.045, 0.042, 0.1, '#f4efe4', 16);
  b.cylinder('satin', [d.x + 0.5, top + 0.03, d.z - 0.12], 0.046, 0.046, 0.02, '#2f5d5a', 16);
  // `endHall`: what is in a cup stands a hair over its closed top, or it flickers or is hidden.
  b.cylinder(
    'satin',
    [d.x + 0.5, top + (SOFT ? 0.0975 : 0.088), d.z - 0.12],
    0.04,
    0.04,
    0.004,
    '#4a2c1a',
    14
  );
  b.torus(
    'satin',
    [d.x + 0.544, top + 0.054, d.z - 0.12],
    0.024,
    0.006,
    Math.PI,
    '#f4efe4',
    [0, 0, -Math.PI / 2],
    6,
    10
  );
  b.span('paint', [d.x - 0.74, top, d.z - 0.25], [d.x - 0.44, top + 0.03, d.z + 0.02], '#f8f6ef');
  b.span(
    'paint',
    [d.x - 0.73, top + 0.03, d.z - 0.24],
    [d.x - 0.45, top + 0.034, d.z + 0.015],
    '#fbf3c8'
  );
  // Articulated architect desk lamp with brass knuckle joints and cleanly connected arms.
  const lx = d.x - 0.7;
  b.cylinder('satin', [lx, top, d.z + 0.26], 0.072, 0.084, 0.022, '#2b2d30', 18);
  b.cylinder('metal', [lx, top + 0.022, d.z + 0.26], 0.018, 0.022, 0.024, '#b08d57', 12);
  b.box('satin', [lx, top + 0.15, d.z + 0.285], [0.016, 0.23, 0.016], '#2b2d30', 0, 0.22);
  b.cylinder('metal', [lx - 0.015, top + 0.26, d.z + 0.31], 0.016, 0.016, 0.03, '#b08d57', 12, 'x');
  b.box('satin', [lx, top + 0.338, d.z + 0.175], [0.016, 0.016, 0.31], '#2b2d30', 0, 0.52);
  b.cylinder('metal', [lx, top + 0.415, d.z + 0.04], 0.018, 0.02, 0.03, '#b08d57', 12);
  if (ROOM_CRAFT_ON) drawDeskLampHead(b.shape.bind(b), [lx, top + 0.318, d.z + 0.04], '#2f5d5a');
  else {
    // ART B19: this shut shade goes when B19 is on for good.
    b.cylinder('satin', [lx, top + 0.31, d.z + 0.04], 0.032, 0.085, 0.11, '#2f5d5a', 18);
    b.quad('lamp', [lx, top + 0.312, d.z + 0.04], 0.13, 0.13, '-y', '#ffd9a0');
  }
  // Slanted office desk telephone with LCD strip and cradled curved handset.
  b.rbox(
    'satin',
    [d.x + 0.65, top + 0.032, d.z + 0.2],
    [0.19, 0.048, 0.18],
    '#26292c',
    0.01,
    2,
    0,
    -0.2
  );
  b.box('satin', [d.x + 0.68, top + 0.06, d.z + 0.235], [0.085, 0.008, 0.045], '#6b7e86', 0, -0.2);
  b.box('satin', [d.x + 0.68, top + 0.045, d.z + 0.155], [0.085, 0.008, 0.068], '#464d52', 0, -0.2);
  b.rbox(
    'satin',
    [d.x + 0.59, top + 0.072, d.z + 0.2],
    [0.036, 0.024, 0.175],
    '#1b1d20',
    0.01,
    2,
    0,
    -0.2
  );
  for (const dz of [-0.065, 0.065])
    b.rbox(
      'satin',
      [d.x + 0.59, top + 0.056 + dz * 0.2, d.z + 0.2 + dz],
      [0.046, 0.024, 0.048],
      '#1b1d20',
      0.01,
      2,
      0,
      -0.2
    );
  plant(b, [d.x - 0.5, top, d.z + 0.28], 0.25, 8);
  framedPrint(b, [d.x + 0.35, top + 0.1, d.z + 0.3], '-z', 0.12, 0.09, 'photoSilos');
  // On the walls: a photograph of the roller hall and the mill plan over the credenza, brass picture hoods, award certificates & calendar.
  framedPrint(b, [12.62, 1.6, i.minZ], '+z', 0.56, 0.42, 'photoRollerHall');
  framedPrint(b, [13.68, 1.6, i.minZ], '+z', 0.56, 0.42, 'millPlan', '#2b2d30');
  // Slim brushed-brass gallery picture-light hoods mounted cleanly above both south-wall framed prints
  for (const plX of [12.62, 13.68] as const) {
    b.rspan(
      'metal',
      [plX - 0.05, 1.88, i.minZ],
      [plX + 0.05, 1.92, i.minZ + 0.018],
      '#b89448',
      0.004,
      1
    );
    b.cylinder('metal', [plX, 1.9, i.minZ + 0.018], 0.008, 0.008, 0.095, '#b89448', 8, 'z');
    b.cylinder('metal', [plX - 0.13, 1.9, i.minZ + 0.11], 0.016, 0.016, 0.26, '#c4a050', 12, 'x');
  }
  // Two framed Mill Quality & Safety Award Certificates mounted on south wall above filing cabinet
  for (const [cx2, hdrCol] of [
    [15.74, '#1f3e6e'],
    [16.14, '#245848'],
  ] as const) {
    b.rspan(
      'oak',
      [cx2 - 0.145, 1.75, i.minZ],
      [cx2 + 0.145, 2.13, i.minZ + 0.022],
      '#3e2c1e',
      0.005,
      1
    );
    b.span(
      'metal',
      [cx2 - 0.125, 1.77, i.minZ + 0.021],
      [cx2 + 0.125, 2.11, i.minZ + 0.025],
      '#c2a052'
    );
    b.span(
      'paint',
      [cx2 - 0.115, 1.78, i.minZ + 0.025],
      [cx2 + 0.115, 2.1, i.minZ + 0.028],
      '#f2ebda'
    );
    b.span(
      'satin',
      [cx2 - 0.095, 2.02, i.minZ + 0.028],
      [cx2 + 0.095, 2.065, i.minZ + 0.031],
      hdrCol
    );
    for (const ly of [1.97, 1.93, 1.89] as const) {
      b.span(
        'satin',
        [cx2 - 0.08, ly, i.minZ + 0.028],
        [cx2 + 0.08, ly + 0.012, i.minZ + 0.031],
        '#4b555c'
      );
    }
    b.cylinder('metal', [cx2, 1.835, i.minZ + 0.029], 0.026, 0.026, 0.006, '#c8a246', 12, 'z');
    b.span(
      'fabric',
      [cx2 - 0.016, 1.795, i.minZ + 0.028],
      [cx2 - 0.003, 1.828, i.minZ + 0.031],
      '#9c2f2a'
    );
    b.span(
      'fabric',
      [cx2 + 0.003, 1.795, i.minZ + 0.028],
      [cx2 + 0.016, 1.828, i.minZ + 0.031],
      '#9c2f2a'
    );
  }
  b.quad('print', [i.minX + 0.004, 1.55, -29.5], 0.3, 0.3, '+x', '#ffffff', 'calendar');
  plant(b, [i.minX + 0.36, F, i.maxZ - 0.36], 1.15, 2, true);
  plant(b, [(fl.minX + fl.maxX) / 2, 1.32, (fl.minZ + fl.maxZ) / 2], 0.4, 6);
  // Faceted trailing-vine foliage clusters softening the potted plants on shelf #2, filing cabinet & desk
  for (const [px2, py2, pz2] of [
    [(M.shelves[1].minX + M.shelves[1].maxX) / 2, 1.84, i.minZ + 0.22],
    [(fl.minX + fl.maxX) / 2, 1.5, (fl.minZ + fl.maxZ) / 2],
    [d.x - 0.5, top + 0.14, d.z + 0.28],
  ] as const) {
    for (let v = 0; v < 5; v += 1) {
      const ang = (v / 5) * Math.PI * 2 + 0.4;
      const rx = Math.cos(ang);
      const rz = Math.sin(ang);
      b.dodeca(
        'foliage',
        [px2 + rx * 0.082, py2 - (v % 2) * 0.032, pz2 + rz * 0.082],
        [0.036, 0.02, 0.044],
        v % 2 === 0 ? '#346638' : '#4a7f46',
        [0.35, ang, 0.18]
      );
    }
  }
  // Turned-oak coat stand in the back-east corner between filing cabinet and report console,
  // draped with an olive-brown heritage tweed jacket and white Mill Manager safety hard hat.
  const csX = 16.18;
  const csZ = -33.48;
  for (let k = 0; k < 4; k += 1) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(
      'oak',
      [csX + Math.sin(a) * 0.105, F + 0.035, csZ + Math.cos(a) * 0.105],
      [0.036, 0.048, 0.22],
      '#5c3c24',
      a
    );
  }
  b.cylinder('oak', [csX, F + 0.04, csZ], 0.026, 0.04, 1.72, '#69452a', 12);
  b.cylinder('metal', [csX, F + 0.85, csZ], 0.032, 0.032, 0.026, '#c4a050', 12);
  b.cylinder('metal', [csX, F + 1.56, csZ], 0.032, 0.032, 0.032, '#c4a050', 12);
  b.dodeca('oak', [csX, F + 1.78, csZ], [0.036, 0.042, 0.036], '#5c3c24');
  for (let k = 0; k < 4; k += 1) {
    const a = (k / 4) * Math.PI * 2 + 0.4;
    b.box(
      'metal',
      [csX + Math.sin(a) * 0.068, F + 1.62, csZ + Math.cos(a) * 0.068],
      [0.012, 0.012, 0.12],
      '#c4a050',
      a,
      -0.45
    );
  }
  // Hanging olive-brown heritage tweed jacket draped on the room-facing hooks of the coat stand
  b.rbox(
    'fabric',
    [csX - 0.09, F + 1.46, csZ + 0.08],
    [0.18, 0.22, 0.26],
    '#584e3d',
    0.034,
    2,
    -0.55
  );
  b.rbox(
    'fabric',
    [csX - 0.1, F + 1.15, csZ + 0.09],
    [0.16, 0.44, 0.28],
    '#524838',
    0.03,
    2,
    -0.55
  );
  b.rbox(
    'fabric',
    [csX - 0.14, F + 1.42, csZ + 0.12],
    [0.08, 0.22, 0.09],
    '#3d362a',
    0.014,
    1,
    -0.55
  );
  b.rbox(
    'fabric',
    [csX - 0.15, F + 1.09, csZ + 0.14],
    [0.09, 0.08, 0.11],
    '#463e30',
    0.01,
    1,
    -0.55
  );
  // Crisp white Mill Manager safety hard hat perched on the upper front-right hook
  b.cylinder('satin', [csX + 0.04, F + 1.66, csZ + 0.07], 0.125, 0.132, 0.016, '#f2f0e8', 16);
  b.dome('satin', [csX + 0.04, F + 1.672, csZ + 0.07], 0.108, '#f2f0e8');
  b.rbox(
    'satin',
    [csX + 0.04, F + 1.775, csZ + 0.07],
    [0.026, 0.02, 0.16],
    '#e6e4dc',
    0.006,
    1,
    -0.4
  );
  // East wall craft beneath KPI whiteboard: two-tier oak report console, fluted cream radiator & tall ceramic floor planter
  // (single wall clock kept centered on the south back wall above the framed prints).
  // Low oak & steel mill-report console neatly beneath the KPI whiteboard (z in [-32.95, -31.55])
  b.span('oak', [wx - 0.36, 0.64, -32.95], [wx - 0.02, 0.68, -31.55], C.oak);
  b.span('oak', [wx - 0.35, 0.24, -32.92], [wx - 0.03, 0.27, -31.58], '#d2ae84');
  for (const lz of [-32.91, -31.59] as const) {
    for (const lx2 of [wx - 0.34, wx - 0.05] as const) {
      b.span('satin', [lx2 - 0.016, F, lz - 0.016], [lx2 + 0.016, 0.64, lz + 0.016], C.darkSteel);
    }
  }
  // Yellow safety hard hat, stacked shift binders & clipboard resting on the report console
  b.cylinder('satin', [wx - 0.19, 0.68, -32.68], 0.115, 0.128, 0.024, '#e0a922', 14);
  b.rbox('satin', [wx - 0.19, 0.745, -32.68], [0.19, 0.12, 0.21], '#e0a922', 0.055, 2);
  b.span('satin', [wx - 0.26, 0.68, -32.25], [wx - 0.08, 0.72, -31.98], '#21456b');
  b.span('satin', [wx - 0.25, 0.72, -32.23], [wx - 0.09, 0.755, -32.0], '#2f6d4f');
  b.span('oak', [wx - 0.28, 0.68, -31.86], [wx - 0.1, 0.694, -31.64], '#9e7044');
  b.span('satin', [wx - 0.26, 0.694, -31.84], [wx - 0.12, 0.7, -31.66], '#f5f2e9');
  for (let k = 0; k < 5; k += 1) {
    b.span(
      'satin',
      [wx - 0.28, 0.27, -32.82 + k * 0.09],
      [wx - 0.06, 0.52, -32.76 + k * 0.09],
      k % 2 === 0 ? '#2b4f78' : '#964234'
    );
  }
  // Stacked oak In/Out letter trays with shift paperwork & brass-lidded wheat jar on lower report console shelf
  for (const ty of [0.27, 0.37] as const) {
    b.rspan('oak', [wx - 0.31, ty, -32.26], [wx - 0.07, ty + 0.048, -31.92], '#8f643c', 0.005, 1);
    b.span('paint', [wx - 0.29, ty + 0.048, -32.24], [wx - 0.09, ty + 0.064, -31.94], '#f4efe2');
  }
  for (const lz of [-32.24, -31.94] as const) {
    b.span('metal', [wx - 0.29, 0.318, lz - 0.008], [wx - 0.275, 0.37, lz + 0.008], '#b89448');
    b.span('metal', [wx - 0.1, 0.318, lz - 0.008], [wx - 0.085, 0.37, lz + 0.008], '#b89448');
  }
  b.cylinder('satin', [wx - 0.19, 0.275, -31.74], 0.042, 0.044, 0.125, '#cfa652', 12);
  b.cylinder('glass', [wx - 0.19, 0.27, -31.74], 0.05, 0.052, 0.155, '#d9eef2', 14);
  b.cylinder('metal', [wx - 0.19, 0.425, -31.74], 0.054, 0.054, 0.022, '#c4a050', 14);
  // Fluted cream convector radiator mounted cleanly on east wall between report console & floor palm
  const mRadX0 = wx - 0.095;
  const mRadX1 = wx - 0.022;
  b.rspan('paint', [mRadX0, 0.18, -31.42], [mRadX1, 0.72, -30.78], '#ebe6da', 0.012, 1);
  for (let rf = 0; rf < 7; rf += 1) {
    const rz = -31.36 + rf * 0.086;
    b.span(
      'satin',
      [mRadX0 - 0.008, 0.21, rz - 0.012],
      [mRadX0 + 0.004, 0.69, rz + 0.012],
      '#d6d0c2'
    );
  }
  b.span('satin', [mRadX0 + 0.008, 0.72, -31.4], [mRadX1 - 0.008, 0.734, -30.8], '#3b4247');
  for (const bz of [-31.3, -30.9] as const) {
    b.span('metal', [mRadX1 - 0.004, 0.3, bz - 0.014], [wx, 0.6, bz + 0.014], '#9ea6aa');
  }
  b.cylinder('metal', [mRadX0 + 0.036, F, -31.46], 0.011, 0.011, 0.26, '#c7ccce', 8);
  b.cylinder('metal', [mRadX0 + 0.036, 0.25, -31.46], 0.013, 0.013, 0.05, '#c7ccce', 8, 'z');
  b.cylinder('satin', [mRadX0 + 0.036, 0.28, -31.48], 0.02, 0.017, 0.05, '#f2eee4', 10);
  b.cylinder('metal', [mRadX0 + 0.036, F, -30.74], 0.011, 0.011, 0.24, '#c7ccce', 8);
  b.cylinder('metal', [mRadX0 + 0.036, 0.23, -30.79], 0.013, 0.013, 0.05, '#c7ccce', 8, 'z');
  // Tall ribbed cream-ceramic indoor floor planter with lush two-tier parlour palm beneath wall clock
  const fpX = wx - 0.36;
  const fpZ = -30.52;
  b.cylinder('satin', [fpX, F, fpZ], 0.19, 0.155, 0.38, '#e3ddd0', 16);
  b.cylinder('satin', [fpX, F + 0.35, fpZ], 0.205, 0.2, 0.045, '#c69e6d', 16);
  b.cylinder('fabric', [fpX, F + 0.37, fpZ], 0.175, 0.175, 0.02, '#4a3626', 14);
  // ART finRooms: the card palm goes when finRooms is on for good.
  if (LIVED_IN) palm((g, colour) => b.shape('foliage', g, colour), [fpX, F + 0.38, fpZ], 0.62, 3);
  for (let f = LIVED_IN ? 10 : 0; f < 10; f += 1) {
    const isOuter = f < 6;
    const ang = ((isOuter ? f : f - 6) / (isOuter ? 6 : 4)) * Math.PI * 2 + (isOuter ? 0.2 : 0.75);
    const h = isOuter ? 0.38 + (f % 3) * 0.1 : 0.62 + (f % 2) * 0.12;
    const spread = isOuter ? 0.19 : 0.12;
    const rx = Math.cos(ang);
    const rz = Math.sin(ang);
    b.box(
      'foliage',
      [fpX + rx * (spread * 0.35), F + 0.38 + h * 0.45, fpZ + rz * (spread * 0.35)],
      [0.016, h, 0.016],
      '#35552e',
      ang,
      isOuter ? 0.3 : 0.16
    );
    b.rbox(
      'foliage',
      [fpX + rx * (spread * 0.85), F + 0.38 + h * 0.86, fpZ + rz * (spread * 0.85)],
      [0.085, 0.016, 0.17],
      f % 2 === 0 ? '#2b5e34' : '#3d7442',
      0.006,
      1,
      ang,
      isOuter ? 0.48 : 0.28
    );
    b.rbox(
      'foliage',
      [fpX + rx * (spread * 1.38), F + 0.38 + h * 0.78, fpZ + rz * (spread * 1.38)],
      [0.06, 0.014, 0.13],
      f % 2 === 0 ? '#3c7240' : '#4d874e',
      0.005,
      1,
      ang,
      isOuter ? 0.78 : 0.56
    );
  }
  // Tuck the wastebasket behind the desk corner, clear of the open end.
  const wbX = d.x + 1.04;
  const wbZ = d.z - 0.65;
  b.cylinder('satin', [wbX, F, wbZ], 0.132, 0.112, 0.31, '#283035', 14);
  b.cylinder('metal', [wbX, F + 0.305, wbZ], 0.138, 0.136, 0.018, '#b89448', 14);
  for (let r = 0; r < 6; r += 1) {
    const a = (r / 6) * Math.PI * 2;
    b.box(
      'satin',
      [wbX + Math.cos(a) * 0.125, F + 0.155, wbZ + Math.sin(a) * 0.125],
      [0.012, 0.28, 0.012],
      '#1c2226',
      a
    );
  }
  b.dodeca(
    'paint',
    [wbX - 0.03, F + 0.265, wbZ - 0.02],
    [0.044, 0.04, 0.042],
    '#f4f0e4',
    [0.4, 0.3, 0.2]
  );
  b.dodeca(
    'paint',
    [wbX + 0.035, F + 0.255, wbZ + 0.025],
    [0.038, 0.036, 0.04],
    '#ece6d6',
    [-0.3, 0.7, 0.1]
  );
  // Round Brushed-Brass & Cream Office Wall Clock centered on the south back wall above both framed prints
  // Strictly Z-separated layers facing +z (bezel -> collar -> dial -> pips -> hands -> cap).
  if (CLOCKS_RUN) drawRoomClock(b.shape.bind(b), 'manager');
  else {
    // ART A18: the stopped clock goes when A18 is on for good.
    const mClkX = 13.15;
    const mClkY = 2.34;
    const mClkZ = i.minZ + 0.004;
    b.cylinder('satin', [mClkX, mClkY, mClkZ], 0.19, 0.19, 0.03, '#c4a050', 24, 'z');
    b.cylinder('satin', [mClkX, mClkY, mClkZ + 0.03], 0.174, 0.174, 0.006, '#9d7b38', 24, 'z');
    b.cylinder('paint', [mClkX, mClkY, mClkZ + 0.036], 0.164, 0.164, 0.006, '#f6f1e4', 24, 'z');
    for (let h = 0; h < 12; h += 1) {
      const ang = (h / 12) * Math.PI * 2;
      const isQ = h % 3 === 0;
      const rad = 0.135;
      const hw = isQ ? 0.009 : 0.0045;
      b.span(
        'satin',
        [mClkX + Math.sin(ang) * rad - hw, mClkY + Math.cos(ang) * rad - hw, mClkZ + 0.042],
        [mClkX + Math.sin(ang) * rad + hw, mClkY + Math.cos(ang) * rad + hw, mClkZ + 0.046],
        isQ ? '#1f282c' : '#6b7278'
      );
    }
    b.box(
      'satin',
      [mClkX + 0.028, mClkY + 0.035, mClkZ + 0.049],
      [0.008, 0.115, 0.004],
      '#1b2226',
      0,
      0,
      -0.68
    );
    b.box(
      'satin',
      [mClkX - 0.025, mClkY + 0.015, mClkZ + 0.054],
      [0.011, 0.078, 0.004],
      '#1b2226',
      0,
      0,
      1.02
    );
    b.cylinder('satin', [mClkX, mClkY, mClkZ + 0.056], 0.014, 0.014, 0.008, '#c4a050', 12, 'z');
  }
  // North packing-floor windowsill craft (y = 0.854, z in [-28.8125, -28.6925]):
  // MillOS safety-yellow hard hat, potted faceted succulent in teal planter, and stacked cloth-bound mill ledgers.
  const sillY = 0.854;
  b.local([11.92, sillY, -28.786], 0.22, (l) => {
    l.cylinder('satin', [0, 0, 0], 0.09, 0.092, 0.014, '#eab308', 18);
    l.rbox('satin', [0.092, 0.009, 0], [0.058, 0.012, 0.124], '#eab308', 0.005, 1, 0, 0, -0.08);
    l.dome('satin', [0, 0.012, 0], 0.086, '#eab308');
    l.rbox('satin', [0, 0.094, 0], [0.145, 0.018, 0.024], '#d9a106', 0.006, 1);
    l.span('satin', [0.084, 0.032, -0.022], [0.091, 0.058, 0.022], '#2f5d5a');
  });
  const sucX = 12.86;
  const sucZ = -28.754;
  b.cylinder('satin', [sucX, sillY, sucZ], 0.056, 0.052, 0.01, '#efe7d6', 14);
  b.cylinder('satin', [sucX, sillY + 0.01, sucZ], 0.055, 0.043, 0.078, '#2f6b68', 14);
  b.cylinder('satin', [sucX, sillY + 0.076, sucZ], 0.057, 0.056, 0.014, '#d9cbb4', 14);
  b.cylinder('fabric', [sucX, sillY + 0.084, sucZ], 0.048, 0.048, 0.008, C.soil, 12);
  for (let k = 0; k < 7; k += 1) {
    const a = (k / 7) * Math.PI * 2;
    b.dodeca(
      'foliage',
      [sucX + Math.cos(a) * 0.034, sillY + 0.104, sucZ + Math.sin(a) * 0.034],
      [0.026, 0.013, 0.018],
      k % 2 === 0 ? '#528264' : '#6a9978',
      [0.24, -a, 0.28]
    );
  }
  for (let k = 0; k < 5; k += 1) {
    const a = (k / 5) * Math.PI * 2 + 0.4;
    b.dodeca(
      'foliage',
      [sucX + Math.cos(a) * 0.018, sillY + 0.122, sucZ + Math.sin(a) * 0.018],
      [0.019, 0.014, 0.015],
      '#7eab87',
      [0.45, -a, 0.35]
    );
  }
  b.dodeca(
    'foliage',
    [sucX, sillY + 0.132, sucZ],
    [0.014, 0.013, 0.014],
    '#9bc29e',
    [0.2, 0.4, 0.1]
  );
  // Stacked pair of cloth-bound Mill Production Ledgers with brass bookmark ribbon on east window bay
  const lgX = 13.94;
  const lgZ = -28.754;
  b.rspan(
    'fabric',
    [lgX - 0.12, sillY, lgZ - 0.056],
    [lgX + 0.12, sillY + 0.034, lgZ + 0.056],
    '#2b5546',
    0.004,
    1
  );
  b.span(
    'paint',
    [lgX - 0.114, sillY + 0.005, lgZ - 0.059],
    [lgX + 0.114, sillY + 0.029, lgZ - 0.055],
    '#f2ebd9'
  );
  b.local([lgX, sillY + 0.034, lgZ], 0.07, (l) => {
    l.rspan('fabric', [-0.11, 0, -0.053], [0.11, 0.028, 0.053], '#782e2b', 0.004, 1);
    l.span('paint', [-0.104, 0.004, -0.056], [0.104, 0.024, -0.052], '#f5efe0');
    l.span('satin', [-0.048, 0.028, -0.022], [0.048, 0.031, 0.022], '#c4a050');
    l.span('fabric', [0.036, 0.012, -0.06], [0.05, 0.016, -0.048], '#c8a048');
    l.span('fabric', [0.036, -0.032, -0.064], [0.05, 0.014, -0.06], '#c8a048');
  });
  // Standing Oak Coat & Hi-Vis Vest Hat Stand tucked cleanly into the far-left south-west corner
  // Clear of left bookcase (-34.16), west window sill (-33.24), west wall skirting (10.702), and heritage rug (11.98).
  const lcX = 10.98;
  const lcZ = -33.76;
  for (let k = 0; k < 4; k += 1) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(
      'oak',
      [lcX + Math.sin(a) * 0.095, F + 0.032, lcZ + Math.cos(a) * 0.095],
      [0.034, 0.044, 0.19],
      '#7a5230',
      a
    );
  }
  b.cylinder('oak', [lcX, F + 0.036, lcZ], 0.024, 0.038, 1.68, '#8a5d36', 12);
  b.cylinder('satin', [lcX, F + 0.88, lcZ], 0.03, 0.03, 0.026, '#c4a050', 12);
  b.cylinder('satin', [lcX, F + 1.54, lcZ], 0.032, 0.032, 0.03, '#c4a050', 12);
  b.dodeca('oak', [lcX, F + 1.74, lcZ], [0.034, 0.04, 0.034], '#7a5230');
  for (let k = 0; k < 4; k += 1) {
    const a = (k / 4) * Math.PI * 2 + 0.35;
    b.box(
      'satin',
      [lcX + Math.sin(a) * 0.064, F + 1.6, lcZ + Math.cos(a) * 0.064],
      [0.012, 0.012, 0.115],
      '#c4a050',
      a,
      -0.46
    );
  }
  // Hanging MillOS Hi-Vis Safety Vest on room-facing east peg (+x/+z)
  b.rbox(
    'fabric',
    [lcX + 0.085, F + 1.32, lcZ + 0.065],
    [0.11, 0.48, 0.24],
    '#e6c32e',
    0.026,
    2,
    0.42
  );
  b.rbox(
    'fabric',
    [lcX + 0.085, F + 1.52, lcZ + 0.065],
    [0.115, 0.075, 0.2],
    '#253442',
    0.016,
    1,
    0.42
  );
  for (const ry of [F + 1.2, F + 1.36] as const) {
    b.box('satin', [lcX + 0.118, ry, lcZ + 0.082], [0.056, 0.036, 0.244], '#dce2e6', 0.42);
  }
  // Draped knitted Mill-Teal & ochre scarf on north peg & folded dark-navy jacket on back-west peg
  b.rbox(
    'fabric',
    [lcX - 0.02, F + 1.36, lcZ + 0.105],
    [0.095, 0.42, 0.068],
    '#2f5d5a',
    0.02,
    1,
    -0.18
  );
  b.box('fabric', [lcX - 0.02, F + 1.21, lcZ + 0.125], [0.098, 0.032, 0.036], '#c99840', -0.18);
  b.rbox(
    'fabric',
    [lcX - 0.08, F + 1.26, lcZ - 0.06],
    [0.13, 0.52, 0.22],
    '#26384d',
    0.028,
    2,
    -0.35
  );
  // Rolled Architectural Blueprint Tube Stand tucked cleanly beside right bookcase / credenza niche
  const bpX = 14.325;
  const bpZ = -34.18;
  b.cylinder('satin', [bpX, F, bpZ], 0.098, 0.102, 0.032, '#4a2d1e', 16);
  b.cylinder('fabric', [bpX, F + 0.032, bpZ], 0.102, 0.094, 0.42, '#8a5438', 16);
  for (const wy of [F + 0.12, F + 0.24, F + 0.36] as const) {
    b.cylinder('satin', [bpX, wy, bpZ], 0.104, 0.103, 0.02, '#a46a48', 16);
  }
  b.cylinder('satin', [bpX, F + 0.445, bpZ], 0.106, 0.104, 0.026, '#4a2d1e', 16);
  for (const [dx, dz, h, tubeCol, bandCol] of [
    [-0.036, -0.026, 0.74, '#f2ebdc', '#234a78'],
    [0.034, -0.024, 0.69, '#2a5788', '#c4a050'],
    [-0.028, 0.032, 0.78, '#2a5788', '#e6dfd0'],
    [0.032, 0.03, 0.72, '#efe7d6', '#8e382e'],
  ] as const) {
    b.cylinder('paint', [bpX + dx, F + 0.08, bpZ + dz], 0.025, 0.025, h - 0.08, tubeCol, 12);
    b.cylinder('satin', [bpX + dx, F + h - 0.14, bpZ + dz], 0.027, 0.027, 0.022, bandCol, 12);
    b.cylinder('satin', [bpX + dx, F + h - 0.004, bpZ + dz], 0.018, 0.018, 0.008, '#363c40', 10);
  }
  // Desk Brushed-Brass In-Tray with Stacked Work-Order Sheets & Brass Pen Cup (right desk corner)
  // Strictly clear of monitor, phone, mouse and manager coffee mug.
  const trX0 = d.x + 0.6;
  const trX1 = d.x + 0.82;
  const trZ0 = d.z - 0.37;
  const trZ1 = d.z - 0.18;
  b.span('satin', [trX0, top, trZ0], [trX1, top + 0.008, trZ1], '#b89448');
  b.span('satin', [trX0, top + 0.008, trZ0], [trX0 + 0.01, top + 0.044, trZ1], '#c4a050');
  b.span('satin', [trX1 - 0.01, top + 0.008, trZ0], [trX1, top + 0.044, trZ1], '#c4a050');
  b.span(
    'satin',
    [trX0 + 0.01, top + 0.008, trZ1 - 0.01],
    [trX1 - 0.01, top + 0.044, trZ1],
    '#c4a050'
  );
  b.span(
    'paint',
    [trX0 + 0.014, top + 0.008, trZ0 + 0.006],
    [trX1 - 0.014, top + 0.024, trZ1 - 0.014],
    '#dde8ef'
  );
  b.span(
    'paint',
    [trX0 + 0.016, top + 0.024, trZ0 + 0.01],
    [trX1 - 0.016, top + 0.036, trZ1 - 0.016],
    '#f6f2e6'
  );
  b.span(
    'satin',
    [trX0 + 0.024, top + 0.036, trZ1 - 0.042],
    [trX1 - 0.024, top + 0.039, trZ1 - 0.026],
    '#b83a32'
  );
  b.span(
    'satin',
    [trX0 + 0.06, top + 0.036, trZ0 + 0.04],
    [trX1 - 0.06, top + 0.046, trZ0 + 0.064],
    '#c4a050'
  );
  const pcX = d.x + 0.75;
  const pcZ = d.z - 0.06;
  b.cylinder('satin', [pcX, top, pcZ], 0.034, 0.031, 0.092, '#c4a050', 14);
  b.cylinder('satin', [pcX, top + 0.088, pcZ], 0.028, 0.028, 0.006, '#24292d', 12);
  b.box(
    'satin',
    [pcX - 0.01, top + 0.11, pcZ - 0.006],
    [0.008, 0.075, 0.008],
    '#1f3e6e',
    0.12,
    0.16
  );
  b.box(
    'satin',
    [pcX + 0.011, top + 0.106, pcZ + 0.007],
    [0.008, 0.072, 0.008],
    '#2f5d5a',
    -0.1,
    -0.14
  );
  b.box(
    'satin',
    [pcX - 0.002, top + 0.114, pcZ + 0.01],
    [0.007, 0.078, 0.007],
    '#b83a32',
    0.08,
    -0.12
  );
  b.box(
    'satin',
    [pcX + 0.012, top + 0.122, pcZ - 0.008],
    [0.014, 0.095, 0.004],
    '#d4b260',
    -0.25,
    0.14
  );
  b.layer = 'shell';
  panelLight(b, 12.3, -31.3);
  panelLight(b, 14.7, -32.6);
}

function buildMeetingRoom(b: FacilityBuilder) {
  b.glow = 1;
  const M = MEETING_ROOM;
  const i = M.interior;
  const F = FACILITY_FLOOR_TOP;
  const t = M.table;
  b.layer = 'fittings';
  // Bevelled conference table top, recessed aluminium cable box, and chamfered oak/steel pedestals.
  b.rspan(
    'oak',
    [t.x - t.halfX, t.top - 0.04, t.z - t.halfZ],
    [t.x + t.halfX, t.top, t.z + t.halfZ],
    C.oak,
    0.012,
    2
  );
  b.rspan(
    'metal',
    [t.x - 0.14, t.top - 0.002, t.z - 0.36],
    [t.x + 0.14, t.top + 0.006, t.z + 0.36],
    '#9aa0a3',
    0.002,
    1
  );
  b.span(
    'satin',
    [t.x - 0.11, t.top + 0.006, t.z - 0.32],
    [t.x + 0.11, t.top + 0.009, t.z + 0.32],
    '#2b2d30'
  );
  for (const sz of [-1, 1]) {
    const z = t.z + sz * (t.halfZ - 0.34);
    b.rspan(
      'oak',
      [t.x - 0.05, 0.055, z - 0.24],
      [t.x + 0.05, t.top - 0.04, z + 0.24],
      C.oak,
      0.016,
      2
    );
    b.rspan(
      'satin',
      [t.x - 0.36, F, z - 0.045],
      [t.x + 0.36, 0.055, z + 0.045],
      '#2b2d30',
      0.012,
      2
    );
  }
  b.rspan(
    'satin',
    [t.x - 0.03, 0.16, t.z - (t.halfZ - 0.34)],
    [t.x + 0.03, 0.22, t.z + (t.halfZ - 0.34)],
    '#2b2d30',
    0.008,
    1
  );
  // Woven bordered conference area rug beneath the meeting table and all six delegate chairs.
  b.rspan('fabric', [17.72, F, -33.32], [20.28, F + 0.004, -30.38], '#223544', 0.002, 1);
  b.span('fabric', [17.84, F + 0.004, -33.2], [20.16, F + 0.0065, -30.5], '#964a38');
  b.span('fabric', [17.9, F + 0.0065, -33.14], [20.1, F + 0.009, -30.56], '#cbc0aa');
  for (const rz of [-33.0, -30.72] as const) {
    b.span('fabric', [17.92, F + 0.009, rz - 0.035], [20.08, F + 0.011, rz + 0.035], '#364e5e');
  }
  FACILITY_SEATS.filter((s) => s.room === 'meeting-room').forEach((s, k) =>
    b.local(s.position, s.rotation, (l) =>
      diningChair(l, SEAT_SHELLS[(k + 2) % SEAT_SHELLS.length])
    )
  );
  const sb = M.sideboard;
  b.rspan('oak', [sb.minX, 0.06, sb.minZ], [sb.maxX, 0.8, sb.maxZ], C.oak, 0.01, 2);
  b.span(
    'satin',
    [sb.minX + 0.04, F, sb.minZ + 0.04],
    [sb.maxX - 0.04, 0.06, sb.maxZ - 0.04],
    '#2b2d30'
  );
  for (let k = 0; k < 4; k++) {
    const dx0 = sb.minX + 0.01 + k * 0.6;
    const dx1 = sb.minX + (k + 1) * 0.6 - 0.01;
    b.rspan('oak', [dx0, 0.09, sb.maxZ], [dx1, 0.77, sb.maxZ + 0.014], '#d4b088', 0.005, 1);
    const hx = k % 2 === 0 ? dx1 - 0.065 : dx0 + 0.065;
    b.cylinder('metal', [hx, 0.56, sb.maxZ + 0.028], 0.007, 0.007, 0.12, '#b08d57', 8);
    for (const hy of [0.575, 0.665])
      b.cylinder('metal', [hx, hy, sb.maxZ + 0.012], 0.005, 0.005, 0.018, '#b08d57', 6, 'z');
  }
  // Acoustic wall timber-slat accent panel framing the presentation screen on the south wall
  // (split cleanly around the TV bezel [18.30..19.70, 1.13..1.95] so zero slats overlap the screen).
  const apMinX = 18.12;
  const apMaxX = 20.22;
  const tvCutMinX = 18.3;
  const tvCutMaxX = 19.7;
  const tvCutMinY = 1.13;
  const tvCutMaxY = 1.95;
  // Dark acoustic felt backing in 4 non-overlapping panels around the TV cutout
  b.span('fabric', [apMinX, 0.81, i.minZ + 0.002], [tvCutMinX, 2.48, i.minZ + 0.01], '#242b30');
  b.span('fabric', [tvCutMaxX, 0.81, i.minZ + 0.002], [apMaxX, 2.48, i.minZ + 0.01], '#242b30');
  b.span(
    'fabric',
    [tvCutMinX, 0.81, i.minZ + 0.002],
    [tvCutMaxX, tvCutMinY, i.minZ + 0.01],
    '#242b30'
  );
  b.span(
    'fabric',
    [tvCutMinX, tvCutMaxY, i.minZ + 0.002],
    [tvCutMaxX, 2.48, i.minZ + 0.01],
    '#242b30'
  );
  // Vertical warm-oak acoustic battens with dark-oak top and bottom capping rails
  b.span('oak', [apMinX - 0.01, 2.48, i.minZ], [apMaxX + 0.01, 2.515, i.minZ + 0.03], '#6a482c');
  b.span('oak', [apMinX - 0.01, 0.8, i.minZ], [apMaxX + 0.01, 0.822, i.minZ + 0.03], '#6a482c');
  for (let sx = apMinX + 0.02; sx <= apMaxX - 0.03; sx += 0.056) {
    const inTv = sx + 0.028 > tvCutMinX && sx < tvCutMaxX;
    if (!inTv) {
      b.span('oak', [sx, 0.822, i.minZ + 0.01], [sx + 0.028, 2.48, i.minZ + 0.026], C.oak);
    } else {
      b.span('oak', [sx, 0.822, i.minZ + 0.01], [sx + 0.028, tvCutMinY, i.minZ + 0.026], C.oak);
      b.span('oak', [sx, tvCutMaxY, i.minZ + 0.01], [sx + 0.028, 2.48, i.minZ + 0.026], C.oak);
    }
  }
  // Screen on the south wall over the sideboard.
  b.rspan(
    'satin',
    [t.x - 0.68, 1.15, i.minZ],
    [t.x + 0.68, 1.93, i.minZ + 0.045],
    '#1d2023',
    0.012,
    2
  );
  b.quad('screen', [t.x, 1.54, i.minZ + 0.048], 1.3, 0.73, '+z', '#ffffff', 'tv');
  // Wall-mounted dry-erase whiteboard on south wall left of acoustic panel with marker ledge & pinned Gantt chart
  const mwb0 = 17.08;
  const mwb1 = 18.04;
  b.span('metal', [mwb0, 1.16, i.minZ], [mwb1, 1.9, i.minZ + 0.024], '#b0b8be');
  b.span(
    'satin',
    [mwb0 + 0.025, 1.185, i.minZ + 0.022],
    [mwb1 - 0.025, 1.875, i.minZ + 0.028],
    '#f6f5f0'
  );
  b.span(
    'metal',
    [mwb0 + 0.1, 1.135, i.minZ + 0.024],
    [mwb1 - 0.1, 1.16, i.minZ + 0.082],
    '#aeb6bc'
  );
  b.layer = 'dressing';
  // Pinned production Gantt schedule sheet + color-coded task bars, magnets, markers & felt eraser
  b.span(
    'paint',
    [mwb0 + 0.08, 1.26, i.minZ + 0.028],
    [mwb1 - 0.08, 1.82, i.minZ + 0.032],
    '#faf7ee'
  );
  b.span(
    'satin',
    [mwb0 + 0.1, 1.74, i.minZ + 0.032],
    [mwb1 - 0.1, 1.795, i.minZ + 0.035],
    '#233f5e'
  );
  for (let w = 0; w < 4; w += 1) {
    const gx = mwb0 + 0.22 + w * 0.18;
    b.span('satin', [gx, 1.29, i.minZ + 0.032], [gx + 0.006, 1.73, i.minZ + 0.034], '#d5d9dc');
  }
  for (const [gy, gx0, gx1, gCol] of [
    [1.66, 0.12, 0.44, '#2d7a74'],
    [1.58, 0.24, 0.62, '#234b78'],
    [1.5, 0.36, 0.72, '#d49a36'],
    [1.42, 0.18, 0.56, '#b84a36'],
    [1.34, 0.46, 0.82, '#2f7a4a'],
  ] as const) {
    b.span(
      'satin',
      [mwb0 + gx0, gy, i.minZ + 0.033],
      [mwb0 + gx1, gy + 0.038, i.minZ + 0.036],
      gCol
    );
  }
  for (const [mx, mc] of [
    [mwb0 + 0.12, '#c83a32'],
    [mwb1 - 0.12, '#2350a0'],
  ] as const) {
    b.cylinder('satin', [mx, 1.8, i.minZ + 0.034], 0.014, 0.014, 0.008, mc, 10, 'z');
  }
  for (const [k, mc] of ['#2350a0', '#c83a32', '#2b8a4a'].entries()) {
    b.cylinder(
      'satin',
      [mwb0 + 0.18 + k * 0.14, 1.168, i.minZ + 0.056],
      0.009,
      0.009,
      0.11,
      mc,
      8,
      'x'
    );
  }
  b.rspan(
    'satin',
    [mwb1 - 0.25, 1.16, i.minZ + 0.038],
    [mwb1 - 0.13, 1.192, i.minZ + 0.074],
    '#2a3136',
    0.004,
    1
  );
  framedPrint(b, [i.maxX, 1.55, -33.3], '-x', 0.48, 0.36, 'photoSilos');
  framedPrint(b, [i.maxX, 1.55, -32.3], '-x', 0.48, 0.36, 'photoWaterMill');
  framedPrint(b, [i.maxX, 1.55, -31.3], '-x', 0.48, 0.36, 'photoWagons');
  framedPrint(b, [i.maxX, 1.55, -30.58], '-x', 0.42, 0.34, 'millPlan', '#2b2d30');
  // Slim brushed-brass gallery picture-light hoods above the three heritage mill prints
  for (const pz of [-33.3, -32.3, -31.3] as const) {
    b.rspan(
      'metal',
      [i.maxX - 0.018, 1.8, pz - 0.045],
      [i.maxX, 1.835, pz + 0.045],
      '#b89448',
      0.004,
      1
    );
    b.cylinder('metal', [i.maxX - 0.105, 1.818, pz], 0.007, 0.007, 0.09, '#b89448', 8, 'x');
    b.cylinder('metal', [i.maxX - 0.105, 1.818, pz - 0.11], 0.014, 0.014, 0.22, '#c4a050', 12, 'z');
  }
  // Round 3D Meeting Room Wall Clock on west wall above the framed gallery (strictly X-separated along +x)
  if (CLOCKS_RUN) drawRoomClock(b.shape.bind(b), 'meeting');
  else {
    // ART A18: the stopped clock goes when A18 is on for good.
    const mrClkX = i.minX + 0.004;
    const mrClkY = 2.2;
    const mrClkZ = t.z;
    b.cylinder('satin', [mrClkX, mrClkY, mrClkZ], 0.175, 0.175, 0.032, '#2c3b35', 28, 'x');
    b.cylinder('metal', [mrClkX + 0.032, mrClkY, mrClkZ], 0.16, 0.16, 0.006, '#c4a050', 28, 'x');
    b.cylinder('paint', [mrClkX + 0.038, mrClkY, mrClkZ], 0.148, 0.148, 0.006, '#f6f2e8', 28, 'x');
    for (let h = 0; h < 12; h += 1) {
      const ang = (h / 12) * Math.PI * 2;
      const isQ = h % 3 === 0;
      const rad = 0.122;
      const hw = isQ ? 0.0085 : 0.0045;
      b.span(
        'satin',
        [mrClkX + 0.044, mrClkY + Math.cos(ang) * rad - hw, mrClkZ + Math.sin(ang) * rad - hw],
        [mrClkX + 0.048, mrClkY + Math.cos(ang) * rad + hw, mrClkZ + Math.sin(ang) * rad + hw],
        isQ ? '#1e2826' : '#717b78'
      );
    }
    b.box(
      'satin',
      [mrClkX + 0.051, mrClkY + 0.022, mrClkZ - 0.02],
      [0.004, 0.072, 0.01],
      '#1e2826',
      0,
      -0.75
    );
    b.box(
      'satin',
      [mrClkX + 0.055, mrClkY + 0.034, mrClkZ + 0.024],
      [0.004, 0.105, 0.008],
      '#1e2826',
      0,
      0.58
    );
    b.cylinder('metal', [mrClkX + 0.058, mrClkY, mrClkZ], 0.012, 0.012, 0.006, '#c4a050', 12, 'x');
  }
  // Brushed-steel glassware tray beneath pinched-neck glass water carafe and four tapered glass tumblers.
  const sbY = 0.8;
  const sbZ = sb.minZ + 0.23;
  b.rspan('metal', [18.29, sbY, sbZ - 0.12], [18.995, sbY + 0.01, sbZ + 0.12], '#b6bec4', 0.003, 1);
  b.cylinder('glass', [18.4, 0.81, sb.minZ + 0.22], 0.056, 0.068, 0.135, '#cce6ee', 16);
  b.cylinder('glass', [18.4, 0.945, sb.minZ + 0.22], 0.032, 0.056, 0.065, '#d9eef2', 16);
  b.cylinder('glass', [18.4, 1.01, sb.minZ + 0.22], 0.042, 0.032, 0.03, '#e6f5f8', 16);
  for (let k = 0; k < 4; k++)
    b.cylinder(
      'glass',
      [18.65 + k * 0.1, 0.81, sb.minZ + 0.25],
      0.034,
      0.025,
      0.095,
      '#dff1f4',
      14
    );
  // Sideboard hospitality station: stainless thermal coffee airpot, biscuit tin, stacked ceramic cups & biscuit tray.
  // Brushed-steel thermal coffee airpot with black pump lid & drip tray on left end of sideboard (x = 18.02)
  b.rspan('satin', [17.92, sbY, sbZ - 0.1], [18.14, sbY + 0.018, sbZ + 0.12], '#2b2f33', 0.004, 1);
  b.cylinder('metal', [18.03, sbY + 0.018, sbZ - 0.01], 0.072, 0.078, 0.25, '#b8c0c6', 16);
  b.cylinder('satin', [18.03, sbY + 0.268, sbZ - 0.01], 0.074, 0.074, 0.055, '#25292d', 16);
  b.span('satin', [18.01, sbY + 0.26, sbZ + 0.055], [18.05, sbY + 0.285, sbZ + 0.11], '#25292d');
  // Round enameled heritage biscuit tin with brushed-brass lid beside the glassware tray
  b.cylinder('satin', [19.08, sbY, sbZ - 0.05], 0.068, 0.068, 0.092, '#2a5468', 16);
  b.cylinder('metal', [19.08, sbY + 0.092, sbZ - 0.05], 0.071, 0.071, 0.016, '#c4a050', 16);
  // Oak refreshment tray with stacked ceramic cups (with curved handles), saucers & golden biscuits (x = 19.16..19.62)
  b.rspan('oak', [19.16, sbY, sbZ - 0.13], [19.62, sbY + 0.022, sbZ + 0.13], '#8f653d', 0.005, 1);
  for (const [cx2, cz2, stacked] of [
    [19.26, sbZ - 0.04, true],
    [19.28, sbZ + 0.06, false],
  ] as const) {
    b.cylinder('satin', [cx2, sbY + 0.022, cz2], 0.044, 0.038, 0.01, '#f4efe4', 12);
    b.cylinder('satin', [cx2, sbY + 0.032, cz2], 0.032, 0.026, 0.064, '#f4efe4', 12);
    b.cylinder('satin', [cx2, sbY + 0.052, cz2], 0.033, 0.033, 0.012, '#2f5d5a', 12);
    b.torus(
      'satin',
      [cx2 + 0.03, sbY + 0.064, cz2],
      0.016,
      0.0045,
      Math.PI,
      '#f4efe4',
      [0, 0, -Math.PI / 2],
      6,
      8
    );
    if (stacked) {
      b.cylinder('satin', [cx2, sbY + 0.096, cz2], 0.032, 0.026, 0.062, '#f4efe4', 12);
      b.cylinder('satin', [cx2, sbY + 0.116, cz2], 0.033, 0.033, 0.012, '#2b4f78', 12);
      b.torus(
        'satin',
        [cx2 - 0.03, sbY + 0.126, cz2],
        0.016,
        0.0045,
        Math.PI,
        '#f4efe4',
        [0, 0, Math.PI / 2],
        6,
        8
      );
    }
  }
  b.cylinder('satin', [19.48, sbY + 0.022, sbZ + 0.01], 0.095, 0.088, 0.014, '#f2ede2', 16);
  for (const [bx2, bz2] of [
    [-0.03, -0.02],
    [0.03, -0.02],
    [0.0, 0.03],
  ] as const) {
    b.cylinder(
      'oak',
      [19.48 + bx2, sbY + 0.036, sbZ + 0.01 + bz2],
      0.024,
      0.024,
      0.014,
      '#c78c42',
      10
    );
  }
  plant(b, [19.9, 0.8, sb.minZ + 0.22], 0.45, 9);
  for (let v = 0; v < 5; v += 1) {
    const ang = (v / 5) * Math.PI * 2 + 0.2;
    b.dodeca(
      'foliage',
      [19.9 + Math.cos(ang) * 0.082, 0.99 - (v % 2) * 0.03, sb.minZ + 0.22 + Math.sin(ang) * 0.082],
      [0.036, 0.02, 0.044],
      v % 2 === 0 ? '#346638' : '#4a7f46',
      [0.35, ang, 0.18]
    );
  }
  plant(b, [i.minX + 0.3, F, i.minZ + 0.3], 1.0, 4, true);
  // Open bound meeting notebook with ruled lines & metallic pen, conference speakerphone, open laptops, portfolios, mugs & water tumblers.
  b.rspan(
    'satin',
    [t.x - 0.22, t.top, t.z - 0.12],
    [t.x + 0.22, t.top + 0.008, t.z + 0.16],
    '#2d3b46',
    0.003,
    1
  );
  b.span(
    'paint',
    [t.x - 0.205, t.top + 0.008, t.z - 0.105],
    [t.x - 0.005, t.top + 0.015, t.z + 0.145],
    '#f8f6ef'
  );
  b.span(
    'paint',
    [t.x + 0.005, t.top + 0.008, t.z - 0.105],
    [t.x + 0.205, t.top + 0.015, t.z + 0.145],
    '#f8f6ef'
  );
  for (let rl = 0; rl < 4; rl += 1) {
    const rz = t.z - 0.07 + rl * 0.052;
    b.span(
      'satin',
      [t.x - 0.18, t.top + 0.015, rz],
      [t.x - 0.03, t.top + 0.017, rz + 0.008],
      '#6a747c'
    );
    b.span(
      'satin',
      [t.x + 0.03, t.top + 0.015, rz],
      [t.x + 0.18, t.top + 0.017, rz + 0.008],
      '#6a747c'
    );
  }
  b.box('metal', [t.x + 0.14, t.top + 0.02, t.z + 0.02], [0.01, 0.01, 0.14], '#b08d57', 0.25);
  // Two open aluminium laptops at opposite delegate positions (facing inward toward table, cleanly clear of notebook)
  for (const [lx2, lz2, dir] of [
    [t.x - 0.27, t.z - 0.7, 1],
    [t.x + 0.31, t.z + 0.36, -1],
  ] as const) {
    b.rspan(
      'metal',
      [lx2 - 0.11, t.top, lz2 - 0.15],
      [lx2 + 0.11, t.top + 0.012, lz2 + 0.15],
      '#aeb5ba',
      0.003,
      1
    );
    b.span(
      'satin',
      [lx2 - 0.08, t.top + 0.012, lz2 - 0.12],
      [lx2 + 0.05, t.top + 0.015, lz2 + 0.12],
      '#2c3034'
    );
    // Hinged lid tilted cleanly away from delegate
    b.box(
      'metal',
      [lx2 + dir * 0.125, t.top + 0.1, lz2],
      [0.012, 0.2, 0.295],
      '#9da5ab',
      0,
      0,
      dir * -0.22
    );
    b.box(
      'satin',
      [lx2 + dir * 0.118, t.top + 0.1, lz2],
      [0.004, 0.175, 0.27],
      '#1e3b52',
      0,
      0,
      dir * -0.22
    );
  }
  // Four delegate briefing folders with ruled cream pads & brass pens
  for (const [fx2, fz2, col] of [
    [t.x - 0.27, t.z + 0.62, '#24476e'],
    [t.x - 0.27, t.z + 0.12, '#2c5a6a'],
    [t.x + 0.27, t.z - 0.72, '#8c3b2e'],
    [t.x + 0.27, t.z - 0.22, '#2f6b56'],
  ] as const) {
    b.rspan(
      'satin',
      [fx2 - 0.11, t.top, fz2 - 0.14],
      [fx2 + 0.11, t.top + 0.014, fz2 + 0.14],
      col,
      0.003,
      1
    );
    b.span(
      'paint',
      [fx2 - 0.09, t.top + 0.014, fz2 - 0.12],
      [fx2 + 0.09, t.top + 0.018, fz2 + 0.12],
      '#f6f3ea'
    );
    b.box('metal', [fx2 + 0.04, t.top + 0.023, fz2 + 0.02], [0.009, 0.009, 0.13], '#c2a054', 0.18);
  }
  // Ceramic coffee mugs with curved torus handles on cork coasters + tapered glass water tumblers around the conference table
  for (const [mx2, mz2, band, hSign] of [
    [t.x - 0.34, t.z - 0.38, '#2f5d5a', -1],
    [t.x - 0.34, t.z + 0.9, '#b54a36', -1],
    [t.x + 0.34, t.z - 0.45, '#2b4f78', 1],
    [t.x + 0.34, t.z + 0.85, '#c4983a', 1],
  ] as const) {
    b.cylinder('oak', [mx2, t.top, mz2], 0.048, 0.048, 0.006, '#a87d4b', 12);
    b.cylinder('satin', [mx2, t.top + 0.006, mz2], 0.036, 0.032, 0.082, '#f4efe4', 14);
    b.cylinder('satin', [mx2, t.top + 0.032, mz2], 0.037, 0.037, 0.016, band, 14);
    b.cylinder(
      'satin',
      [mx2, t.top + (SOFT ? 0.0855 : 0.08), mz2],
      0.03,
      0.03,
      0.004,
      '#4a2c1a',
      12
    );
    b.torus(
      'satin',
      [mx2 + hSign * 0.035, t.top + 0.048, mz2],
      0.019,
      0.005,
      Math.PI,
      '#f4efe4',
      [0, 0, hSign > 0 ? -Math.PI / 2 : Math.PI / 2],
      6,
      10
    );
  }
  for (const [gx2, gz2] of [
    [t.x - 0.37, t.z + 0.34],
    [t.x - 0.37, t.z - 0.92],
    [t.x + 0.38, t.z + 0.62],
    [t.x + 0.37, t.z - 0.94],
  ] as const) {
    b.cylinder('glass', [gx2, t.top, gz2], 0.033, 0.025, 0.092, '#d8eef4', 14);
    b.cylinder('glass', [gx2, t.top + 0.008, gz2], 0.027, 0.022, 0.052, '#b6dce6', 12);
  }
  // Central brushed-steel refreshment dish beside the notebook
  b.cylinder('metal', [t.x - 0.14, t.top, t.z - 0.46], 0.11, 0.09, 0.028, '#bcc4ca', 16);
  for (const [dx2, dz2] of [
    [-0.04, -0.02],
    [0.04, -0.02],
    [0.0, 0.04],
    [0.03, 0.02],
  ] as const) {
    b.cylinder(
      'oak',
      [t.x - 0.14 + dx2, t.top + 0.028, t.z - 0.46 + dz2],
      0.024,
      0.024,
      0.015,
      '#c88c42',
      10
    );
  }
  b.cylinder('satin', [t.x + 0.15, t.top, t.z + 0.55], 0.072, 0.082, 0.026, '#24282b', 20);
  b.cylinder('metal', [t.x + 0.15, t.top + 0.026, t.z + 0.55], 0.048, 0.052, 0.006, '#596369', 18);
  b.torus(
    'satin',
    [t.x + 0.15, t.top + 0.028, t.z + 0.55],
    0.06,
    0.004,
    Math.PI * 2,
    '#3d9960',
    [Math.PI / 2, 0, 0],
    6,
    18
  );
  // East-wall presentation console under the three framed mill photos, fluted cream radiator,
  // flipchart easel in back-right corner & tall ribbed ceramic floor planter by the front window.
  const ex = i.maxX;
  b.span('oak', [ex - 0.34, 0.64, -33.4], [ex - 0.02, 0.68, -31.2], C.oak);
  b.span('oak', [ex - 0.32, 0.24, -33.36], [ex - 0.04, 0.27, -31.24], '#d2ae84');
  for (const lz of [-33.34, -31.26] as const) {
    for (const lx2 of [ex - 0.31, ex - 0.05] as const) {
      b.span('satin', [lx2 - 0.016, F, lz - 0.016], [lx2 + 0.016, 0.64, lz + 0.016], C.darkSteel);
    }
  }
  // Three glass mill grain/flour sample jars with brass lids & archival binders on east console
  for (const [jz, col] of [
    [-33.02, '#d8b25c'],
    [-32.78, '#efe8d8'],
    [-32.54, '#a67a48'],
  ] as const) {
    b.cylinder('satin', [ex - 0.18, 0.685, jz], 0.044, 0.046, 0.11, col, 12);
    b.cylinder('glass', [ex - 0.18, 0.68, jz], 0.052, 0.054, 0.14, '#d9eef2', 14);
    b.cylinder('metal', [ex - 0.18, 0.82, jz], 0.056, 0.056, 0.022, '#c4a050', 14);
  }
  b.span('satin', [ex - 0.27, 0.68, -32.15], [ex - 0.07, 0.72, -31.82], '#1f4468');
  b.span('satin', [ex - 0.26, 0.72, -32.12], [ex - 0.08, 0.755, -31.85], '#326b4e');
  b.rspan('oak', [ex - 0.24, 0.68, -31.65], [ex - 0.1, 0.82, -31.42], '#5c3c24', 0.006, 1);
  b.span('metal', [ex - 0.244, 0.71, -31.62], [ex - 0.238, 0.79, -31.45], '#c8a452');
  for (let k = 0; k < 6; k += 1) {
    b.span(
      'satin',
      [ex - 0.26, 0.27, -33.22 + k * 0.1],
      [ex - 0.06, 0.52, -33.15 + k * 0.1],
      k % 3 === 0 ? '#24476e' : k % 3 === 1 ? '#8c3b2e' : '#2f6b56'
    );
  }
  // Two woven archival storage baskets with cream label tags on the lower east console shelf
  for (const [bz0, bz1, bCol] of [
    [-32.45, -31.94, '#9a7449'],
    [-31.84, -31.34, '#88653f'],
  ] as const) {
    b.rspan('fabric', [ex - 0.3, 0.27, bz0], [ex - 0.06, 0.49, bz1], bCol, 0.014, 1);
    b.rspan(
      'fabric',
      [ex - 0.306, 0.46, bz0 - 0.005],
      [ex - 0.056, 0.498, bz1 + 0.005],
      '#6b4e2f',
      0.007,
      1
    );
    b.span(
      'paint',
      [ex - 0.306, 0.36, (bz0 + bz1) / 2 - 0.05],
      [ex - 0.298, 0.415, (bz0 + bz1) / 2 + 0.05],
      '#f2ece0'
    );
  }
  // Fluted cream convector radiator mounted cleanly on east wall between east console & floor palm
  const mtRadX0 = ex - 0.095;
  const mtRadX1 = ex - 0.022;
  b.rspan('paint', [mtRadX0, 0.18, -31.06], [mtRadX1, 0.72, -30.36], '#ebe6da', 0.012, 1);
  for (let rf = 0; rf < 8; rf += 1) {
    const rz = -31.0 + rf * 0.084;
    b.span(
      'satin',
      [mtRadX0 - 0.008, 0.21, rz - 0.012],
      [mtRadX0 + 0.004, 0.69, rz + 0.012],
      '#d6d0c2'
    );
  }
  b.span('satin', [mtRadX0 + 0.008, 0.72, -31.04], [mtRadX1 - 0.008, 0.734, -30.38], '#3b4247');
  for (const bz of [-30.94, -30.48] as const) {
    b.span('metal', [mtRadX1 - 0.004, 0.3, bz - 0.014], [ex, 0.6, bz + 0.014], '#9ea6aa');
  }
  b.cylinder('metal', [mtRadX0 + 0.036, F, -31.1], 0.011, 0.011, 0.26, '#c7ccce', 8);
  b.cylinder('metal', [mtRadX0 + 0.036, 0.25, -31.1], 0.013, 0.013, 0.05, '#c7ccce', 8, 'z');
  b.cylinder('satin', [mtRadX0 + 0.036, 0.28, -31.12], 0.02, 0.017, 0.05, '#f2eee4', 10);
  b.cylinder('metal', [mtRadX0 + 0.036, F, -30.32], 0.011, 0.011, 0.24, '#c7ccce', 8);
  b.cylinder('metal', [mtRadX0 + 0.036, 0.23, -30.37], 0.013, 0.013, 0.05, '#c7ccce', 8, 'z');
  // Conference presentation flipchart easel tucked neatly in back-right corner (`[ex - 0.56, F, i.minZ + 0.56]`)
  b.local([ex - 0.56, F, i.minZ + 0.56], -0.72, (l) => {
    // Tripod legs seat cleanly on floor datum F (y >= 0) and terminate behind easel board below pen tray
    l.box('satin', [-0.24, 0.48, 0.04], [0.022, 0.9, 0.022], '#2b2f33', 0, 0.08, -0.08);
    l.box('satin', [0.24, 0.48, 0.04], [0.022, 0.9, 0.022], '#2b2f33', 0, 0.08, 0.08);
    l.box('satin', [0, 0.59, -0.22], [0.022, 1.12, 0.022], '#2b2f33', 0, -0.28, 0);
    l.rbox('satin', [0, 1.34, 0.02], [0.68, 0.88, 0.035], '#3b4248', 0.008, 1, 0, -0.12);
    l.box('paint', [0, 1.35, 0.042], [0.6, 0.78, 0.012], '#f8f5ec', 0, -0.12);
    l.box('metal', [0, 1.75, 0.005], [0.62, 0.055, 0.03], '#8f979e', 0, -0.12);
    l.box('satin', [-0.04, 1.58, 0.048], [0.42, 0.026, 0.006], '#2350a0', 0, -0.12);
    l.box('satin', [-0.08, 1.47, 0.061], [0.32, 0.022, 0.006], '#2b8a4a', 0, -0.12);
    l.box('satin', [0.04, 1.37, 0.073], [0.34, 0.022, 0.006], '#d49a36', 0, -0.12);
    l.box('satin', [-0.06, 1.27, 0.085], [0.38, 0.022, 0.006], '#c83a32', 0, -0.12);
    l.box('satin', [0.06, 1.17, 0.097], [0.28, 0.022, 0.006], '#2f6d68', 0, -0.12);
    l.box('metal', [0, 0.9, 0.09], [0.58, 0.028, 0.055], '#9aa2a8', 0, -0.12);
    l.box('satin', [-0.14, 0.922, 0.1], [0.1, 0.014, 0.014], '#2350a0', 0, -0.12);
    l.box('satin', [0.12, 0.928, 0.1], [0.09, 0.026, 0.03], '#2a3136', 0, -0.12);
  });
  // Keep the palm on the window side. The route past the door serves both table ends.
  const mFpX = i.minX + 0.44;
  const mFpZ = i.maxZ - 0.52;
  b.cylinder('satin', [mFpX, F, mFpZ], 0.19, 0.155, 0.38, '#e3ddd0', 16);
  b.cylinder('satin', [mFpX, F + 0.35, mFpZ], 0.205, 0.2, 0.045, '#c69e6d', 16);
  b.cylinder('fabric', [mFpX, F + 0.37, mFpZ], 0.175, 0.175, 0.02, '#4a3626', 14);
  // ART finRooms: the card palm goes when finRooms is on for good.
  if (LIVED_IN) palm((g, colour) => b.shape('foliage', g, colour), [mFpX, F + 0.38, mFpZ], 0.62, 5);
  for (let f = LIVED_IN ? 10 : 0; f < 10; f += 1) {
    const isOuter = f < 6;
    const ang = ((isOuter ? f : f - 6) / (isOuter ? 6 : 4)) * Math.PI * 2 + (isOuter ? 0.2 : 0.75);
    const h = isOuter ? 0.38 + (f % 3) * 0.1 : 0.62 + (f % 2) * 0.12;
    const spread = isOuter ? 0.19 : 0.12;
    const rx = Math.cos(ang);
    const rz = Math.sin(ang);
    b.box(
      'foliage',
      [mFpX + rx * (spread * 0.35), F + 0.38 + h * 0.45, mFpZ + rz * (spread * 0.35)],
      [0.016, h, 0.016],
      '#35552e',
      ang,
      isOuter ? 0.3 : 0.16
    );
    b.rbox(
      'foliage',
      [mFpX + rx * (spread * 0.85), F + 0.38 + h * 0.86, mFpZ + rz * (spread * 0.85)],
      [0.085, 0.016, 0.17],
      f % 2 === 0 ? '#2b5e34' : '#3d7442',
      0.006,
      1,
      ang,
      isOuter ? 0.48 : 0.28
    );
    b.rbox(
      'foliage',
      [mFpX + rx * (spread * 1.38), F + 0.38 + h * 0.78, mFpZ + rz * (spread * 1.38)],
      [0.06, 0.014, 0.13],
      f % 2 === 0 ? '#3c7240' : '#4d874e',
      0.005,
      1,
      ang,
      isOuter ? 0.78 : 0.56
    );
  }
  // Wave CY meeting-room micro-craft (strictly dielectric, zero 'metal' keys):
  // 1. Trio of framed mill heritage & grain-process prints with brushed-brass picture lights on bare west wall
  // (x = i.minX, y = 1.56, cleanly below the clock at y = 2.20 and well clear of the SW plant & chairs).
  for (const [pz, region] of [
    [-33.15, 'photoRollerHall'],
    [-32.25, 'millPlan'],
    [-31.35, 'photoSilos'],
  ] as const) {
    // Espresso-walnut frame, cream mat border (+3 mm proud), and heritage print (+3 mm proud of mat)
    b.rspan(
      'satin',
      [i.minX, 1.34, pz - 0.275],
      [i.minX + 0.024, 1.78, pz + 0.275],
      '#3a2c22',
      0.004,
      1
    );
    b.span(
      'paint',
      [i.minX + 0.023, 1.368, pz - 0.248],
      [i.minX + 0.028, 1.752, pz + 0.248],
      '#f4efe2'
    );
    if (LIVED_IN) {
      // Each under its own lamp: brightest along the top, and the room's light alone at the foot.
      const lit = (w: number, h: number, x: number, most: number) => {
        const g = new THREE.PlaneGeometry(w, h, 1, 6).rotateY(Math.PI / 2).translate(x, 1.56, pz);
        const p = g.getAttribute('position');
        const tint = new Float32Array(p.count).map(
          (_, k) => 1 + most * Math.max(0, (p.getY(k) - 1.39) / 0.36) ** 1.7
        );
        return g.setAttribute('tint', new THREE.BufferAttribute(tint, 1));
      };
      b.shape('paint', lit(0.496, 0.384, i.minX + 0.0295, 0.7), '#f4efe2');
      const print = lit(0.44, 0.33, i.minX + 0.031, 1.5);
      mapUvRect(print, atlasUv(region));
      b.shape('print', print);
      b.span(
        'lamp',
        [i.minX + 0.098, 1.82, pz - 0.1],
        [i.minX + 0.114, 1.832, pz + 0.1],
        '#ffe6b8'
      );
    } else b.quad('print', [i.minX + 0.031, 1.56, pz], 0.44, 0.33, '+x', '#ffffff', region);
    // Brushed-brass gallery picture light mounted cleanly above each print (y ~ 1.84, strictly below clock)
    b.rspan(
      'satin',
      [i.minX, 1.825, pz - 0.044],
      [i.minX + 0.018, 1.862, pz + 0.044],
      '#b89448',
      0.004,
      1
    );
    b.cylinder('satin', [i.minX + 0.018, 1.844, pz], 0.007, 0.007, 0.09, '#b89448', 8, 'x');
    b.cylinder(
      'satin',
      [i.minX + 0.106, 1.844, pz - 0.115],
      0.015,
      0.015,
      0.23,
      '#c8a556',
      12,
      'z'
    );
    b.span(
      'paint',
      [i.minX + 0.099, 1.827, pz - 0.1],
      [i.minX + 0.113, 1.831, pz + 0.1],
      '#f8e9c4'
    );
  }
  // 2. Potted faceted snake plant in a terracotta-and-teal ribbed ceramic planter tucked into the near-west side
  // (x = i.minX + 0.27, z = -31.22, strictly clear of skirting, yellow chair & door swing).
  const spX = i.minX + 0.27;
  const spZ = -31.22;
  b.cylinder('satin', [spX, F, spZ], 0.155, 0.142, 0.018, '#8f4e32', 16);
  b.cylinder('satin', [spX, F + 0.018, spZ], 0.152, 0.125, 0.172, C.terracotta, 16);
  b.cylinder('satin', [spX, F + 0.19, spZ], 0.164, 0.152, 0.15, '#2e6664', 16);
  for (let rb = 0; rb < 12; rb += 1) {
    const ra = (rb / 12) * Math.PI * 2;
    b.box(
      'satin',
      [spX + Math.cos(ra) * 0.145, F + 0.106, spZ + Math.sin(ra) * 0.145],
      [0.012, 0.164, 0.016],
      '#a85838',
      -ra
    );
    b.box(
      'satin',
      [spX + Math.cos(ra) * 0.159, F + 0.264, spZ + Math.sin(ra) * 0.159],
      [0.012, 0.142, 0.016],
      '#245250',
      -ra
    );
  }
  b.cylinder('satin', [spX, F + 0.34, spZ], 0.172, 0.168, 0.034, '#e6ddce', 16);
  // Proud dark soil bed + faceted soil mound
  b.cylinder('fabric', [spX, F + 0.366, spZ], 0.152, 0.152, 0.014, C.soil, 14);
  b.dodeca('fabric', [spX, F + 0.386, spZ], [0.128, 0.026, 0.128], '#342419', [0, 0.4, 0]);
  // Upright architectural faceted snake-plant sword blades (5-sided cones) + faceted base rosette
  const snakeSpecs = [
    [0.0, 0.0, 0.56, 0.036, 0.06, 0.0, '#2d5e38'],
    [0.045, 0.025, 0.48, 0.033, 0.14, 0.7, '#3f7848'],
    [-0.048, 0.03, 0.51, 0.034, 0.13, 2.2, '#5a9056'],
    [0.025, -0.05, 0.44, 0.032, 0.16, 4.1, '#34683e'],
    [-0.04, -0.04, 0.46, 0.033, 0.15, 5.2, '#4a824e'],
    [0.072, -0.01, 0.37, 0.028, 0.22, 0.2, '#5d9358'],
    [-0.072, 0.005, 0.39, 0.029, 0.21, 3.1, '#30613a'],
    [0.0, 0.072, 0.36, 0.028, 0.23, 1.5, '#467d4c'],
  ] as const;
  for (const [dx, dz, h, rad, tilt, yaw, col] of snakeSpecs) {
    b.cone('foliage', [spX + dx, F + 0.382, spZ + dz], rad, h, col, 5, [tilt, yaw, 0]);
    b.cone(
      'foliage',
      [spX + dx * 0.92, F + 0.386, spZ + dz * 0.92],
      rad * 0.58,
      h * 0.92,
      '#8ea852',
      5,
      [tilt * 0.9, yaw + 0.35, 0]
    );
  }
  for (let bIdx = 0; bIdx < 6; bIdx += 1) {
    const ba = (bIdx / 6) * Math.PI * 2 + 0.25;
    b.dodeca(
      'foliage',
      [spX + Math.cos(ba) * 0.095, F + 0.425, spZ + Math.sin(ba) * 0.095],
      [0.042, 0.028, 0.036],
      bIdx % 2 === 0 ? C.leafDark : C.leaf,
      [0.25, ba, 0.15]
    );
  }
  // 3. Conference table brass name-tent cards, folded agenda booklet & glass water-carafe on coaster
  // (placed strictly in open foreground/south oak table spaces, clear of laptops, speakerphone, folders & mugs).
  // Glass water-carafe on a cork-and-brass coaster (foreground west-center: [18.88, t.top, -30.94])
  const crfX = 18.88;
  const crfZ = -30.94;
  b.cylinder('satin', [crfX, t.top, crfZ], 0.065, 0.065, 0.005, '#c29e4c', 16);
  b.cylinder('oak', [crfX, t.top + 0.005, crfZ], 0.058, 0.058, 0.004, '#a87d4b', 16);
  b.cylinder('glass', [crfX, t.top + 0.009, crfZ], 0.044, 0.052, 0.105, '#cce6ee', 16);
  b.cylinder('glass', [crfX, t.top + 0.015, crfZ], 0.041, 0.045, 0.072, '#a8d4e0', 14);
  b.cylinder('glass', [crfX, t.top + 0.114, crfZ], 0.024, 0.044, 0.052, '#d9eef2', 16);
  b.cylinder('glass', [crfX, t.top + 0.166, crfZ], 0.032, 0.024, 0.022, '#e6f5f8', 16);
  b.cylinder('oak', [crfX, t.top + 0.184, crfZ], 0.022, 0.018, 0.024, '#b48752', 12);
  // Folded mill-teal agenda booklet with cream printed sheet & brass spine clip ([19.12, t.top, -30.95])
  b.local([19.12, t.top, -30.95], -0.14, (l) => {
    l.rbox('satin', [0, 0.004, 0], [0.2, 0.008, 0.148], '#265855', 0.002, 1);
    l.box('paint', [0.004, 0.011, 0], [0.184, 0.006, 0.138], '#f6f3ea');
    l.box('satin', [-0.088, 0.008, 0], [0.014, 0.012, 0.15], '#b89448');
    l.box('satin', [0.006, 0.0155, -0.044], [0.142, 0.003, 0.018], '#265855');
    for (let al = 0; al < 4; al += 1) {
      l.box(
        'satin',
        [0.002, 0.0155, -0.012 + al * 0.022],
        [0.136 - (al % 2) * 0.028, 0.003, 0.007],
        '#5c6a72'
      );
    }
  });
  // Four brushed-brass & cream conference name-tent cards cleanly seated at open delegate positions
  for (const [nx, nz, nYaw] of [
    [18.92, -31.24, 0.06],
    [19.3, -31.16, -0.08],
    [18.97, -32.62, 0.04],
    [19.09, -32.62, -0.04],
  ] as const) {
    b.local([nx, t.top, nz], nYaw, (l) => {
      l.rbox('satin', [0, 0.003, 0], [0.042, 0.006, 0.116], '#b89448', 0.002, 1);
      l.box('satin', [-0.01, 0.028, 0], [0.005, 0.05, 0.112], '#c4a050', 0, 0, -0.34);
      l.box('satin', [0.01, 0.028, 0], [0.005, 0.05, 0.112], '#c4a050', 0, 0, 0.34);
      l.box('paint', [-0.014, 0.028, 0], [0.003, 0.04, 0.098], '#faf7ef', 0, 0, -0.34);
      l.box('paint', [0.014, 0.028, 0], [0.003, 0.04, 0.098], '#faf7ef', 0, 0, 0.34);
      l.box('satin', [-0.017, 0.028, 0], [0.002, 0.009, 0.068], '#224d4a', 0, 0, -0.34);
      l.box('satin', [0.017, 0.028, 0], [0.002, 0.009, 0.068], '#224d4a', 0, 0, 0.34);
    });
  }
  b.layer = 'shell';
  panelLight(b, 19.0, -32.6);
  panelLight(b, 19.0, -30.4);
}

function buildFirstAid(b: FacilityBuilder) {
  b.glow = 1;
  const R = FIRST_AID_ROOM;
  const i = R.interior;
  const F = FACILITY_FLOOR_TOP;
  b.layer = 'fittings';
  // Treatment couch, curtain rail and curtain drawn back.
  const c = R.couch;
  for (const x of [c.minX + 0.06, c.maxX - 0.06])
    for (const z of [c.minZ + 0.06, c.maxZ - 0.06])
      b.span('satin', [x - 0.02, F, z - 0.02], [x + 0.02, 0.5, z + 0.02], '#d8dcdc');
  b.span('satin', [c.minX, 0.5, c.minZ], [c.maxX, 0.54, c.maxZ], '#d8dcdc');
  b.rspan(
    'fabric',
    [c.minX + 0.02, 0.54, c.minZ + 0.02],
    [c.maxX - 0.02, 0.625, c.maxZ - 0.02],
    '#3d7f8c',
    0.026,
    2
  );
  b.rspan(
    'fabric',
    [c.minX + 0.11, 0.625, c.maxZ - 0.39],
    [c.maxX - 0.11, 0.708, c.maxZ - 0.09],
    '#f3f2ee',
    0.032,
    2
  );
  // Contoured ergonomic neck bolster roll & subtle piped trim on examination pillow
  b.cylinder(
    'fabric',
    [c.minX + 0.12, 0.678, c.maxZ - 0.35],
    0.044,
    0.044,
    c.maxX - c.minX - 0.24,
    '#eaeae4',
    12,
    'x'
  );
  b.span(
    'fabric',
    [c.minX + 0.13, 0.665, c.maxZ - 0.092],
    [c.maxX - 0.13, 0.676, c.maxZ - 0.086],
    '#a8c4c8'
  );
  b.span(
    'paint',
    [c.minX + 0.06, 0.626, c.minZ + 0.1],
    [c.maxX - 0.06, 0.629, c.maxZ - 0.42],
    '#f8f8f6'
  );
  // Stainless hygiene paper-roll axle mounted cleanly off south couch frame + wall-mounted spare paper-roll dispenser behind couch
  b.cylinder(
    'metal',
    [c.minX + 0.06, 0.585, c.minZ - 0.04],
    0.009,
    0.009,
    c.maxX - c.minX - 0.12,
    '#b8c0c6',
    8,
    'x'
  );
  b.cylinder(
    'paint',
    [c.minX + 0.08, 0.585, c.minZ - 0.04],
    0.032,
    0.032,
    c.maxX - c.minX - 0.16,
    '#f6f5f0',
    12,
    'x'
  );
  for (const bx of [24.28, 24.84] as const) {
    b.span('metal', [bx - 0.012, 0.94, i.minZ], [bx + 0.012, 1.04, i.minZ + 0.11], '#b4bcc2');
  }
  b.cylinder('metal', [24.28, 0.99, i.minZ + 0.085], 0.009, 0.009, 0.56, '#c4ccd2', 8, 'x');
  b.cylinder('paint', [24.31, 0.99, i.minZ + 0.085], 0.052, 0.052, 0.5, '#f6f5f0', 16, 'x');
  b.span('paint', [24.32, 0.87, i.minZ + 0.132], [24.8, 0.99, i.minZ + 0.138], '#faf9f5');
  // Ceiling-suspended brushed-aluminum L-shaped frosted privacy curtain track (y = 2.28, above east window head 2.20)
  // & drawn-back pleated pale-mint privacy curtain gathered cleanly in back-east gap (x = 24.10, clear of trolley & couch).
  const crX = 24.1;
  const crZ = -32.34;
  const crY = 2.28;
  b.span(
    'metal',
    [crX - 0.014, crY - 0.016, i.minZ + 0.04],
    [crX + 0.014, crY + 0.014, crZ + 0.014],
    '#bcc4ca'
  );
  b.span(
    'metal',
    [crX - 0.014, crY - 0.016, crZ - 0.014],
    [i.maxX, crY + 0.014, crZ + 0.014],
    '#bcc4ca'
  );
  for (const [dx, dz] of [
    [crX, -34.2],
    [crX, crZ],
    [24.68, crZ],
  ] as const) {
    b.cylinder(
      'metal',
      [dx, crY + 0.014, dz],
      0.008,
      0.008,
      FACILITY_CEILING - crY - 0.014,
      '#c4ccd2',
      8
    );
    b.cylinder('metal', [dx, FACILITY_CEILING - 0.012, dz], 0.026, 0.026, 0.012, '#aeb6bc', 12);
  }
  for (const gz of [-33.9, -33.5, -33.1, -32.7] as const) {
    b.span(
      'satin',
      [crX - 0.006, crY - 0.032, gz - 0.006],
      [crX + 0.006, crY - 0.014, gz + 0.006],
      '#eceee9'
    );
  }
  if (SOFT)
    drawGatheredCurtain(b.shape.bind(b), { at: [crX, F, -34.32], rail: crY, wide: 0.36 }, [
      '#b4d2ce',
      '#2f5d5a',
    ]);
  // ART endHall: these tubes go when endHall is on for good.
  else {
    for (let p = 0; p < 5; p += 1) {
      const pz = -34.46 + p * 0.052;
      const pxOff = (p % 2 === 0 ? -1 : 1) * 0.014;
      b.cylinder(
        'fabric',
        [crX + pxOff, 0.44, pz],
        0.024,
        0.026,
        crY - 0.46,
        p % 2 === 0 ? '#b4d2ce' : '#a2c4c0',
        10
      );
    }
    b.rspan('fabric', [crX - 0.046, 1.12, -34.49], [crX + 0.046, 1.18, -34.21], '#2f5d5a', 0.01, 1);
  }
  // Clinical sink unit with recessed dark plinth, twin cabinet doors, chrome D-handles,
  // stainless bowl rim, elbow lever tap, and contrasting towel/soap dispensers.
  const s = R.sinkUnit;
  const sMidX = (s.minX + s.maxX) / 2;
  b.span('satin', [s.minX + 0.02, F, s.minZ], [s.maxX - 0.02, 0.09, s.maxZ - 0.05], '#2f3a3f');
  b.span('satin', [s.minX, 0.09, s.minZ], [s.maxX, 0.86, s.maxZ - 0.012], '#ecebe6');
  // Twin raised cupboard door fronts with crisp center reveal & brushed chrome vertical handles
  for (const [d0, d1, hx] of [
    [s.minX + 0.025, sMidX - 0.012, sMidX - 0.06],
    [sMidX + 0.012, s.maxX - 0.025, sMidX + 0.06],
  ] as const) {
    b.rspan('satin', [d0, 0.115, s.maxZ - 0.014], [d1, 0.835, s.maxZ + 0.008], '#f6f5f1', 0.008, 1);
    b.cylinder('metal', [hx, 0.65, s.maxZ + 0.024], 0.007, 0.007, 0.13, '#b8c0c4', 8);
    for (const hy of [0.66, 0.77]) {
      b.cylinder('metal', [hx, hy, s.maxZ + 0.006], 0.006, 0.006, 0.02, '#b8c0c4', 8, 'z');
    }
  }
  b.span('satin', [s.minX, 0.86, s.minZ], [s.maxX, 0.9, s.maxZ + 0.02], '#dedad1');
  b.span(
    'metal',
    [s.minX + 0.2, 0.75, s.minZ + 0.08],
    [s.maxX - 0.2, 0.903, s.maxZ - 0.08],
    '#b8c0c4'
  );
  const tapX = sMidX;
  b.cylinder('metal', [tapX, 0.9, s.minZ + 0.05], 0.016, 0.02, 0.26, '#d7dbdd', 10);
  b.cylinder('metal', [tapX, 1.14, s.minZ + 0.05], 0.012, 0.012, 0.16, '#d7dbdd', 8, 'z');
  b.box('metal', [tapX + 0.07, 1.0, s.minZ + 0.07], [0.16, 0.018, 0.018], '#d7dbdd', 0, 0, 0.5);
  // Wall paper-towel dispenser (slate trim bezel, sight window & protruding paper leaf)
  b.rspan(
    'satin',
    [s.minX + 0.04, 1.24, i.minZ],
    [s.minX + 0.32, 1.56, i.minZ + 0.11],
    '#e6e8e6',
    0.014,
    2
  );
  b.span(
    'satin',
    [s.minX + 0.15, 1.33, i.minZ + 0.106],
    [s.minX + 0.21, 1.49, i.minZ + 0.116],
    '#2d3940'
  );
  b.span(
    'satin',
    [s.minX + 0.08, 1.18, i.minZ + 0.045],
    [s.minX + 0.28, 1.245, i.minZ + 0.055],
    '#fafaf8'
  );
  // Wall clinical soap dispenser (slate front fascia & chrome push lever)
  b.rspan(
    'satin',
    [s.maxX - 0.25, 1.2, i.minZ],
    [s.maxX - 0.06, 1.44, i.minZ + 0.1],
    '#dfe3e2',
    0.014,
    2
  );
  b.span(
    'satin',
    [s.maxX - 0.2, 1.25, i.minZ + 0.096],
    [s.maxX - 0.11, 1.38, i.minZ + 0.108],
    '#315d66'
  );
  b.span(
    'metal',
    [s.maxX - 0.17, 1.16, i.minZ + 0.055],
    [s.maxX - 0.14, 1.205, i.minZ + 0.095],
    '#b8c0c4'
  );
  b.local([R.chair.x, 0, R.chair.z], Math.PI / 2, (l) => diningChair(l, '#3d7f8c'));
  // First-aid cabinet on the west wall.
  b.span('satin', [i.minX, 1.2, -32.0], [i.minX + 0.16, 1.8, -31.2], '#f6f6f4');
  b.quad('print', [i.minX + 0.163, 1.5, -31.6], 0.3, 0.3, '+x', '#ffffff', 'signFirstAid');
  b.layer = 'dressing';
  b.quad('print', [i.minX + 0.004, 1.45, -33.4], 0.38, 0.57, '+x', '#ffffff', 'firstAidPoster');
  // Eyewash station and a foot-pedal yellow clinical-waste bin with dark lid & collar.
  b.span('satin', [i.minX, 1.15, -30.45], [i.minX + 0.1, 1.55, -30.05], '#2f9e55');
  for (const z of [-30.35, -30.15])
    b.cylinder('satin', [i.minX + 0.06, 1.2, z], 0.035, 0.035, 0.2, '#e6f2f4', 12);
  const cbx = 23.15;
  const cbz = i.minZ + 0.2;
  b.cylinder('satin', [cbx, F, cbz], 0.145, 0.145, 0.025, '#262f35', 16);
  b.cylinder('satin', [cbx, F + 0.025, cbz], 0.14, 0.132, 0.35, '#d4a624', 16);
  b.cylinder('satin', [cbx, F + 0.21, cbz], 0.141, 0.14, 0.055, '#262f35', 16);
  b.cylinder('satin', [cbx, F + 0.375, cbz], 0.146, 0.144, 0.022, '#262f35', 16);
  b.cylinder('satin', [cbx, F + 0.397, cbz], 0.118, 0.14, 0.038, '#d4a624', 16);
  b.span(
    'metal',
    [cbx - 0.04, F + 0.015, cbz + 0.125],
    [cbx + 0.04, F + 0.036, cbz + 0.175],
    '#9ca6ae'
  );
  // Brushed-stainless clinical pedal bin tucked cleanly left of the sink unit (x = 21.69, z = -34.28)
  const sbx = 21.69;
  const sbz = -34.28;
  b.cylinder('satin', [sbx, F, sbz], 0.112, 0.112, 0.022, '#282f34', 14);
  b.cylinder('metal', [sbx, F + 0.022, sbz], 0.108, 0.104, 0.29, '#bcc4ca', 16);
  b.cylinder('metal', [sbx, F + 0.312, sbz], 0.095, 0.112, 0.034, '#d8dfe2', 16);
  b.span(
    'metal',
    [sbx - 0.032, F + 0.014, sbz + 0.096],
    [sbx + 0.032, F + 0.032, sbz + 0.142],
    '#9ca6ae'
  );
  // Sink worktop clinical dressing: hand-sanitizer pump bottle & stainless instrument dish
  b.cylinder('satin', [22.02, 0.9, -34.18], 0.028, 0.03, 0.115, '#cde2de', 12);
  b.cylinder('satin', [22.02, 1.015, -34.18], 0.011, 0.013, 0.026, '#f4f4f0', 10);
  b.box('satin', [22.038, 1.036, -34.18], [0.036, 0.009, 0.011], '#f4f4f0');
  b.rspan('metal', [22.6, 0.9, -34.24], [22.74, 0.922, -34.12], '#cfd6db', 0.006, 1);
  // Clean light-teal bordered woven clinical welcome mat in front of sink & bay (clear of door swing, bins & stools)
  b.rspan('fabric', [21.92, F, -33.84], [23.36, F + 0.004, -32.7], '#2d5e63', 0.002, 1);
  b.span('fabric', [22.0, F + 0.004, -33.76], [23.28, F + 0.0065, -32.78], '#dfe7e5');
  b.span('fabric', [22.05, F + 0.0065, -33.71], [23.23, F + 0.0085, -32.83], '#77a8a6');
  // Softly folded layered teal & cream clinical waffle blanket at the south end of the examination couch
  b.rspan(
    'fabric',
    [c.minX + 0.06, 0.628, c.minZ + 0.06],
    [c.maxX - 0.06, 0.668, c.minZ + 0.52],
    '#ece8dc',
    0.016,
    2
  );
  b.rspan(
    'fabric',
    [c.minX + 0.08, 0.662, c.minZ + 0.08],
    [c.maxX - 0.08, 0.708, c.minZ + 0.48],
    '#346d74',
    0.018,
    2
  );
  b.span(
    'fabric',
    [c.minX + 0.078, 0.692, c.minZ + 0.36],
    [c.maxX - 0.078, 0.711, c.minZ + 0.41],
    '#dfe8e6'
  );
  // Under the front window instead of through the open door and its kick plate.
  plant(b, [23.43, F, i.maxZ - 0.375], 0.7, 6, true);
  framedPrint(b, [i.maxX, 1.45, (c.minZ + c.maxZ) / 2], '-x', 0.48, 0.36, 'photoWaterMill');
  // Framed First Aid & CPR triage protocol chart mounted prominently on south wall above the clinical sink
  framedPrint(b, [22.36, 1.98, i.minZ], '+z', 0.42, 0.58, 'firstAidPoster', '#245e4c');
  // Wall-mounted emerald-green Eye-Wash Bottle Station on south wall right of medical cabinet (above dado rail)
  b.rspan('satin', [24.26, 1.34, i.minZ], [24.8, 1.8, i.minZ + 0.028], '#23874c', 0.01, 2);
  b.span('satin', [24.49, 1.67, i.minZ + 0.028], [24.57, 1.77, i.minZ + 0.034], '#f6f6f2');
  b.span('satin', [24.46, 1.7, i.minZ + 0.028], [24.6, 1.74, i.minZ + 0.034], '#f6f6f2');
  b.span('satin', [24.48, 1.44, i.minZ + 0.028], [24.58, 1.62, i.minZ + 0.033], '#b8cdd2');
  b.rspan(
    'satin',
    [24.29, 1.36, i.minZ + 0.024],
    [24.77, 1.4, i.minZ + 0.098],
    '#1d7340',
    0.005,
    1
  );
  for (const exB of [24.38, 24.68] as const) {
    b.cylinder('satin', [exB, 1.4, i.minZ + 0.064], 0.032, 0.034, 0.165, '#eef4f4', 12);
    b.cylinder('satin', [exB, 1.565, i.minZ + 0.064], 0.024, 0.018, 0.036, '#2b7a78', 12);
  }
  // Wave BZ clinical craft: wall-mounted medical cabinet & Z-separated clinical clock on south wall,
  // rolling 2-tier stainless medical supply trolley, clinician swivel stool, couch footstep stool,
  // oak recovery console under east window & front-right ceramic floor planter.
  // 1. South-wall glass-front medical supply cabinet (`x in [23.12, 24.02]`, `y in [1.22, 1.84]`)
  b.rspan('satin', [23.12, 1.22, i.minZ], [24.02, 1.84, i.minZ + 0.24], '#f2f4f3', 0.012, 2);
  b.span('satin', [23.18, 1.28, i.minZ + 0.232], [23.96, 1.78, i.minZ + 0.244], '#dce8ec');
  b.span('metal', [23.56, 1.28, i.minZ + 0.238], [23.58, 1.78, i.minZ + 0.252], '#a8b2b8');
  b.span('satin', [23.18, 1.52, i.minZ + 0.22], [23.96, 1.54, i.minZ + 0.24], '#cad4d8');
  // Green clinical cross badge on left cabinet door
  b.span('satin', [23.33, 1.58, i.minZ + 0.244], [23.41, 1.72, i.minZ + 0.252], '#278f50');
  b.span('satin', [23.3, 1.61, i.minZ + 0.244], [23.44, 1.69, i.minZ + 0.252], '#278f50');
  // Strictly Z-separated brushed-steel clinical wall clock centered above cabinet (`[23.57, 2.1, i.minZ]`)
  if (CLOCKS_RUN) drawRoomClock(b.shape.bind(b), 'first-aid');
  else {
    // ART A18: the stopped clock goes when A18 is on for good.
    const fClkX = 23.57;
    const fClkY = 2.1;
    b.cylinder('metal', [fClkX, fClkY, i.minZ + 0.002], 0.145, 0.145, 0.024, '#9aa4aa', 20, 'z');
    b.cylinder('satin', [fClkX, fClkY, i.minZ + 0.027], 0.126, 0.126, 0.005, '#f7f8f6', 20, 'z');
    for (let h = 0; h < 12; h += 1) {
      const ang = (h / 12) * Math.PI * 2;
      const isQ = h % 3 === 0;
      b.span(
        'satin',
        [
          fClkX + Math.sin(ang) * 0.102 - (isQ ? 0.009 : 0.005),
          fClkY + Math.cos(ang) * 0.102 - (isQ ? 0.009 : 0.005),
          i.minZ + 0.033,
        ],
        [
          fClkX + Math.sin(ang) * 0.102 + (isQ ? 0.009 : 0.005),
          fClkY + Math.cos(ang) * 0.102 + (isQ ? 0.009 : 0.005),
          i.minZ + 0.036,
        ],
        isQ ? '#1c2428' : '#707b82'
      );
    }
    b.box(
      'satin',
      [fClkX + 0.024, fClkY + 0.028, i.minZ + 0.039],
      [0.008, 0.072, 0.004],
      '#1c2428',
      0,
      0,
      -0.65
    );
    b.box(
      'satin',
      [fClkX - 0.034, fClkY + 0.012, i.minZ + 0.041],
      [0.088, 0.007, 0.004],
      '#c4342b',
      0,
      0,
      -0.2
    );
    b.cylinder('metal', [fClkX, fClkY, i.minZ + 0.042], 0.01, 0.01, 0.006, '#7a848a', 10, 'z');
  }
  // 2. Rolling 2-tier stainless medical supply trolley (`[23.76, F, -34.05]`, clear of bin & couch)
  const tx = 23.76;
  const tz = -34.05;
  for (const dx of [-0.24, 0.24] as const) {
    for (const dz of [-0.18, 0.18] as const) {
      b.cylinder('satin', [tx + dx, F, tz + dz], 0.024, 0.024, 0.045, '#24292d', 10);
      b.cylinder('metal', [tx + dx, F + 0.045, tz + dz], 0.014, 0.014, 0.78, '#bcc4ca', 10);
    }
  }
  // Upper push handle bar & two brushed-steel instrument trays with perimeter guard rails
  b.cylinder('metal', [tx - 0.24, F + 0.825, tz - 0.18], 0.014, 0.014, 0.36, '#bcc4ca', 10, 'z');
  b.cylinder('metal', [tx - 0.24, 0.79, tz - 0.18], 0.008, 0.008, 0.48, '#bcc4ca', 8, 'x');
  b.cylinder('metal', [tx + 0.24, 0.79, tz - 0.18], 0.008, 0.008, 0.36, '#bcc4ca', 8, 'z');
  b.cylinder('metal', [tx - 0.24, 0.79, tz - 0.18], 0.008, 0.008, 0.36, '#bcc4ca', 8, 'z');
  for (const ty of [0.28, 0.72] as const) {
    b.rspan(
      'metal',
      [tx - 0.25, ty, tz - 0.19],
      [tx + 0.25, ty + 0.028, tz + 0.19],
      '#cfd6db',
      0.005,
      1
    );
  }
  // Trolley top supplies: green hard-shell first-aid kit, blue nitrile-glove box, antiseptic bottle, gauze rolls, kidney tray & coiled stethoscope
  b.rspan(
    'satin',
    [tx - 0.21, 0.748, tz - 0.14],
    [tx - 0.01, 0.878, tz + 0.05],
    '#26844b',
    0.012,
    2
  );
  b.span('satin', [tx - 0.14, 0.878, tz - 0.07], [tx - 0.08, 0.884, tz - 0.01], '#f6f6f4');
  // Coiled clinical stethoscope with brushed-chrome acoustic chest-piece on front-left of trolley top
  b.torus(
    'satin',
    [tx - 0.11, 0.755, tz + 0.12],
    0.052,
    0.007,
    Math.PI * 1.65,
    '#1f303e',
    [Math.PI / 2, 0, 0.4],
    6,
    14
  );
  b.cylinder('metal', [tx - 0.06, 0.748, tz + 0.14], 0.022, 0.022, 0.014, '#cfd6db', 12);
  b.rspan(
    'satin',
    [tx + 0.03, 0.748, tz - 0.14],
    [tx + 0.21, 0.815, tz - 0.01],
    '#2e7ba8',
    0.006,
    1
  );
  b.span('satin', [tx + 0.08, 0.815, tz - 0.1], [tx + 0.16, 0.82, tz - 0.05], '#e6f2f6');
  b.cylinder('satin', [tx + 0.06, 0.748, tz + 0.09], 0.028, 0.028, 0.12, '#8b4a26', 10);
  b.cylinder('satin', [tx + 0.06, 0.868, tz + 0.09], 0.016, 0.016, 0.024, '#f2f2ee', 10);
  for (const gz of [0.05, 0.12] as const) {
    b.cylinder('paint', [tx + 0.17, 0.748, tz + gz], 0.026, 0.026, 0.065, '#f6f4ee', 10);
  }
  b.rspan(
    'metal',
    [tx + 0.1, 0.748, tz + 0.02],
    [tx + 0.145, 0.766, tz + 0.14],
    '#cfd6db',
    0.006,
    1
  );
  // Lower shelf folded clinical blankets, medical triage clipboard & yellow/red sharps disposal box
  b.rspan(
    'fabric',
    [tx - 0.2, 0.308, tz - 0.14],
    [tx + 0.02, 0.388, tz + 0.14],
    '#dce6ea',
    0.012,
    1
  );
  b.rspan('oak', [tx - 0.18, 0.388, tz - 0.1], [tx, 0.4, tz + 0.11], '#8c653e', 0.003, 1);
  b.span('paint', [tx - 0.165, 0.4, tz - 0.085], [tx - 0.015, 0.405, tz + 0.095], '#f5f2e8');
  b.span('metal', [tx - 0.12, 0.405, tz - 0.095], [tx - 0.06, 0.415, tz - 0.065], '#b8c0c6');
  b.rspan('satin', [tx + 0.06, 0.308, tz - 0.11], [tx + 0.21, 0.49, tz + 0.11], '#d9a422', 0.01, 1);
  b.span('satin', [tx + 0.055, 0.49, tz - 0.115], [tx + 0.215, 0.525, tz + 0.115], '#c2342c');
  // Park the swivel stool with the visitor chair, out of the transfer bay.
  const stX = R.chair.x + 0.07;
  const stZ = R.chair.z - 1.06;
  for (let k = 0; k < 5; k += 1) {
    const a = (k / 5) * Math.PI * 2;
    b.box(
      'satin',
      [stX + Math.sin(a) * 0.11, F + 0.045, stZ + Math.cos(a) * 0.11],
      [0.028, 0.022, 0.22],
      '#2b3034',
      a
    );
    b.cylinder(
      'satin',
      [stX + Math.sin(a) * 0.21, F, stZ + Math.cos(a) * 0.21],
      0.02,
      0.02,
      0.036,
      '#1c2023',
      8
    );
  }
  b.cylinder('metal', [stX, F + 0.05, stZ], 0.022, 0.026, 0.41, '#b8c0c6', 12);
  b.cylinder('fabric', [stX, F + 0.46, stZ], 0.17, 0.17, 0.065, '#326f7a', 18);
  // Keep the step at the foot of the couch, leaving its long side clear.
  b.rspan('metal', [24.22, 0.18, -32.39], [24.52, 0.215, -31.97], '#bcc4ca', 0.005, 1);
  b.span('satin', [24.24, 0.215, -32.36], [24.5, 0.222, -32], '#2d3338');
  for (const sx2 of [24.25, 24.49] as const) {
    for (const sz2 of [-32.36, -32] as const) {
      b.cylinder('metal', [sx2, F, sz2], 0.014, 0.014, 0.18, '#aeb6bc', 8);
    }
  }
  // 4. Low oak & steel recovery side-console under east window (`x in [24.64, 24.98]`, `z in [-31.95, -30.55]`)
  const ex = i.maxX;
  b.span('oak', [ex - 0.34, 0.62, -31.95], [ex - 0.02, 0.66, -30.55], C.oak);
  b.span('oak', [ex - 0.32, 0.22, -31.91], [ex - 0.04, 0.25, -30.59], '#d2ae84');
  for (const lz of [-31.9, -30.6] as const) {
    for (const lx2 of [ex - 0.31, ex - 0.05] as const) {
      b.span('satin', [lx2 - 0.015, F, lz - 0.015], [lx2 + 0.015, 0.62, lz + 0.015], C.darkSteel);
    }
  }
  // Glass water jug, paper cup stack, tissue box & blood-pressure monitor on window console
  b.cylinder('glass', [ex - 0.18, 0.66, -31.68], 0.054, 0.064, 0.18, '#cce6ee', 14);
  b.cylinder('satin', [ex - 0.18, 0.66, -31.46], 0.032, 0.026, 0.11, '#f4f4f0', 12);
  b.rspan('satin', [ex - 0.26, 0.66, -31.26], [ex - 0.1, 0.74, -31.02], '#e6f0f2', 0.008, 1);
  b.span('satin', [ex - 0.21, 0.74, -31.18], [ex - 0.15, 0.785, -31.1], '#fafaf8');
  b.rspan('satin', [ex - 0.27, 0.66, -30.9], [ex - 0.09, 0.72, -30.68], '#31444e', 0.008, 1);
  b.span('satin', [ex - 0.24, 0.72, -30.86], [ex - 0.14, 0.726, -30.72], '#6d8a96');
  // Lower recovery console shelf: neatly stacked spare clinical blankets & green trauma cold-pack caddy
  b.rspan('fabric', [ex - 0.3, 0.25, -31.82], [ex - 0.06, 0.33, -31.34], '#7aa8a4', 0.016, 1);
  b.rspan('fabric', [ex - 0.29, 0.328, -31.78], [ex - 0.07, 0.398, -31.38], '#e8e5dc', 0.015, 1);
  b.rspan('satin', [ex - 0.29, 0.25, -31.18], [ex - 0.08, 0.42, -30.74], '#247c48', 0.014, 2);
  b.span('satin', [ex - 0.294, 0.32, -31.0], [ex - 0.288, 0.35, -30.92], '#f6f6f2');
  b.span('satin', [ex - 0.294, 0.305, -30.975], [ex - 0.288, 0.365, -30.945], '#f6f6f2');
  // Tall cream-ceramic indoor planter with two-tier parlour palm tucked in front-right east corner
  const faX = ex - 0.34;
  const faZ = -29.88;
  b.cylinder('satin', [faX, F, faZ], 0.175, 0.145, 0.36, '#e3ddd0', 16);
  b.cylinder('satin', [faX, F + 0.33, faZ], 0.19, 0.185, 0.04, '#c69e6d', 16);
  b.cylinder('fabric', [faX, F + 0.35, faZ], 0.16, 0.16, 0.02, '#4a3626', 14);
  // ART finRooms: the card palm goes when finRooms is on for good.
  if (LIVED_IN) palm((g, colour) => b.shape('foliage', g, colour), [faX, F + 0.36, faZ], 0.42, 7);
  for (let f = LIVED_IN ? 8 : 0; f < 8; f += 1) {
    const isOuter = f < 5;
    const ang = ((isOuter ? f : f - 5) / (isOuter ? 5 : 3)) * Math.PI * 2 + (isOuter ? 0.3 : 0.9);
    const h = isOuter ? 0.34 + (f % 2) * 0.09 : 0.54 + (f % 2) * 0.1;
    const spread = isOuter ? 0.16 : 0.1;
    const rx = Math.cos(ang);
    const rz = Math.sin(ang);
    b.box(
      'foliage',
      [faX + rx * (spread * 0.35), F + 0.36 + h * 0.45, faZ + rz * (spread * 0.35)],
      [0.015, h, 0.015],
      '#35552e',
      ang,
      isOuter ? 0.28 : 0.15
    );
    b.rbox(
      'foliage',
      [faX + rx * (spread * 0.85), F + 0.36 + h * 0.86, faZ + rz * (spread * 0.85)],
      [0.078, 0.015, 0.15],
      f % 2 === 0 ? '#2b5e34' : '#3d7442',
      0.005,
      1,
      ang,
      isOuter ? 0.46 : 0.26
    );
    b.rbox(
      'foliage',
      [faX + rx * (spread * 1.32), F + 0.36 + h * 0.78, faZ + rz * (spread * 1.32)],
      [0.056, 0.013, 0.115],
      f % 2 === 0 ? '#3c7240' : '#4d874e',
      0.005,
      1,
      ang,
      isOuter ? 0.74 : 0.52
    );
  }
  // Wave CY First Aid clinic micro-craft (strictly dielectric, zero 'metal' keys):
  // 1. Potted faceted aloe / peace-lily in a mint ceramic planter & medical log clipboard stand on the east oak sill
  // (oak windowsill spans x in [24.7875, 24.9075], z in [-32.64, -30.76], top y = 1.054).
  const sillY = 1.054;
  const alX = 24.842;
  const alZ = -32.22;
  b.cylinder('satin', [alX, sillY, alZ], 0.044, 0.04, 0.008, '#6aa397', 14);
  b.cylinder('satin', [alX, sillY + 0.008, alZ], 0.046, 0.036, 0.082, '#84bdb1', 14);
  b.cylinder('satin', [alX, sillY + 0.086, alZ], 0.049, 0.048, 0.014, '#c2e0d8', 14);
  b.cylinder('fabric', [alX, sillY + 0.096, alZ], 0.042, 0.042, 0.008, C.soil, 12);
  b.dodeca('fabric', [alX, sillY + 0.106, alZ], [0.034, 0.012, 0.034], '#342419', [0, 0.5, 0]);
  for (let aIdx = 0; aIdx < 7; aIdx += 1) {
    const ang = (aIdx / 7) * Math.PI * 2 + 0.25;
    const h = 0.115 + (aIdx % 3) * 0.024;
    b.cone(
      'foliage',
      [alX + Math.cos(ang) * 0.014, sillY + 0.102, alZ + Math.sin(ang) * 0.014],
      0.013,
      h,
      aIdx % 3 === 0 ? '#3b7446' : aIdx % 3 === 1 ? '#4f8c56' : '#649e62',
      5,
      [0.24 + (aIdx % 2) * 0.08, ang, 0]
    );
  }
  for (let lIdx = 0; lIdx < 5; lIdx += 1) {
    const la = (lIdx / 5) * Math.PI * 2 + 0.6;
    b.dodeca(
      'foliage',
      [alX + Math.cos(la) * 0.032, sillY + 0.132 + (lIdx % 2) * 0.014, alZ + Math.sin(la) * 0.032],
      [0.022, 0.012, 0.018],
      lIdx % 2 === 0 ? C.leafDark : C.leaf,
      [0.3, la, 0.15]
    );
  }
  // Two crisp cream peace-lily spathe blooms with golden spadix tips
  for (const [bxOff, bzOff, byOff] of [
    [-0.012, -0.014, 0.215],
    [0.01, 0.016, 0.195],
  ] as const) {
    b.cylinder(
      'foliage',
      [alX + bxOff, sillY + 0.102, alZ + bzOff],
      0.003,
      0.004,
      byOff - 0.102,
      '#34613b',
      5
    );
    b.cone(
      'paint',
      [alX + bxOff, sillY + byOff, alZ + bzOff],
      0.015,
      0.044,
      '#f6f4ec',
      5,
      [0.18, 0.5, -0.14]
    );
    b.cone(
      'satin',
      [alX + bxOff - 0.003, sillY + byOff + 0.01, alZ + bzOff],
      0.005,
      0.026,
      '#dfb33c',
      5,
      [0.12, 0.2, -0.1]
    );
  }
  // Clean medical log clipboard stand seated squarely on the east oak sill (z = -31.18, facing -x into clinic)
  const cbStandZ = -31.18;
  b.rspan(
    'oak',
    [24.8, sillY, cbStandZ - 0.115],
    [24.89, sillY + 0.018, cbStandZ + 0.115],
    C.oak,
    0.004,
    1
  );
  b.span(
    'oak',
    [24.868, sillY + 0.018, cbStandZ - 0.095],
    [24.888, sillY + 0.072, cbStandZ + 0.095],
    '#9e7346'
  );
  b.local([24.848, sillY + 0.132, cbStandZ], 0, (l) => {
    const tilt = 0.16;
    const planeX = (ly: number, proud: number) => ly * Math.sin(tilt) - proud * Math.cos(tilt);
    const planeY = (ly: number, proud: number) => ly * Math.cos(tilt) + proud * Math.sin(tilt);
    l.rbox('oak', [0, 0, 0], [0.012, 0.236, 0.184], '#9e7346', 0.003, 1, 0, 0, -tilt);
    l.box(
      'paint',
      [planeX(-0.004, 0.008), planeY(-0.004, 0.008), 0],
      [0.004, 0.204, 0.156],
      '#f7f5ee',
      0,
      0,
      -tilt
    );
    l.box(
      'satin',
      [planeX(0.072, 0.012), planeY(0.072, 0.012), 0],
      [0.003, 0.024, 0.136],
      '#267d4c',
      0,
      0,
      -tilt
    );
    for (let rl = 0; rl < 5; rl += 1) {
      const ry = 0.042 - rl * 0.028;
      l.box(
        'satin',
        [planeX(ry, 0.012), planeY(ry, 0.012), 0],
        [0.003, 0.006, 0.128 - (rl % 2) * 0.024],
        '#707d84',
        0,
        0,
        -tilt
      );
    }
    l.rbox(
      'satin',
      [planeX(0.104, 0.011), planeY(0.104, 0.011), 0],
      [0.016, 0.026, 0.068],
      '#b8c0c6',
      0.003,
      1,
      0,
      0,
      -tilt
    );
  });
  // Slim teal clinic pen resting cleanly on the front groove of the oak clipboard stand
  b.cylinder(
    'satin',
    [24.812, sillY + 0.023, cbStandZ - 0.075],
    0.005,
    0.005,
    0.14,
    '#2b7a78',
    8,
    'z'
  );
  // 2. Woven cream linen blanket & first-aid supply basket neatly tucked beneath the examination couch
  // (x in [24.31, 24.79], z in [-33.18, -32.62], y in [F, F + 0.24], strictly inside couch & clear of stools).
  const bkX0 = 24.31;
  const bkX1 = 24.79;
  const bkZ0 = -33.18;
  const bkZ1 = -32.62;
  b.rspan('fabric', [bkX0, F, bkZ0], [bkX1, F + 0.215, bkZ1], '#a88459', 0.016, 2);
  b.rspan(
    'fabric',
    [bkX0 - 0.008, F + 0.195, bkZ0 - 0.008],
    [bkX1 + 0.008, F + 0.232, bkZ1 + 0.008],
    '#7a5b38',
    0.009,
    1
  );
  b.rspan(
    'fabric',
    [bkX0 + 0.018, F + 0.205, bkZ0 + 0.018],
    [bkX1 - 0.018, F + 0.24, bkZ1 - 0.018],
    '#f0eadc',
    0.008,
    1
  );
  // Folded cream waffle-linen blanket with soft sage stripe + stacked gauze rolls & emerald pouch inside basket
  b.rspan(
    'fabric',
    [bkX0 + 0.04, F + 0.228, bkZ0 + 0.045],
    [bkX1 - 0.04, F + 0.292, bkZ0 + 0.31],
    '#f5f1e6',
    0.018,
    2
  );
  b.span(
    'fabric',
    [bkX0 + 0.038, F + 0.258, bkZ0 + 0.07],
    [bkX1 - 0.038, F + 0.278, bkZ0 + 0.28],
    '#6b9d96'
  );
  b.rspan(
    'satin',
    [bkX0 + 0.05, F + 0.228, bkZ1 - 0.21],
    [bkX1 - 0.19, F + 0.302, bkZ1 - 0.045],
    '#267d4c',
    0.012,
    1
  );
  b.span(
    'paint',
    [bkX0 + 0.046, F + 0.254, bkZ1 - 0.145],
    [bkX0 + 0.052, F + 0.278, bkZ1 - 0.115],
    '#f6f6f2'
  );
  for (const gx of [bkX1 - 0.13, bkX1 - 0.068] as const) {
    b.cylinder('paint', [gx, F + 0.232, bkZ1 - 0.125], 0.028, 0.028, 0.068, '#faf8f2', 12);
  }
  // 3. Wall-mounted stethoscope & blood-pressure cuff hook rack on the east dado wall between print & east window
  // (x = ex = 24.91, z in [-33.05, -32.73], y in [1.28, 1.64], strictly clear of dado rail, print, window & curtain).
  b.rspan('oak', [ex - 0.024, 1.558, -33.05], [ex, 1.632, -32.73], C.oak, 0.005, 1);
  b.span('satin', [ex - 0.028, 1.612, -33.035], [ex - 0.023, 1.624, -32.745], '#4d7f76');
  for (const hz of [-32.97, -32.81] as const) {
    b.cylinder('satin', [ex - 0.064, 1.594, hz], 0.008, 0.008, 0.042, '#b8c0c6', 8, 'x');
    b.cylinder('satin', [ex - 0.07, 1.594, hz], 0.013, 0.013, 0.009, '#ccd4d8', 8, 'x');
  }
  // Hanging clinical stethoscope on south hook (z = -32.97)
  b.torus(
    'satin',
    [ex - 0.048, 1.565, -32.97],
    0.042,
    0.006,
    Math.PI,
    '#b8c0c6',
    [0, Math.PI / 2, 0],
    6,
    12
  );
  b.torus(
    'satin',
    [ex - 0.048, 1.43, -32.97],
    0.044,
    0.007,
    Math.PI,
    '#1f303e',
    [0, Math.PI / 2, Math.PI],
    6,
    12
  );
  b.cylinder('satin', [ex - 0.048, 1.43, -33.014], 0.006, 0.006, 0.135, '#1f303e', 8);
  b.cylinder('satin', [ex - 0.048, 1.43, -32.926], 0.006, 0.006, 0.135, '#1f303e', 8);
  b.cylinder('satin', [ex - 0.048, 1.335, -32.97], 0.006, 0.006, 0.055, '#1f303e', 8);
  b.cylinder('satin', [ex - 0.056, 1.322, -32.97], 0.024, 0.024, 0.014, '#c4ccd2', 14, 'x');
  // Hanging blood-pressure cuff & squeeze bulb on north hook (z = -32.81)
  b.rspan(
    'fabric',
    [ex - 0.068, 1.355, -32.862],
    [ex - 0.028, 1.555, -32.758],
    '#2c4f6b',
    0.012,
    2
  );
  b.span('paint', [ex - 0.071, 1.445, -32.848], [ex - 0.066, 1.482, -32.772], '#edf1f2');
  b.cylinder('satin', [ex - 0.072, 1.405, -32.81], 0.022, 0.022, 0.012, '#cfd6db', 12, 'x');
  b.cylinder('paint', [ex - 0.076, 1.405, -32.81], 0.017, 0.017, 0.004, '#f8f8f4', 12, 'x');
  b.dodeca('satin', [ex - 0.052, 1.312, -32.805], [0.018, 0.028, 0.018], '#262d32', [0, 0.3, 0]);
  // 4. Framed calming botanical fern print balancing the bare clinic south wall between First-Aid poster & cabinet
  // (x in [22.68, 23.04], y in [1.55, 2.01], z = i.minZ, clear of poster 22.60, cabinet 23.12 & soap dispenser 1.44).
  const fpCx = 22.86;
  const fpCy = 1.78;
  b.rspan(
    'oak',
    [fpCx - 0.18, fpCy - 0.23, i.minZ],
    [fpCx + 0.18, fpCy + 0.23, i.minZ + 0.022],
    '#b88d5c',
    0.004,
    1
  );
  b.span(
    'paint',
    [fpCx - 0.155, fpCy - 0.205, i.minZ + 0.022],
    [fpCx + 0.155, fpCy + 0.205, i.minZ + 0.026],
    '#f5f1e6'
  );
  b.span(
    'paint',
    [fpCx - 0.125, fpCy - 0.165, i.minZ + 0.026],
    [fpCx + 0.125, fpCy + 0.165, i.minZ + 0.029],
    '#e8eee5'
  );
  // Layered botanical fern specimen artwork (+3 mm proud of parchment ground)
  b.box(
    'foliage',
    [fpCx, fpCy - 0.005, i.minZ + 0.032],
    [0.008, 0.25, 0.004],
    '#2d5c3d',
    0,
    0,
    -0.05
  );
  for (let fn = 0; fn < 6; fn += 1) {
    const fy = fpCy - 0.095 + fn * 0.042;
    const spanW = 0.088 - fn * 0.01;
    const fCol = fn % 2 === 0 ? '#3e734b' : '#568d5f';
    b.box(
      'foliage',
      [fpCx - spanW * 0.56, fy, i.minZ + 0.034],
      [spanW, 0.015, 0.004],
      fCol,
      0,
      0,
      -0.34
    );
    b.box(
      'foliage',
      [fpCx + spanW * 0.56, fy + 0.01, i.minZ + 0.034],
      [spanW, 0.015, 0.004],
      fCol,
      0,
      0,
      0.34
    );
  }
  b.cone(
    'foliage',
    [fpCx + 0.004, fpCy + 0.112, i.minZ + 0.033],
    0.014,
    0.036,
    '#4c8456',
    5,
    [0, 0, -0.05]
  );
  b.span(
    'satin',
    [fpCx - 0.06, fpCy - 0.145, i.minZ + 0.031],
    [fpCx + 0.06, fpCy - 0.138, i.minZ + 0.034],
    '#6e7d74'
  );
  b.layer = 'shell';
  panelLight(b, 23.2, -31.6);
}

/** Layered faceted botanical shrubs, rosemary/lavender cones & blooms over proud dark soil. */
function buildPlanterGreenery(
  b: FacilityBuilder,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  soilTopY: number,
  seed: number
) {
  const alongX = maxX - minX >= maxZ - minZ;
  const span = alongX ? maxX - minX : maxZ - minZ;
  const n = Math.max(4, Math.round(span / 0.32));
  const greens = ['#385c2d', '#4b7537', '#618b44', '#2e4e26'] as const;
  const blooms = ['#9270bc', '#e0a938', '#f1ebd8', '#d4647a'] as const;
  b.layer = 'dressing';
  for (let j = 0; j < n; j++) {
    const t = n === 1 ? 0.5 : j / (n - 1);
    const along = (alongX ? minX : minZ) + 0.17 + t * (span - 0.34);
    const acrossMid = alongX ? (minZ + maxZ) / 2 : (minX + maxX) / 2;
    const acrossOff = j % 2 === 0 ? -0.045 : 0.045;
    const cx = alongX ? along : acrossMid + acrossOff;
    const cz = alongX ? acrossMid + acrossOff : along;
    // Proud faceted soil mound under each shrub station
    b.dodeca('fabric', [cx, soilTopY + 0.012, cz], [0.14, 0.024, 0.12], C.soil, [
      0.1,
      j * 0.7 + seed,
      0,
    ]);
    // 3 overlapping faceted foliage clusters at varied scales and orientations
    const subOffsets: readonly [number, number, number, V3, number][] = [
      [-0.045, 0.095, -0.025, [0.115, 0.095, 0.105], 0],
      [0.055, 0.088, 0.032, [0.108, 0.088, 0.102], 1],
      [0.006, 0.145, -0.008, [0.095, 0.082, 0.092], 2],
    ];
    for (let s = 0; s < subOffsets.length; s++) {
      const [ox, oy, oz, rad, gOff] = subOffsets[s];
      const dx = alongX ? ox : oz;
      const dz = alongX ? oz : ox;
      b.dodeca(
        'foliage',
        [cx + dx, soilTopY + oy, cz + dz],
        rad,
        greens[(j + s + gOff + seed) % greens.length],
        [0.18 * (s - 1), j * 1.15 + s * 1.7 + seed, 0.14 * ((j + s) % 2 ? 1 : -1)]
      );
    }
    // Upright & slightly fanned 5-sided lavender/rosemary spikes
    for (let sp = 0; sp < 2; sp++) {
      const a = j * 1.9 + sp * 2.7 + seed;
      const rx = Math.cos(a) * 0.068;
      const rz = Math.sin(a) * 0.058;
      const h = 0.155 + ((j + sp) % 3) * 0.032;
      b.cone(
        'foliage',
        [cx + rx, soilTopY + 0.09, cz + rz],
        0.026,
        h,
        greens[(j + sp + 1 + seed) % greens.length],
        5,
        [Math.sin(a) * 0.22, a, -Math.cos(a) * 0.22]
      );
    }
    // Faceted botanical flower clusters perched naturally over the greenery
    for (let f = 0; f < 3; f++) {
      const a = j * 1.7 + f * 2.15 + seed;
      const bx = cx + Math.cos(a) * 0.082;
      const bz = cz + Math.sin(a) * 0.07;
      const by = soilTopY + 0.215 + (f % 2) * 0.038;
      b.dodeca(
        'foliage',
        [bx, by, bz],
        [0.027, 0.026, 0.027],
        blooms[(j + f + seed) % blooms.length],
        [0.3, a, 0.2]
      );
    }
  }
  b.layer = 'fittings';
}

/** On the hall side: door signs, pictograms, lamps over the doors, planters, the AED. */
function buildFrontage(b: FacilityBuilder) {
  b.glow = 0;
  if (LIVED_IN) {
    b.layer = 'dressing';
    drawHoseBoard((key, geometry, colour) => b.shape(key, geometry, colour));
  }
  const face = -28.6 + H;
  b.layer = 'fittings';
  const pictos: [number, AtlasRegion][] = [
    [-22.55, 'signToilets'],
    [-18.6, 'signAccessible'],
    [-17.45 + 0.02, 'signStaffRoom'],
    [23.0, 'signFirstAid'],
  ];
  for (const [x, region] of pictos) {
    b.span('satin', [x - 0.13, 1.42, face], [x + 0.13, 1.68, face + 0.012], '#f4f1ea');
    b.quad('print', [x, 1.55, face + 0.015], 0.22, 0.22, '+z', '#ffffff', region);
  }
  // Text boards over the doors (the lettering is drawn by StaffFacilities).
  for (const sign of FACILITY_SIGNS) {
    b.span(
      'satin',
      [sign.x - sign.width / 2, sign.y - 0.13, face],
      [sign.x + sign.width / 2, sign.y + 0.13, face + 0.025],
      C.signBoard
    );
    b.span(
      'metal',
      [sign.x - sign.width / 2 + 0.03, sign.y - 0.1, face + 0.025],
      [sign.x + sign.width / 2 - 0.03, sign.y - 0.095, face + 0.028],
      '#b08d57'
    );
  }
  // Rounded industrial bulkhead lamps with protective guard ribs over each outer door,
  // plus low-profile recessed ribbed threshold doormat strips outside every welfare & office entrance.
  // Accessible WC carries its signboard at y=2.60 (above the Document M assistance beacon),
  // so seat its bulkhead lamp at y=2.90 (clear of the 2.73 m signboard top and 3.45 m parapet).
  for (const d of FACILITY_DOORS.filter((door) => door.wall.outer)) {
    const x = (d.from + d.to) / 2;
    const lampY = d.room === 'accessible-wc' ? 2.9 : 2.7;
    b.rspan(
      'satin',
      [x - 0.13, lampY - 0.085, face],
      [x + 0.13, lampY + 0.085, face + 0.085],
      '#2a3336',
      0.018,
      2
    );
    b.quad('lamp', [x, lampY, face + 0.087], 0.18, 0.1, '+z', '#ffe1b0');
    for (const gx of [-0.045, 0.045])
      b.span(
        'satin',
        [x + gx - 0.006, lampY - 0.06, face + 0.086],
        [x + gx + 0.006, lampY + 0.06, face + 0.094],
        '#2a3336'
      );
    // Trim the threshold mat at either outward-swinging leaf.
    const matX0 = d.from + 0.02;
    const matX1 = d.swing > 0 ? d.to - 0.11 : d.to - 0.02;
    const matZ0 = face + 0.02;
    const matZ1 = face + 0.62;
    b.span('satin', [matX0, 0, matZ0], [matX1, 0.008, matZ1], '#202528');
    b.span('metal', [matX0, 0, matZ1], [matX1, 0.009, matZ1 + 0.022], '#b5bec2');
    b.span(
      'fabric',
      [matX0 + 0.035, 0.004, matZ0 + 0.032],
      [matX1 - 0.035, 0.012, matZ1 - 0.032],
      '#333b40'
    );
    for (let rib = 0; rib < 5; rib++) {
      const rz = matZ0 + 0.085 + rib * 0.105;
      b.span(
        'satin',
        [matX0 + 0.045, 0.011, rz - 0.011],
        [matX1 - 0.045, 0.015, rz + 0.011],
        '#1d2225'
      );
    }
  }
  // Welfare north frontage left pier (beneath obscured toilets window, clear of corner guard & toilets door):
  // 1. Framed Steel Mill-Shift Safety Board & Zero-LTI Days Counter Plaque (x in [-24.48, -23.46], y in [0.96, 1.60])
  b.rspan('satin', [-24.48, 0.96, face], [-23.46, 1.6, face + 0.042], '#233337', 0.01, 2);
  b.span('metal', [-24.49, 0.955, face], [-23.45, 0.985, face + 0.082], '#b8c2c6');
  b.span('satin', [-24.44, 1.0, face + 0.038], [-23.5, 1.565, face + 0.045], '#ece7da');
  // High-visibility safety-green header banner with white safety cross emblem & brass divider line
  b.span('satin', [-24.43, 1.472, face + 0.044], [-23.51, 1.558, face + 0.05], '#1f6b43');
  b.span('metal', [-24.43, 1.464, face + 0.044], [-23.51, 1.472, face + 0.05], '#c29b54');
  b.span('satin', [-24.395, 1.505, face + 0.049], [-24.345, 1.525, face + 0.053], '#f7f5ef');
  b.span('satin', [-24.38, 1.49, face + 0.049], [-24.36, 1.505, face + 0.053], '#f7f5ef');
  b.span('satin', [-24.38, 1.525, face + 0.049], [-24.36, 1.54, face + 0.053], '#f7f5ef');
  // Left panel: shift safety & inspection rota print
  b.quad('print', [-24.2, 1.24, face + 0.049], 0.42, 0.36, '+z', '#ffffff', 'rota');
  // Right panel: Zero-LTI Safety Days Counter plaque ("1 4 2" flip-digit tiles + safety status bar)
  b.rspan('satin', [-23.94, 1.18, face + 0.044], [-23.53, 1.43, face + 0.054], '#1e2528', 0.006, 1);
  const digitXs = [-23.86, -23.735, -23.61] as const;
  for (const dx of digitXs) {
    b.span('metal', [dx - 0.05, 1.215, face + 0.052], [dx + 0.05, 1.395, face + 0.056], '#9ea7ac');
    b.span(
      'satin',
      [dx - 0.044, 1.222, face + 0.055],
      [dx + 0.044, 1.388, face + 0.058],
      '#f5f2e8'
    );
  }
  // Crisp geometric digits "1", "4", "2" on the three Zero-LTI counter tiles (non-overlapping segments)
  const dz0 = face + 0.057;
  const dz1 = face + 0.061;
  // Digit "1"
  b.span('satin', [digitXs[0] - 0.006, 1.245, dz0], [digitXs[0] + 0.01, 1.365, dz1], '#1d2427');
  b.span('satin', [digitXs[0] - 0.02, 1.345, dz0], [digitXs[0] - 0.006, 1.362, dz1], '#1d2427');
  // Digit "4"
  b.span('satin', [digitXs[1] - 0.028, 1.312, dz0], [digitXs[1] - 0.014, 1.365, dz1], '#1d2427');
  b.span('satin', [digitXs[1] - 0.028, 1.296, dz0], [digitXs[1] + 0.01, 1.312, dz1], '#1d2427');
  b.span('satin', [digitXs[1] + 0.01, 1.245, dz0], [digitXs[1] + 0.024, 1.365, dz1], '#1d2427');
  // Digit "2"
  b.span('satin', [digitXs[2] - 0.026, 1.35, dz0], [digitXs[2] + 0.026, 1.365, dz1], '#1d2427');
  b.span('satin', [digitXs[2] + 0.012, 1.313, dz0], [digitXs[2] + 0.026, 1.35, dz1], '#1d2427');
  b.span('satin', [digitXs[2] - 0.026, 1.298, dz0], [digitXs[2] + 0.026, 1.313, dz1], '#1d2427');
  b.span('satin', [digitXs[2] - 0.026, 1.26, dz0], [digitXs[2] - 0.012, 1.298, dz1], '#1d2427');
  b.span('satin', [digitXs[2] - 0.026, 1.245, dz0], [digitXs[2] + 0.026, 1.26, dz1], '#1d2427');
  // Safety-status pill indicators below counter (green active, amber, red)
  b.span('satin', [-23.92, 1.055, face + 0.045], [-23.79, 1.13, face + 0.052], '#278a4e');
  b.span('satin', [-23.775, 1.055, face + 0.045], [-23.675, 1.13, face + 0.052], '#d8a224');
  b.span('satin', [-23.66, 1.055, face + 0.045], [-23.55, 1.13, face + 0.052], '#b5342c');
  // 2. Wall-mounted Brushed-Steel Drinking-Water Bottle-Filler Fountain with Drip Grate (x in [-23.30, -22.86])
  b.rspan('metal', [-23.26, 1.1, face], [-22.9, 1.58, face + 0.115], '#c6ced2', 0.012, 2);
  b.span('satin', [-23.205, 1.13, face + 0.045], [-22.955, 1.47, face + 0.117], '#242e33');
  b.cylinder('metal', [-23.08, 1.425, face + 0.088], 0.012, 0.01, 0.046, '#dfe4e7', 10);
  b.span('satin', [-23.18, 1.505, face + 0.113], [-22.98, 1.538, face + 0.12], '#1f262a');
  b.cylinder('satin', [-23.145, 1.522, face + 0.119], 0.008, 0.008, 0.006, '#2ea85a', 10, 'z');
  // Projecting stainless drinking-fountain basin with recessed louvered drip grate, bubbler & front push-bar
  b.rspan('metal', [-23.3, 0.88, face], [-22.86, 1.1, face + 0.26], '#cfd5d8', 0.014, 2);
  b.span('satin', [-23.24, 1.076, face + 0.045], [-22.92, 1.103, face + 0.215], '#242c30');
  for (let bar = 0; bar < 6; bar++) {
    const gx = -23.215 + bar * 0.054;
    b.span(
      'metal',
      [gx - 0.006, 1.098, face + 0.052],
      [gx + 0.006, 1.106, face + 0.208],
      '#cfd5d8'
    );
  }
  b.cylinder('metal', [-22.96, 1.1, face + 0.19], 0.015, 0.018, 0.048, '#dfe4e7', 12);
  b.torus('metal', [-22.98, 1.148, face + 0.19], 0.02, 0.006, Math.PI, '#dfe4e7', [0, 0, 0], 6, 10);
  b.rspan('metal', [-23.2, 0.94, face + 0.256], [-22.96, 1.028, face + 0.272], '#dfe4e7', 0.005, 1);
  b.rspan('metal', [-23.24, 0.68, face], [-22.92, 0.88, face + 0.175], '#b8c1c6', 0.01, 2);
  b.span('satin', [-23.18, 0.72, face + 0.172], [-22.98, 0.84, face + 0.179], '#2e373b');
  // Rounded AED cabinet with chrome handle, hinges, and visible defibrillator case with carry handle.
  b.rspan('satin', [21.2, 1.0, face], [21.6, 1.5, face + 0.14], '#2f9e55', 0.016, 2);
  b.span('glass', [21.24, 1.04, face + 0.14], [21.56, 1.46, face + 0.146], '#ffffff');
  b.rspan('satin', [21.28, 1.1, face + 0.03], [21.52, 1.35, face + 0.12], '#f2c94c', 0.018, 2);
  b.torus('satin', [21.4, 1.35, face + 0.075], 0.05, 0.01, Math.PI, '#24292c', [0, 0, 0], 6, 12);
  b.cylinder('metal', [21.575, 1.21, face + 0.152], 0.007, 0.007, 0.085, '#d7dbdd', 8);
  for (const hy of [1.1, 1.4])
    b.cylinder('metal', [21.204, hy, face + 0.142], 0.008, 0.008, 0.04, '#b8c0c4', 8);
  b.rspan('satin', [21.27, 1.62, face], [21.53, 1.88, face + 0.014], '#f4f1ea', 0.006, 1);
  b.quad('print', [21.4, 1.75, face + 0.016], 0.22, 0.22, '+z', '#ffffff', 'signAed');
  // Timber planters along the frontages with dark shadow plinth, chamfered coping, cast-iron corner brackets & faceted greenery.
  b.layer = 'fittings';
  for (const [k, p] of FACILITY_PLANTERS.entries()) {
    b.span(
      'satin',
      [p.minX + 0.015, 0, p.minZ + 0.015],
      [p.maxX - 0.015, 0.028, p.maxZ - 0.015],
      '#23292c'
    );
    b.rspan('oak', [p.minX, 0.026, p.minZ], [p.maxX, 0.52, p.maxZ], C.oak, 0.012, 2);
    b.rspan(
      'oak',
      [p.minX - 0.012, 0.515, p.minZ - 0.012],
      [p.maxX + 0.012, 0.56, p.maxZ + 0.012],
      '#b68a5c',
      0.01,
      2
    );
    for (const cx of [p.minX, p.maxX])
      for (const cz of [p.minZ, p.maxZ]) {
        const sx = cx === p.minX ? 1 : -1;
        const sz = cz === p.minZ ? 1 : -1;
        b.span(
          'satin',
          [cx - 0.006, 0.03, cz - 0.006],
          [cx + sx * 0.055, 0.51, cz + sz * 0.018],
          '#2b3033'
        );
        b.span(
          'satin',
          [cx - 0.006, 0.03, cz - 0.006],
          [cx + sx * 0.018, 0.51, cz + sz * 0.055],
          '#2b3033'
        );
      }
    b.span(
      'fabric',
      [p.minX + 0.04, 0.5, p.minZ + 0.04],
      [p.maxX - 0.04, 0.54, p.maxZ - 0.04],
      C.soil
    );
    buildPlanterGreenery(b, p.minX, p.maxX, p.minZ, p.maxZ, 0.54, k * 5);
  }

  // --- Hall-side architectural protection & mill-floor operations craft on both blocks ---
  const cornerTeal = '#1b4b4d';
  const bumperYellow = '#dfa822';
  const bumperCharcoal = '#22282b';
  const extRed = '#b82a24';
  const boardCream = '#ece6d8';

  // 1. Alternating yellow/charcoal high-visibility industrial steel corner bump-guards on all 8 outer block corners,
  // plus tubular yellow-and-charcoal forklift protection bollards guarding exposed hall-facing corners.
  for (const block of FACILITY_BLOCKS) {
    for (const cx of [block.minX, block.maxX]) {
      const sx = cx === block.minX ? -1 : 1;
      for (const cz of [block.minZ, block.maxZ]) {
        const sz = cz === block.minZ ? -1 : 1;
        const ox = cx + sx * H;
        const oz = cz + sz * H;
        // Heavy charcoal corner base boot (0..0.10 m)
        b.span(
          'satin',
          [Math.min(ox, ox + sx * 0.036), 0, Math.min(oz, oz - sz * 0.24)],
          [Math.max(ox, ox + sx * 0.036), 0.1, Math.max(oz, oz - sz * 0.24)],
          bumperCharcoal
        );
        b.span(
          'satin',
          [Math.min(ox + sx * 0.036, ox - sx * 0.24), 0, Math.min(oz, oz + sz * 0.036)],
          [Math.max(ox + sx * 0.036, ox - sx * 0.24), 0.1, Math.max(oz, oz + sz * 0.036)],
          bumperCharcoal
        );
        // 8 crisp alternating yellow and charcoal hazard bands (0.10..1.26 m) wrapping both faces without overlap
        for (let band = 0; band < 8; band++) {
          const y0 = 0.1 + band * 0.145;
          const y1 = y0 + 0.145;
          const col = band % 2 === 0 ? bumperYellow : bumperCharcoal;
          b.span(
            'satin',
            [Math.min(ox, ox + sx * 0.034), y0, Math.min(oz, oz - sz * 0.22)],
            [Math.max(ox, ox + sx * 0.034), y1, Math.max(oz, oz - sz * 0.22)],
            col
          );
          b.span(
            'satin',
            [Math.min(ox + sx * 0.034, ox - sx * 0.22), y0, Math.min(oz, oz + sz * 0.034)],
            [Math.max(ox + sx * 0.034, ox - sx * 0.22), y1, Math.max(oz, oz + sz * 0.034)],
            col
          );
        }
        // Bevelled dark-steel top cap (1.26..1.31 m)
        b.span(
          'satin',
          [Math.min(ox, ox + sx * 0.036), 1.26, Math.min(oz, oz - sz * 0.23)],
          [Math.max(ox, ox + sx * 0.036), 1.31, Math.max(oz, oz - sz * 0.23)],
          '#2b3236'
        );
        b.span(
          'satin',
          [Math.min(ox + sx * 0.036, ox - sx * 0.23), 1.26, Math.min(oz, oz + sz * 0.036)],
          [Math.max(ox + sx * 0.036, ox - sx * 0.23), 1.31, Math.max(oz, oz + sz * 0.036)],
          '#2b3236'
        );
      }
    }
    // Exposed hall-facing inner corners (office SW at x=10.6, welfare SE at x=-10.6) get corner steel bollards
    const innerX = block.id === 'office' ? block.minX - H - 0.32 : block.maxX + H + 0.32;
    const bollardZ = block.maxZ + H + 0.32;
    b.cylinder('satin', [innerX, 0, bollardZ], 0.12, 0.13, 0.05, bumperCharcoal, 10);
    b.cylinder('satin', [innerX, 0.05, bollardZ], 0.075, 0.075, 0.88, bumperYellow, 12);
    b.cylinder('satin', [innerX, 0.7, bollardZ], 0.078, 0.078, 0.16, bumperCharcoal, 12);
    b.cylinder('satin', [innerX, 0.93, bollardZ], 0.072, 0.075, 0.05, bumperCharcoal, 12);
  }

  // 2. Office block west wall (x = 10.6 - H, facing the central packing & conveyor corridor):
  // chamfered oak window planter box under the Manager Office window, bulkhead wall lamp above window,
  // wall-mounted Shift Safety & Production Notice Board, PPE/ear-defender cabinet, and red CO2 extinguisher plinth.
  const officeWest = 10.6 - H;
  // Oak window planter tucked flush beneath the Manager Office window (z in [-32.45, -30.55], x in [10.08..10.48])
  b.rspan('oak', [officeWest - 0.4, 0, -32.45], [officeWest - 0.01, 0.52, -30.55], C.oak, 0.012, 2);
  b.rspan(
    'oak',
    [officeWest - 0.415, 0.515, -32.465],
    [officeWest - 0.005, 0.56, -30.535],
    '#b68a5c',
    0.01,
    2
  );
  b.span('fabric', [officeWest - 0.36, 0.5, -32.4], [officeWest - 0.05, 0.54, -30.6], C.soil);
  buildPlanterGreenery(b, officeWest - 0.4, officeWest - 0.01, -32.45, -30.55, 0.54, 11);

  // Protective ribbed bulkhead wall lantern centered cleanly above the Manager Office west window
  b.rspan(
    'satin',
    [officeWest - 0.09, 2.68, -31.65],
    [officeWest, 2.86, -31.35],
    bumperCharcoal,
    0.018,
    2
  );
  b.span('lamp', [officeWest - 0.096, 2.71, -31.6], [officeWest - 0.088, 2.83, -31.4], '#ffe1b0');

  // Framed Shift Safety & Quality Notice Board + fire-extinguisher plinth on the office west wall (z = -29.55)
  b.rspan(
    'satin',
    [officeWest - 0.05, 1.18, -29.92],
    [officeWest, 2.02, -28.92],
    cornerTeal,
    0.01,
    2
  );
  b.span(
    'satin',
    [officeWest - 0.058, 1.24, -29.85],
    [officeWest - 0.048, 1.96, -28.99],
    boardCream
  );
  b.span(
    'satin',
    [officeWest - 0.064, 1.82, -29.81],
    [officeWest - 0.056, 1.93, -29.03],
    '#265c44'
  );
  for (const bz of [-29.66, -29.42, -29.18] as const) {
    b.span(
      'satin',
      [officeWest - 0.064, 1.34, bz - 0.08],
      [officeWest - 0.056, 1.74, bz + 0.08],
      '#dad2c2'
    );
  }
  // Red CO2 Fire Extinguisher on charcoal floor plinth beneath the notice board (z = -29.42)
  b.rspan(
    'satin',
    [officeWest - 0.34, 0, -29.59],
    [officeWest - 0.04, 0.08, -29.25],
    bumperCharcoal,
    0.008,
    1
  );
  b.cylinder('satin', [officeWest - 0.19, 0.08, -29.42], 0.095, 0.095, 0.62, extRed, 12);
  b.cylinder('satin', [officeWest - 0.19, 0.7, -29.42], 0.04, 0.085, 0.08, extRed, 10);
  b.cylinder('metal', [officeWest - 0.19, 0.78, -29.42], 0.026, 0.026, 0.09, '#c6ced2', 8);
  // Wall-mounted green PPE & ear-defender dispenser cabinet at north end of office west wall (z = -33.65)
  b.rspan(
    'satin',
    [officeWest - 0.24, 1.14, -33.98],
    [officeWest, 1.78, -33.34],
    '#235a42',
    0.014,
    2
  );
  b.span('glass', [officeWest - 0.246, 1.24, -33.9], [officeWest - 0.238, 1.68, -33.42], '#dce8ec');

  // 3. Welfare block east wall (x = -10.6 + H, facing the central packing & receiving corridor):
  // staff-room-east window runs z in [-33.2, -29.4], so mount an oak window planter beneath the
  // window and seat the safety notice board, extinguisher plinth, and PPE cabinet cleanly on the
  // solid north blockwork pier (z in [-36.0, -33.4]).
  const welfareEast = -10.6 + H;
  b.rspan(
    'oak',
    [welfareEast + 0.01, 0, -32.95],
    [welfareEast + 0.4, 0.52, -29.65],
    C.oak,
    0.012,
    2
  );
  b.rspan(
    'oak',
    [welfareEast + 0.005, 0.515, -32.965],
    [welfareEast + 0.415, 0.56, -29.635],
    '#b68a5c',
    0.01,
    2
  );
  b.span('fabric', [welfareEast + 0.05, 0.5, -32.9], [welfareEast + 0.36, 0.54, -29.7], C.soil);
  buildPlanterGreenery(b, welfareEast + 0.01, welfareEast + 0.4, -32.95, -29.65, 0.54, 17);

  // Bulkhead lantern centered cleanly above the staff-room-east window (z = -31.3)
  b.rspan(
    'satin',
    [welfareEast, 2.68, -31.45],
    [welfareEast + 0.09, 2.86, -31.15],
    bumperCharcoal,
    0.018,
    2
  );
  b.span('lamp', [welfareEast + 0.088, 2.71, -31.4], [welfareEast + 0.096, 2.83, -31.2], '#ffe1b0');

  // Framed Shift Safety Notice Board & red CO2 extinguisher on solid north pier (z = -35.8..-34.7)
  b.rspan(
    'satin',
    [welfareEast, 1.18, -35.8],
    [welfareEast + 0.05, 2.02, -34.7],
    cornerTeal,
    0.01,
    2
  );
  b.span(
    'satin',
    [welfareEast + 0.048, 1.24, -35.73],
    [welfareEast + 0.058, 1.96, -34.77],
    boardCream
  );
  b.span(
    'satin',
    [welfareEast + 0.056, 1.82, -35.69],
    [welfareEast + 0.064, 1.93, -34.81],
    '#265c44'
  );
  for (const bz of [-35.52, -35.25, -34.98] as const) {
    b.span(
      'satin',
      [welfareEast + 0.056, 1.34, bz - 0.08],
      [welfareEast + 0.064, 1.74, bz + 0.08],
      '#dad2c2'
    );
  }
  b.rspan(
    'satin',
    [welfareEast + 0.04, 0, -35.42],
    [welfareEast + 0.34, 0.08, -35.08],
    bumperCharcoal,
    0.008,
    1
  );
  b.cylinder('satin', [welfareEast + 0.19, 0.08, -35.25], 0.095, 0.095, 0.62, extRed, 12);
  b.cylinder('satin', [welfareEast + 0.19, 0.7, -35.25], 0.04, 0.085, 0.08, extRed, 10);
  b.cylinder('metal', [welfareEast + 0.19, 0.78, -35.25], 0.026, 0.026, 0.09, '#c6ced2', 8);
  // Glass-fronted green PPE dispenser cabinet on solid north pier (z in [-34.25, -33.55])
  b.rspan(
    'satin',
    [welfareEast, 1.14, -34.25],
    [welfareEast + 0.24, 1.78, -33.55],
    '#235a42',
    0.014,
    2
  );
  b.span(
    'glass',
    [welfareEast + 0.238, 1.24, -34.17],
    [welfareEast + 0.246, 1.68, -33.63],
    '#dce8ec'
  );
}

/** Lettered boards over the doors, on the hall side (painted signage: never translated). */
export const FACILITY_SIGNS: readonly {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
}[] = [
  { id: 'toilets', text: 'TOILETS', x: -21.65, y: 2.36, width: 1.1 },
  { id: 'accessible-wc', text: 'ACCESSIBLE WC', x: -19.5, y: 2.6, width: 1.3 },
  { id: 'staff-room', text: 'STAFF ROOM', x: -16.6, y: 2.36, width: 1.25 },
  { id: 'manager-office', text: 'MILL MANAGER', x: 15.65, y: 2.36, width: 1.4 },
  { id: 'meeting-room', text: 'MEETING ROOM', x: 20.5, y: 2.36, width: 1.4 },
  { id: 'first-aid', text: 'FIRST AID', x: 22.3, y: 2.36, width: 1.1 },
];

/** The face the sign boards stand on, plus their depth (for the lettering). */
export const FACILITY_SIGN_FACE_Z = -28.6 + H + 0.026;

export interface FacilityGeometrySet {
  /** `${layer}:${material}` -> merged geometry. */
  readonly merged: ReadonlyMap<string, THREE.BufferGeometry>;
}

let cached: FacilityGeometrySet | null = null;

/**
 * What Low keeps of the staff room stands in two places: in `dressing`, with its
 * own materials, and in `homely` for Low, where paint, steel and oak join the
 * satin, so that the board, the pictures, the clock, the radiator, the kettle, the
 * mugs and the rugs are three draws, and the mirrors a fourth. Only one of the two is ever drawn.
 */
function shareHomely(parts: Map<string, THREE.BufferGeometry[]>) {
  for (const [id, list] of [...parts]) {
    const [layer, key] = id.split(':');
    if (layer !== 'homely') continue;
    parts.set(`dressing:${key}`, [
      ...(parts.get(`dressing:${key}`) ?? []),
      ...list.map((g) => g.clone()),
    ]);
    if (key !== 'paint' && key !== 'metal' && key !== 'oak') continue;
    parts.set('homely:satin', [...(parts.get('homely:satin') ?? []), ...list]);
    parts.delete(id);
  }
  // The four mirrors hang in two layers: one draw, and none from far off.
  const mirrors = ['fittings:mirror', 'dressing:mirror'].flatMap((id) => {
    const list = parts.get(id) ?? [];
    parts.delete(id);
    return list;
  });
  if (mirrors.length) {
    parts.set('dressing:mirror', mirrors);
    parts.set(
      'homely:mirror',
      mirrors.map((g) => g.clone())
    );
  }
  return parts;
}

/** Build (once) and return the merged geometry for both blocks. */
export function getFacilityGeometry(): FacilityGeometrySet {
  if (cached) return cached;
  const merged = new Map<string, THREE.BufferGeometry>();
  for (const [id, list] of shareHomely(buildFacilityParts())) {
    const g = mergeGeometries(list, false);
    for (const part of list) part.dispose();
    if (!g) continue;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    merged.set(id, g);
  }
  cached = { merged };
  return cached;
}

/** Shared assembly for the batcher and per-piece clearance checks. */
export function buildFacilityParts(): Map<string, THREE.BufferGeometry[]> {
  const b = new FacilityBuilder();
  buildWalls(b);
  buildRoomFinishes(b);
  buildRoofs(b);
  buildStaffRoom(b);
  buildLockers(b);
  buildToilets(b);
  buildAccessibleWc(b);
  buildManagerOffice(b);
  buildMeetingRoom(b);
  buildFirstAid(b);
  buildFrontage(b);
  return b.parts;
}
