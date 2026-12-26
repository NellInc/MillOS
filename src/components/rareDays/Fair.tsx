/**
 * THE FAIR (art E18): a travelling roundabout, the old showman's engine that brought it
 * and drives its lights, and a hoopla stall, on the empty north side of the square for
 * one day.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VILLAGE_X } from '../../constants/marketLayout';
import {
  FAIR_ENGINE,
  FAIR_HOOPLA,
  FAIR_POLES,
  FAIR_RIDE,
  FAIR_SOLIDS,
  setRareDaySolids,
} from '../../constants/rareDayGround';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { EXTERIOR_LAMP_LENS_MATERIAL } from '../exterior/ExteriorLighting';
import { countValleyLamps } from '../exterior/ValleyLamps';
import { fromAfar, NearOrFar, RARE_THINGS, groundShade, type Shade } from './craft';
import {
  driverHands,
  rideAngle,
  rideRise,
  riderHands,
  throwerHands,
  watcherHands,
  type Watching,
  SITS,
} from './fairHands';
import {
  fairFlags,
  gallopingHorse,
  hoopla,
  HOOPLA_BULB,
  MOUNTS,
  RARE_BRASS,
  RIDE,
  RIDE_BULBS,
  rideThatStands,
  rideThatTurns,
} from './fairShapes';
import { neighbour, type Guest } from './guests';
import { anybodyThere, RareCompany, SECONDS, type Placed } from './RareCompany';
import type { RareDayProps } from './RareDays';
import { Plumes } from '../trouble/Plumes';
import { plumeSource, type PlumeStyle } from '../trouble/plume';
import {
  CHIMNEY,
  ENGINE_BULBS,
  engineThatStands,
  FLYWHEEL,
  flywheel,
  FOOTPLATE,
} from './showmansEngine';
import { createStage } from './stage';

/** Hours: it stands from the first until the last; people are there between the others. */
export const FAIR_HOURS = { up: 6, opens: 9.8, closes: 20.8, down: 23 } as const;
const { opens, closes } = FAIR_HOURS;
/** Metres past which the horses and the rest are gone. */
const SEEN = 260;

/** Who rides, and on which of the outer horses. */
const RIDERS = [
  [0, 4],
  [2, 9],
  [3, 2],
  [5, 0],
  [7, 6],
  [8, 10],
] as const;
/** The seat over the middle of a horse, less the height of a chair. */
const SEAT = 0.2 - 0.42;
const FACES = (x: number, z: number, atX: number, atZ: number) => Math.atan2(atX - x, atZ - z);
const watcher = (
  i: number,
  look: number,
  x: number,
  z: number,
  [toX, toZ]: readonly [number, number],
  kind: Watching,
  beside: -1 | 0 | 1,
  from = 0,
  until = 0
): Guest => ({
  id: `fair-${i}`,
  look: neighbour(look, `fair-${i}`),
  at: [x, z],
  yaw: FACES(x, z, toX, toZ),
  hours: [opens + from, closes - until],
  hands: watcherHands(kind, (i * 0.37) % 1, beside),
});
const RIDE_AT = [FAIR_RIDE.x, FAIR_RIDE.z] as const;
const ENGINE_AT = [4.2, -7.6] as const;
const GUESTS: readonly Guest[] = [
  ...RIDERS.map(([, look], i): Guest => {
    return {
      id: `fair-rider-${i}`,
      look: neighbour(look, `fair-rider-${i}`),
      at: [FAIR_RIDE.x, FAIR_RIDE.z],
      y: RIDE.horse + SEAT,
      yaw: 0,
      seated: true,
      around: 2.6,
      hours: [opens + 0.2 + i * 0.03, closes - 0.1 - i * 0.03],
      hands: riderHands((i * 0.41 + 0.13) % 1),
    };
  }),
  watcher(0, 8, -5.35, -6.2, RIDE_AT, 'clasped', 1),
  watcher(1, 7, -5.55, -7.05, RIDE_AT, 'folded', -1),
  watcher(2, 1, 3.3, -5.55, ENGINE_AT, 'points', -1, 0.6, 1),
  watcher(3, 11, 4.2, -5.4, ENGINE_AT, 'hips', 1, 0.6, 1),
  watcher(4, 12, 0.75, -5.35, RIDE_AT, 'waves', 0, 0.2, 0.6),
  {
    id: 'fair-thrower',
    look: neighbour(5, 'fair-thrower', { uniformColor: '#3f6f8c' }),
    at: [8.05, -6.0],
    yaw: FACES(8.05, -6.0, FAIR_HOOPLA.x, FAIR_HOOPLA.z),
    hours: [opens + 0.3, closes - 0.5],
    hands: throwerHands,
  },
  watcher(6, 13, 8.95, -5.85, [FAIR_HOOPLA.x, FAIR_HOOPLA.z], 'folded', 1, 0.3, 0.5),
  {
    id: 'fair-hoopla',
    look: neighbour(3, 'fair-hoopla', { apron: '#8e3425', hat: { cut: 'cap', dye: '#3c4a44' } }),
    at: [FAIR_HOOPLA.x - 0.62, FAIR_HOOPLA.z + 0.2],
    yaw: -0.15,
    hours: [opens - 0.4, closes + 0.1],
    hands: watcherHands('hips', 0.6, 1),
  },
  {
    id: 'fair-driver',
    look: neighbour(1, 'fair-driver', {
      uniformColor: '#34506e',
      pantsColor: '#34506e',
      kerchief: '#b03a30',
      hairStyle: 'short',
      hat: { cut: 'cap', dye: '#23262b' },
    }),
    at: [FOOTPLATE[0], FOOTPLATE[2]],
    y: FOOTPLATE[1],
    yaw: -Math.PI / 2,
    hours: [opens - 0.6, closes + 0.2],
    hands: driverHands,
  },
];

