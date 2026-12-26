import { GeneratedBoundary } from './GeneratedModel';
import { GeneratedGeometrySurface } from './GeneratedGeometrySurface';
/**
 * Forklift 3D Model Component
 *
 * Uses GLTF model if available at /public/models/forklift/forklift.glb
 * Falls back to procedural primitives otherwise.
 *
 * Recommended free CC0/public domain models:
 * - Poly.pizza: https://poly.pizza/search/forklift (CC0, properly scaled)
 * - Quaternius: https://quaternius.com/ (vehicle packs, CC0)
 * - TurboSquid free section: https://www.turbosquid.com/Search/3D-Models/free/forklift
 * - RigModels: https://rigmodels.com/index.php?searchkeyword=forklift (GLB available)
 *
 * The runtime derivative is normalized to metres, centered on X/Z, grounded at
 * Y=0, and oriented with its forks facing positive Z.
 */

const FORKLIFT_MODEL_SCALE = 1;
/**
 * Fallback wheel radius, in metres.
 *
 * The authored GLB is measured at load instead (see `measureWheelRadius`),
 * because its two axles are NOT the same size: the drive wheels are 0.316 m and
 * the steered rear wheels 0.250 m. Driving both from one constant is a 28% slip
 * on the rear pair, and wheel slip is the classic tell that a vehicle is
 * animated rather than driven. This constant now only serves the two procedural
 * fallbacks, whose geometry is authored to match it exactly.
 */
const FORKLIFT_WHEEL_RADIUS = 0.32;
/** Rear wheel radius of the procedural fallbacks, matched to their geometry. */
const FORKLIFT_REAR_WHEEL_RADIUS = 0.25;

import React, { useRef, useLayoutEffect, useMemo, useEffect } from 'react';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useModelAvailable, MODEL_PATHS } from '../../utils/modelLoader';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { applyWorldSurface } from '../../utils/worldSurface';
import { PROCEDURAL_TEXTURES } from '../../utils/sharedMaterials';
import { RENDER_ORDER } from '../../constants/renderLayers';
import type { ForkliftLoadKind } from '../../simulation/forkliftCargoStations';
import { SuppliesLoad } from './forkliftLoads';
import {
  createForkliftCarriageGeometry,
  createForkliftGuardGeometry,
  createForkliftMastGeometry,
  FORKLIFT_COUNTERWEIGHT_TOP,
} from './forkliftGuardGeometry';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import {
  getFlourPalletGeometry,
  getFlourSackMaterial,
  FLOUR_STRIPE_MATERIAL,
  PALLET_PRINT_ALPHA_TEST,
} from '../../utils/flourSacks';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { ForkliftRollingWheels } from './ForkliftRollingWheels';
import { ForkliftSteeringWheel } from './ForkliftCabParts';
import { ForkliftDriverSeat } from './ForkliftDriverSeat';
import { FORKLIFT_CAB_CHAIR, FORKLIFT_CAB_ROOF } from '../../constants/forkliftCab';
import { joinForkliftStillParts } from './forkliftStillParts';
import { createForkliftForkCarriage } from './forkliftForks';
import type { ForkliftHandling } from './forkliftHandling';
import { useDispatchSackProduct } from '../../hooks/useSackProduct';
import {
  getMillPalletSacks,
  getMillSackMaps,
  getMillSackMaterial,
  MILL_SACK_FINISH,
} from '../../utils/millSack';

/**
 * Authored-GLB material overrides.
 *
 * The GLB ships six materials and ZERO textures, so every `baseColorFactor` is
 * a genuine linear albedo with nothing to double-multiply - there is no
 * compensating tint here to revert. What is wrong is the metalness: the safety
 * paint sits at 0.45 and the structural steel at 0.72, the physically invalid
 * band where the BRDF has neither a full diffuse albedo nor a real specular.
 * Paint is a dielectric under a clearcoat; steel is metalness 1. With
 * `scene.environment` bound, both finally have something to reflect.
 *
 * glTF `baseColorFactor` is LINEAR, and `THREE.Color` stores linear working
 * space, so the factors are written through `setRGB(..., LinearSRGBColorSpace)`
 * unchanged rather than being re-encoded as sRGB hex.
 *
 * Built PER CLONE, not at module scope: `scene.clone()` shares materials by
 * reference, so a module-level table would let one forklift's driven lamp
 * emissive overwrite the other's every frame.
 */
const linearColor = (r: number, g: number, b: number): THREE.Color =>
  new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

interface AuthoredForkliftMaterials {
  readonly byName: Record<string, THREE.Material>;
  /** Polished rod, applied by NODE name to the hydraulic rams only. */
  readonly ram: THREE.Material;
  readonly lampGlass: THREE.MeshStandardMaterial;
  readonly all: readonly THREE.Material[];
}

/** Exported for the test that holds the shipped GLB's material names to `byName`. */
export const createAuthoredForkliftMaterials = (grime: number): AuthoredForkliftMaterials => {
  const paint = applyVehicleSurface(
    new THREE.MeshPhysicalMaterial({
      name: 'painted-safety-amber',
      color: linearColor(0.6938718, 0.3231432, 0.0241576),
      roughness: 0.34,
      metalness: 0,
      clearcoat: 0.9,
      clearcoatRoughness: 0.09,
    }),
    { grime, grimeCeiling: 0.95 }
  );
  // Painted dark structure, NOT bare metal. The authored 0.72 metalness is in
  // the invalid band, but resolving it upward would be worse than resolving it
  // down: a near-black albedo at metalness 1 has no diffuse term and only a
  // 0.30-intensity, 64 x 32 environment to reflect, so it would render as a
  // hole. As a dielectric it keeps its ambient and hemisphere response and
  // gains a real Fresnel sheen, which is also what a painted mast actually is.
  const graphite = applyVehicleSurface(
    new THREE.MeshStandardMaterial({
      name: 'structural-graphite',
      color: linearColor(0.0388, 0.0508, 0.0592),
      roughness: 0.45,
      metalness: 0,
    }),
    { grime: grime * 0.8, grimeCeiling: 0.95 }
  );
  /**
   * Tyres and bump strips.
   *
   * The one surface class on this vehicle with neither a map nor a shader
   * injection: paint, structure and steel all go through `applyVehicleSurface`,
   * so this was the whole of the forklift's contribution to
   * `audit-scene-models.mjs`'s flat column, and a perfectly smooth tyre next to
   * a grimed, rib-shaded trailer is exactly the kind of gap the eye reads as
   * "one of these is unfinished".
   *
   * A TILED DETAIL NORMAL, NOT A TREAD PATTERN. The truck wheels are
   * `CylinderGeometry`, so `OptimizedTruckBay`'s tread map can rely on U running
   * around the circumference and V across the width. These wheels come out of
   * the GLB with its own unwrap, and a directional tread tiled onto an
   * arbitrary unwrap smears lug blocks sideways across the sidewall - the same
   * hazard `SharedWorkerMaterials` records for `worker_color.ktx2`. The
   * unstructured rubber grain is unwrap-agnostic and reads correctly either
   * way. Normal only: this is relief, and it must not multiply the albedo.
   */
  // Albedo raised from the authored (0.0056, 0.0080, 0.0097), a near-black on
  // which the GLB's moulded lugs had no shading to show: the triage read the
  // tyres as "thin, treadless". 0.022-0.026 linear is worn tyre rubber.
  const rubber = new THREE.MeshStandardMaterial({
    name: 'industrial-rubber',
    color: linearColor(0.022, 0.024, 0.026),
    roughness: 0.96,
    metalness: 0,
    normalMap: PROCEDURAL_TEXTURES.rubberNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
  });
  const steel = applyVehicleSurface(
    new THREE.MeshStandardMaterial({
      name: 'galvanized-steel',
      // F0 lifted ~1.6x from the authored factor. Going 0.86 -> 1.0 metalness
      // removes the last of the diffuse term, and the only thing left to light
      // it is a 0.30-intensity environment.
      color: linearColor(0.2794, 0.3572, 0.4066),
      roughness: 0.28,
      metalness: 1,
      envMapIntensity: 1.18,
    }),
    { grime, grimeCeiling: 1.05 }
  );
  const seat = applyWorldSurface(
    new THREE.MeshPhysicalMaterial({
      name: 'control-seat',
      color: linearColor(0.0295568, 0.0395462, 0.043735),
      roughness: 0.85,
      metalness: 0,
      sheen: 0.3,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color('#2a3238'),
    }),
    'vehicle'
  );
  // Warm, not cyan: the authored `emissiveFactor` of [0.35, 0.55, 0.62] makes
  // the work lamps glow like an aquarium. Driven from `isMoving` below.
  const lampGlass = new THREE.MeshStandardMaterial({
    name: 'lamp-glass',
    color: '#2a2418',
    emissive: '#ffd9a0',
    emissiveIntensity: 0,
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    toneMapped: true,
  });
  // Chromed hydraulic rod. The roughness contrast against the 0.30 structural
  // steel is a strong "this is machinery" cue and costs nothing.
  // A chromed rod picks up nothing from a grime tint - metalness 1 has no
  // diffuse - so `metal` is doing its work through roughness and the edge term,
  // which is what the profile is shaped for.
  const ram = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'hydraulic-rod',
      color: '#e9eef0',
      roughness: 0.14,
      metalness: 1,
      envMapIntensity: 1.25,
    }),
    'metal'
  );
  const byName: Record<string, THREE.Material> = {
    'painted-safety-amber': paint,
    'structural-graphite': graphite,
    'industrial-rubber': rubber,
    'galvanized-steel': steel,
    'control-seat': seat,
    'lamp-glass': lampGlass,
  };
  return { byName, ram, lampGlass, all: [paint, graphite, rubber, steel, seat, lampGlass, ram] };
};

/**
 * Draw order for forklift glazing.
 *
 * Matched to the truck's `VEHICLE_GLASS_RENDER_ORDER` so every vehicle pane in
 * the scene sorts against the same reference. MIGRATED to the shared
 * `RENDER_ORDER.vehicleGlass`; registered as `vehicle-glazing` in
 * `src/constants/depthRegistry.ts`.
 */
const COMPACT_GLASS_RENDER_ORDER = RENDER_ORDER.vehicleGlass;

/**
 * Nodes that get the polished-rod material.
 *
 * Only the FIRST of these telescopes. Measured from the GLB:
 * `forklift-hydraulic02-poles-19` is 0.692 m tall and thin in Z - the lift rod
 * pair. `forklift-hydraulic01-poles-23` is 0.135 m tall and 0.572 m wide, a
 * pump/cross-member housing; scaling it in Y would just inflate a lump.
 */
const RAM_NODE_NAMES = new Set(['forklift-hydraulic02-poles-19', 'forklift-hydraulic01-poles-23']);
const TELESCOPING_RAM_NODES = new Set(['forklift-hydraulic02-poles-19']);
/**
 * Nodes repainted in the dark structural paint, by NODE name (file order and
 * names untouched). The GLB paints the overhead guard and roof the same amber
 * as the body and the mast channels the same pale galvanised blue-grey as the
 * carriage, so in the runtime triage (forklift, milling) the guard dissolved
 * into the body and the mast into the cream sacks, and the vehicle read as "a
 * plain yellow box, no overhead guard or mast discernible". Measured in
 * forklift.glb: frame 25 (y 0.63-1.78), roof 28 (1.73-1.79), lamp bar 26;
 * mast channels 09/16/20 and side plates 17 to y 1.71, crossbar 21. The
 * carriage, forks, backrest and bolts stay galvanised and the rams chromed,
 * so the moving stage still reads against the fixed mast.
 */
