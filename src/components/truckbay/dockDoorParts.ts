/**
 * THE DOCK'S ROLLING DOOR, SHELTER HOOD AND PLATE, AS SHAPES.
 *
 * All in one dock's own frame: x across the bay, y up, `v` metres out from the
 * hall's old threshold line (world z 48 at shipping, -48 turned round at
 * receiving). TruckBay's dock groups start at the yard line, 2 m further out,
 * so `v = u + 2` (`DOCK_V`).
 */
import * as THREE from 'three';
import { DOCK_DECK } from '../../constants/dockLoading';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { HALL_TRIM } from '../infrastructure/hallMasonry';
import { SECTIONAL_DOOR } from './sectionalDoorSize';

type Side = 'x' | 'y' | 'z' | '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
const SIDES: readonly Side[] = ['+x', '-x', '+y', '-y', '+z', '-z'];
/** A box without the sides that are buried in what it meets, or both sides of an axis. */
export function buried(shape: THREE.BoxGeometry, ...gone: readonly Side[]): THREE.BoxGeometry {
  const kept = SIDES.map((side) => !gone.includes(side) && !gone.includes(side[1] as Side));
  shape.setIndex([...shape.index!.array].filter((_, i) => kept[Math.floor(i / 6)]));
  shape.clearGroups();
  return shape;
}
/** Such a box, `size` metres and centred `at`. */
export const bar = (
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  ...gone: readonly Side[]
): THREE.BufferGeometry => buried(new THREE.BoxGeometry(...size), ...gone).translate(...at);

/** Where TruckBay's dock groups stand in the dock end's frame. */
export const DOCK_V = 2;

/** The clear way through the dock wall: the width of the forklift channel, 27 courses high. */
export const DOCK_DOORWAY = { half: 2, height: 4.32 } as const;

export const DOCK_SHUTTER = {
  panels: 7,
  /** Height of one panel along the track. */
  pitch: 0.625,
  width: 4.24,
  thickness: 0.05,
  /** The leaf hangs on the hall side of the wall, lapping the brick 12 cm each side. */
  v: -0.045,
  /** Foot of the shut leaf. */
  foot: 0.03,
  /** Where the track leaves the upright, and the bend's radius. */
  bendY: 4.44,
  bendRadius: 0.4,
  /** How far the leaf travels: its foot ends 6 cm above the clear way. */
  travel: 4.35,
  /** The panel with the lights, counted from the floor. */
  lightPanel: 2,
} as const;

/** Height and place of the open leaf's level run. */
export const SHUTTER_OVERHEAD_Y = DOCK_SHUTTER.bendY + DOCK_SHUTTER.bendRadius;
/** The far (hall) end of the level track. */
export const SHUTTER_TRACK_END_V =
  DOCK_SHUTTER.v -
  DOCK_SHUTTER.bendRadius -
  (DOCK_SHUTTER.foot +
    DOCK_SHUTTER.travel +
    DOCK_SHUTTER.panels * DOCK_SHUTTER.pitch -
    DOCK_SHUTTER.bendY -
    (Math.PI / 2) * DOCK_SHUTTER.bendRadius) -
  0.18;

/** A point `s` metres along the track from the floor: up, round the bend, level into the hall. */
export function shutterTrack(s: number, out: { y: number; v: number }): { y: number; v: number } {
  const { bendY, bendRadius: r, v } = DOCK_SHUTTER;
  const past = s - bendY;
  if (past <= 0) {
    out.y = s;
    out.v = v;
  } else if (past < (Math.PI / 2) * r) {
    const a = past / r;
    out.y = bendY + r * Math.sin(a);
    out.v = v - r * (1 - Math.cos(a));
  } else {
    out.y = bendY + r;
    out.v = v - r - (past - (Math.PI / 2) * r);
  }
  return out;
}

const low = { y: 0, v: 0 };
const high = { y: 0, v: 0 };
/**
 * Place panel `index` with the door `open` (0 to 1): its hinges at top and
 * bottom ride the track, and the panel is the straight line between them.
 */
