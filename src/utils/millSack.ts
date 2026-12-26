import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getMillSackPrint,
  getMillSackRelief,
  MILL_SACK,
  MILL_SACK_PRODUCTS,
  sackPanelUv,
  type MillSackProduct,
  type SackPanel,
} from '../textures/millSackPrint';
import { applyWorldSurface } from './worldSurface';
import { floorOn } from '../constants/floorFinish';

/**
 * THE MILLOS SACK. One sack for the whole game: on the belt, at the packers, on
 * every pallet, forklift and trailer, and wherever else the mill's flour turns
 * up. It is a filled paper sack with a sewn mouth at each end, and carries its
 * print in its own skin, so a sack is one mesh with one material.
 *
 *   getMillSackGeometry('strong')       one sack lying flat, in metres, its length along z
 *                      ('strong', true, true)  the same without the flat of its underside, finer
 *   millSackCuts('strong', true)        the same in plainer and plainer cuts, for `useOutlineLod`
 *   getMillSackMaterial()               the one material all of them share
 *   MILL_PALLET_LAYOUT                  twelve sacks on the unit pallet, for instances
 *   getMillPalletSacks('strong', 12)    the same twelve (or fewer) as one geometry
 *   layUprightSackPrint(geometry, size) prints a standing sack of any outline
 *
 * The products are strong, community, cornmeal and bran (`MILL_SACK_PRODUCTS`).
 */
export { MILL_SACK, MILL_SACK_PRODUCTS, type MillSackProduct };

/** The pallets are drawn at this scale of their unit frame (`LOAD_SCALE`). */
export const MILL_LOAD_SCALE = 1.4;
/** A sack's scale inside a group drawn at `MILL_LOAD_SCALE`, so it stays its own size. */
export const MILL_PALLET_SACK_SCALE = 1 / MILL_LOAD_SCALE;

/** The six sides, each with the panel it shows and the place of a print's corner (0 to 1) on a box. */
type OnBox = readonly [x: number, y: number, z: number];
const SIDES: readonly {
  readonly panel: SackPanel;
  readonly at: (a: number, b: number) => OnBox;
}[] = [
  { panel: 'side', at: (a, b) => [1, b, -a] },
  { panel: 'side', at: (a, b) => [-1, b, a] },
  { panel: 'face', at: (a, b) => [a, 1, -b] },
  { panel: 'face', at: (a, b) => [a, -1, b] },
  { panel: 'end', at: (a, b) => [a, b, 1] },
  { panel: 'end', at: (a, b) => [-a, b, -1] },
];
const UNDERSIDE = 3;

/** Where the skin has a row of corners, 0 at the middle and 1 at the edge: closest where it bends. */
const both = (rows: readonly number[]) => [
  ...[...rows].reverse().map((at) => -at),
  ...(rows[0] === 0 ? rows.slice(1) : rows),
];
const ROWS = {
  /** From so far that it is a few dozen pixels long: 84 triangles. */
  far: {
    across: both([0.71, 1]),
    up: both([0, 1]),
    along: both([0.77, 1]),
  },
  /** In a stack, where it is one of hundreds: 332. */
  stacked: {
    across: both([0.42, 0.8, 1]),
    up: both([0, 0.56, 1]),
    along: both([0.46, 0.78, 0.92, 1]),
  },
  /** On its own and seen from near: 636. */
  single: {
    across: both([0.42, 0.72, 0.9, 1]),
    up: both([0, 0.34, 0.7, 1]),
    along: both([0.4, 0.68, 0.82, 0.92, 1]),
  },
} as const;

/** Radius of the edge, and what a full sack does besides: metres, except the draw of the mouth. */
const FILLED = {
  edge: 0.075,
  dome: 0.012,
  mouth: 0.34,
  lip: 0.02,
  ears: 0.014,
  sag: 0.006,
} as const;
const { smoothstep, clamp } = THREE.MathUtils;

/**
 * The skin of a filled sack for a place on a box: a round edge, the middle a
 * little proud, both ends drawn in to a sewn mouth whose tape stands out from
 * them, and no two sides quite alike.
 */
