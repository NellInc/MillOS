/**
 * THE WATER IN THE TRUCK WASH (art entry D8): drops from the arches' jets, off
 * the brushes and off the lorry's sills, and the soft mist round them.
 *
 * Every drop is placed from the wash's own clock and its number alone, so a held
 * or pinned moment redraws the same water. Nothing here allocates per frame.
 */
import * as THREE from 'three';
import { TRUCK_WASH } from '../../constants/truckWashLayout';
import { LORRY } from './millLorryBody';
import { washNozzles } from './truckWashBody';
import { SIDE_BRUSH, TOP_BRUSH, type WashRound } from './truckWashMotion';

const W = TRUCK_WASH;
const GRAVITY = 9.81;

const scatter = (n: number): number => {
  let h = Math.imul(n ^ 0x5bd1e995, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x9e3779b1);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
};

const JETS = [...washNozzles(W.preRinseZ), ...washNozzles(W.rinseZ)];
const PER_JET = 6;
const JET_DROPS = JETS.length * PER_JET;
const FLUNG = 96;
const DRIPS = 40;
const JET_LIFE = 0.62;
const FLUNG_LIFE = 0.55;
const DRIP_LIFE = 0.42;

/** A drop drawn out along the way it falls. */
export const WASH_DROPS = {
  count: JET_DROPS + FLUNG + DRIPS,
  shape: new THREE.OctahedronGeometry(1, 0).scale(0.0075, 0.085, 0.0075),
} as const;

