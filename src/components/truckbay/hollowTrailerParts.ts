/**
 * THE HOLLOW TRAILER (art entry D5): one box trailer that can be looked into.
 *
 * The towed and parked trailers were solid rounded boxes, so a docked trailer
 * opened its doors onto a flat white wall. This module is the same trailer
 * from outside, with a real opening at the back, a lining, a timber floor, a
 * headboard and the boxes over its tandem wheels. Docks, parked trailers and
 * later lorries all take it from here.
 *
 * Trailer-local metres, as everywhere in `OptimizedTruckBay`: origin at the
 * towing vehicle's coupling point on the ground, nose toward +z, tail -z.
 * Nothing here is React, a store or a clock.
 *
 * What a user of the module needs:
 *   HOLLOW_TRAILER                the clear space inside, and the sill
 *   TRAILER_CARGO_SLOTS           where pallets stand on the floor
 *   hollowTrailerSkin/Metal/Matte/Lining()   the four merged shapes (shared; never dispose)
 *   trailerDoorLeaf(side), trailerDoorMatrix(side, angle)   a leaf and where it hangs
 * The React parts are in `HollowTrailer.tsx`.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRAILER_BED_Y } from '../../constants/dockLoading';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

type Point = readonly [number, number, number];

/** The outer body, as `TRAILER_BOX` draws it, but standing on its frame. */
export const TRAILER_BODY = {
  halfWidth: 1.275,
  bottom: 0.69,
  top: 4.575,
  front: -0.15,
  rear: -11.35,
  radius: 0.05,
} as const;

/** The clear space inside: what a load, a person or a camera has. */
export const HOLLOW_TRAILER = {
  halfWidth: 1.2,
  /** Two millimetres under the bed, so a pallet standing at bed height rests on it. */
  floorY: TRAILER_BED_Y - 0.002,
  ceilingY: 4.36,
  headboardZ: -0.32,
  /** The doorway: the rear frame's inner face. */
  mouthZ: -11.3,
  /** The outer edge of the sill, where a dock plate's lip lands. */
  sillZ: -11.47,
} as const;

/**
 * The boxes over the tandem. The bed is 0.71 m up and the tyres reach 1.10 m,
 * so their tops stand inside the body (x 0.81 outward, z -7.18 to -9.52).
 */
export const TRAILER_WHEEL_BOX = {
  innerX: 0.77,
  top: 1.17,
  front: -7.06,
  rear: -9.64,
} as const;

/** The flour pallet's footprint (`getFlourPalletGeometry`): x across, z along. */
const PALLET = { width: 0.9, depth: 0.8 } as const;
const ROW_PITCH = 0.86;

export interface TrailerCargoSlot {
  readonly x: number;
  readonly z: number;
}
/**
 * Where pallets stand, headboard first: seven rows of two ahead of the wheel
 * boxes, then a file of three on the centre line that runs between them. The
 * place the forklift's own pallet slides to (`TRAILER_FORK_SLOT_Z`) is left.
 */
export const TRAILER_CARGO_SLOTS: readonly TrailerCargoSlot[] = [
  ...Array.from({ length: 7 }, (_, row) => row).flatMap((row) =>
    [-1, 1].map((side) => ({
      x: side * 0.475,
      z: HOLLOW_TRAILER.headboardZ - 0.07 - PALLET.depth / 2 - row * ROW_PITCH,
    }))
  ),
  ...[0, 1, 2].map((row) => ({ x: 0, z: -6.78 - row * ROW_PITCH })),
];
/** Where a pallet stands when its slide from the dock deck ends (CARGO_TRAILER_DEPTH_METRES). */
export const TRAILER_FORK_SLOT_Z = -9.98;

/** The kingpin a yard tractor couples to, under the nose; the wheel its plate slides under. */
export const TRAILER_KINGPIN = { z: -0.95, plateY: 0.53, pinBottom: 0.45 } as const;
/** The middle of the tandem: what the trailer turns about and tips about. */
export const TRAILER_AXLE_Z = -8.35;
/** The plate on the nose for a tractor's air and light lines. */
export const TRAILER_LINES = { x: 0, y: 1.24, z: -0.11 } as const;
/** The landing legs' line. */
export const TRAILER_LEG_Z = -1.85;

