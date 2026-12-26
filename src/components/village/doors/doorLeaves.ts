/**
 * The leaves of the doors that open (C15): each hangs on a hinge at its own origin and
 * reaches along x, its street side towards +z, like the square's (`squareDoorLeaf`).
 */
import * as THREE from 'three';
import { DOORWAYS, type DoorwayId } from '../../../simulation/doorways';
import { HouseMesh } from '../square/houseMesh';
import { squareDoorHinge } from '../square/SquareFronts';
import { DOOR_PAINT } from '../square/squareHouses';
import { squareDoorLeaf } from '../square/squareJoinery';
import { SQUARE_HOUSES, type SquareHouseId } from '../square/squarePlan';
import { SHOPS_KEEP_HOURS } from '../square/shopHours';
import { doorPlace } from './doorCuts';

export interface HungLeaf {
  readonly door: DoorwayId;
  readonly shape: THREE.BufferGeometry;
  /** From the leaf to where the doors are drawn. */
  readonly hinge: THREE.Matrix4;
  /** `y` turns a leaf in its doorway; `z` swings a bell; `none` is a fixed piece of trim. */
  readonly turns: 'y' | 'z' | 'none';
  /** The turn when wide open, radians. */
  readonly wide: number;
}

const BRASS = '#c8a24e';
const IRON = '#23282a';
const CREAM = '#efe6d0';
const WIDE = 1.62;

interface Leaf {
  readonly mesh: HouseMesh;
  readonly block: (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    colour: string,
    hidden?: string
  ) => void;
  readonly add: (g: THREE.BufferGeometry, x: number, y: number, z: number, colour: string) => void;
}
/** `x` runs from the hinge to the latch, whichever side the hinge is on. */
function leafOf(hung: 'left' | 'right'): Leaf {
  const mesh = new HouseMesh();
  const s = hung === 'left' ? 1 : -1;
  return {
    mesh,
    block: (x0, x1, y0, y1, z0, z1, colour, hidden = '') =>
      mesh.block(
        Math.min(s * x0, s * x1),
        Math.max(s * x0, s * x1),
        y0,
        y1,
        z0,
        z1,
        colour,
        hidden
      ),
    add: (g, x, y, z, colour) => mesh.add(g.translate(s * x, y, z), colour),
  };
}

/** Stiles, rails and raised panels on both faces. `rows` are the panels' heights, bottom to top. */
function panelled(
  leaf: Leaf,
  w: number,
  h: number,
  t: number,
  o: {
    readonly paint: string;
    readonly panel: string;
    readonly rows: readonly number[];
    readonly stile: number;
    readonly foot: number;
    readonly rail: number;
  }
) {
  const { block } = leaf;
  const { paint, panel, rows, stile, foot, rail } = o;
  block(0, stile, 0.008, h, 0, t, paint);
  block(w - stile, w, 0.008, h, 0, t, paint);
  const free = h - foot - rail * rows.length;
  const all = rows.reduce((sum, row) => sum + row, 0);
  let y = foot;
  block(stile, w - stile, 0.008, foot, 0, t, paint, 'lr');
  for (const row of rows) {
    const top = y + (free * row) / all;
    block(stile, w - stile, y, top, 0.014, t - 0.014, panel, 'lrtb');
    // A step, then the raised field: two shadow lines round each panel.
    block(stile + 0.022, w - stile - 0.022, y + 0.022, top - 0.022, 0.009, t - 0.009, paint);
    if (w - 2 * stile > 0.2 && top - y > 0.2)
      block(stile + 0.06, w - stile - 0.06, y + 0.06, top - 0.06, 0.002, t - 0.002, panel);
    block(stile, w - stile, top, top + rail, 0, t, paint, 'lr');
    y = top + rail;
  }
}

const knob = (r = 0.036) => new THREE.SphereGeometry(r, 10, 7);

function pubLeaf(hung: 'left' | 'right', w: number, h: number) {
  const leaf = leafOf(hung);
  const t = 0.05;
  const [paint, panel] = ['#553420', '#6a4329'];
  panelled(leaf, w, h, t, {
    paint,
    panel,
    rows: [0.62, 0.36, 0.86],
    stile: 0.085,
    foot: 0.24,
    rail: 0.09,
  });
  // Brass at the foot and where two hundred years of hands have pushed.
  leaf.block(0.03, w - 0.03, 0.04, 0.2, t, t + 0.005, BRASS, 'k');
  leaf.block(w - 0.075, w - 0.012, 0.94, 1.22, t, t + 0.006, BRASS, 'k');
  for (const z of [t + 0.05, -0.05])
    leaf.add(new THREE.CylinderGeometry(0.013, 0.013, 0.34, 8), w - 0.044, 1.1, z, BRASS);
  for (const y of [0.95, 1.25])
    leaf.block(w - 0.054, w - 0.034, y - 0.01, y + 0.01, -0.05, t + 0.05, BRASS);
  return leaf.mesh;
}