/** A soft round puff: white, its edge clear. */
const puff = (() => {
  const steps = 18;
  const rings = [
    [0, 1],
    [0.35, 0.78],
    [0.7, 0.28],
    [1, 0],
  ] as const;
  const positions: number[] = [];
  const rgba: number[] = [];
  const index: number[] = [];
  rings.forEach(([r, alpha]) => {
    for (let i = 0; i < steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      positions.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      rgba.push(1, 1, 1, alpha);
    }
  });
  for (let ring = 0; ring + 1 < rings.length; ring += 1)
    for (let i = 0; i < steps; i += 1) {
      const a = ring * steps + i;
      const b = ring * steps + ((i + 1) % steps);
      index.push(a, a + steps, b, b, a + steps, b + steps);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
})();
export const WASH_MIST = { count: 16, shape: puff } as const;

const at = new THREE.Vector3();
const going = new THREE.Vector3();
const size = new THREE.Vector3();
const turn = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

const put = (mesh: THREE.InstancedMesh, i: number, scale: number) => {
  if (scale > 0) turn.setFromUnitVectors(UP, going.normalize());
  matrix.compose(at, turn, size.setScalar(Math.max(scale, 0)));
  mesh.setMatrixAt(i, matrix);
};

/** Whether the lorry's body is at `z` in the lane now. */
const alongside = (round: WashRound, z: number) =>
  Math.abs(z - round.lorryZ) < LORRY.halfLength - 0.05;

export function poseDrops(mesh: THREE.InstancedMesh, seconds: number, round: WashRound): void {
  let i = 0;
  // Jets: out of the nozzle, on to the lorry's side or roof, and down it.
  JETS.forEach((jet, j) => {
    const flow = jet.at[2] < 0 ? round.preRinse : round.rinse;
    for (let k = 0; k < PER_JET; k += 1, i += 1) {
      const seed = j * 64 + k;
      const age = ((seconds / JET_LIFE + k / PER_JET + scatter(seed) * 0.4) % 1) * JET_LIFE;
      if (flow <= scatter(seed + 9001)) {
        put(mesh, i, 0);
        continue;
      }
      const speed = 5.2 + scatter(seed + 77) * 1.2;
      const vx = jet.aim[0] * speed + (scatter(seed + 13) - 0.5) * 0.9;
      const vy = jet.aim[1] * speed + (scatter(seed + 29) - 0.5) * 0.9;
      const vz = jet.aim[2] * speed + (scatter(seed + 41) - 0.5) * 1.1;
      at.set(
        jet.at[0] + vx * age,
        jet.at[1] + vy * age - 0.5 * GRAVITY * age * age,
        jet.at[2] + vz * age
      );
      going.set(vx, vy - GRAVITY * age, vz);
      const side = Math.sign(jet.at[0]) || 1;
      const wall = LORRY.halfWidth + 0.015;
      const hits = alongside(round, at.z);
      if (Math.abs(jet.aim[0]) > 0.5) {
        if (hits && at.x * side < wall) {
          const since = (wall - at.x * side) / Math.max(0.5, Math.abs(vx));
          at.x = side * (wall + 0.5 * since * scatter(seed + 57));
          at.y -= 2.2 * since;
          going.set(side * 0.3, -1, 0);
        } else if (!hits && at.x * side < -wall) at.y = -1;
      } else if (hits && at.y < LORRY.height + 0.01) {
        const since = (LORRY.height - at.y) / 6;
        at.y = LORRY.height + 0.01 + Math.max(0, 1.4 * since - 6 * since * since);
        at.x += (scatter(seed + 71) - 0.5) * 2.4 * since;
        going.set(at.x, 0.4, 0.2);
      }
      put(mesh, i, at.y > 0.02 ? 0.7 + scatter(seed + 3) * 0.6 : 0);
    }
  });
  // Flung off the brushes, tangent to the way they turn.
  for (let k = 0; k < FLUNG; k += 1, i += 1) {
    const seed = 4096 + k;
    const life = (seconds / FLUNG_LIFE + scatter(seed)) % 1;
    const age = life * FLUNG_LIFE;
    if (round.wash <= scatter(seed + 500)) {
      put(mesh, i, 0);
      continue;
    }
    const angle = scatter(seed + 11) * Math.PI * 2;
    const speed = 1.8 + scatter(seed + 23) * 1.4;
    if (k % 3 === 2) {
      const r = TOP_BRUSH.radius;
      const up = Math.cos(angle);
      const out = Math.sin(angle);
      at.set(
        (scatter(seed + 31) - 0.5) * TOP_BRUSH.length,
        round.topY + up * r,
        W.topBrushZ + out * r
      );
      going.set((scatter(seed + 37) - 0.5) * 0.8, -out * speed, up * speed);
    } else {
      const s = k % 3 === 0 ? -1 : 1;
      const r = SIDE_BRUSH.radius;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      at.set(
        s * round.sideX + x * r,
        SIDE_BRUSH.baseY + scatter(seed + 43) * SIDE_BRUSH.length,
        W.sideBrushZ + z * r
      );
      going.set(-z * speed * s, (scatter(seed + 47) - 0.4) * 0.9, x * speed * s);
    }
    at.addScaledVector(going, age);
    at.y -= 0.5 * GRAVITY * age * age;
    going.y -= GRAVITY * age;
    put(mesh, i, at.y > 0.02 ? 0.55 + scatter(seed + 5) * 0.5 : 0);
  }
  // Off the sills, all the way home.
  for (let k = 0; k < DRIPS; k += 1, i += 1) {
    const seed = 8192 + k;
    // Each place lets go every so often, not in step with its neighbours.
    const beat = seconds / (DRIP_LIFE * (2 + scatter(seed) * 3)) + scatter(seed + 1);
    const age = (beat % 1) * DRIP_LIFE * (2 + scatter(seed) * 3);
    if (round.drip <= scatter(seed + 700) || age > DRIP_LIFE) {
      put(mesh, i, 0);
      continue;
    }
    const s = k % 2 ? 1 : -1;
    at.set(
      s * (LORRY.halfWidth - 0.02),
      0.95 - 0.5 * GRAVITY * age * age,
      round.lorryZ - 3.3 + scatter(seed + 17) * 4.7
    );
    going.set(0, -1, 0);
    put(mesh, i, at.y > 0.01 ? 0.6 : 0);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/** Slow puffs that rise off the brushes and arches and thin away. */
export function poseMist(
  mesh: THREE.InstancedMesh,
  seconds: number,
  round: WashRound,
  camera: THREE.Camera
): void {
  const flows = [round.preRinse, round.wash, round.wash, round.rinse];
  const places = [W.preRinseZ, W.sideBrushZ, W.topBrushZ, W.rinseZ];
  for (let k = 0; k < WASH_MIST.count; k += 1) {
    const source = k % 4;
    const life = (seconds / 2.6 + scatter(k + 60)) % 1;
    const s = k % 8 < 4 ? -1 : 1;
    at.set(
      s * (1.25 + 0.35 * scatter(k + 90) + 0.25 * life),
      0.5 + 2.6 * scatter(k + 120) + 0.7 * life,
      places[source] + (scatter(k + 150) - 0.5) * 1.2
    );
    const swell = Math.sin(Math.PI * life) * flows[source];
    matrix.compose(at, camera.quaternion, size.setScalar(0.001 + (0.35 + 0.55 * life) * swell));
    mesh.setMatrixAt(k, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}