/** A little coal smoke, which the west wind takes over the roofs. */
const COAL: PlumeStyle = {
  puffs: 26,
  life: 5.5,
  speed: [0.85, 0.95, 0.12],
  drag: 0.35,
  pull: 0,
  size: [0.13, 0.85],
  stretch: 1.05,
  wander: 0.4,
  mouth: 0.05,
  alpha: 0.42,
  fade: 1.1,
  from: '#77726c',
  to: '#e4dfd6',
  light: 0.8,
};
const SHADE: readonly Shade[] = [
  [FAIR_RIDE.x, FAIR_RIDE.z, 3.1, 3.1, 0.35, 0.55],
  [FAIR_HOOPLA.x, FAIR_HOOPLA.z, 1.1, 1.1, 0.25, 0.5],
  [FAIR_ENGINE.x + 0.1, FAIR_ENGINE.z, 2.1, 0.75, 0.45, 0.4],
  ...FAIR_POLES.map(([x, z]): Shade => [x, z, 0.19, 0.19, 0.16, 0.5]),
];
/** Dapple grey, cream, white, a chestnut or two. */
const COATS = ['#ffffff', '#f3dfc0', '#e9ebee', '#d59a6a', '#fff4e2', '#c6c9cf'] as const;
const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

const rise = (angle: number, phase: number) => RIDE.horse + RIDE.rise * rideRise(angle, phase);

function dyed(shape: THREE.BufferGeometry, dye: THREE.Color): THREE.BufferGeometry {
  const { color } = shape.attributes;
  for (let i = 0; i < color.count; i++)
    color.setXYZ(i, color.getX(i) * dye.r, color.getY(i) * dye.g, color.getZ(i) * dye.b);
  return shape;
}

function carry(guest: Guest, seconds: number, root: THREE.Group) {
  const i = GUESTS.indexOf(guest);
  const rider = RIDERS[i];
  if (!rider) return;
  const { radius, angle, phase } = MOUNTS[rider[0]];
  const gone = rideAngle(seconds);
  const a = angle + gone;
  // In the saddle, which is behind the pole, facing outward.
  const [c, s] = [Math.cos(a), Math.sin(a)];
  root.position.set(
    VILLAGE_X + FAIR_RIDE.x + c * (radius - SITS.in) + s * SITS.behind,
    rise(gone, phase) + SEAT,
    FAIR_RIDE.z + s * (radius - SITS.in) - c * SITS.behind
  );
  root.rotation.y = Math.PI / 2 - a;
}

