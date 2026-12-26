/**
 * THE GARAGE AT WORK (art entry D12): one bay stands open on a lit room with a
 * lorry over the pit, every wheel off, a fitter at its hub, and the crane carrying
 * an engine across behind them. In the building's own frame, inside `MaintenanceBay`.
 *
 * No light is added: the lamps' light is worked out once for each corner of the
 * room (`bayKit.ts`). The two people are drawn, not counted: no figure of the plant
 * knows of them, and they come and go only while nobody is near.
 */
import { useFrame } from '@react-three/fiber';
import { Suspense, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GARAGE, garageToWorld } from '../../../constants/garageLayout';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { createPresentedClock, stepPresentedClock } from '../../../simulation/presentedClock';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../../stores/graphicsStore';
import { EXTERIOR_LAMP_LEVEL } from '../../exterior/ExteriorLighting';
import { WorkerModel } from '../../models/WorkerModel';
import { LampLitPerson } from '../../scenery/lampLitPerson';
import { getWorkerAppearance, type WorkerAppearance } from '../../workers/workerTypes';
import { createMotion } from '../../yardLife/peopleOnFoot';
import { BAY_DAY, BAY_GLASS, BAY_GLOW, BAY_LAMPS, BAY_MATERIAL, PIT_MATERIAL } from './bayFinish';
import {
  buildBridge,
  buildChain,
  buildLoad,
  buildPendant,
  buildTrolley,
  buildWrench,
} from './garageCrane';
import { buildGarageLorry, OPEN_HUB } from './garageLorry';
import { buildGarageRoom, buildPit } from './garageRoom';
import {
  CRANE,
  createCrane,
  createGarageCue,
  createStance,
  PENDANT,
  sampleCrane,
  sampleCraneHand,
  sampleFitter,
} from './garageWork';

/** Metres: past these the room's contents, and its people, are not drawn. */
const THINGS_SEEN = 95;
const PEOPLE_SEEN = 46;
/** Standard seconds in an hour of the plant's day. */
const SECONDS = 120;
/** The lamps' light by day, beside the sun outside, and after dark. */
const LAMPS_BY_DAY = new THREE.Color(1.0, 0.8, 0.54).multiplyScalar(1.15);
const LAMPS_BY_NIGHT = new THREE.Color(1.0, 0.7, 0.36).multiplyScalar(1.3);

const STILL = { noStaticBatch: true };
const MOVES = { noStaticBatch: true, dynamic: true };
const { fitter, craneHand } = GARAGE;
const HUB = {
  ahead: OPEN_HUB.x - fitter.x,
  height: OPEN_HUB.y - GARAGE.floor,
  studs: OPEN_HUB.studs,
  count: OPEN_HUB.count,
};
const [WORLD_X, WORLD_Z] = garageToWorld(0, 0);

/** Three teams share the day, as the hall's do. */
const teamAt = (hour: number) => (hour >= 6 && hour < 14 ? 0 : hour >= 14 && hour < 22 ? 1 : 2);
const FITTERS = ['garage-fitter-a', 'garage-fitter-b', 'garage-fitter-c'];
const CRANE_HANDS = ['garage-crane-a', 'garage-crane-b', 'garage-crane-c'];
const dressed = (id: string, cloth: string, hat: boolean): WorkerAppearance => ({
  ...getWorkerAppearance('Maintenance', cloth, id),
  tool: 'none',
  workAction: 'none',
  hasVest: hat,
  hasHardHat: hat,
  hasGloves: true,
  hasSafetyGlasses: false,
  hasHearingProtection: false,
  hasLabCoat: false,
  hasRadio: false,
});

let shapes: ReturnType<typeof makeShapes> | undefined;
function makeShapes() {
  const room = buildGarageRoom();
  const lorry = buildGarageLorry();
  const inside = mergeGeometries([room.fittings, lorry.body])!;
  const glass = mergeGeometries([
    ...room.glass,
    ...[lorry.glass].map((g) => {
      const own = g.clone();
      for (const name of Object.keys(own.attributes))
        if (!['position', 'normal', 'uv', 'color'].includes(name)) own.deleteAttribute(name);
      return own;
    }),
  ])!;
  glass.computeBoundingSphere();
  inside.computeBoundingSphere();
  return {
    shell: room.shell,
    inside,
    glass,
    pit: buildPit(),
    bridge: buildBridge(),
    trolley: buildTrolley(),
    chain: buildChain(),
    load: buildLoad(),
    pendant: buildPendant(),
    wrench: buildWrench(),
  };
}