const STRUCTURAL_PAINT_NODES = new Set([
  'forklift-frame-25',
  'forklift-roof-28',
  'forklift-lights-frame-26',
  'forklift-metal-pole-01-20',
  'forklift-metal-pole-02-16',
  'forklift-metal-pole-03-09',
  'forklift-metal-plates-02-17',
  'forklift-metal-plates-03-21',
]);
/** Node name of the second mast stage. Its local +Y is genuinely vertical. */
const FORK_CARRIER_NODES = ['lift02_9', 'lift01_11'];

/**
 * Draws the carried pallet at the presence ForkliftSystem publishes, 0..1
 * (sampleForkliftLoadPose's cargoPresence during a pickup or dropoff). Every
 * tier reads that one ref: each used to run its own fade, on the line
 * setpoint rather than plant time (a pallet stayed invisible at 0%), and hid
 * a set-down pallet in one frame. Working if the pallet fades in on the floor
 * at a pickup, stays put while the forks withdraw at a dropoff, and never
 * pops at a tier swap.
 */
export const applyCargoPresence = (
  presenceRef: React.MutableRefObject<number> | undefined,
  group: THREE.Object3D | null,
  materials: readonly (THREE.MeshStandardMaterial | undefined)[]
): void => {
  const raw = presenceRef?.current ?? 0;
  const opacity = Number.isFinite(raw) ? THREE.MathUtils.clamp(raw, 0, 1) : 0;
  if (group) group.visible = opacity > 0.01;
  for (const material of materials) {
    if (material && material.opacity !== opacity) material.opacity = opacity;
  }
};

interface ForkliftModelProps {
  /** Carried-pallet presence, 0..1, shared by every tier (see applyCargoPresence). */
  cargoPresenceRef?: React.MutableRefObject<number>;
  isMoving: boolean;
  speedMultiplier?: number;
  forkHeightRef?: React.MutableRefObject<number>; // Ref for fork animation - avoids re-renders
  mastTiltRef?: React.MutableRefObject<number>;
  steeringAngleRef?: React.MutableRefObject<number>;
  innerSteeringAngleRef?: React.MutableRefObject<number>;
  outerSteeringAngleRef?: React.MutableRefObject<number>;
  /** Road/mill-floor film strength, 0..1. Per fleet vehicle, not shared. */
  grime?: number;
  /** What it carries: finished flour out, or packaging supplies in. */
  load?: ForkliftLoadKind;
  /** Its drawn handling, which rolls the wheels and settles the load (art D3). */
  handling?: ForkliftHandling;
  /** The player sits in it: their hands, lap and dials are drawn (art D2). */
  driven?: boolean;
}

/**
 * The group a plain model stands its wheels in, lent to `rockForklift`, which holds
 * it level while the body rocks (art D3). The authored model's is ForkliftRollingWheels.
 */
function useLevelGround(handling: ForkliftHandling | undefined) {
  const lends = useArtSwitch('D3');
  const ground = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    if (!lends || !handling) return undefined;
    handling.ground = ground.current;
    return () => {
      handling.ground = null;
    };
  }, [lends, handling]);
  return ground;
}

/** The vehicle's own load, the same at every detail tier. */
const CarriedLoad: React.FC<{
  load?: ForkliftLoadKind;
  opacity?: number;
  materialRefs?: React.MutableRefObject<THREE.MeshStandardMaterial[]>;
}> = ({ load = 'flour', opacity, materialRefs }) =>
  load === 'supplies' ? (
    <SuppliesLoad />
  ) : artOn('B2') ? (
    <PrintedFlourPallet opacity={opacity} materialRefs={materialRefs} />
  ) : (
    <FlourPallet opacity={opacity} materialRefs={materialRefs} />
  );

/** The carried pallet in the mill's printed sacks: the same twelve, one skin, no ink mesh. */
const PrintedFlourPallet: React.FC<{
  opacity?: number;
  materialRefs?: React.MutableRefObject<THREE.MeshStandardMaterial[]>;
}> = ({ opacity = 1, materialRefs }) => {
  const product = useDispatchSackProduct();
  const localMaterials = useRef<THREE.MeshStandardMaterial[]>([]);
  useEffect(() => {
    const owned = localMaterials.current;
    return () => owned.forEach((material) => material.dispose());
  }, []);
  const keepMaterial =
    (slot: number, profile: 'vehicle' | 'fabric') =>
    (material: THREE.MeshStandardMaterial | null) => {
      if (!material) return;
      localMaterials.current[slot] = material;
      if (materialRefs) materialRefs.current[slot] = material;
      applyWorldSurface(material, profile);
    };
  return (
    <group name="forklift-flour-pallet" dispose={null}>
      <mesh geometry={getFlourPalletGeometry().pallet} castShadow receiveShadow>
        <meshStandardMaterial
          ref={keepMaterial(0, 'vehicle')}
          color="#90704b"
          roughness={0.78}
          vertexColors
          transparent={!!materialRefs}
          opacity={opacity}
        />
      </mesh>
      <mesh geometry={getMillPalletSacks(product)} castShadow receiveShadow>
        <meshStandardMaterial
          ref={keepMaterial(1, 'fabric')}
          {...MILL_SACK_FINISH}
          {...getMillSackMaps()}
          normalScale={getMillSackMaterial().normalScale}
          transparent={!!materialRefs}
          opacity={opacity}
        />
      </mesh>
    </group>
  );
};

// ART B2: goes when B2 is on for good
/** The same carried product at every detail tier, with per-vehicle fading. */
const FlourPallet: React.FC<{
  opacity?: number;
  materialRefs?: React.MutableRefObject<THREE.MeshStandardMaterial[]>;
}> = ({ opacity = 1, materialRefs }) => {
  const geometry = getFlourPalletGeometry();
  const cloth = getFlourSackMaterial();
  const localMaterials = useRef<THREE.MeshStandardMaterial[]>([]);
  useEffect(() => {
    const owned = localMaterials.current;
    return () => owned.forEach((material) => material.dispose());
  }, []);
  const keepMaterial =
    (slot: number, profile?: 'vehicle' | 'fabric') =>
    (material: THREE.MeshStandardMaterial | null) => {
      if (!material) return;
      localMaterials.current[slot] = material;
      if (materialRefs) materialRefs.current[slot] = material;
      if (profile) applyWorldSurface(material, profile);
    };
  return (
    <group name="forklift-flour-pallet" dispose={null}>
      <mesh geometry={geometry.pallet} castShadow receiveShadow>
        <meshStandardMaterial
          ref={keepMaterial(0, 'vehicle')}
          color="#90704b"
          roughness={0.78}
          vertexColors
          transparent={!!materialRefs}
          opacity={opacity}
        />
      </mesh>
      <mesh geometry={geometry.sacks} castShadow receiveShadow>
        <meshStandardMaterial
          ref={keepMaterial(1, 'fabric')}
          color="#ffffff"
          map={cloth.map}
          normalMap={cloth.normalMap}
          normalScale={cloth.normalScale}
          roughnessMap={cloth.roughnessMap}
          roughness={cloth.roughness}
          envMapIntensity={cloth.envMapIntensity}
          transparent={!!materialRefs}
          opacity={opacity}
        />
      </mesh>
      <mesh geometry={geometry.ink} receiveShadow>
        <meshStandardMaterial
          ref={keepMaterial(2)}
          color="#39352d"
          map={FLOUR_STRIPE_MATERIAL.map}
          roughness={0.95}
          alphaTest={PALLET_PRINT_ALPHA_TEST}
          polygonOffset
          polygonOffsetFactor={FLOUR_STRIPE_MATERIAL.polygonOffsetFactor}
          polygonOffsetUnits={FLOUR_STRIPE_MATERIAL.polygonOffsetUnits}
          // Preserve antialiased ink in compact LOD as well as fading models.
          transparent
          opacity={opacity}
        />
      </mesh>
    </group>
  );
};

/**
 * Compact-LOD tyre, 0.64 m across and 0.24 m wide.
 *
 * Drawn through the four-instance wheel `InstancedMesh`, so this is the only
 * round silhouette on an otherwise all-box model and the one part the eye
 * watches turn. `CylinderGeometry(0.32, 0.32, 0.24, 20)` was a bare drum: a
 * coin face-on, a sharp-cornered puck edge-on.
 *
 * Four features, all of which are still legible at 8 m (previewed at that
 * distance, and this LOD is drawn out to the 62 m tier cutoff):
 *  - a cushion-tyre tread held at full radius across the middle 128 mm,
 *  - a tight shoulder round-over in the outer 56 mm of each side, which is the
 *    single cue that separates a rubber tyre from a cut cylinder,
 *  - a rim flange stepped 14 mm proud of the wheel disc, so the tyre stands off
 *    the rim the way a bead does,
 *  - a hub pan dished 22 mm into the wheel face, which is the entire face-on
 *    read - without it the wheel is a flat disc.
 *
 * SYMMETRIC ON PURPOSE. Every wheel shares one `compactWheelOrientation`
 * quaternion, and that rotation sends the geometry's +Y face outboard on the
 * left pair and inboard on the right. One-sided detail - a hub cap on a single
 * face - would show on one side of the vehicle and be buried in the chassis on
 * the other.
 *
 * Envelope is byte-identical to the cylinder it replaces: max radius exactly
 * 0.32, which is both `FORKLIFT_WHEEL_RADIUS` (the spin integrator's divisor)
 * and the ground-contact radius, and y in [-0.12, 0.12]. The 20 radial segments
 * are carried over unchanged - the 100 mm facet argued for below still holds,
 * and the count also fixes the inscribed polygon's Z half-extent, so moving it
 * would drift the envelope on an axis nothing here needs to move.
 *
 * Designed and previewed in scripts/blender/specs/forklift-vehicles.json.
 */
function createCompactWheelGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.084), // hub pan floor centre, dished into the face
    new THREE.Vector2(0.062, -0.084), // pan floor
    new THREE.Vector2(0.076, -0.106), // pan wall out to the wheel disc
    new THREE.Vector2(0.13, -0.106), // rim disc face
    new THREE.Vector2(0.148, -0.12), // rim flange - widest axial face
    new THREE.Vector2(0.25, -0.12), // bead sidewall
    new THREE.Vector2(0.296, -0.111), // sidewall turns into the shoulder
    new THREE.Vector2(0.315, -0.09), // shoulder round-over
    new THREE.Vector2(0.32, -0.064), // tread reaches full radius
    new THREE.Vector2(0.32, 0.064), // flat tread band - envelope max radius
    new THREE.Vector2(0.315, 0.09),
    new THREE.Vector2(0.296, 0.111),
    new THREE.Vector2(0.25, 0.12),
    new THREE.Vector2(0.148, 0.12),
    new THREE.Vector2(0.13, 0.106),
    new THREE.Vector2(0.076, 0.106),
    new THREE.Vector2(0.062, 0.084),
    new THREE.Vector2(0.0, 0.084),
  ];
  return new THREE.LatheGeometry(profile, 20);
}

/** Matches the shared pallet's two 0.22 m channels and 0.06 m vertical gap.
 * The tine top supports the deck underside at pallet-local y=0.025.
 * Working if ray tests hit the deck at the tine top throughout lift and tilt.
 */
export const COMPACT_FORK_LOAD: {
  centres: readonly number[];
  size: [number, number, number];
  y: number;
  z: number;
  palletPosition: [number, number, number];
} = {
  centres: [-0.17, 0.17],
  // 0.7 m tines from the carriage face (mast-local z 0.125). At fork height 0
  // they stand in the pallet's fork pockets (pallet-local y -0.035 to 0.025)
  // with the pallet's underside on the floor, the same datum as the authored
  // model. They used to stand at 0.30-0.34 m, which put every floor pickup's
  // pallet 0.255 m in the air.
  size: [0.13, 0.04, 0.7],
  y: 0.065,
  z: 0.475,
  palletPosition: [0, 0.06, 0.53],
};
/**
 * The compact (low tier) mast's distance ahead of the forklift origin. Its
 * carriage face (+0.125) stands where the authored model's mast face does
 * (0.733), so one dock stand serves both tiers: at 1.14 the low-tier mast
 * stood 0.4 m further out, inside the dock deck the authored pallet reaches.
 */
