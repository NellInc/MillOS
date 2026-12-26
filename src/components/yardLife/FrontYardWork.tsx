import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXTERIOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { STACK_HALF, STACK_SLOTS } from '../../constants/yardLifeLayout';
import { artOn } from '../../runtime/artSwitches';
import type { PresentedClock } from '../../simulation/presentedClock';
import {
  beatOf,
  createCrewPose,
  createPalletTruckPose,
  LOAD_COUNT_STOPS,
  PALLET_TRUCK,
  sampleBeat,
  samplePalletTruck,
  receivingTalkAt,
  sampleReceivingCrew,
  sampleWestCrew,
  stackPlace,
  TRAILER_CHECK_STOPS,
  YARD_STACKS,
} from '../../simulation/yardCrew';
import { passByHidden } from '../../utils/passByHidden';
import { WorkerModel } from '../models/WorkerModel';
import { WET_DAY } from '../wetDay/wetDayPlan';
import { getWorkerAppearance } from '../workers/workerTypes';
import { EMPTY_PALLET, palletTone, singlePalletGeometry } from './palletStacks';
import { palletTruckBody, palletTruckHandle } from './palletTruck';
import { createMotion, inSight, placeExtra, type Extra } from './peopleOnFoot';
import { YARD_GOODS } from './valleyMaterials';
import { letOut, valleyTrafficNow, type SolidVehicle } from './valleyTrafficNow';
import { WestYard } from './WestYard';
import { yardPaintGeometry } from './yardPaint';
import { createYardTalk, talkInYard } from './yardTalk';

const GROUND = EXTERIOR_LAYERS.ground;
/** Standard seconds in an hour of the plant's day. */
const SECONDS = 120;
/** The middle of their working place. */
const MIDDLE = { x: -36.3, z: 57.9 } as const;
const PALLETS = YARD_STACKS.reduce((sum, count) => sum + count, 0);

const YARD_PAINT = new THREE.MeshStandardMaterial({
  name: 'front-yard-paint',
  vertexColors: true,
  transparent: true,
  roughness: 0.78,
  metalness: 0,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
});

/** The pallet truck without its handle: half its size, and its middle ahead of the load wheels. */
const TRUCK_BODY = { halfLength: 0.7, halfWidth: 0.34, middle: 0.53 } as const;
const solid = (halfLength: number, halfWidth: number): SolidVehicle => ({
  x: 0,
  z: 0,
  yaw: 0,
  halfLength,
  halfWidth,
  present: false,
  speed: 0,
});

const WEST_CREW = [0, 1, 2, 3] as const;
const matrix = new THREE.Matrix4();
const turn = new THREE.Matrix4();
const tint = new THREE.Color();

/** The mill's yard kit: the livery green, a pale vest and a clipboard where there is counting to do. */
function appearanceOf(id: string, colour: string, counts: boolean) {
  const base = getWorkerAppearance('Operator', colour, id);
  return {
    ...base,
    hasHearingProtection: false,
    hasGloves: !counts,
    ...(counts ? { tool: 'clipboard' as const, workAction: 'stocktake' as const } : null),
    // Drawn from the name alone, the clerk's fair hair did not go with the rest of him.
    ...(id === 'yard-goods-in' ? { hairColor: '#1c1411' } : null),
  };
}

/** How dark the patch under somebody's boots is (`MoverShade.tsx`): told to their body, once it is there. */
function footShade(root: THREE.Object3D, share: number) {
  const known = root.userData.body as THREE.Object3D | undefined;
  if (known?.parent) return;
  const body = root.getObjectByName('authored-worker');
  root.userData.body = body;
  if (body) body.userData.footShade = share;
}

