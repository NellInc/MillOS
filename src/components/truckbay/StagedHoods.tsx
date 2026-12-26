import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { millCourseY } from '../../utils/millSack';
import { artOn } from '../../runtime/artSwitches';
import { shownWeather } from '../../simulation/liveSky';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { FILM_FOOT, FILM_TOP, getClingFilmMaterial } from '../props/clingFilm';
import { isWet } from '../wetDay/wetDayPlan';
import {
  stagedPalletPosition,
  STAGING_LAYOUT,
  STAGING_PALLET_CAPACITY,
} from './palletStagingLayout';
import { stagedPalletSettle } from './stagedSettle';
import { stackSheetMaterial, stackTarpaulin } from './stackTarpaulin';
import { stagedWraps, stretchWrapMaterial } from './stretchWrap';

/** Half width and depth of the hood at its foot and at its shoulder, on the unit pallet. */
const FOOT = [0.505, 0.452] as const;
const SHOULDER = [0.47, 0.425] as const;

/**
 * A bag of clear film drawn down over a loaded pallet, in the unit pallet's frame: a flat
 * top that sags between the sacks, a soft shoulder, sides that hang in folds, and a second
 * skin just inside where the bag is gathered. 176 triangles.
 */
export function stagedHood(): THREE.BufferGeometry {
  const around = 22;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const point = (i: number, down: number, inside: number) => {
    const a = (i / around) * Math.PI * 2;
    // A rounded oblong: a circle pushed out towards its corners.
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const square = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.86;
    const fold = 1 + 0.022 * down * Math.sin(i * 2.4) + 0.012 * Math.sin(i * 1.3 + down * 4);
    const wide = SHOULDER[0] + (FOOT[0] - SHOULDER[0]) * down;
    const deep = SHOULDER[1] + (FOOT[1] - SHOULDER[1]) * down;
    return [c * square * fold * (wide - inside), s * square * fold * (deep - inside)] as const;
  };
  const ring = (y: number, down: number, inside: number, v: number) => {
    const start = position.length / 3;
    for (let i = 0; i <= around; i++) {
      const [x, z] = point(i % around, down, inside);
      const hem = down === 1 ? 0.018 * Math.sin((i % around) * 1.9) : 0;
      position.push(x, y + hem, z);
      uv.push((i / around) * 4.6, v);
    }
    return start;
  };
  const join = (upper: number, lower: number) => {
    for (let i = 0; i < around; i++) {
      index.push(upper + i, upper + i + 1, lower + i);
      index.push(upper + i + 1, lower + i + 1, lower + i);
    }
  };
  const top = FILM_TOP + 0.012;
  for (const inside of [0, 0.014]) {
    const foot = FILM_FOOT + 0.02 + inside * 3;
    const rings = [
      ring(top - inside, 0, 0.045 + inside, 2.02),
      ring(top - 0.04, 0.02, inside, 1.92),
      ring(foot, 1, inside, 0),
    ];
    join(rings[0], rings[1]);
    join(rings[1], rings[2]);
    if (inside) continue;
    // The top: a fan with a low middle, where water stands.
    const middle = position.length / 3;
    position.push(0.03, top - 0.03, -0.02);
    uv.push(0.5, 2.6);
    const lid = position.length / 3;
    for (let i = 0; i <= around; i++) {
      const [x, z] = point(i % around, 0, 0.045);
      position.push(x, top, z);
      uv.push(0.5 + x * 1.5, 2.6 + z * 1.5);
    }
    for (let i = 0; i < around; i++) index.push(middle, lid + i + 1, lid + i);
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.name = 'staged-hood';
  return g;
}

let hood: THREE.BufferGeometry | null = null;
let sheet: THREE.BufferGeometry | null = null;
const at = new THREE.Object3D();
/** Metres: nearer than this nobody sees a stack change its cover while they look at it. */
const NEAR = 24;
const frustum = new THREE.Frustum();
const view = new THREE.Matrix4();
const round = new THREE.Sphere();

/**
 * One hood over each loaded pallet in the dispatch box, as high as its load: one draw. With
 * endYard the hoods are the green sheets of a wet day, and on a dry one the loads wear
 * `stretchWrap.ts` instead, one draw as well.
 */
export function StagedHoods({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const film = useRef<THREE.Mesh>(null);
  const pallets = Math.ceil(count / STAGING_LAYOUT.bagsPerPallet);
  // ART endYard: `stagedHood` and its film go when endYard is on for good.
  const wraps = useMemo(() => (artOn('endYard') ? stagedWraps(count) : null), [count]);
  useEffect(() => () => wraps?.dispose(), [wraps]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const { bagsPerPallet, scale } = STAGING_LAYOUT;
    for (let i = 0; i < pallets; i++) {
      const [x, y, z] = stagedPalletPosition(i);
      const { turn, dx, dz } = stagedPalletSettle(i);
      const courses = Math.ceil(Math.min(bagsPerPallet, count - i * bagsPerPallet) / 2);
      at.position.set(x + dx, y, z + dz);
      // endYard: every other sheet the other way round, so that no two hang alike.
      at.rotation.set(0, turn + (i % 2 && wraps ? Math.PI : 0), 0);
      at.scale.set(scale, (scale * (millCourseY(courses - 1) + 0.105)) / FILM_TOP, scale);
      at.updateMatrix();
      mesh.setMatrixAt(i, at.matrix);
    }
    mesh.count = pallets;
    mesh.visible = pallets > 0 && !(wraps && film.current?.visible);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [count, pallets, wraps]);
  const known = useRef(false);
  // endYard: in the rain the same stacks wear green sheets instead of clear film.
  useFrame(({ camera }) => {
    const mesh = ref.current;
    const clear = film.current;
    if (!mesh || !clear) return;
    const game = useGameSimulationStore.getState();
    const wet = isWet(shownWeather(game.weather));
    if (known.current && wet !== clear.visible) return;
    if (known.current && game.gameSpeed > 0 && !game.timeOfDayHeld && mesh.boundingSphere) {
      round.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld);
      if (camera.position.distanceTo(round.center) < NEAR) {
        view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        if (frustum.setFromProjectionMatrix(view).intersectsSphere(round)) return;
      }
    }
    known.current = true;
    clear.visible = !wet;
    mesh.visible = wet && mesh.count > 0;
  });
  return (
    <>
      <instancedMesh
        ref={ref}
        name="staged-hoods"
        args={[
          wraps ? (sheet ??= stackTarpaulin(0.6)) : (hood ??= stagedHood()),
          wraps ? stackSheetMaterial() : getClingFilmMaterial(),
          STAGING_PALLET_CAPACITY,
        ]}
        receiveShadow={!!wraps}
        renderOrder={RENDER_ORDER.vehicleGlass}
        dispose={null}
      />
      {wraps && (
        <mesh
          ref={film}
          name="staged-wraps"
          geometry={wraps}
          material={stretchWrapMaterial()}
          receiveShadow
          renderOrder={RENDER_ORDER.vehicleGlass}
          userData={{ noStaticBatch: true }}
          dispose={null}
        />
      )}
    </>
  );
}