export const COMPACT_MAST_Z = 0.61;
/**
 * The authored (medium and above) model's carried pallet, in model space. Its
 * back edge (z 0.74) sits just ahead of the mast face (0.733); at z 1.02 it
 * ran 0.11 m back through the mast poles. At y 0.06 its underside is on the
 * floor at fork height 0 and forklift.glb's tines (y 0.064-0.068) stand in its
 * fork pockets (0.025-0.085). At 0.34 the pallet rode 0.3 m above the tines
 * (art review rt6, forklift-close: "pallet floating above the forks").
 */
export const AUTHORED_PALLET_POSITION: [number, number, number] = [0, 0.06, 1.14];
/**
 * How far ahead of the forklift origin each tier draws the pallet centre: where
 * a dropoff sets it down. The far billboard draws it at the compact reach.
 */
export const FORKLIFT_PALLET_REACH_METRES = {
  authored: AUTHORED_PALLET_POSITION[2],
  compact: COMPACT_MAST_Z + COMPACT_FORK_LOAD.palletPosition[2],
} as const;
/**
 * Low-tier front wheel centre (x mirrored), y and z ahead of the origin, under
 * the body's front (z 0.535) and clear of the mast uprights (x 0.425-0.535).
 */
export const COMPACT_FRONT_WHEEL = { x: 0.74, y: 0.33, z: 0.55 } as const;
/** Low-tier body box: 1.45 x 0.85 x 1.69 m, front face at z 0.535 behind the mast. */
export const COMPACT_BODY = { y: 0.72, z: -0.31, depth: 1.69 } as const;

/**
 * What each tier puts ahead of the forklift origin, for checks against the
 * dock deck: the foremost face of the mast or carriage, the front tyre, the
 * carried pallet's centre and its origin height at fork height 0. The authored
 * numbers are measured from forklift.glb (mast poles and carriage to z 0.733,
 * front tyres z 0.232-0.865 and y 0-0.633).
 */
export const FORKLIFT_TIER_FOOTPRINTS = {
  authored: {
    mastFaceZ: 0.733,
    frontTyre: { z: 0.5485, y: 0.3165, radius: 0.3165 },
    palletReach: FORKLIFT_PALLET_REACH_METRES.authored,
    palletRestY: AUTHORED_PALLET_POSITION[1],
    halfWidth: 0.469,
  },
  compact: {
    mastFaceZ: COMPACT_MAST_Z + 0.125,
    frontTyre: { z: COMPACT_FRONT_WHEEL.z, y: COMPACT_FRONT_WHEEL.y, radius: 0.32 },
    palletReach: FORKLIFT_PALLET_REACH_METRES.compact,
    palletRestY: COMPACT_FORK_LOAD.palletPosition[1],
    halfWidth: COMPACT_FRONT_WHEEL.x + 0.19,
  },
} as const;

// Low quality retains a deliberately small shared visual. Medium and above use
// the authored derivative, which remains inside the measured draw-call budget.
const compactForkliftGeometry = {
  body: new RoundedBoxGeometry(1.45, 0.85, COMPACT_BODY.depth, 2, 0.1),
  counterweight: new RoundedBoxGeometry(1.35, 0.72, 0.55, 2, 0.12),
  glass: new THREE.BoxGeometry(1.02, 0.72, 0.035),
  sideGlass: new THREE.BoxGeometry(0.035, 0.72, 0.78),
  roof: new THREE.BoxGeometry(1.42, 0.1, 1.22),
  mast: new THREE.BoxGeometry(0.11, 2.2, 0.13),
  detailBox: new THREE.BoxGeometry(1, 1, 1),
  fork: new THREE.BoxGeometry(...COMPACT_FORK_LOAD.size),
  // Shaped tyre, not a drum - see createCompactWheelGeometry. Max radius is
  // still exactly FORKLIFT_WHEEL_RADIUS, which is the divisor the spin
  // integrator uses; the old 0.31 against a 0.32 divisor slipped 3%.
  // 20 radial segments, matching the ProceduralForklift tyre below: at 16 the
  // 0.64 m rim facets 125 mm, which reads while it spins, and 20 takes that to
  // 100 mm. All of it lands on ONE shared geometry drawn through the wheel
  // InstancedMesh - a one-off, not per wheel or per vehicle. Divisible by 4, so
  // the 0.32 m radius that sets ground contact is byte-identical.
  wheel: createCompactWheelGeometry(),
  // Deliberately still a torus. Two dished-lathe replacements were designed and
  // previewed (compactSteeringWheelREJECTED in the spec cited above) and both
  // rendered as a solid lid. A steering wheel is defined by its spokes, its hub
  // and the OPEN sectors between them, and none of those is a surface of
  // revolution; at 0.148 radius against 0.0156 half-thickness the part is 1:19
  // flat, so no lathe dish is deep enough to separate rim from web, and
  // LatheGeometry averages normals along the whole profile, which blurs the one
  // step that might have read. The hoop at least keeps the hole, which is this
  // part's entire silhouette at 0.3 m behind 0.5-opacity glass.
  steeringWheel: new THREE.TorusGeometry(0.13, 0.018, 6, 14),
};

/**
 * Compact (low-tier) forklift materials.
 *
 * This variant DOES render at `low`, where there is no composer and the
 * renderer's own Neutral curve is the only tone map. `toneMapped` is therefore
 * true on every emissive here: `toneMapped: false` plus an emissive above 1.0
 * clips to a flat white swatch on that path, whereas the Neutral curve rolls it
 * off. Inside a composer the flag is inert either way, because the composer
 * forces `gl.toneMapping` to `NoToneMapping`, so `true` is correct on both.
 *
 * Metalness follows the same dielectric/metal split as the authored model:
 * paint is 0 with a clearcoat, steel is 1.
 */
/**
 * SURFACE FINISH. Every opaque, non-emissive material below carries the
 * `vehicle` world-surface profile, sampled in OBJECT space so the detail is
 * welded to the truck instead of swimming through a world-space field as it
 * drives. This variant is what the wide cameras render, and it was the whole of
 * `world-forklifts` reading 100% flat at `overview` for four passes.
 *
 * The clearcoat on the two paints is the reason this needed a profile rather
 * than a tint: a grime term that only reaches `diffuseColor` sits UNDER the
 * coat's specular and is invisible, which is why `worldSurface` reaches into
 * `material.clearcoat` after `<lights_physical_fragment>` - the same fix
 * `vehicleSurface` made for the trailers.
 */
const compactForkliftMaterial = {
  yellow: applyWorldSurface(
    new THREE.MeshPhysicalMaterial({
      color: '#f6a800',
      roughness: 0.4,
      metalness: 0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    }),
    'vehicle'
  ),
  orange: applyWorldSurface(
    new THREE.MeshPhysicalMaterial({
      color: '#d97706',
      roughness: 0.44,
      metalness: 0,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
    }),
    'vehicle'
  ),
  // Painted dark trim: a dielectric, despite looking like metal.
  dark: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#262f38',
      roughness: 0.55,
      metalness: 0,
    }),
    'vehicle'
  ),
  steel: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#a4b0ba',
      roughness: 0.28,
      metalness: 1,
      envMapIntensity: 1.1,
    }),
    'metal'
  ),
  tyre: applyWorldSurface(
    new THREE.MeshStandardMaterial({ color: '#0f1216', roughness: 0.86, metalness: 0 }),
    'vehicle',
    { weatherWet: true }
  ),
  // `depthWrite` was left at its default `true` on a transparent material,
  // which lets the glass occlude whatever is meant to show through it.
  glass: new THREE.MeshPhysicalMaterial({
    color: '#18292e',
    roughness: 0.07,
    metalness: 0,
    ior: 1.52,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  }),
  headlight: new THREE.MeshStandardMaterial({
    color: '#2a2a26',
    emissive: '#fff1bd',
    emissiveIntensity: 1.4,
    roughness: 0.1,
    metalness: 0,
    toneMapped: true,
  }),
  tailLight: new THREE.MeshStandardMaterial({
    color: '#3d1112',
    emissive: '#ef4444',
    emissiveIntensity: 1.2,
    roughness: 0.2,
    metalness: 0,
    toneMapped: true,
  }),
};

const compactWheelPositions: ReadonlyArray<readonly [number, number, number]> = [
  [-COMPACT_FRONT_WHEEL.x, COMPACT_FRONT_WHEEL.y, COMPACT_FRONT_WHEEL.z],
  [COMPACT_FRONT_WHEEL.x, COMPACT_FRONT_WHEEL.y, COMPACT_FRONT_WHEEL.z],
  [-0.72, 0.3, -0.83],
  [0.72, 0.3, -0.83],
];
const compactInstanceMatrix = new THREE.Matrix4();
const compactInstancePosition = new THREE.Vector3();
const compactInstanceScale = new THREE.Vector3(1, 1, 1);
const compactWheelOrientation = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(0, 0, Math.PI / 2)
);
const compactWheelSpin = new THREE.Quaternion();
const compactWheelSteering = new THREE.Quaternion();
const compactWheelQuaternion = new THREE.Quaternion();
const compactStaticQuaternion = new THREE.Quaternion();

interface CompactDetailInstance {
  readonly position: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
}

const compactDarkDetails: readonly CompactDetailInstance[] = [
  { position: [-0.52, 1.53, -0.82], scale: [0.08, 1.02, 0.08] },
  { position: [0.52, 1.53, -0.82], scale: [0.08, 1.02, 0.08] },
  { position: [-0.52, 1.53, 0.13], scale: [0.08, 1.02, 0.08] },
  { position: [0.52, 1.53, 0.13], scale: [0.08, 1.02, 0.08] },
  { position: [0, 1.05, -0.48], scale: [0.62, 0.13, 0.55] },
  { position: [0, 1.34, -0.74], scale: [0.62, 0.54, 0.12] },
  { position: [0, 1.34, 0.02], scale: [0.92, 0.2, 0.24] },
  { position: [-0.78, 0.47, -0.18], scale: [0.16, 0.1, 0.88] },
  { position: [0.78, 0.47, -0.18], scale: [0.16, 0.1, 0.88] },
  { position: [0, 0.7, -1.425], scale: [1.02, 0.34, 0.035] },
];

/** The compact cab's posts, 5 cm longer under its raised roof (art D1). */
const compactRaisedDetails: readonly CompactDetailInstance[] = compactDarkDetails.map(
  (detail, i) =>
    i < 4
      ? {
          position: [detail.position[0], detail.position[1] + 0.025, detail.position[2]],
          scale: [detail.scale[0], detail.scale[1] + 0.05, detail.scale[2]],
        }
      : detail
);

const compactMastCrossbars: readonly CompactDetailInstance[] = [0.56, 1.22, 1.88].map((y) => ({
  position: [0, y, 0],
  scale: [1.05, 0.1, 0.14],
}));
/**
 * While the player drives it (art D2): the block of a dash the wheel ran
 * through makes room for the real one, and the top crossbar goes up out of the
 * driver's way.
 */
const COMPACT_DASH_INDEX = 6;
const compactDrivenDetails: readonly CompactDetailInstance[] = compactRaisedDetails.map(
  (detail, i) => (i === COMPACT_DASH_INDEX ? { ...detail, scale: [0, 0, 0] } : detail)
);
const compactDrivenCrossbars: readonly CompactDetailInstance[] = compactMastCrossbars.map(
  (bar, i) => (i === 2 ? { ...bar, position: [0, 2.26, 0] } : bar)
);

