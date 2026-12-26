/**
 * Six sparrows at the fountain of the square (art entry G9): where the old single bird sat.
 * Their round is `sparrowDay.ts`; here it answers to whoever runs up, to a click, to rain
 * and to dusk, and is drawn. Two draws for the birds, and near by one each for the drops
 * they throw and the rings they make.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { playCritterSound } from '../../utils/critterAudio';
import { chance } from '../birds/birdAir';
import { smooth } from '../riverLife/dayPlan';
import { createSparrowGeometry, SPARROW_MORPHS } from './sparrowBody';
import {
  BASIN,
  COCKS,
  HIDDEN,
  LEAVES,
  RETURNS,
  ROUND,
  roundAt,
  sparrowAt,
  sparrowPose,
  SPARROWS,
} from './sparrowDay';
import { createWingClock, sparrowsOut, stepWingClock } from './wingTime';

const SEEN = 34,
  SHADOWS = 14,
  WET = 11;
/** Somebody running comes this near before they go, and somebody walking softly this near. */
const FLEES = { run: 3.4, creep: 1.95, fast: 2.6 } as const;
const DROPS = 9,
  RINGS = 2;
const ROW = SPARROW_MORPHS.length + 1;

const place = new THREE.Object3D();
place.rotation.order = 'YXZ';
const eye = new THREE.Vector3(),
  before = new THREE.Vector3(Number.NaN, 0, 0),
  tint = new THREE.Color(),
  hit = new THREE.Vector3(),
  ball = new THREE.Sphere();

const moving = (mesh: THREE.InstancedMesh, name: string): THREE.InstancedMesh => {
  mesh.name = name;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.userData.dynamic = mesh.userData.noStaticBatch = true;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, BASIN.water, 0), 2.2);
  mesh.visible = false;
  return mesh;
};

/** A soft ring of light, bright on the side of the sky, and no truer a circle than a bird makes. */
function ringTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      const a = Math.atan2(y + 0.5 - n / 2, x + 0.5 - n / 2);
      const lie = 0.035 * Math.sin(a * 2 + 0.6) + 0.03 * Math.sin(a * 3 + 2.1);
      const seen = 0.52 + 0.3 * Math.sin(a + 0.8) + 0.18 * Math.sin(a * 3 - 1.1);
      const wave =
        seen *
        (Math.exp(-(((r - 0.82 - lie) / 0.075) ** 2)) +
          0.45 * Math.exp(-(((r - 0.57 + lie) / 0.065) ** 2)));
      data.fill(Math.round(255 * Math.min(1, wave)), (y * n + x) * 4, (y * n + x) * 4 + 4);
    }
  const texture = new THREE.DataTexture(data, n, n);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function createFlock() {
  const root = new THREE.Group();
  root.name = 'fountain-sparrows';
  root.userData.noStaticBatch = true;
  const plumage = new THREE.MeshStandardMaterial({
    name: 'sparrow-plumage',
    vertexColors: true,
    roughness: 0.85,
    envMapIntensity: 0.9,
  });
  const poses = Array.from({ length: SPARROWS }, sparrowPose);
  const sexes = (['cock', 'hen'] as const).map((sex, group) => {
    const first = group * COCKS,
      size = group ? SPARROWS - COCKS : COCKS;
    const mesh = moving(
      new THREE.InstancedMesh(createSparrowGeometry(sex), plumage, size),
      `fountain-sparrow-${sex}s`
    );
    const weights = new Float32Array(ROW * size);
    mesh.morphTexture = new THREE.DataTexture(weights, ROW, size, THREE.RedFormat, THREE.FloatType);
    mesh.receiveShadow = true;
    for (let i = 0; i < size; i++) {
      const shade = 0.9 + 0.22 * chance(i + first, 96);
      mesh.setColorAt(i, tint.setRGB(shade, shade * 0.99, shade * 0.97));
    }
    const drawn: number[] = [];
    // A sparrow is small: a ball round it is easier to click than its feathers.
    mesh.raycast = (ray, hits) => {
      if (!mesh.visible) return;
      drawn.forEach((who, instanceId) => {
        ball.center.set(poses[who].x, poses[who].y + 0.05, poses[who].z);
        ball.radius = 0.11;
        const point = ray.ray.intersectSphere(ball.applyMatrix4(mesh.matrixWorld), hit)?.clone();
        if (point)
          hits.push({
            distance: ray.ray.origin.distanceTo(point),
            point,
            object: mesh,
            instanceId,
          });
      });
    };
    return { mesh, first, size, weights, drawn };
  });
  const drops = moving(
    new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        name: 'sparrow-drops',
        color: '#dfeef2',
        roughness: 0.08,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
      SPARROWS * DROPS
    ),
    'fountain-sparrow-drops'
  );
  const rings = moving(
    new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      // Lit, and added to the water: a ring is a glint of the light there is.
      new THREE.MeshStandardMaterial({
        name: 'sparrow-rings',
        map: ringTexture(),
        roughness: 0.4,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      SPARROWS * RINGS
    ),
    'fountain-sparrow-rings'
  );
  rings.setColorAt(0, tint.setScalar(1));
  drops.raycast = rings.raycast = () => {};
  drops.renderOrder = rings.renderOrder = 2;
  root.add(...sexes.map(({ mesh }) => mesh), drops, rings);
  return {
    root,
    poses,
    sexes,
    drops,
    rings,
    clock: createWingClock(),
    round: 0,
    phase: HIDDEN,
    /** Put up before their time: where each was. */
    fled: false,
    from: Array.from({ length: SPARROWS }, sparrowPose),
    dispose() {
      sexes.forEach(({ mesh }) => {
        mesh.geometry.dispose();
        mesh.dispose();
      });
      plumage.dispose();
      for (const mesh of [drops, rings]) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        material.map?.dispose();
        material.dispose();
        mesh.geometry.dispose();
        mesh.dispose();
      }
    },
  };
}
type Flock = ReturnType<typeof createFlock>;

