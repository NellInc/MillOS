import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createFlock, dogCycle, type FlockDog } from '../../simulation/sheepFlock';
import { makingCollie, NEAR_CUT } from './collieBody';
import { dogPose } from './collieMotion';
import { BONE, COLLIE_BONES, collieBones, colliePose, solveCollie } from './collieRig';
import { createFoldFloor, createFoldGeometry, createFoldLamplight } from './foldCraft';

const PAWS = ['pawL', 'pawR', 'toeL', 'toeR'] as const;
const pose = colliePose();
const bones = collieBones();
const dog = (over: Partial<FlockDog>): FlockDog => ({ ...createFlock().dog, lie: 0, ...over });
const at = new THREE.Vector3();

describe('the collie', () => {
  it.each([
    ['walking', 0.9, 0],
    ['creeping', 0.5, 1],
    ['trotting', 2.4, 0],
    ['galloping', 5.2, 0],
  ])('keeps each foot where it was set down, %s', (_name, speed, creep) => {
    const cycle = dogCycle(speed);
    const N = 64;
    for (const paw of PAWS) {
      // Where the foot is over the ground as the body goes on, and how high.
      const track = Array.from({ length: N }, (_, k) => {
        solveCollie(dogPose(dog({ speed, creep, phase: (k / N) * Math.PI * 2 }), 0, pose), bones);
        at.setFromMatrixPosition(bones[BONE[paw]]);
        return { y: at.y, z: at.z + (k / N) * cycle };
      });
      const low = Math.min(...track.map((t) => t.y));
      let down = 0,
        slip = 0;
      for (let k = 0; k < N; k++) {
        const [a, b] = [track[k], track[(k + 1) % N]];
        if (a.y > low + 0.0002 || b.y > low + 0.0002) continue;
        down += 1;
        slip = Math.max(slip, Math.abs(b.z + (k === N - 1 ? cycle : 0) - a.z));
      }
      expect(down, paw).toBeGreaterThan(N * 0.1);
      expect(slip, paw).toBeLessThan(0.002);
    }
  });

  it('hangs together: every corner of the body is held by bones it has, standing on the ground', () => {
    const making = makingCollie(NEAR_CUT);
    let step = making.next();
    while (!step.done) step = making.next();
    const body = step.value;
    body.computeBoundingBox();
    const box = body.boundingBox!;
    expect(box.min.y).toBeGreaterThan(-0.02);
    expect(box.max.y).toBeGreaterThan(0.7);
    expect(box.max.y).toBeLessThan(0.95);
    const { position, skinIndex, skinWeight } = body.attributes;
    for (let i = 0; i < position.count; i++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(i, k);
        sum += weight;
        if (weight > 0) expect(skinIndex.getComponent(i, k)).toBeLessThan(COLLIE_BONES.length);
      }
      expect(sum).toBeCloseTo(1, 2);
    }
    expect(body.index!.count / 3).toBeLessThan(12_000);
  });
});

it("the field's own craft is one plain draw, and only its lantern side is lit at night", () => {
  const craft = createFoldGeometry();
  expect(craft.index!.count).toBeLessThanOrEqual(24_000);
  for (const value of craft.attributes.position.array) expect(Number.isFinite(value)).toBe(true);
  const lit = createFoldLamplight(craft, createFoldFloor());
  const corners = (g: THREE.BufferGeometry) => g.index?.count ?? g.attributes.position.count;
  expect(corners(lit)).toBeGreaterThan(0);
  expect(corners(lit)).toBeLessThan(corners(craft));
});