export function placeShutterPanel(index: number, open: number, out: THREE.Object3D): void {
  const { pitch, foot, travel } = DOCK_SHUTTER;
  const s = foot + open * travel + index * pitch;
  shutterTrack(s, low);
  shutterTrack(s + pitch, high);
  out.position.set(0, (low.y + high.y) / 2, (low.v + high.v) / 2);
  out.rotation.set(Math.atan2(high.v - low.v, high.y - low.y), 0, 0);
  // Round the bend the two hinges are a little nearer than a panel is high.
  out.scale.set(1, 1, 1);
  out.updateMatrix();
}

/**
 * One panel: the sectional leaf's painted picture (a joint at top and bottom and
 * two pressed bands), cut down to one panel, with four stiffeners on the hall side.
 */
export function buildShutterPanel(): THREE.BufferGeometry {
  const { width, pitch, thickness } = DOCK_SHUTTER;
  const from = 3 / SECTIONAL_DOOR.sections;
  const plain = from + 0.5 / SECTIONAL_DOOR.sections;
  const parts = new PlotGeometry();
  const leaf = buried(new THREE.BoxGeometry(width, pitch - 0.002, thickness), 'x');
  const uv = leaf.getAttribute('uv');
  const normal = leaf.getAttribute('normal');
  for (let i = 0; i < uv.count; i++) {
    const face = Math.abs(normal.getZ(i)) > 0.5;
    uv.setXY(i, 0.5, face ? from + uv.getY(i) / SECTIONAL_DOOR.sections : plain);
  }
  parts.add(leaf, '#ffffff');
  // A tongue in the next panel's groove, so no light comes through the joints.
  const tongue = bar([width, 0.05, 0.016], [0, pitch / 2, 0], 'x', 'y');
  const tongueUv = tongue.getAttribute('uv');
  for (let i = 0; i < tongueUv.count; i++) tongueUv.setXY(i, 0.5, from + 0.004);
  parts.add(tongue, '#ffffff');
  for (const x of [-1.98, -0.68, 0.68, 1.98]) {
    const rib = bar([0.085, pitch - 0.05, 0.026], [x, 0, -thickness / 2 - 0.012], 'y', '+z');
    const ribUv = rib.getAttribute('uv');
    for (let i = 0; i < ribUv.count; i++) ribUv.setXY(i, 0.5, plain);
    parts.add(rib, '#ffffff');
  }
  return parts.finish({ keepIndices: true });
}

/** A pane with the light of what it faces painted in it: bright above, two slanting glints. */
function litPane(width: number, height: number): THREE.BufferGeometry {
  const pane = new THREE.PlaneGeometry(width, height, 17, 4);
  const at = pane.getAttribute('position');
  const colour = new Float32Array(at.count * 3);
  const dark = new THREE.Color('#1d2e35');
  const sky = new THREE.Color('#8fabb6');
  const c = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    const up = at.getY(i) / height + 0.5;
    const along = at.getX(i) / width + 0.5 - (up - 0.5) * 0.24;
    const glint = Math.abs(along - 0.3) < 0.075 ? 0.5 : Math.abs(along - 0.46) < 0.04 ? 0.3 : 0;
    c.copy(dark)
      .lerp(sky, Math.min(1, 0.05 + 0.5 * up * up + glint))
      .toArray(colour, i * 3);
  }
  pane.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  return pane;
}

/** Three glazed lights that ride on one panel: a steel frame and toughened glass, both faces. */
export function buildShutterLights(): THREE.BufferGeometry {
  const t = new PlotGeometry();
  const { thickness } = DOCK_SHUTTER;
  for (const x of [-1.32, 0, 1.32]) {
    for (const side of [-1, 1]) {
      const z = side * (thickness / 2);
      const back = side > 0 ? '-z' : '+z';
      for (const y of [0.155, -0.155])
        t.add(bar([0.74, 0.035, 0.03], [x, y, z], 'x', back), '#6d787d');
      for (const s of [-1, 1])
        t.add(bar([0.035, 0.28, 0.03], [x + s * 0.3525, 0, z], 'y', back), '#6d787d');
      const pane = litPane(0.68, 0.285);
      if (side < 0) pane.rotateY(Math.PI);
      t.parts.push(pane.translate(x, 0, z + side * 0.006));
    }
  }
  return t.finish({ keepIndices: true });
}

