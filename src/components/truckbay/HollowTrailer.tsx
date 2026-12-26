/**
 * The hollow trailer's parts in the scene (art entry D5; shapes in
 * `hollowTrailerParts.ts`, pallets in `trailerCargo.ts`):
 *
 *   HollowTruckTrailer     the box a lorry tows, with doors that open on a floor and a load
 *   HollowParkedTrailers   dropped trailers with their haulier's boards, still or moved
 *
 * The inside is drawn only for an eye that could see in, so a closed trailer
 * costs nothing it did not cost before.
 */
import { useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Suspense, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { DECAL_OFFSET } from '../../constants/renderLayers';
import { useDispatchSackProduct } from '../../hooks/useSackProduct';
import { artOn } from '../../runtime/artSwitches';
import { plantTimeScale } from '../../simulation/pace';
import { forkliftCargoStation } from '../../stores/forkliftCargoStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import {
  FLOUR_STRIPE_MATERIAL,
  getFlourPalletGeometry,
  getFlourSackMaterial,
  PALLET_PRINT_ALPHA_TEST,
} from '../../utils/flourSacks';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { getMillPalletSacks, getMillSackMaterial } from '../../utils/millSack';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { applyWorldSurface } from '../../utils/worldSurface';
import { SuppliesLoad } from '../models/forkliftLoads';
import {
  BUSINESS_BRANDS,
  heritagePrintSize,
  type BusinessBrandKind,
} from '../scenery/HeritageSignage';
import { useDrawnFromTheStart } from './drawnFromTheStart';
import {
  HOLLOW_DOOR,
  HOLLOW_REAR_LAMPS,
  HOLLOW_TRAILER,
  hollowTrailerLining,
  hollowTrailerSkin,
  joinParts,
  parkedTrailerMatte,
  parkedTrailerMetal,
  placedTrailerDoors,
  TRAILER_AXLE_Z,
  TRAILER_CARGO_SLOTS,
  TRAILER_FORK_SLOT_Z,
  trailerDaylight,
  trailerDoorLeaf,
  trailerDoorMatrix,
  type HollowLamp,
} from './hollowTrailerParts';
import { lorryTrailerMatte, lorryTrailerMetal, lorryTrailerSkin } from './trailerNeck';
import {
  createOutboundMemory,
  inboundPalletShown,
  outboundBlock,
  PALLET_SETTLE_SECONDS,
  palletSettle,
  stepOutboundMemory,
} from './trailerCargo';

/**
 * The lining: matt board and steel, its light baked in its vertex colours.
 * `vehicle` is sampled in the object's own metres, so nothing swims as it moves.
 */
const LINING_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'hollow-trailer-lining',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
  }),
  'vehicle'
);
const TIMBER_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'trailer-pallet-timber',
    color: '#90704b',
    vertexColors: true,
    roughness: 0.88,
  }),
  'vehicle'
);
const INK_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'trailer-pallet-ink',
  color: '#39352d',
  map: FLOUR_STRIPE_MATERIAL.map,
  roughness: 0.95,
  alphaTest: PALLET_PRINT_ALPHA_TEST,
  polygonOffset: true,
  polygonOffsetFactor: FLOUR_STRIPE_MATERIAL.polygonOffsetFactor,
  polygonOffsetUnits: FLOUR_STRIPE_MATERIAL.polygonOffsetUnits,
});

/** Beyond this the doorway is a few pixels, and the lining and load are not drawn. */
const INSIDE_SEEN_METRES = 90;
/** Beyond this from the doorway each pallet of sacks is drawn as its plain shape. */
const LOAD_PLAIN_METRES = 24;

/** Whether an eye at trailer-local (x, y, z) could see through the open back. */
export function seesInside(x: number, y: number, z: number): boolean {
  const { mouthZ, halfWidth, ceilingY } = HOLLOW_TRAILER;
  if (z < mouthZ) return x * x + (z - mouthZ) ** 2 < INSIDE_SEEN_METRES ** 2;
  return z < 0 && Math.abs(x) < halfWidth && y < ceilingY;
}