function skin([bx, by, bz]: OnBox, out: THREE.Vector3): THREE.Vector3 {
  const half = [MILL_SACK.width / 2, MILL_SACK.height / 2, MILL_SACK.length / 2];
  const flat = [bx, by, bz].map((v, i) => v * half[i]);
  const core = flat.map((v, i) => clamp(v, FILLED.edge - half[i], half[i] - FILLED.edge));
  const long = Math.hypot(...flat.map((v, i) => v - core[i])) || 1;
  out.fromArray(flat.map((v, i) => core[i] + ((v - core[i]) / long) * FILLED.edge));
  const across = out.x / half[0];
  const up = out.y / half[1];
  const along = out.z / half[2];
  out.y -= up * FILLED.dome * (0.55 * across ** 2 + 0.8 * along ** 4);
  const drawn = smoothstep(Math.abs(along), 0.74, 1);
  out.y *= 1 - FILLED.mouth * drawn;
  out.x += across * FILLED.ears * drawn * (1 - 0.6 * Math.abs(up));
  out.z +=
    Math.sign(bz) *
    FILLED.lip *
    smoothstep(Math.abs(bz), 0.9, 1) *
    (1 - smoothstep(Math.abs(up), 0, 0.62));
  out.x += 0.7 * FILLED.sag * Math.sin(along * 3.1 + 0.6) * across;
  out.y +=
    FILLED.sag *
    (0.6 * Math.sin(along * 4.3 + 1.1) * Math.cos(across * 2.1) - 0.2) *
    Math.max(0, up);
  return out;
}

const geometries = new Map<string, THREE.BufferGeometry>();

/**
 * One sack lying flat about its own centre, in metres: 0.55 wide (x), 0.25 high
 * and 1 long (z). `standing` leaves out the flat of the underside: use it for
 * any sack that rests on something there. Its round edge stays, which is seen
 * from below on a high stack. `single` is the same sack with a finer outline,
 * for the few that are looked at one by one.
 */
export function getMillSackGeometry(
  product: MillSackProduct = 'strong',
  standing = false,
  single = false
): THREE.BufferGeometry {
  return cutSack(product, standing, single ? 'single' : 'stacked');
}

/**
 * The same sack in its cuts for `useOutlineLod`, finest first, each with the
 * metres by which its skin strays from the finest one's.
 */
export function millSackCuts(product: MillSackProduct, standing = false, single = false) {
  const cuts = [
    { geometry: cutSack(product, standing, 'stacked'), stray: 0.0076 },
    { geometry: cutSack(product, standing, 'far'), stray: 0.014 },
  ];
  if (single) cuts.unshift({ geometry: cutSack(product, standing, 'single'), stray: 0 });
  return cuts;
}

function cutSack(
  product: MillSackProduct,
  standing: boolean,
  cut: keyof typeof ROWS
): THREE.BufferGeometry {
  const key = `${product}${standing ? '-standing' : ''}${cut === 'stacked' ? '' : `-${cut}`}`;
  const known = geometries.get(key);
  if (known) return known;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const { across, up: upward, along } = ROWS[cut];
  const point = new THREE.Vector3();
  const [ahead, behind, right, up] = Array.from({ length: 4 }, () => new THREE.Vector3());
  SIDES.forEach(({ panel, at }, side) => {
    const [u0, v0, u1, v1] = sackPanelUv(product, panel);
    const columns = panel === 'side' ? along : across;
    const rows = panel === 'face' ? along : upward;
    const from = position.length / 3;
    const slope = (a: number, b: number, da: number, db: number, to: THREE.Vector3) => {
      skin(at(clamp(a + da, -1, 1), clamp(b + db, -1, 1)), ahead);
      skin(at(clamp(a - da, -1, 1), clamp(b - db, -1, 1)), behind);
      return to.subVectors(ahead, behind);
    };
    rows.forEach((b, row) =>
      columns.forEach((a, column) => {
        position.push(...skin(at(a, b), point).toArray());
        slope(a, b, 1e-3, 0, right)
          .cross(slope(a, b, 0, 1e-3, up))
          .normalize();
        normal.push(...right.toArray());
        uv.push(u0 + ((a + 1) / 2) * (u1 - u0), v0 + ((b + 1) / 2) * (v1 - v0));
        if (row + 1 === rows.length || column + 1 === columns.length) return;
        const flat = Math.max(Math.abs(a), Math.abs(columns[column + 1])) < 0.85;
        const level = Math.max(Math.abs(b), Math.abs(rows[row + 1])) < 0.8;
        if (standing && side === UNDERSIDE && flat && level) return;
        const corner = from + row * columns.length + column;
        const above = corner + columns.length;
        index.push(corner, corner + 1, above + 1, corner, above + 1, above);
      })
    );
  });
  const geometry = new THREE.BufferGeometry();
  geometry.name = `mill-sack-${key}`;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  closeSeams(geometry);
  // Exactly the sack's size, about its own centre.
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  geometry
    .translate(-centre.x, -centre.y, -centre.z)
    .scale(MILL_SACK.width / size.x, MILL_SACK.height / size.y, MILL_SACK.length / size.z);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometries.set(key, geometry);
  return geometry;
}