const CASTING = HALL_TRIM.coal;
const GALVANISED = '#8b9296';

/** A steel plate with its two bolts, facing `side` along one axis. */
function hangerPlate(
  t: PlotGeometry,
  at: readonly [number, number, number],
  axis: 'x' | 'z',
  side: number
): void {
  t.box(axis === 'x' ? [0.018, 0.13, 0.17] : [0.17, 0.24, 0.022], [...at], CASTING);
  for (const e of [-1, 1]) {
    const bolt = new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6);
    if (axis === 'x') bolt.rotateZ(Math.PI / 2).translate(side * 0.014, 0, e * 0.052);
    else bolt.rotateX(Math.PI / 2).translate(e * 0.052, -0.06, side * 0.016);
    t.add(bolt.translate(...at), GALVANISED);
  }
}

/** The still parts of the rolling door: upright and level track, spring, drive and hangers. */
export function addShutterTrack(t: PlotGeometry): void {
  const { bendY, bendRadius: r, v, width } = DOCK_SHUTTER;
  const x = width / 2 + 0.045;
  const end = SHUTTER_TRACK_END_V;
  for (const s of [-1, 1]) {
    const at = s * x;
    // The upright runs in an angle bolted to the brick.
    t.box([0.05, bendY, 0.075], [at, bendY / 2, v], GALVANISED);
    t.box([0.11, bendY - 0.1, 0.02], [at + s * 0.055, bendY / 2 + 0.02, 0.012], CASTING);
    let a: [number, number, number] = [at, bendY, v];
    for (let i = 1; i <= 5; i++) {
      const angle = (i / 5) * (Math.PI / 2);
      const b: [number, number, number] = [
        at,
        bendY + r * Math.sin(angle),
        v - r * (1 - Math.cos(angle)),
      ];
      t.beam(a, b, 0.052, GALVANISED);
      buried(t.parts[t.parts.length - 1] as THREE.BoxGeometry, 'y');
      a = b;
    }
    const level = v - r;
    t.box([0.05, 0.075, level - end], [at, bendY + r, (level + end) / 2], GALVANISED);
    // Hung from the girder: a raking tie from the far end and two drop rods to it.
    const tie = at + s * 0.05;
    t.beam([tie, bendY + r, end + 0.06], [tie, 7.22, -0.24], 0.045, CASTING);
    for (const part of [0.36, 0.7]) {
      const z = -0.24 + (end + 0.3) * part;
      t.beam([tie, bendY + r, z], [tie, 7.22 + (bendY + r - 7.22) * part, z], 0.034, CASTING);
      hangerPlate(t, [tie + s * 0.02, bendY + r, z], 'x', s);
    }
    // Every end is bolted: a cleat on the girder, and a plate on the track.
    hangerPlate(t, [tie, 7.22, -0.225], 'z', -1);
    hangerPlate(t, [tie + s * 0.02, bendY + r, end + 0.09], 'x', s);
    // End plate of the spring shaft, and the rubber stop at the end of the track.
    t.box([0.028, 0.3, 0.32], [at + s * 0.07, 5.2, -0.13], CASTING);
    t.box([0.09, 0.13, 0.06], [at, bendY + r, end - 0.02], '#2b2d2f');
  }
  t.box([2 * x + 0.1, 0.075, 0.05], [0, bendY + r + 0.075, end + 0.06], CASTING);
  const along = (radius: number, from: number, to: number, y: number, z: number, colour: string) =>
    t.add(
      new THREE.CylinderGeometry(radius, radius, to - from, 10)
        .rotateZ(Math.PI / 2)
        .translate((from + to) / 2, y, z),
      colour
    );
  along(0.022, -x - 0.12, x + 0.42, 5.2, -0.16, GALVANISED);
  for (const s of [-1, 1]) {
    along(0.075, s * 1.0 - 0.72, s * 1.0 + 0.72, 5.2, -0.16, '#54606a');
    for (const e of [-0.74, 0.74]) along(0.1, s + e - 0.03, s + e + 0.03, 5.2, -0.16, CASTING);
    along(0.11, s * 2.04 - 0.035, s * 2.04 + 0.035, 5.2, -0.16, GALVANISED);
  }
  t.box([0.1, 0.24, 0.17], [0, 5.2, -0.07], CASTING);
  // The drive on the end of the shaft, its cable and the push-button box by the door.
  t.rolled([0.3, 0.36, 0.26], [x + 0.48, 5.2, -0.16], '#3f6a5d', 0.03);
  t.box([0.024, 3.55, 0.024], [x + 0.48, 3.25, 0.012], GALVANISED);
  t.rolled([0.2, 0.3, 0.1], [x + 0.48, 1.36, -0.02], '#b9bdb8', 0.02);
  for (const [dy, colour] of [
    [0.085, '#3c7a4e'],
    [0, '#2b2d2f'],
    [-0.085, '#a8382e'],
  ] as const)
    t.box([0.06, 0.05, 0.03], [x + 0.48, 1.36 + dy, -0.078], colour);
}