/** The rear doors: leaves standing on the sill, not hanging past the frame. */
export const HOLLOW_DOOR = {
  hingeX: 1.28,
  z: -11.38,
  depth: 0.1,
  width: 1.26,
  bottom: 0.72,
  top: 4.34,
  /** How far a leaf folded right back stands off the hinge line, clear of the side. */
  foldedStandOff: 0.15,
  /** A leaf tied back along the trailer's side. */
  foldedAngle: Math.PI * 1.5,
} as const;
const DOOR_CENTRE_Y = (HOLLOW_DOOR.bottom + HOLLOW_DOOR.top) / 2;

/** Rear lamps in the rear beam under the doors, where the open doors leave them. */
export const HOLLOW_REAR_LAMPS = [
  { lamp: 'brake', position: [-0.72, 0.585, -11.485], scale: [0.42, 0.13, 0.05] },
  { lamp: 'brake', position: [0.72, 0.585, -11.485], scale: [0.42, 0.13, 0.05] },
  { lamp: 'reverse', position: [-0.25, 0.585, -11.485], scale: [0.26, 0.13, 0.05] },
  { lamp: 'reverse', position: [0.25, 0.585, -11.485], scale: [0.26, 0.13, 0.05] },
  { lamp: 'left-signal', position: [-1.12, 0.585, -11.485], scale: [0.22, 0.13, 0.05] },
  { lamp: 'right-signal', position: [1.12, 0.585, -11.485], scale: [0.22, 0.13, 0.05] },
] as const satisfies readonly {
  lamp: 'brake' | 'reverse' | 'left-signal' | 'right-signal';
  position: Point;
  scale: Point;
}[];
export type HollowLamp = (typeof HOLLOW_REAR_LAMPS)[number]['lamp'];

const once = <T>(make: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= make());
};
const named = (geometry: THREE.BufferGeometry, name: string) => {
  geometry.name = name;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
};

/** Several shapes as one named, non-indexed geometry; the pieces are freed. */
export function joinParts(parts: readonly THREE.BufferGeometry[], name: string) {
  const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(flat, false);
  for (const part of [...parts, ...flat]) part.dispose();
  if (!merged) throw new Error(`Could not merge ${name}`);
  return named(merged, name);
}

/**
 * The outer skin, open at the back: the old rounded box without its rear and
 * under faces. The rounded rear edge stays as the opening's lip. With the
 * skirts and the arches over the tandem, one draw in the body paint.
 */
export const hollowTrailerSkin = once(() => {
  const { halfWidth, bottom, top, front, rear, radius } = TRAILER_BODY;
  const box = new RoundedBoxGeometry(halfWidth * 2, top - bottom, front - rear, 2, radius);
  const source = box.index ? box.toNonIndexed() : box;
  source.translate(0, (top + bottom) / 2, (front + rear) / 2);
  const { position, normal, uv } = source.attributes;
  const keep: number[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const corners = [i, i + 1, i + 2];
    const flat = (axis: 'getY' | 'getZ', at: number) =>
      corners.every((c) => Math.abs(position[axis](c) - at) < 1e-4);
    if (!flat('getZ', rear) && !flat('getY', bottom)) keep.push(...corners);
  }
  const pick = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const values = new Float32Array(keep.length * attribute.itemSize);
    keep.forEach((from, to) => {
      for (let k = 0; k < attribute.itemSize; k += 1)
        values[to * attribute.itemSize + k] = attribute.getComponent(from, k);
    });
    return new THREE.BufferAttribute(values, attribute.itemSize);
  };
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', pick(position));
  shell.setAttribute('normal', pick(normal));
  shell.setAttribute('uv', pick(uv));
  const parts: THREE.BufferGeometry[] = [shell];
  for (const side of [-1, 1]) {
    // One fender over both axles, and the skirt between it and the legs.
    parts.push(
      new THREE.BoxGeometry(0.35, 0.16, 2.9).translate(side * 1.42, 1.25, -8.35),
      new THREE.BoxGeometry(0.05, 0.64, 4.2).translate(side * 1.29, 0.64, -4.6)
    );
  }
  box.dispose();
  source.dispose();
  return joinParts(parts, 'hollow-trailer-skin');
});

/** Strips a merged plot geometry of its colours, for a material that reads none. */
const uncoloured = (geometry: THREE.BufferGeometry) => {
  geometry.deleteAttribute('color');
  return geometry;
};

