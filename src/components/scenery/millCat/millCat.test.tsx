import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  actAt,
  millCatDay,
  SECONDS_PER_HOUR,
  type CatPlace,
} from '../../../simulation/millCatRound';
import { trailMetres, trailPaw, type PawPlace } from '../../../simulation/millCatTrail';
import { CLOSE_CUT, FAR_CUT } from './catBody';
import { GINGER, TABBY } from './catCoat';
import { lifeOf, livePose } from './catLife';
import { roundPose, trailPose } from './catMotion';
import { catGeometry, faceGeometry } from './catParts';
import { CAT_POSES } from './catPoses';
import { BONE, CAT_BONES, JOINT, P, REST_POSE, catBones, catPose, solveCat } from './catRig';

const standing = CAT_BONES.map((name) => new THREE.Matrix4().makeTranslation(...JOINT[name]));
const day = millCatDay();
const place: CatPlace = { x: 0, y: 0, z: 0, heading: 0 };
const pose = catPose();
const bones = catBones();
const v = new THREE.Vector3();
const PAW_BONES = ['pawL', 'pawR', 'toeL', 'toeR'] as const;
/** The ball of a paw, which stays put while its heel lifts, in the world. */
const ball = (paw: number) => {
  v.set(0, paw < 2 ? -0.04 : -0.012, paw < 2 ? 0.034 : 0.02).applyMatrix4(
    bones[BONE[PAW_BONES[paw]]]
  );
  const [sin, cos] = [Math.sin(place.heading), Math.cos(place.heading)];
  return [place.x + v.x * cos + v.z * sin, place.y + v.y, place.z - v.x * sin + v.z * cos];
};
const gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('the cat’s bones', () => {
  it('stand where they were modelled when it stands', () => {
    solveCat(REST_POSE, bones);
    CAT_BONES.forEach((name) => {
      if (name.startsWith('tail')) return;
      v.setFromMatrixPosition(bones[BONE[name]]);
      expect(v.distanceTo(new THREE.Vector3(...JOINT[name])), name).toBeLessThan(0.004);
    });
  });

  it('keep every pose above the ground, tail and all', () => {
    for (const [name, held] of Object.entries(CAT_POSES)) {
      solveCat(held, bones);
      for (const bone of CAT_BONES)
        expect(bones[BONE[bone]].elements[13], `${name} ${bone}`).toBeGreaterThan(0.004);
    }
  });
});

describe('the cat’s walk', () => {
  const trails = day.filter((act) => act.kind === 'trail').map((act) => act.trail);

  it('leaves a planted paw where it was put, on the level at every speed', () => {
    const at: PawPlace = { x: 0, y: 0, z: 0, lift: 0, planted: true };
    for (const trail of trails) {
      const held: (number[] | null)[] = [null, null, null, null];
      const kerb = (s: number) =>
        trail.floor.some(([edge], i) => i > 0 && Math.abs(edge - s) < 0.75);
      for (let t = 0; t < Math.min(trail.seconds, 45); t += 1 / 60) {
        const s = trailMetres(trail, t);
        trailPose(trail, s, place, pose);
        solveCat(pose, bones);
        for (let paw = 0; paw < 4; paw += 1) {
          trailPaw(trail, paw, s, at);
          if (!at.planted || kerb(s)) {
            held[paw] = null;
            continue;
          }
          const now = ball(paw);
          held[paw] ??= now;
          expect(gap(now, held[paw]!), `paw ${paw} at ${s.toFixed(2)} m`).toBeLessThan(0.013);
        }
      }
    }
  });

  it('carries the body on smoothly through a whole day, with no cut between acts', () => {
    const joints = ['head', 'pelvis', 'tail7', ...PAW_BONES] as const;
    const now = joints.map(() => [0, 0, 0]);
    for (const act of day) {
      let before: number[][] | null = null;
      for (const middle of [act.start, act.kind === 'stay' ? act.moods[1][0] : act.end]) {
        before = null;
        for (let t = -1; t < 5; t += 1 / 60) {
          roundPose(middle + t / SECONDS_PER_HOUR, place, pose);
          solveCat(pose, bones);
          const [sin, cos] = [Math.sin(place.heading), Math.cos(place.heading)];
          joints.forEach((name, i) => {
            v.setFromMatrixPosition(bones[BONE[name]]);
            now[i] = [
              place.x + v.x * cos + v.z * sin,
              place.y + v.y,
              place.z - v.x * sin + v.z * cos,
            ];
          });
          if (before)
            now.forEach((p, i) =>
              expect(
                gap(p, before![i]) * 60,
                `${act.kind} ${joints[i]} ${t.toFixed(2)}`
              ).toBeLessThan(
                // A paw on the swing and anything in the air go faster than a head on the walk.
                i > 2 ||
                  [-1, 1].some((d) => actAt(middle + (t + d) / SECONDS_PER_HOUR).kind === 'leap')
                  ? 8
                  : 2.6
              )
            );
          before = now.map((p) => [...p]);
        }
      }
    }
  });
});