/** The hood between the wall and the shelter: steel sheet on the platforms, a lean-to top, canvas flaps. */
export const DOCK_HOOD = {
  /** Outside faces of the cheeks, just outside the shelter's frame. */
  half: 2.44,
  /** Top of the platforms the cheeks stand on. */
  foot: 2,
  /** Height at the wall and at the shelter, above the raised frame. */
  back: 5.06,
  front: 4.86,
  fromV: 0.48,
  toV: 3.12,
  /** The flaps' inner edges, clear of a trailer 2.6 m wide, and their foot above the bumpers. */
  flapInner: 1.36,
  flapFoot: 1.42,
  flapV: 2.94,
  /** Foot of the top flap, above the trailer's roof. */
  topFlap: 4.42,
} as const;

export function addDockHood(t: PlotGeometry, trim: PlotGeometry): void {
  const h = DOCK_HOOD;
  const sheet = '#4c6470';
  const canvas = '#4d5054';
  const depth = h.toV - h.fromV;
  const topAt = (v: number) => h.back + ((h.front - h.back) * (v - h.fromV)) / depth;
  for (const s of [-1, 1]) {
    // One sheet as a quadrilateral prism, so its head follows the lean-to.
    const side = new THREE.Shape([
      new THREE.Vector2(h.fromV, h.foot),
      new THREE.Vector2(h.toV, h.foot),
      new THREE.Vector2(h.toV, h.front),
      new THREE.Vector2(h.fromV, h.back),
    ]);
    t.add(
      new THREE.ExtrudeGeometry(side, { depth: 0.05, bevelEnabled: false })
        .rotateY(-Math.PI / 2)
        .translate(s > 0 ? h.half : -h.half + 0.05, 0, 0),
      sheet
    );
    // Rolled ribs on the weather side.
    for (let v = h.fromV + 0.3; v < h.toV - 0.1; v += 0.42)
      trim.add(
        bar(
          [0.03, topAt(v) - h.foot - 0.06, 0.07],
          [s * (h.half + 0.014), (topAt(v) + h.foot) / 2, v],
          'y',
          s > 0 ? '-x' : '+x'
        ),
        '#5a7480'
      );
    t.box(
      [0.09, 0.06, depth],
      [s * (h.half - 0.01), h.foot + 0.03, (h.fromV + h.toV) / 2],
      CASTING
    );
    // Canvas flaps, in two overlapping leaves with a sewn hem.
    t.box(
      [2.4 - h.flapInner, h.topFlap + 0.2 - h.flapFoot, 0.02],
      [s * ((2.4 + h.flapInner) / 2), (h.topFlap + 0.2 + h.flapFoot) / 2, h.flapV],
      canvas
    );
    trim.box(
      [0.07, h.topFlap + 0.2 - h.flapFoot, 0.036],
      [s * (h.flapInner + 0.035), (h.topFlap + 0.2 + h.flapFoot) / 2, h.flapV],
      '#c9a227'
    );
  }
  // Sheeting on the wall from the doorway's edge out to the cheeks, so no brick shows inside.
  const { half: way, height: head } = DOCK_DOORWAY;
  for (const s of [-1, 1])
    t.box(
      [h.half - way, h.back - h.foot, 0.03],
      [s * ((h.half + way) / 2), (h.back + h.foot) / 2, h.fromV + 0.02],
      sheet
    );
  t.box([2 * way, h.back - head, 0.03], [0, (h.back + head) / 2, h.fromV + 0.02], sheet);
  const pitch = Math.atan2(h.back - h.front, depth);
  t.add(
    new THREE.BoxGeometry(2 * h.half + 0.16, 0.05, Math.hypot(depth + 0.1, h.back - h.front))
      .rotateX(pitch)
      .translate(0, (h.back + h.front) / 2 + 0.03, (h.fromV + h.toV) / 2 + 0.04),
    sheet
  );
  // Lead flashing where the lean-to meets the brick.
  trim.box([2 * h.half + 0.2, 0.16, 0.05], [0, h.back + 0.12, h.fromV + 0.02], '#7d8488');
  t.box([4.8, h.front - h.topFlap, 0.02], [0, (h.front + h.topFlap) / 2, h.flapV + 0.03], canvas);
  trim.box([4.0, 0.06, 0.034], [0, h.topFlap + 0.03, h.flapV + 0.03], '#c9a227');
}