/**
 * Everything of bare metal, one draw: under-frame, rear beam with its lamp
 * housings, the guard hung below it, roof cap, posts and rails, the slide
 * rails, axles and the coupling plate. `parked` adds the landing gear, down.
 * `floorFront` is for a trailer with a neck (`trailerNeck.ts`, which adds its
 * roof and front): the frame under the floor begins there, behind the drive wheels.
 */
function metalGeometry(parked: boolean, floorFront?: number): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const steel = '#ffffff';
  const { bottom, top } = TRAILER_BODY;
  // Under-frame and the rear beam, 2 cm proud of it, that carries the lamps.
  const necked = floorFront !== undefined;
  const frame = necked ? floorFront + 0.02 : -0.05;
  g.box([2.68, 0.16, frame + 11.41], [0, 0.61, (frame - 11.41) / 2], steel);
  g.box([2.66, 0.23, 0.12], [0, 0.575, -11.41], steel);
  if (!necked) g.box([2.62, 0.12, 11.3], [0, 4.62, -5.75], steel);
  // Cross members under the floor, seen from beside the trailer.
  for (let z = -2.6; z > -7.1; z -= 1.1) g.box([2.3, 0.11, 0.08], [0, 0.485, z], steel);
  for (const side of [-1, 1]) {
    g.box([0.14, 0.2, 5.6], [side * 1.05, 0.44, -6.7], steel);
    // Corner posts, front and rear. The rear pair carries the hinges.
    g.box([0.08, top - 0.53, 0.21], [side * 1.32, (top + 0.53) / 2, -11.355], steel);
    if (necked) g.box([0.06, 0.09, 12], [side * 1.3, 4.575, -5.35], steel);
    else {
      g.box([0.08, top - 0.53, 0.14], [side * 1.32, (top + 0.53) / 2, -0.18], steel);
      g.box([0.06, 0.09, 11.2], [side * 1.3, 4.575, -5.75], steel);
    }
    // The side rail that carries the tape, either side of the fender.
    for (const [a, b] of [
      [necked ? floorFront - 0.06 : -0.26, -6.85],
      [-9.85, -11.24],
    ])
      g.box([0.016, 0.12, a - b], [side * 1.283, 1.03, (a + b) / 2], steel);
    // The doorway: its posts stand between the lining and the skin.
    g.box([0.1, 3.66, 0.05], [side * 1.238, 2.525, -11.3], steel);
    // Air tanks between the legs and the tandem, on their straps.
    g.add(
      new THREE.CylinderGeometry(0.15, 0.15, 0.9, 12)
        .rotateX(Math.PI / 2)
        .translate(side * 0.55, 0.36, -5.4),
      steel
    );
    for (const z of [-5.15, -5.65]) g.box([0.05, 0.3, 0.04], [side * 0.55, 0.42, z], steel);
  }
  // Its underside is 8 mm below the roof lining, so the two never share a plane.
  g.box([2.44, 0.198, 0.05], [0, 4.451, -11.3], steel);
  if (!necked)
    for (const y of [0.95, 1.95, 2.95, 3.95]) g.box([2.48, 0.07, 0.04], [0, y, -0.13], steel);
  // The rear guard, hung from the beam: nothing stands up in the doorway.
  g.box([2.4, 0.14, 0.12], [0, 0.33, -11.62], steel);
  for (const side of [-1, 1]) g.box([0.12, 0.26, 0.13], [side * 0.85, 0.4, -11.5], steel);
  // Lamp housings: four walls round each lens, their faces 1.5 cm proud of it.
  for (const {
    position: [x, y],
    scale: [w, h],
  } of HOLLOW_REAR_LAMPS) {
    const t = 0.018;
    const z = -11.4975;
    const d = 0.055;
    for (const s of [-1, 1]) {
      g.box([w + 2 * t, t, d], [x, y + s * (h / 2 + t / 2), z], steel);
      g.box([t, h, d], [x + s * (w / 2 + t / 2), y, z], steel);
    }
  }
  // Two axles and their springs.
  for (const z of [-7.7, -9.0]) {
    g.add(
      new THREE.CylinderGeometry(0.085, 0.085, 2.1, 10).rotateZ(Math.PI / 2).translate(0, 0.5, z),
      steel
    );
    for (const side of [-1, 1]) g.box([0.09, 0.07, 1.0], [side * 0.7, 0.4, z], steel);
  }
  // The coupling plate under the nose, its lead-in, and the kingpin.
  if (!necked) {
    g.box([1.1, 0.02, 1.2], [0, 0.522, -0.95], steel);
    g.add(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 12).translate(0, 0.485, -0.95), steel);
    g.add(new THREE.CylinderGeometry(0.065, 0.065, 0.018, 12).translate(0, 0.459, -0.95), steel);
  }
  if (parked) {
    // Where a yard tractor's air and light lines plug in.
    g.box([0.44, 0.14, 0.06], [TRAILER_LINES.x, TRAILER_LINES.y, TRAILER_LINES.z - 0.02], steel);
    for (const side of [-1, 1]) {
      const x = side * 0.92;
      const z = TRAILER_LEG_Z;
      // A square tube bolted to the frame, the leg inside it, and a wide shoe
      // with turned-up ends. The old legs were 12 cm sticks.
      g.box([0.34, 0.05, 0.34], [x, 0.515, z], steel);
      g.box([0.24, 0.24, 0.24], [x, 0.4, z], steel);
      g.box([0.17, 0.24, 0.17], [x, 0.22, z], steel);
      g.box([0.5, 0.045, 0.4], [x, 0.0475, z], steel);
      g.box([0.26, 0.05, 0.26], [x, 0.092, z], steel);
      for (const end of [-1, 1])
        g.add(
          new THREE.BoxGeometry(0.5, 0.03, 0.1)
            .rotateX(end * -0.5)
            .translate(x, 0.075, z + end * 0.23),
          steel
        );
      // A stay from the leg back up to the frame.
      g.beam([x, 0.34, z - 0.08], [x, 0.54, z - 0.72], 0.07, steel);
    }
    // The shaft that joins the legs, and the winding gear and crank on the near side.
    g.box([1.6, 0.06, 0.06], [0, 0.42, TRAILER_LEG_Z], steel);
    g.box([0.13, 0.2, 0.2], [1.1, 0.42, TRAILER_LEG_Z], steel);
    g.box([0.2, 0.04, 0.04], [1.26, 0.42, TRAILER_LEG_Z], steel);
    g.box([0.03, 0.3, 0.04], [1.36, 0.3, TRAILER_LEG_Z], steel);
    g.box([0.12, 0.035, 0.035], [1.42, 0.165, TRAILER_LEG_Z], steel);
  }
  // Seated on the body's own bottom edge.
  if (bottom < 0.69) throw new Error('The trailer frame no longer meets its body');
  return named(
    uncoloured(g.finish()),
    parked ? 'hollow-trailer-metal-parked' : 'hollow-trailer-metal'
  );
}
export const hollowTrailerMetal = once(() => metalGeometry(false));
export const parkedTrailerMetal = once(() => metalGeometry(true));
/** The same for a trailer with a neck, whose floor frame begins at `floorFront`. */
export const neckedTrailerMetal = (floorFront: number) => metalGeometry(false, floorFront);

