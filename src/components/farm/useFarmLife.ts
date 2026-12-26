import { useEffect, useMemo } from 'react';
import type { RootState } from '@react-three/fiber';
import * as THREE from 'three';
import type { CreaturePose, CreatureRigHandle } from '../models/RiggedCreatureModel';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import {
  createFarm,
  FARM_STEP,
  type Farm,
  FARM_KINDS,
  petFarmAnimal,
  settleFarm,
  stepFarm,
  type FarmAnimal,
  type FarmKind,
  type FarmVisitor,
} from '../../simulation/farmDay';
import { farmVisitors } from '../../simulation/farmVisitors';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { playCritterSound } from '../../utils/critterAudio';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { createRestingShade } from './restingShade';
import { createYoung, settleYoung, stepYoung, YOUNG } from '../../simulation/farmYoung';
import { createChicks, settleChicks, stepChicks } from '../../simulation/chicks';
import { blinkAt } from '../models/strains/blink';
import { createQuadrupedPose } from '../models/livelyQuadruped';
import type { YoungHerd } from '../models/strains/youngHerd';
import { createChickMesh } from './chickMesh';

type Roots = readonly React.RefObject<THREE.Group | null>[];
type Rigs = readonly React.RefObject<CreatureRigHandle | null>[];

/** The mounted bodies of one kind: where each stands is ours to write, and its pose. */
export interface FarmBodies {
  rigs: Rigs;
  /** An animal that never leaves its place has no root here. */
  roots?: Roots;
}

/** Past this nobody can make out a cow; the farm waits, and is put right on the way back. */
const OUT_OF_SIGHT = 190;
/** ART G7: past this a hen is two pixels and a lamb three; the chicks go sooner. */
const SMALL = 105;
const TINY = 45;
/** Past this every other frame will do. */
const FAR = 55;
/** A leap of the clock longer than this puts every animal straight where it would be. */
const LEAP = 0.25;
/** Which phase of the ears, tail and breath each animal keeps, as before. */
const REST_SEED: Record<FarmKind, number> = {
  hen: 100,
  pig: 200,
  cow: 300,
  sheep: 400,
  horse: 500,
};

const { position: SITE, rotation: SITE_TURN } = SITE_LAYOUT.landmarks.farm;
const COS = Math.cos(SITE_TURN[1]),
  SIN = Math.sin(SITE_TURN[1]);
function toFarm(x: number, z: number, out: { x: number; z: number }) {
  const dx = x - SITE[0],
    dz = z - SITE[2];
  out.x = dx * COS - dz * SIN;
  out.z = dx * SIN + dz * COS;
}

/** The calf, lambs, piglets and chicks, and where they are drawn (ART G7). */
function createFarmYoung(farm: Farm) {
  const young = createYoung(farm);
  const chicks = createChicks();
  const down = createChickMesh();
  const pose = createQuadrupedPose();
  let herd: YoungHerd | null = null;
  return {
    /** Which of `YOUNG` are at home. */
    which: YOUNG.flatMap((y, n) => (farm.herds[y.kind][y.mother] ? [n] : [])),
    chicks: down.mesh,
    young,
    late: false,
    adopt(next: YoungHerd | null) {
      herd = next;
      this.late = next !== null;
    },
    settle() {
      settleYoung(farm, young);
      settleChicks(farm, chicks);
    },
    step(steps: number, visitors: readonly FarmVisitor[]) {
      stepYoung(farm, young, steps, visitors);
      stepChicks(farm, chicks, steps);
    },
    show(distance: number) {
      if (herd) herd.group.visible = distance < SMALL;
      down.mesh.visible = distance < TINY;
    },
    draw(hour: number, calm: boolean) {
      if (down.mesh.visible) down.draw(chicks);
      herd?.bodies.forEach((body, n) => {
        const a = young[n].body;
        body.root.position.set(a.x, a.y, a.z);
        body.root.rotation.y = a.yaw;
        body.root.scale.setScalar(a.scale);
        for (const key of POSE_KEYS) pose[key] = a[key];
        body.pose(pose, lids(a, farm.time, hour, calm));
      });
    },
    dispose() {
      down.dispose();
    },
  };
}
const POSE_KEYS = [
  'graze',
  'nibble',
  'look',
  'lift',
  'phase',
  'stride',
  'run',
  'lieFront',
  'lieRear',
] as const;
/** An animal that lies in the small hours sleeps with its eyes shut; else it blinks. */
function lids(a: FarmAnimal, time: number, hour: number, calm: boolean) {
  const asleep = a.down === 1 && a.heed === 0 && (hour > 22.2 || hour < 4.8);
  return asleep ? 1 : calm ? 0 : blinkAt(time, a.seed);
}