const setCompactInstances = (
  mesh: THREE.InstancedMesh | null,
  instances: readonly CompactDetailInstance[]
): void => {
  if (!mesh) return;
  instances.forEach(({ position, scale }, index) => {
    compactInstancePosition.set(...position);
    compactInstanceScale.set(...scale);
    compactInstanceMatrix.compose(
      compactInstancePosition,
      compactStaticQuaternion,
      compactInstanceScale
    );
    mesh.setMatrixAt(index, compactInstanceMatrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  compactInstanceScale.set(1, 1, 1);
};

const CompactForklift: React.FC<ForkliftModelProps> = ({
  cargoPresenceRef,
  load,
  forkHeightRef,
  mastTiltRef,
  steeringAngleRef,
  innerSteeringAngleRef,
  outerSteeringAngleRef,
  handling,
  driven = false,
}) => {
  const groundRef = useLevelGround(handling);
  const modelRef = useRef<THREE.Group>(null);
  const wheelRef = useRef<THREE.InstancedMesh>(null);
  const mastRef = useRef<THREE.InstancedMesh>(null);
  const mastCrossbarRef = useRef<THREE.InstancedMesh>(null);
  const forkRef = useRef<THREE.InstancedMesh>(null);
  const darkDetailRef = useRef<THREE.InstancedMesh>(null);
  const sideGlassRef = useRef<THREE.InstancedMesh>(null);
  const headlightRef = useRef<THREE.InstancedMesh>(null);
  const tailLightRef = useRef<THREE.InstancedMesh>(null);
  const mastAssemblyTiltRef = useRef<THREE.Group>(null);
  const forkAssemblyRef = useRef<THREE.Group>(null);
  const cargoGroupRef = useRef<THREE.Group>(null);
  const cargoMaterialsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const wheelAngleRef = useRef(0);
  const worldPositionRef = useRef(new THREE.Vector3());
  const previousWorldPositionRef = useRef(new THREE.Vector3());
  const hasPreviousWorldPositionRef = useRef(false);
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);

  const roomy = useArtSwitch('D1');
  const seated = useArtSwitch('D2') && roomy && driven;
  useLayoutEffect(() => {
    setCompactInstances(
      darkDetailRef.current,
      seated ? compactDrivenDetails : roomy ? compactRaisedDetails : compactDarkDetails
    );
    setCompactInstances(
      mastCrossbarRef.current,
      seated ? compactDrivenCrossbars : compactMastCrossbars
    );
    setCompactInstances(sideGlassRef.current, [
      { position: [-0.61, 1.56, -0.34], scale: [1, 1, 1] },
      { position: [0.61, 1.56, -0.34], scale: [1, 1, 1] },
    ]);
    setCompactInstances(headlightRef.current, [
      { position: [-0.28, 0.82, 0.555], scale: [0.28, 0.2, 0.04] },
      { position: [0.28, 0.82, 0.555], scale: [0.28, 0.2, 0.04] },
    ]);
    setCompactInstances(tailLightRef.current, [
      { position: [-0.46, 0.75, -1.445], scale: [0.25, 0.18, 0.04] },
      { position: [0.46, 0.75, -1.445], scale: [0.25, 0.18, 0.04] },
    ]);

    if (mastRef.current) {
      [-0.48, 0.48].forEach((x, index) => {
        compactInstancePosition.set(x, 1.22, 0);
        compactInstanceMatrix.compose(
          compactInstancePosition,
          compactStaticQuaternion,
          compactInstanceScale
        );
        mastRef.current?.setMatrixAt(index, compactInstanceMatrix);
      });
      mastRef.current.instanceMatrix.needsUpdate = true;
      mastRef.current.computeBoundingSphere();
    }

    if (forkRef.current) {
      COMPACT_FORK_LOAD.centres.forEach((x, index) => {
        compactInstancePosition.set(x, COMPACT_FORK_LOAD.y, COMPACT_FORK_LOAD.z);
        compactInstanceMatrix.compose(
          compactInstancePosition,
          compactStaticQuaternion,
          compactInstanceScale
        );
        forkRef.current?.setMatrixAt(index, compactInstanceMatrix);
      });
      forkRef.current.instanceMatrix.needsUpdate = true;
      forkRef.current.computeBoundingSphere();
    }

    if (wheelRef.current) {
      wheelRef.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      compactWheelPositions.forEach(([x, y, z], index) => {
        compactInstancePosition.set(x, y, z);
        compactInstanceMatrix.compose(
          compactInstancePosition,
          compactWheelOrientation,
          compactInstanceScale
        );
        wheelRef.current?.setMatrixAt(index, compactInstanceMatrix);
      });
      wheelRef.current.instanceMatrix.needsUpdate = true;
      wheelRef.current.computeBoundingSphere();
    }
  }, [roomy, seated]);

  const lastWheelPoseRef = useRef({
    angle: Number.NaN,
    centre: Number.NaN,
    inner: Number.NaN,
    outer: Number.NaN,
  });

  useFrame(() => {
    if (!isTabVisible) {
      hasPreviousWorldPositionRef.current = false;
      return;
    }

    if (forkAssemblyRef.current) {
      forkAssemblyRef.current.position.y = forkHeightRef?.current ?? 0;
    }
    if (mastAssemblyTiltRef.current) {
      mastAssemblyTiltRef.current.rotation.x = mastTiltRef?.current ?? 0;
    }
    applyCargoPresence(cargoPresenceRef, cargoGroupRef.current, cargoMaterialsRef.current);

    if (!modelRef.current || !wheelRef.current) return;
    modelRef.current.getWorldPosition(worldPositionRef.current);
    if (!hasPreviousWorldPositionRef.current) {
      previousWorldPositionRef.current.copy(worldPositionRef.current);
      hasPreviousWorldPositionRef.current = true;
    } else {
      const distance = worldPositionRef.current.distanceTo(previousWorldPositionRef.current);
      previousWorldPositionRef.current.copy(worldPositionRef.current);
      if (distance > 0 && distance <= 2) {
        wheelAngleRef.current += distance / FORKLIFT_WHEEL_RADIUS;
      }
    }

    const centreSteering = steeringAngleRef?.current ?? 0;
    const innerSteering = innerSteeringAngleRef?.current ?? centreSteering;
    const outerSteering = outerSteeringAngleRef?.current ?? centreSteering;
    const lastWheelPose = lastWheelPoseRef.current;
    if (
      wheelAngleRef.current === lastWheelPose.angle &&
      centreSteering === lastWheelPose.centre &&
      innerSteering === lastWheelPose.inner &&
      outerSteering === lastWheelPose.outer
    ) {
      return;
    }
    lastWheelPose.angle = wheelAngleRef.current;
    lastWheelPose.centre = centreSteering;
    lastWheelPose.inner = innerSteering;
    lastWheelPose.outer = outerSteering;

    compactWheelSpin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, wheelAngleRef.current);

    for (let index = 0; index < compactWheelPositions.length; index++) {
      const [x, y, z] = compactWheelPositions[index];
      const rearSteering =
        index === 2
          ? centreSteering > 0
            ? outerSteering
            : innerSteering
          : index === 3
            ? centreSteering > 0
              ? innerSteering
              : outerSteering
            : 0;
      // Rear-axle steering: a rear wheel yaws opposite to the turn it produces.
      compactWheelSteering.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -rearSteering);
      compactWheelQuaternion
        .copy(compactWheelSteering)
        .multiply(compactWheelOrientation)
        .multiply(compactWheelSpin);
      compactInstancePosition.set(x, y, z);
      compactInstanceMatrix.compose(
        compactInstancePosition,
        compactWheelQuaternion,
        compactInstanceScale
      );
      wheelRef.current?.setMatrixAt(index, compactInstanceMatrix);
    }
    wheelRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={modelRef} name="compact-forklift-model">
      <mesh
        geometry={compactForkliftGeometry.body}
        material={compactForkliftMaterial.yellow}
        position={[0, COMPACT_BODY.y, COMPACT_BODY.z]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={compactForkliftGeometry.counterweight}
        material={compactForkliftMaterial.orange}
        position={[0, 0.64, -1.13]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={darkDetailRef}
        args={[
          compactForkliftGeometry.detailBox,
          compactForkliftMaterial.dark,
          compactDarkDetails.length,
        ]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={compactForkliftGeometry.glass}
        material={compactForkliftMaterial.glass}
        // Two dark panes between the driver and the hall are too many (art D2).
        visible={!seated}
        position={[0, 1.55, 0.18]}
        renderOrder={COMPACT_GLASS_RENDER_ORDER}
      />
      <instancedMesh
        ref={sideGlassRef}
        args={[compactForkliftGeometry.sideGlass, compactForkliftMaterial.glass, 2]}
        visible={!seated}
        renderOrder={COMPACT_GLASS_RENDER_ORDER}
      />
      <mesh
        geometry={compactForkliftGeometry.roof}
        material={compactForkliftMaterial.yellow}
        position={[0, roomy ? FORKLIFT_CAB_ROOF.compact.top - 0.05 : 2.08, -0.35]}
        castShadow
        receiveShadow
      />
      {roomy ? (
        <ForkliftSteeringWheel
          tier="compact"
          steeringAngleRef={steeringAngleRef}
          material={compactForkliftMaterial.dark}
        />
      ) : (
        // ART D1: goes when D1 is on for good
        <mesh
          geometry={compactForkliftGeometry.steeringWheel}
          material={compactForkliftMaterial.dark}
          // Where its operator's hands reach it (forkliftCrew.ts
          // FORKLIFT_OPERATOR_WHEEL): at z -0.28 it stood in their lap.
          position={[0, 1.3, -0.08]}
          rotation={[-0.38, 0, 0]}
          castShadow
          receiveShadow
        />
      )}
      {seated && (
        <ForkliftDriverSeat
          tier="compact"
          dashMaterial={compactForkliftMaterial.dark}
          steeringAngleRef={steeringAngleRef}
          forkHeightRef={forkHeightRef}
          mastTiltRef={mastTiltRef}
        />
      )}
      <group
        ref={mastAssemblyTiltRef}
        name="compact-forklift-mast"
        position={[0, 0, COMPACT_MAST_Z]}
      >
        <instancedMesh
          ref={mastRef}
          args={[compactForkliftGeometry.mast, compactForkliftMaterial.steel, 2]}
          castShadow
          receiveShadow
        />
        <instancedMesh
          ref={mastCrossbarRef}
          args={[
            compactForkliftGeometry.detailBox,
            compactForkliftMaterial.steel,
            compactMastCrossbars.length,
          ]}
          castShadow
          receiveShadow
        />
        <group ref={forkAssemblyRef}>
          <mesh
            geometry={compactForkliftGeometry.detailBox}
            material={compactForkliftMaterial.steel}
            position={[0, 0.365, 0.06]}
            scale={[1.02, 0.32, 0.13]}
            castShadow
            receiveShadow
          />
          <instancedMesh
            name="compact-forklift-tines"
            ref={forkRef}
            args={[compactForkliftGeometry.fork, compactForkliftMaterial.steel, 2]}
            castShadow
            receiveShadow
          />
          <group
            ref={cargoGroupRef}
            name="compact-forklift-cargo"
            position={COMPACT_FORK_LOAD.palletPosition}
            visible={(cargoPresenceRef?.current ?? 0) > 0.01}
          >
            <CarriedLoad
              load={load}
              opacity={cargoPresenceRef?.current ?? 0}
              materialRefs={cargoMaterialsRef}
            />
          </group>
        </group>
      </group>
      <group ref={groundRef}>
        <instancedMesh
          ref={wheelRef}
          args={[compactForkliftGeometry.wheel, compactForkliftMaterial.tyre, 4]}
          castShadow
          receiveShadow
        />
      </group>
      <instancedMesh
        ref={headlightRef}
        args={[compactForkliftGeometry.detailBox, compactForkliftMaterial.headlight, 2]}
      />
      <instancedMesh
        ref={tailLightRef}
        args={[compactForkliftGeometry.detailBox, compactForkliftMaterial.tailLight, 2]}
      />
    </group>
  );
};

// GLTF Model version
interface AuthoredWheelNode {
  readonly object: THREE.Object3D;
  readonly baseQuaternion: THREE.Quaternion;
  readonly steered: boolean;
  /** Measured from the GLB at load. The two axles are different sizes. */
  readonly radius: number;
}

interface AuthoredMastNode {
  readonly object: THREE.Object3D;
  readonly baseQuaternion: THREE.Quaternion;
  /** What the mast leans about, in model space. */
  readonly foot: THREE.Vector3;
}

/**
 * The fork carriage, plus the direction it actually travels.
 *
 * WHY THE AXIS IS MEASURED. The carriage node sits several levels down a
 * pivot-baked export in which each node carries a compensating rotation, so its
 * `position` is expressed in a rotated parent frame - writing `position.y`
 * moves the carriage along whatever direction that frame's +Y happens to be,
 * not up. On this GLB `lift01_11`'s local +Y resolves to (0, 0.37, 0.93) in
 * model space: raising the forks pushed them mostly FORWARD, out of the mast,
 * while the separately-mounted cargo group rose vertically and detached from
 * them. Deriving the axis from the parent's world quaternion is correct for any
 * node in any export, and it keeps working when the mast tilts, because the
 * parent's rotation is applied after this offset.
 */
interface AuthoredCarrierNode {
  readonly object: THREE.Object3D;
  readonly basePosition: THREE.Vector3;
  readonly liftAxis: THREE.Vector3;
  /** Parent-local units per metre of model-space travel. */
  readonly metresToLocal: number;
  /**
   * Ceiling on travel, measured from the mast's own height.
   *
   * Correcting the axis takes real carriage travel from 14 cm to the full
   * `FORK_LIFT_HEIGHT` of 1.2 m on a mast that measures 1.57 m, and the lift
   * cycle runs continuously. Bounding it against the authored geometry means a
   * wrong assumption degrades to "the mast does not extend far enough" rather
   * than to forks punching out through the top of the mast every two seconds.
   */
  readonly maxLift: number;
}

interface AuthoredRamNode {
  readonly object: THREE.Object3D;
  readonly basePositionY: number;
  readonly baseScaleY: number;
  readonly geometryMinY: number;
}

const authoredWheelSpin = new THREE.Quaternion();
const authoredWheelSteering = new THREE.Quaternion();
const authoredMastTilt = new THREE.Quaternion();
const authoredMastAxis = new THREE.Vector3(1, 0, 0);
const authoredModelUp = new THREE.Vector3(0, 1, 0);
const authoredScratchBox = new THREE.Box3();
const authoredScratchSize = new THREE.Vector3();
const authoredScratchQuaternion = new THREE.Quaternion();
const authoredScratchScale = new THREE.Vector3();

/**
 * Wheel radius from the node's own bounds, in model space.
 *
 * The wheel pair is spread along X with its axle along X, so the Y and Z
 * extents are both the diameter. Guarded: a decode that returns a degenerate or
 * absurd box falls back to the authored constant rather than dividing the spin
 * by something near zero.
 */
const measureWheelRadius = (node: THREE.Object3D): number => {
  authoredScratchBox.setFromObject(node);
  if (authoredScratchBox.isEmpty()) return FORKLIFT_WHEEL_RADIUS;
  authoredScratchBox.getSize(authoredScratchSize);
  const radius = Math.max(authoredScratchSize.y, authoredScratchSize.z) * 0.5;
  return Number.isFinite(radius) && radius > 0.05 && radius < 1.5 ? radius : FORKLIFT_WHEEL_RADIUS;
};

/**
 * Shared rear counterweight detail fitted to the measured raked recesses of
 * `scripts/blender/authored/forklift-chassis-unit.py` (CW_FACE_Z -1.215 at
 * y 0.47, RAKE 0.227, tail-lamp pockets x +/-0.262..0.335, y 0.58..0.80).
 * Replaces a monochrome yellow tail with distinct red/amber lamp lenses, a
 * dark cast counterweight radiator louver grille, and bumper/tow-pin contrast
 * in three shared module-level draws per forklift.
 */
const AUTHORED_FORKLIFT_REAR = (() => {
  const CW_FACE_Z = -1.215;
  const CW_FACE_Y = 0.47;
  const RAKE = 0.227;
  const RAKE_ANGLE = Math.atan(RAKE);
  const faceZ = (y: number) => CW_FACE_Z + RAKE * (y - CW_FACE_Y);
  const rakedBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    zOffset: number
  ): THREE.BufferGeometry => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateX(RAKE_ANGLE);
    g.translate(x, y, faceZ(y) + zOffset);
    return g;
  };
  const merge = (parts: THREE.BufferGeometry[]) => {
    // RoundedBoxGeometry has no index: a list holding one merges unindexed.
    const plain = parts.some((p) => !p.index)
      ? parts.map((p) => (p.index ? p.toNonIndexed() : p))
      : parts;
    const merged = mergeGeometries(plain, false);
    new Set([...parts, ...plain]).forEach((p) => p.dispose());
    if (!merged) throw new Error('Could not build authored forklift rear trim');
    merged.computeBoundingSphere();
    return merged;
  };

  // Dark cast-iron counterweight louver grille + tail-lamp bezels + lower steel bumper cap.
  const trimParts = (cast: boolean): THREE.BufferGeometry[] => [
    // Radiator intake recess backing plate on the raked counterweight rear.
    rakedBox(0.37, 0.19, 0.01, 0, 0.685, -0.002),
    // Five angled horizontal louver slats across the counterweight grille.
    ...[-0.068, -0.034, 0, 0.034, 0.068].map((dy) => {
      const slat = new THREE.BoxGeometry(0.35, 0.015, 0.016);
      slat.rotateX(RAKE_ANGLE + 0.35);
      slat.translate(0, 0.685 + dy, faceZ(0.685 + dy) - 0.008);
      return slat;
    }),
    // Left and right dark rubber tail-lamp housing bezels seated in the recesses.
    ...[-1, 1].map((side) => rakedBox(0.068, 0.214, 0.012, side * 0.298, 0.69, 0.01)),
    ...(cast
      ? // A rolled cast bumper in two halves either side of the tow-pin
        // pocket, its back face on the measured rear (-1.264), and the
        // pocket's back wall (`frmCounterweight`).
        [
          ...[-1, 1].map((side) =>
            new RoundedBoxGeometry(0.24, 0.11, 0.07, 3, 0.03).translate(side * 0.17, 0.408, -1.229)
          ),
          new THREE.BoxGeometry(0.1, 0.11, 0.012).translate(0, 0.408, -1.206),
        ]
      : [
          // Lower dark cast-steel rear bumper wear plate and recessed tow-pin cap.
          new THREE.BoxGeometry(0.55, 0.105, 0.022).translate(0, 0.408, -1.258),
          new THREE.CylinderGeometry(0.015, 0.015, 0.07, 10).translate(0, 0.445, -1.233),
        ]),
  ];
  // Bright steel in the cast rear: the tow pin standing in its pocket with a
  // head and a ring to pull it by, and the lifting eyes on the counterweight
  // bosses (`FORKLIFT_COUNTERWEIGHT_TOP`).
  const steelParts = [
    new THREE.CylinderGeometry(0.015, 0.015, 0.15, 10).translate(0, 0.42, -1.236),
    new THREE.CylinderGeometry(0.027, 0.027, 0.014, 12).translate(0, 0.5, -1.236),
    new THREE.TorusGeometry(0.02, 0.005, 6, 12).translate(0, 0.53, -1.236),
    ...FORKLIFT_COUNTERWEIGHT_TOP.eyes.map(([x, z]) =>
      new THREE.TorusGeometry(0.032, 0.01, 8, 16).translate(
        x,
        FORKLIFT_COUNTERWEIGHT_TOP.top + 0.052,
        z
      )
    ),
  ];

  // Tall crimson brake/tail lenses (lower two-thirds of each tail-lamp recess).
  const redParts = [-1, 1].map((side) => rakedBox(0.056, 0.122, 0.014, side * 0.298, 0.652, 0.004));
  // Upper amber turn-indicator lenses (top third of each tail-lamp recess).
  const amberParts = [-1, 1].map((side) =>
    rakedBox(0.056, 0.064, 0.014, side * 0.298, 0.754, 0.004)
  );

  function mergeLenses(parts: THREE.BufferGeometry[]) {
    const axis = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), RAKE_ANGLE);
    const lenses = parts.map((part) => {
      part.computeBoundingBox();
      const centre = part.boundingBox!.getCenter(new THREE.Vector3()).addScaledVector(axis, 0.007);
      return {
        centre: centre.toArray(),
        axis: axis.toArray(),
        radius: 0.067,
        range: 0.53,
        tint: '#ffffff',
      };
    });
    const geometry = merge(parts);
    geometry.userData.lenses = lenses;
    return geometry;
  }
  return {
    trimGeometry: merge(trimParts(false)),
    trimCastGeometry: merge(trimParts(true)),
    steelGeometry: merge(steelParts),
    redGeometry: mergeLenses(redParts),
    amberGeometry: mergeLenses(amberParts),
    trimMaterial: applyWorldSurface(
      new THREE.MeshStandardMaterial({
        name: 'forklift-rear-cast-trim',
        color: '#20262c',
        roughness: 0.64,
        metalness: 0.06,
      }),
      'vehicle'
    ),
    redMaterial: new THREE.MeshStandardMaterial({
      name: 'forklift-rear-tail-red',
      color: '#6b0f14',
      emissive: '#ef4444',
      emissiveIntensity: 0.75,
      roughness: 0.18,
      metalness: 0,
      toneMapped: true,
    }),
    amberMaterial: new THREE.MeshStandardMaterial({
      name: 'forklift-rear-tail-amber',
      color: '#7c4108',
      emissive: '#f59e0b',
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0,
      toneMapped: true,
    }),
  };
})();