/** All of them up at once, from wherever each is. */
function putUp(flock: Flock): void {
  if (flock.phase >= LEAVES) return;
  flock.poses.forEach((pose, i) => Object.assign(flock.from[i], pose));
  flock.fled = true;
  flock.phase = LEAVES;
}

function follow(flock: Flock, out: boolean, scared: boolean): void {
  const { clock } = flock;
  if (clock.leapt) {
    Object.assign(flock, roundAt(clock.seconds));
    flock.fled = false;
    if (!out) flock.phase = HIDDEN;
    return;
  }
  flock.phase += clock.step;
  if (flock.phase < LEAVES) {
    if (!out || scared) putUp(flock);
  } else if (flock.phase >= HIDDEN && flock.phase < RETURNS + clock.step) {
    flock.fled = false;
    // They stay in the hedge while it rains, all night, and while somebody stands there.
    if (!out || scared) flock.phase = Math.min(flock.phase, (HIDDEN + RETURNS) / 2);
  }
  if (flock.phase >= ROUND) {
    flock.phase -= ROUND;
    flock.round++;
  }
}

function drawBirds(flock: Flock, near: number): void {
  for (const { mesh, first, size, weights, drawn } of flock.sexes) {
    drawn.length = 0;
    for (let i = first; i < first + size; i++) {
      const pose = flock.poses[i];
      if (!pose.shown) continue;
      const at = drawn.length;
      place.position.set(pose.x, pose.y, pose.z);
      place.rotation.set(-pose.pitch, pose.yaw, -pose.roll);
      place.scale.setScalar(0.96 + 0.08 * chance(i, 97));
      place.updateMatrix();
      mesh.setMatrixAt(at, place.matrix);
      weights[at * ROW] = 1;
      for (let k = 0; k < SPARROW_MORPHS.length; k++)
        weights[at * ROW + k + 1] = pose[SPARROW_MORPHS[k]];
      drawn.push(i);
    }
    mesh.count = drawn.length;
    mesh.visible = drawn.length > 0;
    mesh.castShadow = near < SHADOWS;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.morphTexture!.needsUpdate = true;
    // In the air they are far from the basin.
    mesh.boundingSphere!.radius = flock.phase < LEAVES ? 2.2 : 12;
  }
}