const TAPE = { red: '#c0271f', white: '#e9e6dd' } as const;
const RUBBER = '#16191c';

/**
 * Paint, tape and rubber, one draw toned per vertex: the mudflaps and the
 * red-and-white tape. `parked` adds unlit lenses and the thin gold line under
 * the haulier's board.
 */
function matteGeometry(parked: boolean, floorFront = 0): THREE.BufferGeometry {
  const g = new PlotGeometry();
  // ART D4: one yellow line, as lorries here wear it, and the tractor's wheels in under its body.
  const crewed = artOn('D4');
  const tape = crewed ? { red: '#d2a733', white: '#d2a733' } : TAPE;
  for (const side of [-1, 1]) {
    // On a lorry the pair under the nose trails the drive axle's tyres.
    // The tractor under a neck carries its own.
    for (const z of parked || floorFront < 0 ? [-9.74] : [-9.74, -0.42]) {
      const x = side * (crewed && z > -1 ? 0.86 : 1.375);
      g.rolled([0.42, 0.42, 0.03], [x, 0.21, z], RUBBER, 0.01);
      g.box([0.46, 0.07, 0.07], [x, 0.435, z], '#7d868b');
    }
  }
  let index = 0;
  for (const [front, count] of [floorFront < 0 ? [-1.31, 11] : [-0.31, 13], [-9.92, 2]])
    for (let k = 0; k < count; k += 1, index += 1)
      for (const side of [-1, 1])
        g.box(
          [0.012, 0.06, 0.49],
          [side * 1.294, 1.03, front - k * 0.5 - 0.245],
          index % 2 ? tape.white : tape.red
        );
  if (parked) {
    for (const { lamp, position, scale } of HOLLOW_REAR_LAMPS)
      g.box(
        scale,
        position,
        lamp === 'brake' ? '#6a1517' : lamp === 'reverse' ? '#b9c1c2' : '#7a5214'
      );
    for (const side of [-1, 1]) {
      for (const z of [-1.6, -4.4, -7.2, -10.0])
        g.box([0.05, 0.1, 0.24], [side * 1.31, 1.45, z], '#8a5c14');
      for (const z of [-3, -6, -9]) g.box([0.05, 0.1, 0.2], [side * 1.31, 4.4, z], '#8a5c14');
      g.box([0.06, 0.12, 0.18], [side * 1.28, 4.46, -0.4], '#8a5c14');
      g.box([0.06, 0.12, 0.18], [side * 1.28, 4.46, -11.1], '#6a1517');
      g.box([0.012, 0.035, 7.3], [side * 1.304, 1.72, -5.65], '#d5a429');
    }
    for (const x of [-0.3, 0, 0.3]) g.box([0.14, 0.1, 0.08], [x, 4.52, -11.32], '#6a1517');
  }
  return named(g.finish(), parked ? 'hollow-trailer-matte-parked' : 'hollow-trailer-matte');
}
export const hollowTrailerMatte = once(() => matteGeometry(false));
export const parkedTrailerMatte = once(() => matteGeometry(true));
export const neckedTrailerMatte = (floorFront: number) => matteGeometry(false, floorFront);