/** What a lorry's trailer needs from the lorry that tows it. */
export interface HollowTruckTrailerProps {
  readonly stateRef: MutableRefObject<{
    readonly x: number;
    readonly z: number;
    readonly rotation: number;
    readonly trailerAngle: number;
    readonly doorOpenAmount: number;
  }>;
  readonly skin: THREE.Material;
  readonly metal: THREE.Material;
  /** A matt material that reads vertex colours. */
  readonly matte: THREE.Material;
  readonly lamps: Readonly<Record<HollowLamp, THREE.Material>>;
  /** Which load its doors open on: flour going out, supplies coming in, or nothing. */
  readonly cargo: 'flour' | 'supplies' | null;
}

const lampGeometry = (() => {
  const made = new Map<HollowLamp, THREE.BufferGeometry>();
  return (lamp: HollowLamp): THREE.BufferGeometry => {
    let geometry = made.get(lamp);
    if (!geometry) {
      geometry = joinParts(
        HOLLOW_REAR_LAMPS.filter((part) => part.lamp === lamp).map(
          ({ scale: [w, h, d], position: [x, y, z] }) =>
            new THREE.BoxGeometry(w, h, d).translate(x, y, z)
        ),
        `hollow-trailer-lamp-${lamp}`
      );
      made.set(lamp, geometry);
    }
    return geometry;
  };
})();
const LAMPS: readonly HollowLamp[] = ['brake', 'reverse', 'left-signal', 'right-signal'];
const SIDES = [-1, 1] as const;

export function HollowTruckTrailer({
  stateRef,
  skin,
  metal,
  matte,
  lamps,
  cargo,
}: HollowTruckTrailerProps) {
  const root = useRef<THREE.Group>(null);
  const waiting = useDrawnFromTheStart(root);
  const doors = useRef<(THREE.Group | null)[]>([null, null]);
  const inside = useRef<THREE.Group>(null);
  const shownAngle = useRef(Number.NaN);
  const plain = useRef(false);
  useFrame(({ camera }) => {
    const state = stateRef.current;
    const angle = state.doorOpenAmount * 1.32;
    if (angle !== shownAngle.current) {
      shownAngle.current = angle;
      SIDES.forEach((side, index) => {
        const door = doors.current[index];
        if (door) trailerDoorMatrix(side, angle, door.matrix);
        if (door) door.matrixWorldNeedsUpdate = true;
      });
    }
    if (!inside.current) return;
    const dx = camera.position.x - state.x;
    const dz = camera.position.z - state.z;
    const heading = state.rotation + state.trailerAngle;
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    inside.current.visible =
      waiting.current || (state.doorOpenAmount > 0.002 && seesInside(lx, camera.position.y, lz));
    plain.current = Math.hypot(lx, lz - HOLLOW_TRAILER.mouthZ) > LOAD_PLAIN_METRES;
  });
  return (
    <group ref={root} name="hollow-truck-trailer">
      <mesh
        name="trailer-box"
        geometry={lorryTrailerSkin()}
        material={skin}
        castShadow
        receiveShadow
      />
      <mesh
        name="hollow-trailer-metal"
        geometry={lorryTrailerMetal()}
        material={metal}
        castShadow
        receiveShadow
      />
      <mesh
        name="hollow-trailer-matte"
        geometry={lorryTrailerMatte()}
        material={matte}
        receiveShadow
      />
      {SIDES.map((side, index) => {
        const leaf = trailerDoorLeaf(side);
        return (
          <group
            key={side}
            ref={(group) => {
              doors.current[index] = group;
              if (group)
                trailerDoorMatrix(side, stateRef.current.doorOpenAmount * 1.32, group.matrix);
            }}
            matrixAutoUpdate={false}
          >
            <mesh geometry={leaf.panel} material={skin} castShadow receiveShadow />
            <mesh
              name={`trailer-door-hardware-${side < 0 ? 'left' : 'right'}`}
              geometry={leaf.hardware}
              material={matte}
              receiveShadow
            />
          </group>
        );
      })}
      {LAMPS.map((lamp) => (
        <mesh
          key={lamp}
          name={`trailer-lamp-${lamp}`}
          geometry={lampGeometry(lamp)}
          material={lamps[lamp]}
        />
      ))}
      <group ref={inside} name="hollow-trailer-inside">
        <mesh
          name="hollow-trailer-lining"
          geometry={hollowTrailerLining()}
          material={LINING_MATERIAL}
          receiveShadow
        />
        {cargo === 'flour' && (
          <OutboundPallets stateRef={stateRef} plain={plain} waiting={waiting} />
        )}
        {cargo === 'supplies' && <InboundPallet stateRef={stateRef} waiting={waiting} />}
      </group>
    </group>
  );
}