function drawWater(flock: Flock, seconds: number, near: number): void {
  const { drops, rings, poses } = flock;
  let n = 0,
    m = 0;
  if (near < WET)
    for (let i = 0; i < SPARROWS; i++) {
      const { bathes, x, y, z, stand, shown } = poses[i];
      if (!shown || !stand || bathes < 0.08) continue;
      const wades = y < BASIN.water;
      for (let k = 0; k < DROPS * bathes; k++) {
        const life = 0.26 + 0.2 * chance(i * 20 + k, 63);
        const turn = seconds / life + chance(i * 20 + k, 64);
        const age = (turn - Math.floor(turn)) * life;
        const s = Math.floor(turn) * 17 + i * 90 + k;
        const way = chance(s, 65) * Math.PI * 2,
          up = 0.65 + 1.15 * chance(s, 66),
          out = 0.2 + 0.75 * chance(s, 67);
        const h = 0.05 + up * age - 4.9 * age * age;
        if (h < 0) continue;
        const far = 0.035 + out * age;
        place.position.set(x + Math.sin(way) * far, y + h, z + Math.cos(way) * far);
        const speed = up - 9.8 * age;
        place.rotation.set(Math.atan2(out, speed), way, 0);
        const size = 0.0011 + 0.0017 * chance(s, 68) ** 2;
        place.scale.set(size, size * (1 + 1.4 * Math.hypot(speed, out)), size);
        place.updateMatrix();
        drops.setMatrixAt(n++, place.matrix);
      }
      if (!wades) continue;
      for (let k = 0; k < RINGS; k++) {
        const turn = seconds / 1.05 + k / RINGS + chance(i, 69);
        const u = turn - Math.floor(turn);
        const wide = 0.055 + 0.25 * u;
        place.position.set(x, BASIN.water + 0.009 + 0.0004 * (i * RINGS + k), z);
        // Each lies its own way round, and none is quite a circle.
        place.rotation.set(0, i * 1.9 + k * 2.4, 0);
        place.scale.set(wide * (0.9 + 0.2 * chance(i * 7 + k, 98)), 1, wide);
        place.updateMatrix();
        rings.setMatrixAt(m, place.matrix);
        rings.setColorAt(m++, tint.setScalar(0.14 * bathes * smooth(u, 0, 0.12) * (1 - u) ** 1.4));
      }
    }
  drops.count = n;
  rings.count = m;
  drops.visible = n > 0;
  rings.visible = m > 0;
  if (n) drops.instanceMatrix.needsUpdate = true;
  if (m) rings.instanceMatrix.needsUpdate = rings.instanceColor!.needsUpdate = true;
}

/** `ground` is the paving in the basin's own metres: over 0 where the basin is sunk. */
export function FountainSparrows({ ground = 0 }: { ground?: number }) {
  const flock = useMemo(createFlock, []);
  useEffect(() => () => flock.dispose(), [flock]);
  const still = useReducedMotion();

  useFrame(({ camera }, delta) => {
    const now = useGameSimulationStore.getState();
    const { clock, root, poses } = flock;
    stepWingClock(clock, now, delta);
    eye.setFromMatrixPosition(camera.matrixWorld);
    root.worldToLocal(eye);
    const near = Math.hypot(eye.x, eye.y - BASIN.rim, eye.z);
    const speed = delta > 0 ? eye.distanceTo(before) / delta : 0;
    before.copy(eye);
    const flat = Math.hypot(eye.x, eye.z);
    // Only somebody on foot: a camera flying over frightens nobody, nor does one that is set down.
    const scared =
      eye.y - ground < 2.6 &&
      speed < 12 &&
      (flat < FLEES.creep ? speed > 0.4 : flat < FLEES.run && speed > FLEES.fast);
    const out = sparrowsOut(now.gameTime, now.weather);
    follow(flock, out, scared && !still);
    root.visible = near < SEEN;
    if (!root.visible) return;
    for (let i = 0; i < SPARROWS; i++) {
      if (still) {
        // They sit on the rim, and nothing moves.
        sparrowAt(i, 0, 1, ground, poses[i]);
        poses[i].shown = out;
      } else
        sparrowAt(
          i,
          flock.round,
          flock.phase,
          ground,
          poses[i],
          flock.fled ? flock.from : undefined
        );
    }
    drawBirds(flock, near);
    drawWater(flock, clock.seconds, near);
  });

  const onClick = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation();
      playCritterSound('bird');
      putUp(flock);
    },
    [flock]
  );
  const over = useRef(false);
  const point = useCallback((on: boolean) => {
    if (over.current === on) return;
    over.current = on;
    document.body.style.cursor = on ? 'pointer' : 'auto';
  }, []);
  // Only a sparrow that set the cursor puts it back.
  useEffect(() => () => point(false), [point]);
  return (
    <primitive
      object={flock.root}
      dispose={null}
      onClick={onClick}
      onPointerOver={() => point(true)}
      onPointerOut={() => point(false)}
    />
  );
}
