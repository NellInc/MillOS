/**
 * THE HARVEST SUPPER (art E18), which the parish board has promised all along: two long
 * tables in the market square under strings of lamps, laid in the morning, sat down to
 * at five, a fiddle at the end of them, and gone the next day.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VILLAGE_X } from '../../constants/marketLayout';
import {
  SUPPER_CASK,
  SUPPER_FIDDLER,
  SUPPER_POLES,
  SUPPER_SOLIDS,
  SUPPER_TABLES,
  setRareDaySolids,
  supperSeat,
} from '../../constants/rareDayGround';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { EXTERIOR_LAMP_LENS_MATERIAL } from '../exterior/ExteriorLighting';
import { countValleyLamps } from '../exterior/ValleyLamps';
import { hollow } from '../market/holds';
import type { WorkerAppearance } from '../workers/workerTypes';
import { fromAfar, NearOrFar, RARE_THINGS, ball, groundShade, rod, type Shade } from './craft';
import { neighbour, type Guest } from './guests';
import { anybodyThere, RareCompany, type Placed } from './RareCompany';
import type { RareDayProps } from './RareDays';
import { createStage } from './stage';
import {
  dinerHands,
  fiddlerHands,
  FIDDLE,
  mugHeld,
  pourerHands,
  STRINGS_AT,
  type Diner,
} from './supperHands';
import { BULBS, LANTERNS, mug, placeOf, supperGlass, supperSpread } from './supperTable';

/** Hours: the tables stand from the first until the last; people sit between the others. */
export const SUPPER_HOURS = { laid: 5, begins: 16.8, ends: 21.7, cleared: 23.6 } as const;

interface Sitting extends Diner {
  readonly row: 0 | 1;
  readonly side: -1 | 1;
  readonly seat: number;
  readonly look: number;
}
const sits = (
  row: 0 | 1,
  side: -1 | 1,
  seat: number,
  look: number,
  talksTo: -1 | 0 | 1,
  own: number,
  claps = false
): Sitting => ({ row, side, seat, look, talksTo, own, claps });
/** Neighbours in twos and threes, with a gap here and there; seats count along x. */
export const SITTINGS: readonly Sitting[] = [
  sits(0, 1, 0, 3, -1, 0.1, true),
  sits(0, 1, 2, 10, 1, 0.52),
  sits(0, 1, 3, 1, -1, 0.97),
  sits(0, 1, 5, 6, 0, 0.3),
  sits(0, 1, 7, 13, 0, 0.74),
  sits(0, -1, 0, 2, 0, 0.62, true),
  sits(0, -1, 1, 7, 1, 0.21),
  sits(0, -1, 3, 0, 0, 0.44),
  sits(0, -1, 5, 9, 1, 0.83),
  sits(0, -1, 6, 4, -1, 0.05),
  sits(1, 1, 1, 12, 1, 0.68),
  sits(1, 1, 2, 11, -1, 0.35),
  sits(1, 1, 5, 8, 0, 0.9),
  sits(1, -1, 1, 5, 0, 0.17),
  sits(1, -1, 3, 10, 1, 0.58),
  sits(1, -1, 4, 9, -1, 0.02),
  sits(1, -1, 6, 0, 0, 0.77),
];
const { begins, ends } = SUPPER_HOURS;
/** From this sitting on, a look comes the second time and is dressed otherwise. */
const LOOKS_TWICE = 14;
const AGAIN: readonly Partial<WorkerAppearance>[] = [
  { uniformColor: '#5f7f4c', hairColor: '#6b4423', kerchief: null },
  { uniformColor: '#c9b48a', hairColor: '#8a7f73', moustache: 'clean' },
  { uniformColor: '#9a3f36', hairColor: '#b8a58c', kerchief: '#efe6d2' },
];
const GUESTS: readonly Guest[] = [
  ...SITTINGS.map((who, i): Guest => {
    const { x, z, yaw } = supperSeat(who.row, who.side, who.seat);
    const second = i >= LOOKS_TWICE;
    return {
      id: `supper-${i}`,
      // The two looks that come twice are dressed otherwise the second time.
      look: neighbour(who.look, `supper-${i}`, second ? AGAIN[i % AGAIN.length] : {}),
      at: [x, z],
      yaw: yaw + 0.05 * Math.sin(i * 5.1),
      seated: true,
      // They come by twos and threes and go the same way.
      hours: [begins + 0.4 * who.own, ends - 0.5 * (1 - who.own)],
      hands: (out, seconds) => dinerHands(out, seconds, who),
    };
  }),
  {
    id: 'supper-fiddler',
    look: neighbour(5, 'supper-fiddler', {
      uniformColor: '#e9e2cf',
      hairColor: '#3a2a1e',
      kerchief: '#a8322c',
      hat: { cut: 'cap', dye: '#4a4038' },
    }),
    at: [SUPPER_FIDDLER.x, SUPPER_FIDDLER.z],
    yaw: SUPPER_FIDDLER.yaw,
    hours: [begins + 0.3, ends - 0.2],
    hands: fiddlerHands,
  },
  {
    id: 'supper-pourer',
    look: neighbour(6, 'supper-pourer', { uniformColor: '#456a8c', apron: '#efe6d2' }),
    at: [SUPPER_CASK.x - 0.95, SUPPER_CASK.z + 0.55],
    yaw: -Math.PI / 2 - 0.3,
    hours: [begins - 0.6, ends],
    hands: pourerHands,
  },
];
const FIDDLER = SITTINGS.length;
const POURER = FIDDLER + 1;