/** One normal for all the corners that lie in one place, so that no edge shows between the panels. */
function closeSeams(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const together = new Map<string, number[]>();
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((v) => Math.round(v * 1e5))
      .join();
    const known = together.get(key);
    if (known) known.push(i);
    else together.set(key, [i]);
  }
  const sum = new THREE.Vector3();
  const one = new THREE.Vector3();
  for (const corners of together.values()) {
    if (corners.length === 1) continue;
    sum.setScalar(0);
    for (const i of corners) sum.add(one.fromBufferAttribute(normal, i));
    sum.normalize();
    for (const i of corners) normal.setXYZ(i, sum.x, sum.y, sum.z);
  }
}

let material: THREE.MeshStandardMaterial | null = null;

let maps: { map: THREE.Texture; normalMap: THREE.Texture } | null = null;

/** The maps of a sack's skin, for the few places that must own a material (a fading load). */
export function getMillSackMaps() {
  maps ??= { map: getMillSackPrint(), normalMap: getMillSackRelief() };
  return maps;
}

/** The finish shared by every sack; plain numbers, for a material built in place. */
export const MILL_SACK_FINISH = {
  color: '#ffffff',
  roughness: 0.88,
  metalness: 0,
  envMapIntensity: 0.7,
} as const;

/** One material for every sack in the game. Do not restyle it in place. */
export function getMillSackMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  material = new THREE.MeshStandardMaterial({
    name: 'mill-sack',
    ...MILL_SACK_FINISH,
    ...getMillSackMaps(),
    // Undoes `SACK_RELIEF_GAIN`, so that the folds are as deep as they are drawn.
    normalScale: new THREE.Vector2(0.55, 0.55),
  });
  // In the sack's own rest space, so the finish rides with a moving sack.
  applyWorldSurface(material, 'fabric');
  return material;
}

/** Repeatable 0 to 1 from two whole numbers. */
const chance = (a: number, b: number): number => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/** Centre height of a course on the unit pallet: 0.18 each, the first on the deck. */
export const millCourseY = (course: number) => 0.15 + course * 0.18;

/** ART finFloor: sacks that have settled into each other; the other side goes when finFloor is on for good. */
const SETTLED = floorOn(5);

/**
 * Twelve sacks, six courses of two, on the unit pallet (0.9 by 0.8, deck at
 * 0.06). Alternate courses turn a quarter, so each ties the one below. Every
 * sack is the same size; some lie the other way round, and none is quite square.
 */