/**
 * Guard, mast and carriage structure built over forklift.glb
 * (`forkliftGuardGeometry.ts`), shared by every authored forklift. The mast
 * and carriage parts are hung from the glb's own mast and carrier nodes
 * through a wrapper holding the inverse of the node's rest transform, so they
 * are authored in model space and still tilt and lift with the node.
 */
visualTerm('frmCounterweight');
const AUTHORED_FORKLIFT_STRUCTURE = {
  guard: createForkliftGuardGeometry(),
  guardCast: createForkliftGuardGeometry(true),
  mast: createForkliftMastGeometry(),
  carriage: createForkliftCarriageGeometry(),
};
/** The same guard with head room, a foot well and posts of its own (art D1), built when asked for. */
const raisedGuards: Record<string, THREE.BufferGeometry> = {};
/** Its dash (art D2): none, with levers that stand still, or without for the driver's seat to draw. */
type GuardDash = 'none' | 'levers' | 'driven';
const authoredGuard = (cast: boolean, raised: boolean, dash: GuardDash): THREE.BufferGeometry => {
  // ART D1: goes when D1 is on for good
  if (!raised)
    return cast ? AUTHORED_FORKLIFT_STRUCTURE.guardCast : AUTHORED_FORKLIFT_STRUCTURE.guard;
  return (raisedGuards[`${cast}-${dash}`] ??= createForkliftGuardGeometry(cast, true, dash));
};
/** The carriage with tines of real thickness (art D2), built when asked for. */
let tinedCarriage: THREE.BufferGeometry | null = null;
let forgedCarriage: THREE.BufferGeometry | null = null;
const ORIGIN = new THREE.Vector3();
/** Under D1 the raised guard stands in for the authored tubes, and the wheel for a larger one. */
const REPLACED_CAB_NODES = new Set(['forklift-frame-25', 'forklift-handle-39']);
const CHAIR_NODE = /^forklift-chair-/;
/** Slides the chair back and lowers it about its seat box, whatever frame its node is in. */
const seatChairBack = (node: THREE.Object3D): void => {
  if (!node.parent) return;
  const { back, up, squash, base } = FORKLIFT_CAB_CHAIR;
  const move = new THREE.Matrix4()
    .makeTranslation(0, base + up, -back)
    .multiply(new THREE.Matrix4().makeScale(1, squash, 1))
    .multiply(new THREE.Matrix4().makeTranslation(0, -base, 0));
  node.matrix.copy(node.parent.matrixWorld).invert().multiply(move).multiply(node.matrixWorld);
  node.matrixAutoUpdate = false;
  node.updateMatrixWorld(true);
};
/** The solid guard roof plate: replaced by the open slatted top. */
const AUTHORED_GUARD_ROOF_NODE = 'forklift-roof-28';