const SHADE: readonly Shade[] = [
  ...SUPPER_TABLES.rows.flatMap(({ x, z }): Shade[] => [
    [x, z, 2.65, 0.4, 0.28, 0.42],
    [x, z - SUPPER_TABLES.bench, 2.6, 0.13, 0.16, 0.34],
    [x, z + SUPPER_TABLES.bench, 2.6, 0.13, 0.16, 0.34],
  ]),
  ...SUPPER_POLES.map(([x, z]): Shade => [x, z, 0.17, 0.17, 0.2, 0.5]),
  [SUPPER_CASK.x, SUPPER_CASK.z, 0.34, 0.28, 0.25, 0.42],
  [SUPPER_CASK.x, SUPPER_CASK.z + 0.62, 0.25, 0.2, 0.18, 0.5],
];
const MUGS = ['#a9b7ae', '#c9b08a', '#7f93a3', '#d8cfbb', '#9a6b4c'] as const;
/** Metres: past the first the lamps and the spread are gone, past the second what is in a hand. */
const SEEN = 210;
const HELD = 45;

/** A fiddle with its button at the origin, its neck along +z and its strings up. */
function fiddle(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const wood = '#8a4a20';
  ball(b, [0, 0, 0.075], [0.1, 0.022, 0.085], wood, 12);
  ball(b, [0, 0, 0.265], [0.082, 0.022, 0.075], wood, 12);
  b.box([0.115, 0.036, 0.16], [0, 0, 0.17], wood);
  ball(b, [0, 0.012, 0.09], [0.07, 0.014, 0.06], '#a05d2a', 10);
  b.box([0.03, 0.014, 0.4], [0, 0.03, 0.36], '#1d1715');
  b.box([0.045, 0.026, 0.006], [0, 0.034, 0.2], '#d9b27a');
  b.box([0.032, 0.01, 0.11], [0, 0.028, 0.075], '#1d1715');
  rod(b, [0, 0.008, 0.32], [0, 0.012, 0.57], 0.013, '#7a3f1a', 6);
  ball(b, [0, 0.002, 0.6], [0.013, 0.022, 0.026], '#7a3f1a', 8);
  for (const s of [-1, 1])
    b.box([0.035, 0.008, 0.008], [s * 0.022, 0.008, 0.57 + s * 0.012], '#1d1715');
  return b.finish({ keepIndices: true });
}
/** A bow: the frog at the origin, the stick along +z over its hair. */
function bow(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  rod(b, [0, 0.022, -0.03], [0, 0.03, 0.35], 0.0042, '#6a3517', 5);
  rod(b, [0, 0.03, 0.35], [0, 0.02, 0.7], 0.0042, '#6a3517', 5, 0.003);
  b.box([0.009, 0.0025, 0.68], [0, 0, 0.35], '#efe8d6');
  b.box([0.011, 0.022, 0.045], [0, 0.01, 0.01], '#1d1715');
  b.box([0.009, 0.022, 0.012], [0, 0.01, 0.69], '#efe8d6');
  return b.finish({ keepIndices: true });
}