export const MILL_PALLET_LAYOUT: readonly {
  readonly position: readonly [number, number, number];
  readonly rotationY: number;
  /** Its share of a sack's own width, height and length: wide where others lie on it. */
  readonly press: readonly [number, number, number];
}[] = Array.from({ length: 12 }, (_, index) => {
  const course = Math.floor(index / 2);
  const side = index % 2 ? 1 : -1;
  const turned = course % 2 === 1;
  const slip = (salt: number) => (chance(index, salt) - 0.5) * (SETTLED ? 0.011 : 0.008);
  const across = side * 0.1965 + slip(1);
  const along = slip(2) * 2;
  return {
    position: turned
      ? ([along, millCourseY(course), across] as const)
      : ([across, millCourseY(course), along] as const),
    rotationY:
      (turned ? Math.PI / 2 : 0) +
      (chance(index, 3) < 0.45 ? Math.PI : 0) +
      (chance(index, 4) - 0.5) * (SETTLED ? 0.055 : 0.024),
    // A course is 0.18 high and a sack 0.1786: taller ones sink into the course below.
    press: SETTLED ? (course < 2 ? [1.035, 1.02, 1.005] : [1, 1.075, 1]) : [1, 1, 1],
  };
});

const palletSacks = new Map<string, THREE.BufferGeometry>();

/** The first `sacks` of a pallet's twelve as one geometry, in the unit pallet's frame. */
export function getMillPalletSacks(
  product: MillSackProduct = 'strong',
  sacks = MILL_PALLET_LAYOUT.length
): THREE.BufferGeometry {
  const key = `${product}-${sacks}`;
  const known = palletSacks.get(key);
  if (known) return known;
  const parts = MILL_PALLET_LAYOUT.slice(0, sacks).map(({ position, rotationY, press }) =>
    getMillSackGeometry(product, true)
      .clone()
      .scale(
        MILL_PALLET_SACK_SCALE * press[0],
        MILL_PALLET_SACK_SCALE * press[1],
        MILL_PALLET_SACK_SCALE * press[2]
      )
      .rotateY(rotationY)
      .translate(position[0], position[1], position[2])
  );
  const geometry = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!geometry) throw new Error('Cannot stack the mill sacks');
  geometry.name = `mill-pallet-sacks-${key}`;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  palletSacks.set(key, geometry);
  return geometry;
}

/** The share of a standing sack's height that is gathered at the neck. */
const UPRIGHT_NECK = 0.07;

/**
 * Print a sack that stands on its foot. `source` is centred on its own origin
 * and `size` is what one unit of it measures in metres (x, y, z). The broad
 * face shows front and back, the long side up each flank, and the sewn end on
 * top. The print is drawn at one scale both ways, so that its whole length fits
 * below the gathered neck; the band and the bare paper run on round the sides.
 */
export function layUprightSackPrint(
  source: THREE.BufferGeometry,
  size: readonly [number, number, number],
  product: MillSackProduct = 'strong'
): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  const position = geometry.getAttribute('position');
  const printScale = Math.min(1, (size[1] / MILL_SACK.length) * (1 - UPRIGHT_NECK));
  const wide = MILL_SACK.width * printScale;
  const long = MILL_SACK.length * printScale;
  const deep = MILL_SACK.height * printScale;
  const drop = (size[1] * UPRIGHT_NECK) / 2;
  const uv = new Float32Array(position.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const place = (panel: SackPanel, i: number, across: number, up: number) => {
    const [u0, v0, u1, v1] = sackPanelUv(product, panel);
    uv[i * 2] = THREE.MathUtils.clamp(u0 + (0.5 + across) * (u1 - u0), u0, u1);
    uv[i * 2 + 1] = THREE.MathUtils.clamp(v0 + (0.5 + up) * (v1 - v0), v0, v1);
  };
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    const normal = b.cross(c);
    const nx = Math.abs(normal.x / size[0]);
    const ny = Math.abs(normal.y / size[1]);
    const nz = Math.abs(normal.z / size[2]);
    for (let k = i; k < i + 3; k++) {
      const x = position.getX(k) * size[0];
      const y = position.getY(k) * size[1];
      const z = position.getZ(k) * size[2];
      if (nz >= nx * 0.6 && nz >= ny)
        place('face', k, (Math.sign(normal.z) * x) / wide, (y + drop) / long);
      else if (nx >= ny) place('side', k, (y + drop) / long, (Math.sign(normal.x) * z) / deep);
      else place('end', k, x / wide, z / deep);
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.name = `mill-sack-upright-${product}`;
  return geometry;
}