type Motion = ReturnType<typeof createMotion>;
const eye = new THREE.Vector3();
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const basis = new THREE.Matrix4();

export function Garage() {
  const reduced = useReducedMotion();
  const peopled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const team = useGameSimulationStore((s) => teamAt(s.gameTime));
  const shape = (shapes ??= makeShapes());
  const things = useRef<THREE.Group>(null);
  const bridge = useRef<THREE.Mesh>(null);
  const trolley = useRef<THREE.Mesh>(null);
  const hoist = useRef<THREE.Group>(null);
  const chain = useRef<THREE.Mesh>(null);
  const load = useRef<THREE.Mesh>(null);
  const cable = useRef<THREE.Mesh>(null);
  const pendant = useRef<THREE.Mesh>(null);
  const wrench = useRef<THREE.Mesh>(null);
  const fitterRoot = useRef<THREE.Group>(null);
  const craneRoot = useRef<THREE.Group>(null);
  const crane = useMemo(createCrane, []);
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const people = useMemo(() => {
    const cues = [createGarageCue(), createGarageCue()] as const;
    return {
      cues,
      busy: 0,
      present: true,
      lit: [new LampLitPerson(), new LampLitPerson()] as const,
      motions: [
        { ...createMotion(1.3), labTest: cues[0], steps: createStance('garage-fitter', 0.2, 0.07) },
        { ...createMotion(4.6), labTest: cues[1], steps: createStance('garage-crane', 0.08, 0) },
      ] satisfies [Motion, Motion],
    };
  }, []);
  const looks = useMemo(
    () =>
      [
        dressed(FITTERS[team], '#33566b', false),
        dressed(CRANE_HANDS[team], '#4d5f55', true),
      ] as const,
    [team]
  );

  useFrame(({ camera, scene }, delta) => {
    // The yard's lamps go past 1 for their own bloom.
    const night = Math.min(1, EXTERIOR_LAMP_LEVEL.value);
    BAY_LAMPS.value.copy(LAMPS_BY_DAY).lerp(LAMPS_BY_NIGHT, night);
    BAY_GLOW.value = 1 - 0.35 * night;
    BAY_DAY.value = 1.1 * (1 - night) + 0.015;
    PIT_MATERIAL.color.setRGB(1.25 - 0.3 * night, 1.25 - 0.45 * night, 1.25 - 0.62 * night);
    const game = useGameSimulationStore.getState();
    stepPresentedClock(clock, game, delta);
    camera.getWorldPosition(eye);
    const away = Math.hypot(eye.x - WORLD_X, eye.y, eye.z - WORLD_Z);
    if (things.current) things.current.visible = away < THINGS_SEEN;
    if (away >= THINGS_SEEN) return;
    const seconds = reduced ? 20 : clock.hour * SECONDS;
    sampleCrane(seconds, crane);
    bridge.current?.position.setZ(crane.z);
    trolley.current?.position.set(crane.x, 0, crane.z);
    if (hoist.current) {
      hoist.current.position.set(crane.x, CRANE.girder - 0.34, crane.z);
      hoist.current.rotation.z = crane.swing;
      const drop = CRANE.girder - 0.34 - crane.hook;
      chain.current?.scale.setY(drop);
      load.current?.position.setY(-drop);
    }

    const { cues, motions, lit } = people;
    const near = away < PEOPLE_SEEN;
    if (!near) people.present = !clock.emergency;
    const shown = peopled && near && people.present;
    const roots = [fitterRoot.current, craneRoot.current];
    for (let i = 0; i < 2; i += 1) {
      const root = roots[i];
      if (!root) continue;
      root.visible = shown;
      motions[i].enabled = shown && clock.moving && !reduced;
      motions[i].animationInterval = away < 16 ? 1 / 60 : away < 30 ? 1 / 30 : 1 / 15;
      if (shown) lit[i].update(root, scene, 0.26 + 0.7 * night);
    }
    if (cable.current) cable.current.visible = shown;
    if (!shown) return;
    sampleFitter(cues[0], seconds, HUB);
    people.busy = clock.cut
      ? Number(crane.runs)
      : Math.max(0, Math.min(1, people.busy + (crane.runs ? clock.elapsed : -clock.elapsed) / 1.1));
    sampleCraneHand(cues[1], crane, people.busy, seconds);
    const { tool } = cues[0];
    if (wrench.current) {
      wrench.current.position.set(tool.x, tool.y, tool.z);
      Y.copy(tool.up);
      Z.set(0, 0, 1).addScaledVector(Y, -Y.z).normalize();
      wrench.current.quaternion.setFromRotationMatrix(basis.makeBasis(X.crossVectors(Y, Z), Y, Z));
    }
    // The pendant's cable, from the box to the girder over its hand.
    if (cable.current && craneRoot.current) {
      from.set(PENDANT.x, PENDANT.y + 0.1, PENDANT.z).applyAxisAngle(UP, craneHand.yaw);
      from.add(craneRoot.current.position);
      to.set(craneHand.x - 0.3, CRANE.girder, crane.z);
      cable.current.position.copy(from);
      to.sub(from);
      cable.current.scale.setY(to.length());
      cable.current.quaternion.setFromUnitVectors(UP, to.normalize());
    }
  });

  return (
    <group name="garage-at-work" userData={STILL}>
      <mesh
        geometry={shape.shell}
        material={BAY_MATERIAL}
        // The delivered building's walls let the sun through from behind: at noon it
        // stood on the floor of a room whose one open side faces away from it.
        castShadow
        receiveShadow
        userData={STILL}
        dispose={null}
      />
      <mesh geometry={shape.glass} material={BAY_GLASS} userData={STILL} dispose={null} />
      <mesh geometry={shape.pit} material={PIT_MATERIAL} userData={STILL} dispose={null} />
      <group ref={things} userData={MOVES}>
        <mesh
          geometry={shape.inside}
          material={BAY_MATERIAL}
          castShadow
          receiveShadow
          userData={STILL}
          dispose={null}
        />
        <mesh
          ref={bridge}
          geometry={shape.bridge}
          material={BAY_MATERIAL}
          receiveShadow
          userData={MOVES}
          dispose={null}
        />
        <mesh
          ref={trolley}
          geometry={shape.trolley}
          material={BAY_MATERIAL}
          receiveShadow
          userData={MOVES}
          dispose={null}
        />
        <group ref={hoist}>
          <mesh
            ref={chain}
            geometry={shape.chain}
            material={BAY_MATERIAL}
            userData={MOVES}
            dispose={null}
          />
          <mesh
            ref={load}
            name="garage-engine"
            geometry={shape.load}
            material={BAY_MATERIAL}
            castShadow
            receiveShadow
            userData={MOVES}
            dispose={null}
          />
        </group>
        <mesh
          ref={cable}
          geometry={shape.pendant.cable}
          material={BAY_MATERIAL}
          userData={MOVES}
          dispose={null}
        />
        <group
          ref={fitterRoot}
          name="garage-fitter"
          position={[fitter.x, GARAGE.floor, fitter.z]}
          rotation-y={fitter.yaw}
          visible={false}
          userData={MOVES}
        >
          <Suspense fallback={null}>
            <WorkerModel key={team} appearance={looks[0]} motion={people.motions[0]} />
          </Suspense>
          <mesh
            ref={wrench}
            geometry={shape.wrench}
            material={BAY_MATERIAL}
            castShadow
            userData={MOVES}
            dispose={null}
          />
        </group>
        <group
          ref={craneRoot}
          name="garage-crane-hand"
          position={[craneHand.x, GARAGE.floor, craneHand.z]}
          rotation-y={craneHand.yaw}
          visible={false}
          userData={MOVES}
        >
          <Suspense fallback={null}>
            <WorkerModel key={team} appearance={looks[1]} motion={people.motions[1]} />
          </Suspense>
          <mesh
            ref={pendant}
            geometry={shape.pendant.box}
            material={BAY_MATERIAL}
            position={[PENDANT.x, PENDANT.y, PENDANT.z]}
            userData={MOVES}
            dispose={null}
          />
        </group>
      </group>
    </group>
  );
}
