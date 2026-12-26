import * as THREE from 'three';
import { YOUNG } from '../../../simulation/farmYoung';
import {
  createLivelyQuadruped,
  createQuadrupedPose,
  type LivelyQuadruped,
  type QuadrupedPose,
} from '../livelyQuadruped';
import { addEye, AnimalParts, joinParts, type JoinedParts } from './animalParts';
import { lowerCrown, mendNormals, sinkInto, type Skin } from './bodyShape';
import { coatTexture, layOut, paintCoat } from './coatPaint';
import { COATS, COW_EYES, PIG_EYES, SHEEP_EYES, SWATCH, type StrainId } from './coats';
import { copySkin, hornsOf, onEasel, stockOf } from './dressCreature';
import { keepCorners, thinSkin } from './thinSkin';
import { dryUdder, smoothSkin, youngFrame, youngSpace, type YoungId } from './youngShape';

/**
 * The calf, the lambs and the piglets as one skinned mesh and so one draw (art
 * entry G7). Each is made from the grown animal's own skin, reshaped, thinned
 * and painted, with its own small skeleton, so each walks, lies and looks about
 * by itself.
 */
interface Cell {
  strain: StrainId;
  x: number;
  y: number;
  size: number;
}
const WIDE = 1024,
  HIGH = 512;
const CELLS: Record<'calf' | 'lamb' | 'whiteLamb' | 'piglet' | 'spottedPiglet', Cell> = {
  calf: { strain: 'calf', x: 0, y: 0, size: 512 },
  lamb: { strain: 'suffolk', x: 512, y: 0, size: 256 },
  whiteLamb: { strain: 'cheviot', x: 768, y: 0, size: 256 },
  piglet: { strain: 'welsh', x: 512, y: 256, size: 256 },
  spottedPiglet: { strain: 'spotted', x: 768, y: 256, size: 256 },
};
/** Which coat each of `YOUNG` wears, in the same order. */
const WEARS: readonly (keyof typeof CELLS)[] = [
  'calf',
  'lamb',
  'whiteLamb',
  'spottedPiglet',
  'piglet',
  'spottedPiglet',
];
const TRIANGLES: Record<YoungId, number> = { cow: 2300, sheep: 1050, pig: 850 };
const EYES = { cow: COW_EYES, sheep: SHEEP_EYES, pig: PIG_EYES };
const PUPILS = { cow: [0.42, 0.72], sheep: [0.24, 0.72], pig: [0.6, 0.6] } as const;
/** The herd's cows are cream, not paper white: the calf is painted so. */
const CREAM = [0.89, 0.86, 0.79] as const;

export type YoungStock = Record<YoungId, THREE.Group>;
const skinOf = (model: THREE.Object3D) => {
  let mesh: THREE.SkinnedMesh | undefined;
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh ??= o as THREE.SkinnedMesh;
  });
  return mesh!;
};

/** The young one's body in metres, standing, with the coat's picture still where it lay. */
function bodyOf(kind: YoungId, model: THREE.Group) {
  const mesh = skinOf(model);
  const { skin: grown } = stockOf(model, mesh);
  const skin: Skin = copySkin(grown);
  const { build, at } = youngSpace(kind);
  if (kind === 'cow') {
    sinkInto(skin, hornsOf(skin), 0.08);
    lowerCrown(skin, 1.07, 0.45);
    dryUdder(skin);
  }
  const { belly } = youngFrame(kind);
  const eyes = EYES[kind];
  const eye = new THREE.Vector3(eyes.left[0], eyes.left[1], eyes.left[2]);
  // The face and the feet keep their edges; the fleece loses its horns of wool.
  smoothSkin(skin, build.smooth, 3, (p) =>
    p.y < belly * 0.6 || (p.z > eye.z - 0.09 && p.y < eye.y + 0.09) ? 0.12 : 1
  );
  for (const p of skin.points) at(p, p);
  const face = at(eye.clone());
  const corners = thinSkin(skin, mesh.geometry.index!.array, TRIANGLES[kind], (p) => {
    const head = p.z > face.z - 0.22 && p.y > face.y - 0.3;
    return head ? 6 : p.y < belly * 0.8 ? 3 : 1;
  });
  const source = new THREE.BufferGeometry();
  const position = new Float32Array(skin.points.length * 3);
  mendNormals(skin, new THREE.BufferAttribute(Uint16Array.from(corners), 1), new Set(corners));
  const normal = new Float32Array(position.length);
  skin.points.forEach((p, v) => {
    p.toArray(position, v * 3);
    skin.normals[v].toArray(normal, v * 3);
  });
  source.setAttribute('position', new THREE.BufferAttribute(position, 3));
  source.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  source.setAttribute('uv', mesh.geometry.attributes.uv);
  source.name = `young-${kind}`;
  const { geometry } = keepCorners(source, corners);
  const count = geometry.attributes.position.count;
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(count * 4), 4));
  const weight = new Float32Array(count * 4);
  for (let v = 0; v < count; v += 1) weight[v * 4] = 1;
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  const seats = (['left', 'right'] as const).map((side) => {
    const own = new THREE.Vector3(eyes[side][0], eyes[side][1], eyes[side][2]);
    const out = new THREE.Vector3();
    grown.points.forEach((p, v) => {
      const near = p.distanceTo(own) / (eyes.size * 2.6);
      if (near < 1) out.addScaledVector(grown.normals[v], 1 - near);
    });
    return {
      at: at(own),
      out: out.normalize(),
      ahead: new THREE.Vector3(0, 0, 1),
      size: eyes.size * build.eye,
    };
  });
  return { geometry, seats };
}

