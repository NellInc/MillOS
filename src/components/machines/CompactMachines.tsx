import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { BUSINESS_BRANDS } from '../scenery/HeritageSignage';
import { GeneratedBoundary } from '../models/GeneratedModel';
import { GeneratedGeometrySurface } from '../models/GeneratedGeometrySurface';
import type { GeneratedAssetId } from '../../utils/modelLoader';
import * as THREE from 'three';
import { MachineData, MachineType } from '../../types';
import {
  getMachineAssemblyScale,
  getSiloAssemblyScale,
  SILO_ACCESS_LAYOUT,
  SIFTER_LAYOUT,
  MILL_FEEDER_LAYOUT,
  MILL_BASE_PLATE_SCALE,
  PACKER_BASE_PLATE_SCALE,
  PACKER_HOPPER_LAYOUT,
  type Vec3Tuple,
} from '../../constants/siteLayout';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { getMachineStatusColor } from '../../utils/statusColors';
import { useShallow } from 'zustand/react/shallow';
import {
  getMachineOperationalState,
  sampleMachineVisualPhase,
  type MachineVisualClock,
} from '../../simulation/machineMotion';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { isPostProcessingActive, useGraphicsStore } from '../../stores/graphicsStore';
import {
  createMotorFanGuardGeometry,
  createSiloHardwareGeometry,
  MACHINE_FINISH_GEOMETRY,
  blendingFeeder,
  splitSieveCassette,
  SILO_BASE_ANCHORS,
  MILL_PLINTH_HAZARD_GEOMETRY,
  SIFTER_INLET,
  PACKER_CONTROL_CABINET_GEOMETRY,
  PACKER_FLOOR_MAT_GEOMETRY,
  PACKER_GUARD_POST_GEOMETRY,
  MILL_CONTROL_FACE,
  MILL_DRIVE_Z,
  PACKER_SACK_GEOMETRY,
  PACKER_SACK_LAYOUT,
  PACKER_SACK_PRINT_GEOMETRY,
  PACKER_FILL_HEAD_GEOMETRY,
  PACKER_STATION_SHIFT_Z,
  getPackerSackPosition,
  getPackerHeadPosition,
} from './machineFinishGeometry';
import {
  MACHINE_MATERIALS as MATERIALS,
  machineInstanceTint,
  setMachineScreenGlow,
  createPackerPrintMaterial,
  SILO_RING_HEIGHTS,
  SILO_SHELL_SPAN,
} from './machineSurfaces';
import {
  MACHINE_DECAL_GEOMETRY,
  MACHINE_DECAL_MATERIAL,
  planMachineDecals,
  writeDecalUvRects,
  writeDecalDialReadings,
  DECAL_CELL,
} from './machineDecals';
import { MILL_LOUVRE_FACE_X, MILL_LOUVRE_THICKNESS } from '../flow/ventPlume';
import { SIFTER_SUSPENSION } from './sifterSuspension';
import { MILL_FITTINGS, SIFTER_FITTINGS, PACKER_FITTINGS, LIVERY } from './machineLivery';
import {
  lowPackerParts,
  lowSifterParts,
  useLowMachineParts,
  useMachinePlates,
} from './lowMachineParts';
import { dressLivery } from './liveryFinish';
import { SILO_IRONWORK, SILO_ENAMEL } from './siloIronwork';
import { MachineContactShadows } from './MachineContactShadows';
import { MILL_BANK, MILL_BANKS_ON } from '../../constants/millBank';
import {
  MILL_BANK_PARTS,
  MillBankFixtures,
  millStandOwners,
  raycastMillStand,
  writeMillBankPose,
} from './MillBanks';
import { HallReflectionProbes } from './HallReflectionProbes';
import { useChronicleStore } from '../../stores/chronicleStore';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { packingStroke } from '../../simulation/inspectionSample';
import { registerInspectionTarget } from '../../utils/sceneInteractables';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { MachineInspectionInterior, type MachineInspectionPose } from './MachineInspectionInterior';
import { MachineInstrument } from './MachineInstrument';
import { MachineTrouble } from '../trouble/MachineTrouble';
import { machineSway } from '../trouble/machineSway';
import { createStackPoleGeometry } from '../trouble/stackLamp';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { useLineSackProduct } from '../../hooks/useSackProduct';
import { getMillSackMaterial } from '../../utils/millSack';
import { getPackerPrintedSack } from './packerPrintedSack';
import { artOn } from '../../runtime/artSwitches';
import { siloHatchGeometry } from './siloHatch';
import { PALLET_LINE, RING_PACKER_ID } from '../../constants/palletLineLayout';
import { RingPackerHousing } from './RingPacker';
import { PackerCounters } from './PackerCounters';
import { castBigPieces, drawAll } from './castBig';
import { HAND_PACKERS, handSackPosition } from './handPacker';
import { getHandSack, HAND_SACK_SIZE } from './handSack';
import { HandPackers } from './HandPackers';
import { MACHINE_FIGURES, MachineFigures, pageInFront } from './MachineFigures';
import { StackLampLight, STACK_LAMPS_LIT } from './StackLampLight';
import {
  createCaneLugGeometry,
  createCanePairGeometry,
  createSifterGantryGeometry,
  SIFTER_HANG,
} from './sifterHang';
import { FillingDust } from './FillingDust';
import { createFlouryFillHead } from './flouryFillHead';
import { createSiloPost, createSiloPostFeet } from './siloServiceCraft';
import { machineInspectionKind } from './machineInspectionGeometry';
import { BREAK_ROLL_DIFFERENTIAL } from '../../stores/millingSources';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
// The extension is spelled out on purpose. A leftover `plantAnatomy.ts` (its
// contents moved to plantAnatomyGeometry.ts) stands beside the component until
// it is deleted, and on a case-insensitive disk './PlantAnatomy' resolves to it.
import { PlantAnatomy } from './PlantAnatomy.tsx';
import { createSifterClampGeometry } from './plantAnatomyGeometry';

/** Stack clamps on the plansifter lids; they ride the gyration (`plantAnatomyGeometry`). */
const SIFTER_CLAMP_GEOMETRY = createSifterClampGeometry();

/**
 * The three housings' models carry one thing the authored shapes do not: a 4 x 4
 * tile pattern in their normal map, printed on doors and backs alike. B10 draws
 * the authored housing in smooth paint instead, with modelled doors on it.
 * ART B10: goes when B10 is on for good, with the three models.
 */
const PRESSED_TILES = !artOn('B10');
/** B4: the filling spout with its dust hood. The old head goes when B4 is on for good. */
const FLOURY_FILL_HEAD = artOn('B4') ? dressLivery(createFlouryFillHead()) : null;

const TWIN_BINS = blendingFeeder();
const SPLIT_SIEVE = splitSieveCassette();
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
/**
 * Thin plates, panels and plinths.
 *
 * The former rounded box's 0.08 fillet was a UNIT radius, so the non-uniform instance
 * scale stretches it with the part: on the mill panel ([3.5, 0.46, 0.12]) it
 * becomes 0.28 m across X and 0.0096 m across Z, a 29x anisotropy that reads as
 * a soft lozenge on one axis and a hard card on the other. That mismatch is
 * most of the "toy blocks" silhouette. Every plate-shaped part uses this 0.02
 * radius instead, which lands between 0.002 and 0.16 m - a plausible pressed
 * edge at every scale it is used at. The machine bodies, formed packer outlet
 * and sacks now have their own authored geometry.
 */
const THIN_PLATE = new RoundedBoxGeometry(1, 1, 1, 1, 0.02);
const SCREEN_PLATE = MACHINE_FIGURES ? pageInFront(THIN_PLATE) : THIN_PLATE;
// ART finYard: the yellow plate goes when finYard is on for good.
const SILO_HATCH = artOn('finYard') ? siloHatchGeometry() : THIN_PLATE;
const SILO_HATCH_METAL = artOn('finYard') ? MATERIALS.hardware : MATERIALS.maintenancePlate;
const SILO_BODY = new THREE.CylinderGeometry(1, 1, 1, 16);

/**
 * Corrugated shell for the silo drums.
 *
 * The drums are the tallest things in the mill - a unit geometry scaled to
 * [2.25, 12.5, 2.25] - so a 16-sided smooth tube reads as a plastic pipe and
 * shows its facets along the silhouette at any approach distance. Bolted grain
 * bins are horizontally corrugated, and that banding is most of what makes them
 * legible as storage rather than pipework.
 *
 * The profile is a lathe whose radius never exceeds 1.0, so the separately
 * instanced stiffener rings (`SILO_RING`, radius 1.03) still stand proud of the
 * wall instead of being swallowed by a ridge. Ridge depth is in unit space, so
 * the installed 6 m radius turns 0.004 into a 24 mm corrugation.
 *
 * Cost is one shared geometry across every silo instance, so this trades a
 * one-off ~5.4k vertices for the whole bank rather than per drum. The grain
 * column keeps the cheap `SILO_BODY` cylinder: it is fully enclosed by this
 * shell, so its silhouette is never seen.
 */
function createSiloShellGeometry(): THREE.LatheGeometry {
  // Mirrored by SILO_SHELL_PROFILE (machineSurfaces), which shades these waves
  // analytically; kept literal because refine-silo-geometry.mjs evaluates this
  // function on its own.
  const RIDGES = 40;
  const STEPS_PER_RIDGE = 4;
  const RIDGE_DEPTH = 0.004;
  const RADIAL_SEGMENTS = 32;

  // Bottom cap centre, then the wall bottom-to-top, then the top cap centre.
  // The wall's first and last samples already sit at radius 1, so no cap-edge
  // point is repeated and the lathe stays free of degenerate rings.
  const profile: THREE.Vector2[] = [new THREE.Vector2(0, -0.5)];
  const steps = RIDGES * STEPS_PER_RIDGE;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const radius = 1 - (RIDGE_DEPTH * (1 - Math.cos(2 * Math.PI * RIDGES * t))) / 2;
    profile.push(new THREE.Vector2(radius, -0.5 + t));
  }
  profile.push(new THREE.Vector2(0, 0.5));

  return new THREE.LatheGeometry(profile, RADIAL_SEGMENTS);
}

const SILO_SHELL = createSiloShellGeometry();
export const SILO_HARDWARE = createSiloHardwareGeometry(SILO_SHELL);
/** `SILO_HARDWARE` without its sheet-joint fasteners (term `mchSiloSpecks`). */
export const SILO_ANCHOR_SHOES = artOn('B10')
  ? createSiloPostFeet()
  : createSiloHardwareGeometry(SILO_SHELL, false);
/** The four posts of a skirt. ART B10: the box in dark enamel goes when B10 is on for good. */
const SILO_POST = artOn('B10') ? createSiloPost() : UNIT_BOX;

/**
 * Picking proxy for the corrugated shell.
 *
 * The silo instances carry hover handlers, so R3F raycasts them on every
 * pointer move. `SILO_SHELL` is 10,368 triangles where the smooth drum was 64,
 * and measured against the real instance transforms that took a
 * cursor-over-a-silo raycast from 43 us to 6.6 ms - 40% of a 60 fps frame
 * budget, on targets that fill much of the screen.
 *
 * The corrugation is only 0.4% of the radius, so picking against the smooth
 * unit envelope (`SILO_BODY`, the same geometry the grain column uses) is
 * indistinguishable to a user and ~150x cheaper. Swapping the geometry for the
 * duration of the call keeps one draw call and needs no second set of instance
 * matrices.
 */
function raycastSiloShell(
  this: THREE.InstancedMesh,
  raycaster: THREE.Raycaster,
  intersects: THREE.Intersection[]
) {
  const rendered = this.geometry;
  this.geometry = SILO_BODY;
  try {
    THREE.InstancedMesh.prototype.raycast.call(this, raycaster, intersects);
  } finally {
    this.geometry = rendered;
  }
}

/**
 * Bin roof for the silo drums.
 *
 * The roof is instanced at [2.35, 1.65, 2.35] - 4.7 m across - and the previous
 * `ConeGeometry(1, 1, 16)` was a bare 16-sided spike sitting on the 32-sided
 * corrugated shell: too steep to read as a bin, and faceted on a silhouette
 * that is visible from anywhere on the site. A real bin roof has three features
 * that carry at distance, and all three are in this profile: a rolled eave lip
 * at the rim, a shallower pitch, and a fill collar at the peak.
 *
 * The envelope is deliberately identical to the cone it replaces - radius 1.0
 * at the base, y in [-0.5, 0.5] - so the roof keeps overhanging the 2.25 m
 * shell by exactly the same 0.1 m and no instance matrix needs retuning.
 *
 * Segment count matches the shell's 32 so the eave and the drum wall share
 * facet boundaries instead of beating against each other.
 *
 * Radial rib seams were built and previewed too (scripts/blender/
 * machine_part_preview.py, `ribbed` variant) and rejected on the evidence:
 * at the real viewing distance they were indistinguishable from this profile
 * for double the vertices.
 */
function createSiloRoofGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.5), // underside cap centre
    new THREE.Vector2(1.0, -0.5), // eave rim - envelope max radius
    new THREE.Vector2(0.985, -0.425), // rolled drip lip
    new THREE.Vector2(0.115, 0.33), // slope up to the collar
    new THREE.Vector2(0.105, 0.395), // collar shoulder
    new THREE.Vector2(0.105, 0.5), // collar top - envelope max y
    new THREE.Vector2(0.0, 0.5),
  ];
  return new THREE.LatheGeometry(profile, 32);
}

const SILO_ROOF = createSiloRoofGeometry();

/**
 * Segment counts below are set from the diameter each part is actually
 * instanced at, not from a uniform default. Every one of these is a single
 * shared geometry drawn across the whole machine bank, so the added vertices
 * are a one-off scene cost (measured: 629 -> 1385 across every part here,
 * +756 for the entire machine bank at any instance count) rather than a
 * per-instance one, and none of these meshes carries pointer handlers - the
 * four `InteractiveInstances` use `SILO_SHELL` and the three machine housings
 * below - so none of them needs a picking proxy the way those do.
 */
