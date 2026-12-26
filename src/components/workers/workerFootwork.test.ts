// @vitest-environment node
/** The real bodies on planned steps (C2): boots still, legs whole, soles on the floor. */
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
// @ts-expect-error -- the decoder comes with no TypeScript declarations.
import draco3d from 'draco3dgltf';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  COMMUNITY_ROSTER,
  createCommunityPose,
  sampleCommunityPerson,
  STANDARD_HOURS_PER_REAL_SECOND,
} from '../../simulation/communityLife';
import { createWalkState, turnBetween, WalkPlan } from '../../simulation/footsteps';
import { advanceForkliftCrew, type ForkliftCrewState } from '../../simulation/forkliftCrew';
import { placeOperatorOnFoot } from '../../simulation/operatorWalking';
import { WALK_STYLES, type WalkStyle } from '../../simulation/walkStyles';
import {
  carrySteps,
  mixSteps,
  settleSteps,
  stepsFromRoot,
  strideBroken,
  type WorkerSteps,
} from './workerFootwork';
import { createSeatedWorkerPose } from './workerPose';
import { getWorkerAppearance } from './workerTypes';

const bodies = new Map<string, GLTF>();
beforeAll(async () => {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  for (const body of ['masculine', 'feminine']) {
    const document = await io.readBinary(
      new Uint8Array(readFileSync(`public/models/worker/worker-${body}.glb`))
    );
    for (const extension of document.getRoot().listExtensionsUsed()) extension.dispose();
    const bytes = await io.writeBinary(document);
    bodies.set(body, await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, ''));
  }
}, 120_000);

const PEOPLE = [
  ['mill-supervisor', 'Supervisor'],
  ['mill-quality', 'Quality'],
] as const;

/** One person as WorkerModel stands them, with their own body and size. */
function person(id: string, role: string) {
  const look = getWorkerAppearance(role, '#3b6ea5', id);
  const { scene, animations } = bodies.get(look.bodyType ?? 'masculine')!;
  const root = new THREE.Group();
  const holder = new THREE.Group();
  holder.scale.set(look.bodyScale, look.heightScale, look.bodyScale);
  holder.add(clone(scene));
  root.add(holder);
  root.updateMatrixWorld(true);
  const clip = (name: string) => animations.find((one) => one.name === name)!;
  const pose = createSeatedWorkerPose(
    holder,
    look.heightScale,
    look.bodyScale,
    clip('worker-break'),
    look.tool,
    false
  )!;
  const mixer = new THREE.AnimationMixer(holder);
  const walk = mixer.clipAction(clip('worker-walk')).play();
  const idle = mixer.clipAction(clip('worker-idle')).play();
  const actions = { 'worker-walk': walk, 'worker-idle': idle };
  const shares = { 'worker-walk': 0, 'worker-idle': 1 };
  const bone = (name: string) => root.getObjectByName(name)!;
  const place = (name: string) => bone(name).getWorldPosition(new THREE.Vector3());
  const legs = (['L', 'R'] as const).map((side) => ({
    thigh: place(`UpperLeg${side}`).distanceTo(place(`LowerLeg${side}`)),
    calf: place(`LowerLeg${side}`).distanceTo(place(`Foot${side}`)),
  }));
  // A few points of each boot's own skin.
  const skins: { mesh: THREE.SkinnedMesh; index: number; side: number }[] = [];
  root.traverse((part) => {
    const mesh = part as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const joint = mesh.geometry.getAttribute('skinIndex');
    const weight = mesh.geometry.getAttribute('skinWeight');
    const names = mesh.skeleton.bones.map(({ name }) => name);
    for (let i = 0; i < joint.count; i += 1)
      for (const [side, letter] of ['L', 'R'].entries())
        for (let k = 0; k < 4; k += 1)
          if (
            names[joint.getComponent(i, k)] === `Foot${letter}` &&
            weight.getComponent(i, k) > 0.5
          )
            skins.push({ mesh, index: i, side });
  });
  const own: { steps?: WorkerSteps } = {};
  const show = (plan: WalkPlan, second: number, rest = 0, profiled = true) => {
    const state = Object.assign(plan.sample(second, createWalkState()), {
      style: plan.options.style,
      grip: 1,
    });
    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.yaw;
    root.updateMatrixWorld(true);
    carrySteps(own, { position: [state.x, state.y, state.z], steps: state }, state.yaw, rest);
    const steps = own.steps!;
    pose.restore();
    mixSteps(actions, shares, steps, 'worker-idle', Infinity);
    mixer.update(0);
    root.updateMatrixWorld(true);
    expect(
      pose.applyFootwork(steps, undefined, undefined, profiled ? look.bodyType : undefined)
    ).toBe(true);
    root.updateMatrixWorld(true);
    return { state, steps };
  };
  const soles = () => {
    const low = [Infinity, Infinity];
    const heel = [new THREE.Vector3(), new THREE.Vector3()];
    const point = new THREE.Vector3();
    for (const { mesh, index, side } of skins) {
      mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
      if (point.y < low[side]) low[side] = point.y;
    }
    for (const [i, side] of ['L', 'R'].entries()) heel[i].copy(place(`Foot${side}`));
    return { low, ankles: heel };
  };
  const stretch = () =>
    Math.max(
      ...(['L', 'R'] as const).flatMap((side, i) => [
        Math.abs(place(`UpperLeg${side}`).distanceTo(place(`LowerLeg${side}`)) - legs[i].thigh),
        Math.abs(place(`LowerLeg${side}`).distanceTo(place(`Foot${side}`)) - legs[i].calf),
      ])
    );
  return { show, soles, stretch, skins, place };
}

