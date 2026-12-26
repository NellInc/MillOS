import * as THREE from 'three';
import type { CreatureId } from '../../../utils/modelLoader';
import { createHorseRestPose, sampleHorseRest } from '../../../simulation/creatureMotion';
import { addEye, AnimalParts, joinParts, type EyeColours, type Hold } from './animalParts';
import {
  lowerCrown,
  mendNormals,
  readSkin,
  sinkInto,
  softenNormals,
  writeSkin,
  type Skin,
} from './bodyShape';
import { closeCracks, keepCorners, thinSkin } from './thinSkin';
import { smoothSkin } from './youngShape';
import {
  coatTexture,
  layOut,
  paintCoat,
  readPixels,
  roughnessOf,
  type CoatGround,
} from './coatPaint';
import { addHorseTack, slimHair } from './horseTack';
import {
  COATS,
  COW_EYES,
  HEN_EYES,
  HORSE_EYES,
  PIG_EYES,
  SHEEP_EYES,
  SWATCH,
  type EyePair,
  type StrainId,
} from './coats';

/**
 * Turns the delivered animal into one of its kind (art entry G7): a coat of its
 * own, real eyes with lids, and whatever its breed has more or less of. One
 * mesh and one draw, as before.
 */
const EYES: Partial<Record<CreatureId, EyePair & Pick<EyeColours, 'tall' | 'wide'>>> = {
  cow: { ...COW_EYES, tall: 0.42, wide: 0.72 },
  sheep: { ...SHEEP_EYES, tall: 0.24, wide: 0.72 },
  pig: { ...PIG_EYES, tall: 0.6, wide: 0.6 },
  horse: { ...HORSE_EYES, tall: 0.42, wide: 0.75 },
  chicken: { ...HEN_EYES, tall: 0.62, wide: 0.62 },
};

/** The delivered animal as every strain of it starts: its picture, and what lies where. */
interface Stock {
  pixels: Uint8ClampedArray | null;
  ground: CoatGround;
  skin: Skin;
}
/** One strain's own surface, and its points in metres. */
interface Shape {
  geometry: THREE.BufferGeometry;
  skin: Skin;
}
const stocks = new WeakMap<THREE.BufferGeometry, Stock>();
const shapes = new WeakMap<THREE.BufferGeometry, Map<StrainId, Shape>>();
const coats = new WeakMap<THREE.Material, Map<StrainId, THREE.MeshStandardMaterial>>();

/** Coats are painted a slice to a frame, so a farm coming into view never holds one up. */
const easel: Generator<void, void>[] = [];
let painting = false;
export function onEasel(job: Generator<void, void>) {
  easel.push(job);
  paintOn();
}
function paintOn() {
  if (typeof requestAnimationFrame !== 'function') {
    for (const job of easel.splice(0)) while (!job.next().done);
    return;
  }
  if (painting) return;
  painting = true;
  const turn = () => {
    if (easel[0]?.next().done) easel.shift();
    if (easel.length) requestAnimationFrame(turn);
    else painting = false;
  };
  requestAnimationFrame(turn);
}

export function stockOf(model: THREE.Object3D, mesh: THREE.SkinnedMesh): Stock {
  let stock = stocks.get(mesh.geometry);
  if (!stock) {
    const skin = readSkin(model, mesh);
    stock = {
      skin,
      ground: layOut(mesh.geometry, skin.points),
      pixels: readPixels((mesh.material as THREE.MeshStandardMaterial).map),
    };
    stocks.set(mesh.geometry, stock);
  }
  return stock;
}

/** The colour the delivered picture has at each point of the skin. */
export function skinColours(geometry: THREE.BufferGeometry, pixels: ArrayLike<number>) {
  const { uv } = geometry.attributes;
  const size = Math.sqrt(pixels.length / 4);
  return (v: number) => {
    const x = Math.min(size - 1, Math.floor(uv.getX(v) * size)),
      y = Math.min(size - 1, Math.floor(uv.getY(v) * size));
    const i = (y * size + x) * 4;
    return [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255] as const;
  };
}