function atlas(models: YoungStock) {
  const texture = coatTexture(new Uint8Array(WIDE * HIGH * 4).fill(150), WIDE, HIGH);
  const out = texture.image.data as Uint8Array;
  const paint = function* (kind: YoungId, cell: Cell) {
    const mesh = skinOf(models[kind]);
    const stock = stockOf(models[kind], mesh);
    if (!stock.pixels) return;
    const { size } = cell;
    const step = 512 / size;
    const from = new Uint8Array(size * size * 4),
      own = new Uint8Array(size * size * 4);
    for (let n = 0; n < size * size; n += 1) {
      const at = (Math.floor(n / size) * step * 512 + (n % size) * step) * 4;
      for (let i = 0; i < 4; i += 1) from[n * 4 + i] = stock.pixels[at + i];
    }
    const { recipe, swatches } = COATS[cell.strain];
    const ground = size === 512 ? stock.ground : layOut(mesh.geometry, stock.skin.points, size);
    yield* paintCoat(ground, from, recipe, swatches, own, size);
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1)
        for (let i = 0; i < 4; i += 1)
          out[((cell.y + y) * WIDE + cell.x + x) * 4 + i] =
            own[(y * size + x) * 4 + i] * (kind === 'cow' && i < 3 ? CREAM[i] : 1);
    texture.needsUpdate = true;
  };
  const kinds: Record<string, YoungId> = { calf: 'cow', lamb: 'sheep', whiteLamb: 'sheep' };
  for (const [name, cell] of Object.entries(CELLS)) onEasel(paint(kinds[name] ?? 'pig', cell));
  return texture;
}

/** Everything of one kind of attribute, one animal after another. */
const joined = (parts: readonly Float32Array[]) => {
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};

export interface YoungBody {
  /** Where it stands: ours to write. */
  root: THREE.Group;
  pose(pose: QuadrupedPose, blink: number): void;
}