const styled = (style: keyof typeof WALK_STYLES): WalkStyle => ({ ...WALK_STYLES[style], lead: 1 });
const ways: Record<string, (style: WalkStyle) => WalkPlan> = {
  'a turn on the spot': (style) =>
    new WalkPlan({
      points: [
        { x: 0, y: 0, z: 0, at: 0 },
        { x: 0, y: 0, z: 0, at: 0 },
      ],
      from: { yaw: 0 },
      to: { yaw: 2.6 },
      style,
      free: true,
    }),
  'a turn, a walk round a corner and a turn': (style) =>
    new WalkPlan({
      points: [
        { x: 0, y: 0, z: 0, at: 0 },
        { x: -3, y: 0, z: 0, at: 2.4 },
        { x: -3, y: 0, z: 2.5, at: 4.4 },
      ],
      from: { yaw: 0.2 },
      to: { yaw: -2 },
      style,
      free: true,
    }),
};

describe('the authored bodies on planned steps', () => {
  it.each(PEOPLE)('%s softens the arm swing and settles into heel contact', (id, role) => {
    const { show, place } = person(id, role);
    const plan = new WalkPlan({
      points: [
        { x: 0, y: 0, z: 0, at: 0 },
        { x: 0, y: 0, z: 6, at: 4.8 },
      ],
      from: { yaw: 0 },
      to: { yaw: 0 },
      style: styled('stroll'),
      free: true,
    });
    function sample(profiled: boolean) {
      const wrists = [[], []] as number[][];
      const heights: number[] = [];
      for (let frame = -36; frame <= 36; frame++) {
        show(plan, plan.seconds / 2 + frame / 60, 0, profiled);
        for (const [i, side] of ['L', 'R'].entries())
          wrists[i].push(place('Wrist' + side).z - place('UpperArm' + side).z);
        heights.push((place('UpperLegL').y + place('UpperLegR').y) / 2);
      }
      // Change in vertical travel between adjacent frames, in metres at 60 Hz.
      const bump = Math.max(
        ...heights.slice(2).map((h, i) => Math.abs(h - 2 * heights[i + 1] + heights[i]))
      );
      return { bump, swing: wrists.map((z) => Math.max(...z) - Math.min(...z)) };
    }
    const before = sample(false);
    const after = sample(true);
    for (const i of [0, 1]) {
      expect(after.swing[i]).toBeGreaterThan(0.8 * before.swing[i]);
      expect(after.swing[i]).toBeLessThan(0.95 * before.swing[i]);
    }
    expect(after.bump).toBeLessThan(before.bump * 0.6);
  });

  for (const [id, role] of PEOPLE)
    for (const [way, plan] of Object.entries(ways))
      for (const style of ['stroll', 'roll'] as const)
        it(`${id}, ${style}: ${way}`, { timeout: 120_000 }, () => {
          const body = person(id, role);
          expect(body.skins.length).toBeGreaterThan(40);
          const walk = plan(styled(style));
          const dt = 1 / 60;
          let slide = 0;
          let sunk = 0;
          let floating = 0;
          let stretch = 0;
          let jump = 0;
          const held: ({ at: THREE.Vector3; flat: boolean } | null)[] = [null, null];
          let last: THREE.Vector3[] | null = null;
          for (let t = 0; t <= walk.seconds + dt; t += dt) {
            const { state } = body.show(walk, t);
            const { low, ankles } = body.soles();
            stretch = Math.max(stretch, body.stretch());
            for (const i of [0, 1]) {
              const foot = state.feet[i];
              const flat = foot.swing === 0 && Math.abs(foot.pitch) < 1e-3;
              const before = held[i];
              // Flat on the ground: the ankle over it does not move at all.
              if (flat && before)
                slide = Math.max(
                  slide,
                  Math.hypot(ankles[i].x - before.at.x, ankles[i].z - before.at.z)
                );
              held[i] = flat ? (before ?? { at: ankles[i].clone(), flat }) : null;
              if (foot.swing === 0) floating = Math.max(floating, low[i]);
              sunk = Math.max(sunk, -low[i]);
              if (last) jump = Math.max(jump, ankles[i].distanceTo(last[i]) / dt);
            }
            last = ankles;
          }
          // The standard asks for 5 cm.
          expect(slide, 'slide').toBeLessThan(0.006);
          expect(sunk, 'sunk').toBeLessThan(0.006);
          expect(floating, 'floating').toBeLessThan(0.009);
          expect(stretch, 'stretch').toBeLessThan(0.008);
          expect(jump, 'a boot’s speed').toBeLessThan(5.5);
        });

  it('stands upright: the hips over the boots, the knees nearly straight', () => {
    for (const [id, role] of PEOPLE) {
      const body = person(id, role);
      const plan = ways['a turn on the spot'](styled('hurry'));
      body.show(plan, 0);
      expect(body.stretch()).toBeLessThan(0.002);
      const { ankles } = body.soles();
      expect(ankles[0].distanceTo(ankles[1])).toBeGreaterThan(0.18);
      expect(ankles[0].distanceTo(ankles[1])).toBeLessThan(0.34);
    }
  });

  it('finishes a broken step beside the walker, and is standing at the end of it', () => {
    const plan = ways['a turn, a walk round a corner and a turn'](styled('stroll'));
    for (let t = 0.3; t < plan.seconds; t += 0.21) {
      const state = Object.assign(plan.sample(t, createWalkState()), {
        style: plan.options.style,
        grip: 1,
      });
      const root = { x: state.x, y: state.y, z: state.z, yaw: state.yaw };
      const at = [0, 0.25, 0.5, 0.75, 1].map((amount) => {
        const steps = stepsFromRoot(state, root, undefined);
        settleSteps(steps, amount);
        return steps;
      });
      const still = at.at(-1)!;
      expect(still.walk).toBe(0);
      for (const i of [0, 1]) {
        expect(still.feet[i].swing).toBe(0);
        expect(still.feet[i].lift).toBeCloseTo(0, 6);
        expect(Math.abs(still.feet[i].pitch)).toBeLessThan(1e-9);
        // A boot already down stays where it is.
        if (at[0].feet[i].swing === 0) expect(still.feet[i].x).toBe(at[0].feet[i].x);
      }
    }
  });

  it('walks an operator back to the cab although their own hour stands still', () => {
    const operator = COMMUNITY_ROSTER.find(({ id }) => id === 'mill-forklift-shipping')!;
    const side = { x: 4, z: 0, rotation: 0, routeDistance: 0 };
    const inputs = { parkedAt: 'handover', playerDriving: false, handover: () => side } as const;
    let state: ForkliftCrewState = {
      phase: 'displaced',
      timer: 0,
      handover: { ...side, x: 0 },
    };
    const pose = createCommunityPose();
    const motion: { steps?: WorkerSteps } = {};
    let hour = 1;
    let rest = 0;
    let walked = 0;
    for (let frame = 0; frame < 900 && state.phase !== 'aboard'; frame += 1) {
      const last = pose.steps?.stride;
      const step = advanceForkliftCrew(
        operator,
        state,
        hour,
        STANDARD_HOURS_PER_REAL_SECOND / 60,
        inputs,
        false
      );
      expect(step.hour).toBe(hour);
      ({ state, hour } = step);
      sampleCommunityPerson(operator, hour, pose);
      placeOperatorOnFoot(operator.id, state, side, pose);
      const broken = strideBroken(pose.steps, last, false, true);
      rest = THREE.MathUtils.clamp(rest + (broken ? 1 : -1) / 24, 0, 1);
      carrySteps(motion, pose, pose.rotation, rest);
      if (pose.steps!.walk < 0.5) continue;
      walked += 1;
      expect(motion.steps!.walk).toBe(pose.steps!.walk);
    }
    expect(walked).toBeGreaterThan(120);
  });

  it('finishes the stride of a passenger whose bus clock is held, and of nobody while time stands', () => {
    const passenger = COMMUNITY_ROSTER.find(({ id }) => id === 'mill-east-round')!;
    const pose = createCommunityPose();
    sampleCommunityPerson(passenger, 7.4, pose);
    const last = pose.steps!.stride;
    sampleCommunityPerson(passenger, 7.4, pose);
    expect(pose.steps!.stepping).toBe(true);
    expect(strideBroken(pose.steps, last, false, true)).toBe(true);
    expect(strideBroken(pose.steps, last, false, false)).toBe(false);
    sampleCommunityPerson(passenger, 7.4 + STANDARD_HOURS_PER_REAL_SECOND / 60, pose);
    expect(strideBroken(pose.steps, last, false, true)).toBe(false);
    expect(strideBroken(pose.steps, last, true, true)).toBe(true);
  });

  it('gives no steps to a body something else has moved', () => {
    const plan = ways['a turn on the spot'](styled('stroll'));
    const state = Object.assign(plan.sample(1, createWalkState()), {
      style: plan.options.style,
      grip: 1,
    });
    const motion: { steps?: WorkerSteps } = {};
    carrySteps(motion, { position: [0, 0, 0], steps: state }, state.yaw, 0);
    expect(motion.steps).toBeDefined();
    carrySteps(motion, { position: [0.4, 0, 0], steps: state }, state.yaw, 0);
    expect(motion.steps).toBeUndefined();
    carrySteps(motion, { position: [0, 0, 0], steps: state, aboard: true }, state.yaw, 0);
    expect(motion.steps).toBeUndefined();
    expect(turnBetween(0, 1)).toBe(1);
  });
});