/** The cow's ears, as `cowRestMotion.ts` finds them: it moves them, so they stay as they are. */
function earsOf(skin: Skin) {
  const ears = new Set<number>();
  for (const [x, y, z] of [
    [0.31, 1.09, 0.51],
    [-0.26, 1.09, 0.66],
  ]) {
    const on = (v: number) => {
      const p = skin.points[v];
      return p.x * Math.sign(x) > 0.19 && p.y > 0.98 && p.z > 0.43;
    };
    const tip = new THREE.Vector3(x, y, z);
    let first = -1;
    for (const v of skin.near.keys())
      if (
        on(v) &&
        (first < 0 || skin.points[v].distanceTo(tip) < skin.points[first].distanceTo(tip))
      )
        first = v;
    const ear = new Set(first < 0 ? [] : [first]);
    for (const v of ear) for (const w of skin.near.get(v)!) if (on(w)) ear.add(w);
    for (const v of ear) ears.add(v);
  }
  return ears;
}
/** The horns: everything above the ears that hangs together with either tip. */
export function hornsOf(skin: Skin) {
  const horns = new Set<number>();
  const ears = earsOf(skin);
  const high = (v: number) =>
    !ears.has(v) && skin.points[v].y > 1.108 && Math.abs(skin.points[v].x - 0.045) > 0.088;
  for (const side of [1, -1]) {
    let tip = -1;
    for (const v of skin.near.keys())
      if (high(v) && (skin.points[v].x - 0.045) * side > 0)
        if (tip < 0 || skin.points[v].y > skin.points[tip].y) tip = v;
    if (tip < 0) continue;
    horns.add(tip);
    for (const v of horns) for (const w of skin.near.get(v)!) if (high(w)) horns.add(w);
  }
  return horns;
}

export const copySkin = (skin: Skin): Skin => ({
  at: skin.at.slice(),
  near: new Map([...skin.near].map(([v, ring]) => [v, new Set(ring)])),
  points: skin.points.map((p) => p.clone()),
  normals: skin.normals.map((n) => n.clone()),
});

/**
 * The hens share one skin: its cracks closed, its tail evened, and a third of
 * its triangles gone, which a bird of forty centimetres does not miss.
 */
function henShape(model: THREE.Object3D, mesh: THREE.SkinnedMesh, stock: Stock): Shape {
  const index = mesh.geometry.index!;
  const skin = copySkin(stock.skin);
  closeCracks(skin, index, 0.012);
  smoothSkin(skin, 0.45, 2, (p) =>
    p.z < -0.1 && p.y > 0.17 ? 1 : p.y > 0.1 && p.z < 0.1 ? 0.4 : 0
  );
  const corners = thinSkin(skin, index.array, 3600, (p) =>
    p.y > 0.3 && p.z > 0.05 ? 5 : p.y < 0.1 ? 4 : 1
  );
  mendNormals(
    skin,
    new THREE.BufferAttribute(Uint16Array.from(corners), 1),
    new Set(skin.points.map((_, v) => v))
  );
  // A feather that stood off the wing caught the sun by itself, as a hard white chip on the
  // side in shade: over the trunk no place may be lit much otherwise than the round of it.
  const round = new THREE.Vector3();
  skin.points.forEach((p, v) => {
    const trunk =
      THREE.MathUtils.smoothstep(p.y, 0.09, 0.13) *
      (1 - THREE.MathUtils.smoothstep(p.y + 0.6 * Math.max(0, p.z), 0.25, 0.32)) *
      THREE.MathUtils.smoothstep(p.z, -0.13, -0.09);
    if (trunk <= 0) return;
    round.set(p.x / 0.0064, (p.y - 0.19) / 0.0081, (p.z + 0.01) / 0.016).normalize();
    const off = THREE.MathUtils.clamp((0.95 - skin.normals[v].dot(round)) / 0.5, 0, 1);
    skin.normals[v].lerp(round, 0.9 * trunk * off).normalize();
  });
  return { geometry: keepCorners(writeSkin(model, mesh, skin), corners).geometry, skin };
}

function shapeOf(model: THREE.Object3D, mesh: THREE.SkinnedMesh, strain: StrainId, stock: Stock) {
  const source = mesh.geometry;
  let own = shapes.get(source);
  if (!own) shapes.set(source, (own = new Map()));
  const known = own.get(strain);
  if (known) return known;
  const shape: Shape = { geometry: source, skin: stock.skin };
  const wool = strain === 'suffolk' || strain === 'mule' || strain === 'cheviot';
  if (stock.pixels && (strain === 'belted' || strain === 'bay' || wool)) {
    const skin = (shape.skin = copySkin(stock.skin));
    if (strain === 'belted') {
      const horns = hornsOf(skin);
      sinkInto(skin, horns, 0.12);
      for (const v of lowerCrown(skin, 1.07, 0.4)) horns.add(v);
      mendNormals(skin, source.index!, horns);
    } else if (strain === 'bay') slimHair(skin, source.index!);
    else {
      const colour = skinColours(source, stock.pixels);
      softenNormals(skin, (v) => (Math.min(...colour(v)) > 0.45 ? 0.6 : 0), 5);
    }
    shape.geometry = writeSkin(model, mesh, skin);
  }
  if (stock.pixels && mesh.name === 'ChickenBody') {
    const hen = own.get('red') ?? henShape(model, mesh, stock);
    shape.geometry = hen.geometry;
    shape.skin = hen.skin;
  }
  own.set(strain, shape);
  return shape;
}