/** Holds everything inside the trailer: a filling load keeps moving its own bounds. */
const INSIDE_BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 2.5, -5.75), 6.4);
const PALLET_LIFT = HOLLOW_TRAILER.floorY + 0.002 + 0.06;
const SLOTS = TRAILER_CARGO_SLOTS.length;
/** The printed sack carries its own ink. ART B2: the old three layers go when B2 is on for good. */
const PRINTED = artOn('B2');

/** A pallet of sacks from across the yard: boards, and six courses with their gaps. */
const plainPalletGeometry = (() => {
  let made: THREE.BufferGeometry | undefined;
  return () => {
    if (made) return made;
    const g = new PlotGeometry();
    g.box([0.9, 0.12, 0.8], [0, 0, 0], '#6d5438');
    for (let row = 0; row < 6; row += 1)
      for (const side of [-1, 1])
        g.box([0.41, 0.165, 0.74], [side * 0.212, 0.15 + row * 0.18, 0], '#b8b2a2');
    made = g.finish();
    return made;
  };
})();

/** The flour already aboard: the load's own figure in whole pallets, headboard first. */
function OutboundPallets({
  stateRef,
  plain,
  waiting,
}: Pick<HollowTruckTrailerProps, 'stateRef'> & {
  /** Set by the trailer: the eye is too far off to tell a sack from a box. */
  readonly plain: { readonly current: boolean };
  /** Its parts have not all been drawn once. */
  readonly waiting: { readonly current: boolean };
}) {
  /** The plain shape first, then the parts of the real one. */
  const meshes = useRef<(THREE.InstancedMesh | null)[]>(
    PRINTED ? [null, null, null] : [null, null, null, null]
  );
  const product = useDispatchSackProduct();
  const live = useMemo(
    () => ({
      memory: createOutboundMemory(),
      station: forkliftCargoStation('forklift-1', 'dropoff'),
      age: new Float32Array(SLOTS + 2).fill(PALLET_SETTLE_SECONDS),
      count: 0,
      delivered: 0,
      pushed: 0,
      open: false,
      matrix: new THREE.Matrix4(),
      tone: new THREE.Color(),
    }),
    []
  );
  const geometry = getFlourPalletGeometry();
  // Another flour's sacks are new meshes: lay the load out again.
  useLayoutEffect(() => {
    if (PRINTED) live.open = false;
  }, [live, product]);
  useFrame((_, delta) => {
    const open = stateRef.current.doorOpenAmount > 0.002;
    const present = live.station?.station.present === true;
    const { memory } = live;
    stepOutboundMemory(memory, open, present);
    if (!open) {
      live.open = false;
      // Drawn once with nothing in it, so the shapes are there when the doors open.
      for (const mesh of meshes.current) if (mesh) mesh.visible = waiting.current;
      return;
    }
    const { status, loadedKg } = useOperationsCampaignStore.getState().execution.dispatchLoad;
    // Until this lorry's loading begins, the figure is still the last one's.
    const aboard = status === 'departed' || status === 'away' ? 0 : loadedKg;
    const block = outboundBlock(aboard, live.open ? live.count : 0);
    const own = Math.min(3, memory.delivered);
    // How far in the next one is: those before it move up as it comes.
    const pushed = present ? (live.station?.station.progress ?? 0) : 0;
    const game = useGameSimulationStore.getState();
    const dt = Math.max(0, delta) * plantTimeScale(game.gameSpeed);
    let moving =
      !live.open ||
      block !== live.count ||
      own !== live.delivered ||
      (own > 0 && pushed !== live.pushed);
    // What is aboard when the doors open was loaded before; what joins later closes up a row.
    for (let i = live.open ? live.count : block; i < block; i += 1) live.age[i] = 0;
    for (let i = 0; i < block; i += 1)
      if (live.age[i] < PALLET_SETTLE_SECONDS) {
        live.age[i] += dt;
        moving = true;
      }
    live.open = true;
    live.count = block;
    live.delivered = own;
    live.pushed = pushed;
    const total = block + own;
    for (let i = 0; i < meshes.current.length; i += 1) {
      const mesh = meshes.current[i];
      if (!mesh) return;
      mesh.count = total;
      mesh.visible = waiting.current || (total > 0 && plain.current === (i === 0));
    }
    if (!moving) return;
    for (let i = 0; i < total; i += 1) {
      const slot = i < block ? TRAILER_CARGO_SLOTS[i] : null;
      const x = slot ? slot.x : 0;
      const z = slot
        ? slot.z - palletSettle(live.age[i])
        : TRAILER_FORK_SLOT_Z + 0.86 * Math.min(2, total - 1 - i + pushed);
      live.matrix.makeRotationY(i % 3 === 1 ? Math.PI : 0).setPosition(x, PALLET_LIFT, z);
      live.tone.setScalar(Math.min(1, 0.12 + trailerDaylight(x, 1.4, z - 0.4)));
      for (const mesh of meshes.current) {
        mesh?.setMatrixAt(i, live.matrix);
        mesh?.setColorAt(i, live.tone);
      }
    }
    for (const mesh of meshes.current) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });
  return (
    <group name="trailer-flour-pallets" dispose={null}>
      {(PRINTED
        ? ([
            [plainPalletGeometry(), LINING_MATERIAL],
            [geometry.pallet, TIMBER_MATERIAL],
            [getMillPalletSacks(product), getMillSackMaterial()],
          ] as const)
        : ([
            [plainPalletGeometry(), LINING_MATERIAL],
            [geometry.pallet, TIMBER_MATERIAL],
            [geometry.sacks, getFlourSackMaterial()],
            [geometry.ink, INK_MATERIAL],
          ] as const)
      ).map(([shape, material], index) => (
        <instancedMesh
          key={index}
          ref={(mesh) => {
            meshes.current[index] = mesh;
            if (!mesh) return;
            // three keeps a sphere it is given and never works it out again.
            mesh.boundingSphere = INSIDE_BOUNDS.clone();
            // Colour added with the first pallet would need a new program then.
            if (!mesh.instanceColor) mesh.setColorAt(0, live.tone);
            mesh.count = live.open ? live.count + live.delivered : 0;
          }}
          args={[shape, material, SLOTS + 2]}
          receiveShadow
        />
      ))}
    </group>
  );
}