// Grounded discharge enclosure. The real outlet route terminates inside it.
const SILO_OUTLET = new THREE.CylinderGeometry(1, 1, 1, 32);
// Stiffener band, segments matching the shell. Open-ended: its caps were the 8 cm
// ledge between ring and wall, under a pixel at Low and facing the bright
// zenith, so they rasterised as white dashes along every ring.
const SILO_RING = new THREE.CylinderGeometry(1.03, 1.03, 0.08, 32, 1, true);
const HOPPER = new THREE.CylinderGeometry(0.45, 1, 1, 24); // 3.7 m across
const ROLLER = new THREE.CylinderGeometry(1, 1, 1, 20);
const INLET = new THREE.CylinderGeometry(1, 1, 1, 20);
// Neutral ribs in the lens tint every status equally. This is the actual
// per-vertex channel, separate from the per-instance status colour.
function prismaticLamp() {
  const section = [
    [0, -1, 0.18],
    [0.86, -1, 0.22],
    [1, -0.85, 0.53],
    [1, -0.7, 1.22],
    [0.94, -0.6, 0.37],
    [1, -0.52, 0.91],
    [1, -0.24, 1.26],
    [0.94, -0.17, 0.53],
    [1, -0.08, 1.13],
    [1, 0.19, 1.38],
    [0.94, 0.27, 0.45],
    [1, 0.36, 0.9],
    [1, 0.58, 1.19],
    [0.94, 0.66, 0.38],
    [0.93, 0.78, 0.83],
    [0.76, 0.95, 1.2],
    [0, 1, 1.06],
  ];
  const g = new THREE.LatheGeometry(
    section.map(([radius, height]) => new THREE.Vector2(radius, height)),
    12
  );
  const p = g.getAttribute('position');
  const values = new Float32Array(3 * p.count);
  for (let i = 0; i < p.count; i++) {
    const gain = section[i % section.length][2] * (0.85 + 0.34 * p.getX(i) + 0.14 * p.getZ(i));
    values.fill(gain, 3 * i, 3 * i + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return g;
}
const BEACON = prismaticLamp();
export const MACHINE_BEACON_SCALE = [0.095, 0.14, 0.095] as const;
export const MACHINE_BEACON_BASE_SCALE = [0.135, 0.1, 0.135] as const;
/** The three-colour lamp's pole and caps (B5), on the single lamp's own seat. */
const STACK_POLE = createStackPoleGeometry(MACHINE_BEACON_BASE_SCALE);
export { MILL_BASE_PLATE_SCALE, PACKER_BASE_PLATE_SCALE } from '../../constants/siteLayout';
/** Housing seats in local metres, clear of feed mouths and lifting eyes. */
export const MACHINE_BEACON_MOUNTS: Partial<
  Record<MachineType, readonly [number, number, number]>
> = {
  [MachineType.SILO]: [0, 16.475, 0],
  // On a bank (B11) the casing's deck stops short of the old shoulder.
  [MachineType.ROLLER_MILL]: MILL_BANKS_ON ? [1.65, 5.05, 0.75] : [1.65, 5.05, 1.1],
  [MachineType.PLANSIFTER]: [2.2, SIFTER_LAYOUT.capCentreY + SIFTER_LAYOUT.capHeight / 2, 1.7],
  [MachineType.PACKER]: [1.25, 5.025, 1.4],
};
/** Motor-end cage uses the retained 0.58 uniform scale and sideways shaft mount. */
const FAN_GRILLE = createMotorFanGuardGeometry();

// ===========================================================================
// MACHINE HOUSINGS
// ===========================================================================

/** `[sx, sz, y]`: the half-extents 0.5 scaled independently per axis. */
type HousingProfilePoint = readonly [number, number, number];

/**
 * Plan fillet, in UNIT space, shared by all three housings.
 *
 * `ROUNDED_BOX`'s 0.08 became a 0.38 m radius on the mill and read as a soft
 * plastic block; 0.032 lands between 0.11 and 0.21 m across the three bodies -
 * a folded-plate edge rather than a moulding. Two arc segments is deliberate:
 * the normals are analytic, so the fillet SHADES as a continuous sweep while
 * the silhouette stays a crisp two-facet chamfer. Rendered against 0.045 over
 * three segments (scripts/blender/specs/machine-bodies.json,
 * `mill_body_softcorner`) and chosen on the frames.
 *
 * It must also stay small: the `electricalWarning` placard on the mill reaches
 * unit |x| 0.477 and the flat face only runs to 0.5 - corner. At 0.08 that
 * placard's outer edge hung 106 mm off the curve; at 0.032 it is 20 mm.
 */
const MACHINE_HOUSING_CORNER = 0.032;
const MACHINE_HOUSING_ARC = 2;

/**
 * One ring of the housing loft: a rounded rectangle in XZ with its exact
 * outward normals.
 *
 * The corner arcs run BETWEEN the flats, so the arc end points are the tangent
 * points and no flat needs points of its own. That is what lets a single ring
 * carry a dead-flat wall and a smoothly swept fillet at once: the analytic
 * normal at an arc end is already the adjacent flat's normal, so there is no
 * seam to hide and no averaging to bow the flat.
 */
function machineHousingRing(
  halfX: number,
  halfZ: number,
  corner: number,
  arc: number
): { readonly points: number[]; readonly normals: number[] } {
  const radius = Math.min(corner, halfX * 0.98, halfZ * 0.98);
  const insetX = halfX - radius;
  const insetZ = halfZ - radius;
  const centres = [
    [insetX, insetZ],
    [-insetX, insetZ],
    [-insetX, -insetZ],
    [insetX, -insetZ],
  ] as const;
  const points: number[] = [];
  const normals: number[] = [];
  for (let quadrant = 0; quadrant < 4; quadrant += 1) {
    const [centreX, centreZ] = centres[quadrant];
    for (let step = 0; step <= arc; step += 1) {
      const angle = (quadrant * Math.PI) / 2 + ((Math.PI / 2) * step) / arc;
      const normalX = Math.cos(angle);
      const normalZ = Math.sin(angle);
      points.push(centreX + radius * normalX, centreZ + radius * normalZ);
      normals.push(normalX, normalZ);
    }
  }
  return { points, normals };
}

/**
 * Moulded cast housing for a box machine: a rounded rectangle lofted up a
 * designed vertical profile.
 *
 * The mill, sifter and packer bodies were one `RoundedBoxGeometry(1,1,1,3,0.08)`
 * shared between them - a 0.38 m fillet on a 4.8 m block, which reads as a
 * rounded plastic crate from anywhere on the site. They are also the four
 * objects a user clicks, so they are the machines whose shape has to carry.
 *
 * A LATHE cannot replace them, and that is the whole design constraint here.
 * Every panel, recess, screen, accent strip and placard on these machines is a
 * flat quad glued to a flat face at a hand-tuned world Z, and three of those
 * placards are positioned in `machineDecals.ts`. Revolving the mill body moves
 * its front face back by 0.63 m at the ends of the 3.5 m control strip and
 * leaves every one of those quads hanging in the air.
 *
 * A loft can. `sx` and `sz` scale the half-extents INDEPENDENTLY, so the front
 * face stays pinned at sz = 1.0 across the whole band where the trim lives
 * while the side walls batter, step and chamfer freely. Every profile in this
 * file was designed and previewed that way
 * (scripts/blender/machine_body_preview.py, spec `specs/machine-bodies.json`).
 *
 * ENVELOPE. Unit half-extents are exactly 0.5 on all three axes - the same as
 * the `RoundedBoxGeometry` replaced - so no instance matrix moves. Every
 * profile therefore has to reach sx = 1.0 somewhere, sz = 1.0 somewhere, and
 * span y -0.5 to 0.5. Nothing in the repo pins this the way
 * `machinePartGeometry.test.ts` pins the silo parts: that test's expectation
 * table is keyed on `MACHINE_PART_GEOMETRY`, so adding these three would make
 * the table's type incomplete in a file this change may not edit. Treat the
 * 0.5 / 0.5 / 0.5 contract stated here as the pin.
 *
 * COST. 192-264 triangles each against the rounded box's 588, and 208-286
 * vertices against its 1764 - the box spent most of its budget subdividing
 * flat faces that needed two triangles. Three shared module-level geometries
 * across the whole machine bank, so this is a one-off scene cost at any
 * instance count.
 *
 * NORMALS are written analytically rather than left to `computeVertexNormals`.
 * `machineSurfaces.ts` injects an edge-wear term, `pow(1 - abs(dot(viewDir,
 * normal)), 4)`, that paints bare metal along silhouette edges - the shading
 * normal is a visible surface feature on these materials, not just lighting.
 * Averaged normals would bow every flat wall and band that term across the
 * corner facets. Vertices are not shared between courses either: every
 * transition in a profile is a deliberate crease.
 *
 * UVs put one unit of u on each of the four faces and run v from 0 at the base
 * to 1 at the top, which is what `BoxGeometry` does - so the existing
 * `band(HOUSING_ORM, ...)` and `band(PANEL_NORMAL, ...)` tuning still lands one
 * panel grid per face. The u distribution is measured ONCE off the widest ring
 * and reused on every course; measuring per ring would shear the panel grid
 * across each battered section, because a narrower ring has a shorter
 * perimeter and the same vertical corner would land at a different u.
 */
function createMachineHousingGeometry(
  profile: readonly HousingProfilePoint[],
  corner = MACHINE_HOUSING_CORNER,
  arc = MACHINE_HOUSING_ARC
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let widest = profile[0];
  for (const point of profile) {
    if (point[0] * point[1] > widest[0] * widest[1]) widest = point;
  }
  const reference = machineHousingRing(0.5 * widest[0], 0.5 * widest[1], corner, arc);
  const ringCount = reference.points.length / 2;
  const along = [0];
  for (let index = 0; index < ringCount; index += 1) {
    const next = (index + 1) % ringCount;
    along.push(
      along[index] +
        Math.hypot(
          reference.points[next * 2] - reference.points[index * 2],
          reference.points[next * 2 + 1] - reference.points[index * 2 + 1]
        )
    );
  }
  const perimeter = along[ringCount];
  const u = along.map((length) => (4 * length) / perimeter);

  for (let course = 0; course < profile.length - 1; course += 1) {
    const [lowerX, lowerZ, lowerY] = profile[course];
    const [upperX, upperZ, upperY] = profile[course + 1];
    const lower = machineHousingRing(0.5 * lowerX, 0.5 * lowerZ, corner, arc);
    const upper = machineHousingRing(0.5 * upperX, 0.5 * upperZ, corner, arc);
    const base = positions.length / 3;
    for (let step = 0; step <= ringCount; step += 1) {
      // The last sample repeats the first position so u can reach 4 and wrap
      // without a texture seam mid-face.
      const ring = step % ringCount;
      const ax = lower.points[ring * 2];
      const az = lower.points[ring * 2 + 1];
      const bx = upper.points[ring * 2];
      const bz = upper.points[ring * 2 + 1];
      // Profile tangent crossed into the ring tangent is the surface normal.
      //
      // The ring tangent comes from the ANALYTIC plan normal, not from a
      // difference of neighbouring ring points: on a flat face the previous
      // sample is round a corner arc and the next is the far end of the flat,
      // so a central difference is not parallel to the flat and tilts the
      // wall's normal by half a degree. Under a fourth-power fresnel that is a
      // faint barrel gradient down a 4.8 m panel. Perpendicular to the plan
      // normal is exact on flats and on arcs alike.
      const tangentX = bx - ax;
      const tangentY = upperY - lowerY;
      const tangentZ = bz - az;
      const ringX = -lower.normals[ring * 2 + 1];
      const ringZ = lower.normals[ring * 2];
      let normalX = tangentY * ringZ;
      let normalY = tangentZ * ringX - tangentX * ringZ;
      let normalZ = -tangentY * ringX;
      const length = Math.hypot(normalX, normalY, normalZ);
      if (length < 1e-9) {
        // A course of zero height: fall back to the ring's own plan normal.
        normalX = lower.normals[ring * 2];
        normalY = 0;
        normalZ = lower.normals[ring * 2 + 1];
      } else {
        normalX /= length;
        normalY /= length;
        normalZ /= length;
        if (normalX * lower.normals[ring * 2] + normalZ * lower.normals[ring * 2 + 1] < 0) {
          normalX = -normalX;
          normalY = -normalY;
          normalZ = -normalZ;
        }
      }
      positions.push(ax, lowerY, az, bx, upperY, bz);
      normals.push(normalX, normalY, normalZ, normalX, normalY, normalZ);
      uvs.push(u[step], lowerY + 0.5, u[step], upperY + 0.5);
    }
    for (let step = 0; step < ringCount; step += 1) {
      // lower[j], upper[j], upper[j+1], lower[j+1] - the winding that puts the
      // face normal on the same side as the analytic vertex normals above.
      const quad = base + step * 2;
      indices.push(quad, quad + 1, quad + 3, quad, quad + 3, quad + 2);
    }
  }

  // Caps. Never seen - a base plate swallows the bottom of every one of these
  // and a hopper cone sits on the top - but an open shell reads as a hole the
  // moment the camera clips inside a machine.
  for (const [sample, sign] of [
    [profile[0], -1],
    [profile[profile.length - 1], 1],
  ] as const) {
    const [scaleX, scaleZ, y] = sample;
    const ring = machineHousingRing(0.5 * scaleX, 0.5 * scaleZ, corner, arc);
    const centre = positions.length / 3;
    positions.push(0, y, 0);
    normals.push(0, sign, 0);
    uvs.push(0.5, 0.5);
    for (let step = 0; step < ringCount; step += 1) {
      positions.push(ring.points[step * 2], y, ring.points[step * 2 + 1]);
      normals.push(0, sign, 0);
      uvs.push(ring.points[step * 2] + 0.5, ring.points[step * 2 + 1] + 0.5);
    }
    for (let step = 0; step < ringCount; step += 1) {
      const first = centre + 1 + step;
      const second = centre + 1 + ((step + 1) % ringCount);
      if (sign < 0) indices.push(centre, first, second);
      else indices.push(centre, second, first);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * Cast roll chamber with a continuous rounded shoulder under the feeder.
 * The lower chamber retains its physical envelope and inspection openings;
 * the sloped HMI and crown strip follow the new upper service face.
 * Working if the shoulder reads in silhouette and every fitting stays seated.
 */
const MILL_HOUSING_PROFILE: readonly HousingProfilePoint[] = [
  [0.9, 0.9, -0.5], // foot underside, buried in the 5.2 x 4.4 m base plate
  [0.945, 0.945, -0.44], // top of the base plate: the casing becomes visible
  [1.0, 1.0, -0.398], // splayed foot lands on the full roll-chamber section
  [1.0, 1.0, 0.3], // full-height roll chamber, clear of the guard
  [0.99, 0.975, 0.37], // rolled shoulder starts above the inspection recess
  [0.975, 0.92, 0.43],
  [0.94, 0.82, 0.48],
  [0.87, 0.71, 0.5], // compact crown under the existing feeder flange
];

/**
 * Plansifter casing, drawn at [6.5, 5.81, 5.65], with seven clamped sieve frames.
 *
 * A plansifter is a stack of sieve frames clamped together and hung from canes,
 * not a cast box, so this profile is built as four frame courses stepping
 * inward above each of the four tray flanges. The trays already stand 0.15 m
 * proud of the casing, so each step turns a tray into a read flange with a
 * shadow line under it - the banding does the work the smooth block could not.
 *
 * The underframe chamfers in below the lowest course: the casing is suspended
 * and deliberately does not touch its platform, and a tucked base says that
 * where a flat-bottomed box said the opposite.
 *
 * The hood lands on 0.8615 x 0.8496, which is exactly the 5.6 x 4.8 m lid
 * instanced above it - the lid now sits flush on the casing instead of floating
 * as a smaller plate on a bigger box.
 *
 * sz is pinned at 1.0 to y 0.400: the service panel, HMI screen, accent bar and
 * the `hazardChevron` band from `machineDecals.ts` are all on the front face.
 * All four keep the clearances they had, so this reshape needed no trim moved.
 */
const SIFTER_HOUSING_PROFILE: readonly HousingProfilePoint[] = [
  [0.88, 0.88, -0.5], // underframe base - the casing hangs clear of its deck
  [0.958, 0.958, -0.44], // underframe chamfer top
  [1.0, 1.0, -0.405], // course 1; the hazard band starts at -0.403
  [1.0, 1.0, -0.33],
  [0.984, 1.0, -0.31], // step above tray 1
  [0.984, 1.0, -0.095],
  [0.966, 1.0, -0.075], // step above tray 2
  [0.966, 1.0, 0.15],
  [0.946, 1.0, 0.17], // step above tray 3
  [0.946, 1.0, 0.4], // course 4, up to the hood
  [0.8615, 0.8496, 0.5], // hood, landing exactly on the 5.6 x 4.8 m lid
];

/**
 * Bagging cabinet, drawn at [3.7, 4.75, 3.45] - 3.7 m across, 4.75 m tall.
 *
 * A bagger is a weigh cabinet oversailing an open frame, with the sack hanging
 * in the bay underneath. This profile builds that: a splayed foot, a support
 * frame drawn in 0.19 m per side and 0.27 m front and back, a steep lip where
 * the cabinet oversails it, then the full instrument face, a split line and a
 * chamfered hood.
 *
 * The bay is not decoration - the fill head, the two bag guides, the guards and
 * the sack are already instanced in front of it, and they now stand in a recess
 * instead of against a flat wall. Round 2 set the front back but kept the
 * section nearly full width and it read as a second box stacked under the
 * first; narrowing both axes is what made it read as a frame.
 *
 * Its lower section was free to move because every placard on this body sits
 * HIGH, not because there are none: `namePlate` and `lockoutRoundel` from
 * `machineDecals.ts` bottom out at unit y -0.042, clear above the oversail lip
 * at -0.095, and the `hazardChevron` is glued to the base plate rather than to
 * the casing. So nothing below -0.095 is spoken for - which is not true of the
 * mill or the sifter. Above the lip, sz is pinned at 1.0 to y 0.470 for the
 * control panel, the screen and the accent bar.
 */
const PACKER_HOUSING_PROFILE: readonly HousingProfilePoint[] = [
  [0.88, 0.86, -0.5], // foot underside, buried in the 4.5 x 4.25 m base plate
  [0.925, 0.885, -0.44], // top of the base plate: splayed foot
  [0.9, 0.845, -0.395], // support frame - the sack bay
  [0.9, 0.845, -0.15],
  [1.0, 1.0, -0.095], // the cabinet oversails the frame on a steep lip
  [1.0, 1.0, 0.3], // instrument face, full envelope
  [0.976, 1.0, 0.332], // split line under the hood
  [0.93, 1.0, 0.47], // battered hood
  // Chamfered top deck. Unlike the mill's, this deck is narrower than the cone
  // that lands on it: `packerHopper` is 1.7 m in radius against a 1.55 m
  // half-width here, so the flange oversails the deck by up to 0.12 m in x.
  // That reads as a hopper skirt, which is what it would be - but it is an
  // overhang, not a seat, and shrinking the chamfer is what would remove it.
  [0.836, 0.95, 0.5],
];

/**
 * The cast crown flows between loft courses. Keep the lower chamber normals
 * planar, including the tangent at its shoulder; sieve-frame creases are
 * deliberately outside this operation. Position, topology and UVs stay intact.
 * Working if coincident crown corners shade continuously and lower walls stay flat.
 */
function smoothMillCrown(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const groups = new Map<string, number[]>();
  for (let i = 0; i < position.count; i += 1) {
    if (position.getY(i) < 0.3 - 1e-6) continue;
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => value.toFixed(6))
      .join(',');
    const group = groups.get(key) ?? [];
    group.push(i);
    groups.set(key, group);
  }
  const average = new THREE.Vector3();
  for (const group of groups.values()) {
    average.set(0, 0, 0);
    const tangent = Math.abs(position.getY(group[0]) - 0.3) < 1e-6;
    for (const i of group) {
      if (tangent && Math.abs(normal.getY(i)) > 1e-6) continue;
      average.x += normal.getX(i);
      average.y += normal.getY(i);
      average.z += normal.getZ(i);
    }
    average.normalize();
    for (const i of group) normal.setXYZ(i, average.x, average.y, average.z);
  }
  return geometry;
}

const MILL_BODY = smoothMillCrown(createMachineHousingGeometry(MILL_HOUSING_PROFILE, 0.07));
// The feed assembly is lighter than the roll chamber below it. Its foot,
// tapered casting and inlet collar retain the original pipe connection height.
// Working if the chamber carries the silhouette and the existing spout stays seated.
const MILL_FEEDER = createMachineHousingGeometry([
  [1, 1, -0.5],
  [1, 1, -0.44],
  [0.85, 0.85, -0.4],
  [0.82, 0.82, -0.05],
  [0.55, 0.58, 0.1],
  [0.5, 0.54, 0.35],
  [0.66, 0.7, 0.39],
  [0.66, 0.7, 0.45],
  [0.48, 0.5, 0.5],
]);
export { MILL_FEEDER_LAYOUT } from '../../constants/siteLayout';
const SIFTER_BODY = createMachineHousingGeometry(SIFTER_HOUSING_PROFILE);
const PACKER_BODY = createMachineHousingGeometry(PACKER_HOUSING_PROFILE);

/**
 * Picking proxy for the three housings, same trick as `raycastSiloShell`.
 *
 * These are the meshes a user clicks, so R3F raycasts them on every pointer
 * move, against 3 to 4 instances each. The housings hold the same unit envelope
 * as the rounded box they replace, so `UNIT_BOX` - 12 triangles - is that
 * envelope exactly: hit testing against it is 16 to 22 times cheaper than
 * against the drawn geometry, and roughly 49 times cheaper than the 588-triangle
 * rounded box was testing against ITSELF before this change. The only
 * difference a user could ever notice is a hit registering inside a corner
 * chamfer, at most 0.11 m of a 3.7 m machine.
 */
function raycastMachineHousing(
  this: THREE.InstancedMesh,
  raycaster: THREE.Raycaster,
  intersects: THREE.Intersection[]
) {
  const rendered = this.geometry;
  this.geometry = UNIT_BOX;
  try {
    THREE.InstancedMesh.prototype.raycast.call(this, raycaster, intersects);
  } finally {
    this.geometry = rendered;
  }
}

/**
 * The shared machine part geometry, exposed so the unit-envelope contract can
 * be asserted against the geometry the app actually draws.
 *
 * Each of these is instanced with a hand-tuned non-uniform scale and sits
 * against its neighbours - the stiffener rings standing proud of the shell at
 * radius 1.03, the roof eave overhanging it by 0.1 m. Reshaping a part is only
 * safe while its unit half-extents stay put, so that is what the test pins.
 * Previews and design work live in scripts/blender/machine_part_preview.py.
 */
export const MACHINE_PART_GEOMETRY = {
  siloShell: SILO_SHELL,
  siloRoof: SILO_ROOF,
  siloOutlet: SILO_OUTLET,
  siloRing: SILO_RING,
  hopper: HOPPER,
  millFeeder: MILL_FEEDER,
  millBody: MILL_BODY,
  packerBody: PACKER_BODY,
  sifterCap: THIN_PLATE,
  roller: ROLLER,
  inlet: INLET,
  beacon: BEACON,
  fanGrille: FAN_GRILLE,
  packerSack: PACKER_SACK_GEOMETRY,
} as const;
const STATUS_COLOUR = new THREE.Color();
/** Pointer travel (px) beyond which a click on a machine is the end of a drag. */
const MACHINE_SELECT_DRAG_PX = 4;
const STARVED_COLOUR = new THREE.Color('#d9a441');
const BLOCKED_COLOUR = new THREE.Color('#d86735');

/** Scratch colour for per-instance tinting. Never allocate inside a layout pass. */
const INSTANCE_TINT = new THREE.Color();

/** Spin around the installed X shaft; Y rotation swings the barrel sideways. */
/** Radians per phase unit of the outside view's fast (upper) roll. */
const MILL_FAST_ROLL_RATE = 4.5;
/**
 * The outside view's roll spin, at the break differential the cutaway uses
 * (millingSources BREAK_ROLL_DIFFERENTIAL): the upper roll turns 2.5 times as
 * fast as the lower one, the other way. Working if over any span the first
 * roll turns BREAK_ROLL_DIFFERENTIAL times as far as the second.
 */
export const millRollerSpin = (phase: number, rollerIndex: number): number =>
  rollerIndex === 0
    ? phase * MILL_FAST_ROLL_RATE
    : (-phase * MILL_FAST_ROLL_RATE) / BREAK_ROLL_DIFFERENTIAL;

export const getMillRollerRotation = (spin: number): [number, number, number] => [
  spin,
  0,
  Math.PI / 2,
];

type MachineSubset = {
  readonly silos: MachineData[];
  readonly mills: MachineData[];
  readonly sifters: MachineData[];
  readonly packers: MachineData[];
};

const ZERO_ROTATION: readonly [number, number, number] = [0, 0, 0];
const UNIT_SCALE: readonly [number, number, number] = [1, 1, 1];
const NO_MACHINES: readonly MachineData[] = [];
const MILL_BODY_SCALE: readonly [number, number, number] = [4.8, 4.7, 3.8];
const MILL_SCREEN_SCALE: readonly [number, number, number] = [0.78, 0.52, 0.09];
const MILL_SCREEN_ROT: readonly [number, number, number] = [MILL_CONTROL_FACE.rotationX, 0, 0];
const MILL_VENT_SCALE: readonly [number, number, number] = [MILL_LOUVRE_THICKNESS, 0.18, 1.35];
const MILL_ROLLER_SCALE: readonly [number, number, number] = [0.48, 3.25, 0.48];
const SIFTER_DRIVE_SCALE = [0.62, 1.15, 0.62] as const;
const DRIVE_ROT = [0, 0, Math.PI / 2] as const;
const SIFTER_CAP_SCALE = [5.6, SIFTER_LAYOUT.capHeight, 4.8] as const;
const SIFTER_BODY_SCALE: readonly [number, number, number] = [6.5, SIFTER_LAYOUT.bodyHeight, 5.65];
const SIFTER_SCREEN_SCALE: readonly [number, number, number] = [0.82, 0.5, 0.08];
const SIFTER_TRAY_SCALE: readonly [number, number, number] = [6.8, 0.13, 5.95];
const _animPos: [number, number, number] = [0, 0, 0];
const _animScale: [number, number, number] = [1, 1, 1];
const _animRot: [number, number, number] = [0, 0, 0];
const _animOrigin: [number, number, number] = [0, 0, 0];
const _animFrame: { origin: Vec3Tuple; scale: Vec3Tuple } = {
  origin: _animOrigin,
  scale: [1, 1, 1],
};

export const setInstanceMatrix = (
  mesh: THREE.InstancedMesh | null,
  index: number,
  object: THREE.Object3D,
  position: readonly [number, number, number],
  scale: readonly [number, number, number],
  rotation: readonly [number, number, number] = ZERO_ROTATION,
  frame?: { origin: Vec3Tuple; scale: Vec3Tuple }
) => {
  if (!mesh) return;
  if (frame) {
    object.position.set(
      frame.origin[0] + (position[0] - frame.origin[0]) * frame.scale[0],
      frame.origin[1] + (position[1] - frame.origin[1]) * frame.scale[1],
      frame.origin[2] + (position[2] - frame.origin[2]) * frame.scale[2]
    );
    object.scale.set(
      scale[0] * frame.scale[0],
      scale[1] * frame.scale[1],
      scale[2] * frame.scale[2]
    );
  } else {
    object.position.set(...position);
    object.scale.set(...scale);
  }
  object.rotation.set(...rotation);
  // The canonical writer also owns suppression, so animated rewrites cannot
  // resurrect a selected shell. Close recomputes today's pose, never an old copy.
  if (mesh.userData.inspectionHiddenIndices?.has(index)) object.scale.setScalar(0);
  object.updateMatrix();
  mesh.setMatrixAt(index, object.matrix);
};

const lampPos: [number, number, number] = [0, 0, 0];
function writeMachineLamp(
  lamp: THREE.InstancedMesh | null,
  base: THREE.InstancedMesh | null,
  index: number,
  object: THREE.Object3D,
  type: MachineType,
  origin: Vec3Tuple,
  scale: Vec3Tuple
) {
  const mount = MACHINE_BEACON_MOUNTS[type];
  if (!mount) return;
  for (let i = 0; i < 3; i++) lampPos[i] = origin[i] + mount[i] * scale[i];
  lampPos[1] += 0.04;
  setInstanceMatrix(base, index, object, lampPos, MACHINE_BEACON_BASE_SCALE);
  lampPos[1] += 0.19;
  setInstanceMatrix(lamp, index, object, lampPos, MACHINE_BEACON_SCALE);
}

// `endHall`: what a sifter hangs from and by, in the boxes' and rods' places.
const HANG = SIFTER_HANG
  ? {
      gantry: dressLivery(createSifterGantryGeometry()),
      lug: dressLivery(createCaneLugGeometry()),
      canes: dressLivery(createCanePairGeometry()),
    }
  : null;
const CANE_UP = new THREE.Vector3(0, 1, 0);
const CANE_AXIS = new THREE.Vector3();

/**
 * A hung sifter's corner brackets and canes, for a gyration offset (world m).
 * The brackets ride the casing; each cane's head stays on its cross beam and
 * its foot follows the bracket, so the canes lean with the orbit the way a
 * hanging cane does. No allocation: this runs from the frame loop.
 */
const writeSifterHangers = (
  brackets: THREE.InstancedMesh | null,
  canes: THREE.InstancedMesh | null,
  index: number,
  object: THREE.Object3D,
  machine: MachineData,
  offsetX: number,
  offsetZ: number
) => {
  const [x, y, z] = machine.position;
  const scale = getMachineAssemblyScale(machine);
  const bracketCount = SIFTER_SUSPENSION.brackets.length;
  for (let part = 0; part < bracketCount; part += 1) {
    const { centre, size } = SIFTER_SUSPENSION.brackets[part];
    object.position.set(
      x + offsetX + centre[0] * scale[0],
      y + centre[1] * scale[1],
      z + offsetZ + centre[2] * scale[2]
    );
    object.scale.set(size[0] * scale[0], size[1] * scale[1], size[2] * scale[2]);
    object.rotation.set(0, 0, 0);
    object.updateMatrix();
    brackets?.setMatrixAt(index * bracketCount + part, object.matrix);
  }
  if (!canes) return;
  const caneCount = SIFTER_SUSPENSION.canes.length;
  const radius = SIFTER_SUSPENSION.caneRadius * scale[0];
  for (let part = 0; part < caneCount; part += 1) {
    const cane = SIFTER_SUSPENSION.canes[part];
    const headX = x + cane.x * scale[0];
    const headZ = z + cane.z * scale[2];
    const headY = y + cane.top * scale[1];
    const footY = y + cane.bottom * scale[1];
    CANE_AXIS.set(-offsetX, headY - footY, -offsetZ);
    const length = CANE_AXIS.length();
    object.position.set(headX + offsetX / 2, (headY + footY) / 2, headZ + offsetZ / 2);
    object.quaternion.setFromUnitVectors(CANE_UP, CANE_AXIS.divideScalar(length));
    object.scale.set(radius, length, radius);
    object.updateMatrix();
    canes.setMatrixAt(index * caneCount + part, object.matrix);
  }
};

/** Follow the orbiting underframe while the lower mouth stays on its spout.
 * The retained cloth cylinder leans between those endpoints, like the canes;
 * its lower 10 mm slips over the rigid inlet. No geometry, clock or frame owner
 * is added. The small cap tilt remains buried inside the casing and pipe.
 */
export function writeSifterSockInstance(
  mesh: THREE.InstancedMesh | null,
  index: number,
  object: THREE.Object3D,
  machine: MachineData,
  offsetX: number,
  offsetZ: number,
  scale: Vec3Tuple
) {
  if (!mesh) return;
  const [x, y, z] = machine.position;
  const { sock } = SIFTER_SUSPENSION;
  const top = y + sock.top * scale[1];
  const bottom = y + sock.bottom * scale[1] - 0.01;
  CANE_AXIS.set(offsetX, top - bottom, offsetZ);
  const length = CANE_AXIS.length();
  object.position.set(x + offsetX / 2, (top + bottom) / 2, z + offsetZ / 2);
  object.quaternion.setFromUnitVectors(CANE_UP, CANE_AXIS.divideScalar(length));
  object.scale.set(sock.radius * scale[0], length, sock.radius * scale[2]);
  if (mesh.userData.inspectionHiddenIndices?.has(index)) object.scale.setScalar(0);
  object.updateMatrix();
  mesh.setMatrixAt(index, object.matrix);
}

/** Layout and flow updates use the same installed silo frame.
 * Working if a runtime fill update cannot shrink the column to authored size.
 */
export function writeSiloFillInstance(
  mesh: THREE.InstancedMesh | null,
  index: number,
  object: THREE.Object3D,
  machine: Pick<MachineData, 'position' | 'size'>,
  fill: number
) {
  const [x, y, z] = machine.position;
  setInstanceMatrix(
    mesh,
    index,
    object,
    [x, y + 2.55 + fill * 5.95, z],
    [2.02, fill * 11.9, 2.02],
    undefined,
    { origin: machine.position, scale: getSiloAssemblyScale(machine.size) }
  );
}

const finishMatrixUpdate = (mesh: THREE.InstancedMesh | null, bounds = false) => {
  if (!mesh) return;
  mesh.instanceMatrix.needsUpdate = true;
  if (bounds) mesh.computeBoundingSphere();
};

function InteractiveInstances({
  generatedAsset,
  meshRef,
  geometry,
  material,
  count,
  machines,
  onSelect,
  castShadow = true,
  receiveShadow = true,
  raycast,
}: {
  readonly generatedAsset?: GeneratedAssetId;
  readonly meshRef: React.RefObject<THREE.InstancedMesh | null>;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly count: number;
  readonly machines: readonly MachineData[];
  readonly onSelect: (machine: MachineData) => void;
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  /** Cheaper stand-in for hit testing when the drawn geometry is dense. */
  readonly raycast?: THREE.Object3D['raycast'];
}) {
  // Select on click, not pointer-down, and ignore a click that ends a drag: an
  // orbit that starts over a silo must not open the inspector mid-gesture.
  // R3F applies its drag threshold only to misses, so the hit needs its own.
  const selectInstance = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation();
      if (
        event.delta > MACHINE_SELECT_DRAG_PX ||
        document.pointerLockElement ||
        useProcessInspectionStore.getState().fromWalk
      )
        return;
      const machine = event.instanceId === undefined ? undefined : machines[event.instanceId];
      if (machine) onSelect(machine);
    },
    [machines, onSelect]
  );

  const sectionRaycast = useCallback(
    function (this: THREE.InstancedMesh, caster: THREE.Raycaster, hits: THREE.Intersection[]) {
      const first = hits.length;
      (raycast ?? THREE.InstancedMesh.prototype.raycast).call(this, caster, hits);
      for (let i = hits.length - 1; i >= first; i--) {
        if (this.userData.inspectionHiddenIndices?.has(hits[i].instanceId)) hits.splice(i, 1);
      }
    },
    [raycast]
  );
  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, count]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      raycast={sectionRaycast}
      onClick={selectInstance}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'default';
      }}
    >
      {generatedAsset && (
        <GeneratedBoundary fallback={null}>
          <GeneratedGeometrySurface asset={generatedAsset} original={geometry} meshRef={meshRef} />
        </GeneratedBoundary>
      )}
    </instancedMesh>
  );
}

