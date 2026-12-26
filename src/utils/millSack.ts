import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getMillSackPrint,
  MILL_SACK,
  MILL_SACK_PRODUCTS,
  sackPanelUv,
  type MillSackProduct,
  type SackPanel,
} from '../textures/millSackPrint';
import { getFlourSackMaps } from '../textures/grain';
import { getFlourSackGeometry, FLOUR_SACK_HEIGHT } from './flourSacks';
import { applyWorldSurface } from './worldSurface';
import { floorOn } from '../constants/floorFinish';

/**
 * THE MILLOS SACK. One sack for the whole game: on the belt, at the packers, on
 * every pallet, forklift and trailer, and wherever else the mill's flour turns
 * up. It keeps the lay-flat shape every sack here has had (D-066) and carries
 * its print in the same skin, so a sack is one mesh with one material.
 *
 *   getMillSackGeometry('strong')       one sack lying flat, in metres, its length along z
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

/** BoxGeometry's faces in order, with the panel each one shows. */
const BOX_FACES: readonly { readonly panel: SackPanel; readonly corners: number }[] = [
  { panel: 'side', corners: 12 },
  { panel: 'side', corners: 12 },
  { panel: 'face', corners: 16 },
  { panel: 'face', corners: 16 },
  { panel: 'end', corners: 12 },
  { panel: 'end', corners: 12 },
];
const BOTTOM_FACE = 3;
/** The rounded edge, 0.1 of the shape's 0.6 by 0.9, as a share of each. */
const WIDTH_SHOULDER = 0.1 / 0.6;
const LENGTH_SHOULDER = 0.1 / 0.9;
/** The shape gathers its inner thirds out to the rounded edge; the print follows. */
const shoulder = (t: number, share: number) =>
  t < 0.01 ? 0 : t > 0.99 ? 1 : t < 0.5 ? share : 1 - share;

const geometries = new Map<string, THREE.BufferGeometry>();

/**
 * One sack lying flat about its own centre, in metres: 0.55 wide (x), 0.25 high
 * and 1 long (z). `standing` leaves the underside out: use it for any sack whose
 * underside rests on something and can never be seen.
 */
export function getMillSackGeometry(
  product: MillSackProduct = 'strong',
  standing = false
): THREE.BufferGeometry {
  const key = `${product}${standing ? '-standing' : ''}`;
  const known = geometries.get(key);
  if (known) return known;
  const geometry = getFlourSackGeometry().clone();
  geometry.name = `mill-sack-${key}`;
  // The shape's own outline, taken to the sack's real size.
  geometry.scale(
    MILL_SACK.width / 0.6,
    MILL_SACK.height / FLOUR_SACK_HEIGHT,
    MILL_SACK.length / 0.9
  );
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  let vertex = 0;
  for (const { panel, corners } of BOX_FACES) {
    const [u0, v0, u1, v1] = sackPanelUv(product, panel);
    const across = panel === 'side' ? LENGTH_SHOULDER : WIDTH_SHOULDER;
    for (let i = 0; i < corners; i++, vertex++) {
      const u = shoulder(uv.getX(vertex), across);
      // Two rows up a side or an end already meet at its true middle.
      const v = panel === 'face' ? shoulder(uv.getY(vertex), LENGTH_SHOULDER) : uv.getY(vertex);
      uv.setXY(vertex, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
    }
  }
  if (standing) {
    const { start, count } = geometry.groups[BOTTOM_FACE];
    const index = Array.from(geometry.index!.array);
    index.splice(start, count);
    geometry.setIndex(index);
  }
  geometry.clearGroups();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometries.set(key, geometry);
  return geometry;
}

let material: THREE.MeshStandardMaterial | null = null;

let maps: { map: THREE.Texture; normalMap: THREE.Texture } | null = null;

/** The maps of a sack's skin, for the few places that must own a material (a fading load). */
export function getMillSackMaps() {
  if (maps) return maps;
  const { normal } = getFlourSackMaps();
  const weave = normal.clone();
  weave.wrapS = THREE.RepeatWrapping;
  weave.wrapT = THREE.RepeatWrapping;
  // The weave's tile covered one 0.6 m sack; the sheet is a little over 2 m.
  weave.repeat.set(3.8, 3.5);
  weave.needsUpdate = true;
  maps = { map: getMillSackPrint(), normalMap: weave };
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