/** The supplies the receiving forklift will take, until the dock's own station draws them. */
function InboundPallet({
  stateRef,
  waiting,
}: Pick<HollowTruckTrailerProps, 'stateRef'> & {
  readonly waiting: { readonly current: boolean };
}) {
  const group = useRef<THREE.Group>(null);
  const live = useMemo(
    () => ({ memory: { taken: false }, station: forkliftCargoStation('forklift-2', 'pickup') }),
    []
  );
  useFrame(() => {
    if (!group.current) return;
    const shown =
      live.station !== null &&
      inboundPalletShown(
        live.memory,
        stateRef.current.doorOpenAmount > 0.002,
        live.station.station
      );
    group.current.visible = shown || waiting.current;
  });
  return (
    <group ref={group} position={[0, PALLET_LIFT, TRAILER_FORK_SLOT_Z]}>
      <SuppliesLoad name="trailer-supplies-load" />
    </group>
  );
}

// ---------------------------------------------------------------------------
// PARKED TRAILERS
// ---------------------------------------------------------------------------

/** Hauliers whose boards the parked trailers carry. */
export type TrailerHaulier = Extract<
  BusinessBrandKind,
  'flourExpress' | 'bakery' | 'grocer' | 'grainCo'
>;
const HAULIERS: readonly TrailerHaulier[] = ['flourExpress', 'bakery', 'grocer'];

