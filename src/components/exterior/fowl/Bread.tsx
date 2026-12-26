import { useImperativeHandle, useMemo, useRef, useEffect, type Ref } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { FowlBird } from './fowlCourse';
import { FOWL_CLOCK } from './fowlClock';
import { throwBread, type Feast } from './fowlFeast';
import { FEAST_PLACE, flockOf } from './fowlFlocks';
import { fowlChance } from './fowlPose';

const CRUMBS = 16;
/** Seconds a crumb flies. */
const FLIGHT = 0.85;
/** The grain bucket and the basket on the platform, the seed box under the sign: hand height. */
const STORES: readonly (readonly [x: number, y: number, z: number, wide: number, high: number])[] =
  [
    [-163.51, 0.34, 25.31, 0.42, 0.5],
    [-163.53, 0.32, 26.77, 0.52, 0.42],
    [-167.56, 0.6, 31.03, 0.42, 0.5],
  ];
const BOX = new THREE.BoxGeometry(1, 1, 1);
const DISC = new THREE.CircleGeometry(0.95, 12).rotateX(-Math.PI / 2);
const UNSEEN = new THREE.MeshBasicMaterial();

export interface BreadHandle {
  readonly feast: Feast | null;
}

interface Throw {
  /** On the birds' clock. */
  at: number;
  readonly from: THREE.Vector3;
  feast: Feast | null;
  /** Somebody threw more while the ducks were on their way home. */
  more: boolean;
}

const _hand = new THREE.Vector3();
const _crumb = new THREE.Object3D();

/**
 * Click on the bucket, the basket or the seed box by the village's pond, or on the
 * water before the platform, and a handful of bread flies out. The ducks do the rest
 * (fowlFeast.ts). Sixteen crumbs in one draw, there only while they float.
 */
export function Bread({ birds, ref }: { birds: readonly FowlBird[]; ref?: Ref<BreadHandle> }) {
  const thrown = useRef<Throw>({
    at: -Infinity,
    from: new THREE.Vector3(),
    feast: null,
    more: false,
  });
  useImperativeHandle(ref, () => ({
    get feast() {
      return thrown.current.feast;
    },
  }));
  const crumbs = useMemo(() => {
    const mesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.026, 0),
      new THREE.MeshStandardMaterial({ color: '#e2c08a', roughness: 0.92 }),
      CRUMBS
    );
    mesh.name = 'pond-bread';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.userData.noStaticBatch = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return mesh;
  }, []);
  useEffect(
    () => () => {
      crumbs.geometry.dispose();
      crumbs.material.dispose();
      crumbs.dispose();
    },
    [crumbs]
  );
  const level = useMemo(() => flockOf('village').level, []);

  const toss = (event: ThreeEvent<MouseEvent>, store?: readonly number[]) => {
    event.stopPropagation();
    if (FOWL_CLOCK.still) return;
    const now = FOWL_CLOCK.seconds,
      { current } = thrown;
    if (store) current.from.set(store[0], store[1] + 0.75, store[2]);
    else {
      // From the hand of whoever looks, when they stand by the pond.
      current.from.copy(event.camera.position);
      current.from.y -= 0.35;
      _hand.set(FEAST_PLACE.x, current.from.y, FEAST_PLACE.z).sub(current.from);
      const far = _hand.length();
      if (far > 5) current.from.addScaledVector(_hand, 1 - 5 / far);
      current.from.y = Math.min(current.from.y, level + 1.8);
    }
    current.at = now;
    const { feast } = current;
    if (!feast || now >= feast.over) current.feast = throwBread(birds, FEAST_PLACE, now);
    else current.more = true;
  };

  useFrame(() => {
    const { current } = thrown;
    if (!current.feast) return;
    const now = FOWL_CLOCK.seconds;
    if (now >= current.feast.over || now < current.feast.at) {
      // More was thrown meanwhile, and it still floats there: they come again.
      const again = current.more && now - current.at < 60;
      current.more = false;
      current.feast = again ? throwBread(birds, FEAST_PLACE, now) : null;
      if (again) current.at = now - FLIGHT * 2;
    }
    const { feast } = current;
    const since = now - current.at;
    crumbs.visible = !!feast && since < 60;
    if (!feast || !crumbs.visible) return;
    const eaten = Math.max(feast.eaten - current.at, 12);
    for (let i = 0; i < CRUMBS; i++) {
      const c = (n: number) => fowlChance(i + 3, n);
      const late = since - 0.22 * c(1);
      const f = Math.min(1, Math.max(0, late / FLIGHT));
      const way = c(2) * Math.PI * 2,
        out = 0.34 * Math.sqrt(c(3));
      const x = FEAST_PLACE.x + Math.sin(way) * out + 0.02 * Math.sin(since * 0.7 + i),
        z = FEAST_PLACE.z + Math.cos(way) * out + 0.02 * Math.cos(since * 0.6 + i * 2);
      const { from } = current;
      _crumb.position.set(
        from.x + (x - from.x) * f,
        from.y + (level + 0.004 - from.y) * f + 1.5 * f * (1 - f) * (0.7 + 0.6 * c(4)),
        from.z + (z - from.z) * f
      );
      if (f >= 1) _crumb.position.y += 0.004 * Math.sin(since * 2.1 + i);
      // One after another is snapped up while they eat.
      const gone = 6 + (eaten - 6) * c(5);
      const size =
        (0.6 + 0.8 * c(6)) * (late < 0 ? 0 : 1) * Math.max(0, Math.min(1, (gone - since) * 6));
      _crumb.scale.set(size, size * 0.6, size * 0.85);
      _crumb.rotation.set(late * 5 * (1 - f) + c(7), c(8) * 6, 0);
      _crumb.updateMatrix();
      crumbs.setMatrixAt(i, _crumb.matrix);
    }
    crumbs.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={crumbs} dispose={null} />
      {STORES.map((store) => (
        <mesh
          key={store[0] + store[2]}
          name="pond-bread-store"
          visible={false}
          position={[store[0], store[1], store[2]]}
          scale={[store[3], store[4], store[3]]}
          geometry={BOX}
          material={UNSEEN}
          onClick={(event) => toss(event, store)}
          dispose={null}
        />
      ))}
      <mesh
        visible={false}
        position={[FEAST_PLACE.x, level + 0.01, FEAST_PLACE.z]}
        geometry={DISC}
        material={UNSEEN}
        onClick={(event) => toss(event)}
        dispose={null}
      />
    </>
  );
}