function createFarmLife(
  bodies: Record<FarmKind, FarmBodies>,
  scales: Partial<Record<FarmKind, readonly number[]>>,
  strains: boolean
) {
  const farm = createFarm(scales);
  const young = strains ? createFarmYoung(farm) : null;
  const shade = createRestingShade();
  const pool: FarmVisitor[] = [];
  const visitors: FarmVisitor[] = [];
  const player = { x: 0, z: 0, speed: 0, seen: false };
  const pose: Partial<CreaturePose> = {};
  const seen = new Map<FarmAnimal, CreatureRigHandle | null>();
  const home = new Map<
    THREE.Object3D,
    { place: THREE.Vector3; turn: THREE.Euler; size?: THREE.Vector3; visible: boolean }
  >();
  let hour = Number.NaN,
    sky = '',
    still = false,
    away = false,
    far = 0,
    frame = 0,
    quietUntil = 0;

  const guest = (n: number) => (pool[n] ??= { x: 0, z: 0, speed: 0, size: 0 });
  /** Everybody who is about, in the farm's own metres. */
  function callers(seconds: number) {
    visitors.length = 0;
    let n = 0;
    if (firstPersonPose.active) {
      const own = guest(n++);
      toFarm(firstPersonPose.x, firstPersonPose.z, own);
      const step = Math.hypot(own.x - player.x, own.z - player.z);
      const speed = player.seen && seconds > 0 ? step / seconds : 0;
      // A player who is set down somewhere else has not run there.
      player.speed += ((speed > 12 ? 0 : speed) - player.speed) * Math.min(1, seconds * 10);
      own.speed = player.speed;
      own.size = 0;
      player.x = own.x;
      player.z = own.z;
      visitors.push(own);
    }
    player.seen = firstPersonPose.active;
    for (const other of farmVisitors) {
      const own = guest(n++);
      toFarm(other.x, other.z, own);
      own.speed = other.speed;
      own.size = other.size;
      visitors.push(own);
    }
  }

  function place(a: FarmAnimal) {
    const root = bodies[a.kind].roots?.[a.index]?.current;
    if (!root) return;
    if (!home.has(root))
      home.set(root, {
        place: root.position.clone(),
        turn: root.rotation.clone(),
        size: strains ? root.scale.clone() : undefined,
        visible: root.visible,
      });
    root.position.set(a.x, a.y, a.z);
    root.rotation.set(a.pitch, a.yaw, 0, 'YXZ');
    root.visible = !a.hidden && !(strains && a.kind === 'hen' && far > SMALL);
    if (strains) root.scale.setScalar(a.scale);
  }

  function draw(a: FarmAnimal, rests: boolean) {
    const rig = bodies[a.kind].rigs[a.index]?.current;
    if (!rig || a.hidden) return;
    pose.graze = a.graze;
    pose.nibble = a.nibble;
    pose.look = a.look;
    pose.lift = a.lift;
    pose.phase = a.phase;
    pose.stride = a.stride;
    pose.run = a.run;
    pose.lieFront = a.lieFront;
    pose.lieRear = a.lieRear;
    pose.side = a.side;
    if (strains) pose.blink = lids(a, farm.time, hour % 24, still);
    rig.setPose?.(pose);
    if (rests) rig.setResting?.(farm.time, REST_SEED[a.kind] + a.index);
  }

  return {
    farm,
    /** The dark under those that lie: to be mounted in the farm's own metres. */
    shade: shade.mesh,
    young,
    /** Once a frame. `calm` is a player who asks for no motion: animals stand where the hour has them. */
    update(state: RootState, delta: number, calm: boolean) {
      const { gameDay, gameTime, gameSpeed, weather, isTabVisible } =
        useGameSimulationStore.getState();
      if (!isTabVisible) return;
      const { camera } = state;
      if (young) {
        const was = far;
        far = Math.hypot(camera.position.x - SITE[0], camera.position.z - SITE[2]);
        young.show(far);
        if (was > SMALL !== far > SMALL || far > OUT_OF_SIGHT) farm.herds.hen.forEach(place);
      }
      if (Math.hypot(camera.position.x - SITE[0], camera.position.z - SITE[2]) > OUT_OF_SIGHT) {
        away = true;
        return;
      }
      const now = gameDay * 24 + gameTime;
      const held = calm || gameSpeed <= 0;
      const leap =
        away || !(Math.abs(now - hour) < LEAP) || calm !== still || (held && weather !== sky);
      away = false;
      still = calm;
      let late = false;
      for (const kind of FARM_KINDS)
        for (const a of farm.herds[kind]) {
          const rig = bodies[kind].rigs[a.index]?.current ?? null;
          if (seen.get(a) === rig) continue;
          seen.set(a, rig);
          late = true;
        }
      if (young?.late) {
        young.late = false;
        late = true;
      }
      if (held && !leap && !late) return;
      sky = weather;
      if (leap) {
        settleFarm(farm, now, weather);
        young?.settle();
        hour = now;
      }
      if (!held) {
        hour = now;
        const seconds = Number.isFinite(delta) ? Math.min(Math.max(0, delta), 0.1) : 0;
        callers(seconds);
        const before = farm.time;
        stepFarm(farm, seconds, now, weather, visitors);
        young?.step(Math.round((farm.time - before) / FARM_STEP), visitors);
        if (farm.clucked && farm.time >= quietUntil) {
          quietUntil = farm.time + 7;
          playCritterSound('chicken');
        }
      }
      frame += 1;
      const near =
        Math.hypot(camera.position.x - SITE[0], camera.position.z - SITE[2]) < FAR ||
        held ||
        leap ||
        late;
      if (!near && frame % 2) return;
      const rests = held || frame % 4 === 0;
      shade.clear();
      for (const kind of FARM_KINDS)
        for (const a of farm.herds[kind]) {
          place(a);
          draw(a, rests);
          shade.add(a);
        }
      if (young) {
        young.draw(now % 24, calm);
        for (const y of young.young) shade.add(y.body);
      }
      shade.done();
    },
    pet(kind: FarmKind, index: number) {
      petFarmAnimal(farm, kind, index);
    },
    /** Where a heart belongs: over the animal as it stands now. */
    above(kind: FarmKind, index: number): [number, number, number] {
      const { x, y, z, down } = farm.herds[kind][index];
      return [x, y - 0.6 * down, z];
    },
    /** Every body back where it was mounted, for the page that switches this off. */
    leave() {
      for (const [root, was] of home) {
        root.position.copy(was.place);
        root.rotation.copy(was.turn);
        if (was.size) root.scale.copy(was.size);
        root.visible = was.visible;
      }
      home.clear();
      seen.clear();
      shade.dispose();
      young?.dispose();
      hour = Number.NaN;
    },
  };
}
export type FarmLife = ReturnType<typeof createFarmLife>;

/** The farm's day for the bodies that are mounted, or null while it is switched off. */
export function useFarmLife(
  on: boolean,
  bodies: Record<FarmKind, FarmBodies>,
  scales: Partial<Record<FarmKind, readonly number[]>>,
  /** ART G7: young animals, blinks, and sizes of its own for each. */
  strains = false
): FarmLife | null {
  // The refs are made once, so the first of each is the only one there is.
  const life = useMemo(() => (on ? createFarmLife(bodies, scales, strains) : null), [on, strains]);
  useEffect(() => () => life?.leave(), [life]);
  return life;
}