/**
 * How much of the daylight at the doorway reaches a point of the lining, baked
 * into its vertex colours: no lamp and no shadow map lights the inside of a
 * trailer, and without it a hole reads as a painted panel.
 */
export function trailerDaylight(x: number, y: number, z: number, ny = 0): number {
  const { halfWidth, floorY, ceilingY } = HOLLOW_TRAILER;
  const open = THREE.MathUtils.clamp(-z / 11.35, 0, 1);
  let light = 0.36 + 0.64 * Math.pow(open, 1.7);
  const edge = (distance: number, depth: number, reach: number) =>
    1 - depth * Math.exp(-Math.max(0, distance) / reach);
  if (Math.abs(ny) < 0.5) light *= edge(y - floorY, 0.32, 0.22) * edge(ceilingY - y, 0.24, 0.3);
  else light *= edge(halfWidth - Math.abs(x), 0.34, 0.2);
  if (ny < -0.5) light *= 0.72;
  light *= edge(HOLLOW_TRAILER.headboardZ - z, 0.25, 0.4);
  return light;
}

type Facing = 'up' | 'down' | 'left' | 'right' | 'nose' | 'tail';
const FACING: Readonly<Record<Facing, Point>> = {
  up: [0, 1, 0],
  down: [0, -1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  nose: [0, 0, 1],
  tail: [0, 0, -1],
};

/** Quads with a tone per vertex, each turned to face the way it is told. */
class Lining {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private color: number[] = [];
  private readonly tone = new THREE.Color();
  private readonly u = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  quad(facing: Facing, a: Point, b: Point, c: Point, d: Point, hex: string) {
    const n = FACING[facing];
    this.u.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    this.v.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    this.u.cross(this.v);
    const right = this.u.x * n[0] + this.u.y * n[1] + this.u.z * n[2] > 0;
    this.tone.set(hex);
    for (const p of right ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) {
      this.position.push(...p);
      this.normal.push(...n);
      this.uv.push(p[2], p[1]);
      const light = trailerDaylight(p[0], p[1], p[2], n[1]);
      this.color.push(this.tone.r * light, this.tone.g * light, this.tone.b * light);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    return g;
  }
}

const PLY = ['#b3966a', '#a98c60', '#bb9f74', '#ad9166'] as const;
const PANEL = ['#d9dad3', '#d2d4ce', '#dcddd6'] as const;
const BOARD = ['#8a6b48', '#7d5f3f', '#94744f', '#836545', '#8e6f4b', '#79603f'] as const;
const CHANNEL = '#596065';

/**
 * The lining: ply to chest height, pale panels above, a steel post every
 * 1.1 m, a slotted lashing rail, roof bows, a plank floor with two roller
 * tracks, a headboard and the wheel boxes. One draw, toned by
 * `trailerDaylight`.
 */
export const hollowTrailerLining = once(() => {
  const g = new Lining();
  const { halfWidth: w, floorY: f, ceilingY: c, headboardZ: h, mouthZ, sillZ } = HOLLOW_TRAILER;
  const kick = f + 1.24;
  const bays = 10;
  const at = (i: number) => h - (i / bays) * (h - mouthZ);
  const half = 0.045;
  for (const side of [-1, 1] as const) {
    const inward: Facing = side < 0 ? 'right' : 'left';
    /** A piece of the wall between two heights, `proud` metres in from the lining. */
    const panel = (z0: number, z1: number, y0: number, y1: number, hex: string, proud = 0) => {
      const x = side * (w - proud);
      g.quad(inward, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], hex);
    };
    for (let i = 0; i < bays; i += 1) {
      const [z0, z1] = [at(i), at(i + 1)];
      const middle = (z0 + z1) / 2;
      const ply = PLY[(i + (side > 0 ? 2 : 0)) % PLY.length];
      const pale = PANEL[(i + (side > 0 ? 1 : 0)) % PANEL.length];
      for (const [a, b] of [
        [z0, middle],
        [middle, z1],
      ]) {
        // Down past the boards' edge, so no daylight shows along the foot of the wall.
        panel(a, b, f - 0.02, f + 0.28, ply);
        panel(a, b, f + 0.28, kick, ply);
        panel(a, b, kick, 3.5, pale);
        panel(a, b, 3.5, c, pale);
      }
      // The post at this bay's far end, 3 cm proud, with its two cheeks.
      const proud = 0.03;
      const post = i === bays - 1 ? z1 + half : z1;
      panel(post + half, post - half, f, kick, '#8b9397', proud);
      panel(post + half, post - half, kick, c, '#a4abad', proud);
      const [x0, x1] = [side * w, side * (w - proud)];
      for (const end of [-1, 1]) {
        const z = post + end * half;
        g.quad(
          end < 0 ? 'tail' : 'nose',
          [x0, f, z],
          [x1, f, z],
          [x1, c, z],
          [x0, c, z],
          '#737b80'
        );
      }
      // Lashing rail, with a dark slot every 28 cm.
      panel(z0 - half, z1 + half, kick - 0.045, kick + 0.045, '#9aa1a4', 0.018);
      for (let s = 1; s <= 3; s += 1) {
        const z = z0 - 0.275 * s;
        panel(z + 0.035, z - 0.035, kick - 0.014, kick + 0.014, '#22272a', 0.0205);
      }
      // A pale strip where pallets and forks have rubbed the ply.
      panel(z0 - half, z1 + half, f + 0.42, f + 0.5, '#c9b48d', 0.0035);
    }
  }
  // Roof panels with a bow at each post.
  for (let i = 0; i < bays; i += 1) {
    const [z0, z1] = [at(i), at(i + 1)];
    for (const [a, b] of [
      [-w, -0.6],
      [-0.6, 0],
      [0, 0.6],
      [0.6, w],
    ])
      g.quad('down', [a, c, z0], [b, c, z0], [b, c, z1], [a, c, z1], PANEL[i % PANEL.length]);
    if (i === bays - 1) continue;
    const y = c - 0.05;
    const [n, t] = [z1 + 0.03, z1 - 0.03];
    g.quad('down', [-w, y, n], [w, y, n], [w, y, t], [-w, y, t], '#a4abad');
    g.quad('tail', [-w, y, t], [w, y, t], [w, c, t], [-w, c, t], '#8b9397');
    g.quad('nose', [-w, y, n], [w, y, n], [w, c, n], [-w, c, n], '#8b9397');
  }
  // Floor: a dark base, planks with a gap between them, and the roller tracks.
  const base = f - 0.012;
  g.quad('up', [-w, base, h], [w, base, h], [w, base, mouthZ], [-w, base, mouthZ], '#1c1712');
  const planks = 12;
  const pitch = (2 * w) / planks;
  for (let i = 0; i < planks; i += 1) {
    const x0 = -w + i * pitch + 0.004;
    const x1 = x0 + pitch - 0.008;
    // Boards butt at staggered joints, so no line runs right across.
    const joints = [h, h - 2.7 - ((i * 5) % 7) * 0.42, h - 6.4 - ((i * 3) % 5) * 0.5, mouthZ];
    for (let j = 0; j < joints.length - 1; j += 1) {
      const from = joints[j] - (j ? 0.005 : 0);
      const to = joints[j + 1];
      const cuts = Math.ceil((from - to) / 1.4);
      const hex = BOARD[(i * 2 + j * 3) % BOARD.length];
      for (let k = 0; k < cuts; k += 1) {
        const a = from + ((to - from) * k) / cuts;
        const b = from + ((to - from) * (k + 1)) / cuts;
        g.quad('up', [x0, f, a], [x1, f, a], [x1, f, b], [x0, f, b], hex);
      }
    }
  }
  for (const x of [-0.475, 0.475])
    for (let i = 0; i < bays; i += 1) {
      const [a, b] = [at(i), at(i + 1)];
      const y = f + 0.0035; // proud of the boards by more than a flush face's 1.5 mm
      const [l, r] = [x - 0.075, x + 0.075];
      g.quad('up', [l, y, a], [r, y, a], [r, y, b], [l, y, b], CHANNEL);
      for (let k = 0; k < 4; k += 1) {
        const z = a + ((b - a) * (k + 0.5)) / 4;
        const [n, t] = [z + 0.045, z - 0.045];
        const top = y + 0.0035;
        g.quad(
          'up',
          [l + 0.02, top, n],
          [r - 0.02, top, n],
          [r - 0.02, top, t],
          [l + 0.02, top, t],
          '#a7adaf'
        );
      }
    }
  // The steel sill, from the doorway out to the rear beam's edge.
  g.quad(
    'up',
    [-1.26, f, mouthZ],
    [1.26, f, mouthZ],
    [1.26, f, sillZ],
    [-1.26, f, sillZ],
    '#747c80'
  );
  g.quad(
    'tail',
    [-1.26, 0.69, sillZ],
    [1.26, 0.69, sillZ],
    [1.26, f, sillZ],
    [-1.26, f, sillZ],
    '#747c80'
  );
  // Headboard: ply, two uprights and a rail.
  for (let i = 0; i < 4; i += 1) {
    const x0 = -w + (i * w) / 2;
    const x1 = x0 + w / 2;
    const foot = f - 0.02;
    g.quad('tail', [x0, foot, h], [x1, foot, h], [x1, kick, h], [x0, kick, h], PLY[i]);
    g.quad('tail', [x0, kick, h], [x1, kick, h], [x1, c, h], [x0, c, h], PANEL[i % 3]);
  }
  for (const x of [-0.6, 0.6]) {
    const z = h - 0.02;
    g.quad(
      'tail',
      [x - 0.04, f, z],
      [x + 0.04, f, z],
      [x + 0.04, c, z],
      [x - 0.04, c, z],
      '#8b9397'
    );
  }
  g.quad(
    'tail',
    [-w, kick - 0.05, h - 0.024],
    [w, kick - 0.05, h - 0.024],
    [w, kick + 0.05, h - 0.024],
    [-w, kick + 0.05, h - 0.024],
    '#9aa1a4'
  );
  // The wheel boxes: steel, their rear ends striped for the forklift driver.
  const { innerX, top, front, rear } = TRAILER_WHEEL_BOX;
  for (const side of [-1, 1] as const) {
    const [i, o] = [side * innerX, side * w];
    for (let k = 0; k < 3; k += 1) {
      const a = front + ((rear - front) * k) / 3;
      const b = front + ((rear - front) * (k + 1)) / 3;
      g.quad(
        side < 0 ? 'right' : 'left',
        [i, f, a],
        [i, f, b],
        [i, top, b],
        [i, top, a],
        '#868e92'
      );
      g.quad('up', [i, top, a], [i, top, b], [o, top, b], [o, top, a], '#a0a7a9');
    }
    for (let k = 0; k < 5; k += 1) {
      const y0 = f + ((top - f) * k) / 5;
      const y1 = f + ((top - f) * (k + 1)) / 5;
      g.quad(
        'tail',
        [i, y0, rear],
        [o, y0, rear],
        [o, y1, rear],
        [i, y1, rear],
        k % 2 ? '#22272a' : '#cfa125'
      );
    }
    g.quad('nose', [i, f, front], [o, f, front], [o, top, front], [i, top, front], '#868e92');
  }
  return named(g.geometry(), 'hollow-trailer-lining');
});

export type DoorSide = -1 | 1;

/**
 * One closed leaf in its hinge's frame (origin on the hinge line at the
 * leaf's middle height): the panel in body paint, and its hardware toned per
 * vertex. The outer face is toward -z.
 */
export const trailerDoorLeaf = (() => {
  const make = (side: DoorSide) =>
    once(() => {
      const { width, depth, bottom, top, hingeX } = HOLLOW_DOOR;
      const height = top - bottom;
      const middle = -side * (width / 2);
      const panel = named(
        uncoloured(
          (() => {
            const g = new PlotGeometry();
            g.box([width, height, depth], [middle, 0, 0], '#ffffff');
            return g.finish();
          })()
        ),
        'hollow-trailer-door'
      );
      const g = new PlotGeometry();
      const steel = '#8f999e';
      const outer = -depth / 2;
      const y = (world: number) => world - DOOR_CENTRE_Y;
      const x = (world: number) => side * world - side * hingeX;
      for (const rod of [0.445, 0.86]) {
        g.box([0.035, height - 0.1, 0.035], [x(rod), 0, outer - 0.035], steel);
        for (const at of [0.92, 1.8, 2.9, 4.15])
          g.box([0.06, 0.05, 0.07], [x(rod), y(at), outer - 0.03], steel);
        g.box([0.255, 0.04, 0.04], [x(rod + 0.1275), y(1.55), outer - 0.065], steel);
      }
      for (const at of [0.9, 1.75, 3.0, 4.12])
        g.box([0.18, 0.1, 0.05], [x(1.21), y(at), outer - 0.02], steel);
      // The right leaf carries the strip that covers the joint.
      if (side > 0) g.box([0.06, height - 0.08, 0.025], [x(0), 0, outer - 0.0075], steel);
      // Inside: a rubber seal round the edge, and three stiffening ribs.
      const inner = depth / 2;
      for (const s of [-1, 1]) {
        g.box(
          [width - 0.02, 0.05, 0.022],
          [middle, s * (height / 2 - 0.035), inner + 0.009],
          RUBBER
        );
        g.box(
          [0.05, height - 0.1, 0.022],
          [middle + s * (width / 2 - 0.035), 0, inner + 0.009],
          RUBBER
        );
      }
      for (const at of [-1.1, 0, 1.1])
        g.box([width - 0.2, 0.09, 0.018], [middle, at, inner + 0.007], '#b9bdb8');
      return { panel, hardware: named(g.finish(), 'hollow-trailer-door-hardware') };
    });
  const leaves = { [-1]: make(-1), 1: make(1) } as const;
  return (side: DoorSide) => leaves[side]();
})();

/**
 * Where a leaf hangs when opened by `angle` radians: about its hinge, and past
 * a right angle and a bit standing off, as a strap hinge does, until at
 * `foldedAngle` it lies along the trailer's side.
 */
export function trailerDoorMatrix(
  side: DoorSide,
  angle: number,
  out = new THREE.Matrix4()
): THREE.Matrix4 {
  const fold = THREE.MathUtils.smoothstep(angle, Math.PI * 0.6, HOLLOW_DOOR.foldedAngle);
  return out
    .makeRotationY(-side * angle)
    .setPosition(
      side * (HOLLOW_DOOR.hingeX + HOLLOW_DOOR.foldedStandOff * fold),
      DOOR_CENTRE_Y,
      HOLLOW_DOOR.z
    );
}

/** Both leaves placed at one angle and merged, for a trailer whose doors stay as they are. */
export function placedTrailerDoors(angle: number): {
  panel: THREE.BufferGeometry;
  hardware: THREE.BufferGeometry;
} {
  const place = (kind: 'panel' | 'hardware') =>
    joinParts(
      ([-1, 1] as const).map((side) =>
        trailerDoorLeaf(side)[kind].clone().applyMatrix4(trailerDoorMatrix(side, angle))
      ),
      `hollow-trailer-${kind}-placed`
    );
  return { panel: place('panel'), hardware: place('hardware') };
}