const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const spot = new THREE.Vector3();
const turn = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);

export function Supper({ on, standing }: RareDayProps) {
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const spread = useRef<THREE.Group>(null);
  const middle = useMemo(() => new THREE.Vector3(VILLAGE_X + 0.2, 1, -8), []);
  const stage = useMemo(() => createStage(new THREE.Sphere(middle, 9), 170), [middle]);
  const company = useRef<readonly Placed[]>([]);
  const things = useMemo(() => {
    const table = new THREE.Mesh(supperSpread(SITTINGS), RARE_THINGS);
    table.castShadow = table.receiveShadow = true;
    const mugs = new THREE.InstancedMesh(mug(), RARE_THINGS, GUESTS.length);
    mugs.castShadow = true;
    mugs.receiveShadow = true;
    const dye = new THREE.Color();
    GUESTS.forEach((_, i) => mugs.setColorAt(i, dye.set(MUGS[(i * 3) % MUGS.length])));
    mugs.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.2, 1, -8), 7);
    const glass = new THREE.InstancedMesh(
      supperGlass(),
      EXTERIOR_LAMP_LENS_MATERIAL,
      BULBS.length + LANTERNS.length
    );
    BULBS.forEach((at, i) => glass.setMatrixAt(i, matrix.makeTranslation(...at)));
    LANTERNS.forEach(([x, y, z], i) =>
      glass.setMatrixAt(
        BULBS.length + i,
        matrix.makeScale(0.52, 0.8, 0.52).setPosition(x, y + 0.1, z)
      )
    );
    glass.computeBoundingSphere();
    const violin = new THREE.Mesh(fiddle(), RARE_THINGS);
    const stick = new THREE.Mesh(bow(), RARE_THINGS);
    const [x, y, z] = FIDDLE.along;
    violin.position.set(...FIDDLE.chin);
    violin.quaternion.setFromRotationMatrix(
      matrix.lookAt(new THREE.Vector3(x, y, z), new THREE.Vector3(), new THREE.Vector3(0.18, 1, 0))
    );
    violin.castShadow = stick.castShadow = true;
    for (const [mesh, name] of [
      [table, 'rare-supper'],
      [mugs, 'rare-supper-mugs'],
      [glass, 'rare-supper-lamps'],
      [violin, 'rare-fiddle'],
      [stick, 'rare-fiddle-bow'],
    ] as const) {
      mesh.name = name;
      mesh.raycast = () => {};
    }
    // From the other end of the village the tables are plainer, and nobody's mug can be seen.
    const afar = new THREE.Mesh(fromAfar([{ shape: table.geometry }], 0.07), RARE_THINGS);
    afar.name = 'rare-supper-afar';
    afar.castShadow = afar.receiveShadow = true;
    afar.raycast = () => {};
    return { table, mugs, glass, violin, stick, afar, shade: groundShade(SHADE) };
  }, []);
  const detail = useMemo(
    () => new NearOrFar(middle, [things.table, things.mugs], [things.afar], things.glass),
    [middle, things]
  );
  useEffect(
    () => () => {
      for (const mesh of Object.values(things)) mesh.geometry.dispose();
      detail.dispose();
      things.mugs.dispose();
      things.glass.dispose();
      (things.shade.material as THREE.Material).dispose();
      setRareDaySolids([]);
      standing(false);
      countValleyLamps();
    },
    [things, detail, standing]
  );

  const laid = useRef(false);
  useFrame(({ camera }, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    const hour = ((clock.hour % 24) + 24) % 24;
    const { laid: from, cleared } = SUPPER_HOURS;
    // The tables wait until the last of them has gone.
    const wanted = (on && hour >= from && hour < cleared) || anybodyThere(company.current);
    const out = stage.step(wanted, camera, clock.cut);
    standing(out);
    detail.step(camera.position);
    if (spread.current) spread.current.visible = out && camera.position.distanceTo(middle) < SEEN;
    if (out === laid.current) return;
    laid.current = out;
    setRareDaySolids(out ? SUPPER_SOLIDS : []);
    // The valley's lamps are counted again, so that these light the tables too.
    countValleyLamps();
  });

  const after = useCallback(
    (people: readonly Placed[], seconds: number, eye: THREE.Vector3) => {
      company.current = people;
      const { mugs, violin, stick } = things;
      SITTINGS.forEach((who, i) => {
        const { mug: at } = placeOf(who.row, who.side, who.seat);
        const { stage: seat, left, root } = people[i];
        place.set(...at);
        let yaw = who.side > 0 ? Math.PI : 0;
        const held = seat.shown && left && root ? mugHeld(seconds, who) : 0;
        if (held > 0 && left && root) {
          hollow(left, spot);
          spot.x -= VILLAGE_X;
          spot.y -= 0.055;
          place.lerp(spot, held);
          yaw += 0.35 * held;
        }
        turn.setFromAxisAngle(UP, yaw);
        // It is tipped as it comes to the mouth.
        const tipped = Math.max(0, Math.min(1, (place.y - 0.98) / 0.12)) * held;
        if (tipped > 0) turn.multiply(tilt.setFromAxisAngle(X, -0.5 * tipped));
        mugs.setMatrixAt(i, matrix.compose(place, turn, one));
      });
      for (const i of [FIDDLER, POURER]) mugs.setMatrixAt(i, GONE);
      const pourer = people[POURER];
      if (pourer.stage.shown && pourer.left && pourer.root) {
        hollow(pourer.left, spot);
        place.set(spot.x - VILLAGE_X, spot.y - 0.1, spot.z);
        turn.setFromAxisAngle(UP, pourer.guest.yaw);
        mugs.setMatrixAt(POURER, matrix.compose(place, turn, JUG));
      }
      mugs.instanceMatrix.needsUpdate = true;

      const { root, right, stage: plays } = people[FIDDLER];
      violin.visible = stick.visible =
        plays.shown && !!root && !!right && eye.distanceTo(middle) < HELD;
      if (!root || !right || !violin.visible) return;
      if (violin.parent !== root) root.add(violin, stick);
      root.worldToLocal(hollow(right, spot));
      place.set(...STRINGS_AT).sub(spot);
      stick.position.copy(spot);
      stick.quaternion.setFromUnitVectors(AHEAD, place.normalize());
    },
    [things, middle]
  );
  const open = useCallback(() => on && stage.shown, [on, stage]);

  return (
    <>
      <group ref={spread} name="rare-supper-spread" position-x={VILLAGE_X} visible={false}>
        <primitive object={things.table} dispose={null} />
        <primitive object={things.afar} dispose={null} />
        <primitive object={things.mugs} dispose={null} />
        <primitive object={things.glass} dispose={null} />
        <primitive object={things.shade} dispose={null} />
      </group>
      <RareCompany guests={GUESTS} middle={middle} clock={clock} on={open} after={after} />
    </>
  );
}
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);
const JUG = new THREE.Vector3(1.9, 2.1, 1.9);
const X = new THREE.Vector3(1, 0, 0);
const tilt = new THREE.Quaternion();