function hallLeaf(hung: 'left' | 'right', w: number, h: number) {
  const leaf = leafOf(hung);
  const t = 0.07;
  // Closed, the doors stand in the porch's own shade: lighter oak, and a pale bead round
  // each panel, or there is nothing to see of them at noon (finShops).
  const [paint, panel] = SHOPS_KEEP_HOURS ? ['#8f6439', '#a97c4b'] : ['#6b4527', '#7d5432'];
  const { block, add } = leaf;
  const bead = (x0: number, x1: number, y0: number, y1: number) => {
    const [wide, high] = [0.016, t - 0.008];
    const pale = '#d8b27c';
    block(x0, x1, y0, y0 + wide, 0.008, high, pale, 'b');
    block(x0, x1, y1 - wide, y1, 0.008, high, pale, 't');
    block(x0, x0 + wide, y0 + wide, y1 - wide, 0.008, high, pale, 'ltb');
    block(x1 - wide, x1, y0 + wide, y1 - wide, 0.008, high, pale, 'rtb');
  };
  // Two columns of panels: a middle stile runs the height of the leaf.
  const half = w / 2;
  for (const [x0, x1] of [
    [0, half],
    [half, w],
  ]) {
    const s = 0.1,
      rows = [0.55, 0.32, 0.95, 0.62],
      foot = 0.3,
      rail = 0.11;
    block(x0, x0 + s, 0.008, h, 0, t, paint);
    block(x1 - s, x1, 0.008, h, 0, t, paint);
    const free = h - foot - rail * rows.length,
      all = rows.reduce((a, b) => a + b, 0);
    block(x0 + s, x1 - s, 0.008, foot, 0, t, paint, 'lr');
    let y = foot;
    for (const row of rows) {
      const top = y + (free * row) / all;
      block(x0 + s, x1 - s, y, top, 0.02, t - 0.02, panel, 'lrtb');
      if (SHOPS_KEEP_HOURS) bead(x0 + s, x1 - s, y, top);
      block(x0 + s + 0.025, x1 - s - 0.025, y + 0.025, top - 0.025, 0.012, t - 0.012, paint);
      block(x0 + s + 0.075, x1 - s - 0.075, y + 0.075, top - 0.075, 0.002, t - 0.002, panel);
      block(x0 + s, x1 - s, top, top + rail, 0, t, paint, 'lr');
      y = top + rail;
    }
  }
  // The brass it always had: a kickplate and a tall pull on a backplate, inside and out.
  block(0.05, w - 0.02, 0.03, 0.24, t, t + 0.006, BRASS, 'k');
  for (const [face, out] of [
    [t, 1],
    [0, -1],
  ]) {
    block(
      w - 0.2,
      w - 0.12,
      0.98,
      1.5,
      Math.min(face, face + out * 0.012),
      Math.max(face, face + out * 0.012),
      BRASS
    );
    add(
      new THREE.CylinderGeometry(0.021, 0.021, 0.46, 10),
      w - 0.16,
      1.24,
      face + out * 0.075,
      BRASS
    );
    for (const y of [1.05, 1.43])
      block(
        w - 0.178,
        w - 0.142,
        y - 0.016,
        y + 0.016,
        Math.min(face, face + out * 0.08),
        Math.max(face, face + out * 0.08),
        BRASS
      );
  }
  for (const y of [0.4, 1.7, 3.0])
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), 0, y, t, BRASS);
  return leaf.mesh;
}