export interface HollowTrailerPlacement {
  /** Coupling point (the trailer-local origin), in the parent's metres. */
  readonly position: readonly [number, number, number];
  /** Yaw; the nose faces local +z. */
  readonly rotation: number;
  readonly haulier?: TrailerHaulier;
}

/** A parked trailer that something moves; written in place each frame. */
export interface HollowTrailerPose {
  x: number;
  z: number;
  yaw: number;
  /** Metres its coupling plate is held up off its landing legs. */
  lift: number;
  /** Radians its wheels have turned. */
  roll: number;
}

export interface ParkedTrailerKit {
  /** A tyre and its rim, their axle along y. */
  readonly tyre: THREE.BufferGeometry;
  readonly tyreMaterial: THREE.Material;
  readonly rim: THREE.BufferGeometry;
  readonly rimMaterial: THREE.Material;
  /** Trailer wheel centres, trailer-local metres. */
  readonly wheels: readonly (readonly [number, number, number])[];
}

const PARKED_SKIN = applyVehicleSurface(
  new THREE.MeshPhysicalMaterial({
    name: 'hollow-parked-skin',
    color: '#c8c8c3',
    roughness: 0.46,
    metalness: 0,
    clearcoat: 0.4,
    clearcoatRoughness: 0.22,
  }),
  { grime: 0.85, grimeCeiling: 1.75, ribPitch: 0.62, ribDepth: 0.1, weatherWet: true }
);
const PARKED_METAL = applyVehicleSurface(
  new THREE.MeshStandardMaterial({
    name: 'hollow-parked-metal',
    color: '#8a959c',
    roughness: 0.36,
    metalness: 0.85,
  }),
  { grime: 1, grimeCeiling: 1.5, weatherWet: true }
);
const PARKED_MATTE = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'hollow-parked-matte',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.62,
    metalness: 0,
  }),
  'vehicle',
  { weatherWet: true }
);
const PARKED_BOARD = applyWorldSurface(
  new THREE.MeshStandardMaterial({ name: 'hollow-parked-board', color: '#ffffff', roughness: 0.8 }),
  'signage',
  { weatherWet: true }
);

/** The haulier's board: one along each side and one on the nose between its bands. */
const BOARD = {
  side: [8.2, 2.05],
  sideY: 2.55,
  sideZ: -5.65,
  nose: [2.1, 0.84],
  noseY: 2.45,
} as const;
const BOARD_FACE = { x: 1.3, z: -0.112 } as const;
const boardGeometry = (() => {
  let made: THREE.BufferGeometry | undefined;
  return () => {
    if (made) return made;
    const { side, sideY, sideZ, nose, noseY } = BOARD;
    const thick = 0.035;
    made = joinParts(
      [
        ...SIDES.map((s) =>
          new THREE.BoxGeometry(thick, side[1], side[0]).translate(
            s * (BOARD_FACE.x - thick / 2),
            sideY,
            sideZ
          )
        ),
        new THREE.BoxGeometry(nose[0], nose[1], thick).translate(
          0,
          noseY,
          BOARD_FACE.z - thick / 2
        ),
      ],
      'hollow-parked-board'
    );
    return made;
  };
})();

