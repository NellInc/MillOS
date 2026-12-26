/**
 * Real doors for the packers and plansifters (art entry B10).
 *
 * The black fields on both machines were flat boxes with a tile pattern printed
 * on them. These are folded steel leaves standing in a real frame: a shadow gap
 * runs round every leaf because the backing sits 45 to 60 mm behind it, the
 * barrels of the hinges turn on the side the leaf would swing from, and there is
 * a handle on the other.
 *
 * Each function answers for one part of `MACHINE_FINISH_GEOMETRY` and is drawn by
 * that part's own instanced draw, in its own material: no draw is added, the
 * sifter's leaves ride its orbit, and an opened machine hides them, all as before.
 *
 * Dimensions are metres in the machine's authored frame (installed at x0.6 for a
 * packer and x0.5 for a sifter). Placards keep their 15 mm stand-off: a packer
 * leaf's face is at z 1.81 and a sifter leaf's at z 3.105, where the old black
 * boxes had theirs.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Parts = THREE.BufferGeometry[];
type Vec3 = readonly [number, number, number];

export function join(parts: Parts, name: string): THREE.BufferGeometry {
  const geometry = mergeGeometries(parts, false);
  if (!geometry) throw new Error(`Cannot assemble ${name}`);
  parts.forEach((part) => part.dispose());
  geometry.name = name;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function block(parts: Parts, centre: Vec3, size: Vec3): void {
  parts.push(new THREE.BoxGeometry(...size).translate(...centre));
}

export function rod(
  parts: Parts,
  centre: Vec3,
  radius: number,
  length: number,
  axis: 'x' | 'y' | 'z',
  sides = 10,
  open = false
): void {
  const part = new THREE.CylinderGeometry(radius, radius, length, sides, 1, open);
  if (axis === 'x') part.rotateZ(Math.PI / 2);
  else if (axis === 'z') part.rotateX(Math.PI / 2);
  parts.push(part.translate(...centre));
}

/** A bolt head or a cup on a face: a wall and a flat top, nothing behind it. */
export function stud(
  parts: Parts,
  [x, y, z]: Vec3,
  radius: number,
  height: number,
  sides = 6
): void {
  parts.push(
    new THREE.CylinderGeometry(radius, radius, height, sides, 1, true)
      .rotateX(Math.PI / 2)
      .translate(x, y, z + height / 2),
    new THREE.CircleGeometry(radius, sides).translate(x, y, z + height)
  );
}

/**
 * A folded leaf facing +z: rounded corners, a rolled edge that catches the light,
 * its face at `front` and `depth` of return behind it.
 */
export function leaf(
  parts: Parts,
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  front: number,
  depth: number,
  {
    corner = 0.045,
    fold = 0.014,
    round = 2,
  }: { corner?: number; fold?: number; round?: number } = {}
): void {
  const shape = new THREE.Shape();
  // ExtrudeGeometry grows the outline by the bevel, so it starts one fold in.
  const l = x0 + fold;
  const r = x1 - fold;
  const b = y0 + fold;
  const t = y1 - fold;
  const c = Math.max(corner - fold, 0.004);
  shape.moveTo(l + c, b);
  shape.lineTo(r - c, b);
  shape.absarc(r - c, b + c, c, -Math.PI / 2, 0, false);
  shape.absarc(r - c, t - c, c, 0, Math.PI / 2, false);
  shape.absarc(l + c, t - c, c, Math.PI / 2, Math.PI, false);
  shape.absarc(l + c, b + c, c, Math.PI, Math.PI * 1.5, false);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: depth - fold,
    steps: 1,
    curveSegments: round,
    bevelEnabled: fold > 0,
    bevelThickness: fold,
    bevelSize: fold,
    bevelSegments: 1,
  });
  raw.clearGroups();
  // The back is never seen: it faces the backing 5 cm behind it.
  const kept = withoutBack(raw);
  raw.dispose();
  parts.push(kept.translate(0, 0, front - depth));
}