function cottageLeaf(w: number, h: number, paint: string, panel: string) {
  const leaf = leafOf('left');
  const t = 0.05;
  panelled(leaf, w, h, t, {
    paint,
    panel,
    rows: [0.72, 0.8],
    stile: 0.12,
    foot: 0.22,
    rail: 0.13,
  });
  const lock = 0.92;
  for (const z of [t + 0.045, -0.045]) {
    leaf.add(
      new THREE.CylinderGeometry(0.03, 0.03, 0.012, 10).rotateX(Math.PI / 2),
      w - 0.06,
      lock,
      z > 0 ? t + 0.004 : -0.004,
      BRASS
    );
    leaf.add(knob(), w - 0.06, lock, z, BRASS);
  }
  leaf.block(w / 2 - 0.12, w / 2 + 0.12, lock - 0.025, lock + 0.035, t, t + 0.01, BRASS, 'k');
  leaf.block(
    w / 2 - 0.09,
    w / 2 + 0.09,
    lock - 0.004,
    lock + 0.012,
    t + 0.01,
    t + 0.013,
    '#3a2f1c',
    'k'
  );
  // A small knocker on the top rail.
  leaf.add(new THREE.TorusGeometry(0.04, 0.009, 6, 12), w / 2, h - 0.3, t + 0.02, BRASS);
  return leaf.mesh;
}

/** Boards, ledged and braced, on two long iron straps. */
function shedLeaf(w: number, h: number) {
  const leaf = leafOf('left');
  const t = 0.035,
    boards = 6;
  for (let i = 0; i < boards; i++)
    leaf.block(
      (i * w) / boards + 0.003,
      ((i + 1) * w) / boards - 0.003,
      0.01 + (i % 2) * 0.004,
      h - (i % 3) * 0.003,
      0,
      t,
      ['#647863', '#5d715d', '#6a7e68'][i % 3]
    );
  leaf.block(0.01, w - 0.01, 0.03, h - 0.02, 0.006, t - 0.006, '#3d4a3d', 'lrtb');
  for (const y of [0.22, 0.92, h - 0.24])
    leaf.block(0.03, w - 0.03, y - 0.05, y + 0.05, -0.028, 0, '#5a6c59', 'f');
  for (const y of [0.22, h - 0.24]) {
    leaf.block(-0.02, w * 0.62, y - 0.018, y + 0.018, t, t + 0.006, IRON, 'k');
    leaf.add(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 7), 0, y, t + 0.006, IRON);
  }
  // A thumb latch.
  leaf.block(w - 0.085, w - 0.045, 0.9, 1.1, t, t + 0.006, IRON, 'k');
  leaf.block(w - 0.075, w - 0.055, 0.93, 0.95, t, t + 0.05, IRON);
  leaf.block(w - 0.075, w - 0.055, 1.05, 1.07, t, t + 0.05, IRON);
  leaf.block(w - 0.075, w - 0.055, 0.93, 1.07, t + 0.045, t + 0.057, IRON);
  leaf.block(w - 0.16, w + 0.02, 1.0, 1.024, -0.02, 0, IRON);
  return leaf.mesh;
}

function fruitLeaf(w: number, h: number) {
  const leaf = leafOf('right');
  const t = 0.045;
  const paint = '#364453';
  const { block } = leaf;
  const s = 0.1,
    mid = 0.86;
  block(0, s, 0.008, h, 0, t, paint);
  block(w - s, w, 0.008, h, 0, t, paint);
  block(s, w - s, 0.008, 0.24, 0, t, paint, 'lr');
  block(s, w - s, mid - 0.12, mid, 0, t, paint, 'lr');
  block(s, w - s, h - 0.12, h, 0, t, paint, 'lr');
  block(s, w - s, 0.24, mid - 0.12, 0.012, t - 0.012, '#41536a', 'lrtb');
  block(s + 0.05, w - s - 0.05, 0.29, mid - 0.17, 0.004, t - 0.004, paint);
  // With finShops the door is glazed and the shop shows through it, as on the square.
  if (!SHOPS_KEEP_HOURS) {
    // Two tones of glass, sky over shadow, as in the row's other windows.
    block(s, w - s, mid, h - 0.12, 0.016, t - 0.016, '#364d54', 'lrtb');
    block(s, w - s, 1.52, h - 0.12, 0.014, t - 0.014, '#819498', 'lrtb');
  }
  block(s, w - s, 1.5, 1.525, 0.006, t - 0.006, paint, 'lr');
  block(w / 2 - 0.012, w / 2 + 0.012, mid, h - 0.12, 0.006, t - 0.006, paint, 'tb');
  // The day's card behind the glass.
  block(w / 2 + 0.06, w / 2 + 0.3, 1.2, 1.36, t - 0.014, t - 0.01, CREAM, 'k');
  block(w - 0.075, w - 0.03, 0.9, 1.14, t, t + 0.007, '#e0b357', 'k');
  for (const z of [t + 0.045, -0.045]) leaf.add(knob(0.034), w - 0.052, 1.0, z, '#e0b357');
  return leaf.mesh;
}