/** Hair this rough, over the whole coat; the plain colours have their own. */
const HAIR: Partial<Record<CreatureId, number>> = { chicken: 0.96, pig: 0.72, sheep: 0.95 };

function materialOf(creature: CreatureId, source: THREE.Material, strain: StrainId, stock: Stock) {
  if (!(source instanceof THREE.MeshStandardMaterial) || !source.map || !stock.pixels)
    return source;
  let own = coats.get(source);
  if (!own) coats.set(source, (own = new Map()));
  let material = own.get(strain);
  if (!material) {
    material = source.clone();
    const map = coatTexture(stock.pixels);
    material.map = map;
    material.roughness = 1;
    material.roughnessMap = roughnessOf(COATS[strain].swatches, HAIR[creature] ?? 0.86);
    material.metalness = 0;
    material.metalnessMap = null;
    material.aoMap = null;
    if (creature === 'sheep') material.normalScale.multiplyScalar(0.55);
    // Each feather's edge caught the sun by itself, as a hard white chip.
    if (creature === 'chicken') material.normalScale.multiplyScalar(0.5);
    own.set(strain, material);
    const { recipe, swatches } = COATS[strain];
    const out = map.image.data as Uint8Array;
    const { ground, pixels } = stock;
    onEasel(
      (function* () {
        yield* paintCoat(ground, pixels, recipe, swatches, out);
        map.needsUpdate = true;
      })()
    );
  }
  return material;
}

/** What moves the skin nearest to a place moves a strap or a lock that lies on it. */
function likeSkin(skin: Skin, mesh: THREE.SkinnedMesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const heads = [...skin.near.keys()].filter((v) => skin.points[v].z > -0.4);
  return (p: THREE.Vector3): Hold => {
    let best = heads[0];
    for (const v of heads)
      if (skin.points[v].distanceToSquared(p) < skin.points[best].distanceToSquared(p)) best = v;
    return [0, 1, 2, 3].map(
      (n) =>
        [
          mesh.skeleton.bones[skinIndex.getComponent(best, n)].name.toLowerCase(),
          skinWeight.getComponent(best, n),
        ] as const
    );
  };
}

/** Where an eye looks out of the skin, and which way. */
function seatOf(skin: Skin, eye: readonly [number, number, number], size: number) {
  const at = new THREE.Vector3(...eye);
  const out = new THREE.Vector3();
  skin.points.forEach((p, v) => {
    const near = p.distanceTo(at) / (size * 2.6);
    if (near < 1) out.addScaledVector(skin.normals[v], 1 - near);
  });
  if (out.lengthSq() === 0) out.set(Math.sign(at.x), 0, 0);
  return { at, out: out.normalize(), size, ahead: new THREE.Vector3(0, 0, 1) };
}

/**
 * First the skin and the coat, before the small skeleton is fitted; then, with
 * `finish`, the parts that hang from its joints.
 */
export function dressCreature(
  model: THREE.Group,
  mesh: THREE.SkinnedMesh,
  creature: CreatureId,
  strain: StrainId
) {
  const stock = stockOf(model, mesh);
  const { geometry, skin } = shapeOf(model, mesh, strain, stock);
  mesh.geometry = geometry;
  mesh.material = materialOf(creature, mesh.material as THREE.Material, strain, stock);
  return {
    finish() {
      if (!stock.pixels) return null;
      const parts = new AnimalParts();
      const eyes = EYES[creature];
      if (eyes)
        for (const side of ['left', 'right'] as const)
          addEye(parts, seatOf(skin, eyes[side], eyes.size), { ...eyes, ...SWATCH }, `lid-${side}`);
      if (strain === 'bay') addHorseTack(parts, skin, mesh.geometry.index!, likeSkin(skin, mesh));
      const joined = joinParts(model, mesh, parts);
      if (!joined) return null;
      const horse = creature === 'horse' ? createHorseRestPose() : null;
      return {
        ...joined,
        /** After the breath and the ears: the hair swings with the tail under it. */
        rest(seconds: number, seed: number) {
          joined.sync();
          if (horse) joined.swing(sampleHorseRest(seconds, seed, horse).tail * 0.24);
        },
      };
    },
  };
}
export type Dressed = NonNullable<ReturnType<ReturnType<typeof dressCreature>['finish']>>;