export function Fair({ on, standing }: RareDayProps) {
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const middle = useMemo(() => new THREE.Vector3(VILLAGE_X + 1, 2, -8), []);
  const stage = useMemo(() => createStage(new THREE.Sphere(middle, 11), 190), [middle]);
  const company = useRef<readonly Placed[]>([]);
  const parts = useMemo(() => {
    const things = new PlotGeometry();
    const metal = new PlotGeometry();
    rideThatStands(things, metal);
    engineThatStands(things, metal);
    hoopla(things, metal);
    fairFlags(things);
    const group = new THREE.Group();
    group.name = 'rare-fair';
    group.position.x = VILLAGE_X;
    const rotor = new THREE.Group();
    rotor.position.set(FAIR_RIDE.x, 0, FAIR_RIDE.z);
    const add = (
      name: string,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      to: THREE.Object3D,
      casts = true
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      mesh.raycast = () => {};
      to.add(mesh);
      return mesh;
    };
    const all = things.finish({ keepIndices: true });
    const shiny = metal.finish({ keepIndices: true });
    const whole: THREE.Object3D[] = [
      add('rare-fair-things', all, RARE_THINGS, group),
      add('rare-fair-brass', shiny, RARE_BRASS, group, false),
    ];
    const { deck, poles } = rideThatTurns();
    whole.push(
      add('rare-fair-deck', deck, RARE_THINGS, rotor),
      add('rare-fair-poles', poles, RARE_BRASS, rotor, false)
    );
    const wheel = add('rare-fair-flywheel', flywheel(), RARE_THINGS, group);
    wheel.position.set(...FLYWHEEL);
    const horses = new THREE.InstancedMesh(gallopingHorse(), RARE_THINGS, MOUNTS.length);
    horses.name = 'rare-fair-horses';
    horses.castShadow = horses.receiveShadow = true;
    horses.raycast = () => {};
    const dye = new THREE.Color();
    MOUNTS.forEach((_, i) => horses.setColorAt(i, dye.set(COATS[(i * 5 + 1) % COATS.length])));
    horses.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 3.6);
    rotor.add(horses);
    // From the other end of the village all that stands is one shape, and all that turns another.
    const horse = fromAfar([{ shape: horses.geometry }], 0.12);
    const still = fromAfar([
      { shape: all },
      { shape: shiny },
      { shape: wheel.geometry, at: new THREE.Matrix4().makeTranslation(...FLYWHEEL) },
    ]);
    const turning = mergeGeometries([
      fromAfar([{ shape: deck }]),
      fromAfar([{ shape: poles }], 0.07),
      ...MOUNTS.map(({ radius, angle, phase }, i) => {
        place.set(Math.cos(angle) * radius, rise(0, phase), Math.sin(angle) * radius);
        const at = matrix.compose(place, turn.setFromAxisAngle(UP, -angle), one).clone();
        horses.getColorAt(i, dye);
        return dyed(horse.clone().applyMatrix4(at), dye);
      }),
    ]);
    const bulbs = [...RIDE_BULBS, ...ENGINE_BULBS, HOOPLA_BULB];
    const glass = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.054, 9, 7),
      EXTERIOR_LAMP_LENS_MATERIAL,
      bulbs.length
    );
    bulbs.forEach((at, i) => glass.setMatrixAt(i, matrix.makeTranslation(...at)));
    glass.computeBoundingSphere();
    glass.name = 'rare-fair-lamps';
    glass.raycast = () => {};
    const shade = groundShade(SHADE);
    group.add(rotor, glass, shade);
    whole.push(wheel, horses);
    const plain = [
      add('rare-fair-afar', still, RARE_THINGS, group),
      add('rare-fair-ride-afar', turning, RARE_THINGS, rotor),
    ];
    const detail = new NearOrFar(middle, whole, plain, glass);
    return { shade, group, rotor, wheel, horses, glass, detail };
  }, [middle]);
  useEffect(
    () => () => {
      parts.group.traverse((part) => {
        if ((part as THREE.Mesh).isMesh) (part as THREE.Mesh).geometry.dispose();
      });
      parts.detail.dispose();
      parts.horses.dispose();
      parts.glass.dispose();
      (parts.shade.material as THREE.Material).dispose();
      setRareDaySolids([]);
      standing(false);
      countValleyLamps();
    },
    [parts, standing]
  );

  const smoke = useMemo(() => {
    const source = plumeSource(COAL, 0.3);
    source.x = VILLAGE_X + CHIMNEY[0];
    source.y = CHIMNEY[1];
    source.z = CHIMNEY[2];
    return [source];
  }, []);
  const laid = useRef(false);
  useFrame(({ camera }, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    const hour = ((clock.hour % 24) + 24) % 24;
    const wanted =
      (on && hour >= FAIR_HOURS.up && hour < FAIR_HOURS.down) || anybodyThere(company.current);
    const out = stage.step(wanted, camera, clock.cut);
    standing(out);
    const { group, rotor, wheel, horses } = parts;
    group.visible = out && camera.position.distanceTo(middle) < SEEN;
    smoke[0].strength = group.visible && hour >= opens - 1 && hour < closes + 0.6 ? 1 : 0;
    smoke[0].time = clock.hour * SECONDS;
    if (group.visible) {
      const far = parts.detail.step(camera.position);
      const running = hour >= opens && hour < closes + 0.1;
      const gone = running ? rideAngle(clock.hour * SECONDS) : 0;
      rotor.rotation.y = -gone;
      for (let i = 0; i < MOUNTS.length && !far; i++) {
        const { radius, angle, phase } = MOUNTS[i];
        place.set(Math.cos(angle) * radius, rise(gone, phase), Math.sin(angle) * radius);
        horses.setMatrixAt(i, matrix.compose(place, turn.setFromAxisAngle(UP, -angle), one));
      }
      if (!far) horses.instanceMatrix.needsUpdate = true;
      // About two turns of the flywheel a second while there is a load on it.
      wheel.rotation.z = running ? -((clock.hour * SECONDS * 7.5) % (Math.PI * 2)) : 0;
    }
    if (out === laid.current) return;
    laid.current = out;
    setRareDaySolids(out ? FAIR_SOLIDS : []);
    countValleyLamps();
  });
  const after = useCallback((people: readonly Placed[]) => {
    company.current = people;
  }, []);
  const open = useCallback(() => on && stage.shown, [on, stage]);
  return (
    <>
      <primitive object={parts.group} dispose={null} />
      <Plumes name="rare-fair-smoke" sources={smoke} capacity={COAL.puffs} />
      <RareCompany
        guests={GUESTS}
        middle={middle}
        clock={clock}
        on={open}
        after={after}
        carry={carry}
      />
    </>
  );
}