/** Drop the triangles that face straight back, and weld what is left. */
function withoutBack(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = raw.getAttribute('position');
  const normal = raw.getAttribute('normal');
  const uv = raw.getAttribute('uv');
  const keep: number[] = [];
  for (let i = 0; i < position.count; i += 3) if (normal.getZ(i) > -0.2) keep.push(i, i + 1, i + 2);
  const pick = (source: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: 2 | 3) => {
    const values = new Float32Array(keep.length * size);
    keep.forEach((from, to) => {
      values[to * size] = source.getX(from);
      values[to * size + 1] = source.getY(from);
      if (size === 3) values[to * size + 2] = source.getZ(from);
    });
    return new THREE.BufferAttribute(values, size);
  };
  const open = new THREE.BufferGeometry();
  open.setAttribute('position', pick(position, 3));
  open.setAttribute('normal', pick(normal, 3));
  open.setAttribute('uv', pick(uv, 2));
  const welded = mergeVertices(open);
  open.dispose();
  return welded;
}

/**
 * A lift-off hinge on a vertical pin: three knuckles with daylight between them,
 * a finial at each end, and a strap bolted to the leaf. `into` points from the
 * pin toward the leaf along x.
 */
export function pinHinge(
  parts: Parts,
  [x, y, z]: Vec3,
  into: 1 | -1,
  { length = 0.24, radius = 0.027, strap = 0.17, face = z - 0.022, bolts = true } = {}
): void {
  const knuckle = length / 3;
  for (const step of [-1, 0, 1]) {
    rod(parts, [x, y + step * knuckle, z], radius, knuckle * 0.9, 'y', 6, true);
  }
  rod(parts, [x, y, z], radius * 0.5, length + radius * 2.4, 'y', 5);
  // The strap wraps from the middle of the barrel onto the leaf's face.
  const reach = Math.max(z - radius * 0.4 - face, 0.012);
  const thick = Math.min(reach, 0.024);
  block(parts, [x + (into * strap) / 2, y, face + reach / 2], [strap, length * 0.62, thick]);
  for (const up of bolts ? [0.17, -0.17] : []) {
    stud(
      parts,
      [x + into * strap * 0.7, y + up * length, face + (reach + thick) / 2],
      0.016,
      0.01,
      5
    );
  }
}

/** A swing handle at rest: a rounded escutcheon, a boss, and a lever hanging clear of it. */
export function swingHandle(parts: Parts, [x, y, z]: Vec3, length = 0.27): void {
  leaf(parts, [x - 0.038, x + 0.038], [y - length * 0.62, y + length * 0.42], z + 0.016, 0.016, {
    corner: 0.036,
    fold: 0.006,
  });
  stud(parts, [x, y + length * 0.2, z + 0.014], 0.027, 0.046, 8);
  const lever = new THREE.CylinderGeometry(0.021, 0.015, length * 0.74, 8);
  lever.scale(1, 1, 0.62).rotateX(-0.12);
  parts.push(lever.translate(x, y - length * 0.15, z + 0.058));
  stud(parts, [x, y - length * 0.44, z + 0.016], 0.013, 0.006, 8);
}

/** Quarter-turn fastener: a round cup with a raised bar across it. */
export function quarterTurn(parts: Parts, [x, y, z]: Vec3, radius = 0.034): void {
  stud(parts, [x, y, z], radius, 0.011, 7);
  parts.push(new THREE.PlaneGeometry(radius * 0.42, radius * 1.5).translate(x, y, z + 0.02));
}