/** A little brass bell on a steel curl, screwed to the head of the door frame. */
function shopBell() {
  const m = new HouseMesh();
  const curl = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, 0.09, 0),
    new THREE.Vector3(0.12, 0.03, 0)
  );
  m.add(new THREE.TubeGeometry(curl, 8, 0.006, 5), IRON);
  const cup = [
    [0.004, 0.0],
    [0.018, -0.006],
    [0.024, -0.03],
    [0.03, -0.05],
    [0.044, -0.064],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  m.add(new THREE.LatheGeometry(cup.reverse(), 12).translate(0.12, 0.028, 0), BRASS);
  m.add(new THREE.SphereGeometry(0.01, 6, 5).translate(0.12, -0.042, 0), IRON);
  return m;
}

const local = (mesh: HouseMesh) => mesh.finish(new THREE.Matrix4())!;

/** Every leaf of a doorway, its bell and its loose trim. `into` carries the world to the drawing's frame. */
export function leavesOf(id: DoorwayId, into: THREE.Matrix4): HungLeaf[] {
  const door = DOORWAYS[id];
  const place = into.clone().multiply(doorPlace(door));
  const at = (x: number, y: number, z: number) =>
    place.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
  const half = door.width / 2;
  const leaf = (shape: HouseMesh, hung: 'left' | 'right', wide = WIDE): HungLeaf => ({
    door: id,
    shape: local(shape),
    hinge: at(hung === 'left' ? -half + 0.006 : half - 0.006, 0, 0),
    turns: 'y',
    wide: hung === 'left' ? wide : -wide,
  });
  if (id in SQUARE_HOUSES) {
    const shop = id as SquareHouseId;
    const hung = door.hung as 'left' | 'right';
    const hangs: HungLeaf = {
      door: id,
      shape: squareDoorLeaf(shop, ...DOOR_PAINT[shop], true),
      // The square's fronts are drawn in the village's frame, and so are these.
      hinge: squareDoorHinge(shop),
      turns: 'y',
      wide: hung === 'left' ? WIDE : -WIDE,
    };
    const latch = hung === 'left' ? 1 : -1;
    return [
      hangs,
      {
        door: id,
        shape: local(shopBell()),
        hinge: at(latch * 0.16, door.height + 0.02, -0.17),
        turns: 'z',
        wide: 0.42,
      },
    ];
  }
  const w = half - 0.008;
  const trim = (build: (m: HouseMesh) => void): HungLeaf => {
    const m = new HouseMesh();
    build(m);
    return { door: id, shape: local(m), hinge: at(0, 0, 0), turns: 'none', wide: 0 };
  };
  switch (id) {
    case 'pub':
      return (['left', 'right'] as const).map((hung) =>
        leaf(pubLeaf(hung, w, door.height - 0.015), hung, 1.5)
      );
    case 'hall':
      return [
        ...(['left', 'right'] as const).map((hung) =>
          leaf(hallLeaf(hung, w, door.height - 0.004), hung, 1.5)
        ),
        // A stone head where the old leaves ran on up behind the dressed blocks.
        trim((m) =>
          m.block(-half, half, door.height, door.height + 0.13, -0.3, 0.05, '#cfc3a6', 'lr')
        ),
      ];
    case 'rose-gable':
      return [
        leaf(cottageLeaf(door.width - 0.012, door.height - 0.012, '#425e69', '#4d6b77'), 'left'),
      ];
    case 'bluebell-house':
      return [
        leaf(cottageLeaf(door.width - 0.012, door.height - 0.012, '#8d4b40', '#9b574b'), 'left'),
      ];
    case 'shed':
      return [
        leaf(shedLeaf(door.width - 0.012, door.height - 0.02), 'left'),
        trim((m) => {
          // Taller than the old painted door, so that nobody ducks: a new frame and lintel.
          m.block(-half - 0.06, half + 0.06, door.height, door.height + 0.09, -0.06, 0.09, CREAM);
          for (const s of [-1, 1])
            m.block(
              s > 0 ? half : -half - 0.055,
              s > 0 ? half + 0.055 : -half,
              0,
              door.height,
              -0.06,
              0.05,
              CREAM,
              'tb'
            );
        }),
      ];
    case 'fruiterer':
      return [leaf(fruitLeaf(door.width - 0.012, door.height - 0.012), 'right')];
    default:
      return [];
  }
}