/** `models` are clones of the delivered scenes; `which` picks those of `YOUNG` that are at home. */
export function createYoungHerd(models: YoungStock, which: readonly number[]) {
  const group = new THREE.Group();
  group.name = 'farm-young';
  const bodies = new Map<YoungId, ReturnType<typeof bodyOf>>();
  const made: {
    root: THREE.Group;
    lively: LivelyQuadruped;
    extras: JoinedParts | null;
    mesh: THREE.SkinnedMesh;
    side: number;
    first: number;
  }[] = [];
  const owned: THREE.BufferGeometry[] = [];
  for (const n of which) {
    const kind = YOUNG[n].kind as YoungId;
    let body = bodies.get(kind);
    if (!body) bodies.set(kind, (body = bodyOf(kind, models[kind])));
    const root = new THREE.Group();
    const stem = new THREE.Bone();
    const mesh = new THREE.SkinnedMesh(body.geometry, new THREE.MeshBasicMaterial());
    root.add(stem, mesh);
    root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([stem]), new THREE.Matrix4());
    const lively = createLivelyQuadruped(root, youngFrame(kind))!;
    const parts = new AnimalParts();
    const [tall, wide] = PUPILS[kind];
    body.seats.forEach((seat, side) =>
      addEye(parts, seat, { ...SWATCH, tall, wide }, `lid-${side}`)
    );
    const extras = joinParts(root, mesh, parts);
    made.push({ root, lively, extras, mesh, side: n % 2 ? -1 : 1, first: 0 });
    owned.push(mesh.geometry);
  }

  const count = made.reduce((sum, m) => sum + m.mesh.geometry.attributes.position.count, 0);
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'farm-young';
  const array = (m: (typeof made)[number], name: string) =>
    (m.mesh.geometry.attributes[name] as THREE.BufferAttribute).array as Float32Array;
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(joined(made.map((m) => array(m, 'position'))), 3)
  );
  geometry.setAttribute(
    'normal',
    new THREE.BufferAttribute(joined(made.map((m) => array(m, 'normal'))), 3)
  );
  geometry.setAttribute(
    'skinWeight',
    new THREE.BufferAttribute(joined(made.map((m) => array(m, 'skinWeight'))), 4)
  );
  const uv = new Float32Array(count * 2),
    skinIndex = new Uint16Array(count * 4);
  const index: number[] = [];
  const bones: THREE.Bone[] = [],
    inverses: THREE.Matrix4[] = [];
  let at = 0;
  made.forEach((m, k) => {
    const { attributes } = m.mesh.geometry;
    const cell = CELLS[WEARS[which[k]]];
    const own = attributes.position.count;
    const plain = 1 - 1 / 1024;
    for (let v = 0; v < own; v += 1) {
      const u = attributes.uv.getX(v),
        w = attributes.uv.getY(v);
      // The plain colours lie in the cell's own last column.
      const x = u === plain ? (cell.size - 0.5) / cell.size : Math.min(u, 1 - 1.5 / cell.size);
      uv[(at + v) * 2] = (cell.x + x * cell.size) / WIDE;
      uv[(at + v) * 2 + 1] = (cell.y + w * cell.size) / HIGH;
      for (let i = 0; i < 4; i += 1)
        skinIndex[(at + v) * 4 + i] = attributes.skinIndex.getComponent(v, i) + bones.length;
    }
    const { index: ix } = m.mesh.geometry;
    for (let i = 0; i < ix!.count; i += 1) index.push(ix!.getX(i) + at);
    bones.push(...m.mesh.skeleton.bones);
    inverses.push(...m.mesh.skeleton.boneInverses);
    m.first = at;
    at += own;
  });
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setIndex(new THREE.BufferAttribute(Uint16Array.from(index), 1));
  // One lying shape for each, on the side it always lies on, and a fleece's bow for the lambs.
  const targets: { of: number; from: number }[] = [];
  made.forEach((m, k) => {
    const shapes = m.mesh.geometry.morphAttributes.position?.length ?? 0;
    if (shapes) targets.push({ of: k, from: m.side > 0 ? 0 : 1 });
    if (shapes > 2) targets.push({ of: k, from: 2 });
  });
  for (const key of ['position', 'normal'] as const)
    geometry.morphAttributes[key] = targets.map(({ of, from }) => {
      const all = new Float32Array(count * 3);
      const { array: own } = made[of].mesh.geometry.morphAttributes[key]![
        from
      ] as THREE.BufferAttribute;
      all.set(own as Float32Array, made[of].first * 3);
      return new THREE.BufferAttribute(all, 3);
    });
  geometry.morphTargetsRelative = true;

  const map = atlas(models);
  const material = new THREE.MeshStandardMaterial({
    name: 'farm-young-coat',
    map,
    roughness: 0.82,
  });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'farm-young-body';
  mesh.castShadow = mesh.receiveShadow = true;
  // The whole farm: they stray no further than their mothers.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(1, 0.5, 6), 21);
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  made.forEach((m, k) => {
    // Kept, undrawn, for whoever looks for an animal's feet (`shade/moverBodies.ts`).
    m.mesh.visible = false;
    m.root.name = `creature-${YOUNG[which[k]].kind}`;
    m.root.userData.shadeSize = YOUNG[which[k]].scale;
    group.add(m.root);
  });
  group.add(mesh);
  const influences = mesh.morphTargetInfluences!;
  const list: YoungBody[] = made.map((m, k) => ({
    root: m.root,
    pose(pose, blink) {
      pose.side = m.side;
      m.lively.apply(pose);
      m.extras?.blink(blink);
      const own = m.mesh.morphTargetInfluences;
      targets.forEach(({ of, from }, n) => {
        if (of === k) influences[n] = own?.[from] ?? 0;
      });
    },
  }));
  for (const body of list) body.pose(createQuadrupedPose(), 0);
  return {
    group,
    mesh,
    bodies: list,
    dispose() {
      geometry.dispose();
      for (const g of owned) g.dispose();
      for (const b of bodies.values()) b.geometry.dispose();
      map.dispose();
      material.dispose();
      mesh.skeleton.dispose();
    },
  };
}
export type YoungHerd = ReturnType<typeof createYoungHerd>;