/** The dock plate, hinged at the hall edge of the deck. Its working top is the trailer's floor. */
export const DOCK_PLATE = {
  /** Hinge line at the hall edge, and the plate's length out to its tip. */
  hingeU: DOCK_DECK.nearU,
  length: 2.17,
  width: DOCK_DECK.width,
  lip: 0.54,
  lipThickness: 0.028,
} as const;

/** Pitch (about x) that puts the plate's tip `tip` metres over its working height. */
export const platePitch = (tip: number): number =>
  -Math.asin(Math.max(-1, Math.min(1, tip / DOCK_PLATE.length)));

/** The lip's pitch relative to the plate: hanging plumb at 0, flat on the trailer at 1. */
export const lipPitch = (lip: number, plate: number): number =>
  (Math.PI / 2) * (1 - lip) - plate * (1 - lip);

/** The plate about its hinge: `z` runs out to the tip, `y` 0 is the working top. */
export function buildDockPlate(): THREE.BufferGeometry {
  const t = new PlotGeometry();
  const { length, width } = DOCK_PLATE;
  const steel = '#717a7e';
  const edge = 0.09;
  t.box([width - 2 * edge, 0.022, length], [0, -0.011, length / 2], steel);
  for (const s of [-1, 1]) {
    t.box([edge, 0.03, length], [s * (width / 2 - edge / 2), -0.013, length / 2], '#d2a92c');
    t.box([0.014, 0.09, length - 0.08], [s * (width / 2 - 0.007), -0.073, length / 2], CASTING);
  }
  // Its hall edge is what the forks go over: painted, and the first thing seen through the door.
  t.box([width - 2 * edge, 0.034, edge], [0, -0.014, edge / 2], '#d2a92c');
  // Tread bars, a hand's width apart, and the channels under the plate.
  for (let z = 0.13; z < length - 0.06; z += 0.145)
    t.add(bar([width - 2 * edge - 0.16, 0.009, 0.026], [0, 0.0025, z], 'x', '-y'), '#879095');
  for (const x of [-0.78, -0.26, 0.26, 0.78])
    t.box([0.07, 0.075, length - 0.12], [x, -0.058, length / 2], '#4e575c');
  t.box([width - 0.04, 0.075, 0.05], [0, -0.058, length - 0.035], '#4e575c');
  // Knuckles of the lip's hinge, every other one on the plate.
  for (let i = 0; i < 6; i++)
    t.add(
      new THREE.CylinderGeometry(0.02, 0.02, 0.19, 6)
        .rotateZ(Math.PI / 2)
        .translate(-0.95 + i * 0.38, -0.012, length + 0.006),
      GALVANISED
    );
  return t.finish({ keepIndices: true });
}