const hangInModelSpace = (
  node: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  name: string,
  castShadow = true
) => {
  const wrapper = new THREE.Group();
  wrapper.name = name;
  wrapper.matrixAutoUpdate = false;
  wrapper.matrix.copy(node.matrixWorld).invert();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  wrapper.add(mesh);
  node.add(wrapper);
};

const GLTFForklift: React.FC<ForkliftModelProps> = ({
  cargoPresenceRef,
  load,
  isMoving,
  forkHeightRef,
  mastTiltRef,
  steeringAngleRef,
  grime = 0.7,
  handling,
  driven = false,
}) => {
  const rolls = useArtSwitch('D3') && !!handling;
  const roomy = useArtSwitch('D1');
  const fitted = useArtSwitch('D2') && roomy;
  const forged = useArtSwitch('endCars') && fitted;
  // ART D2: 'none' goes when D2 is on for good
  const dash: GuardDash = fitted ? (driven ? 'driven' : 'levers') : 'none';
  const { scene } = useDracoGLTF(MODEL_PATHS.forklift);
  const modelRef = useRef<THREE.Group>(null);
  const cargoRef = useRef<THREE.Group>(null);
  const cargoMastRef = useRef<THREE.Group>(null);
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);

  const cargoMaterialsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const wheelNodesRef = useRef<AuthoredWheelNode[]>([]);
  const travelDistanceRef = useRef(0);
  const mastRootRef = useRef<AuthoredMastNode | null>(null);
  const forkCarrierRef = useRef<AuthoredCarrierNode | null>(null);
  const ramNodesRef = useRef<AuthoredRamNode[]>([]);
  const worldPositionRef = useRef(new THREE.Vector3());
  const previousWorldPositionRef = useRef(new THREE.Vector3());
  const hasPreviousWorldPositionRef = useRef(false);
  const lampLitRef = useRef<boolean | null>(null);

  const chassisRef = useRef<THREE.Mesh>(null);
  const chassisGeometry = useMemo(
    () => (scene.getObjectByName('forklift-base-24') as THREE.Mesh | undefined)?.geometry,
    [scene]
  );
  const materials = useMemo(() => createAuthoredForkliftMaterials(grime), [grime]);
  useEffect(() => () => materials.all.forEach((material) => material.dispose()), [materials]);

  // The counterweight as a casting (`frmCounterweight`): swap the guard's
  // slab for the cast top, the flat bumper plate for the rolled bumper and
  // its tow-pin pocket, and show the steel pin and lifting eyes.
  const guardRef = useRef<THREE.Mesh>(null);
  const rearTrimRef = useRef<THREE.Mesh>(null);
  const rearSteelRef = useRef<THREE.Mesh>(null);
  useLayoutEffect(
    () =>
      onVisualTerm('frmCounterweight', (value) => {
        const cast = value > 0.5;
        if (guardRef.current) guardRef.current.geometry = authoredGuard(cast, roomy, dash);
        if (rearTrimRef.current)
          rearTrimRef.current.geometry = cast
            ? AUTHORED_FORKLIFT_REAR.trimCastGeometry
            : AUTHORED_FORKLIFT_REAR.trimGeometry;
        if (rearSteelRef.current) rearSteelRef.current.visible = cast;
      }),
    [roomy, dash]
  );

  // Clone the scene, remap its materials, and capture the animated nodes.
  const clonedScene = React.useMemo(() => {
    const clone = scene.clone();
    // Local transforms are cloned but world matrices are not, and both the
    // wheel measurement and the lift-axis derivation read world transforms.
    clone.updateMatrixWorld(true);
    chassisRef.current = null;
    wheelNodesRef.current = [];
    mastRootRef.current = null;
    forkCarrierRef.current = null;
    ramNodesRef.current = [];
    const carrierCandidates = new Map<string, THREE.Object3D>();
    // Collected into an array rather than written straight to the ref, for the
    // same reason the wheel nodes are: control-flow analysis narrows a null-reset
    // ref (or a null-initialised local) to `null` and cannot see the assignment
    // inside the traverse callback, so reading it back below would type as
    // `never`. An array element access is not narrowed that way.
    const mastCandidates: AuthoredMastNode[] = [];
    clone.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        if (child.name === 'forklift-base-24') chassisRef.current = mesh;
        child.castShadow = true;
        child.receiveShadow = true;
        const isRam = RAM_NODE_NAMES.has(child.name);
        const sourceName = (mesh.material as THREE.Material | undefined)?.name ?? '';
        const replacement = isRam
          ? materials.ram
          : STRUCTURAL_PAINT_NODES.has(child.name)
            ? materials.byName['structural-graphite']
            : materials.byName[sourceName];
        if (replacement) mesh.material = replacement;
        if (child.name === AUTHORED_GUARD_ROOF_NODE) mesh.visible = false;
        if (roomy && REPLACED_CAB_NODES.has(child.name)) mesh.visible = false;
        if (roomy && CHAIR_NODE.test(child.name)) seatChairBack(child);
        if (TELESCOPING_RAM_NODES.has(child.name) && mesh.geometry) {
          mesh.geometry.computeBoundingBox();
          ramNodesRef.current.push({
            object: child,
            basePositionY: child.position.y,
            baseScaleY: child.scale.y,
            geometryMinY: mesh.geometry.boundingBox?.min.y ?? 0,
          });
        }
      }
      const name = child.name.toLowerCase();
      if (name === 'wheelsb_1' || name === 'wheelsf_3') {
        wheelNodesRef.current.push({
          object: child,
          baseQuaternion: child.quaternion.clone(),
          steered: name === 'wheelsb_1',
          radius: measureWheelRadius(child),
        });
      }
      if (FORK_CARRIER_NODES.includes(child.name)) carrierCandidates.set(child.name, child);
      if (name === 'hydraulics_front_13') {
        mastCandidates.push({
          object: child,
          baseQuaternion: child.quaternion.clone(),
          foot: new THREE.Vector3().setFromMatrixPosition(child.matrixWorld),
        });
      }
    });

    if (roomy) joinForkliftStillParts(clone, fitted, forged);

    const carrier = FORK_CARRIER_NODES.map((nodeName) => carrierCandidates.get(nodeName)).find(
      Boolean
    );
    const mastNode = mastCandidates[0] ?? null;
    const structural = materials.byName['structural-graphite'];
    if (mastCandidates[0]) {
      hangInModelSpace(
        mastCandidates[0].object,
        AUTHORED_FORKLIFT_STRUCTURE.mast,
        structural,
        'authored-forklift-mast-detail'
      );
    }
    if (carrier) {
      hangInModelSpace(
        carrier,
        // ART endCars: the tined one goes when endCars is on for good
        // ART D2: the first goes when D2 is on for good
        forged
          ? (forgedCarriage ??= createForkliftForkCarriage())
          : fitted
            ? (tinedCarriage ??= createForkliftCarriageGeometry(true))
            : AUTHORED_FORKLIFT_STRUCTURE.carriage,
        structural,
        'authored-forklift-carriage-detail',
        // Chains and sheaves sit in the mast's own shadow; no shadow pass
        // keeps the forklift within +6 calls (3 colour + 2 shadow - roof).
        false
      );
    }
    mastRootRef.current = mastNode;
    const mastRoot = mastNode?.object;
    let maxLift = 0.95;
    if (mastRoot) {
      authoredScratchBox.setFromObject(mastRoot);
      if (!authoredScratchBox.isEmpty()) {
        authoredScratchBox.getSize(authoredScratchSize);
        maxLift = THREE.MathUtils.clamp(authoredScratchSize.y * 0.6, 0.3, 1.6);
      }
    }
    if (carrier) {
      const parent = carrier.parent;
      if (parent) {
        parent.getWorldQuaternion(authoredScratchQuaternion);
        parent.getWorldScale(authoredScratchScale);
      } else {
        authoredScratchQuaternion.identity();
        authoredScratchScale.set(1, 1, 1);
      }
      const liftAxis = authoredModelUp
        .clone()
        .applyQuaternion(authoredScratchQuaternion.invert())
        .normalize();
      const parentScale = Math.abs(authoredScratchScale.y);
      forkCarrierRef.current = {
        object: carrier,
        basePosition: carrier.position.clone(),
        liftAxis,
        metresToLocal: parentScale > 1e-6 ? 1 / parentScale : 1,
        maxLift,
      };
    }
    return clone;
  }, [materials, scene, roomy, fitted, forged]);

  useLayoutEffect(() => {
    if (!rolls || !handling) return undefined;
    handling.cargo = cargoRef.current;
    return () => {
      handling.cargo = null;
    };
  }, [rolls, handling]);

  // Drive visible pose from the authoritative parent transform. Wheel rotation
  // is distance-correct, so frame rate and speed changes cannot alter slip.
  useFrame(() => {
    if (!isTabVisible) {
      hasPreviousWorldPositionRef.current = false;
      return;
    }
    if (!modelRef.current) return;

    const mastTilt = mastTiltRef?.current ?? 0;
    if (mastRootRef.current) {
      authoredMastTilt.setFromAxisAngle(authoredMastAxis, mastTilt);
      mastRootRef.current.object.quaternion
        .copy(mastRootRef.current.baseQuaternion)
        .multiply(authoredMastTilt);
    }
    if (cargoMastRef.current) {
      cargoMastRef.current.rotation.x = mastTilt;
      // The load leans about the mast's own foot (art endCars): about the truck's middle,
      // where it did, a mast tipped back left the pallet 4 cm clear of the forks.
      const { y, z } = forged && mastRootRef.current ? mastRootRef.current.foot : ORIGIN;
      const sin = Math.sin(mastTilt);
      const cos = Math.cos(mastTilt);
      cargoMastRef.current.position.set(0, y - y * cos + z * sin, z - y * sin - z * cos);
    }

    const forkHeight = forkHeightRef?.current ?? 0;
    const carrier = forkCarrierRef.current;
    const carriageLift = carrier ? Math.min(forkHeight, carrier.maxLift) : forkHeight;
    if (carrier) {
      carrier.object.position
        .copy(carrier.basePosition)
        .addScaledVector(carrier.liftAxis, carriageLift * carrier.metresToLocal);
    }
    // Rams telescope at half the carriage rate, which is what a two-stage mast
    // does. Scaling about the node origin would drop the rod through its own
    // mount, so the base is pinned using the node's own geometry bounds.
    if (ramNodesRef.current.length > 0) {
      const extension = 1 + carriageLift * 0.42;
      const rams = ramNodesRef.current;
      for (let i = 0; i < rams.length; i++) {
        const ram = rams[i];
        ram.object.scale.y = ram.baseScaleY * extension;
        ram.object.position.y =
          ram.basePositionY + ram.geometryMinY * ram.baseScaleY * (1 - extension);
      }
    }
    // The cargo rides the forks, so it tracks the CLAMPED travel. Using the
    // raw request here is how the pallet floats off the tines.
    if (cargoRef.current && forkHeightRef) {
      cargoRef.current.position.y = AUTHORED_PALLET_POSITION[1] + carriageLift;
    }

    // Work lamps follow the vehicle, not the clock: a forklift running inside
    // the mill has them on. Switched at the state boundary rather than ramped.
    if (lampLitRef.current !== isMoving) {
      lampLitRef.current = isMoving;
      materials.lampGlass.emissiveIntensity = isMoving ? 3.5 : 0;
    }

    applyCargoPresence(cargoPresenceRef, cargoRef.current, cargoMaterialsRef.current);

    modelRef.current.getWorldPosition(worldPositionRef.current);
    if (!hasPreviousWorldPositionRef.current) {
      previousWorldPositionRef.current.copy(worldPositionRef.current);
      hasPreviousWorldPositionRef.current = true;
    } else {
      const distance = worldPositionRef.current.distanceTo(previousWorldPositionRef.current);
      previousWorldPositionRef.current.copy(worldPositionRef.current);
      if (distance > 0 && distance <= 2) {
        travelDistanceRef.current += distance;
      }
    }

    // Distance is accumulated once and divided by EACH node's own radius, so
    // the 0.316 m drive wheels and the 0.250 m steered wheels both roll without
    // slip instead of sharing one divisor.
    const wheels = wheelNodesRef.current;
    for (let i = 0; i < wheels.length; i++) {
      const { object, baseQuaternion, steered, radius } = wheels[i];
      authoredWheelSpin.setFromAxisAngle(
        THREE.Object3D.DEFAULT_UP,
        travelDistanceRef.current / radius
      );
      authoredWheelSteering.setFromAxisAngle(
        THREE.Object3D.DEFAULT_UP,
        // The steered wheels are the rear axle, which yaws opposite to the turn.
        // Clamp visual yaw inside the counterweight wheel-well clearance (D-069)
        // while keeping the full physics turning radius in forkliftManualDrive.
        steered ? -THREE.MathUtils.clamp(steeringAngleRef?.current ?? 0, -0.34, 0.34) : 0
      );
      object.quaternion
        .copy(authoredWheelSteering)
        .multiply(baseQuaternion)
        .multiply(authoredWheelSpin);
    }
  });

  return (
    <group ref={modelRef}>
      <primitive object={clonedScene} scale={FORKLIFT_MODEL_SCALE} />
      {roomy && (
        <ForkliftSteeringWheel
          tier="authored"
          steeringAngleRef={steeringAngleRef}
          material={materials.byName['control-seat']}
        />
      )}
      {dash === 'driven' && (
        <ForkliftDriverSeat
          tier="authored"
          steeringAngleRef={steeringAngleRef}
          forkHeightRef={forkHeightRef}
          mastTiltRef={mastTiltRef}
        />
      )}
      {rolls && handling && wheelNodesRef.current.length === 2 && (
        <ForkliftRollingWheels
          handling={handling}
          shellRef={chassisRef}
          sharedShell={chassisGeometry}
          root={clonedScene}
          front={wheelNodesRef.current.find(({ steered }) => !steered)!.object}
          rear={wheelNodesRef.current.find(({ steered }) => steered)!.object}
          rubber={materials.byName['industrial-rubber']}
          steel={materials.byName['galvanized-steel']}
        />
      )}
      {chassisRef.current && chassisGeometry && (
        <GeneratedBoundary fallback={null}>
          <GeneratedGeometrySurface
            asset="forkliftChassisUnit"
            original={chassisGeometry}
            meshRef={chassisRef}
          />
        </GeneratedBoundary>
      )}
      <mesh
        ref={guardRef}
        name="authored-forklift-guard-detail"
        geometry={authoredGuard(false, roomy, dash)}
        material={materials.byName['structural-graphite']}
        castShadow
        receiveShadow
        dispose={null}
      />
      <group name="authored-forklift-rear-detail" dispose={null}>
        <mesh
          ref={rearTrimRef}
          geometry={AUTHORED_FORKLIFT_REAR.trimGeometry}
          material={AUTHORED_FORKLIFT_REAR.trimMaterial}
          castShadow
          receiveShadow
        />
        <mesh
          ref={rearSteelRef}
          geometry={AUTHORED_FORKLIFT_REAR.steelGeometry}
          material={materials.byName['galvanized-steel']}
          visible={false}
        />
        <mesh
          geometry={AUTHORED_FORKLIFT_REAR.redGeometry}
          material={AUTHORED_FORKLIFT_REAR.redMaterial}
        />
        <mesh
          geometry={AUTHORED_FORKLIFT_REAR.amberGeometry}
          material={AUTHORED_FORKLIFT_REAR.amberMaterial}
        />
      </group>
      {/* Add cargo on top if needed - always mounted, opacity animated */}
      <group ref={cargoMastRef} name="authored-forklift-cargo-mast">
        <group
          ref={cargoRef}
          position={AUTHORED_PALLET_POSITION}
          visible={(cargoPresenceRef?.current ?? 0) > 0.01}
        >
          <CarriedLoad
            load={load}
            opacity={cargoPresenceRef?.current ?? 0}
            materialRefs={cargoMaterialsRef}
          />
        </group>
      </group>
    </group>
  );
};