export function FrontYardWork({
  clock,
  people,
  reducedMotion,
  children,
}: {
  clock: PresentedClock;
  people: boolean;
  reducedMotion: boolean;
  /** Anybody else the player has to walk round (`personalSpace.ts` looks in this group). */
  children?: ReactNode;
}) {
  const shapes = useMemo(
    () => ({
      pallet: singlePalletGeometry(),
      truck: palletTruckBody(),
      handle: palletTruckHandle(),
      paint: yardPaintGeometry(),
    }),
    []
  );
  useEffect(() => () => Object.values(shapes).forEach((g) => g.dispose()), [shapes]);

  const stacks = useRef<THREE.InstancedMesh>(null);
  const truck = useRef<THREE.Group>(null);
  const handle = useRef<THREE.Mesh>(null);
  const roots = useRef<(THREE.Group | null)[]>([]);
  const jack = useMemo(createPalletTruckPose, []);
  const extras = useMemo<(Extra & { readonly id: string })[]>(
    () =>
      (
        [
          ['yard-pallets', '#3d5a4c', false],
          ['yard-trailer-check', '#4a5a68', true],
          ['yard-load-count', '#5b4a3c', true],
          // The receiving yard's two and the west yard's four. ART endYard: `[]` goes when endYard is on for good.
          ...(artOn('endYard')
            ? ([
                ['yard-fitter', '#2f4a63', false],
                ['yard-goods-in', '#6a5636', true],
                // The west yard's four, among its boxes and stacks.
                ['yard-tally', '#56616b', true],
                ['yard-packer', '#3d5a4c', false],
                ['yard-foreman', '#6b4038', false],
                ['yard-shunter', '#2f4a63', false],
              ] as const)
            : []),
        ] as const
      ).map(([id, colour, counts], i) => ({
        id,
        appearance: appearanceOf(id, colour, counts),
        // endYard's six are plain figures from 36 m on: two draws for a body instead of seven.
        motion: { ...createMotion(1.7 + i * 2.31), ...(i > 2 ? { farSooner: 2.2 } : null) },
        pose: createCrewPose(),
      })),
    []
  );
  const talks = useMemo(() => [createYardTalk(), createYardTalk()] as const, []);
  /** Where every stack was last drawn, so a stack nobody moves costs nothing. */
  const drawn = useRef('');
  /** Each stack and the truck, for whoever walks or drives a forklift here. */
  const solids = useMemo(
    () => ({
      stacks: YARD_STACKS.map(() => solid(STACK_HALF.along, STACK_HALF.across)),
      truck: solid(TRUCK_BODY.halfLength, TRUCK_BODY.halfWidth),
    }),
    []
  );
  useEffect(() => {
    valleyTrafficNow.yard = [...solids.stacks, solids.truck];
    return () => {
      valleyTrafficNow.yard = [];
    };
  }, [solids]);

  useEffect(() => {
    const mesh = stacks.current;
    if (!mesh) return;
    // The whole of their working place, so a moved stack is never culled by where it was.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(MIDDLE.x, 0.6, MIDDLE.z), 6);
    for (let i = 0; i < PALLETS; i++) mesh.setColorAt(i, palletTone(300 + i, tint));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);

  useFrame(({ camera }) => {
    const seconds = clock.hour * SECONDS;
    samplePalletTruck(seconds, jack, extras[0].pose);
    const eye = camera.position;
    const away = Math.hypot(eye.x - MIDDLE.x, eye.y, eye.z - MIDDLE.z);
    const seen = inSight(eye, MIDDLE.x, MIDDLE.z, 170);
    // From the opening view a stack's own shadow is a line of pixels.
    const shadows = away < 60;
    sampleBeat(beatOf(TRAILER_CHECK_STOPS), seconds, extras[1].pose);
    sampleBeat(beatOf(LOAD_COUNT_STOPS), seconds, extras[2].pose);
    if (extras.length > 3) {
      sampleReceivingCrew(0, seconds, extras[3].pose);
      sampleReceivingCrew(1, seconds, extras[4].pose);
      const into = receivingTalkAt(seconds);
      talkInYard(talks[0], extras[3].motion, 'tells', into);
      talkInYard(talks[1], extras[4].motion, 'writes', into);
      for (const who of WEST_CREW) sampleWestCrew(who, seconds, extras[5 + who].pose);
    }
    extras.forEach((extra, i) => {
      const root = roots.current[i];
      // The west yard's four are a few pixels from the main view, and not worth three draws each.
      const most = i > 4 ? 75 : 110;
      // The receiving yard's two walk in the hall's own shade for most of the day.
      const inShade = i === 3 || i === 4;
      const shade = inShade ? 36 : 60;
      // Where no sun falls, the dark under their boots is as soft as all else there.
      if (root && inShade) footShade(root, 0.5);
      if (root) placeExtra(root, extra, GROUND, clock, camera.position, reducedMotion, most, shade);
    });
    const body = truck.current;
    if (body && handle.current) {
      body.visible = seen;
      body.position.set(jack.x, GROUND, jack.z);
      body.rotation.y = jack.yaw;
      handle.current.rotation.y = jack.steer;
      handle.current.visible = shadows;
      (body.children[0] as THREE.Mesh).castShadow = shadows;
    }
    if (stacks.current) {
      stacks.current.visible = seen;
      stacks.current.castShadow = shadows;
    }
    placeStacks(seconds);
    solids.truck.x = jack.x + Math.sin(jack.yaw) * TRUCK_BODY.middle;
    solids.truck.z = jack.z + Math.cos(jack.yaw) * TRUCK_BODY.middle;
    solids.truck.yaw = jack.yaw;
    for (const each of valleyTrafficNow.yard) letOut(each, eye);
  }, -1);

  /** The stacks on the ground, and the one on the forks. */
  const placeStacks = (seconds: number) => {
    const mesh = stacks.current;
    if (!mesh) return;
    let key = '';
    for (let i = 0; i < YARD_STACKS.length; i++)
      key +=
        jack.carrying === i ? `${jack.x},${jack.z},${jack.lift};` : `${stackPlace(i, seconds)};`;
    if (key === drawn.current) return;
    drawn.current = key;
    let at = 0;
    for (let i = 0; i < YARD_STACKS.length; i++) {
      const carried = jack.carrying === i;
      const slot = STACK_SLOTS[stackPlace(i, seconds)];
      const yaw = carried ? jack.yaw : (-slot.forks * Math.PI) / 2;
      const x = carried ? jack.x + Math.sin(yaw) * PALLET_TRUCK.load : slot.x;
      const z = carried ? jack.z + Math.cos(yaw) * PALLET_TRUCK.load : slot.z;
      const y = GROUND + (carried ? jack.lift * PALLET_TRUCK.lift : 0);
      solids.stacks[i].x = x;
      solids.stacks[i].z = z;
      solids.stacks[i].yaw = yaw;
      turn.makeRotationY(yaw);
      for (let k = 0; k < YARD_STACKS[i]; k++) {
        matrix.makeTranslation(
          0.024 * Math.sin(i * 5 + k * 2.3),
          k * EMPTY_PALLET.height,
          0.024 * Math.cos(i * 3 + k * 1.9)
        );
        matrix.premultiply(turn);
        matrix.elements[12] += x;
        matrix.elements[13] += y;
        matrix.elements[14] += z;
        mesh.setMatrixAt(at++, matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return (
    <group name="front-yard-work" ref={passByHidden}>
      <mesh
        name="front-yard-paint"
        position-y={EXTERIOR_LAYERS.groundOverlay}
        geometry={shapes.paint}
        material={YARD_PAINT}
        renderOrder={RENDER_ORDER.floorMarkings + 1}
        receiveShadow
      />
      <instancedMesh
        ref={stacks}
        name="front-yard-stacks"
        args={[shapes.pallet, YARD_GOODS, PALLETS]}
        userData={{ noStaticBatch: true }}
        castShadow
        receiveShadow
      />
      <group ref={truck} name="front-yard-pallet-truck" userData={{ noStaticBatch: true }}>
        <mesh geometry={shapes.truck} material={YARD_GOODS} castShadow receiveShadow />
        <mesh
          ref={handle}
          position-z={PALLET_TRUCK.hinge}
          geometry={shapes.handle}
          material={YARD_GOODS}
          castShadow
        />
      </group>
      {people &&
        extras.map((extra, i) => (
          <group
            key={i}
            name="yard-person"
            ref={(root) => {
              roots.current[i] = root;
            }}
            userData={{ noStaticBatch: true }}
          >
            {WET_DAY ? (
              // By this name their oilskin finds them (`RainWear.tsx`).
              <group name={extra.id}>
                <WorkerModel appearance={extra.appearance} motion={extra.motion} />
              </group>
            ) : (
              <WorkerModel appearance={extra.appearance} motion={extra.motion} />
            )}
          </group>
        ))}
      {artOn('endYard') && <WestYard />}
      {children}
    </group>
  );
}