/** A haulier's wordmark on both sides and the nose, one draw a trailer. */
export function haulierPrintGeometry(
  imageWidth: number,
  imageHeight: number
): THREE.BufferGeometry {
  const [w, h] = heritagePrintSize(7.4, 1.5, imageWidth, imageHeight);
  const [nw, nh] = heritagePrintSize(1.9, 0.6, imageWidth, imageHeight);
  const { sideY, sideZ, noseY } = BOARD;
  return joinParts(
    [
      new THREE.PlaneGeometry(w, h)
        .rotateY(-Math.PI / 2)
        .translate(-BOARD_FACE.x - 0.004, sideY + 0.08, sideZ),
      new THREE.PlaneGeometry(w, h)
        .rotateY(Math.PI / 2)
        .translate(BOARD_FACE.x + 0.004, sideY + 0.08, sideZ),
      new THREE.PlaneGeometry(nw, nh).translate(0, noseY, BOARD_FACE.z + 0.004),
    ],
    'hollow-parked-print'
  );
}

/** The trailer's frame in its parent: at its coupling point, tipped up about its axles by `lift`. */
export function parkedTrailerMatrix(pose: HollowTrailerPose, out: THREE.Matrix4): THREE.Matrix4 {
  // The coupling plate is 7.4 m ahead of the tandem.
  const tip = pose.lift / 7.4;
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  const ct = Math.cos(tip);
  const st = Math.sin(tip);
  // Rotation yaw * pitch(-tip), about the point on the axles' line at wheel height.
  const y0 = 0.58;
  const z0 = TRAILER_AXLE_Z;
  const ty = y0 - (y0 * ct + z0 * st);
  const tz = z0 - (z0 * ct - y0 * st);
  // prettier-ignore
  return out.set(
    c, -s * st, s * ct, pose.x + s * tz,
    0, ct, st, ty,
    -s, -c * st, c * ct, pose.z + c * tz,
    0, 0, 0, 1
  );
}

function HaulierPrint({
  haulier,
  onMesh,
}: {
  readonly haulier: TrailerHaulier;
  readonly onMesh: (mesh: THREE.Mesh | null) => void;
}) {
  const texture = useTexture(BUSINESS_BRANDS[haulier].primary);
  const made = useMemo(() => {
    const image = texture.image as { width: number; height: number };
    return {
      geometry: haulierPrintGeometry(image.width, image.height),
      // The board's own finish, so the print's edge never shows against it.
      material: applyWorldSurface(
        new THREE.MeshStandardMaterial({
          name: 'hollow-parked-print',
          map: texture,
          roughness: 0.8,
          metalness: 0,
          polygonOffset: true,
          polygonOffsetFactor: DECAL_OFFSET.wall.factor,
          polygonOffsetUnits: DECAL_OFFSET.wall.units,
        }),
        'signage',
        { weatherWet: true }
      ),
    };
  }, [texture]);
  useLayoutEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return () => {
      made.geometry.dispose();
      made.material.dispose();
    };
  }, [made, texture]);
  return (
    <mesh
      ref={onMesh}
      name={`parked-trailer-print-${haulier}`}
      geometry={made.geometry}
      material={made.material}
      matrixAutoUpdate={false}
      receiveShadow
    />
  );
}

export interface HollowParkedTrailersProps {
  readonly placements: readonly HollowTrailerPlacement[];
  readonly kit: ParkedTrailerKit;
  /** Doors folded back along the sides, so anyone can see that it is empty. */
  readonly doorsBack?: boolean;
  /**
   * Trailers something moves: read every frame `moving` is set, in the order of
   * `placements`, whose own places are where they start.
   */
  readonly live?: {
    readonly poses: readonly HollowTrailerPose[];
    readonly version: { readonly current: number };
  };
}