// Forklift model preload disabled - using procedural fallback
// useGLTF.preload(MODEL_PATHS.forklift);

const FORKLIFT_FALLBACK_GEOS = {
  box: new THREE.BoxGeometry(1, 1, 1),
  steeringWheel: new THREE.TorusGeometry(0.12, 0.02, 8, 16),
  hydraulicCylinder: new THREE.CylinderGeometry(0.06, 0.06, 1.8, 12),
  hydraulicLine: new THREE.CylinderGeometry(0.015, 0.015, 1.4, 8),
  frontTire: new THREE.CylinderGeometry(FORKLIFT_WHEEL_RADIUS, FORKLIFT_WHEEL_RADIUS, 0.22, 20),
  rearTire: new THREE.CylinderGeometry(
    FORKLIFT_REAR_WHEEL_RADIUS,
    FORKLIFT_REAR_WHEEL_RADIUS,
    0.22,
    20
  ),
  wheelHub: new THREE.CylinderGeometry(0.12, 0.12, 0.24, 12),
  lugNut: new THREE.CylinderGeometry(0.015, 0.015, 0.03, 6),
  headlight: new THREE.CylinderGeometry(0.08, 0.08, 0.05, 12),
} as const;

const FORKLIFT_FALLBACK_MATERIALS = {
  bodyAmber: new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.4, roughness: 0.5 }),
  sidePanel: new THREE.MeshStandardMaterial({
    color: '#d97706',
    metalness: 0.5,
    roughness: 0.4,
    envMapIntensity: 1.05,
  }),
  engineCover: new THREE.MeshStandardMaterial({ color: '#ea580c', metalness: 0.3, roughness: 0.6 }),
  darkTrim: new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.48 }),
  cabinBody: new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.2, roughness: 0.52 }),
  tire: new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.82 }),
  counterweight: new THREE.MeshStandardMaterial({
    color: '#374151',
    metalness: 0.7,
    roughness: 0.3,
    envMapIntensity: 1.05,
  }),
  darkSteel: new THREE.MeshStandardMaterial({
    color: '#374151',
    metalness: 0.8,
    roughness: 0.2,
    envMapIntensity: 1.05,
  }),
  crossBar: new THREE.MeshStandardMaterial({
    color: '#4b5563',
    metalness: 0.7,
    roughness: 0.3,
    envMapIntensity: 1.05,
  }),
  hydraulicRod: new THREE.MeshStandardMaterial({
    color: '#6b7280',
    metalness: 0.9,
    roughness: 0.1,
    envMapIntensity: 1.05,
  }),
  forkSteel: new THREE.MeshStandardMaterial({
    color: '#6b7280',
    metalness: 0.85,
    roughness: 0.15,
    envMapIntensity: 1.05,
  }),
  wheelHub: new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    metalness: 0.6,
    roughness: 0.4,
    envMapIntensity: 1.05,
  }),
  glass: new THREE.MeshStandardMaterial({
    color: '#18292e',
    metalness: 0,
    roughness: 0.08,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    envMapIntensity: 1.35,
  }),
  headlight: new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#fef3c7',
    emissiveIntensity: 0.5,
    roughness: 0.14,
  }),
  taillight: new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#ef4444',
    emissiveIntensity: 0.3,
    roughness: 0.14,
  }),
  mirror: new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    metalness: 0.9,
    roughness: 0.1,
    envMapIntensity: 1.05,
  }),
} as const;