/** The lip about its hinge: `z` runs away from the plate when it lies flat. */
export function buildDockLip(): THREE.BufferGeometry {
  const t = new PlotGeometry();
  const { lip, lipThickness: d, width } = DOCK_PLATE;
  const w = width - 0.06;
  t.box([w, d, lip - 0.09], [0, d / 2, (lip - 0.09) / 2 + 0.012], '#7b8488');
  // The nose is bevelled so a wheel climbs it.
  const nose = new THREE.BoxGeometry(w, d, 0.09).translate(0, d / 2, lip - 0.033);
  const p = nose.getAttribute('position');
  for (let i = 0; i < p.count; i++)
    if (p.getZ(i) > lip - 0.04 && p.getY(i) > d / 2) p.setY(i, 0.007);
  nose.computeVertexNormals();
  t.add(nose, '#d2a92c');
  for (let i = 0; i < 6; i++)
    t.add(
      new THREE.CylinderGeometry(0.02, 0.02, 0.17, 6)
        .rotateZ(Math.PI / 2)
        .translate(-0.76 + i * 0.38, -0.012, 0.006),
      GALVANISED
    );
  return t.finish({ keepIndices: true });
}

/** How far in from the plate's hall edge its closed front stands. */
export const DOCK_PLATE_FRONT = 0.34;
/** What carries the plate: a frame down each side of the channel, clear of the forklift's wheels. */
export function addDockPlateFrame(t: PlotGeometry): void {
  const top = DOCK_DECK.topY;
  const near = DOCK_V + DOCK_DECK.nearU;
  for (const s of [-1, 1]) {
    const x = s * 1.3;
    t.box([0.09, 0.06, 1.42], [x, 0.05, near + 0.74], CASTING);
    for (const v of [0.07, 0.72, 1.38])
      t.box([0.08, top - 0.12, 0.08], [x, top / 2 - 0.02, near + v], CASTING);
    t.beam([x, 0.1, near + 0.72], [x, top - 0.14, near + 0.1], 0.05, CASTING);
    t.beam([x, 0.1, near + 1.38], [x, top - 0.26, near + 0.76], 0.05, CASTING);
    // The hinge pin's bearing, and the rubbing strip the plate runs up and down beside.
    t.box([0.1, 0.12, 0.12], [x - s * 0.005, top - 0.05, near + 0.02], GALVANISED);
    // Sheeted in at the sides.
    t.box([0.02, top - 0.16, 1.1], [x - s * 0.05, (top - 0.16) / 2 + 0.03, near + 0.86], '#59656b');
  }
  // The forklift stands on the hall floor and lifts over this edge, its front
  // wheels a hand's width under it: the front is closed just beyond their reach.
  const face = near + DOCK_PLATE_FRONT;
  const tall = top - 0.12;
  t.box([2.52, tall, 0.02], [0, tall / 2 + 0.01, face], '#59656b');
  for (const x of [-0.84, 0, 0.84])
    t.box([0.06, tall - 0.14, 0.03], [x, tall / 2 - 0.05, face - 0.02], '#4a555b');
  for (let i = 0; i < 12; i++)
    t.box(
      [2.52 / 12, 0.13, 0.03],
      [-1.26 + (i + 0.5) * (2.52 / 12), tall - 0.06, face - 0.012],
      i % 2 ? '#23282a' : '#d2a92c'
    );
}