/** Metres from the middle of a trailer's box to its furthest corner, doors folded back. */
const TRAILER_REACH = 6.8;

/**
 * A sphere round trailers wherever they stand now. Kept tight: one round the
 * whole yard also holds the hall's west end, and everybody in there drew them.
 */
export function trailerBounds(
  poses: readonly Pick<HollowTrailerPose, 'x' | 'z' | 'yaw'>[],
  out: THREE.Sphere
): THREE.Sphere {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < poses.length; i += 1) {
    const x = poses[i].x - 5.75 * Math.sin(poses[i].yaw);
    const z = poses[i].z - 5.75 * Math.cos(poses[i].yaw);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  out.center.set((x0 + x1) / 2, 2.2, (z0 + z1) / 2);
  out.radius = Math.hypot(x1 - x0, z1 - z0) / 2 + TRAILER_REACH;
  return out;
}

/** Dropped trailers on their landing gear: eight draws for any number, and one a haulier's print. */
export function HollowParkedTrailers({
  placements,
  kit,
  doorsBack = false,
  live,
}: HollowParkedTrailersProps) {
  const n = placements.length;
  const doors = useMemo(
    () => placedTrailerDoors(doorsBack ? HOLLOW_DOOR.foldedAngle : 0),
    [doorsBack]
  );
  useLayoutEffect(
    () => () => {
      doors.panel.dispose();
      doors.hardware.dispose();
    },
    [doors]
  );
  const bodies = useRef<(THREE.InstancedMesh | null)[]>([]);
  const wheels = useRef<(THREE.InstancedMesh | null)[]>([]);
  const prints = useRef<(THREE.Mesh | null)[]>([]);
  const lining = useRef<THREE.InstancedMesh>(null);
  const own = useMemo(
    () => ({
      version: Number.NaN,
      poses: [] as HollowTrailerPose[],
      bounds: new THREE.Sphere(),
      matrix: new THREE.Matrix4(),
      wheel: new THREE.Matrix4(),
      euler: new THREE.Euler(0, 0, Math.PI / 2, 'YXZ'),
      matrices: Array.from({ length: n }, () => new THREE.Matrix4()),
    }),
    [n]
  );
  const write = (poses: readonly HollowTrailerPose[]) => {
    trailerBounds(poses, own.bounds);
    for (let i = 0; i < n; i += 1) {
      const pose = poses[i];
      const matrix = parkedTrailerMatrix(pose, own.matrices[i]);
      for (const mesh of bodies.current) mesh?.setMatrixAt(i, matrix);
      lining.current?.setMatrixAt(i, matrix);
      const print = prints.current[i];
      if (print) {
        print.matrix.copy(matrix);
        print.matrixWorldNeedsUpdate = true;
      }
      // The wheels stay on the ground while the body tips.
      const c = Math.cos(pose.yaw);
      const s = Math.sin(pose.yaw);
      own.euler.set(pose.roll, pose.yaw, Math.PI / 2, 'YXZ');
      own.wheel.makeRotationFromEuler(own.euler);
      kit.wheels.forEach(([x, y, z], w) => {
        own.wheel.setPosition(pose.x + x * c + z * s, y, pose.z - x * s + z * c);
        for (const mesh of wheels.current) mesh?.setMatrixAt(i * kit.wheels.length + w, own.wheel);
      });
    }
    for (const mesh of [...bodies.current, ...wheels.current, lining.current])
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(() => {
    own.poses = placements.map(({ position, rotation }) => ({
      x: position[0],
      z: position[2],
      yaw: rotation,
      lift: 0,
      roll: 0,
    }));
    write(live?.poses ?? own.poses);
    const board = bodies.current[bodies.current.length - 1];
    if (board) {
      placements.forEach(({ haulier }, i) =>
        board.setColorAt(i, new THREE.Color(BUSINESS_BRANDS[haulier ?? HAULIERS[i % 3]].field))
      );
      if (board.instanceColor) board.instanceColor.needsUpdate = true;
    }
    for (const mesh of [...bodies.current, ...wheels.current, lining.current]) {
      if (!mesh) continue;
      if (live) {
        // One sphere for them all, which `write` moves: three would walk every instance.
        mesh.boundingSphere = own.bounds;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      } else {
        mesh.computeBoundingBox();
        mesh.computeBoundingSphere();
      }
    }
    own.version = live?.version.current ?? 0;
    // `write` is rebuilt each render and reads only refs and the arguments listed here.
  }, [placements, doors, kit, live, own]);
  const eye = useRef(new THREE.Vector3());
  useFrame(({ camera }) => {
    if (live && live.version.current !== own.version) {
      own.version = live.version.current;
      write(live.poses);
    }
    if (!doorsBack || !lining.current) return;
    const parent = lining.current.parent;
    if (!parent) return;
    parent.worldToLocal(eye.current.copy(camera.position));
    const poses = live?.poses ?? own.poses;
    let seen = false;
    for (let i = 0; i < n && !seen; i += 1) {
      const { x, z, yaw } = poses[i];
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const dx = eye.current.x - x;
      const dz = eye.current.z - z;
      seen = seesInside(dx * c - dz * s, eye.current.y, dx * s + dz * c);
    }
    lining.current.visible = seen;
  });
  const parts: readonly (readonly [string, THREE.BufferGeometry, THREE.Material, boolean])[] = [
    ['skin', hollowTrailerSkin(), PARKED_SKIN, true],
    ['doors', doors.panel, PARKED_SKIN, doorsBack],
    ['metal', parkedTrailerMetal(), PARKED_METAL, true],
    ['matte', parkedTrailerMatte(), PARKED_MATTE, false],
    ['hardware', doors.hardware, PARKED_MATTE, false],
    ['board', boardGeometry(), PARKED_BOARD, false],
  ];
  return (
    <group name="parked-trailers" userData={{ noStaticBatch: true }} dispose={null}>
      {parts.map(([name, geometry, material, casts], index) => (
        <instancedMesh
          key={`${name}-${n}`}
          ref={(mesh) => {
            bodies.current[index] = mesh;
          }}
          name={`parked-trailer-${name}`}
          args={[geometry, material, n]}
          castShadow={casts}
          receiveShadow
        />
      ))}
      <instancedMesh
        key={`tyres-${n}`}
        ref={(mesh) => {
          wheels.current[0] = mesh;
        }}
        name="parked-trailer-tyres"
        args={[kit.tyre, kit.tyreMaterial, n * kit.wheels.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        key={`rims-${n}`}
        ref={(mesh) => {
          wheels.current[1] = mesh;
        }}
        name="parked-trailer-rims"
        args={[kit.rim, kit.rimMaterial, n * kit.wheels.length]}
        receiveShadow
      />
      {doorsBack && (
        <instancedMesh
          key={`lining-${n}`}
          ref={lining}
          name="parked-trailer-lining"
          args={[hollowTrailerLining(), LINING_MATERIAL, n]}
          receiveShadow
        />
      )}
      {placements.map(({ haulier }, i) => (
        // A board without its lettering is still a painted trailer; one slow
        // download must not take the yard away with it.
        <Suspense key={i} fallback={null}>
          <HaulierPrint
            haulier={haulier ?? HAULIERS[i % HAULIERS.length]}
            onMesh={(mesh) => {
              prints.current[i] = mesh;
              if (mesh) {
                mesh.matrix.copy(own.matrices[i]);
                mesh.matrixWorldNeedsUpdate = true;
              }
            }}
          />
        </Suspense>
      ))}
    </group>
  );
}