describe('the cat’s small movements', () => {
  const eye = new THREE.Vector3(0, 1.6, 3);
  const moment = {
    hour: 12,
    delta: 1 / 60,
    speed: 1,
    place: { x: 0, y: 0, z: 0, heading: 0 },
    eye,
    still: false,
  };

  it('blinks, breathes and flicks, and stops dead when time does', () => {
    const life = lifeOf();
    const seen = new Set<string>();
    for (let i = 0; i < 60 * 40; i += 1) {
      const held = catPose();
      held.set(CAT_POSES.sit);
      livePose(life, held, moment);
      if (held[P.lid] > 0.8) seen.add('blink');
      if (held[P.breath] > 0.01) seen.add('breath');
      if (Math.abs(held[P.tailTurn7] - CAT_POSES.sit[P.tailTurn7]) > 0.1) seen.add('tail');
      if (Math.abs(held[P.earTurnL]) > 0.1) seen.add('ear');
    }
    expect([...seen].sort()).toEqual(['blink', 'breath', 'ear', 'tail']);
    const [a, b] = [catPose(), catPose()];
    livePose(life, a, { ...moment, delta: 0 });
    livePose(life, b, { ...moment, delta: 0 });
    expect(a).toEqual(b);
  });

  it('keeps its head on when the clock is set back or skips', () => {
    const life = lifeOf();
    const held = catPose();
    for (const delta of [1 / 60, -1, -700, Number.NaN, 90, 1 / 60]) {
      held.set(CAT_POSES.sit);
      livePose(life, held, { ...moment, delta });
      expect(Math.abs(held[P.neckTurn]) + Math.abs(held[P.headTurn]), `${delta}`).toBeLessThan(1);
      expect(Math.abs(held[P.headBend] - CAT_POSES.sit[P.headBend])).toBeLessThan(0.6);
    }
  });

  it('holds quite still when motion is reduced', () => {
    const held = catPose();
    livePose(lifeOf(), held, { ...moment, still: true });
    expect(held).toEqual(REST_POSE);
  });

  it('has slits for pupils at noon and wide ones at night', () => {
    const at = (hour: number) => {
      const life = lifeOf();
      livePose(life, catPose(), { ...moment, hour });
      return life.pupil;
    };
    expect(at(12)).toBeLessThan(0.2);
    expect(at(23)).toBeGreaterThan(0.95);
  });
});

describe('the cats’ coats', () => {
  const sound = (geometry: THREE.BufferGeometry) => {
    for (const attribute of Object.values(geometry.attributes))
      expect(Array.from(attribute.array).every(Number.isFinite)).toBe(true);
    return geometry.index!.count / 3;
  };

  it('are whole, and far off cost what a small thing should', () => {
    expect(sound(catGeometry(TABBY, FAR_CUT, standing))).toBeLessThan(2_600);
    expect(sound(catGeometry(TABBY, CLOSE_CUT, standing))).toBeLessThan(15_000);
    expect(sound(faceGeometry(TABBY))).toBeLessThan(1_500);
  }, 60_000);

  it('curl into something that fits on the end of a bale and lies flat', () => {
    const curled = catGeometry(GINGER, FAR_CUT, solveCat(CAT_POSES.curl, catBones()), true);
    expect(sound(curled)).toBeLessThan(2_600);
    const box = curled.boundingBox!;
    expect(box.min.y).toBeGreaterThanOrEqual(0);
    expect(box.min.y).toBeLessThan(0.004);
    expect(Math.max(box.max.x - box.min.x, box.max.z - box.min.z)).toBeLessThan(0.4);
  }, 60_000);
});
