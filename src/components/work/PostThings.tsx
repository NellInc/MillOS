import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EMPTY_PILES, SAMPLED_SACK, SCALE_SACK } from '../../constants/workPosts';
import { useLineSackProduct } from '../../hooks/useSackProduct';
import {
  getMillSackGeometry,
  getMillSackMaterial,
  layUprightSackPrint,
  MILL_SACK,
} from '../../utils/millSack';
import { getPackerPrintedSack } from '../machines/packerPrintedSack';
import { PACKER_SACK_LAYOUT } from '../machines/machineFinishGeometry';
import type { CommunityPerson } from '../../simulation/communityLife';
import {
  EMPTY_SACK,
  hasPost,
  heldAt,
  scaleSackLean,
  type PostCue,
  type PostThing,
} from '../workers/postJobs';
import type { WorkerMotionState } from '../workers/workerTypes';
import { EMPTY_SACK_SIZE, HELD_SHAPES, emptySack, hangSack } from './workPostGeometry';
import { WORK_PAINT } from './workMaterials';

/**
 * What the hands at a mill post hold (art entry C1), put where the hand has just
 * gone: mounted after the people, like the market's bags. Nothing here is drawn
 * from further off than a pencil can be seen.
 */
interface Resident {
  readonly person: CommunityPerson;
  readonly motion: WorkerMotionState;
}
/** Metres. */
const THINGS_SEEN = 16;
const SACK_SEEN = 30;
const LOOK = 0.7;