/** Pressed louvres: each hood leaves the sheet at its top and stands off at its lip. */
export function louvres(
  parts: Parts,
  [x, y, z]: Vec3,
  width: number,
  count: number,
  pitch = 0.075,
  proud = 0.03
): void {
  const h = pitch * 0.72;
  const half = width / 2;
  for (let i = 0; i < count; i += 1) {
    const top = y + ((count - 1) / 2 - i) * pitch + h / 2;
    const low = top - h;
    // Hood, lip, two cheeks: the open mouth below is dark by its own shadow.
    const p = [
      [x - half, top, z],
      [x + half, top, z],
      [x + half, low, z + proud],
      [x - half, low, z + proud],
      [x - half, low - 0.006, z + proud],
      [x + half, low - 0.006, z + proud],
      [x - half, low - 0.006, z],
      [x + half, low - 0.006, z],
    ];
    const faces = [
      [3, 2, 1, 0],
      [4, 5, 2, 3],
      [6, 4, 3, 0],
      [5, 7, 1, 2],
      [6, 7, 5, 4],
    ];
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (const face of faces) {
      const base = position.length / 3;
      for (const corner of face) {
        position.push(...p[corner]);
        uv.push(p[corner][0], p[corner][1]);
      }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const hood = new THREE.BufferGeometry();
    hood.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    hood.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    hood.setIndex(index);
    hood.computeVertexNormals();
    parts.push(hood);
  }
}

/** Build something facing +z, then turn it about the machine's axis onto another side. */
export function onSide(parts: Parts, turn: number, build: (side: Parts) => void): void {
  const side: Parts = [];
  build(side);
  for (const part of side) parts.push(part.rotateY(turn));
}

// ===========================================================================
// PACKER
// ===========================================================================

/**
 * The black front under the screen: a bolted cover that carries the filling
 * spout's flange and the name plate, and beside it the hinged door.
 */
export const PACKER_DOOR = {
  cover: [-1.288, 0.318],
  door: [0.342, 1.288],
  y: [2.268, 3.745],
  face: 1.81,
  backing: 1.748,
} as const;

/** The bone side covers' outer face, from `machineLivery.ts`. */
const PACKER_SIDE_FACE = 1.946;
/** Cabinet back, and the frame below it that is drawn in. */
const PACKER_BACK = 1.725;
const PACKER_FRAME_BACK = 1.725 * 0.845;
/** Half the frame's width: the casing is 3.7 m wide and the frame nine tenths of it. */
const PACKER_FRAME_SIDE = 1.85 * 0.9;
/** The covers on the frame's own faces: turn about the machine, face, and the leaves across it. */
const PACKER_FRAME_COVERS = [
  {
    turn: 0,
    face: PACKER_FRAME_BACK,
    leaves: [
      [-1.33, -0.02],
      [0.02, 1.33],
    ],
  },
  { turn: Math.PI / 2, face: PACKER_FRAME_SIDE, leaves: [[-0.96, 0.96]] },
  { turn: -Math.PI / 2, face: PACKER_FRAME_SIDE, leaves: [[-0.96, 0.96]] },
] as const;
const PACKER_FRAME_COVER_Y = [0.81, 1.83] as const;
const PACKER_BACK_DOOR = {
  left: [-1.42, -0.012],
  right: [0.012, 1.42],
  y: [2.33, 3.97],
  face: PACKER_BACK + 0.042,
} as const;

/** Black paint: the front leaves, and the backing that makes the seams between them dark. */
export function packerDoorBlacks(): THREE.BufferGeometry {
  const parts: Parts = [];
  const { cover, door, y, face, backing } = PACKER_DOOR;
  const back = PACKER_BACK - 0.02;
  block(parts, [0, 3.05, (back + backing) / 2], [2.65, 1.65, backing - back]);
  leaf(parts, cover, y, face, face - backing);
  leaf(parts, door, y, face, face - backing);
  // The fixed rail over the doors, that the screen's foot stands on.
  leaf(parts, [-1.288, 1.288], [3.767, 3.862], face - 0.012, face - backing - 0.012, {
    corner: 0.02,
  });
  louvres(parts, [-0.76, 2.62, face], 0.74, 5);
  return join(parts, 'packer-black-door-leaves');
}

/**
 * The dark sheets that make a shadow of every seam round the packer's painted
 * covers. The livery draws them: Low draws neither livery nor covers, and a dark
 * sheet with nothing in front of it was a hole in the cabinet.
 */
export function packerDoorSeams(): THREE.BufferGeometry[] {
  const parts: Parts = [];
  // Seams of the back: one dark sheet behind the doors, one behind the lower cover.
  block(parts, [0, 3.15, -PACKER_BACK - 0.002], [2.93, 1.73, 0.022]);
  block(parts, [0, 1.32, -PACKER_FRAME_BACK - 0.002], [2.73, 1.09, 0.022]);
  // And one behind the covers on the frame's front and sides.
  for (const { turn, face: sheet, leaves } of PACKER_FRAME_COVERS) {
    const half = leaves[leaves.length - 1][1] + 0.018;
    onSide(parts, turn, (own) => block(own, [0, 1.32, sheet - 0.002], [half * 2, 1.056, 0.022]));
  }
  // Gaskets of the two side covers stand just outside the bone sheet's edge.
  for (const side of [-1, 1]) {
    onSide(parts, (side * Math.PI) / 2, (own) => {
      block(own, [0, 3.106, 1.84], [2.42, 1.5, 0.03]);
    });
  }
  return parts;
}

/** Cabinet paint: the folded land round the black doors, the back doors, the lower cover. */
export function packerDoorPaint(): THREE.BufferGeometry {
  const parts: Parts = [];
  // Four mitre-less rails, as the old cover had them, standing 22 mm over the leaves.
  for (const side of [-1, 1]) {
    block(parts, [side * 1.32, 3.05, 1.8], [0.036, 1.67, 0.064]);
    block(parts, [0, 3.05 + side * 0.8175, 1.8], [2.604, 0.036, 0.064]);
  }
  onSide(parts, Math.PI, (back) => {
    const { left, right, y, face } = PACKER_BACK_DOOR;
    leaf(back, left, y, face, 0.034);
    leaf(back, right, y, face, 0.034);
    louvres(back, [-0.72, 2.62, face], 0.86, 5);
    louvres(back, [0.72, 2.62, face], 0.86, 5);
    leaf(back, [-1.33, 1.33], [0.81, 1.83], PACKER_FRAME_BACK + 0.034, 0.026);
    // A sheet-metal channel over the doors carries the hinges' top bearings.
    leaf(back, [-1.5, 1.5], [4.02, 4.14], PACKER_BACK + 0.07, 0.08, { corner: 0.02 });
  });
  for (const { turn, face, leaves } of PACKER_FRAME_COVERS) {
    onSide(parts, turn, (own) => {
      for (const across of leaves)
        leaf(own, across, PACKER_FRAME_COVER_Y, face + 0.034, 0.026, { round: 1 });
    });
  }
  return join(parts, 'packer-folded-doors-and-lands');
}

/** Bare metal: hinges, handles and fasteners on all four faces. */
export function packerDoorIronmongery(): THREE.BufferGeometry[] {
  const parts: Parts = [];
  const { face } = PACKER_DOOR;
  for (const y of [2.52, 3.49]) {
    pinHinge(parts, [1.272, y, face + 0.026], -1, { face: face - 0.002, strap: 0.18 });
  }
  swingHandle(parts, [0.45, 3.12, face]);
  for (const y of [2.42, 3.6]) quarterTurn(parts, [0.45, y, face]);
  for (const x of [-1.2, 0.23]) for (const y of [2.36, 3.655]) quarterTurn(parts, [x, y, face]);
  for (const side of [-1, 1]) {
    onSide(parts, (side * Math.PI) / 2, (own) => {
      // Hinged at the machine's back; the livery's own bar handle is at the front edge.
      const z = PACKER_SIDE_FACE;
      for (const y of [2.62, 3.6]) {
        pinHinge(own, [1.178 * side, y, z + 0.018], -side as 1 | -1, {
          face: z - 0.004,
          strap: 0.2,
          bolts: false,
        });
      }
      for (const y of [2.5, 3.71]) quarterTurn(own, [-1.09 * side, y, z]);
    });
  }
  for (const { turn, face: sheet, leaves } of PACKER_FRAME_COVERS) {
    onSide(parts, turn, (own) => {
      const [low, high] = PACKER_FRAME_COVER_Y;
      for (const [from, to] of leaves) {
        for (const x of [from + 0.08, to - 0.08])
          for (const y of [low + 0.08, high - 0.08]) stud(own, [x, y, sheet + 0.034], 0.024, 0.012);
      }
    });
  }
  onSide(parts, Math.PI, (back) => {
    const z = PACKER_BACK_DOOR.face;
    for (const y of [2.6, 3.7]) {
      pinHinge(back, [-1.432, y, z + 0.016], 1, { face: z - 0.004, bolts: false });
      pinHinge(back, [1.432, y, z + 0.016], -1, { face: z - 0.004, bolts: false });
    }
    swingHandle(back, [0.13, 3.2, z], 0.3);
    for (const y of [2.45, 3.85]) quarterTurn(back, [0.13, y, z]);
    for (const x of [-1.24, 0, 1.24])
      for (const y of [0.9, 1.74]) quarterTurn(back, [x, y, PACKER_FRAME_BACK + 0.034], 0.03);
  });
  return parts;
}

// ===========================================================================
// PLANSIFTER
// ===========================================================================

export const SIFTER_DOOR = {
  left: [-1.272, 0.424],
  right: [0.476, 2.172],
  y: [0.975, 3.145],
  face: 3.105,
  backing: 3.045,
} as const;

/** Cut square: a fold on this pale grey caught the sky and drew a white line round every cover. */
const SIFTER_FOLD = { corner: 0.04, fold: 0 } as const;

/** The service bay's two black leaves, the post between them, and the round recesses. */
export function sifterDoorBlacks(): THREE.BufferGeometry {
  const parts: Parts = [];
  const { left, right, y, face, backing } = SIFTER_DOOR;
  block(parts, [0.45, 2.06, backing - 0.02], [3.53, 2.25, 0.04]);
  // One dark sheet behind the whole front, so every seam between its covers is a shadow.
  block(parts, [0, 3.28, 3.02], [5.24, 4.66, 0.03]);
  // The livery's corner posts stand in front of that sheet at the two outer columns.
  for (const side of [-1, 1]) {
    block(parts, [side * 2.6, 3.28, 3.14], [0.05, 4.62, 0.02]);
    const [from, to] = side < 0 ? [-2.62, -1.45] : [2.25, 2.62];
    for (const y of [1.014, 5.546])
      block(parts, [(from + to) / 2, y, 3.13], [to - from, 0.05, 0.02]);
  }
  leaf(parts, left, y, face, face - backing, SIFTER_FOLD);
  leaf(parts, right, y, face, face - backing, SIFTER_FOLD);
  // The post the bright bar is fixed to; the old bar hung 7 cm in front of nothing.
  block(parts, [0.45, 2.06, (backing + 3.176) / 2], [0.036, 2.22, 3.176 - backing]);
  louvres(parts, [1.5, 2.72, face], 0.95, 5, 0.085, 0.034);
  louvres(parts, [-0.62, 1.32, face], 0.86, 4, 0.085, 0.034);
  for (const y of [1.5, 3.0, 4.65]) rod(parts, [-2.05, y, 3.182], 0.23, 0.03, 'z', 20);
  return join(parts, 'plansifter-black-door-leaves');
}

/** The grey front: a frame, two side columns, and three covers with folded edges. */
export function sifterDoorFascia(): THREE.BufferGeometry {
  const parts: Parts = [];
  for (const side of [-1, 1]) {
    block(parts, [side * 2.695, 3.28, 3.0], [0.16, 4.88, 0.32]);
    block(parts, [0, 3.28 + side * 2.36, 3.0], [5.23, 0.16, 0.32]);
  }
  leaf(parts, [-2.587, -1.478], [1.028, 5.532], 3.16, 0.28, SIFTER_FOLD);
  block(parts, [-1.4, 3.28, 3.02], [0.1, 4.55, 0.28]);
  leaf(parts, [2.268, 2.587], [1.028, 5.532], 3.16, 0.28, SIFTER_FOLD);
  // A dark seam needs a real one: 5 cm of air between the covers, black sheet behind.
  block(parts, [0.45, 4.5, 2.97], [3.6, 2.35, 0.1]);
  for (const [y, height] of [
    [3.74, 0.66],
    [4.49, 0.72],
    [5.28, 0.75],
  ]) {
    leaf(parts, [-1.32, 2.222], [y - height / 2, y + height / 2], 3.195, 0.2, SIFTER_FOLD);
  }
  // The fixed rail between the lowest cover and the service bay.
  leaf(parts, [-1.32, 2.222], [3.232, 3.375], 3.16, 0.14, SIFTER_FOLD);
  return join(parts, 'plansifter-folded-front');
}

export function sifterDoorIronmongery(): THREE.BufferGeometry[] {
  const parts: Parts = [];
  const { face } = SIFTER_DOOR;
  for (const y of [1.3, 2.06, 2.55]) {
    if (y !== 2.06)
      pinHinge(parts, [-1.245, y, face + 0.03], 1, { face: face - 0.002, strap: 0.2 });
    pinHinge(parts, [2.145, y, face + 0.03], -1, { face: face - 0.002, strap: 0.2 });
  }
  swingHandle(parts, [0.6, 1.98, face], 0.32);
  for (const y of [1.14, 2.98]) quarterTurn(parts, [0.6, y, face], 0.04);
  return parts;
}