// Procedural fallback (improved from original)
const ProceduralForklift: React.FC<ForkliftModelProps> = ({
  cargoPresenceRef,
  load,
  forkHeightRef,
  mastTiltRef,
  steeringAngleRef,
  innerSteeringAngleRef,
  outerSteeringAngleRef,
  handling,
}) => {
  const groundRef = useLevelGround(handling);
  const modelRef = useRef<THREE.Group>(null);
  const wheelRefs = useRef<THREE.Mesh[]>([]);
  const wheelGroupRefs = useRef<THREE.Group[]>([]);
  const mastAssemblyRef = useRef<THREE.Group>(null);
  const forkTiltRef = useRef<THREE.Group>(null);
  const cargoTiltRef = useRef<THREE.Group>(null);
  const forksRef = useRef<THREE.Group>(null);
  const cargoRef = useRef<THREE.Group>(null);
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  const worldPositionRef = useRef(new THREE.Vector3());
  const previousWorldPositionRef = useRef(new THREE.Vector3());
  const hasPreviousWorldPositionRef = useRef(false);

  const cargoMaterialsRef = useRef<THREE.MeshStandardMaterial[]>([]);

  useFrame(() => {
    if (!isTabVisible) {
      hasPreviousWorldPositionRef.current = false;
      return;
    }

    // Update fork height directly from ref (no re-render needed)
    const forkHeight = forkHeightRef?.current ?? 0;
    if (forksRef.current) {
      forksRef.current.position.y = forkHeight;
    }
    if (cargoRef.current) {
      // Tines at 0.055 fill the pallet's pockets (0.025-0.085 at y 0.06).
      cargoRef.current.position.y = 0.06 + forkHeight;
    }
    const mastTilt = mastTiltRef?.current ?? 0;
    if (mastAssemblyRef.current) mastAssemblyRef.current.rotation.x = mastTilt;
    if (forkTiltRef.current) forkTiltRef.current.rotation.x = mastTilt;
    if (cargoTiltRef.current) cargoTiltRef.current.rotation.x = mastTilt;

    applyCargoPresence(cargoPresenceRef, cargoRef.current, cargoMaterialsRef.current);

    if (!modelRef.current) return;
    const centreSteering = steeringAngleRef?.current ?? 0;
    const wheelGroups = wheelGroupRefs.current;
    for (let index = 0; index < wheelGroups.length; index++) {
      const wheelGroup = wheelGroups[index];
      if (index < 2 || !wheelGroup) continue;
      // Rear-axle steering: a rear wheel yaws opposite to the turn it produces.
      wheelGroup.rotation.y = -(index === 2
        ? centreSteering > 0
          ? (outerSteeringAngleRef?.current ?? centreSteering)
          : (innerSteeringAngleRef?.current ?? centreSteering)
        : centreSteering > 0
          ? (innerSteeringAngleRef?.current ?? centreSteering)
          : (outerSteeringAngleRef?.current ?? centreSteering));
    }
    modelRef.current.getWorldPosition(worldPositionRef.current);
    if (!hasPreviousWorldPositionRef.current) {
      previousWorldPositionRef.current.copy(worldPositionRef.current);
      hasPreviousWorldPositionRef.current = true;
      return;
    }

    const distance = worldPositionRef.current.distanceTo(previousWorldPositionRef.current);
    previousWorldPositionRef.current.copy(worldPositionRef.current);
    if (distance <= 0 || distance > 2) return;
    const fallbackWheels = wheelRefs.current;
    for (let index = 0; index < fallbackWheels.length; index++) {
      const wheel = fallbackWheels[index];
      // Front and rear radii differ, and both must equal the geometry below.
      const radius = index < 2 ? FORKLIFT_WHEEL_RADIUS : FORKLIFT_REAR_WHEEL_RADIUS;
      if (wheel) wheel.rotation.x += distance / radius;
    }
  });

  const setWheelRef = (index: number) => (el: THREE.Mesh | null) => {
    if (el) wheelRefs.current[index] = el;
  };
  const setWheelGroupRef = (index: number) => (el: THREE.Group | null) => {
    if (el) wheelGroupRefs.current[index] = el;
  };

  return (
    <group ref={modelRef}>
      {/* Main body - more detailed */}
      <mesh
        castShadow
        position={[0, 0.6, 0]}
        scale={[1.5, 1, 2.5]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.bodyAmber}
        dispose={null}
      />

      {/* Body details - side panels */}
      <mesh
        position={[-0.76, 0.6, 0]}
        scale={[0.02, 0.8, 2.3]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.sidePanel}
        dispose={null}
      />
      <mesh
        position={[0.76, 0.6, 0]}
        scale={[0.02, 0.8, 2.3]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.sidePanel}
        dispose={null}
      />

      {/* Engine cover with vents */}
      <mesh
        castShadow
        position={[0, 0.85, -0.8]}
        scale={[1.3, 0.5, 0.8]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.engineCover}
        dispose={null}
      />
      {/* Vent grilles */}
      {[-0.3, 0, 0.3].map((x, i) => (
        <mesh
          key={i}
          position={[x, 0.86, -0.41]}
          scale={[0.15, 0.3, 0.02]}
          geometry={FORKLIFT_FALLBACK_GEOS.box}
          material={FORKLIFT_FALLBACK_MATERIALS.darkTrim}
          dispose={null}
        />
      ))}

      {/* Counterweight */}
      <mesh
        castShadow
        position={[0, 0.4, -1.35]}
        scale={[1.4, 0.6, 0.3]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.counterweight}
        dispose={null}
      />

      {/* Cabin - glass effect */}
      <mesh
        castShadow
        position={[0, 1.4, -0.3]}
        scale={[1.3, 1.2, 1.2]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.cabinBody}
        dispose={null}
      />
      {/* Cabin windows */}
      <mesh
        position={[0, 1.5, 0.32]}
        scale={[1.1, 0.8, 0.02]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.glass}
        dispose={null}
      />
      <mesh
        position={[-0.66, 1.5, -0.3]}
        scale={[0.02, 0.8, 1.0]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.glass}
        dispose={null}
      />
      <mesh
        position={[0.66, 1.5, -0.3]}
        scale={[0.02, 0.8, 1.0]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.glass}
        dispose={null}
      />

      {/* Roof with ROPS (Roll Over Protection) */}
      <mesh
        castShadow
        position={[0, 2.1, -0.3]}
        scale={[1.5, 0.1, 1.4]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.bodyAmber}
        dispose={null}
      />
      {/* ROPS pillars */}
      {[
        [-0.65, -0.85],
        [-0.65, 0.25],
        [0.65, -0.85],
        [0.65, 0.25],
      ].map(([x, z], i) => (
        <mesh
          key={i}
          castShadow
          position={[x, 1.75, z]}
          scale={[0.08, 0.8, 0.08]}
          geometry={FORKLIFT_FALLBACK_GEOS.box}
          material={FORKLIFT_FALLBACK_MATERIALS.darkSteel}
          dispose={null}
        />
      ))}

      {/* Steering wheel hint */}
      <mesh
        position={[0.2, 1.3, 0.1]}
        rotation={[0.3, 0, 0]}
        geometry={FORKLIFT_FALLBACK_GEOS.steeringWheel}
        material={FORKLIFT_FALLBACK_MATERIALS.darkTrim}
        dispose={null}
      />

      {/* Seat */}
      <mesh
        position={[0, 1.1, -0.4]}
        scale={[0.5, 0.1, 0.5]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.darkTrim}
        dispose={null}
      />
      <mesh
        position={[0, 1.4, -0.6]}
        scale={[0.5, 0.5, 0.1]}
        geometry={FORKLIFT_FALLBACK_GEOS.box}
        material={FORKLIFT_FALLBACK_MATERIALS.darkTrim}
        dispose={null}
      />

      {/* Mast - hydraulic system */}
      <group ref={mastAssemblyRef} position={[0, 0, 1.3]}>
        {/* Main mast rails */}
        {[-0.5, 0, 0.5].map((x, i) => (
          <mesh
            key={i}
            castShadow
            position={[x, 1.2, 0]}
            scale={[0.08, 2.2, 0.12]}
            geometry={FORKLIFT_FALLBACK_GEOS.box}
            material={FORKLIFT_FALLBACK_MATERIALS.darkSteel}
            dispose={null}
          />
        ))}
        {/* Hydraulic cylinder */}
        <mesh
          castShadow
          position={[0, 1.0, -0.1]}
          geometry={FORKLIFT_FALLBACK_GEOS.hydraulicCylinder}
          material={FORKLIFT_FALLBACK_MATERIALS.hydraulicRod}
          dispose={null}
        />
        {/* Hydraulic lines */}
        <mesh
          position={[-0.2, 0.8, -0.08]}
          geometry={FORKLIFT_FALLBACK_GEOS.hydraulicLine}
          material={FORKLIFT_FALLBACK_MATERIALS.darkTrim}
          dispose={null}
        />
        <mesh
          position={[0.2, 0.8, -0.08]}
          geometry={FORKLIFT_FALLBACK_GEOS.hydraulicLine}
          material={FORKLIFT_FALLBACK_MATERIALS.darkTrim}
          dispose={null}
        />
        {/* Cross bars */}
        {[0.3, 1.0, 1.7].map((y, i) => (
          <mesh
            key={i}
            castShadow
            position={[0, y, 0]}
            scale={[1.1, 0.06, 0.06]}
            geometry={FORKLIFT_FALLBACK_GEOS.box}
            material={FORKLIFT_FALLBACK_MATERIALS.crossBar}
            dispose={null}
          />
        ))}
      </group>

      {/* Forks - with thickness, animated via useFrame */}
      <group ref={forkTiltRef} position={[0, 0, 1.3]}>
        <group ref={forksRef} position={[0, 0, 0]}>
          {[-0.3, 0.3].map((x, i) => (
            <group key={i} position={[x, 0.055, 0.5]}>
              <mesh
                castShadow
                scale={[0.12, 0.06, 1.3]}
                geometry={FORKLIFT_FALLBACK_GEOS.box}
                material={FORKLIFT_FALLBACK_MATERIALS.forkSteel}
                dispose={null}
              />
              {/* Fork tip bevel */}
              <mesh
                position={[0, 0.015, 0.68]}
                rotation={[0.15, 0, 0]}
                scale={[0.12, 0.03, 0.1]}
                geometry={FORKLIFT_FALLBACK_GEOS.box}
                material={FORKLIFT_FALLBACK_MATERIALS.forkSteel}
                dispose={null}
              />
              {/* Fork vertical section */}
              <mesh
                castShadow
                position={[0, 0.25, -0.6]}
                scale={[0.12, 0.5, 0.08]}
                geometry={FORKLIFT_FALLBACK_GEOS.box}
                material={FORKLIFT_FALLBACK_MATERIALS.forkSteel}
                dispose={null}
              />
            </group>
          ))}
        </group>
      </group>

      {/* Wheels - larger with tread */}
      <group ref={groundRef}>
        {[
          [-0.7, 0.3, 0.8],
          [0.7, 0.3, 0.8],
          [-0.7, 0.25, -0.9],
          [0.7, 0.25, -0.9],
        ].map((pos, i) => (
          <group ref={setWheelGroupRef(i)} key={i} position={pos as [number, number, number]}>
            {/* Tire */}
            <mesh
              ref={setWheelRef(i)}
              castShadow
              rotation={[0, 0, Math.PI / 2]}
              geometry={i < 2 ? FORKLIFT_FALLBACK_GEOS.frontTire : FORKLIFT_FALLBACK_GEOS.rearTire}
              material={FORKLIFT_FALLBACK_MATERIALS.tire}
              dispose={null}
            />
            {/* Hub */}
            <mesh
              rotation={[0, 0, Math.PI / 2]}
              geometry={FORKLIFT_FALLBACK_GEOS.wheelHub}
              material={FORKLIFT_FALLBACK_MATERIALS.wheelHub}
              dispose={null}
            />
            {/* Lug nuts */}
            {[0, 1, 2, 3, 4].map((j) => (
              <mesh key={j} position={[0.12, 0, 0]} rotation={[0, 0, (j * Math.PI * 2) / 5]}>
                <mesh
                  position={[0, 0.08, 0]}
                  geometry={FORKLIFT_FALLBACK_GEOS.lugNut}
                  material={FORKLIFT_FALLBACK_MATERIALS.darkSteel}
                  dispose={null}
                />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* Headlights */}
      {[-0.5, 0.5].map((x, i) => (
        <mesh
          key={i}
          position={[x, 0.8, 1.26]}
          geometry={FORKLIFT_FALLBACK_GEOS.headlight}
          material={FORKLIFT_FALLBACK_MATERIALS.headlight}
          dispose={null}
        />
      ))}

      {/* Tail lights */}
      {[-0.55, 0.55].map((x, i) => (
        <mesh
          key={i}
          position={[x, 0.7, -1.26]}
          scale={[0.1, 0.15, 0.03]}
          geometry={FORKLIFT_FALLBACK_GEOS.box}
          material={FORKLIFT_FALLBACK_MATERIALS.taillight}
          dispose={null}
        />
      ))}

      {/* Side mirrors */}
      {[-0.75, 0.75].map((x, i) => (
        <group key={i} position={[x, 1.6, 0.4]}>
          <mesh
            scale={[0.02, 0.1, 0.08]}
            geometry={FORKLIFT_FALLBACK_GEOS.box}
            material={FORKLIFT_FALLBACK_MATERIALS.darkTrim}
            dispose={null}
          />
          <mesh
            position={[x > 0 ? 0.03 : -0.03, 0, 0]}
            scale={[0.02, 0.12, 0.1]}
            geometry={FORKLIFT_FALLBACK_GEOS.box}
            material={FORKLIFT_FALLBACK_MATERIALS.mirror}
            dispose={null}
          />
        </group>
      ))}

      {/* Carried flour stays mounted while its existing opacity and mast pose animate. */}
      <group ref={cargoTiltRef} position={[0, 0, 1.3]}>
        <group
          ref={cargoRef}
          position={[0, 0.06, 0.7]}
          visible={(cargoPresenceRef?.current ?? 0) > 0.01}
        >
          <CarriedLoad
            load={load}
            opacity={cargoPresenceRef?.current ?? 0}
            materialRefs={cargoMaterialsRef}
          />
        </group>
      </group>
    </group>
  );
};

const DetailedForkliftModel: React.FC<ForkliftModelProps> = (props) => {
  const modelAvailable = useModelAvailable('forklift');

  // While checking, show procedural
  if (modelAvailable === null || modelAvailable === false) {
    return <ProceduralForklift {...props} />;
  }

  return (
    <GeneratedBoundary fallback={<ProceduralForklift {...props} />}>
      <GLTFForklift {...props} />
    </GeneratedBoundary>
  );
};

// Main export. Low keeps the compact fallback. Medium and above use the
// normalized authored vehicle so the default experience has a credible
// control station for its operator, mast, tyres, and hydraulic hardware.
export const ForkliftModel: React.FC<ForkliftModelProps> = (props) => {
  const quality = useGraphicsStore((state) => state.graphics.quality);

  if (quality === 'low') {
    return <CompactForklift {...props} />;
  }

  return <DetailedForkliftModel {...props} />;
};

export default ForkliftModel;