function InspectionSubject({ machine }: { machine: MachineData }) {
  const { id, name, type, position, size } = machine;
  useEffect(() => {
    const kind = machineInspectionKind(type);
    if (!kind) return;
    const release = useProcessInspectionStore.getState().register({ id, name, kind });
    const unlink = registerInspectionTarget({ id, name, type, position, size }, kind);
    return () => {
      unlink();
      release();
    };
  }, [id, name, type, position, size]);
  return null;
}

function CompactMachineSet({
  machines,
  onSelect,
}: {
  readonly machines: readonly MachineData[];
  readonly onSelect: (machine: MachineData) => void;
}) {
  const bins = useChronicleStore(
    (s) =>
      !isBenchmarkRuntime() &&
      s.chronicle.status === 'active' &&
      s.chronicle.improvements.some((p) => p.id === 'blending-bins' && p.phase === 'installed')
  );
  const retrofit = useChronicleStore(
    (s) =>
      !isBenchmarkRuntime() &&
      s.chronicle.status === 'active' &&
      s.chronicle.improvements.some((p) => p.id === 'sifter-retrofit' && p.phase === 'installed')
  );
  const subsets = useMemo<MachineSubset>(() => {
    const result: MachineSubset = { silos: [], mills: [], sifters: [], packers: [] };
    machines.forEach((machine) => {
      switch (machine.type) {
        case MachineType.SILO:
          result.silos.push(machine);
          break;
        case MachineType.ROLLER_MILL:
          result.mills.push(machine);
          break;
        case MachineType.PLANSIFTER:
          result.sifters.push(machine);
          break;
        case MachineType.PACKER:
          result.packers.push(machine);
          break;
      }
    });
    return result;
  }, [machines]);
  const allMachines = useMemo(
    () => [...subsets.silos, ...subsets.mills, ...subsets.sifters, ...subsets.packers],
    [subsets]
  );

  const siloBodyRef = useRef<THREE.InstancedMesh>(null);
  const siloRoofRef = useRef<THREE.InstancedMesh>(null);
  const siloLegRef = useRef<THREE.InstancedMesh>(null);
  const siloFillRef = useRef<THREE.InstancedMesh>(null);
  const siloOutletRef = useRef<THREE.InstancedMesh>(null);
  const siloRingRef = useRef<THREE.InstancedMesh>(null);
  const siloLadderRailRef = useRef<THREE.InstancedMesh>(null);
  const siloLadderRungRef = useRef<THREE.InstancedMesh>(null);
  const siloLadderLegacyRef = useRef<THREE.Group>(null);
  const siloHatchRef = useRef<THREE.InstancedMesh>(null);
  const siloHardwareRef = useRef<THREE.InstancedMesh>(null);
  const siloFrameRef = useRef<THREE.InstancedMesh>(null);
  const siloBaseAnchorRef = useRef<THREE.InstancedMesh>(null);
  const millBodyRef = useRef<THREE.InstancedMesh>(null);
  const millHopperRef = useRef<THREE.InstancedMesh>(null);
  const millRollerRef = useRef<THREE.InstancedMesh>(null);
  const millBaseRef = useRef<THREE.InstancedMesh>(null);
  const millPanelRef = useRef<THREE.InstancedMesh>(null);
  const millRecessRef = useRef<THREE.InstancedMesh>(null);
  const millMotorRef = useRef<THREE.InstancedMesh>(null);
  const millFanRef = useRef<THREE.InstancedMesh>(null);
  const millScreenRef = useRef<THREE.InstancedMesh>(null);
  const millVentRef = useRef<THREE.InstancedMesh>(null);
  const millAccentRef = useRef<THREE.InstancedMesh>(null);
  const millGuardRef = useRef<THREE.InstancedMesh>(null);
  const millHardwareRef = useRef<THREE.InstancedMesh>(null);
  const millConceptTrimRef = useRef<THREE.InstancedMesh>(null);
  const millPlinthHazardRef = useRef<THREE.InstancedMesh>(null);
  // B11: three machines to a mill, and the wheels that drive them.
  const millStandRef = useRef<THREE.InstancedMesh>(null);
  const millWheelRef = useRef<THREE.InstancedMesh>(null);
  const standOwners = useMemo(
    () => (MILL_BANKS_ON ? millStandOwners(subsets.mills) : []),
    [subsets.mills]
  );
  const sifterBodyRef = useRef<THREE.InstancedMesh>(null);
  const sifterTrayRef = useRef<THREE.InstancedMesh>(null);
  const sifterGantryRef = useRef<THREE.InstancedMesh>(null);
  const sifterBracketRef = useRef<THREE.InstancedMesh>(null);
  const sifterSockRef = useRef<THREE.InstancedMesh>(null);
  const sifterCapRef = useRef<THREE.InstancedMesh>(null);
  const sifterInletRef = useRef<THREE.InstancedMesh>(null);
  const sifterDriveRef = useRef<THREE.InstancedMesh>(null);
  const sifterSuspensionRef = useRef<THREE.InstancedMesh>(null);
  const sifterScreenRef = useRef<THREE.InstancedMesh>(null);
  const sifterServicePanelRef = useRef<THREE.InstancedMesh>(null);
  const sifterAccentRef = useRef<THREE.InstancedMesh>(null);
  const sifterHardwareRef = useRef<THREE.InstancedMesh>(null);
  const sifterClampRef = useRef<THREE.InstancedMesh>(null);
  const sifterConceptTrimRef = useRef<THREE.InstancedMesh>(null);
  const packerBodyRef = useRef<THREE.InstancedMesh>(null);
  const packerHopperRef = useRef<THREE.InstancedMesh>(null);
  const packerHeadRef = useRef<THREE.InstancedMesh>(null);
  const packerBaseRef = useRef<THREE.InstancedMesh>(null);
  const packerPanelRef = useRef<THREE.InstancedMesh>(null);
  const packerScreenRef = useRef<THREE.InstancedMesh>(null);
  const packerGuideRef = useRef<THREE.InstancedMesh>(null);
  const packerGuardRef = useRef<THREE.InstancedMesh>(null);
  const packerAccentRef = useRef<THREE.InstancedMesh>(null);
  const packerCoversRef = useRef<THREE.InstancedMesh>(null);
  const packerHardwareRef = useRef<THREE.InstancedMesh>(null);
  const packerConceptTrimRef = useRef<THREE.InstancedMesh>(null);
  const packerControlCabinetRef = useRef<THREE.InstancedMesh>(null);
  const packerFloorMatRef = useRef<THREE.InstancedMesh>(null);
  const bagRef = useRef<THREE.InstancedMesh>(null);
  const bagPrintRef = useRef<THREE.InstancedMesh>(null);
  const printedSacks = useArtSwitch('B2');
  const sackProduct = useLineSackProduct();
  const bagPrint = useTexture(BUSINESS_BRANDS.mill.primary);
  const bagPrintMaterial = useMemo(() => createPackerPrintMaterial(bagPrint), [bagPrint]);
  useLayoutEffect(() => {
    bagPrint.colorSpace = THREE.SRGBColorSpace;
    bagPrint.anisotropy = 8;
    bagPrint.needsUpdate = true;
  }, [bagPrint]);
  // Texture belongs to useTexture's shared cache, material belongs to this set.
  useEffect(() => () => bagPrintMaterial.dispose(), [bagPrintMaterial]);
  const trouble = useArtSwitch('B5');
  const beaconRef = useRef<THREE.InstancedMesh>(null);
  const beaconBaseRef = useRef<THREE.InstancedMesh>(null);
  const decalRef = useRef<THREE.InstancedMesh>(null);
  const dialRosterRef = useRef<readonly MachineData[] | null>(null);
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  const objectRef = useRef(new THREE.Object3D());
  const flowVisualFrameRef = useRef(0);
  const visualClocks = useRef(new Map<string, MachineVisualClock>());
  const inspectionId = useProcessInspectionStore((state) => state.active?.id ?? null);
  const inspected = allMachines.find((machine) => machine.id === inspectionId);
  const reducedMotion = useReducedMotion();
  const inspectionPose = useRef<MachineInspectionPose>({
    phase: null,
    offset: [0, 0, 0],
    state: 'stopped',
    fill: 0,
    cycle: 0,
  });

  /**
   * `enableMachineColorVariation` is true on medium and above but had no effect
   * at all before now: it was only ever read by the dead `Instanced*.tsx` tree.
   * The live path honours it here. Amplitude 0 rather than a branch, so the
   * `USE_INSTANCING_COLOR` shader permutation is the same either way and
   * toggling quality never triggers a recompile.
   */
  const tintAmount = useGraphicsStore((state) =>
    state.graphics.enableMachineColorVariation ? 1 : 0
  );
  const enableMachineDetail = useMachinePlates();
  const lowParts = useLowMachineParts();
  // Enclosure is part of the machine silhouette on every quality tier.
  // Working if Low retains the cast guard while dropping its small fittings.
  const enableMachineGuard = useGraphicsStore(
    (state) => !state.graphics.perfDebug.disableMachineFinish
  );
  const enableMachineFinish = useGraphicsStore(
    (state) => state.graphics.enableMachineDetail && !state.graphics.perfDebug.disableMachineFinish
  );
  const composerActive = useGraphicsStore((state) => isPostProcessingActive(state.graphics));
  const hallReflections = useGraphicsStore((state) => state.graphics.enableHallReflections);

  useEffect(() => {
    setMachineScreenGlow(composerActive);
  }, [composerActive]);

  // mchMillTwoTone: the guard's light service door and steel underframe
  // (MILL_GUARD_LIVERY) against the old one-teal guard, on one page load.
  useEffect(
    () =>
      onVisualTerm('mchMillTwoTone', (value) => {
        const guard = millGuardRef.current;
        if (guard) guard.material = value > 0 ? MATERIALS.millGuard : MATERIALS.mill;
      }),
    [enableMachineGuard]
  );
  useEffect(
    () =>
      onVisualTerm('mchPackerHopper', (value) => {
        const hopper = packerHopperRef.current;
        if (hopper) hopper.material = value > 0 ? MATERIALS.hardware : MATERIALS.packerTrim;
      }),
    []
  );
  useEffect(
    () =>
      onVisualTerm('mchSifterClamps', (value) => {
        if (sifterClampRef.current) sifterClampRef.current.visible = value > 0;
      }),
    [enableMachineFinish]
  );
  // mchSiloLadder: the wall ladder moves to `PlantAnatomy`; these draw it while off.
  useEffect(
    () =>
      onVisualTerm('mchSiloLadder', (value) => {
        if (siloLadderLegacyRef.current) siloLadderLegacyRef.current.visible = !(value > 0);
      }),
    []
  );
  // mchSiloSpecks: the anchor shoes without the mid-bay fastener pairs.
  useEffect(
    () =>
      onVisualTerm('mchSiloSpecks', (value) => {
        const mesh = siloHardwareRef.current;
        if (mesh) mesh.geometry = value > 0 ? SILO_ANCHOR_SHOES : SILO_HARDWARE;
      }),
    [enableMachineFinish]
  );

  const decals = useMemo(() => planMachineDecals(subsets), [subsets]);
  const ringPacker = PALLET_LINE
    ? subsets.packers.find((machine) => machine.id === RING_PACKER_ID)
    : undefined;

  const handPackers = useMemo(
    () => (HAND_PACKERS ? subsets.packers.filter(({ id }) => id !== RING_PACKER_ID) : []),
    [subsets.packers]
  );

  useLayoutEffect(() => {
    const owned: THREE.InstancedMesh[] = [];
    const hide = (ref: React.RefObject<THREE.InstancedMesh | null>, indices: number[]) => {
      const mesh = ref.current;
      if (mesh && indices.length) {
        // B1's turning packer hides its cabinet's parts as well as any being inspected.
        const more = mesh.userData.inspectionHiddenIndices as Set<number> | undefined;
        mesh.userData.inspectionHiddenIndices = new Set(more ? [...more, ...indices] : indices);
        owned.push(mesh);
      }
    };
    const select = (list: MachineData[]) =>
      list.findIndex((machine) => machine.id === inspectionId);
    const si = select(subsets.silos),
      mi = select(subsets.mills),
      fi = select(subsets.sifters),
      pi = select(subsets.packers);
    if (si >= 0) {
      [
        siloBodyRef,
        siloRoofRef,
        siloFillRef,
        siloOutletRef,
        siloHatchRef,
        siloHardwareRef,
        siloBaseAnchorRef,
        siloFrameRef,
      ].forEach((ref) => hide(ref, [si]));
      // Section the steelwork too: complete hoops spanned empty space and
      // the two +X legs stood unconnected in front of the discharge cone.
      hide(
        siloRingRef,
        SILO_RING_HEIGHTS.map((_, i) => si * SILO_RING_HEIGHTS.length + i)
      );
      hide(siloLegRef, [si * 4 + 2, si * 4 + 3]);
    }
    if (mi >= 0) {
      [
        millBodyRef,
        millHopperRef,
        millPanelRef,
        millRecessRef,
        millScreenRef,
        millGuardRef,
        millHardwareRef,
        millConceptTrimRef,
        millAccentRef,
      ].forEach((ref) => hide(ref, [mi]));
      hide(millRollerRef, [mi * 2, mi * 2 + 1]);
      hide(millStandRef, [mi * MILL_BANK.machines]);
    }
    if (fi >= 0) {
      [
        sifterBodyRef,
        sifterCapRef,
        sifterServicePanelRef,
        sifterScreenRef,
        sifterAccentRef,
        sifterHardwareRef,
        sifterClampRef,
        sifterConceptTrimRef,
      ].forEach((ref) => hide(ref, [fi]));
      hide(
        sifterTrayRef,
        Array.from({ length: 7 }, (_, k) => fi * 7 + k)
      );
    }
    if (pi >= 0)
      [
        packerBodyRef,
        packerHopperRef,
        packerPanelRef,
        packerScreenRef,
        packerAccentRef,
        packerCoversRef,
        packerHardwareRef,
        packerConceptTrimRef,
      ].forEach((ref) => hide(ref, [pi]));
    const ring = PALLET_LINE
      ? subsets.packers.findIndex((machine) => machine.id === RING_PACKER_ID)
      : -1;
    if (ring >= 0) {
      [
        packerBodyRef,
        packerPanelRef,
        packerCoversRef,
        packerHardwareRef,
        packerConceptTrimRef,
      ].forEach((ref) => hide(ref, [ring]));
      // The other two bring their own spout, scale and beads; a cutaway keeps the old head.
      if (HAND_PACKERS) {
        const others = subsets.packers.flatMap((_, i) => (i === pi || i === ring ? [] : [i]));
        [packerHeadRef, packerAccentRef].forEach((ref) => hide(ref, others));
        hide(
          packerGuideRef,
          others.flatMap((i) => [i * 2, i * 2 + 1])
        );
      }
      // The cutaway has always shown the old filling head at work.
      if (ring !== pi) {
        [packerHeadRef, bagRef].forEach((ref) => hide(ref, [ring]));
        hide(packerGuideRef, [ring * 2, ring * 2 + 1]);
      }
    }
    // The status lens/base sit on the removed cover. Hide that selected pair
    // with its mount rather than leaving an unsupported beacon over the nip.
    const beaconIndex = allMachines.findIndex((machine) => machine.id === inspectionId);
    if (beaconIndex >= 0) {
      hide(beaconRef, [beaconIndex]);
      hide(beaconBaseRef, [beaconIndex]);
    }
    hide(
      decalRef,
      decals.flatMap((decal, i) => (decal.machineId === inspectionId ? [i] : []))
    );
    return () => {
      for (const mesh of owned) delete mesh.userData.inspectionHiddenIndices;
    };
  }, [
    inspectionId,
    subsets,
    allMachines,
    decals,
    enableMachineDetail,
    enableMachineGuard,
    enableMachineFinish,
    lowParts,
  ]);

  useLayoutEffect(() => {
    const object = objectRef.current;
    const tint = tintAmount;
    const liveIds = new Set(allMachines.map((machine) => machine.id));
    for (const id of visualClocks.current.keys())
      if (!liveIds.has(id)) visualClocks.current.delete(id);

    subsets.silos.forEach((machine, index) => {
      const [x, y, z] = machine.position;
      const siloFrame = { origin: machine.position, scale: getSiloAssemblyScale(machine.size) };
      setInstanceMatrix(
        siloHardwareRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        siloFrame
      );
      setInstanceMatrix(
        siloFrameRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        siloFrame
      );
      setInstanceMatrix(
        siloBaseAnchorRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        siloFrame
      );
      const fill = THREE.MathUtils.clamp(machine.fillLevel ?? machine.metrics.load, 8, 96) / 100;
      siloBodyRef.current?.setColorAt(index, machineInstanceTint(INSTANCE_TINT, machine.id, tint));
      setInstanceMatrix(
        siloBodyRef.current,
        index,
        object,
        [x, y + SILO_SHELL_SPAN.centreY, z],
        [2.25, SILO_SHELL_SPAN.height, 2.25],
        undefined,
        siloFrame
      );
      setInstanceMatrix(
        siloRoofRef.current,
        index,
        object,
        [x, y + 15.65, z],
        [2.35, 1.65, 2.35],
        undefined,
        siloFrame
      );
      setInstanceMatrix(
        siloOutletRef.current,
        index,
        object,
        [x, y + SILO_ACCESS_LAYOUT.baseCentreY, z],
        [
          SILO_ACCESS_LAYOUT.baseRadius,
          SILO_ACCESS_LAYOUT.baseHeight,
          SILO_ACCESS_LAYOUT.baseRadius,
        ],
        undefined,
        siloFrame
      );
      // The galvanised skin's run-off streaks start under these (machineSurfaces).
      SILO_RING_HEIGHTS.forEach((ringY, ringIndex) => {
        setInstanceMatrix(
          siloRingRef.current,
          index * 3 + ringIndex,
          object,
          [x, y + ringY, z],
          // y 1.25: 0.2 m bands. At 0.4 (6.4 cm) a ring was under a pixel tall
          // at Low's review distance and broke into dots.
          [2.28 / 1.03, 1.25, 2.28 / 1.03],
          undefined,
          siloFrame
        );
      });
      writeSiloFillInstance(siloFillRef.current, index, object, machine, fill);
      const supportOffset = SILO_ACCESS_LAYOUT.supportOffset;
      const legOffsets = [
        [-supportOffset, -supportOffset],
        [-supportOffset, supportOffset],
        [supportOffset, -supportOffset],
        [supportOffset, supportOffset],
      ] as const;
      legOffsets.forEach(([dx, dz], legIndex) => {
        setInstanceMatrix(
          siloLegRef.current,
          index * 4 + legIndex,
          object,
          [x + dx, y + 1.5, z + dz],
          [SILO_ACCESS_LAYOUT.supportWidth, 3, SILO_ACCESS_LAYOUT.supportWidth],
          undefined,
          siloFrame
        );
      });
      [-SILO_ACCESS_LAYOUT.ladderHalfWidth, SILO_ACCESS_LAYOUT.ladderHalfWidth].forEach(
        (offsetX, railIndex) => {
          setInstanceMatrix(
            siloLadderRailRef.current,
            index * 2 + railIndex,
            object,
            [x + offsetX, y + SILO_ACCESS_LAYOUT.railCentreY, z + SILO_ACCESS_LAYOUT.ladderZ],
            [
              SILO_ACCESS_LAYOUT.railWidth,
              SILO_ACCESS_LAYOUT.railHeight,
              SILO_ACCESS_LAYOUT.railWidth,
            ],
            undefined,
            siloFrame
          );
        }
      );
      for (let rungIndex = 0; rungIndex < SILO_ACCESS_LAYOUT.rungCount; rungIndex += 1) {
        setInstanceMatrix(
          siloLadderRungRef.current,
          index * SILO_ACCESS_LAYOUT.rungCount + rungIndex,
          object,
          [
            x,
            y + SILO_ACCESS_LAYOUT.firstRungY + rungIndex * SILO_ACCESS_LAYOUT.rungPitch,
            z + SILO_ACCESS_LAYOUT.ladderZ,
          ],
          [
            SILO_ACCESS_LAYOUT.ladderHalfWidth * 2,
            SILO_ACCESS_LAYOUT.rungHeight,
            SILO_ACCESS_LAYOUT.railWidth,
          ],
          undefined,
          siloFrame
        );
      }
      setInstanceMatrix(
        siloHatchRef.current,
        index,
        object,
        [
          x + Math.sin(SILO_ACCESS_LAYOUT.hatchAngle) * SILO_ACCESS_LAYOUT.hatchRadius,
          y + SILO_ACCESS_LAYOUT.hatchCentreY,
          z + Math.cos(SILO_ACCESS_LAYOUT.hatchAngle) * SILO_ACCESS_LAYOUT.hatchRadius,
        ],
        SILO_ACCESS_LAYOUT.hatchSize,
        [0, SILO_ACCESS_LAYOUT.hatchAngle, 0],
        siloFrame
      );
    });

    subsets.mills.forEach((machine, index) => {
      const [x, y, z] = machine.position;
      // Authored at about 2.5x; installed at real size about the floor anchor.
      const frame = { origin: machine.position, scale: getMachineAssemblyScale(machine) };
      millBodyRef.current?.setColorAt(index, machineInstanceTint(INSTANCE_TINT, machine.id, tint));
      if (MILL_BANKS_ON) {
        // Three castings from one pattern, stoved on different days.
        for (let i = 0; i < MILL_BANK.machines; i += 1)
          millStandRef.current?.setColorAt(
            index * MILL_BANK.machines + i,
            machineInstanceTint(INSTANCE_TINT, `${machine.id}/${i}`, tint)
          );
        writeMillBankPose(millStandRef.current, millWheelRef.current, index, machine, 0, 0);
      }
      setInstanceMatrix(
        millBaseRef.current,
        index,
        object,
        [x, y + MILL_BASE_PLATE_SCALE[1] / 2, z],
        [...MILL_BASE_PLATE_SCALE],
        undefined,
        frame
      );
      setInstanceMatrix(
        millPlinthHazardRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        millBodyRef.current,
        index,
        object,
        [x, y + 2.7, z],
        [4.8, 4.7, 3.8],
        undefined,
        frame
      );
      setInstanceMatrix(
        millGuardRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        millHardwareRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        millConceptTrimRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        millHopperRef.current,
        index,
        object,
        [x, y + MILL_FEEDER_LAYOUT.height, z],
        [...MILL_FEEDER_LAYOUT.scale],
        undefined,
        frame
      );
      setInstanceMatrix(
        millRecessRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        millPanelRef.current,
        index,
        object,
        [x, y + 1.08, z + 1.99],
        [3.5, 0.46, 0.12],
        undefined,
        frame
      );
      for (let rollerIndex = 0; rollerIndex < 2; rollerIndex += 1) {
        setInstanceMatrix(
          millRollerRef.current,
          index * 2 + rollerIndex,
          object,
          [x, y + 2.25 + rollerIndex * 1.1, z + 2.05],
          [0.48, 3.25, 0.48],
          [0, 0, Math.PI / 2],
          frame
        );
      }
      setInstanceMatrix(
        millMotorRef.current,
        index,
        object,
        [x + 3.02, y + 1.65, z + MILL_DRIVE_Z],
        [0.68, 1.35, 0.68],
        [0, 0, Math.PI / 2],
        frame
      );
      setInstanceMatrix(
        millFanRef.current,
        index,
        object,
        [x + 3.72, y + 1.65, z + MILL_DRIVE_Z],
        [0.58, 0.58, 0.58],
        [0, Math.PI / 2, 0],
        frame
      );
      setInstanceMatrix(
        millScreenRef.current,
        index,
        object,
        [x, y + MILL_CONTROL_FACE.position[1], z + MILL_CONTROL_FACE.position[2]],
        [0.78, 0.52, 0.09],
        [MILL_CONTROL_FACE.rotationX, 0, 0],
        frame
      );
      for (let ventIndex = 0; ventIndex < 4; ventIndex += 1) {
        setInstanceMatrix(
          millVentRef.current,
          index * 4 + ventIndex,
          object,
          [x + MILL_LOUVRE_FACE_X, y + 2.25 + ventIndex * 0.38, z - 0.5],
          [MILL_LOUVRE_THICKNESS, 0.18, 1.35],
          undefined,
          frame
        );
      }
      setInstanceMatrix(
        millAccentRef.current,
        index,
        object,
        [x, y + 4.87, z + 1.57],
        [3.15, 0.075, 0.045],
        [-0.78, 0, 0],
        frame
      );
    });

    subsets.sifters.forEach((machine, index) => {
      const [x, y, z] = machine.position;
      const frame = { origin: machine.position, scale: getMachineAssemblyScale(machine) };
      const colour = machineInstanceTint(INSTANCE_TINT, machine.id, tint);
      sifterBodyRef.current?.setColorAt(index, colour);
      sifterAccentRef.current?.setColorAt(index, colour);
      // The sifter hangs from its own gantry (`sifterSuspension.ts`); the
      // platform slab it used to stand on is gone, so the deck shows under it.
      if (SIFTER_HANG)
        setInstanceMatrix(
          sifterGantryRef.current,
          index,
          object,
          [x, y, z],
          [1, 1, 1],
          undefined,
          frame
        );
      // ART endHall: the gantry's boxes go when endHall is on for good
      const boxes = SIFTER_HANG ? [] : SIFTER_SUSPENSION.gantry;
      const gantryCount = boxes.length;
      boxes.forEach(({ centre, size }, part) => {
        setInstanceMatrix(
          sifterGantryRef.current,
          index * gantryCount + part,
          object,
          [x + centre[0], y + centre[1], z + centre[2]],
          size,
          undefined,
          frame
        );
      });
      writeSifterHangers(
        sifterBracketRef.current,
        sifterSuspensionRef.current,
        index,
        object,
        machine,
        0,
        0
      );
      writeSifterSockInstance(sifterSockRef.current, index, object, machine, 0, 0, frame.scale);
      setInstanceMatrix(
        sifterBodyRef.current,
        index,
        object,
        [x, y + SIFTER_LAYOUT.bodyCentreY, z],
        [6.5, SIFTER_LAYOUT.bodyHeight, 5.65],
        undefined,
        frame
      );
      setInstanceMatrix(
        sifterHardwareRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        sifterClampRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        sifterConceptTrimRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        sifterCapRef.current,
        index,
        object,
        [x, y + SIFTER_LAYOUT.capCentreY, z],
        SIFTER_CAP_SCALE,
        undefined,
        frame
      );
      setInstanceMatrix(
        sifterInletRef.current,
        index,
        object,
        machine.position,
        UNIT_SCALE,
        undefined,
        frame
      );
      for (let tray = 0; tray < SIFTER_LAYOUT.trayCount; tray += 1) {
        setInstanceMatrix(
          sifterTrayRef.current,
          index * SIFTER_LAYOUT.trayCount + tray,
          object,
          [x, y + 0.62 + tray * SIFTER_LAYOUT.trayPitch, z],
          [6.8, 0.13, 5.95],
          undefined,
          frame
        );
      }
      // 3.85 -> 3.68: the only trim in this file the housing reshape moved. The
      // drive drum's inner face butts against the casing side wall, and the
      // sifter's frame courses batter that wall in to 3.07 m by the drum's
      // height. Left at 3.85 the drum would hang 0.20 m off the casing.
      setInstanceMatrix(
        sifterDriveRef.current,
        index,
        object,
        [x + 3.68, y + 2.2, z],
        SIFTER_DRIVE_SCALE,
        DRIVE_ROT,
        frame
      );
      setInstanceMatrix(
        sifterScreenRef.current,
        index,
        object,
        [x, y + 2.2, z + 3.145],
        [0.82, 0.5, 0.08],
        undefined,
        frame
      );
      setInstanceMatrix(
        sifterServicePanelRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        sifterAccentRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
    });

    subsets.packers.forEach((machine, index) => {
      const [x, y, z] = machine.position;
      // The cabinet is installed at real size; the fill station below it was
      // already drawn at real size and only moves back onto the cabinet face.
      const frame = { origin: machine.position, scale: getMachineAssemblyScale(machine) };
      const station = PACKER_STATION_SHIFT_Z;
      packerBodyRef.current?.setColorAt(
        index,
        machineInstanceTint(INSTANCE_TINT, machine.id, tint)
      );
      setInstanceMatrix(
        packerCoversRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        packerHardwareRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        packerConceptTrimRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        packerBaseRef.current,
        index,
        object,
        [x, y + PACKER_BASE_PLATE_SCALE[1] / 2, z],
        [...PACKER_BASE_PLATE_SCALE],
        undefined,
        frame
      );
      setInstanceMatrix(
        packerBodyRef.current,
        index,
        object,
        [x, y + 2.65, z],
        [3.7, 4.75, 3.45],
        undefined,
        frame
      );
      setInstanceMatrix(
        packerHopperRef.current,
        index,
        object,
        [x, y + PACKER_HOPPER_LAYOUT.centreY, z],
        [...PACKER_HOPPER_LAYOUT.scale],
        undefined,
        frame
      );
      setInstanceMatrix(
        packerPanelRef.current,
        index,
        object,
        [x, y, z],
        [1, 1, 1],
        undefined,
        frame
      );
      setInstanceMatrix(
        packerHeadRef.current,
        index,
        object,
        getPackerHeadPosition(machine.position, 0, station),
        [1, 1, 1]
      );
      setInstanceMatrix(
        bagRef.current,
        index,
        object,
        HAND_PACKERS && machine.id !== inspectionId
          ? handSackPosition(machine.position)
          : getPackerSackPosition(machine.position, 0, station),
        HAND_PACKERS && machine.id !== inspectionId ? HAND_SACK_SIZE : PACKER_SACK_LAYOUT.scale
      );
      bagPrintRef.current?.setMatrixAt(index, object.matrix);
      setInstanceMatrix(
        packerScreenRef.current,
        index,
        object,
        [x, y + 4.05, z + 1.78],
        [0.72, 0.5, 0.08],
        undefined,
        frame
      );
      [-PACKER_SACK_LAYOUT.guideX, PACKER_SACK_LAYOUT.guideX].forEach((offsetX, guideIndex) => {
        setInstanceMatrix(
          packerGuideRef.current,
          index * 2 + guideIndex,
          object,
          [
            x + offsetX,
            y + PACKER_SACK_LAYOUT.guidePosition[1],
            z + station + PACKER_SACK_LAYOUT.guidePosition[2],
          ],
          PACKER_SACK_LAYOUT.guideSize
        );
      });
      [-1.42, 1.42].forEach((offsetX, guardIndex) => {
        setInstanceMatrix(
          packerGuardRef.current,
          index * 2 + guardIndex,
          object,
          [x + offsetX, y + 0.706, z + station + 2.08],
          [0.105, 0.96, 0.105]
        );
      });
      setInstanceMatrix(
        packerControlCabinetRef.current,
        index,
        object,
        [x + 1.88, y, z + station + 0.9],
        [1, 1, 1]
      );
      setInstanceMatrix(
        packerFloorMatRef.current,
        index,
        object,
        [x + 0.34, y, z + 0.32],
        [1, 1, 1]
      );
      setInstanceMatrix(
        packerAccentRef.current,
        index,
        object,
        [x, y + 4.82, z + 1.77],
        [3.05, 0.2, 0.12],
        undefined,
        frame
      );
    });

    allMachines.forEach((machine, index) => {
      writeMachineLamp(
        beaconRef.current,
        beaconBaseRef.current,
        index,
        object,
        machine.type,
        machine.position,
        getMachineAssemblyScale(machine)
      );
      beaconRef.current?.setColorAt(
        index,
        STATUS_COLOUR.set(getMachineStatusColor(machine.status))
      );
    });
    if (beaconRef.current?.instanceColor) beaconRef.current.instanceColor.needsUpdate = true;
    [siloBodyRef, millBodyRef, millStandRef, sifterBodyRef, sifterAccentRef, packerBodyRef].forEach(
      (ref) => {
        if (ref.current?.instanceColor) ref.current.instanceColor.needsUpdate = true;
      }
    );

    if (enableMachineDetail) {
      // Placards. One instanced mesh for every machine class, so the whole
      // readability layer costs a single draw call.
      writeDecalUvRects(MACHINE_DECAL_GEOMETRY, decals);
      const roster = useProductionStore.getState().machines;
      writeDecalDialReadings(MACHINE_DECAL_GEOMETRY, decals, roster);
      dialRosterRef.current = roster;
      decals.forEach((decal, index) => {
        setInstanceMatrix(
          decalRef.current,
          index,
          object,
          decal.position,
          [decal.size[0], decal.size[1], 1],
          [0, decal.rotationY ?? 0, 0]
        );
      });
      finishMatrixUpdate(decalRef.current, true);
    }

    [
      siloBodyRef,
      siloRoofRef,
      siloLegRef,
      siloFillRef,
      siloOutletRef,
      siloRingRef,
      siloLadderRailRef,
      siloLadderRungRef,
      siloHatchRef,
      siloHardwareRef,
      siloBaseAnchorRef,
      siloFrameRef,
      millBodyRef,
      millHopperRef,
      millRollerRef,
      millBaseRef,
      millPanelRef,
      millRecessRef,
      millMotorRef,
      millFanRef,
      millScreenRef,
      millVentRef,
      millAccentRef,
      millGuardRef,
      millHardwareRef,
      millConceptTrimRef,
      millPlinthHazardRef,
      millStandRef,
      millWheelRef,
      sifterBodyRef,
      sifterTrayRef,
      sifterGantryRef,
      sifterBracketRef,
      sifterSockRef,
      sifterCapRef,
      sifterInletRef,
      sifterDriveRef,
      sifterSuspensionRef,
      sifterScreenRef,
      sifterServicePanelRef,
      sifterAccentRef,
      sifterHardwareRef,
      sifterClampRef,
      sifterConceptTrimRef,
      packerBodyRef,
      packerHopperRef,
      packerHeadRef,
      packerBaseRef,
      packerPanelRef,
      packerScreenRef,
      packerGuideRef,
      packerGuardRef,
      packerAccentRef,
      packerCoversRef,
      packerHardwareRef,
      packerConceptTrimRef,
      packerControlCabinetRef,
      packerFloorMatRef,
      bagRef,
      bagPrintRef,
      beaconRef,
      beaconBaseRef,
    ].forEach((ref) => finishMatrixUpdate(ref.current, true));
    // Bound the 55 mm orbit in both axes at every phase, including Float32 writes.
    if (sifterSockRef.current?.boundingSphere) sifterSockRef.current.boundingSphere.radius += 0.08;

    // The beacons above carry plain status colours and the silo fill its seed
    // level. Make the very next frame a flow-visual frame so the starved /
    // blocked beacon colours and buffer-driven fill are restored before
    // anything is drawn, instead of flashing status-green for up to 12 frames.
    flowVisualFrameRef.current = 11;
    matrixResetRef.current = true;
  }, [
    subsets,
    allMachines,
    decals,
    enableMachineDetail,
    enableMachineGuard,
    enableMachineFinish,
    lowParts,
    tintAmount,
    inspectionId,
    trouble,
  ]);

  // Pre-index animated decals by machine id so useFrame avoids O(M * D) scans.
  const millLoadDecalsByMachine = useMemo(() => {
    const map = new Map<string, Array<{ decal: (typeof decals)[number]; index: number }>>();
    decals.forEach((decal, index) => {
      if (decal.cell !== DECAL_CELL.motorLoadDial) return;
      const list = map.get(decal.machineId);
      if (list) list.push({ decal, index });
      else map.set(decal.machineId, [{ decal, index }]);
    });
    return map;
  }, [decals]);

  const sifterDecalsByMachine = useMemo(() => {
    const map = new Map<string, Array<{ decal: (typeof decals)[number]; index: number }>>();
    decals.forEach((decal, index) => {
      const list = map.get(decal.machineId);
      if (list) list.push({ decal, index });
      else map.set(decal.machineId, [{ decal, index }]);
    });
    return map;
  }, [decals]);

  const matrixResetRef = useRef(true);
  const manualGateRef = useRef(false);
  const millOffsetsRef = useRef<number[]>([]);
  const joltsRef = useRef<number[]>([]);
  const millPhasesRef = useRef<Array<number | null>>([]);
  const sifterPhasesRef = useRef<Array<number | null>>([]);
  const packerPhasesRef = useRef<Array<number | null>>([]);

  // Meshes whose matrices the frame loop rewrites. Built once: refs are stable.
  const animatedMeshRefs = useMemo(
    () => [
      millBodyRef,
      millGuardRef,
      millHardwareRef,
      millConceptTrimRef,
      millRecessRef,
      millScreenRef,
      millVentRef,
      millRollerRef,
      millStandRef,
      millWheelRef,
      sifterBodyRef,
      sifterHardwareRef,
      sifterConceptTrimRef,
      sifterCapRef,
      sifterDriveRef,
      beaconBaseRef,
      beaconRef,
      sifterClampRef,
      sifterAccentRef,
      sifterServicePanelRef,
      sifterScreenRef,
      sifterTrayRef,
      sifterBracketRef,
      sifterSuspensionRef,
      sifterSockRef,
      decalRef,
      packerHeadRef,
      bagRef,
      bagPrintRef,
    ],
    []
  );

  useFrame(() => {
    const flowState = useMaterialFlowStore.getState();
    const time = flowState.simulationTime;
    if (!isTabVisible) {
      for (const clock of visualClocks.current.values())
        sampleMachineVisualPhase(clock, time, false, false);
      return;
    }
    const object = objectRef.current;
    const roster = useProductionStore.getState().machines;
    if (enableMachineDetail && roster !== dialRosterRef.current) {
      writeDecalDialReadings(MACHINE_DECAL_GEOMETRY, decals, roster);
      dialRosterRef.current = roster;
    }
    const machinePhase = (machine: MachineData): number | null => {
      let clock = visualClocks.current.get(machine.id);
      if (!clock) {
        clock = { sampleTime: time, phaseTime: null };
        visualClocks.current.set(machine.id, clock);
      }
      return sampleMachineVisualPhase(
        clock,
        time,
        getMachineOperationalState(machine.status, flowState.machineBuffers.get(machine.id)) ===
          'operating' && !reducedMotion
      );
    };

    const millPhases = millPhasesRef.current;
    millPhases.length = subsets.mills.length;
    const sifterPhases = sifterPhasesRef.current;
    sifterPhases.length = subsets.sifters.length;
    const packerPhases = packerPhasesRef.current;
    packerPhases.length = subsets.packers.length;

    // The plant clock can be held or advance more slowly than display
    // frames. Only resubmit the animated buffers when a pose changes.
    const manualGate = useProcessInspectionStore.getState().modelProgress !== null;
    let dirty = matrixResetRef.current || manualGateRef.current !== manualGate;
    manualGateRef.current = manualGate;
    const offsets = millOffsetsRef.current;
    const jolts = joltsRef.current; // B5: a troubled casing's shake, all 0 with it off
    for (let i = 0; i < subsets.mills.length; i += 1) {
      const phase = machinePhase(subsets.mills[i]);
      const jolt = machineSway(subsets.mills[i].id).joltY;
      if (jolts[i] !== jolt) {
        offsets[i] = (offsets[i] ?? 0) - (jolts[i] ?? 0) + jolt;
        jolts[i] = jolt;
        dirty = true;
      }
      // Stopped machines retain the last operating amplitude as well as
      // phase while their live load and vibration readings decay.
      if (millPhases[i] === phase && !matrixResetRef.current) continue;
      const id = subsets.mills[i].id;
      let metrics = subsets.mills[i].metrics;
      for (let j = 0; j < roster.length; j++) {
        if (roster[j].id === id) {
          metrics = roster[j].metrics;
          break;
        }
      }
      // Exaggerated casing travel, bounded by the authored 12 mm
      // envelope. Keep labels, guard and inspection model registered.
      const load = Number.isFinite(metrics.load)
        ? THREE.MathUtils.clamp(metrics.load / 100, 0, 1)
        : 0;
      const shake = Number.isFinite(metrics.vibration)
        ? THREE.MathUtils.clamp(metrics.vibration / 7, 0, 1)
        : 0;
      const working =
        phase === null ? 0 : Math.sin(phase * 28 + i) * (0.003 * load + 0.009 * shake);
      const offset = working + jolt;
      dirty ||= millPhases[i] !== phase || offsets[i] !== offset;
      offsets[i] = offset;
      millPhases[i] = phase;
    }
    for (let i = 0; i < subsets.sifters.length; i += 1) {
      const phase = machinePhase(subsets.sifters[i]);
      const jolt = machineSway(subsets.sifters[i].id).joltX;
      const slot = subsets.mills.length + i;
      dirty ||= sifterPhases[i] !== phase || (jolts[slot] ?? 0) !== jolt;
      jolts[slot] = jolt;
      sifterPhases[i] = phase;
    }
    for (let i = 0; i < subsets.packers.length; i += 1) {
      const phase = machinePhase(subsets.packers[i]);
      dirty ||= packerPhases[i] !== phase;
      packerPhases[i] = phase;
    }

    if (dirty) {
      for (let index = 0; index < subsets.mills.length; index += 1) {
        const machine = subsets.mills[index];
        const x = machine.position[0];
        const y = machine.position[1];
        const z = machine.position[2];
        const phase = millPhases[index];
        const vibration = offsets[index];
        machineSway(machine.id).y = vibration;
        if (machine.id === inspectionId) {
          inspectionPose.current.phase = phase;
          inspectionPose.current.offset[0] = 0;
          inspectionPose.current.offset[1] = vibration;
          inspectionPose.current.offset[2] = 0;
        }
        // Installed about the vibrating anchor, so the shake keeps its real amplitude.
        _animOrigin[0] = x;
        _animOrigin[1] = y + vibration;
        _animOrigin[2] = z;
        _animFrame.scale = getMachineAssemblyScale(machine);
        if (MILL_BANKS_ON) {
          writeMillBankPose(
            millStandRef.current,
            null, // the belt wheels turn with the drawn clock, in `MillBankFixtures`
            index,
            machine,
            vibration,
            0
          );
          // The screen and the load dial sit on the bank's still frame.
          _animOrigin[1] = y;
        }
        const placard = MILL_BANKS_ON ? 0 : vibration;

        _animPos[0] = x;
        _animPos[1] = y + 2.7 + vibration;
        _animPos[2] = z;
        setInstanceMatrix(
          millBodyRef.current,
          index,
          object,
          _animPos,
          MILL_BODY_SCALE,
          undefined,
          _animFrame
        );
        _animPos[1] = y + vibration;
        setInstanceMatrix(
          millGuardRef.current,
          index,
          object,
          _animPos,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        setInstanceMatrix(
          millRecessRef.current,
          index,
          object,
          _animPos,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        setInstanceMatrix(
          millHardwareRef.current,
          index,
          object,
          _animPos,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        setInstanceMatrix(
          millConceptTrimRef.current,
          index,
          object,
          _animPos,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        if (enableMachineDetail) {
          const machineDecals = millLoadDecalsByMachine.get(machine.id);
          if (machineDecals) {
            for (let d = 0; d < machineDecals.length; d += 1) {
              const { decal, index: decalIndex } = machineDecals[d];
              _animPos[0] = decal.position[0];
              _animPos[1] = decal.position[1] + placard;
              _animPos[2] = decal.position[2];
              _animScale[0] = decal.size[0];
              _animScale[1] = decal.size[1];
              _animScale[2] = 1;
              _animRot[0] = 0;
              _animRot[1] = decal.rotationY ?? 0;
              _animRot[2] = 0;
              setInstanceMatrix(
                decalRef.current,
                decalIndex,
                object,
                _animPos,
                _animScale,
                _animRot
              );
            }
          }
        }
        _animPos[0] = x;
        _animPos[1] = y + placard + MILL_CONTROL_FACE.position[1];
        _animPos[2] = z + MILL_CONTROL_FACE.position[2];
        setInstanceMatrix(
          millScreenRef.current,
          index,
          object,
          _animPos,
          MILL_SCREEN_SCALE,
          MILL_SCREEN_ROT,
          _animFrame
        );
        _animPos[0] = x + MILL_LOUVRE_FACE_X;
        _animPos[2] = z - 0.5;
        for (let ventIndex = 0; ventIndex < 4; ventIndex += 1) {
          _animPos[1] = y + vibration + 2.25 + ventIndex * 0.38;
          setInstanceMatrix(
            millVentRef.current,
            index * 4 + ventIndex,
            object,
            _animPos,
            MILL_VENT_SCALE,
            undefined,
            _animFrame
          );
        }
        _animPos[0] = x;
        _animPos[2] = z + 2.05;
        _animRot[1] = 0;
        _animRot[2] = Math.PI / 2;
        for (let rollerIndex = 0; rollerIndex < 2; rollerIndex += 1) {
          _animPos[1] = y + 2.25 + rollerIndex * 1.1;
          _animRot[0] = millRollerSpin(phase ?? 0, rollerIndex);
          setInstanceMatrix(
            millRollerRef.current,
            index * 2 + rollerIndex,
            object,
            _animPos,
            MILL_ROLLER_SCALE,
            _animRot,
            _animFrame
          );
        }
      }

      for (let index = 0; index < subsets.sifters.length; index += 1) {
        const machine = subsets.sifters[index];
        const x = machine.position[0];
        const y = machine.position[1];
        const z = machine.position[2];
        const phase = sifterPhases[index];
        const sway = machineSway(machine.id);
        const offsetX =
          (phase === null ? 0 : Math.sin(phase * 10 + index * 1.7) * 0.055) + sway.joltX;
        const offsetZ =
          (phase === null ? 0 : Math.cos(phase * 10 + index * 1.7) * 0.055) + sway.joltZ;
        sway.x = offsetX;
        sway.z = offsetZ;
        if (machine.id === inspectionId) {
          inspectionPose.current.phase = phase;
          inspectionPose.current.offset[0] = offsetX;
          inspectionPose.current.offset[1] = 0;
          inspectionPose.current.offset[2] = offsetZ;
        }
        // Installed about the orbiting anchor, so the gyration keeps its real radius.
        _animOrigin[0] = x + offsetX;
        _animOrigin[1] = y;
        _animOrigin[2] = z + offsetZ;
        _animFrame.scale = getMachineAssemblyScale(machine);
        writeSifterSockInstance(
          sifterSockRef.current,
          index,
          object,
          machine,
          offsetX,
          offsetZ,
          _animFrame.scale
        );
        writeSifterHangers(
          sifterBracketRef.current,
          sifterSuspensionRef.current,
          index,
          object,
          machine,
          offsetX,
          offsetZ
        );
        // The drum, lid, clamps and signal tower belong to the orbiting
        // assembly. Only the overhead duct, gantry and cane heads stand still.
        writeMachineLamp(
          beaconRef.current,
          beaconBaseRef.current,
          subsets.silos.length + subsets.mills.length + index,
          object,
          machine.type,
          _animOrigin,
          _animFrame.scale
        );
        setInstanceMatrix(
          sifterConceptTrimRef.current,
          index,
          object,
          _animOrigin,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        _animPos[0] = _animOrigin[0] + 3.68;
        _animPos[1] = y + 2.2;
        _animPos[2] = _animOrigin[2];
        setInstanceMatrix(
          sifterDriveRef.current,
          index,
          object,
          _animPos,
          SIFTER_DRIVE_SCALE,
          DRIVE_ROT,
          _animFrame
        );
        _animPos[0] = x + offsetX;
        _animPos[1] = y + SIFTER_LAYOUT.capCentreY;
        setInstanceMatrix(
          sifterCapRef.current,
          index,
          object,
          _animPos,
          SIFTER_CAP_SCALE,
          undefined,
          _animFrame
        );
        _animPos[1] = y + SIFTER_LAYOUT.bodyCentreY;
        _animPos[2] = z + offsetZ;
        setInstanceMatrix(
          sifterBodyRef.current,
          index,
          object,
          _animPos,
          SIFTER_BODY_SCALE,
          undefined,
          _animFrame
        );
        _animPos[1] = y;
        setInstanceMatrix(
          sifterHardwareRef.current,
          index,
          object,
          _animPos,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        setInstanceMatrix(
          sifterClampRef.current,
          index,
          object,
          _animPos,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        setInstanceMatrix(
          sifterAccentRef.current,
          index,
          object,
          _animPos,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        setInstanceMatrix(
          sifterServicePanelRef.current,
          index,
          object,
          _animPos,
          UNIT_SCALE,
          undefined,
          _animFrame
        );
        _animPos[1] = y + 2.2;
        _animPos[2] = z + offsetZ + 3.145;
        setInstanceMatrix(
          sifterScreenRef.current,
          index,
          object,
          _animPos,
          SIFTER_SCREEN_SCALE,
          undefined,
          _animFrame
        );
        if (enableMachineDetail) {
          // The placards travel with their own casing, using the existing atlas batch.
          // Working if orbiting sifters keep the screen and labels seated at every phase.
          const machineDecals = sifterDecalsByMachine.get(machine.id);
          if (machineDecals) {
            for (let d = 0; d < machineDecals.length; d += 1) {
              const { decal, index: decalIndex } = machineDecals[d];
              _animPos[0] = decal.position[0] + offsetX;
              _animPos[1] = decal.position[1];
              _animPos[2] = decal.position[2] + offsetZ;
              _animScale[0] = decal.size[0];
              _animScale[1] = decal.size[1];
              _animScale[2] = 1;
              _animRot[0] = 0;
              _animRot[1] = decal.rotationY ?? 0;
              _animRot[2] = 0;
              setInstanceMatrix(
                decalRef.current,
                decalIndex,
                object,
                _animPos,
                _animScale,
                _animRot
              );
            }
          }
        }
        _animPos[0] = x + offsetX;
        _animPos[2] = z + offsetZ;
        for (let tray = 0; tray < SIFTER_LAYOUT.trayCount; tray += 1) {
          _animPos[1] = y + 0.62 + tray * SIFTER_LAYOUT.trayPitch;
          setInstanceMatrix(
            sifterTrayRef.current,
            index * SIFTER_LAYOUT.trayCount + tray,
            object,
            _animPos,
            SIFTER_TRAY_SCALE,
            undefined,
            _animFrame
          );
        }
      }

      for (let index = 0; index < subsets.packers.length; index += 1) {
        const machine = subsets.packers[index];
        const phase = packerPhases[index];
        const inspecting = machine.id === inspectionId;
        const stroke = packingStroke(phase, index);
        // The hand-driven gate has its own stroke. Seat this head only;
        // other stations and the plant clock continue uninterrupted.
        // B1: a full sack waits still at the hand spout; the line's own go out at the back.
        const cycle =
          (inspecting && manualGate) || (PALLET_LINE && !inspecting) ? 0 : Math.max(0, stroke);
        if (inspecting) {
          inspectionPose.current.phase = phase;
          inspectionPose.current.cycle = Math.max(0, -stroke);
          inspectionPose.current.offset.fill(0);
        }
        setInstanceMatrix(
          packerHeadRef.current,
          index,
          object,
          getPackerHeadPosition(machine.position, cycle, PACKER_STATION_SHIFT_Z),
          UNIT_SCALE
        );
        setInstanceMatrix(
          bagRef.current,
          index,
          object,
          HAND_PACKERS && !inspecting
            ? handSackPosition(machine.position)
            : getPackerSackPosition(machine.position, cycle, PACKER_STATION_SHIFT_Z),
          HAND_PACKERS && !inspecting ? HAND_SACK_SIZE : PACKER_SACK_LAYOUT.scale
        );
        bagPrintRef.current?.setMatrixAt(index, object.matrix);
      }

      for (let i = 0; i < animatedMeshRefs.length; i += 1) {
        finishMatrixUpdate(animatedMeshRefs[i].current);
      }
      matrixResetRef.current = false;
    }

    if (inspected) {
      const buffer = flowState.machineBuffers.get(inspected.id);
      inspectionPose.current.state = getMachineOperationalState(inspected.status, buffer);
      let inspectedKg = 0;
      if (buffer) {
        for (let i = 0; i < buffer.outputBuffer.length; i++) {
          inspectedKg += buffer.outputBuffer[i].amount;
        }
      }
      inspectionPose.current.fill = THREE.MathUtils.clamp(
        inspectedKg / Math.max(1, buffer?.outputCapacity ?? 50000),
        0,
        1
      );
      if (inspected.type === MachineType.SILO) {
        inspectionPose.current.phase = null;
        inspectionPose.current.offset.fill(0);
      }
    }
    flowVisualFrameRef.current += 1;
    if (flowVisualFrameRef.current % 12 === 0) {
      const silos = subsets.silos;
      for (let index = 0; index < silos.length; index++) {
        const machine = silos[index];
        const buffer = flowState.machineBuffers.get(machine.id);
        let storedKg = 0;
        if (buffer) {
          for (let j = 0; j < buffer.outputBuffer.length; j++) {
            storedKg += buffer.outputBuffer[j].amount;
          }
        }
        const fill = THREE.MathUtils.clamp(
          storedKg / Math.max(1, buffer?.outputCapacity ?? 50000),
          0.02,
          1
        );
        writeSiloFillInstance(siloFillRef.current, index, object, machine, fill);
      }
      finishMatrixUpdate(siloFillRef.current);

      for (let index = 0; index < allMachines.length; index++) {
        const machine = allMachines[index];
        const buffer = flowState.machineBuffers.get(machine.id);
        const operationalState = getMachineOperationalState(machine.status, buffer);
        const colour =
          operationalState === 'blocked'
            ? BLOCKED_COLOUR
            : operationalState === 'starved'
              ? STARVED_COLOUR
              : STATUS_COLOUR.set(getMachineStatusColor(machine.status));
        beaconRef.current?.setColorAt(index, colour);
      }
      if (beaconRef.current?.instanceColor) {
        beaconRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, -1);

  const troubleSigns = (
    <MachineTrouble
      machines={allMachines}
      seats={beaconBaseRef}
      mills={millScreenRef}
      sifters={sifterScreenRef}
      packers={packerScreenRef}
      inspectionId={inspectionId}
    />
  );
  return (
    <group name="compact-machines" dispose={null}>
      {hallReflections && <HallReflectionProbes />}
      {!inspected && (
        <MachineInstrument
          machines={subsets}
          mills={millScreenRef}
          sifters={sifterScreenRef}
          packers={packerScreenRef}
        />
      )}
      {trouble &&
        (STACK_LAMPS_LIT ? (
          <StackLampLight machines={allMachines.length}>{troubleSigns}</StackLampLight>
        ) : (
          troubleSigns
        ))}
      {allMachines.map((machine) => (
        <InspectionSubject key={machine.id} machine={machine} />
      ))}
      {inspected && (
        <MachineInspectionInterior
          key={inspected.id}
          machine={inspected}
          pose={inspectionPose}
          onSelect={onSelect}
        />
      )}
      <InteractiveInstances
        meshRef={siloBodyRef}
        geometry={SILO_SHELL}
        generatedAsset="machineSiloUnit"
        raycast={raycastSiloShell}
        material={MATERIALS.silo}
        count={subsets.silos.length}
        machines={subsets.silos}
        onSelect={onSelect}
      />
      <instancedMesh
        ref={siloRoofRef}
        args={[SILO_ROOF, MATERIALS.siloRoof, subsets.silos.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={siloLegRef}
        args={[
          SILO_POST,
          SILO_POST === UNIT_BOX ? MATERIALS.siloLeg : MATERIALS.hardware,
          subsets.silos.length * 4,
        ]}
        castShadow
        receiveShadow
      />
      {/* Grain column, entirely enclosed by the drum: neither casts nor receives. */}
      <instancedMesh ref={siloFillRef} args={[SILO_BODY, MATERIALS.grain, subsets.silos.length]} />
      <InteractiveInstances
        meshRef={siloOutletRef}
        geometry={SILO_OUTLET}
        material={MATERIALS.siloSkirt}
        count={subsets.silos.length}
        machines={subsets.silos}
        onSelect={onSelect}
      />
      {/*
        Stiffener rings stand 8 cm proud of the shadow-casting 12 m silo drum;
        keeping them shadow-free avoids a redundant shadow-pass draw.
      */}
      <instancedMesh
        ref={siloRingRef}
        args={[SILO_RING, MATERIALS.siloRing, subsets.silos.length * 3]}
        receiveShadow
      />
      {/* The wall ladder as it was; `PlantAnatomy` draws it in the bin's frame
          while `mchSiloLadder` is on (`createSiloLadderGeometry`). */}
      <group ref={siloLadderLegacyRef} visible={!(visualTerm('mchSiloLadder').value > 0)}>
        <instancedMesh
          ref={siloLadderRailRef}
          args={[UNIT_BOX, MATERIALS.hardware, subsets.silos.length * 2]}
          receiveShadow
        />
        <instancedMesh
          ref={siloLadderRungRef}
          args={[UNIT_BOX, MATERIALS.hardware, subsets.silos.length * SILO_ACCESS_LAYOUT.rungCount]}
          receiveShadow
        />
      </group>
      <instancedMesh
        ref={siloHatchRef}
        args={[SILO_HATCH, SILO_HATCH_METAL, subsets.silos.length]}
        receiveShadow
      />

      {enableMachineGuard && (
        <instancedMesh
          name="silo-ironwork"
          ref={siloFrameRef}
          args={[SILO_IRONWORK, SILO_ENAMEL, subsets.silos.length]}
          receiveShadow
        />
      )}
      {enableMachineFinish && (
        <>
          <instancedMesh
            name="silo-sheet-joints-and-anchors"
            ref={siloHardwareRef}
            args={[SILO_ANCHOR_SHOES, MATERIALS.hardware, subsets.silos.length]}
            receiveShadow
          />
          <instancedMesh
            name="silo-base-anchor-collar"
            ref={siloBaseAnchorRef}
            args={[SILO_BASE_ANCHORS, MATERIALS.hardware, subsets.silos.length]}
            receiveShadow
          />
          <PlantAnatomy
            silos={subsets.silos}
            mills={MILL_BANKS_ON ? NO_MACHINES : subsets.mills}
            inspectionId={inspectionId}
          />
        </>
      )}

      {MILL_BANK_PARTS ? (
        <>
          <InteractiveInstances
            meshRef={millStandRef}
            geometry={MILL_BANK_PARTS.stand}
            raycast={raycastMillStand}
            material={LIVERY}
            count={standOwners.length}
            machines={standOwners}
            onSelect={onSelect}
          />
          <MillBankFixtures
            mills={subsets.mills}
            standRef={millStandRef}
            wheelRef={millWheelRef}
            inspectionId={inspectionId}
          />
          <instancedMesh
            ref={millScreenRef}
            args={[SCREEN_PLATE, MATERIALS.screen, subsets.mills.length]}
          />
          {bins && (
            <instancedMesh
              ref={millHopperRef}
              args={[TWIN_BINS, MATERIALS.mill, subsets.mills.length]}
              castShadow
              receiveShadow
            />
          )}
        </>
      ) : (
        // ART B11: goes when B11 is on for good
        <>
          <InteractiveInstances
            meshRef={millBodyRef}
            geometry={MILL_BODY}
            generatedAsset={PRESSED_TILES ? 'machineMillUnit' : undefined}
            raycast={raycastMachineHousing}
            material={MATERIALS.mill}
            count={subsets.mills.length}
            machines={subsets.mills}
            onSelect={onSelect}
          />
          <instancedMesh
            ref={millHopperRef}
            geometry={bins ? TWIN_BINS : MILL_FEEDER}
            args={[MILL_FEEDER, MATERIALS.mill, subsets.mills.length]}
            castShadow
            receiveShadow
          />
          {enableMachineGuard && (
            <instancedMesh
              name="mill-cast-guards"
              ref={millGuardRef}
              args={[MACHINE_FINISH_GEOMETRY.millGuard, MATERIALS.millGuard, subsets.mills.length]}
              castShadow
              receiveShadow
            />
          )}
          {enableMachineFinish && (
            <>
              <instancedMesh
                name="mill-machined-fittings"
                ref={millHardwareRef}
                args={[
                  MACHINE_FINISH_GEOMETRY.millHardware,
                  MATERIALS.hardware,
                  subsets.mills.length,
                ]}
                receiveShadow
              />
              <instancedMesh
                name="mill-concept-chrome-trim"
                ref={millConceptTrimRef}
                args={[MILL_FITTINGS, LIVERY, subsets.mills.length]}
                receiveShadow
              />
            </>
          )}
          <instancedMesh
            ref={millRollerRef}
            args={[ROLLER, MATERIALS.roller, subsets.mills.length * 2]}
            receiveShadow
          />
          <instancedMesh
            ref={millBaseRef}
            args={[THIN_PLATE, MATERIALS.millTrim, subsets.mills.length]}
            receiveShadow
          />
          <instancedMesh
            name="mill-plinth-hazard-plates"
            ref={millPlinthHazardRef}
            args={[MILL_PLINTH_HAZARD_GEOMETRY, MATERIALS.packerGuardPost, subsets.mills.length]}
            receiveShadow
          />
          <instancedMesh
            ref={millRecessRef}
            args={[MACHINE_FINISH_GEOMETRY.millRecess, MATERIALS.recess, subsets.mills.length]}
            receiveShadow
          />
          <instancedMesh
            ref={millPanelRef}
            args={[THIN_PLATE, MATERIALS.millPanel, subsets.mills.length]}
            receiveShadow
          />
          <instancedMesh
            ref={millMotorRef}
            args={[ROLLER, MATERIALS.motor, subsets.mills.length]}
            castShadow
            receiveShadow
          />
          <instancedMesh
            ref={millFanRef}
            args={[FAN_GRILLE, MATERIALS.hardware, subsets.mills.length]}
            receiveShadow
          />
          {/* Emissive HMI: excluded from both shadow roles by design. */}
          <instancedMesh
            ref={millScreenRef}
            args={[SCREEN_PLATE, MATERIALS.screen, subsets.mills.length]}
          />
          <instancedMesh
            ref={millVentRef}
            args={[UNIT_BOX, MATERIALS.recess, subsets.mills.length * 4]}
            receiveShadow
          />
          <instancedMesh
            ref={millAccentRef}
            args={[THIN_PLATE, MATERIALS.millAccent, subsets.mills.length]}
            receiveShadow
          />
        </>
      )}

      <InteractiveInstances
        meshRef={sifterBodyRef}
        geometry={SIFTER_BODY}
        generatedAsset={PRESSED_TILES ? 'machineSifterUnit' : undefined}
        raycast={raycastMachineHousing}
        material={MATERIALS.sifter}
        count={subsets.sifters.length}
        machines={subsets.sifters}
        onSelect={onSelect}
      />
      <instancedMesh
        ref={sifterTrayRef}
        geometry={retrofit ? SPLIT_SIEVE : UNIT_BOX}
        args={[UNIT_BOX, MATERIALS.sifterTray, subsets.sifters.length * SIFTER_LAYOUT.trayCount]}
        receiveShadow
      />
      {enableMachineFinish && (
        <>
          <instancedMesh
            name="plansifter-frame-clamps"
            ref={sifterHardwareRef}
            args={[MACHINE_FINISH_GEOMETRY.sifterHardware, MATERIALS.motor, subsets.sifters.length]}
            receiveShadow
          />
          <instancedMesh
            name="plansifter-stack-clamps"
            ref={sifterClampRef}
            args={[SIFTER_CLAMP_GEOMETRY, MATERIALS.packerGuardPost, subsets.sifters.length]}
            receiveShadow
          />
          <instancedMesh
            name="plansifter-concept-flange-trim"
            ref={sifterConceptTrimRef}
            args={[SIFTER_FITTINGS, LIVERY, subsets.sifters.length]}
            receiveShadow
          />
        </>
      )}
      {lowParts && (
        <instancedMesh
          name="plansifter-parts-low"
          ref={sifterConceptTrimRef}
          args={[lowSifterParts(), LIVERY, subsets.sifters.length]}
        />
      )}
      <instancedMesh
        name="plansifter-suspension-gantries"
        ref={sifterGantryRef}
        args={[
          HANG?.gantry ?? UNIT_BOX,
          HANG ? LIVERY : MATERIALS.siloLeg,
          subsets.sifters.length * (HANG ? 1 : SIFTER_SUSPENSION.gantry.length),
        ]}
        castShadow
        receiveShadow
        {...(HANG && { onBeforeShadow: castBigPieces, onAfterShadow: drawAll })}
      />
      <instancedMesh
        name="plansifter-cane-brackets"
        ref={sifterBracketRef}
        args={[
          HANG?.lug ?? UNIT_BOX,
          HANG ? LIVERY : MATERIALS.siloLeg,
          subsets.sifters.length * SIFTER_SUSPENSION.brackets.length,
        ]}
        receiveShadow
      />
      <instancedMesh
        name="plansifter-outlet-socks"
        ref={sifterSockRef}
        args={[INLET, MATERIALS.bag, subsets.sifters.length]}
        receiveShadow
      />
      {/*
        The lid is the second promoted caster: it sits 0.19 m above the sifter
        body and is the only part of the sifter that can shade the stack below
        it. +1 shadow-pass draw.
      */}
      <instancedMesh
        ref={sifterCapRef}
        args={[THIN_PLATE, MATERIALS.sifterTray, subsets.sifters.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={sifterInletRef}
        args={[SIFTER_INLET, MATERIALS.millTrim, subsets.sifters.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={sifterDriveRef}
        args={[ROLLER, MATERIALS.motor, subsets.sifters.length]}
        receiveShadow
      />
      <instancedMesh
        ref={sifterSuspensionRef}
        args={[
          HANG?.canes ?? INLET,
          HANG ? LIVERY : MATERIALS.hardware,
          subsets.sifters.length * SIFTER_SUSPENSION.canes.length,
        ]}
        receiveShadow
      />
      <instancedMesh
        ref={sifterScreenRef}
        args={[SCREEN_PLATE, MATERIALS.screen, subsets.sifters.length]}
      />
      <instancedMesh
        name="plansifter-access-recesses"
        ref={sifterServicePanelRef}
        args={[
          MACHINE_FINISH_GEOMETRY.sifterServiceRecess,
          MATERIALS.recess,
          subsets.sifters.length,
        ]}
        receiveShadow
      />
      <instancedMesh
        name="plansifter-service-fascia"
        ref={sifterAccentRef}
        args={[MACHINE_FINISH_GEOMETRY.sifterServiceFace, MATERIALS.sifter, subsets.sifters.length]}
        receiveShadow
      />

      {/* ART endHall: goes when endHall is on for good (cabinet, covers, fittings, recess) */}
      {!HAND_PACKERS && (
        <InteractiveInstances
          meshRef={packerBodyRef}
          geometry={PACKER_BODY}
          generatedAsset={PRESSED_TILES ? 'machinePackerUnit' : undefined}
          raycast={raycastMachineHousing}
          material={MATERIALS.packer}
          count={subsets.packers.length}
          machines={subsets.packers}
          onSelect={onSelect}
        />
      )}
      {/* ART endHall: `PackerCounters` goes when endHall is on for good */}
      {PALLET_LINE && !inspected && !MACHINE_FIGURES && (
        <PackerCounters packers={subsets.packers} />
      )}
      {PALLET_LINE && !inspected && MACHINE_FIGURES && (
        <MachineFigures
          packers={subsets.packers}
          mills={subsets.mills}
          sifters={subsets.sifters}
          packerScreens={packerScreenRef}
          millScreens={millScreenRef}
          sifterScreens={sifterScreenRef}
        />
      )}
      {HAND_PACKERS && (
        <HandPackers packers={handPackers} inspectionId={inspectionId} onSelect={onSelect} />
      )}
      {ringPacker && (
        <RingPackerHousing
          machine={ringPacker}
          hidden={inspectionId === ringPacker.id}
          onSelect={onSelect}
        />
      )}
      {!HAND_PACKERS && enableMachineFinish && (
        <>
          <instancedMesh
            name="packer-service-covers"
            ref={packerCoversRef}
            args={[MACHINE_FINISH_GEOMETRY.packerCovers, MATERIALS.packer, subsets.packers.length]}
            receiveShadow
          />
          <instancedMesh
            name="packer-service-hardware"
            ref={packerHardwareRef}
            args={[
              MACHINE_FINISH_GEOMETRY.packerHardware,
              MATERIALS.hardware,
              subsets.packers.length,
            ]}
            receiveShadow
          />
          <instancedMesh
            name="packer-concept-hopper-trim"
            ref={packerConceptTrimRef}
            args={[PACKER_FITTINGS, LIVERY, subsets.packers.length]}
            receiveShadow
          />
        </>
      )}
      {!HAND_PACKERS && lowParts && (
        <instancedMesh
          name="packer-parts-low"
          ref={packerConceptTrimRef}
          args={[lowPackerParts(), LIVERY, subsets.packers.length]}
        />
      )}
      {/*
        The weigh hopper is stainless (`hardware`), as food-contact hoppers are;
        in the cabinet's dark trim it read as three black cones. Term
        `mchPackerHopper` swaps the old trim back on one page load.
      */}
      <instancedMesh
        ref={packerHopperRef}
        args={[HOPPER, MATERIALS.hardware, subsets.packers.length]}
        castShadow
        receiveShadow
      />
      {(!HAND_PACKERS || inspected?.type === MachineType.PACKER) && (
        <instancedMesh
          name="packer-filling-heads"
          ref={packerHeadRef}
          args={[
            FLOURY_FILL_HEAD ?? PACKER_FILL_HEAD_GEOMETRY,
            FLOURY_FILL_HEAD ? LIVERY : MATERIALS.packerTrim,
            subsets.packers.length,
          ]}
          receiveShadow
        />
      )}
      {/* With the pallet line (B1) the hand spouts stand idle, and the ring has its own dust. */}
      {FLOURY_FILL_HEAD && !PALLET_LINE && enableMachineFinish && (
        <FillingDust
          packers={subsets.packers}
          phases={packerPhasesRef}
          hidden={(id) => id === inspectionId}
        />
      )}
      {/* ART B2: the print mesh goes when B2 is on for good */}
      {!printedSacks && (
        <instancedMesh
          name="packer-millos-prints"
          ref={bagPrintRef}
          args={[PACKER_SACK_PRINT_GEOMETRY, bagPrintMaterial, subsets.packers.length]}
          receiveShadow
        />
      )}
      <instancedMesh
        name="packer-output-sacks"
        ref={bagRef}
        geometry={
          !printedSacks
            ? PACKER_SACK_GEOMETRY
            : HAND_PACKERS && inspected?.type !== MachineType.PACKER
              ? getHandSack(sackProduct)
              : getPackerPrintedSack(sackProduct)
        }
        material={printedSacks ? getMillSackMaterial() : MATERIALS.bag}
        args={[PACKER_SACK_GEOMETRY, MATERIALS.bag, subsets.packers.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={packerBaseRef}
        args={[THIN_PLATE, MATERIALS.packerTrim, subsets.packers.length]}
        receiveShadow
      />
      {!HAND_PACKERS && (
        <instancedMesh
          ref={packerPanelRef}
          args={[MACHINE_FINISH_GEOMETRY.packerRecess, MATERIALS.recess, subsets.packers.length]}
          receiveShadow
        />
      )}
      <instancedMesh
        ref={packerScreenRef}
        args={[SCREEN_PLATE, MATERIALS.screen, subsets.packers.length]}
      />
      {(!HAND_PACKERS || inspected?.type === MachineType.PACKER) && (
        <instancedMesh
          ref={packerGuideRef}
          args={[UNIT_BOX, MATERIALS.hardware, subsets.packers.length * 2]}
          receiveShadow
        />
      )}
      <instancedMesh
        ref={packerGuardRef}
        args={[PACKER_GUARD_POST_GEOMETRY, MATERIALS.packerGuardPost, subsets.packers.length * 2]}
        receiveShadow
      />
      <instancedMesh
        name="packer-control-cabinets"
        ref={packerControlCabinetRef}
        args={[PACKER_CONTROL_CABINET_GEOMETRY, MATERIALS.packerGuardPost, subsets.packers.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        name="packer-floor-mats"
        ref={packerFloorMatRef}
        args={[PACKER_FLOOR_MAT_GEOMETRY, MATERIALS.packerGuardPost, subsets.packers.length]}
        receiveShadow
      />
      <instancedMesh
        ref={packerAccentRef}
        args={[THIN_PLATE, MATERIALS.maintenancePlate, subsets.packers.length]}
        receiveShadow
      />

      {/*
        Placards for every machine class in ONE draw call: shared plane, shared
        material, per-instance atlas cell. Alpha-tested so they stay in the
        opaque pass; no shadow role, because a 3 mm quad casting a shadow onto
        the plate it is glued to is pure acne.
      */}
      {enableMachineDetail && decals.length > 0 && (
        <instancedMesh
          ref={decalRef}
          args={[MACHINE_DECAL_GEOMETRY, MACHINE_DECAL_MATERIAL, decals.length]}
          receiveShadow
        />
      )}

      <instancedMesh
        name="machine-beacon-bases"
        ref={beaconBaseRef}
        args={[INLET, MATERIALS.motor, allMachines.length]}
        geometry={trouble ? STACK_POLE : INLET}
        receiveShadow
      />
      {/* ART B5: goes when B5 is on for good (its lenses are drawn by MachineTrouble) */}
      {!trouble && (
        <instancedMesh
          name="machine-status-lenses"
          ref={beaconRef}
          args={[BEACON, MATERIALS.beacon, allMachines.length]}
        />
      )}
    </group>
  );
}

export function CompactMachinesContainer({
  initialMachines,
  onSelect,
}: {
  readonly initialMachines: MachineData[];
  readonly onSelect: (machine: MachineData) => void;
}) {
  // Metric telemetry changes every two seconds. The 3D branch only subscribes
  // to semantic status, preventing a full instanced-layout rebuild for numeric
  // SCADA updates.
  const statusKeys = useProductionStore(
    useShallow((state) => state.machines.map((machine) => `${machine.id}:${machine.status}`))
  );
  const machines = useMemo(() => {
    if (statusKeys.length === 0) return initialMachines;
    const statuses = new Map(
      statusKeys.map((key) => {
        const separator = key.lastIndexOf(':');
        return [key.slice(0, separator), key.slice(separator + 1)] as const;
      })
    );
    return initialMachines.map((machine) => {
      const status = statuses.get(machine.id) as MachineData['status'] | undefined;
      return status && status !== machine.status ? { ...machine, status } : machine;
    });
  }, [initialMachines, statusKeys]);
  const selectCurrentMachine = useCallback(
    (machine: MachineData) => {
      onSelect(
        useProductionStore.getState().machines.find(({ id }) => id === machine.id) ?? machine
      );
    },
    [onSelect]
  );

  return (
    <>
      <MachineContactShadows machines={initialMachines} />
      <CompactMachineSet machines={machines} onSelect={selectCurrentMachine} />
    </>
  );
}