interface Palm {
  readonly wrist: THREE.Object3D;
  readonly first: THREE.Object3D;
  readonly second: THREE.Object3D;
}
interface Hands {
  readonly index: number;
  left?: Palm;
  right?: Palm;
}
const palmOf = (root: THREE.Object3D, side: 'L' | 'R'): Palm | undefined => {
  const wrist = root.getObjectByName(`Wrist${side}`);
  const first = root.getObjectByName(`Middle1${side}`);
  const second = root.getObjectByName(`Middle2${side}`);
  return wrist && first && second ? { wrist, first, second } : undefined;
};

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const lay = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
/** The middle of the palm's bones, where `applyFlourTest` puts it. */
function palmCentre({ wrist, first, second }: Palm, out: THREE.Vector3) {
  wrist.updateWorldMatrix(true, true);
  return out
    .setFromMatrixPosition(first.matrixWorld)
    .lerp(b.setFromMatrixPosition(second.matrixWorld), 0.5);
}
const smooth = (t: number, from: number, to: number) => {
  const s = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

type Drawn = keyof typeof HELD_SHAPES;
/** No job has more than one of a kind in hand at a time, and few people share a kind. */
const SPARE: Readonly<Record<Drawn, number>> = {
  cloth: 6,
  trier: 1,
  pencil: 1,
  brush: 1,
  pinch: 2,
};
const KINDS = Object.keys(HELD_SHAPES) as Drawn[];

export function PostThings({
  roots,
  residents,
}: {
  roots: RefObject<(THREE.Group | null)[]>;
  residents: readonly Resident[];
}) {
  const product = useLineSackProduct();
  const hands = useMemo(
    () =>
      residents.flatMap(({ person }, index): Hands[] => (hasPost(person.id) ? [{ index }] : [])),
    [residents]
  );
  const drawn = useMemo(() => {
    const make = (kind: Drawn): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(HELD_SHAPES[kind](), WORK_PAINT, SPARE[kind]);
      mesh.name = `post-${kind}`;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      mesh.visible = false;
      return mesh;
    };
    return Object.fromEntries(KINDS.map((kind) => [kind, make(kind)])) as Record<
      Drawn,
      THREE.InstancedMesh
    >;
  }, []);
  useEffect(
    () => () => {
      for (const kind of KINDS) {
        drawn[kind].geometry.dispose();
        drawn[kind].dispose();
      }
    },
    [drawn]
  );
  const flat = useMemo(() => {
    const plain = emptySack();
    const printed = layUprightSackPrint(plain, EMPTY_SACK_SIZE, product);
    plain.dispose();
    return printed;
  }, [product]);
  useEffect(() => () => flat.dispose(), [flat]);
  /** The one in hand has points of its own, moved while somebody is near enough to see. */
  const hanging = useMemo(() => flat.clone(), [flat]);
  useEffect(() => () => hanging.dispose(), [hanging]);
  const lying = useMemo(() => {
    const parts = [
      getMillSackGeometry(product, true)
        .clone()
        .rotateY(Math.PI / 2)
        .translate(0, MILL_SACK.height / 2, 0)
        .scale(SAMPLED_SACK.scale, SAMPLED_SACK.scale, SAMPLED_SACK.scale)
        .translate(SAMPLED_SACK.x, SAMPLED_SACK.y, SAMPLED_SACK.z),
      ...EMPTY_PILES.map(([x, y, z]) =>
        flat
          .clone()
          .scale(...EMPTY_SACK_SIZE)
          .rotateX(-Math.PI / 2)
          .rotateY(Math.PI)
          .translate(x, y, z)
      ),
    ].map((part) => {
      const plain = part.index ? part.toNonIndexed() : part;
      for (const name of Object.keys(plain.attributes))
        if (!['position', 'normal', 'uv'].includes(name)) plain.deleteAttribute(name);
      return plain;
    });
    const joined = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    joined.name = 'post-lying-sacks';
    return joined;
  }, [product, flat]);
  useEffect(() => () => lying.dispose(), [lying]);
  const empty = useRef<THREE.Mesh>(null);
  const weighed = useRef<THREE.Mesh>(null);
  const looked = useRef(0);

  useFrame(({ camera }, delta) => {
    looked.current -= delta;
    const looking = looked.current <= 0;
    if (looking) looked.current = LOOK;
    for (const kind of KINDS) drawn[kind].count = 0;
    if (empty.current) empty.current.visible = false;
    let lean = 0;
    for (const who of hands) {
      const root = roots.current[who.index];
      const cue = residents[who.index].motion.labTest as PostCue | undefined;
      if (!root?.visible || !cue?.job) continue;
      const away = camera.position.distanceTo(root.position);
      if (away > SACK_SEEN) continue;
      if (cue.job === 'packing') lean = scaleSackLean(cue.second) * cue.weight;
      if (looking && !who.right) {
        who.left = palmOf(root, 'L');
        who.right = palmOf(root, 'R');
      }
      const { left, right } = who;
      if (!left || !right) continue;
      heldAt(cue, (thing: PostThing, hand) => {
        if (thing === 'scaleSack') return;
        if (thing === 'emptySack') {
          if (empty.current) {
            const loose = layEmptySack(empty.current, root, left, right, cue.second);
            if (away < THINGS_SEEN)
              hangSack(hanging, flat.getAttribute('position').array, loose, sackSway(cue.second));
          }
          return;
        }
        if (away > THINGS_SEEN) return;
        const mesh = drawn[thing];
        if (mesh.count >= SPARE[thing]) return;
        const palm = hand === 'left' ? left : right;
        palmCentre(palm, place);
        palm.wrist.getWorldQuaternion(turn);
        mesh.setMatrixAt(mesh.count++, matrix.compose(place, turn, ONE));
      });
    }
    for (const kind of KINDS) {
      const mesh = drawn[kind];
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
    const sack = weighed.current;
    if (sack) {
      const [, tall] = PACKER_SACK_LAYOUT.scale;
      turn.setFromAxisAngle(Z, lean);
      a.set(0, tall / 2, 0).applyQuaternion(turn);
      sack.position.set(SCALE_SACK.x + a.x, SCALE_SACK.y + a.y, SCALE_SACK.z);
      sack.quaternion.copy(turn);
    }
  });

  return (
    <group name="post-things">
      {KINDS.map((kind) => (
        <primitive key={kind} object={drawn[kind]} />
      ))}
      <mesh
        ref={empty}
        name="post-empty-sack"
        geometry={hanging}
        material={getMillSackMaterial()}
        scale={EMPTY_SACK_SIZE}
        frustumCulled={false}
        visible={false}
        castShadow
        receiveShadow
      />
      <mesh
        name="post-lying-sacks"
        geometry={lying}
        material={getMillSackMaterial()}
        castShadow
        receiveShadow
      />
      <mesh
        ref={weighed}
        name="post-weighed-sack"
        geometry={getPackerPrintedSack(product)}
        material={getMillSackMaterial()}
        position={[SCALE_SACK.x, SCALE_SACK.y + PACKER_SACK_LAYOUT.scale[1] / 2, SCALE_SACK.z]}
        scale={PACKER_SACK_LAYOUT.scale}
        castShadow
        receiveShadow
      />
    </group>
  );
}
const matrix = new THREE.Matrix4();

/** Off one pile, hanging from both hands, and down on the other. */
function layEmptySack(
  mesh: THREE.Mesh,
  root: THREE.Object3D,
  left: Palm,
  right: Palm,
  second: number
) {
  const up =
    second < 9
      ? smooth(second, EMPTY_SACK.off, EMPTY_SACK.up)
      : 1 - smooth(second, EMPTY_SACK.down, EMPTY_SACK.laid);
  palmCentre(left, a);
  palmCentre(right, place);
  place.lerp(a, 0.5);
  // The pile's near edge, where the mouths lie.
  a.set(second < 9 ? -0.24 : 0.24, 1.322, 0.46).applyMatrix4(root.matrixWorld);
  place.lerpVectors(a, place, up);
  root.getWorldQuaternion(turn).multiply(lay.setFromAxisAngle(X, (up - 1) * (Math.PI / 2)));
  a.set(0, 0.04 * up - EMPTY_SACK_SIZE[1] / 2, 0).applyQuaternion(turn);
  mesh.position.copy(place).add(a);
  mesh.quaternion.copy(turn);
  mesh.visible = true;
  return up;
}
/** The foot of the sack comes after the hands: thrown out by each shake, then dying away. */
function sackSway(second: number) {
  if (second > 9) return 0.16 * smooth(second, 13.4, 14.6);
  const swing =
    0.13 *
    Math.sin((second - 3.1) * 5.7) *
    smooth(second, 2.6, 3.6) *
    Math.exp(-Math.max(0, second - 5.6) * 0.9);
  // The table is a hand's breadth in front of it.
  return swing > 0 ? swing * 0.3 : swing;
}
