import { PalletStaging } from './truckbay/PalletStaging';
import {
  SHIPPING_TASK_LIGHT,
  SHIPPING_TASK_ORIENTATION,
  SHIPPING_TASK_GAIN,
  SHIPPING_TASK_HEAD_LOCAL,
  SHIPPING_TASK_BRACKET_LOCAL,
  SHIPPING_TASK_BRACKET_LENGTH,
  SHIPPING_TASK_BRACKET_ORIENTATION,
} from './truckbay/stagingTaskLighting';
import { DockYardDressing } from './truckbay/DockYardDressing';
import {
  PARKED_TRAILER_HALF,
  TRAILER_DROP_YARD,
  SHIPPING_STAGING_LETTERING,
  TRUCK_STAGING_LETTERING,
  YARD_LABEL_GATE,
  yardLabelDistance,
} from './truckbay/dockYardDressingLayout';
import { YardWearMarks } from './truckbay/YardWearMarks';
import { YardGround } from './truckbay/YardGround';
import { GroundFine } from './truckbay/GroundFine';
import { SECTIONAL_LEAF_MATERIAL, buildSectionalDoorGeometry } from './truckbay/sectionalDoor';
import {
  paintLineMask,
  paintLineQuad,
  THIN_PAINT_LIMIT,
  wornPaintLineMask,
  wornPaintPlane,
} from './truckbay/paintLine';
import { GeneratedGeometrySurface } from './models/GeneratedGeometrySurface';
import { GeneratedBoundary, GeneratedModel } from './models/GeneratedModel';
import { applyVillageWindows } from './models/GeneratedOfficeModel';
import React, { useRef, useEffect, useId, useLayoutEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { SceneText } from './shared/SceneText';
import * as THREE from 'three';
import { audioManager } from '../utils/audioManager';
import { applyWorldSurface } from '../utils/worldSurface';
import { shouldRunThisFrame } from '../utils/frameThrottle';
import { useAudioInitialized } from '../hooks/useAudioState';
import { useProductionStore } from '../stores/productionStore';
import { selectSafetyHoldActive, useGameSimulationStore } from '../stores/gameSimulationStore';
import { useGraphicsStore } from '../stores/graphicsStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useTruckScheduleStore, type TruckLifecyclePhase } from '../stores/truckScheduleStore';
import {
  EXTERIOR_LAYERS,
  FLOOR_LAYERS,
  POLYGON_OFFSET,
  RENDER_ORDER,
  SURFACE_LAYERS,
} from '../constants/renderLayers';
import { SITE_LAYOUT } from '../constants/siteLayout';
import {
  OptimizedTrafficConeInstances,
  OptimizedBollardInstances,
  OptimizedSpeedBumpInstances,
  OptimizedStripeInstances,
} from './TruckBayInstances';
import {
  isTruckGateOpenPhase,
  type TruckAnimState,
  type TruckPhase,
} from './truckbay/useTruckPhysics';
import {
  createTruckController,
  getTruckControllerPose,
  interpolateTruckControllerState,
  stepTruckController,
  type TruckControllerState,
} from './truckbay/truckController';
import { manualForkliftInTruckPath } from '../simulation/vehicles/forkliftManualWorld';
import {
  busHoldsTruckArrival,
  busHoldsTruckDeparture,
  currentBusRoadUse,
} from '../simulation/vehicles/southRoadTraffic';
import { advanceTruckClock, TRUCK_CONTROLLER_STEP_SECONDS } from './truckbay/truckClock';
import { forkliftHoldingTruck, syncTruckForkliftHoldNotice } from './truckbay/truckForkliftHold';
import { useSafetyStore } from '../stores/safetyStore';
import {
  vehicleTelemetryRegistry,
  type VehicleTelemetrySnapshot,
} from '../simulation/vehicles/vehicleTelemetryRegistry';
import { positionRegistry } from '../utils/positionRegistry';
import {
  OptimizedTruckVisual,
  PARKED_TRAILER_KIT,
  ParkedTrailers,
  TRUCK_WHEEL_RADIUS,
  type ParkedTrailerPlacement,
} from './truckbay/OptimizedTruckBay';
import { getRuntimeMode } from '../runtime/runtimeMode';
import { artOn } from '../runtime/artSwitches';
import { signBackGeometry, WHEEL_CHOCK_SPOTS } from './truckbay/wheelChocks';
import { DistanceLod } from './performance/DistanceLod';
import { yardBlue } from '../utils/yardLivery';
import { useArtSwitch } from '../runtime/useArtSwitch';
import { MILL_LIVERY } from '../constants/millLivery';
import { BinLivery, GarageBody, MillSign, ScaleHutLivery } from './truckbay/MillSign';
import { DOCK_SIGN, DROP_YARD_SIGN, GARAGE_SIGN, HUB_SIGN } from './truckbay/millSignList';
import { DockRoofSign } from './truckbay/DockRoofSign';
import { DieselShelterRoof, KeypadPost, TyreCheck } from './truckbay/YardStations';
import { BALER_LABEL_AT, YardCompactor } from './truckbay/YardCompactor';
import { BALER_PAD_HEIGHT } from './truckbay/yardCompactorPad';
import { createHutGlass } from './truckbay/hutWindowCraft';
import { HUT_DOOR_PANE, HUT_HATCH_PANE } from './truckbay/hutFront';
import { DockFittings } from './truckbay/DockFittings';
import { YardShunt } from './truckbay/YardTractor';
import { MillTruckWash } from './truckbay/MillTruckWash';
import { WASH_SCALE_SHIFT_Z } from '../constants/truckWashLayout';
import { DOCK_MIRROR, WALL_STATUS_LAMPS, floodHeads, manifestAt } from './truckbay/dockIronwork';
import { DOCK_NOW, readDockMotion } from './truckbay/dockServiceMotion';
import { easeDockDoors } from './truckbay/dockDoorEye';
import { GrainIntake } from './truckbay/GrainIntake';
import { clearOfGrate } from './truckbay/grainIntakeParts';
import { GrainLorryFar } from './truckbay/GrainLorry';
import { GRAIN_INTAKE_NOW, showGrainIntake, shownVisit } from './truckbay/grainTipMotion';
import { DockPlate, DockShutter } from './truckbay/DockShutter';
import {
  drawnLorrySpeed,
  heardPhase,
  LORRY_NOW,
  manualForkliftBeforeDrawnLorry,
  seeLorry,
} from './truckbay/lorryNow';
import {
  registerReplayParticipant,
  isWorkplaceReplayRestoring,
} from '../simulation/workplaceReplayRuntime';
import { toSimulationMinutes } from '../simulation/simulationClock';
import { GOOD_SHIFT_ON, soundsTwoNotes, stepDockThanks } from '../simulation/goodShift/dockThanks';
import {
  APRON_CONCRETE_SURFACE,
  ROAD_TARMAC_SURFACE,
  YARD_LANE_STRIPES,
  YARD_TARMAC_SURFACE,
} from './truckbay/yardSurfaces';
import {
  DOCK_FACADE_BOARD,
  DOCK_FACADE_LINES,
  DOCK_FACADE_POSTS,
  DOCK_FACADE_TRIM,
  DOCK_FLOOD_HEADS,
  DOCK_FLOOD_POOLS,
  TIP_LAMPS,
  DOCK_FLOOR_MARKINGS,
  DOCK_GUIDE_LINES,
  DOCK_KEEP_CLEAR,
  DOCK_KEEP_CLEAR_OUTLINE,
  DOCK_LASER_PROJECTOR_U,
  DOCK_PLAIN_MARKINGS,
  DOCK_PAINT,
  DOCK_STOP_BAR,
  DOCK_BUMPER_BLOCKS,
  DOCK_LEVELER_LIP,
  DOCK_PLATFORM_SECTION,
  DOCK_SHELTER_GUIDE_STRIPE,
  DOCK_SHELTER_HEAD_PLEATS,
  DOCK_SHELTER_SIDE_PLEATS,
  DOCK_WEAR_BUMPER,
  dockPlatformDressingParts,
  spanOf,
  type DockMarking,
  type ShelterPart,
  YARD_MAST,
} from './truckbay/dockApronLayout';
import { WEST_MASTS } from './truckbay/frontMasts';
import { DOCK_DECK, DOCK_FORKLIFT_ID, dockForkliftHoldsTruck } from '../constants/dockLoading';
import { Garage } from './truckbay/garage/Garage';
import { maintenanceBayDressing, type BayPartKind } from './truckbay/maintenanceBayDressing';
import {
  EXTERIOR_LAMP_LENS_MATERIAL,
  ExteriorLampPool,
  ExteriorPointLight,
  ExteriorDownlight,
} from './exterior/ExteriorLighting';
import { countValleyLamps } from './exterior/ValleyLamps';
// Import animation system functions and TruckAnimationManager
import {
  TruckAnimationManager,
  registerAnimation,
  unregisterAnimation,
  registerParticleSystem,
  unregisterParticleSystem,
  updateParticleSystem,
  registerTruckComponents,
  unregisterTruckComponents,
} from './truckbay/animationSystem';
// ---------------------------------------------------------------------------
// YARD PAINT IS LIT
// ---------------------------------------------------------------------------
// Every bay stripe, lane guide, chevron, kerb mark, stop line and dock marking
// in this file was a `meshBasicMaterial`. Unlit paint does not darken through
// the day/night cycle, never takes the sun's shadow, and never sits in the same
// tonal range as the asphalt it is painted on.
//
// MEASURED, not reasoned: a `shipping` capture at `--time=22` shows the white
// dashed centre line, the yellow chevron pad and the kerb marks rendering at
// full daylight brightness against a scene that is otherwise deep blue-black.
// Painted tarmac glowing at midnight.
//
// `FactoryExterior.tsx` had already reached this conclusion for the site roads -
// see its ROAD PAINT block, which converted the same class of marking for the
// same reason. The fix simply never crossed into the truck yard. These are now
// `meshStandardMaterial` at roughness 0.85 (chalky, weathered thermoplastic),
// keeping each call site's own `polygonOffset` and `depthWrite` exactly as they
// were, because that pair is what holds the paint above the road and is
// governed by CLAUDE.md's exterior-ground layering rules, not by this change.
//
// WHAT STAYS UNLIT, and why it is not an inconsistency: a surface that
// represents EMITTED LIGHT is not paint. The headlight cones and the tunnel's
// pure-black void behind the bars are still `meshBasicMaterial`, as are the
// canal water plane and the vehicle shadow blobs in `FactoryExterior.tsx`.
// Shading a shadow or a light shaft is the opposite mistake.

// NOTE: ExhaustSmoke, WheelChock, FuelTank, AirTank, LandingGear, DEFTank,
// CBAntennaComponent, SunVisor, GrainCoLogo, FlourExpressLogo are defined
// locally in this file - do not import from TruckSmallParts/TruckLogos

// The yard, apron and road surfaces - and the depth stack that orders them -
// live in `truckbay/yardSurfaces.ts`.

// TRUCK_WHEEL_RADIUS is imported from OptimizedTruckBay, which owns the wheel
// geometry. A second local copy here is how the divisor and the mesh drift
// apart, and wheel slip is the classic tell that a vehicle is animated rather
// than driven.
// Physical facade lettering is lit and readable from its outward face only.
// Working if cutaway views never show mirrored text through the loading hall.
export const DOCK_FACADE_TEXT_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  roughness: 0.78,
  metalness: 0,
  side: THREE.FrontSide,
  transparent: true,
  depthWrite: false,
});

const DOCK_FACADE_BOARD_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#1f2a37',
  roughness: 0.62,
  metalness: 0.15,
});
const DOCK_FACADE_TRIM_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#8a949e',
  roughness: 0.45,
  metalness: 0.6,
});

/**
 * The dock's name board: painted steel carried on two posts off the door frame's head, with
 * a brushed edge trim behind it (`DOCK_FACADE_BOARD`). The lettering is lit
 * paint on its face, readable from outside only.
 */
const DockFacadeSign: React.FC<{
  dock: 'shipping' | 'receiving';
  title: string;
  subtitle: string;
  subtitleColor: string;
  /** Screwed to the dock wall (B14) instead of standing on the door frame. */
  onWall?: boolean;
  /** Lettered on the back as well, for the hall (A15dock). */
  lettersBehind?: boolean;
}> = ({ dock, title, subtitle, subtitleColor, onWall = false, lettersBehind = false }) => {
  const board = DOCK_FACADE_BOARD;
  const height = board.top - board.bottom;
  // ART D14: the board below goes, with its two materials' colours, when D14 is on for good.
  // The name stands on the truck canopy's edge, where the whole yard can read it.
  if (artOn('endYard') && artOn('D14') && onWall) return <DockRoofSign dock={dock} />;
  if (artOn('D14'))
    return (
      <group name={`dock-facade-sign-${dock}`} position={onWall ? DOCK_SIGN_TO_WALL : [0, 0, 0]}>
        <MillSign
          castShadow={false}
          sign={DOCK_SIGN[dock][lettersBehind ? 'both' : 'yard']}
          position={[0, board.bottom + height / 2, board.z]}
        />
      </group>
    );
  return (
    <group name={`dock-facade-sign-${dock}`} position={onWall ? DOCK_SIGN_TO_WALL : [0, 0, 0]}>
      <mesh
        position={[0, board.bottom + height / 2, board.z]}
        material={DOCK_FACADE_BOARD_MATERIAL}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[board.width, height, board.depth]} />
      </mesh>
      {/* Two posts off the door frame's head carry the board above the truck
          canopy's sight line (`DOCK_FACADE_POSTS`). */}
      {(onWall ? [] : DOCK_FACADE_POSTS.xs).map((x) => (
        <mesh
          key={x}
          position={[
            x,
            (DOCK_FACADE_POSTS.bottom + DOCK_FACADE_POSTS.top) / 2,
            DOCK_FACADE_POSTS.z,
          ]}
          material={DOCK_FACADE_TRIM_MATERIAL}
          castShadow
        >
          <boxGeometry
            args={[
              DOCK_FACADE_POSTS.width,
              DOCK_FACADE_POSTS.top - DOCK_FACADE_POSTS.bottom,
              DOCK_FACADE_POSTS.depth,
            ]}
          />
        </mesh>
      ))}
      {/* Edge trim: 4 cm proud of the board all round, inset 1 cm behind both
          of its faces (`DOCK_FACADE_TRIM`), so no face is coplanar. */}
      <mesh
        position={[0, board.bottom + height / 2, DOCK_FACADE_TRIM.z]}
        material={DOCK_FACADE_TRIM_MATERIAL}
      >
        <boxGeometry
          args={[DOCK_FACADE_TRIM.width, DOCK_FACADE_TRIM.height, DOCK_FACADE_TRIM.depth]}
        />
      </mesh>
      <Text
        name={`dock-facade-${dock}`}
        material={DOCK_FACADE_TEXT_MATERIAL}
        position={[0, DOCK_FACADE_LINES.title.y, DOCK_FACADE_LINES.z]}
        fontSize={DOCK_FACADE_LINES.title.fontSize}
        color="#ffffff"
        anchorX="center"
        anchorY="middle"
      >
        {title}
      </Text>
      <Text
        name={`dock-facade-${dock === 'shipping' ? 'outbound' : 'inbound'}`}
        material={DOCK_FACADE_TEXT_MATERIAL}
        position={[0, DOCK_FACADE_LINES.subtitle.y, DOCK_FACADE_LINES.z]}
        fontSize={DOCK_FACADE_LINES.subtitle.fontSize}
        color={subtitleColor}
        anchorX="center"
        anchorY="middle"
      >
        {subtitle}
      </Text>
      {lettersBehind &&
        (['title', 'subtitle'] as const).map((line) => (
          <Text
            key={line}
            material={DOCK_FACADE_TEXT_MATERIAL}
            position={[0, DOCK_FACADE_LINES[line].y, 2 * DOCK_FACADE_BOARD.z - DOCK_FACADE_LINES.z]}
            rotation={[0, Math.PI, 0]}
            fontSize={DOCK_FACADE_LINES[line].fontSize}
            color={line === 'title' ? '#ffffff' : subtitleColor}
            anchorX="center"
            anchorY="middle"
          >
            {line === 'title' ? title : subtitle}
          </Text>
        ))}
    </group>
  );
};

/** From the door frame's head to the yard face of the dock wall, under the canopy's edge (B14). */
const DOCK_SIGN_TO_WALL = [0, -1.15, 0.33] as const;

/** The words under each dock mirror, on the plate its fittings carry (A15dock). */
const DockMirrorLabels: React.FC = () => (
  <>
    {[-1, 1].map((side) => (
      <group
        key={side}
        position={[side * DOCK_MIRROR.headX, DOCK_MIRROR.y, DOCK_MIRROR.u]}
        rotation={[0, -side * DOCK_MIRROR.turn, 0]}
      >
        <Text
          position={[0, -DOCK_MIRROR.radius - 0.14, 0.009 + SURFACE_LAYERS.label]}
          fontSize={0.05}
          color="#1f2937"
          anchorX="center"
          anchorY="middle"
        >
          CHECK FOR FORKLIFTS
        </Text>
      </group>
    ))}
  </>
);

const SHIPPING_YARD_ORIGIN_Z = 50;
// Yard-space position of each guard shack's porch light: the shack's local
// [0, 3, 2] rotated by the shack's yaw (shipping shack at [45, 0, 60], yaw
// -PI/2; receiving shack at [-45, 0, -60], yaw +PI/2).
const GUARD_SHACK_LAMP_SHIPPING: [number, number, number] = [43, 3, 60];
const GUARD_SHACK_LAMP_RECEIVING: [number, number, number] = [-43, 3, -60];
// Yard lane stripes, hoisted so OptimizedStripeInstances' memo holds across
// TruckBay renders.
const laneStripes = (lane: {
  readonly x: number;
  readonly zs: readonly number[];
}): [number, number, number][] => lane.zs.map((z) => [lane.x, EXTERIOR_LAYERS.groundOverlay, z]);
const SHIPPING_EAST_LANE_STRIPES = laneStripes(YARD_LANE_STRIPES.shippingEast);
const SHIPPING_WEST_LANE_STRIPES = laneStripes(YARD_LANE_STRIPES.shippingWest);
const RECEIVING_WEST_LANE_STRIPES = laneStripes(YARD_LANE_STRIPES.receivingWest);
const RECEIVING_EAST_LANE_STRIPES = laneStripes(YARD_LANE_STRIPES.receivingEast);
const MAINTENANCE_GARAGE_POSITION = [...SITE_LAYOUT.serviceYard.maintenanceGarage.position] as [
  number,
  number,
  number,
];

/** Existing side panes gain shallow workshop depth without domestic curtains.
 * Working if both outer facades show rooms and the light/shadow budget stays unchanged.
 */
export const WORKSHOP_GLAZING = new THREE.MeshStandardMaterial({
  name: 'maintenance-workshop-glazing',
  color: '#4f8ca1',
  roughness: 0.2,
  metalness: 0.42,
});
applyVillageWindows(WORKSHOP_GLAZING, undefined, false, 'pane');
/** Art B10: the telemetry hut's two panes; their frames are in `FactoryExterior`'s craft. */
const HUT_GLASS = artOn('B10')
  ? createHutGlass(artOn('finYard') ? [HUT_DOOR_PANE, HUT_HATCH_PANE] : [])
  : null;
const MODELLED_BALER = artOn('B10');
const TRAILER_DROP_YARD_POSITION = [...SITE_LAYOUT.serviceYard.trailerDropYard.position] as [
  number,
  number,
  number,
];
/** Told to the lamp field: a tube's end over the telemetry hut's board (endYard). */
const HUB_BURNER = { lampBurner: 0.14 };
const FLEET_TELEMETRY_HUB_POSITION = [...SITE_LAYOUT.serviceYard.fleetTelemetryHub.position] as [
  number,
  number,
  number,
];

/**
 * DESIGNED LATHE PROFILES FOR THE YARD'S ROUND HARDWARE.
 *
 * Almost everything in this file is a box, so the handful of round parts carry
 * the whole "this is real equipment" read - and all three of them were the same
 * omission: a `CylinderGeometry` whose only shape information was two radii. A
 * truncated cone is what a part looks like when nobody drew it. It is not what a
 * roof vent, a weather cap or a pipe bollard looks like, and on the vent cap it
 * was actively wrong: `CylinderGeometry(0.55, 0.38, ...)` flares OUTWARD going
 * up, so the thing meant to shed rain off the stack was modelled as a bowl that
 * would collect it.
 *
 * Each profile below was drawn, previewed and revised in Blender
 * (`scripts/blender/machine_part_preview.py --spec
 * scripts/blender/specs/dock-vents-tanks.json`) at both a design distance and
 * the distance the camera actually gets, and the numbers here are transcribed
 * from the approved run rather than retyped from intent. Every one keeps the
 * EXACT unit envelope of the cylinder it replaces - nominal max radius and y
 * range, bit-identical - because these parts sit against neighbours placed by
 * hand-tuned offsets.
 *
 * ONE CAVEAT ON "ENVELOPE", stated because the harness prints it. Both vent
 * profiles run 16 radial segments where the cylinders they replace ran 10, so
 * the harness reports 26.92 mm (cap) / 20.56 mm (stack) of half-extent growth
 * on one lateral axis. That is the 16-gon putting a vertex where the 10-gon
 * left a flat: the faceted hull growing out toward the nominal circle, not the
 * part growing. Nothing sits beside the vent on that roof, so it changes no
 * clearance. The bollard kept 12 segments and drifts 0.00 mm on every axis.
 *
 * COST. All three were inline `<cylinderGeometry>` elements, so every mesh
 * allocated its own buffer - four separate geometries for the four bollards
 * alone. Hoisting them to module scope makes each a single shared
 * `BufferGeometry`, which is the win these three actually get.
 *
 * It is NOT a one-off GPU cost, and the difference matters for the bollards.
 * `MillScene` wraps this whole file in `<StaticMeshBatch name="authored-truck-
 * yard">`, whose merge pass runs before its instance pass and whose threshold
 * is `MINIMUM_MERGE_MESHES = 4`. Four bollards, one geometry, one material,
 * one 80 m cell - they hit that threshold exactly, so they go down the MERGE
 * path, and `createMergedGeometry` calls `toNonIndexed()`: 1224 vertices baked
 * per bollard, 4896 for the pad, against 576 for the four cylinders. Four
 * kilo-verts is nothing next to the yard's trucks and docks, and the pad is a
 * walk-past object that earns its silhouette - but the profile is paid four
 * times, not once, and anyone adding a fifth bollard or a denser profile here
 * should know that before doing it.
 *
 * None of these meshes carries a pointer handler - there are none anywhere in
 * this file - so none needs the picking proxy that `SILO_SHELL` needs in
 * CompactMachines.tsx.
 */

/**
 * Roof vent stack on the maintenance garage.
 *
 * Rendered 1.2 m tall and 0.84 m across, standing on the garage ridge at
 * y = 6.45 where its only backdrop is sky. The `CylinderGeometry(0.34, 0.42,
 * 1.2, 10)` it replaces had the silhouette of a lampshade: a smooth taper that
 * said nothing about how the stack meets the roof or what happens at the top.
 *
 * Four features replace that taper, and all four still read at 12 m in the
 * preview: a crisp roof-flashing flange at the base (also the widest point, so
 * it carries the envelope), a downward-flaring storm collar 130 mm above it, a
 * slip-coupling band in the upper third that gives the pipe a legible scale,
 * and a rolled throat rim at the top. The barrel between them is dead straight,
 * because pipe is straight and that straightness is what reads as rolled sheet
 * rather than turned pottery.
 *
 * The throat rim tops out at radius 0.354, deliberately 18 mm inside the 0.372
 * collar on the underside of `ROOF_VENT_CAP`, so the seated cap and the stack
 * never present near-coincident cylindrical faces to the depth buffer.
 *
 * Envelope preserved exactly: max radius 0.42, y in [-0.6, 0.6].
 */
function createRoofVentStackGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.6), // base cap centre
    new THREE.Vector2(0.42, -0.6), // roof-flashing flange rim - envelope max radius
    new THREE.Vector2(0.417, -0.574), // flange edge thickness
    new THREE.Vector2(0.362, -0.536), // flange cone climbs to the pipe
    new THREE.Vector2(0.352, -0.512),
    new THREE.Vector2(0.35, -0.47),
    new THREE.Vector2(0.398, -0.464), // storm collar - wide bottom rim, sheds onto the flashing
    new THREE.Vector2(0.396, -0.446),
    new THREE.Vector2(0.356, -0.392), // collar tapers up, tight to the pipe
    new THREE.Vector2(0.349, -0.376),
    new THREE.Vector2(0.348, 0.282), // straight barrel run
    new THREE.Vector2(0.366, 0.29), // slip-coupling band
    new THREE.Vector2(0.366, 0.334),
    new THREE.Vector2(0.344, 0.342),
    new THREE.Vector2(0.342, 0.556), // throat
    new THREE.Vector2(0.354, 0.574), // rolled throat rim - stays inside the cap collar
    new THREE.Vector2(0.336, 0.6), // rim inner edge - envelope max y
    new THREE.Vector2(0.0, 0.6),
  ];
  return new THREE.LatheGeometry(profile, 16);
}

const ROOF_VENT_STACK = createRoofVentStackGeometry();

/**
 * Weather cap for the garage roof vent.
 *
 * 1.1 m across and only 0.16 m deep, so there is no room for a bell. What fits
 * a 1:7 aspect ratio is the pressed weather cap: a shallow convex crown that
 * turns down hard at the rim into a vertical drip band.
 *
 * THE CROWN IS CONVEX ON PURPOSE, AND THIS IS THE WHOLE DESIGN. Slope grows
 * monotonically from the apex outwards - 0.013, 0.042, 0.090, 0.169, 0.300,
 * 0.524, 1.0, then the 4.4 roll into the 46 mm vertical band. A revision that
 * paired a near-flat brim with a STEEPER conical crown was previewed and
 * rejected: that ordering is dome curvature inverted, and while it read well
 * head-on, the elevated assembly preview showed it as a shallow BOWL - the
 * exact wrong read the original `CylinderGeometry(0.55, 0.38, ...)` already
 * had. The camera here looks down at the crown far more often than it sees the
 * silhouette, so top-down convexity outranks profile crispness. Two earlier
 * revisions failed differently: a plain domed lens read as a contact lens, and
 * a centre boss added to it read as a nipple.
 *
 * The underside is not decorative. It carries a throat collar (radius 0.372 to
 * 0.408) that hangs 10 mm below the stack's top rim, so the cap seats on the
 * pipe instead of floating above it - confirmed in an assembly preview taken
 * from BELOW the brim line, the only view from which a gap could show. The
 * collar's arch between throat and rim keeps the lowest point of the geometry
 * at the rim, where a drip edge belongs.
 *
 * Envelope preserved exactly: max radius 0.55, y in [-0.08, 0.08]. The rim
 * reaches BOTH limits at the same vertex, which is the drip edge.
 */
function createRoofVentCapGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.02), // underside centre, clear of the stack throat
    new THREE.Vector2(0.33, -0.024),
    new THREE.Vector2(0.368, -0.05), // throat collar inner face drops
    new THREE.Vector2(0.372, -0.08), // collar inner bottom - envelope min y
    new THREE.Vector2(0.408, -0.08), // collar bottom, sleeved over the stack rim
    new THREE.Vector2(0.444, -0.058),
    new THREE.Vector2(0.502, -0.048), // underside arch
    new THREE.Vector2(0.534, -0.058),
    new THREE.Vector2(0.55, -0.08), // DRIP EDGE - envelope max radius AND min y
    new THREE.Vector2(0.55, -0.034), // vertical drip band, 46 mm
    new THREE.Vector2(0.545, -0.012), // rim roll - slope 4.4
    new THREE.Vector2(0.522, 0.011), // slope 1.0
    new THREE.Vector2(0.48, 0.033), // slope 0.524
    new THREE.Vector2(0.42, 0.051), // slope 0.300
    new THREE.Vector2(0.34, 0.0645), // slope 0.169
    new THREE.Vector2(0.24, 0.0735), // slope 0.090
    new THREE.Vector2(0.12, 0.0785), // slope 0.042
    new THREE.Vector2(0.0, 0.08), // apex - slope 0.013 - envelope max y
  ];
  return new THREE.LatheGeometry(profile, 16);
}

const ROOF_VENT_CAP = createRoofVentCapGeometry();

/**
 * Safety bollard for the dumpster pad.
 *
 * 0.36 m across and 0.8 m tall at ground level, so this is a walk-past object
 * and the preview was judged at 2.4 m and 8 m. `CylinderGeometry(0.15, 0.18,
 * 0.8, 12)` gave a flat-topped tapered post - a traffic cone with the point cut
 * off. A real pipe bollard is the opposite shape: a constant-diameter pipe with
 * a grout skirt where it enters the slab and a pressed dome welded on top.
 *
 * The dome is what does the work. A true hemisphere read as a bullet in the
 * first preview, so this is a 0.132 x 0.150 pressed dome springing off an 8 mm
 * cap lip - the lip is the weld bead, and it is what stops the head reading as
 * one continuous extrusion. A proud band at mid-height carries the reflective
 * wrap and gives the shaft a scale reference.
 *
 * Envelope preserved exactly: max radius 0.18 at the skirt, y in [-0.4, 0.4]
 * with the dome apex landing on 0.4 rather than overshooting it. A true
 * hemisphere springing from the same 0.15 shoulder at y = 0.268 would apex at
 * 0.418 and drift the envelope by 18 mm.
 *
 * All four bollards on the pad share this one geometry; they were four separate
 * inline cylinders before.
 */
function createYardBollardGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.4), // base centre
    new THREE.Vector2(0.18, -0.4), // grout skirt rim - envelope max radius
    new THREE.Vector2(0.178, -0.366), // skirt edge band
    new THREE.Vector2(0.156, -0.33), // skirt cone up to the pipe
    new THREE.Vector2(0.151, -0.312),
    new THREE.Vector2(0.15, -0.06), // pipe shaft
    new THREE.Vector2(0.16, -0.05), // reflective band, stepped proud
    new THREE.Vector2(0.16, 0.062),
    new THREE.Vector2(0.15, 0.072),
    new THREE.Vector2(0.15, 0.236),
    new THREE.Vector2(0.158, 0.244), // cap lip - the weld bead
    new THREE.Vector2(0.158, 0.262),
    new THREE.Vector2(0.15, 0.268), // pressed dome springs off the lip
    new THREE.Vector2(0.1427, 0.3088),
    new THREE.Vector2(0.1214, 0.3456),
    new THREE.Vector2(0.0882, 0.3748),
    new THREE.Vector2(0.0464, 0.3935),
    new THREE.Vector2(0.0, 0.4), // dome apex - envelope max y
  ];
  return new THREE.LatheGeometry(profile, 12);
}

const YARD_BOLLARD = createYardBollardGeometry();

/**
 * AUTHORED SIGNAGE, HIDDEN WHEN IT CANNOT BE READ.
 *
 * Every label in this file is a troika `Text`, and troika text is the one thing
 * in the truck bay that `StaticMeshBatch` can never absorb: `isSupportedMaterial`
 * only accepts the five built-in mesh materials, so each label survives batching
 * as its own draw call (two, for the outlined ones). There are 33 of them, and
 * the far exterior cameras (yard, water, farm) sit 116 to 190 m from the nearest
 * dock, where a 0.5-unit glyph is under 4 px tall and a 2-unit one is a smudge.
 * The two distances, and why no authored camera may stand between them, are
 * `YARD_LABEL_GATE` in truckbay/dockYardDressingLayout.ts.
 *
 * WHY `visible` AND NOT UNMOUNTING. `StaticMeshBatch` waits for the mesh count
 * under its root to hold still across three polls before it batches anything.
 * Mounting and unmounting labels as the camera moves would keep resetting that
 * poll and could leave the WHOLE truck bay unbatched. Toggling `visible` on a
 * parent group leaves every `Mesh.visible` flag untouched, so the count is
 * stable, while `WebGLRenderer.projectObject` still skips the entire subtree.
 *
 * WHY A MODULE-LEVEL REGISTRY AND NOT REACT STATE. Threading the flag through
 * context would re-render the whole ~500-element truck bay on every threshold
 * crossing. The gate is instead applied by writing `Group.visible` directly, so
 * a crossing costs one Set iteration and no React work at all.
 */
const LABEL_CHECK_INTERVAL_FRAMES = 15;

/**
 * DECORATIVE YARD LAMPS ARE A SCENE-WIDE FILL COST, NOT A LOCAL ONE.
 *
 * `NUM_POINT_LIGHTS` is a shader `#define`, so every lit fragment of every
 * standard/physical material in the WHOLE scene runs the light loop once per
 * point light, whatever that light's `distance` is. The truck bay mounts twelve
 * of them at medium - eight pole lamps and four dock status lamps - and at the
 * benchmark's noon they are invisible against the sun while still costing a loop
 * iteration on every terrain, wall, machine and vehicle fragment in frame.
 *
 * They are therefore mounted only on `high` and `ultra`. This is a stated
 * medium-and-below fidelity trade: real point lights remain high/ultra only,
 * while shared emissive lenses and additive asphalt pools preserve the night
 * read without adding a scene-wide light loop.
 *
 * GATED ON QUALITY, NEVER ON TIME OF DAY. A light count that changed at dusk
 * would change the program cache key of every material in the scene and
 * recompile all of them mid-session - the exact hazard documented on the
 * headlight beams in `truckbay/OptimizedTruckBay.tsx`. Quality changes already
 * rebuild the graphics layer, so a count that moves with quality is safe.
 */
const useYardLampsEnabled = (): boolean => {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  return quality === 'high' || quality === 'ultra';
};

const labelGroups = new Set<THREE.Group>();
let labelsVisible = true;

const setLabelsVisible = (next: boolean): void => {
  if (next === labelsVisible) return;
  labelsVisible = next;
  labelGroups.forEach((group) => {
    group.visible = next;
  });
};

/**
 * Drop-in replacement for `SceneText` inside the truck bay. Identical props;
 * the only difference is the distance-gated parent group.
 */
const Text: React.FC<React.ComponentProps<typeof SceneText>> = (props) => {
  const groupRef = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return undefined;
    group.visible = labelsVisible;
    labelGroups.add(group);
    return () => {
      labelGroups.delete(group);
    };
  }, []);

  return (
    <group ref={groupRef}>
      <SceneText {...props} />
    </group>
  );
};

/** Painted on the modelled baler's header; out of sight with the bay's other labels (B10). */
const BALER_LABEL = (
  <Text
    position={BALER_LABEL_AT}
    fontSize={0.115}
    color="#e9e6da"
    anchorX="center"
    anchorY="middle"
    surface="painted"
  >
    CARDBOARD ONLY
  </Text>
);

/** A receiving truck standing at its dock, for a picture of one moment of its visit. */
const dockedReceiving = () => createTruckController('receiving', true, 'docked');

const COMPACT_TRUCK_FULL_DETAIL_DISTANCE = 120;
const COMPACT_TRUCK_COMPACT_DISTANCE = 135;
const COMPACT_TRUCK_LOD_CHECK_INTERVAL = 15;
const COMPACT_TRUCK_BOX = new THREE.BoxGeometry(1, 1, 1);
const COMPACT_TRUCK_WHEEL = new THREE.CylinderGeometry(0.52, 0.52, 0.38, 12);
const COMPACT_TRUCK_TRAILER_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#d8dde0',
  roughness: 0.72,
  metalness: 0,
});
const COMPACT_TRUCK_FRAME_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#23282b',
  roughness: 0.72,
  metalness: 0.35,
});
const COMPACT_TRUCK_GLASS_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#17282e',
  roughness: 0.22,
  metalness: 0,
});
const COMPACT_TRUCK_TYRE_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#101214',
  roughness: 0.96,
  metalness: 0,
});
const COMPACT_TRUCK_REAR_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#6f1718',
  emissive: '#b91c1c',
  emissiveIntensity: 0.3,
  roughness: 0.5,
  metalness: 0,
});
const COMPACT_TRUCK_WHEELS = [
  [-1.38, 0.58, 3.55],
  [1.38, 0.58, 3.55],
  [-1.38, 0.58, 0.25],
  [1.38, 0.58, 0.25],
  [-1.38, 0.58, -8.75],
  [1.38, 0.58, -8.75],
] as const;

interface CompactTruckVisualProps {
  colour: string;
  /** ART D6: the grain lorry, a rigid tipper. */
  tipper?: boolean;
  stateRef: React.MutableRefObject<TruckAnimState>;
}

/**
 * Seven-draw silhouette for landscape cameras where the complete articulated
 * truck is only a few dozen pixels long. The moving parent still follows the
 * authoritative truck clock, so the vehicle never freezes or teleports when
 * the camera crosses the LOD band.
 */
const CompactTruckVisual: React.FC<CompactTruckVisualProps> = ({
  colour,
  tipper = false,
  stateRef,
}) => {
  const trailerRef = useRef<THREE.Group>(null);
  const wheelsRef = useRef<THREE.InstancedMesh>(null);
  const paintMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: colour,
        roughness: 0.42,
        metalness: 0,
      }),
    [colour]
  );

  useLayoutEffect(() => {
    const wheels = wheelsRef.current;
    if (!wheels) return;
    const transform = new THREE.Object3D();
    COMPACT_TRUCK_WHEELS.forEach(([x, y, z], index) => {
      // The tipper's back pair stands under its own tail.
      transform.position.set(x, y, tipper && z < 0 ? -1.4 : z);
      transform.rotation.set(0, 0, Math.PI / 2);
      transform.updateMatrix();
      wheels.setMatrixAt(index, transform.matrix);
    });
    wheels.instanceMatrix.needsUpdate = true;
    wheels.computeBoundingSphere();
  }, [tipper]);

  useEffect(() => () => paintMaterial.dispose(), [paintMaterial]);

  useFrame(() => {
    if (!trailerRef.current) return;
    trailerRef.current.rotation.y = stateRef.current.trailerAngle;
    trailerRef.current.position.y = -stateRef.current.landingGearAmount * 0.04;
  });

  return (
    <group dispose={null}>
      {tipper ? (
        <GrainLorryFar />
      ) : (
        <mesh
          geometry={COMPACT_TRUCK_BOX}
          material={COMPACT_TRUCK_FRAME_MATERIAL}
          position={[0, 0.78, -3.7]}
          scale={[2.35, 0.25, 15.2]}
        />
      )}
      <mesh
        geometry={COMPACT_TRUCK_BOX}
        material={paintMaterial}
        position={[0, 1.9, 2.85]}
        scale={[2.55, 2.65, 3.7]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={COMPACT_TRUCK_BOX}
        material={paintMaterial}
        position={[0, 3.38, 2.68]}
        scale={[2.7, 0.34, 3.25]}
        castShadow
      />
      <mesh
        geometry={COMPACT_TRUCK_BOX}
        material={COMPACT_TRUCK_GLASS_MATERIAL}
        position={[0, 2.55, 4.72]}
        scale={[2.05, 0.88, 0.08]}
      />
      <group ref={trailerRef} visible={!tipper}>
        <mesh
          geometry={COMPACT_TRUCK_BOX}
          material={COMPACT_TRUCK_TRAILER_MATERIAL}
          position={[0, 2.68, -6.05]}
          scale={[2.6, 3.85, 11.3]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={COMPACT_TRUCK_BOX}
          material={COMPACT_TRUCK_REAR_MATERIAL}
          position={[0, 1.35, -11.72]}
          scale={[1.9, 0.22, 0.08]}
        />
      </group>
      <instancedMesh
        ref={wheelsRef}
        args={[COMPACT_TRUCK_WHEEL, COMPACT_TRUCK_TYRE_MATERIAL, COMPACT_TRUCK_WHEELS.length]}
        castShadow
        receiveShadow
      />
    </group>
  );
};

interface TruckVisualLODProps extends CompactTruckVisualProps {
  company: string;
  plateNumber: string;
  wheelRotationRef: React.MutableRefObject<number>;
  grime: number;
}

const TruckVisualLOD: React.FC<TruckVisualLODProps> = ({
  colour,
  company,
  plateNumber,
  wheelRotationRef,
  stateRef,
  grime,
}) => {
  const fullGroupRef = useRef<THREE.Group>(null);
  const compactGroupRef = useRef<THREE.Group>(null);
  const fullDetailRef = useRef(true);
  const frameRef = useRef(0);
  const tipper = useArtSwitch('D6') && company === 'GRAIN CO';

  useFrame(({ camera }) => {
    frameRef.current += 1;
    if (frameRef.current % COMPACT_TRUCK_LOD_CHECK_INTERVAL !== 0) return;
    const truck = stateRef.current;
    const dx = camera.position.x - truck.x;
    const dz = camera.position.z - truck.z;
    const threshold = fullDetailRef.current
      ? COMPACT_TRUCK_COMPACT_DISTANCE
      : COMPACT_TRUCK_FULL_DETAIL_DISTANCE;
    const nextFullDetail =
      dx * dx + camera.position.y * camera.position.y + dz * dz <= threshold * threshold;
    if (nextFullDetail === fullDetailRef.current) return;
    fullDetailRef.current = nextFullDetail;
    if (fullGroupRef.current) fullGroupRef.current.visible = nextFullDetail;
    if (compactGroupRef.current) compactGroupRef.current.visible = !nextFullDetail;
  });

  // Remounting full detail disposed its finishes and caused six first-use
  // shader waits on approach. Keep animation state current in both subtrees.
  // Working if crossings retain material identity and draw exactly one LOD.
  return (
    <>
      <group ref={fullGroupRef} name="truck-full-detail">
        <OptimizedTruckVisual
          colour={colour}
          company={company}
          plateNumber={plateNumber}
          wheelRotationRef={wheelRotationRef}
          stateRef={stateRef}
          grime={grime}
        />
      </group>
      <group ref={compactGroupRef} name="truck-compact-detail" visible={false}>
        <CompactTruckVisual colour={colour} tipper={tipper} stateRef={stateRef} />
      </group>
    </>
  );
};

interface YardDetailLODProps {
  centre: readonly [number, number];
  children: React.ReactNode;
}

/**
 * Keeps the authored yard equipment available at Ultra while avoiding hundreds
 * of distant meshes and animation hooks in overview shots. The decision uses
 * camera distance and height, never the inside/outside factory state.
 */
const YardDetailLOD: React.FC<YardDetailLODProps> = ({ centre, children }) => {
  const [isNearby, setIsNearby] = useState(false);
  const frameRef = useRef(0);

  useFrame(({ camera }) => {
    frameRef.current += 1;
    if (frameRef.current % 20 !== 0) return;

    const dx = camera.position.x - centre[0];
    const dz = camera.position.z - centre[1];
    const distSq = dx * dx + dz * dz;
    const camY = camera.position.y;
    // Hysteresis prevents rapid mount/unmount thrashing across the 150 m / 52 m boundary
    // while keeping the exact entry threshold (d <= 150 m && y <= 52 m).
    setIsNearby((current) => {
      const nextIsNearby = current
        ? camY <= 58 && distSq <= 168 * 168
        : camY <= 52 && distSq <= 150 * 150;
      return current === nextIsNearby ? current : nextIsNearby;
    });
  });

  // The guard shack's lamp comes with the yard, long after the valley's lamps were counted.
  useEffect(() => {
    if (isNearby) countValleyLamps();
  }, [isNearby]);

  return isNearby ? <>{children}</> : null;
};

// Exhaust particle system
const ExhaustSmoke: React.FC<{
  position: [number, number, number];
  throttle: number;
  isRunning: boolean;
}> = ({ position, throttle, isRunning }) => {
  const particlesRef = useRef<THREE.Points>(null);
  const particleCount = 20;
  const systemId = useMemo(() => `exhaust-${Math.random()}`, []);

  const { positions, velocities, lifetimes, maxLifetimes } = useMemo(() => {
    const pos = new Float32Array(particleCount * 3);
    const vel = new Float32Array(particleCount * 3);
    const life = new Float32Array(particleCount);
    const maxLife = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      pos[i * 3] = 0;
      pos[i * 3 + 1] = 0;
      pos[i * 3 + 2] = 0;
      vel[i * 3] = (Math.random() - 0.5) * 0.02;
      vel[i * 3 + 1] = 0.03 + Math.random() * 0.02;
      vel[i * 3 + 2] = (Math.random() - 0.5) * 0.02;
      life[i] = Math.random();
      maxLife[i] = 0.8 + Math.random() * 0.4;
    }

    return { positions: pos, velocities: vel, lifetimes: life, maxLifetimes: maxLife };
  }, []);

  useEffect(() => {
    registerParticleSystem(systemId, {
      ref: particlesRef,
      positions,
      velocities,
      lifetimes,
      maxLifetimes,
      particleCount,
      throttle,
      isRunning,
    });

    return () => {
      unregisterParticleSystem(systemId);
    };
  }, [systemId, positions, velocities, lifetimes, maxLifetimes, particleCount]);

  useEffect(() => {
    updateParticleSystem(systemId, { throttle, isRunning });
  }, [systemId, throttle, isRunning]);

  if (!isRunning) return null;

  return (
    <points ref={particlesRef} position={position}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.15 + throttle * 0.1}
        color="#4b5563"
        transparent
        opacity={0.4 + throttle * 0.2}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  );
};

// Wheel chock component - placed behind wheels when truck is docked
const WheelChock: React.FC<{
  position: [number, number, number];
  rotation?: number;
  /** Where it waits, metres along its own x; it stays in sight there while `finYard` is on. */
  waits: number;
  isDeployed: boolean;
}> = ({ position, rotation = 0, waits, isDeployed }) => {
  const chockRef = useRef<THREE.Group>(null);

  useEffect(() => {
    if (!chockRef.current) return;
    const id = `chock-${Math.random()}`;
    const targetX = isDeployed ? 0 : waits;

    registerAnimation(id, 'lerp', chockRef.current, {
      target: targetX,
      property: 'position',
      axis: 'x',
      speed: 0.08,
      // ART finYard: hiding goes when finYard is on for good. The old waiting place, 0.5 m
      // off, lay in the arriving truck's tyre line, so the chock vanished past 0.45 m.
      autoHide: !artOn('finYard'),
      hideThreshold: 0.45,
    });

    return () => unregisterAnimation(id);
  }, [isDeployed, waits]);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* A hand's height off the ground: nothing to see from farther off. */}
      <DistanceLod distances={[0, artOn('finYard') ? 45 : Infinity]}>
        <group ref={chockRef} position={[waits, 0, 0]} userData={{ noStaticBatch: true }}>
          <GeneratedBoundary
            fallback={
              <>
                <mesh position={[0, 0.08, 0]} rotation={[0, 0, 0]}>
                  <boxGeometry args={[0.25, 0.16, 0.35]} />
                  <meshStandardMaterial color="#f59e0b" roughness={0.7} />
                </mesh>
                <mesh position={[0.08, 0.12, 0]} rotation={[0, 0, 0.5]}>
                  <boxGeometry args={[0.15, 0.12, 0.35]} />
                  <meshStandardMaterial color="#f59e0b" roughness={0.7} />
                </mesh>
                <mesh position={[-0.1, 0.2, 0]}>
                  <cylinderGeometry args={[0.02, 0.02, 0.15, 8]} />
                  <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
                </mesh>
                <mesh position={[0, 0.17, 0]}>
                  <boxGeometry args={[0.26, 0.02, 0.36]} />
                  <meshStandardMaterial color="#1f2937" roughness={0.8} />
                </mesh>
              </>
            }
          >
            <group position={[0.02229211, 0, 0]}>
              <GeneratedModel asset="wheelChockBody" />
            </group>
          </GeneratedBoundary>
        </group>
        <group />
      </DistanceLod>
    </group>
  );
};

// Fifth wheel coupling - connects cab to trailer
const FifthWheelCoupling: React.FC<{ position: [number, number, number] }> = ({ position }) => (
  <group position={position}>
    {/* Main plate */}
    <mesh position={[0, 0, 0]}>
      <cylinderGeometry args={[0.6, 0.6, 0.12, 24]} />
      <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
    </mesh>
    {/* Throat/opening */}
    <mesh position={[0, 0.08, 0.3]}>
      <boxGeometry args={[0.15, 0.1, 0.4]} />
      <meshStandardMaterial color="#1f2937" metalness={0.8} roughness={0.2} />
    </mesh>
    {/* Locking mechanism */}
    <mesh position={[0, 0.1, 0]}>
      <boxGeometry args={[0.4, 0.08, 0.3]} />
      <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
    </mesh>
    {/* Release handle */}
    <mesh position={[0.45, 0.15, 0]}>
      <boxGeometry args={[0.3, 0.06, 0.08]} />
      <meshStandardMaterial color="#ef4444" roughness={0.6} />
    </mesh>
    {/* King pin (connects to trailer) */}
    <mesh position={[0, 0.2, 0]}>
      <cylinderGeometry args={[0.08, 0.08, 0.25, 12]} />
      <meshStandardMaterial color="#1f2937" metalness={0.8} roughness={0.2} />
    </mesh>
  </group>
);

// Glad hands - air brake hose connections between cab and trailer
const GladHands: React.FC<{ position: [number, number, number] }> = ({ position }) => (
  <group position={position}>
    {/* Service line (blue) */}
    <group position={[-0.15, 0, 0]}>
      {/* Coupling head */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.06, 0.06, 0.08, 12]} />
        <meshStandardMaterial color="#2563eb" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Gasket ring */}
      <mesh position={[0.04, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.04, 0.01, 8, 16]} />
        <meshStandardMaterial color="#1f2937" roughness={0.8} />
      </mesh>
      {/* Hose */}
      <mesh position={[-0.15, 0.1, 0]} rotation={[0.3, 0, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.35, 8]} />
        <meshStandardMaterial color="#2563eb" roughness={0.7} />
      </mesh>
      {/* Coiled hose section */}
      {[0, 1, 2, 3].map((_: unknown, i: number) => (
        <mesh
          key={i}
          position={[-0.25 - i * 0.08, 0.25 + Math.sin(i * 0.8) * 0.05, 0]}
          rotation={[0, 0, Math.PI / 2 + i * 0.2]}
        >
          <torusGeometry args={[0.04, 0.02, 8, 8, Math.PI]} />
          <meshStandardMaterial color="#2563eb" roughness={0.7} />
        </mesh>
      ))}
    </group>
    {/* Emergency line (red) */}
    <group position={[0.15, 0, 0]}>
      {/* Coupling head */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.06, 0.06, 0.08, 12]} />
        <meshStandardMaterial color="#dc2626" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Gasket ring */}
      <mesh position={[0.04, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.04, 0.01, 8, 16]} />
        <meshStandardMaterial color="#1f2937" roughness={0.8} />
      </mesh>
      {/* Hose */}
      <mesh position={[-0.15, 0.1, 0]} rotation={[0.3, 0, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.35, 8]} />
        <meshStandardMaterial color="#dc2626" roughness={0.7} />
      </mesh>
      {/* Coiled hose section */}
      {[0, 1, 2, 3].map((_: unknown, i: number) => (
        <mesh
          key={i}
          position={[-0.25 - i * 0.08, 0.25 + Math.sin(i * 0.8 + 0.5) * 0.05, 0]}
          rotation={[0, 0, Math.PI / 2 + i * 0.2]}
        >
          <torusGeometry args={[0.04, 0.02, 8, 8, Math.PI]} />
          <meshStandardMaterial color="#dc2626" roughness={0.7} />
        </mesh>
      ))}
    </group>
    {/* Mounting bracket */}
    <mesh position={[0, 0.05, -0.1]}>
      <boxGeometry args={[0.5, 0.05, 0.08]} />
      <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
    </mesh>
  </group>
);

// DOT marker lights along trailer sides (amber on sides, red at rear)
const DOTMarkerLights: React.FC<{ side: 'left' | 'right' }> = ({ side }) => {
  const lightsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const xPos = side === 'right' ? 1.62 : -1.62;

  useEffect(() => {
    const ids: string[] = [];
    lightsRef.current.forEach((mat, i) => {
      if (mat) {
        const id = `dot-light-${Math.random()}`;
        registerAnimation(id, 'pulse', mat, {
          speed: 2,
          min: 0.2,
          max: 0.4,
          offset: i * 0.5,
        });
        ids.push(id);
      }
    });
    return () => ids.forEach((id) => unregisterAnimation(id));
  }, []);

  return (
    <group>
      {/* Amber side markers - front to back */}
      {[-4, -2, 0, 2, 4].map((z, i) => (
        <mesh key={`amber-${i}`} position={[xPos, 0.9, z]}>
          <boxGeometry args={[0.04, 0.08, 0.15]} />
          <meshStandardMaterial
            ref={(el) => {
              if (el) lightsRef.current[i] = el;
            }}
            color="#f59e0b"
            emissive="#f59e0b"
            emissiveIntensity={0.3}
          />
        </mesh>
      ))}
      {/* Red clearance lights at corners */}
      <mesh position={[xPos, 4.35, -5.3]}>
        <boxGeometry args={[0.04, 0.1, 0.12]} />
        <meshStandardMaterial
          ref={(el) => {
            if (el) lightsRef.current[5] = el;
          }}
          color="#ef4444"
          emissive="#ef4444"
          emissiveIntensity={0.3}
        />
      </mesh>
      <mesh position={[xPos, 4.35, 5.3]}>
        <boxGeometry args={[0.04, 0.1, 0.12]} />
        <meshStandardMaterial
          ref={(el) => {
            if (el) lightsRef.current[6] = el;
          }}
          color="#f59e0b"
          emissive="#f59e0b"
          emissiveIntensity={0.3}
        />
      </mesh>
    </group>
  );
};

// ICC reflective tape strips along trailer sides
const ICCReflectiveTape: React.FC<{ side: 'left' | 'right' }> = ({ side }) => {
  const xPos = side === 'right' ? 1.62 : -1.62;

  return (
    <group>
      {/* Alternating red and white reflective strips */}
      {[-4.5, -3, -1.5, 0, 1.5, 3, 4.5].map((z, i) => (
        <mesh key={i} position={[xPos, 0.6, z]}>
          <planeGeometry args={[0.02, 1.2]} />
          <meshStandardMaterial
            color={i % 2 === 0 ? '#ef4444' : '#ffffff'}
            metalness={0.9}
            roughness={0.1}
            emissive={i % 2 === 0 ? '#ef4444' : '#ffffff'}
            emissiveIntensity={0.1}
          />
        </mesh>
      ))}
      {/* Bottom horizontal strip */}
      <mesh
        position={[xPos, 0.35, 0]}
        rotation={[0, side === 'right' ? Math.PI / 2 : -Math.PI / 2, 0]}
      >
        <planeGeometry args={[10, 0.06]} />
        <meshStandardMaterial
          color="#ef4444"
          metalness={0.9}
          roughness={0.1}
          emissive="#ef4444"
          emissiveIntensity={0.1}
        />
      </mesh>
    </group>
  );
};

// Sliding tandem axles on trailer (adjustable for weight distribution)
const SlidingTandemAxles: React.FC<{ position: [number, number, number] }> = ({ position }) => (
  <group position={position}>
    {/* Slide rail - left */}
    <mesh position={[-1.2, 0.7, 0]}>
      <boxGeometry args={[0.08, 0.15, 3.5]} />
      <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
    </mesh>
    {/* Slide rail - right */}
    <mesh position={[1.2, 0.7, 0]}>
      <boxGeometry args={[0.08, 0.15, 3.5]} />
      <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
    </mesh>
    {/* Locking pins - 4 positions on each side */}
    {[-1.2, -0.4, 0.4, 1.2].map((z, i) => (
      <group key={i}>
        <mesh position={[-1.35, 0.7, z]}>
          <cylinderGeometry args={[0.03, 0.03, 0.2, 8]} />
          <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.2} />
        </mesh>
        <mesh position={[1.35, 0.7, z]}>
          <cylinderGeometry args={[0.03, 0.03, 0.2, 8]} />
          <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.2} />
        </mesh>
      </group>
    ))}
    {/* Position indicator holes */}
    {[-1.2, -0.4, 0.4, 1.2].map((z, i) => (
      <group key={`holes-${i}`}>
        <mesh position={[-1.2, 0.6, z]} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.02, 0.04, 8]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        <mesh position={[1.2, 0.6, z]} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.02, 0.04, 8]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      </group>
    ))}
    {/* Release handle */}
    <mesh position={[-1.5, 0.9, 0.8]} rotation={[0, 0, Math.PI / 4]}>
      <boxGeometry args={[0.04, 0.25, 0.04]} />
      <meshStandardMaterial color="#f59e0b" roughness={0.6} />
    </mesh>
    <mesh position={[-1.5, 1.0, 0.8]}>
      <sphereGeometry args={[0.04, 8, 8]} />
      <meshStandardMaterial color="#f59e0b" roughness={0.6} />
    </mesh>
  </group>
);

// Truck wash station with brushes
const TruckWashStation: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => {
  const brushRef = useRef<THREE.Group>(null);
  const brushId = useId();

  useEffect(() => {
    if (!brushRef.current) return;
    const id = `wash-brush-${brushId}`;
    registerAnimation(id, 'rotation', brushRef.current, { axis: 'x', speed: 2 });
    return () => unregisterAnimation(id);
  }, [brushId]);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 5, 0]}>
              <boxGeometry args={[8, 0.4, 12]} />
              <meshStandardMaterial color="#3b82f6" roughness={0.6} />
            </mesh>
            {[
              [-3.5, -5],
              [-3.5, 5],
              [3.5, -5],
              [3.5, 5],
            ].map(([x, z], i) => (
              <mesh key={i} position={[x, 2.5, z]}>
                <boxGeometry args={[0.4, 5, 0.4]} />
                <meshStandardMaterial color="#64748b" metalness={0.5} roughness={0.4} />
              </mesh>
            ))}
            {[-3, 3].map((x, i) => (
              <group key={i} position={[x, 2.5, 0]}>
                <mesh>
                  <cylinderGeometry args={[0.6, 0.6, 4.5, 16]} />
                  <meshStandardMaterial color="#1e40af" roughness={0.8} />
                </mesh>
                {[0, 1, 2, 3, 4, 5].map((j) => (
                  <mesh key={j} position={[0, -2 + j * 0.8, 0]} rotation={[0, j * 0.5, 0]}>
                    <boxGeometry args={[1.4, 0.3, 0.1]} />
                    <meshStandardMaterial color="#60a5fa" roughness={0.9} />
                  </mesh>
                ))}
              </group>
            ))}
            {[-2, 1, 2].map((z, i) => (
              <group key={i} position={[0, 4.8, z]}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.05, 0.05, 7, 8]} />
                  <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
                </mesh>
                {[-3, -1.5, 0, 1.5, 3].map((x, j) => (
                  <mesh key={j} position={[x, -0.08, 0]}>
                    <coneGeometry args={[0.04, 0.1, 8]} />
                    <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
                  </mesh>
                ))}
              </group>
            ))}
            <group position={[4.5, 3, 0]}>
              <mesh>
                <boxGeometry args={[0.1, 2, 1.5]} />
                <meshStandardMaterial color="#1e40af" roughness={0.5} />
              </mesh>
            </group>
          </>
        }
      >
        <group position={[0.275000095, 0, 0]}>
          <GeneratedModel asset="yardTruckWashBody" />
        </group>
      </GeneratedBoundary>
      {/* The shaft meets the rear supports; its complete sweep clears the canopy. */}
      <group
        ref={brushRef}
        name="truck-wash-brush"
        position={[0, 4.15, 5]}
        userData={{ dynamic: true, noStaticBatch: true }}
      >
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.5, 0.5, 6.6, 16]} />
          <meshStandardMaterial color="#1e40af" roughness={0.8} />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((j) => (
          <mesh key={j} position={[-2.5 + j, 0, 0]} rotation={[j * 0.5, 0, 0]}>
            <boxGeometry args={[0.3, 1.2, 0.1]} />
            <meshStandardMaterial color="#60a5fa" roughness={0.9} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6, 10]} />
        <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.3} />
      </mesh>
      {[-2, 0, 2].map((x, i) => (
        <mesh key={i} position={[x, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.1, 9]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      ))}
      <group position={[4.5, 3, 0]}>
        <Text
          position={[0.06, 0.3, 0]}
          rotation={[0, Math.PI / 2, 0]}
          fontSize={0.25}
          color="#ffffff"
          anchorX="center"
        >
          TRUCK
        </Text>
        <Text
          position={[0.06, -0.1, 0]}
          rotation={[0, Math.PI / 2, 0]}
          fontSize={0.25}
          color="#ffffff"
          anchorX="center"
        >
          WASH
        </Text>
        <Text
          position={[0.06, -0.5, 0]}
          rotation={[0, Math.PI / 2, 0]}
          fontSize={0.15}
          color="#fbbf24"
          anchorX="center"
        >
          FLEET ONLY
        </Text>
      </group>
    </group>
  );
};

// Autonomous fleet telemetry hub
export const FleetTelemetryHub: React.FC<{
  position: [number, number, number];
  rotation?: number;
}> = ({ position, rotation = 0 }) => {
  const yardLampsEnabled = useYardLampsEnabled();
  return (
    <group name="fleet-telemetry-hub" position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[8, 4, 6]} />
              <meshStandardMaterial color="#4b5563" roughness={0.78} metalness={0.12} />
            </mesh>
            <mesh position={[0, 4.15, 0]} castShadow>
              <boxGeometry args={[8.6, 0.3, 6.6]} />
              <meshStandardMaterial color="#1f2937" roughness={0.62} metalness={0.35} />
            </mesh>
            <mesh position={[0, 1.5, 3.04]}>
              <boxGeometry args={[2.8, 2.7, 0.12]} />
              <meshStandardMaterial color="#111827" roughness={0.5} metalness={0.65} />
            </mesh>
            {[-0.82, 0, 0.82].map((x) => (
              <group key={x} position={[x, 1.62, 3.12]}>
                <mesh>
                  <boxGeometry args={[0.58, 1.85, 0.08]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.42} metalness={0.55} />
                </mesh>
              </group>
            ))}
            <group position={[0, 4.3, 0]}>
              <mesh position={[0, 1.1, 0]}>
                <cylinderGeometry args={[0.08, 0.12, 2.2, 12]} />
                <meshStandardMaterial color="#94a3b8" roughness={0.28} metalness={0.82} />
              </mesh>
              {[0, Math.PI / 2].map((rotationY) => (
                <mesh key={rotationY} position={[0, 2.15, 0]} rotation={[0, rotationY, 0]}>
                  <boxGeometry args={[2.4, 0.08, 0.08]} />
                  <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.8} />
                </mesh>
              ))}
            </group>
            <group position={[0, 3.5, 3.05]}>
              <mesh>
                <boxGeometry args={[4.8, 0.65, 0.12]} />
                <meshStandardMaterial color="#0c4a6e" roughness={0.45} metalness={0.3} />
              </mesh>
            </group>
          </>
        }
      >
        <group position={[0, 0, 0]}>
          <GeneratedModel asset="yardTelemetryBody" />
        </group>
      </GeneratedBoundary>
      {HUT_GLASS && (
        <mesh
          name="telemetry-hut-glass"
          geometry={HUT_GLASS}
          material={WORKSHOP_GLAZING}
          dispose={null}
        />
      )}
      {/* ART finYard: the twelve bars go when finYard is on for good (`truckbay/hutFront.ts`). */}
      {(artOn('finYard') ? [] : [-0.82, 0, 0.82]).map((x, index) => (
        <group key={x} position={[x, 1.62, 3.12]}>
          {[0.48, 0.12, -0.24, -0.6].map((y, lightIndex) => (
            <mesh key={y} position={[0, y, 0.05]}>
              <boxGeometry args={[0.34, 0.08, 0.025]} />
              <meshStandardMaterial
                color={lightIndex === index ? '#67e8f9' : '#22c55e'}
                emissive={lightIndex === index ? '#0891b2' : '#15803d'}
                emissiveIntensity={1.2}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      ))}
      <group position={[0, 4.3, 0]}>
        {yardLampsEnabled && (
          <pointLight position={[0, 2.2, 0]} intensity={2} distance={8} color="#22d3ee" />
        )}
      </group>
      <group position={[0, 3.5, 3.05]}>
        {/* ART D14: the text goes when D14 is on for good. */}
        {artOn('D14') ? (
          <>
            <MillSign sign={HUB_SIGN} castShadow={false} />
            {/* endYard: the strip under the eave lights the board it hangs over. */}
            {artOn('endYard') &&
              [-1.5, 0, 1.5].map((x) => (
                <object3D key={x} position={[x, 0.62, 0.62]} userData={HUB_BURNER} />
              ))}
          </>
        ) : (
          <Text
            position={[0, 0, 0.07]}
            fontSize={0.24}
            color="#ecfeff"
            anchorX="center"
            surface={artOn('finYard') ? 'painted' : undefined}
          >
            FLEET TELEMETRY
          </Text>
        )}
      </group>
    </group>
  );
};

// Propane tank cage
export const PropaneTankCage: React.FC<{
  position: [number, number, number];
  rotation?: number;
}> = ({ position, rotation = 0 }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    {/* Concrete pad */}
    <mesh position={[0, 0.05, 0]}>
      <boxGeometry args={[3, 0.1, 2]} />
      <meshStandardMaterial color="#6b7280" roughness={0.9} />
    </mesh>
    {/* Cage posts */}
    {[
      [-1.4, -0.9],
      [1.4, -0.9],
      [-1.4, 0.9],
      [1.4, 0.9],
    ].map(([x, z], i) => (
      <mesh key={i} position={[x, 1, z]}>
        <boxGeometry args={[0.08, 2, 0.08]} />
        <meshStandardMaterial color="#fbbf24" roughness={0.5} />
      </mesh>
    ))}
    {/* Horizontal bars */}
    {[0.5, 1, 1.5].map((y, i) => (
      <group key={i}>
        <mesh position={[0, y, -0.9]}>
          <boxGeometry args={[2.9, 0.05, 0.05]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.5} />
        </mesh>
        <mesh position={[0, y, 0.9]}>
          <boxGeometry args={[2.9, 0.05, 0.05]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.5} />
        </mesh>
        <mesh position={[-1.4, y, 0]}>
          <boxGeometry args={[0.05, 0.05, 1.85]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.5} />
        </mesh>
      </group>
    ))}
    {/* Gate */}
    <mesh position={[1.4, 1, 0]}>
      <boxGeometry args={[0.05, 1.8, 1.7]} />
      <meshStandardMaterial color="#fbbf24" roughness={0.5} transparent opacity={0.7} />
    </mesh>
    {/* Propane tanks inside */}
    {[
      [-0.5, 0],
      [0.5, 0],
    ].map(([x, z], i) => (
      <group key={i} position={[x, 0.7, z]}>
        <mesh>
          <cylinderGeometry args={[0.3, 0.3, 1.2, 16]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
        </mesh>
        {/* Tank collar */}
        <mesh position={[0, 0.65, 0]}>
          <cylinderGeometry args={[0.15, 0.2, 0.12, 12]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
        </mesh>
        {/* Valve */}
        <mesh position={[0, 0.75, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.1, 8]} />
          <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>
    ))}
    {/* Warning sign */}
    <mesh position={[0, 1.8, -0.92]}>
      <boxGeometry args={[0.8, 0.5, 0.02]} />
      <meshStandardMaterial color="#fbbf24" roughness={0.5} />
    </mesh>
    <Text position={[0, 1.9, -0.91]} fontSize={0.08} color="#1f2937" anchorX="center">
      FLAMMABLE
    </Text>
    <Text position={[0, 1.75, -0.91]} fontSize={0.06} color="#1f2937" anchorX="center">
      NO SMOKING
    </Text>
  </group>
);

// Dumpster area
const DumpsterArea: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <>
          <group position={[-1.5, 0, 0]}>
            <mesh position={[0, 1.2, 0]}>
              <boxGeometry args={[4, 2, 2.5]} />
              <meshStandardMaterial color="#166534" roughness={0.7} />
            </mesh>
            <mesh position={[0, 2.3, 0]} rotation={[-0.2, 0, 0]}>
              <boxGeometry args={[4.1, 0.1, 2.6]} />
              <meshStandardMaterial color="#15803d" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.8, 1.26]}>
              <boxGeometry args={[1.8, 1.4, 0.05]} />
              <meshStandardMaterial color="#14532d" roughness={0.7} />
            </mesh>
            {[
              [-1.7, -1],
              [-1.7, 1],
              [1.7, -1],
              [1.7, 1],
            ].map(([x, z], i) => (
              <mesh key={i} position={[x, 0.25, z]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.25, 0.25, 0.15, 12]} />
                <meshStandardMaterial color="#1f2937" roughness={0.7} />
              </mesh>
            ))}
          </group>
          <group position={[2.5, 0, 0]}>
            <mesh position={[0, 0.9, 0]}>
              <boxGeometry args={[2, 1.6, 1.5]} />
              <meshStandardMaterial color="#2563eb" roughness={0.7} />
            </mesh>
            <mesh position={[0, 1.75, 0]}>
              <boxGeometry args={[2.1, 0.1, 1.6]} />
              <meshStandardMaterial color="#1d4ed8" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.6, 0.76]}>
              <ringGeometry args={[0.15, 0.25, 3]} />
              <meshStandardMaterial color="#22c55e" />
            </mesh>
          </group>
          {[
            [-4, -2],
            [-4, 2],
            [4, -2],
            [4, 2],
          ].map(([x, z], i) => (
            <mesh key={i} geometry={YARD_BOLLARD} position={[x, 0.4, z]}>
              <meshStandardMaterial color="#fbbf24" roughness={0.6} />
            </mesh>
          ))}
        </>
      }
    >
      <group position={[0, -6e-9, 0]}>
        <GeneratedModel asset="yardDumpsterBody" />
      </group>
    </GeneratedBoundary>
    <mesh position={[0, 0.03, 0]}>
      <boxGeometry args={[8, 0.06, 5]} />
      <meshStandardMaterial color="#6b7280" roughness={0.9} />
    </mesh>
    <group position={[-1.5, 0, 0]}>
      <Text position={[0, 1.26, 1.295]} fontSize={0.3} color="#fef3c7" anchorX="center">
        WASTE
      </Text>
      <Text position={[0, 1.0, 1.295]} fontSize={0.2} color="#fef3c7" anchorX="center">
        SERVICES
      </Text>
    </group>
    <group position={[2.5, 0, 0]}>
      <Text position={[0, 1.1, 0.76]} fontSize={0.15} color="#ffffff" anchorX="center">
        RECYCLING
      </Text>
    </group>
  </group>
);

const ManifestHolder: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.5, 0.7, 0.12]} />
            <meshStandardMaterial color="#374151" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.1, 0.05]}>
            <boxGeometry args={[0.35, 0.45, 0.08]} />
            <meshStandardMaterial color="#1f2937" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.12, 0.1]}>
            <boxGeometry args={[0.3, 0.4, 0.02]} />
            <meshStandardMaterial color="#92400e" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.1, 0.12]}>
            <planeGeometry args={[0.25, 0.35]} />
            <meshStandardMaterial color="#fefce8" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.32, 0.11]}>
            <boxGeometry args={[0.2, 0.04, 0.03]} />
            <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0.2, -0.1, 0.05]}>
            <cylinderGeometry args={[0.03, 0.03, 0.15, 8]} />
            <meshStandardMaterial color="#374151" roughness={0.6} />
          </mesh>
          <mesh position={[0.2, -0.05, 0.05]} rotation={[0, 0, 0.2]}>
            <cylinderGeometry args={[0.015, 0.015, 0.12, 6]} />
            <meshStandardMaterial color="#1e40af" roughness={0.5} />
          </mesh>
        </>
      }
    >
      <group position={[0, -0.349999994, 0.032500001]}>
        <GeneratedModel asset="yardManifestBody" />
      </group>
    </GeneratedBoundary>
    <Text position={[0, 0.42, 0.07]} fontSize={0.05} color="#fef3c7" anchorX="center">
      MANIFEST
    </Text>
  </group>
);

// Yard access and telemetry node.
const YardAccessNode: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => {
  const displayRef = useRef<THREE.MeshStandardMaterial>(null);

  useEffect(() => {
    if (!displayRef.current) return;
    const id = `clock-${Math.random()}`;
    registerAnimation(id, 'pulse', displayRef.current, { speed: 3, min: 0.5, max: 0.7 });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 1.4, 0]}>
              <boxGeometry args={[0.8, 1, 0.08]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
            </mesh>
            <mesh position={[0, 1.5, 0.08]}>
              <boxGeometry args={[0.5, 0.6, 0.15]} />
              <meshStandardMaterial color="#374151" roughness={0.5} />
            </mesh>
            <mesh position={[0, 1.35, 0.16]}>
              <boxGeometry args={[0.25, 0.05, 0.02]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            {[0, 1, 2].map((row) =>
              [0, 1, 2].map((col) => (
                <mesh key={`${row}-${col}`} position={[-0.1 + col * 0.1, 1.2 - row * 0.08, 0.16]}>
                  <boxGeometry args={[0.06, 0.05, 0.02]} />
                  <meshStandardMaterial color="#64748b" roughness={0.5} />
                </mesh>
              ))
            )}
            <mesh position={[0.5, 1.2, 0]}>
              <boxGeometry args={[0.25, 0.8, 0.1]} />
              <meshStandardMaterial color="#78716c" roughness={0.7} />
            </mesh>
          </>
        }
      >
        <group position={[0.112499997, 0.800000012, 0.060000001]}>
          <GeneratedModel asset="yardAccessNodeBody" />
        </group>
      </GeneratedBoundary>
      <mesh position={[0, 1.6, 0.16]}>
        <planeGeometry args={[0.35, 0.2]} />
        <meshStandardMaterial
          ref={displayRef}
          color="#22c55e"
          emissive="#22c55e"
          emissiveIntensity={0.6}
        />
      </mesh>
      <Text position={[0, 1.6, 0.17]} fontSize={0.08} color="#000000" anchorX="center">
        AUTO 07:45
      </Text>
      {[0, 1, 2, 3, 4].map((_: unknown, i: number) => (
        <mesh key={i} position={[0.5, 1.5 - i * 0.12, 0.06]}>
          <boxGeometry args={[0.2, 0.05, 0.02]} />
          <meshStandardMaterial
            color={i === 0 ? '#67e8f9' : '#22c55e'}
            emissive={i === 0 ? '#0891b2' : '#15803d'}
            emissiveIntensity={0.8}
            toneMapped={false}
          />
        </mesh>
      ))}
      <Text position={[0, 1.95, 0.05]} fontSize={0.06} color="#1f2937" anchorX="center">
        YARD LINK
      </Text>
    </group>
  );
};

// Fuel tanks on cab sides
const FuelTank: React.FC<{ position: [number, number, number]; side: 'left' | 'right' }> = ({
  position,
  side,
}) => (
  <group position={position}>
    {/* Main tank cylinder */}
    <mesh rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.35, 0.35, 1.2, 16]} />
      <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
    </mesh>
    {/* End caps */}
    <mesh position={[side === 'right' ? 0.62 : -0.62, 0, 0]}>
      <sphereGeometry args={[0.35, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
    </mesh>
    {/* Fuel cap */}
    <mesh position={[0, 0.36, 0.15]}>
      <cylinderGeometry args={[0.08, 0.08, 0.05, 12]} />
      <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
    </mesh>
    {/* Mounting straps */}
    {[-0.35, 0.35].map((x, i) => (
      <mesh key={i} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.4, 0.03, 8, 24, Math.PI]} />
        <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
      </mesh>
    ))}
    {/* Fuel gauge (small circle) */}
    <mesh position={[0.3, 0.2, 0.3]} rotation={[0.3, 0, 0]}>
      <circleGeometry args={[0.06, 16]} />
      <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.3} />
    </mesh>
  </group>
);

// Air tanks under trailer
const AirTank: React.FC<{ position: [number, number, number] }> = ({ position }) => (
  <group position={position}>
    {/* Main tank cylinder */}
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.12, 0.12, 0.8, 12]} />
      <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.4} />
    </mesh>
    {/* End caps */}
    {[-0.4, 0.4].map((z, i) => (
      <mesh key={i} position={[0, 0, z]}>
        <sphereGeometry args={[0.12, 12, 12]} />
        <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.4} />
      </mesh>
    ))}
    {/* Valve */}
    <mesh position={[0, 0.13, 0]}>
      <cylinderGeometry args={[0.03, 0.03, 0.06, 8]} />
      <meshStandardMaterial color="#fbbf24" metalness={0.5} roughness={0.5} />
    </mesh>
    {/* Mounting bracket */}
    <mesh position={[0, 0.18, 0]}>
      <boxGeometry args={[0.3, 0.04, 0.6]} />
      <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
    </mesh>
  </group>
);

// Enhanced mudflap with company logo
const MudflapWithLogo: React.FC<{
  position: [number, number, number];
  company: string;
}> = ({ position, company }) => (
  <group position={position}>
    {/* Mudflap body */}
    <mesh>
      <boxGeometry args={[0.6, 0.7, 0.03]} />
      <meshStandardMaterial color="#1f2937" roughness={0.95} />
    </mesh>
    {/* Chrome trim top */}
    <mesh position={[0, 0.32, 0.02]}>
      <boxGeometry args={[0.58, 0.06, 0.01]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.1} />
    </mesh>
    {/* Logo */}
    {company === 'GRAIN CO' ? (
      <>
        <mesh position={[0, 0, 0.02]}>
          <circleGeometry args={[0.2, 12]} />
          <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.3} />
        </mesh>
        <Text
          position={[0, 0, 0.03]}
          fontSize={0.08}
          color="#7f1d1d"
          anchorX="center"
          anchorY="middle"
        >
          GC
        </Text>
      </>
    ) : (
      <>
        <mesh position={[0, 0, 0.02]}>
          <circleGeometry args={[0.2, 12]} />
          <meshStandardMaterial color="#3b82f6" metalness={0.7} roughness={0.3} />
        </mesh>
        <Text
          position={[0, 0, 0.03]}
          fontSize={0.08}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
        >
          FE
        </Text>
      </>
    )}
    {/* Reflective dots */}
    {[
      [-0.2, -0.25],
      [0.2, -0.25],
      [0, -0.28],
    ].map(([x, y], i) => (
      <mesh key={i} position={[x, y, 0.02]}>
        <circleGeometry args={[0.03, 8]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.3} />
      </mesh>
    ))}
  </group>
);

// Gross vehicle weight shown on each yard's weighbridge and its ticket kiosk.
// One value per yard so the two readouts agree; the simulation works in kg.
const SHIPPING_SCALE_WEIGHT_KG = 38_460;
const RECEIVING_SCALE_WEIGHT_KG = 41_920;
const formatScaleWeight = (weightKg: number): string => `${weightKg.toLocaleString('en-US')} KG`;

const WeightScale: React.FC<{
  position: [number, number, number];
  rotation?: number;
  weightKg: number;
}> = ({ position, rotation = 0, weightKg }) => {
  const displayRef = useRef<THREE.MeshStandardMaterial>(null);

  useEffect(() => {
    if (!displayRef.current) return;
    const id = `scale-${Math.random()}`;
    registerAnimation(id, 'pulse', displayRef.current, { speed: 10, min: 0.7, max: 0.9 });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 0.1, 0]}>
              <boxGeometry args={[4, 0.2, 12]} />
              <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.4} />
            </mesh>
            {[-1.5, -0.5, 0.5, 1.5].map((x, i) => (
              <mesh key={i} position={[x, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[0.8, 11]} />
                <meshStandardMaterial color="#64748b" metalness={0.5} roughness={0.6} />
              </mesh>
            ))}
            <mesh position={[0, 0.05, 6.5]} rotation={[0.1, 0, 0]}>
              <boxGeometry args={[4.2, 0.15, 1.5]} />
              <meshStandardMaterial color="#64748b" roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.05, -6.5]} rotation={[-0.1, 0, 0]}>
              <boxGeometry args={[4.2, 0.15, 1.5]} />
              <meshStandardMaterial color="#64748b" roughness={0.7} />
            </mesh>
            <group position={[3.5, 0, 0]}>
              <mesh position={[0, 1.5, 0]}>
                <boxGeometry args={[2, 3, 2.5]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
              </mesh>
              <mesh position={[0, 3.1, 0]}>
                <boxGeometry args={[2.4, 0.15, 2.9]} />
                <meshStandardMaterial color="#64748b" roughness={0.6} />
              </mesh>
              <mesh position={[1.01, 1.2, 0]}>
                <boxGeometry args={[0.05, 2.2, 0.9]} />
                <meshStandardMaterial color="#374151" roughness={0.6} />
              </mesh>
              <mesh position={[-1.3, 2.5, 0]}>
                <boxGeometry args={[0.1, 0.6, 1.2]} />
                <meshStandardMaterial color="#1f2937" roughness={0.8} />
              </mesh>
            </group>
          </>
        }
      >
        <group position={[1.299999952, -0.09950038, 0]}>
          <GeneratedModel asset="yardWeightScaleBody" />
        </group>
      </GeneratedBoundary>
      {artOn('D14') && <ScaleHutLivery position={[3.5, 0, 0]} />}
      <group position={[3.5, 0, 0]}>
        <mesh position={[-1.01, 1.8, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[1.8, 1.2]} />
          <meshStandardMaterial
            color="#1e3a5f"
            metalness={0.9}
            roughness={0.1}
            transparent
            opacity={0.8}
          />
        </mesh>
        <mesh position={[-1.36, 2.5, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[1, 0.5]} />
          <meshStandardMaterial
            ref={displayRef}
            color="#22c55e"
            emissive="#22c55e"
            emissiveIntensity={0.8}
          />
        </mesh>
        <Text
          position={[-1.38, 2.5, 0]}
          rotation={[0, -Math.PI / 2, 0]}
          fontSize={0.15}
          color="#000000"
          anchorX="center"
          anchorY="middle"
        >
          {formatScaleWeight(weightKg)}
        </Text>
      </group>
      <Text
        surface="painted"
        position={[0, 0.25, -7]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.4}
        color="#fbbf24"
        anchorX="center"
        anchorY="middle"
      >
        WEIGH STATION
      </Text>
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.8, 2, 24]} />
        <meshStandardMaterial
          color="#fbbf24"
          transparent
          opacity={0.5}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
          polygonOffsetUnits={POLYGON_OFFSET.standard.units}
        />
      </mesh>
    </group>
  );
};

// Landing gear legs - support trailer when detached from cab
const LandingGear: React.FC<{ position: [number, number, number] }> = ({ position }) => (
  <group position={position}>
    {/* Left leg assembly */}
    <group position={[-0.8, 0, 0]}>
      <mesh position={[0, 0.4, 0]}>
        <boxGeometry args={[0.12, 0.8, 0.15]} />
        <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.12, 0.15, 0.1, 12]} />
        <meshStandardMaterial color="#1f2937" roughness={0.8} />
      </mesh>
      <mesh position={[0.1, 0.6, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.02, 0.02, 0.15, 8]} />
        <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
    {/* Right leg assembly */}
    <group position={[0.8, 0, 0]}>
      <mesh position={[0, 0.4, 0]}>
        <boxGeometry args={[0.12, 0.8, 0.15]} />
        <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.12, 0.15, 0.1, 12]} />
        <meshStandardMaterial color="#1f2937" roughness={0.8} />
      </mesh>
      <mesh position={[-0.1, 0.6, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.02, 0.02, 0.15, 8]} />
        <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
    {/* Cross beam */}
    <mesh position={[0, 0.75, 0]}>
      <boxGeometry args={[1.8, 0.1, 0.12]} />
      <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
    </mesh>
  </group>
);

// DEF (Diesel Exhaust Fluid) tank - smaller blue tank
const DEFTank: React.FC<{ position: [number, number, number]; side: 'left' | 'right' }> = ({
  position,
  side,
}) => (
  <group position={position}>
    <mesh rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.18, 0.18, 0.5, 12]} />
      <meshStandardMaterial color="#2563eb" metalness={0.5} roughness={0.4} />
    </mesh>
    <mesh position={[side === 'right' ? 0.27 : -0.27, 0, 0]}>
      <sphereGeometry args={[0.18, 12, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshStandardMaterial color="#2563eb" metalness={0.5} roughness={0.4} />
    </mesh>
    <mesh position={[0, 0.19, 0]}>
      <cylinderGeometry args={[0.05, 0.05, 0.04, 10]} />
      <meshStandardMaterial color="#1d4ed8" metalness={0.6} roughness={0.3} />
    </mesh>
    <Text position={[0, 0, 0.19]} fontSize={0.06} color="#ffffff" anchorX="center" anchorY="middle">
      DEF
    </Text>
  </group>
);

// CB Antenna on cab roof
const CBAntennaComponent: React.FC<{ position: [number, number, number] }> = ({ position }) => (
  <group position={position}>
    <mesh>
      <cylinderGeometry args={[0.04, 0.05, 0.06, 8]} />
      <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
    </mesh>
    <mesh position={[0, 0.15, 0]}>
      <cylinderGeometry args={[0.02, 0.02, 0.25, 8]} />
      <meshStandardMaterial color="#1f2937" metalness={0.8} roughness={0.2} />
    </mesh>
    <mesh position={[0, 0.6, 0]}>
      <cylinderGeometry args={[0.008, 0.015, 0.9, 6]} />
      <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.1} />
    </mesh>
    <mesh position={[0, 1.08, 0]}>
      <sphereGeometry args={[0.02, 8, 8]} />
      <meshStandardMaterial color="#ef4444" roughness={0.6} />
    </mesh>
  </group>
);

// Sun visor above windshield
const SunVisor: React.FC<{ position: [number, number, number]; color: string }> = ({
  position,
  color,
}) => (
  <group position={position}>
    <mesh rotation={[0.4, 0, 0]}>
      <boxGeometry args={[2.5, 0.05, 0.5]} />
      <meshStandardMaterial color={color} metalness={0.4} roughness={0.6} />
    </mesh>
    {[-1, 1].map((x, i) => (
      <mesh key={i} position={[x, -0.1, 0.15]} rotation={[0.2, 0, 0]}>
        <boxGeometry args={[0.08, 0.25, 0.05]} />
        <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
      </mesh>
    ))}
    <mesh position={[0, -0.03, 0.26]} rotation={[0.4, 0, 0]}>
      <boxGeometry args={[2.52, 0.02, 0.03]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.1} />
    </mesh>
  </group>
);

// Yard Jockey / Spotter Truck
const YardJockey: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => {
  const jockeyRef = useRef<THREE.Group>(null);
  const animId = useRef(`yardjockey-${Math.random().toString(36).substr(2, 9)}`);

  // The spotter shuttles forward and back along its own axis. The body faces
  // local +Z, so the inner group turns it onto the travel axis (outer X).
  useEffect(() => {
    const id = animId.current;
    registerAnimation(id, 'custom', null, {}, (time) => {
      if (jockeyRef.current) {
        jockeyRef.current.position.x = Math.sin(time * 0.15) * 8;
      }
    });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <group ref={jockeyRef} rotation={[0, Math.PI / 2, 0]}>
        <GeneratedBoundary
          fallback={
            <>
              <mesh position={[0, 1.3, 0]}>
                <boxGeometry args={[2, 1.6, 2.5]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.4} roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.9, -0.5]}>
                <cylinderGeometry args={[0.5, 0.5, 0.1, 12]} />
                <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
              </mesh>
              {[
                [-0.9, 0.8],
                [0.9, 0.8],
                [-0.9, -0.6],
                [0.9, -0.6],
              ].map(([x, z], i) => (
                <mesh key={i} position={[x, 0.4, z]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.4, 0.4, 0.25, 12]} />
                  <meshStandardMaterial color="#1f2937" roughness={0.7} />
                </mesh>
              ))}
            </>
          }
        >
          <group position={[0, -6e-9, 0]}>
            <GeneratedModel asset="yardJockeyBody" />
          </group>
        </GeneratedBoundary>
        <mesh position={[0, 1.55, 1.26]} rotation={[0, 0, 0]}>
          <planeGeometry args={[1.7, 1]} />
          <meshStandardMaterial color="#1e3a5f" metalness={0.9} roughness={0.1} />
        </mesh>
        <mesh position={[0, 2.2, 0]}>
          <cylinderGeometry args={[0.1, 0.1, 0.15, 8]} />
          <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={0.8} />
        </mesh>
        <Text
          position={[1.01, 1.3, 0]}
          rotation={[0, Math.PI / 2, 0]}
          fontSize={0.25}
          color="#1f2937"
          anchorX="center"
          anchorY="middle"
        >
          YARD
        </Text>
      </group>
    </group>
  );
};

// Tire Inspection Area
const TireInspectionArea: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <>
          <mesh position={[0, 0.05, 0]}>
            <boxGeometry args={[4, 0.1, 8]} />
            <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
          </mesh>
          {[-3, -2, -1, 0, 1, 2, 3].map((z, i) => (
            <mesh key={i} position={[0, 0.11, z]}>
              <boxGeometry args={[3.8, 0.02, 0.15]} />
              <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
            </mesh>
          ))}
          {[-2.2, 2.2].map((x, i) => (
            <group key={i} position={[x, 0, 0]}>
              <mesh position={[0, 0.5, -3.5]}>
                <cylinderGeometry args={[0.04, 0.04, 1, 8]} />
                <meshStandardMaterial color="#fbbf24" roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.5, 3.5]}>
                <cylinderGeometry args={[0.04, 0.04, 1, 8]} />
                <meshStandardMaterial color="#fbbf24" roughness={0.6} />
              </mesh>
              <mesh position={[0, 1, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.03, 0.03, 7, 8]} />
                <meshStandardMaterial color="#fbbf24" roughness={0.6} />
              </mesh>
            </group>
          ))}
          <group position={[3, 0, 0]}>
            <mesh position={[0, 1.2, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 2.4, 8]} />
              <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
            </mesh>
            <mesh position={[0, 2.3, 0.06]}>
              <boxGeometry args={[1.2, 0.6, 0.05]} />
              <meshStandardMaterial color="#1e40af" roughness={0.5} />
            </mesh>
          </group>
          <group position={[-3, 0, 0]}>
            <mesh position={[0, 0.6, 0]}>
              <boxGeometry args={[0.6, 1.2, 0.4]} />
              <meshStandardMaterial color="#dc2626" roughness={0.6} />
            </mesh>
          </group>
        </>
      }
    >
      <group position={[0.149999976, -4.8e-8, 0]}>
        <GeneratedModel asset="yardTireInspectionBody" />
      </group>
    </GeneratedBoundary>
    <group position={[3, 0, 0]}>
      <Text
        position={[0, 2.35, 0.09]}
        fontSize={0.12}
        color="#ffffff"
        anchorX="center"
        anchorY="middle"
      >
        TIRE CHECK
      </Text>
      <Text
        position={[0, 2.2, 0.09]}
        fontSize={0.08}
        color="#fef3c7"
        anchorX="center"
        anchorY="middle"
      >
        REQUIRED
      </Text>
    </group>
  </group>
);

// Fuel Island / Pump Station
const FuelIsland: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <>
          <mesh position={[0, 0.15, 0]}>
            <boxGeometry args={[3, 0.3, 8]} />
            <meshStandardMaterial color="#fbbf24" roughness={0.7} />
          </mesh>
          {[-2, 2].map((z, i) => (
            <group key={i} position={[0, 0, z]}>
              <mesh position={[0, 1.1, 0]}>
                <boxGeometry args={[0.8, 1.8, 0.6]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 4.5, 0]}>
            <boxGeometry args={[6, 0.2, 10]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
          </mesh>
          {[
            [-2.5, -4],
            [-2.5, 4],
            [2.5, -4],
            [2.5, 4],
          ].map(([x, z], i) => (
            <mesh key={i} position={[x, 2.3, z]}>
              <cylinderGeometry args={[0.1, 0.1, 4.3, 8]} />
              <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
            </mesh>
          ))}
          <mesh position={[0, 5.5, 0]}>
            <boxGeometry args={[3, 1.5, 0.2]} />
            <meshStandardMaterial color="#1f2937" roughness={0.6} />
          </mesh>
        </>
      }
    >
      <group position={[0, -6e-9, 0]}>
        <GeneratedModel asset="yardFuelIslandBody" />
      </group>
    </GeneratedBoundary>
    {[-2, 2].map((z, i) => (
      <group key={i} position={[0, 0, z]}>
        <mesh position={[0.41, 1.4, 0]}>
          <boxGeometry args={[0.02, 0.4, 0.5]} />
          <meshStandardMaterial color="#1f2937" emissive="#22c55e" emissiveIntensity={0.3} />
        </mesh>
      </group>
    ))}
    {/* ART D18: the two texts go when D18 is on for good. */}
    {artOn('D18') ? (
      <DieselShelterRoof />
    ) : (
      <>
        <Text
          position={[0, 5.8, 0.11]}
          fontSize={0.4}
          color="#22c55e"
          anchorX="center"
          anchorY="middle"
        >
          DIESEL
        </Text>
        <Text
          position={[0, 5.3, 0.11]}
          fontSize={0.35}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
        >
          FLEET ONLY
        </Text>
      </>
    )}
  </group>
);

// Guard Shack at Entrance Gate
const GuardShack: React.FC<{
  position: [number, number, number];
  rotation?: number;
  gateOpen: boolean;
}> = ({ position, rotation = 0, gateOpen }) => {
  const gateRef = useRef<THREE.Group>(null);
  const guardId = useId();
  const gateMaterialRef = useRef<THREE.MeshStandardMaterial>(null);

  useLayoutEffect(() => {
    if (gateMaterialRef.current)
      applyWorldSurface(gateMaterialRef.current, 'painted', { objectSpace: 1 });
  }, []);

  useEffect(() => {
    if (!gateRef.current) return;
    const animationId = `guard-${guardId}`;
    registerAnimation(animationId, 'lerp', gateRef.current, {
      target: gateOpen ? -Math.PI / 2 : 0,
      speed: 0.07,
      property: 'rotation',
      axis: 'y',
    });
    return () => unregisterAnimation(animationId);
  }, [gateOpen, guardId]);
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 1.4, 0]}>
              <boxGeometry args={[3, 2.8, 3]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
            </mesh>
            <mesh position={[0, 3, 0]}>
              <boxGeometry args={[3.5, 0.2, 3.5]} />
              <meshStandardMaterial color="#64748b" roughness={0.5} />
            </mesh>
            <mesh position={[0, 1.1, -1.51]}>
              <boxGeometry args={[0.9, 2, 0.05]} />
              <meshStandardMaterial color="#374151" roughness={0.6} />
            </mesh>
            <group position={[3, 0, 0]}>
              <mesh position={[0, 1, 0]}>
                <boxGeometry args={[0.4, 2, 0.4]} />
                <meshStandardMaterial color="#dc2626" roughness={0.6} />
              </mesh>
            </group>
            <group position={[-3, 0, 0]}>
              <mesh position={[0, 1.5, 0]}>
                <cylinderGeometry args={[0.04, 0.04, 3, 8]} />
                <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
              </mesh>
              <mesh position={[0, 2.8, 0]} rotation={[0, 0, Math.PI / 8]}>
                <cylinderGeometry args={[0.4, 0.4, 0.05, 8]} />
                <meshStandardMaterial color="#dc2626" roughness={0.5} />
              </mesh>
            </group>
          </>
        }
      >
        <group position={[-0.089559436, 0, 0]}>
          <GeneratedModel asset="yardGuardShackBody" />
        </group>
      </GeneratedBoundary>
      {[
        [1.51, 0],
        [-1.51, 0],
        [0, 1.51],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.6, z]} rotation={[0, i < 2 ? Math.PI / 2 : 0, 0]}>
          <planeGeometry args={[2, 1.2]} />
          <meshStandardMaterial
            color="#1e3a5f"
            metalness={0.9}
            roughness={0.1}
            transparent
            opacity={0.8}
          />
        </mesh>
      ))}
      <mesh position={[0, 3.3, 1.5]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
        <boxGeometry args={[0.3, 0.2, 0.3]} />
      </mesh>
      {/* The shack's porch light is mounted by the yard (GUARD_SHACK_LAMP_*), not
          here: this component lives inside YardDetailLOD, and a point light that
          mounted with camera distance would change the scene's light count. */}
      <ExteriorLampPool radius={5.5} />
      <group
        ref={gateRef}
        name="guard-shack-gate-pivot"
        position={[3, 1.1, 0]}
        userData={{ dynamic: true, noStaticBatch: true }}
      >
        <mesh position={[2.5, 0, 0]}>
          <boxGeometry args={[5, 0.15, 0.1]} />
          <meshStandardMaterial ref={gateMaterialRef} color="#dc2626" roughness={0.6} />
        </mesh>
      </group>
      <group position={[-3, 0, 0]}>
        <Text
          position={[0, 2.8, 0.03]}
          fontSize={0.15}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
        >
          STOP
        </Text>
      </group>
      <Text
        position={[0, 2.5, 1.52]}
        fontSize={0.25}
        color="#1e40af"
        anchorX="center"
        anchorY="middle"
      >
        SECURITY
      </Text>
    </group>
  );
};

const SIGN_BACK_GEOMETRY = signBackGeometry();
const SIGN_BACK_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#8a9296',
  metalness: 0.3,
  roughness: 0.55,
});

// No Idling sign component
const NoIdlingSign: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => (
  <group position={position} rotation={[0, rotation, 0]}>
    {/* Post */}
    <mesh position={[0, 1.2, 0]}>
      <cylinderGeometry args={[0.05, 0.05, 2.4, 8]} />
      <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
    </mesh>
    {/* Sign board */}
    <mesh position={[0, 2.2, 0.03]}>
      <boxGeometry args={[0.8, 0.6, 0.05]} />
      <meshStandardMaterial color="#ffffff" roughness={0.5} />
    </mesh>
    {/* Its back: bare metal, two channels and the clamps round the post. */}
    {artOn('finYard') && (
      <mesh
        geometry={SIGN_BACK_GEOMETRY}
        material={SIGN_BACK_MATERIAL}
        position={[0, 2.2, 0]}
        dispose={null}
      />
    )}
    {/* Red circle with slash */}
    <mesh position={[0, 2.2, 0.06]}>
      <ringGeometry args={[0.18, 0.22, 24]} />
      <meshStandardMaterial color="#dc2626" />
    </mesh>
    {/* Slash */}
    <mesh position={[0, 2.2, 0.065]} rotation={[0, 0, Math.PI / 4]}>
      <boxGeometry args={[0.4, 0.04, 0.01]} />
      <meshStandardMaterial color="#dc2626" />
    </mesh>
    {/* A label 1 cm off the board face (0.055), so 5 mm in front of the
        ring: at the ring's depth its glyph quads lay on the ring's bottom. */}
    <Text
      position={[0, 1.95, 0.055 + SURFACE_LAYERS.label]}
      fontSize={0.08}
      color="#1f2937"
      anchorX="center"
      anchorY="middle"
    >
      NO IDLING
    </Text>
    <Text
      position={[0, 1.85, 0.06]}
      fontSize={0.06}
      color="#6b7280"
      anchorX="center"
      anchorY="middle"
    >
      ENGINE AUTO-STOP
    </Text>
  </group>
);

const SECTIONAL_DOOR_GEOMETRY = buildSectionalDoorGeometry();

const DOCK_SURFACE_GEOMETRY = {
  bumper: new THREE.BoxGeometry(0.8, 0.4, 0.27),
  side: new THREE.BoxGeometry(0.3, 3.5, 3),
  top: new THREE.BoxGeometry(4.1, 0.3, 3),
  leveler: new THREE.BoxGeometry(8, 0.15, 4),
};

// Roll-up dock door component
export const RollUpDoor: React.FC<{
  position: [number, number, number];
  isOpen: boolean;
}> = ({ position, isOpen }) => {
  const doorRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    if (!doorRef.current) return;
    const posId = `door-pos-${Math.random()}`;
    const scaleId = `door-scale-${Math.random()}`;

    // Lerp Position Y
    registerAnimation(posId, 'lerp', doorRef.current, {
      target: isOpen ? 4.5 : 2,
      property: 'position',
      axis: 'y',
      speed: 0.05,
    });

    // Lerp Scale Y
    registerAnimation(scaleId, 'lerp', doorRef.current, {
      target: isOpen ? 0.2 : 1,
      property: 'scale',
      axis: 'y',
      speed: 0.05,
    });

    return () => {
      unregisterAnimation(posId);
      unregisterAnimation(scaleId);
    };
  }, [isOpen]);

  return (
    <group position={position}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[-4.7, 2.5, 0]}>
              <boxGeometry args={[0.3, 5, 0.2]} />
              <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
            </mesh>
            <mesh position={[4.7, 2.5, 0]}>
              <boxGeometry args={[0.3, 5, 0.2]} />
              <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
            </mesh>
            <mesh position={[0, 5.1, 0]}>
              <boxGeometry args={[9.7, 0.3, 0.2]} />
              <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
            </mesh>
            {[-1.5, -0.5, 0.5, 1.5].map((y, i) => (
              <mesh key={i} position={[0, y + 2, 0.18]}>
                <boxGeometry args={[8.8, 0.05, 0.01]} />
                <meshStandardMaterial color="#475569" />
              </mesh>
            ))}
          </>
        }
      >
        <group position={[0, 0, 0.0425]}>
          <GeneratedModel asset="dockDoorFrame" />
        </group>
      </GeneratedBoundary>
      {/* A sectional leaf (panels, joints, pressed ribs) in painted steel. The
          authored `dockDoorPanel` was a box with a faint normal map, and in a
          0.6-metalness slate it read as a flat pale-blue mirror of the sky. */}
      <mesh
        ref={doorRef}
        position={[0, 2, 0.1]}
        geometry={SECTIONAL_DOOR_GEOMETRY}
        material={SECTIONAL_LEAF_MATERIAL}
        userData={{ noStaticBatch: true }}
      />
    </group>
  );
};

/** Shelter fabric folds: a shade lighter than the pad, so each fold catches light. */
/**
 * Dock rubber and shelter fabric, read in the hall's noon shadow. Both were
 * #1f2937 at roughness 0.95: a blue slate at a linear albedo of ~0.02, on navy
 * shelters under a blue sky fill, so pads and bumpers vanished into the shade
 * (runtime-triage-20261106 markings, receiving). Neutral charcoal at a dusty
 * rubber/PVC albedo (~0.06-0.08 linear), a step apart so the bumper separates
 * from the pad it sits against, and roughness low enough that the generated
 * normal atlas's bevels and ribs catch a sheen.
 */
const DOCK_RUBBER_FINISH = { color: '#454649', roughness: 0.66, metalness: 0 } as const;
const DOCK_SHELTER_FABRIC_FINISH = { color: '#4d5054', roughness: 0.84, metalness: 0 } as const;
const SHELTER_PLEAT_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'dock-shelter-pleat',
  color: '#585b60',
  roughness: 0.84,
  metalness: 0,
});
const SHELTER_STRIPE_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'dock-shelter-guide-stripe',
  color: '#d9b021',
  roughness: 0.8,
  metalness: 0,
});
const SHELTER_UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/**
 * The folds on one shelter pad, as one instanced draw. A child of the pad, so
 * it compresses with it; kept out of the static batch for the same reason.
 */
const ShelterFolds: React.FC<{ parts: readonly ShelterPart[] }> = ({ parts }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    parts.forEach(({ position, scale }, index) => {
      dummy.position.set(...position);
      dummy.scale.set(...scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts]);
  return (
    <instancedMesh
      ref={ref}
      args={[SHELTER_UNIT_BOX, SHELTER_PLEAT_MATERIAL, parts.length]}
      receiveShadow
      userData={{ noStaticBatch: true }}
    />
  );
};

const ShelterGuideStripe: React.FC = () => (
  <mesh
    geometry={SHELTER_UNIT_BOX}
    material={SHELTER_STRIPE_MATERIAL}
    position={[...DOCK_SHELTER_GUIDE_STRIPE.position]}
    scale={[...DOCK_SHELTER_GUIDE_STRIPE.scale]}
    userData={{ noStaticBatch: true }}
  />
);

// Dock shelter (compresses against trailer)
export const DockShelter: React.FC<{
  position: [number, number, number];
  isCompressed: boolean;
}> = ({ position, isCompressed }) => {
  const topRef = useRef<THREE.Mesh>(null);
  const leftRef = useRef<THREE.Mesh>(null);
  const rightRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    const targetZ = isCompressed ? 0.5 : 1.5;
    const speed = 0.05;
    const ids: string[] = [];

    if (topRef.current) {
      const id = `shelter-top-${Math.random()}`;
      registerAnimation(id, 'lerp', topRef.current, {
        target: targetZ,
        property: 'position',
        axis: 'z',
        speed,
      });
      ids.push(id);
    }
    if (leftRef.current) {
      const id = `shelter-left-${Math.random()}`;
      registerAnimation(id, 'lerp', leftRef.current, {
        target: targetZ,
        property: 'position',
        axis: 'z',
        speed,
      });
      ids.push(id);
    }
    if (rightRef.current) {
      const id = `shelter-right-${Math.random()}`;
      registerAnimation(id, 'lerp', rightRef.current, {
        target: targetZ,
        property: 'position',
        axis: 'z',
        speed,
      });
      ids.push(id);
    }

    return () => ids.forEach((id) => unregisterAnimation(id));
  }, [isCompressed]);

  return (
    <group position={position}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[-2.35, 2, 0]}>
              <boxGeometry args={[0.1, 4, 0.2]} />
              <meshStandardMaterial color="#fbbf24" />
            </mesh>
            <mesh position={[2.35, 2, 0]}>
              <boxGeometry args={[0.1, 4, 0.2]} />
              <meshStandardMaterial color="#fbbf24" />
            </mesh>
            <mesh position={[0, 4.05, 0]}>
              <boxGeometry args={[4.8, 0.1, 0.2]} />
              <meshStandardMaterial color="#fbbf24" />
            </mesh>
          </>
        }
      >
        <group position={[0, 0, 0]}>
          <GeneratedModel asset="dockShelterFrame" />
        </group>
      </GeneratedBoundary>
      <mesh ref={leftRef} position={[-2.2, 2, 1.5]} userData={{ noStaticBatch: true }}>
        <GeneratedBoundary fallback={<boxGeometry args={[0.3, 3.5, 3]} />}>
          <GeneratedGeometrySurface
            asset="dockShelterSide"
            original={DOCK_SURFACE_GEOMETRY.side}
            meshRef={leftRef}
          />
        </GeneratedBoundary>
        <meshStandardMaterial {...DOCK_SHELTER_FABRIC_FINISH} />
        <ShelterFolds parts={DOCK_SHELTER_SIDE_PLEATS} />
        <ShelterGuideStripe />
      </mesh>
      <mesh ref={rightRef} position={[2.2, 2, 1.5]} userData={{ noStaticBatch: true }}>
        <GeneratedBoundary fallback={<boxGeometry args={[0.3, 3.5, 3]} />}>
          <GeneratedGeometrySurface
            asset="dockShelterSide"
            original={DOCK_SURFACE_GEOMETRY.side}
            meshRef={rightRef}
          />
        </GeneratedBoundary>
        <meshStandardMaterial {...DOCK_SHELTER_FABRIC_FINISH} />
        <ShelterFolds parts={DOCK_SHELTER_SIDE_PLEATS} />
        <ShelterGuideStripe />
      </mesh>
      <mesh ref={topRef} position={[0, 3.8, 1.5]} userData={{ noStaticBatch: true }}>
        <GeneratedBoundary fallback={<boxGeometry args={[4.1, 0.3, 3]} />}>
          <GeneratedGeometrySurface
            asset="dockShelterTop"
            original={DOCK_SURFACE_GEOMETRY.top}
            meshRef={topRef}
          />
        </GeneratedBoundary>
        <meshStandardMaterial {...DOCK_SHELTER_FABRIC_FINISH} />
        <ShelterFolds parts={DOCK_SHELTER_HEAD_PLEATS} />
      </mesh>
    </group>
  );
};

// Headlight beam (light cone)
const HeadlightBeam: React.FC<{
  position: [number, number, number];
  rotation: [number, number, number];
  isOn: boolean;
}> = ({ position, rotation, isOn }) => {
  return (
    <group position={position} rotation={rotation}>
      {/* Cone rotated to point forward (Z direction) - tip at light source, base spreading forward */}
      <mesh visible={isOn} position={[0, 0, 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[1.5, 4, 8, 1, true]} />
        <meshBasicMaterial
          color="#fef3c7"
          transparent
          opacity={0.08}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <spotLight
        position={[0, 0, 0]}
        target-position={[0, 0, 5]}
        angle={0.4}
        penumbra={0.5}
        intensity={isOn ? 5 : 0}
        distance={20}
        color="#fef3c7"
      />
    </group>
  );
};

// License plate component
const LicensePlate: React.FC<{
  position: [number, number, number];
  rotation?: [number, number, number];
  plateNumber: string;
}> = ({ position, rotation = [0, 0, 0], plateNumber }) => (
  <group position={position} rotation={rotation}>
    {/* Plate background */}
    <mesh>
      <boxGeometry args={[0.8, 0.4, 0.02]} />
      <meshStandardMaterial color="#ffffff" roughness={0.3} />
    </mesh>
    {/* State name */}
    <Text
      position={[0, 0.12, 0.015]}
      fontSize={0.06}
      color="#1e40af"
      anchorX="center"
      anchorY="middle"
    >
      ILLINOIS
    </Text>
    {/* Plate number */}
    <Text
      position={[0, -0.02, 0.015]}
      fontSize={0.12}
      color="#1f2937"
      anchorX="center"
      anchorY="middle"
      letterSpacing={0.05}
    >
      {plateNumber}
    </Text>
    {/* DOT number */}
    <Text
      position={[0, -0.14, 0.015]}
      fontSize={0.04}
      color="#64748b"
      anchorX="center"
      anchorY="middle"
    >
      DOT 1234567
    </Text>
  </group>
);

// Dock status light. This is the yard-facing exterior lamp (lens toward the
// truck): red means stay, the trailer is restrained; green means the bay is
// clear to move.
// Mounted 2 cm proud of the door line (z -1.78, door at -1.8): centred on it,
// the 0.2 m housing shared both faces with the generated 0.2 m door frame.
const DockStatusLight: React.FC<{
  position: [number, number, number];
  isRestrained: boolean;
}> = ({ position, isRestrained }) => {
  const yardLampsEnabled = useYardLampsEnabled();
  const lampColour = isRestrained ? '#ef4444' : '#22c55e';
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[0.4, 0.6, 0.2]} />
        <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.11]} userData={{ noStaticBatch: true }}>
        <circleGeometry args={[0.15, 16]} />
        <meshStandardMaterial color={lampColour} emissive={lampColour} emissiveIntensity={0.8} />
      </mesh>
      {yardLampsEnabled && (
        <pointLight position={[0, 0, 0.3]} color={lampColour} intensity={2} distance={5} />
      )}
    </group>
  );
};

/**
 * The dock deck: the leveler plate at trailer-bed height from the door to the
 * bumper face, and its lip (constants/dockLoading). A forklift on the hall
 * floor lifts the pallet onto it at the trailer's tail. The 8 x 4 m generated
 * plate and lip are scaled to the deck; the lip swings out when deployed.
 */
const DOCK_DECK_LENGTH = DOCK_DECK.farU - DOCK_DECK.nearU;
/** With the folding lip (B14) the middle block goes: the lip hangs where it stood. */
const SIDE_BUMPER_BLOCKS = DOCK_BUMPER_BLOCKS.filter((block) => block.x !== 0);
/** With the dock wall (B14) the shelter's head pad clears the trailer's roof instead of crossing it. */
const DOCK_SHELTER_LIFT = 0.7;
const DockLeveler: React.FC<{ isDeployed: boolean }> = ({ isDeployed }) => {
  const levelerRef = useRef<THREE.Mesh>(null);
  const lipRef = useRef<THREE.Group>(null);

  useEffect(() => {
    if (!lipRef.current) return;
    const id = `leveler-lip-${Math.random()}`;
    registerAnimation(id, 'lerp', lipRef.current, {
      target: isDeployed ? DOCK_LEVELER_LIP.deployedAngle : DOCK_LEVELER_LIP.stowedAngle,
      property: 'rotation',
      axis: 'x',
      speed: 0.05,
    });

    return () => unregisterAnimation(id);
  }, [isDeployed]);

  return (
    <group>
      <group
        ref={lipRef}
        position={[0, DOCK_DECK.topY - DOCK_DECK.thickness, DOCK_DECK.farU]}
        rotation={[DOCK_LEVELER_LIP.stowedAngle, 0, 0]}
      >
        <GeneratedBoundary
          fallback={
            <mesh position={[0, DOCK_LEVELER_LIP.thickness / 2, DOCK_LEVELER_LIP.depth / 2]}>
              <boxGeometry
                args={[DOCK_LEVELER_LIP.width, DOCK_LEVELER_LIP.thickness, DOCK_LEVELER_LIP.depth]}
              />
              <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
            </mesh>
          }
        >
          {/* The generated lip is 8 x 0.1 x 0.3 m, its underside at its origin. */}
          <group
            position={[0, 0, DOCK_LEVELER_LIP.depth / 2]}
            scale={[
              DOCK_LEVELER_LIP.width / 8,
              DOCK_LEVELER_LIP.thickness / 0.1,
              DOCK_LEVELER_LIP.depth / 0.3,
            ]}
          >
            <GeneratedModel asset="dockLevelerLip" />
          </group>
        </GeneratedBoundary>
      </group>
      <mesh
        ref={levelerRef}
        position={[
          0,
          DOCK_DECK.topY - DOCK_DECK.thickness / 2,
          DOCK_DECK.nearU + DOCK_DECK_LENGTH / 2,
        ]}
        scale={[DOCK_DECK.width / 8, DOCK_DECK.thickness / 0.15, DOCK_DECK_LENGTH / 4]}
        userData={{ noStaticBatch: true }}
      >
        <GeneratedBoundary fallback={<boxGeometry args={[8, 0.15, 4]} />}>
          <GeneratedGeometrySurface
            asset="dockLevelerPlate"
            original={DOCK_SURFACE_GEOMETRY.leveler}
            meshRef={levelerRef}
          />
        </GeneratedBoundary>
        <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  );
};

// One reusable telemetry snapshot per dock. The registry copies the fields into
// its own entry on publish, so mutating these each frame allocates nothing.
const createTruckTelemetrySnapshot = (
  dock: 'shipping' | 'receiving'
): VehicleTelemetrySnapshot => ({
  id: `${dock}-truck`,
  type: 'truck',
  speedMps: 0,
  steeringRadians: 0,
  phase: 'entering',
  stopReason: 'scheduled',
  articulationRadians: 0,
  transferReady: false,
});
const TRUCK_TELEMETRY_SNAPSHOTS = {
  shipping: createTruckTelemetrySnapshot('shipping'),
  receiving: createTruckTelemetrySnapshot('receiving'),
} as const;

// Only the flags the dock render actually reads: each change re-renders the
// whole TruckBay tree, so nothing is tracked here that nothing consumes.
interface DockVisualState {
  readonly doorsOpen: boolean;
  readonly gateOpen: boolean;
  readonly chocksDeployed: boolean;
  readonly dockLocked: boolean;
  readonly levelerDeployed: boolean;
}

const getBenchmarkTruckPhase = (scene: string, dock: 'shipping' | 'receiving'): TruckPhase => {
  if (scene === 'shipping' && dock === 'shipping') return 'turning_in';
  if (scene === 'receiving' && dock === 'receiving') return 'backing';
  return 'entering';
};

const isTruckPhysicallyDocked = (state: TruckAnimState): boolean =>
  state.active && (state.phase === 'docked' || state.phase === 'preparing_to_leave');

const isTruckTransferReady = (state: TruckAnimState): boolean =>
  state.phase === 'docked' &&
  state.servicePhase === 'transfer' &&
  state.parkingBrake &&
  state.chocksDeployed &&
  state.dockLocked &&
  state.levelerDeployed &&
  state.doorsOpen;

const getTruckLifecycle = (state: TruckAnimState): TruckLifecyclePhase => {
  if (!state.active) return 'scheduled';
  if (isTruckTransferReady(state)) return 'servicing';
  if (isTruckPhysicallyDocked(state)) return 'docked';
  if (
    state.phase === 'pulling_out' ||
    state.phase === 'turning_out' ||
    state.phase === 'accelerating' ||
    state.phase === 'leaving'
  ) {
    return 'departing';
  }
  return 'approaching';
};

const getDockVisualState = (state: TruckAnimState): DockVisualState => ({
  doorsOpen: state.doorsOpen,
  gateOpen: isTruckGateOpenPhase(state.phase),
  chocksDeployed: state.chocksDeployed,
  dockLocked: state.dockLocked,
  levelerDeployed: state.levelerDeployed,
});

const dockVisualChanged = (prior: DockVisualState, next: DockVisualState): boolean =>
  prior.doorsOpen !== next.doorsOpen ||
  prior.gateOpen !== next.gateOpen ||
  prior.chocksDeployed !== next.chocksDeployed ||
  prior.dockLocked !== next.dockLocked ||
  prior.levelerDeployed !== next.levelerDeployed;

export const TruckBay: React.FC = () => {
  // ART B14: the old door, plate and hung fittings go when B14 is on for good.
  const dockWall = useArtSwitch('B14');
  const grainIn = useArtSwitch('D6');
  const paintPlain = artOn('finPaving');
  // ART A15dock: the hung lamps, mirrors and laser boxes go when A15dock is on for good.
  const dockFitted = useArtSwitch('A15dock') || dockWall;
  const whiteCentres = useArtSwitch('D16');
  // The thin line ran on into the tunnels beside the road's own dashes (A9).
  const oneCentreLine = useArtSwitch('A9') || whiteCentres;
  const yardGroundOn = useArtSwitch('D20');
  const groundFineOn = useArtSwitch('D13');
  const shunting = useArtSwitch('D5');
  const washMoved = useArtSwitch('D8');
  // ART D18, D14: the old furniture, places and slate blue go when these are on for good.
  const stationsOn = useArtSwitch('D18');
  const liveryOn = useArtSwitch('D14');
  const mastPaint = liveryOn
    ? { color: MILL_LIVERY.greenDeep, metalness: 0.1, roughness: 0.55 }
    : { color: '#64748b', metalness: 0.7, roughness: 0.3 };
  // The second weighbridge makes way for the wash's lorry.
  const scaleZ = 50 + (washMoved ? WASH_SCALE_SHIFT_Z : 0);
  // Engines follow the yard clock, not the line setpoint (see tickTrucks).
  const clockRunning = useGameSimulationStore((state) => state.gameSpeed > 0);
  // The controllers and poses that seed the refs below are built once, not on
  // every TruckBay render.
  const [
    {
      initialShippingController,
      initialReceivingController,
      initialShippingState,
      initialReceivingState,
    },
  ] = useState(() => {
    const runtimeMode = getRuntimeMode();
    const shipping = createTruckController(
      'shipping',
      true,
      runtimeMode.benchmark
        ? getBenchmarkTruckPhase(runtimeMode.benchmarkScene, 'shipping')
        : 'entering'
    );
    const receiving = createTruckController(
      'receiving',
      true,
      runtimeMode.benchmark
        ? getBenchmarkTruckPhase(runtimeMode.benchmarkScene, 'receiving')
        : 'entering'
    );
    return {
      initialShippingController: shipping,
      initialReceivingController: receiving,
      initialShippingState: getTruckControllerPose(shipping),
      initialReceivingState: getTruckControllerPose(receiving),
    };
  });
  const shippingTruckRef = useRef<THREE.Group>(null);
  const receivingTruckRef = useRef<THREE.Group>(null);
  const shippingStateRef = useRef<TruckPhase>(initialShippingState.phase);
  const receivingStateRef = useRef<TruckPhase>(initialReceivingState.phase);
  const shippingServicePhaseRef = useRef(initialShippingState.servicePhase);
  const receivingServicePhaseRef = useRef(initialReceivingState.servicePhase);
  const [shippingDockVisual, setShippingDockVisual] = useState(() =>
    getDockVisualState(initialShippingState)
  );
  const [receivingDockVisual, setReceivingDockVisual] = useState(() =>
    getDockVisualState(initialReceivingState)
  );
  const shippingDockVisualRef = useRef(shippingDockVisual);
  const receivingDockVisualRef = useRef(receivingDockVisual);
  const shippingLocked = shippingDockVisual.dockLocked;
  const receivingLocked = receivingDockVisual.dockLocked;
  const backupBeeperRef = useRef<{ shipping: boolean; receiving: boolean }>({
    shipping: false,
    receiving: false,
  });
  const engineMovingRef = useRef<{ shipping: boolean; receiving: boolean }>({
    shipping: false,
    receiving: false,
  });

  const shippingWheelRotation = useRef(0);
  const receivingWheelRotation = useRef(0);
  const labelFrameRef = useRef(0);

  // Dock status updates
  const updateDockStatus = useProductionStore((state) => state.updateDockStatus);
  const lastDockUpdateRef = useRef({ receiving: '', shipping: '' });
  const lastDockedStateRef = useRef({ shipping: false, receiving: false });
  const lastTransferReadyRef = useRef({ shipping: false, receiving: false });
  const lastLifecycleRef = useRef<{
    shipping: TruckLifecyclePhase;
    receiving: TruckLifecyclePhase;
  }>({ shipping: 'approaching', receiving: 'approaching' });

  // One deterministic kinematic authority drives path progress, speed,
  // steering, trailer articulation, wheel travel, dock interlocks and events.
  const shippingTruckStateRef = useRef<TruckAnimState>(initialShippingState);
  const receivingTruckStateRef = useRef<TruckAnimState>(initialReceivingState);
  const shippingControllerRef = useRef<TruckControllerState>(initialShippingController);
  const receivingControllerRef = useRef<TruckControllerState>(initialReceivingController);
  const shippingPreviousControllerRef = useRef<TruckControllerState>(initialShippingController);
  const receivingPreviousControllerRef = useRef<TruckControllerState>(initialReceivingController);
  const shippingAccumulatorRef = useRef(0);
  const receivingAccumulatorRef = useRef(0);

  // PERFORMANCE: Consolidate store subscriptions with useShallow
  const isTabVisible = useGameSimulationStore((state) => state.isTabVisible);
  const safetyHoldActive = useGameSimulationStore(selectSafetyHoldActive);
  const graphicsQuality = useGraphicsStore((state) => state.graphics.quality);
  const audioReady = useAudioInitialized();
  const showDecorativeAnimations = graphicsQuality === 'ultra';
  const yardLampsEnabled = useYardLampsEnabled();
  const shippingTaskLightEnabled = useGraphicsStore(
    (state) =>
      state.graphics.quality !== 'low' &&
      !state.graphics.perfDebug.disablePunctualLights &&
      !state.graphics.perfDebug.disableLightingPolish
  );
  const vehicleSpeedMultiplier = useOperationsCampaignStore(
    (state) => state.getIncidentEffect().vehicleSpeedMultiplier
  );

  useEffect(() => {
    if (!audioReady) return undefined;
    const shippingMoving = Math.abs(shippingTruckStateRef.current.speed) > 0.05;
    const receivingMoving = Math.abs(receivingTruckStateRef.current.speed) > 0.05;
    engineMovingRef.current = { shipping: shippingMoving, receiving: receivingMoving };
    audioManager.startTruckEngine('shipping-truck', shippingMoving);
    audioManager.startTruckEngine('receiving-truck', receivingMoving);

    return () => {
      audioManager.stopTruckEngine('shipping-truck');
      audioManager.stopTruckEngine('receiving-truck');
    };
  }, [audioReady]);

  useEffect(
    () => () => {
      vehicleTelemetryRegistry.unregister('shipping-truck');
      vehicleTelemetryRegistry.unregister('receiving-truck');
      positionRegistry.unregister('shipping-truck-cab');
      positionRegistry.unregister('shipping-truck-trailer');
      positionRegistry.unregister('receiving-truck-cab');
      positionRegistry.unregister('receiving-truck-trailer');
    },
    []
  );

  useEffect(() => {
    if (!audioReady) return;
    const running = clockRunning && !safetyHoldActive;
    const shippingMoving = running && Math.abs(shippingTruckStateRef.current.speed) > 0.05;
    const receivingMoving = running && Math.abs(receivingTruckStateRef.current.speed) > 0.05;
    audioManager.updateTruckEngine('shipping-truck', shippingMoving);
    audioManager.updateTruckEngine('receiving-truck', receivingMoving);
    engineMovingRef.current = { shipping: shippingMoving, receiving: receivingMoving };
    if (!running) {
      audioManager.stopBackupBeeper?.('shipping-truck');
      audioManager.stopBackupBeeper?.('receiving-truck');
      backupBeeperRef.current = { shipping: false, receiving: false };
    }
  }, [audioReady, clockRunning, safetyHoldActive]);

  const replayPresentationRef = useRef<() => void>(() => undefined);
  useEffect(
    () =>
      registerReplayParticipant('trucks', {
        capture: () => ({
          shippingControllerRef: shippingControllerRef.current,
          receivingControllerRef: receivingControllerRef.current,
          shippingPreviousControllerRef: shippingPreviousControllerRef.current,
          receivingPreviousControllerRef: receivingPreviousControllerRef.current,
          shippingAccumulatorRef: shippingAccumulatorRef.current,
          receivingAccumulatorRef: receivingAccumulatorRef.current,
          shippingStateRef: shippingStateRef.current,
          receivingStateRef: receivingStateRef.current,
          shippingServicePhaseRef: shippingServicePhaseRef.current,
          receivingServicePhaseRef: receivingServicePhaseRef.current,
          lastDockUpdateRef: lastDockUpdateRef.current,
          lastDockedStateRef: lastDockedStateRef.current,
          lastTransferReadyRef: lastTransferReadyRef.current,
          lastLifecycleRef: lastLifecycleRef.current,
        }),
        restore: (snapshot) => {
          shippingControllerRef.current = snapshot.shippingControllerRef;
          receivingControllerRef.current = snapshot.receivingControllerRef;
          shippingPreviousControllerRef.current = snapshot.shippingPreviousControllerRef;
          receivingPreviousControllerRef.current = snapshot.receivingPreviousControllerRef;
          shippingAccumulatorRef.current = snapshot.shippingAccumulatorRef;
          receivingAccumulatorRef.current = snapshot.receivingAccumulatorRef;
          shippingStateRef.current = snapshot.shippingStateRef;
          receivingStateRef.current = snapshot.receivingStateRef;
          shippingServicePhaseRef.current = snapshot.shippingServicePhaseRef;
          receivingServicePhaseRef.current = snapshot.receivingServicePhaseRef;
          lastDockUpdateRef.current = snapshot.lastDockUpdateRef;
          lastDockedStateRef.current = snapshot.lastDockedStateRef;
          lastTransferReadyRef.current = snapshot.lastTransferReadyRef;
          lastLifecycleRef.current = snapshot.lastLifecycleRef;
          replayPresentationRef.current();
        },
      }),
    []
  );

  useFrame(({ camera }, delta) => {
    // Signage gate. Runs before the tab-visibility guard so a tab that comes
    // back never spends a frame with 33 labels drawn from 180 m away.
    labelFrameRef.current += 1;
    if (labelFrameRef.current % LABEL_CHECK_INTERVAL_FRAMES === 0) {
      const { x, y, z } = camera.position;
      const threshold = labelsVisible ? YARD_LABEL_GATE.hidden : YARD_LABEL_GATE.visible;
      setLabelsVisible(yardLabelDistance(x, y, z) <= threshold);
    }

    if (!isTabVisible) return;
    tickTrucks(delta);
  });

  const tickTrucks = (delta: number, presentationOnly = false): void => {
    const gameSimulation = useGameSimulationStore.getState();
    const gameSpeed = gameSimulation.gameSpeed;
    const safetyHoldActive = selectSafetyHoldActive(gameSimulation);
    const allowAdvance = !presentationOnly && !isWorkplaceReplayRestoring() && gameSpeed > 0;
    // The simulation store publishes at 2 Hz. Reading its accumulated time here
    // made each truck execute roughly 30 fixed steps in one render and then
    // remain still for the next half second. Feed the deterministic controller
    // from render delta instead, converted to plant time by the shift pace and
    // gated by pause (src/simulation/pace.ts), so a faster pace speeds the yard
    // up with the clock. Trucks are logistics, not the line: neither the line
    // setpoint (productionSpeed) nor the campaign multiplier applies. A 0
    // setpoint froze the receiving truck that refills an empty source, and a
    // power sag slowed road travel. Incident effects on vehicles arrive through
    // vehicleSpeedMultiplier. Working if both docks keep moving at any setpoint.
    const renderDelta = allowAdvance ? Math.max(0, delta) : 0;
    const simulationMinutes = toSimulationMinutes({
      day: gameSimulation.gameDay,
      hour: gameSimulation.gameTime,
    });
    const shippingServiceComplete =
      useOperationsCampaignStore.getState().execution.dispatchLoad.status === 'ready';
    const dockForkliftInLane = (dock: 'shipping' | 'receiving') =>
      dockForkliftHoldsTruck(
        positionRegistry.get(DOCK_FORKLIFT_ID[dock]),
        vehicleTelemetryRegistry.get(DOCK_FORKLIFT_ID[dock])?.stopReason
      );

    const advanceTruck = (
      dock: 'shipping' | 'receiving',
      controllerRef: React.MutableRefObject<TruckControllerState>,
      previousControllerRef: React.MutableRefObject<TruckControllerState>,
      accumulatorRef: React.MutableRefObject<number>,
      truckStateRef: React.MutableRefObject<TruckAnimState>,
      truckRef: React.MutableRefObject<THREE.Group | null>,
      wheelRotationRef: React.MutableRefObject<number>,
      phaseRef: React.MutableRefObject<TruckPhase>,
      servicePhaseRef: React.MutableRefObject<TruckAnimState['servicePhase']>,
      visualRef: React.MutableRefObject<DockVisualState>,
      setVisual: React.Dispatch<React.SetStateAction<DockVisualState>>
    ): void => {
      const scheduleBefore = useTruckScheduleStore.getState().truckSchedule[dock];
      let controller = controllerRef.current;
      let previousController = previousControllerRef.current;
      const clock = advanceTruckClock(
        accumulatorRef.current,
        renderDelta,
        gameSpeed,
        // Neither the plant's lorry nor the one that is seen may leap after a stall.
        Math.max(
          Math.abs(controllerRef.current.motion.speed),
          drawnLorrySpeed(dock, controllerRef.current)
        )
      );
      let departedThisFrame = false;
      // A forklift a player drives, or one returning to its lane, can stand
      // where no autopilot forklift ever does: on the apron, across this
      // truck's path. The truck stops short of it rather than drive through.
      // Never while docked: a standing truck threatens nothing, and holding
      // would freeze its service. Checked every controller step: at a fast
      // pace one frame runs several, and a once-a-frame check let it close in.
      let forkliftInPath = false;
      // The shipping truck shares the south road with the village bus, both
      // keeping right (southRoadTraffic). It waits in the tunnel to come down
      // while the bus is coming down or turning round, and at the dock to pull
      // out while the bus is turning round or driving back up; the arrival
      // stays ready in the schedule until it can come. Never mid-route.
      const busOnRoad = dock === 'shipping' ? currentBusRoadUse() : 'none';
      const arrivalReady = scheduleBefore.arrivalReady && !busHoldsTruckArrival(busOnRoad);
      let waitingForBus = false;

      for (let step = 0; allowAdvance && step < clock.steps; step++) {
        previousController = controller;
        const holdForForklift =
          controller.active &&
          controller.phase !== 'docked' &&
          (manualForkliftInTruckPath(controller) ||
            manualForkliftBeforeDrawnLorry(dock, controller));
        forkliftInPath ||= holdForForklift;
        const holdForBus =
          controller.active &&
          controller.phase === 'preparing_to_leave' &&
          busHoldsTruckDeparture(busOnRoad);
        waitingForBus ||= holdForBus;
        const result = stepTruckController(controller, {
          deltaSeconds: TRUCK_CONTROLLER_STEP_SECONDS,
          arrivalReady,
          safetyHold: safetyHoldActive || holdForForklift || holdForBus,
          // The doors stay open while the dock's forklift is in its lane.
          serviceComplete:
            (dock === 'receiving' || shippingServiceComplete) && !dockForkliftInLane(dock),
          speedMultiplier: vehicleSpeedMultiplier,
        });
        controller = result.state;
        departedThisFrame ||= result.departedThisStep;
      }
      controllerRef.current = controller;
      previousControllerRef.current = previousController;
      // How far the picture moves on in this frame, its fraction of a step included.
      const shownSeconds = allowAdvance
        ? (clock.steps + clock.alpha) * TRUCK_CONTROLLER_STEP_SECONDS -
          Math.min(TRUCK_CONTROLLER_STEP_SECONDS, accumulatorRef.current)
        : 0;
      if (allowAdvance) accumulatorRef.current = clock.accumulator;

      if (allowAdvance && scheduleBefore.arrivalReady && controller.active) {
        useTruckScheduleStore.getState().consumeTruckArrival(dock);
      }
      if (allowAdvance && departedThisFrame) {
        useTruckScheduleStore.getState().recordTruckDeparture(dock, simulationMinutes);
      }

      let displayController = interpolateTruckControllerState(
        previousController,
        controller,
        allowAdvance
          ? clock.alpha
          : Math.min(1, accumulatorRef.current / TRUCK_CONTROLLER_STEP_SECONDS)
      );
      // A picture may ask to see one moment of the visit; the truck itself drives on.
      if (dock === 'receiving') displayController = shownVisit(displayController, dockedReceiving);
      // A paused clock freezes the picture; only a real hold applies the brakes.
      const truckState = getTruckControllerPose(
        displayController,
        safetyHoldActive || forkliftInPath || waitingForBus,
        !allowAdvance
      );
      if (!allowAdvance) truckState.speed = 0;
      // ART B14: the door, the plate and the trailer's doors are spread over the whole
      // wait. Only what is drawn: `doorsOpen` and every step stay the controller's.
      const dockWallOn = artOn('B14');
      if (dockWallOn) {
        readDockMotion(displayController, DOCK_NOW[dock]);
        easeDockDoors(
          dock,
          DOCK_NOW[dock],
          allowAdvance ? clock.steps * TRUCK_CONTROLLER_STEP_SECONDS : 0
        );
        truckState.doorOpenAmount = DOCK_NOW[dock].trailerDoors;
      }
      // ART D6: the tipping body, the wheat and the pit, drawn from the truck's own steps.
      if (dock === 'receiving' && artOn('D6')) {
        showGrainIntake(
          GRAIN_INTAKE_NOW,
          displayController,
          allowAdvance ? clock.steps * TRUCK_CONTROLLER_STEP_SECONDS : 0
        );
      }
      // ART D4, A23: where the drawn visit has the lorry (`lorryNow.ts`).
      const rolled = seeLorry(
        dock,
        displayController,
        truckState,
        safetyHoldActive || forkliftInPath || waitingForBus,
        !allowAdvance,
        shownSeconds
      );
      // ART C14: the last lorry of a programme, or one just in time, is seen off.
      const goodLorry = dock === 'shipping' && GOOD_SHIFT_ON;
      if (goodLorry) stepDockThanks(truckState, allowAdvance ? Math.min(delta, 0.1) : 0);
      const present = truckState.active || LORRY_NOW[dock].held;
      truckStateRef.current = truckState;
      // Say which forklift holds the truck, on the bell (truckForkliftHold.ts).
      // A paused clock leaves the notice as it was.
      if (allowAdvance) {
        syncTruckForkliftHoldNotice(
          dock,
          forkliftHoldingTruck(
            dock,
            truckState.x,
            truckState.z,
            forkliftInPath,
            controller.phase === 'docked' &&
              controller.servicePhase === 'transfer' &&
              (dock === 'receiving' || shippingServiceComplete),
            safetyHoldActive,
            useSafetyStore.getState().forkliftEmergencyStop,
            vehicleTelemetryRegistry.get(DOCK_FORKLIFT_ID[dock])?.stopReason
          ),
          truckState.speed,
          truckState.active
        );
      }
      wheelRotationRef.current = (rolled ?? displayController.wheelTravel) / TRUCK_WHEEL_RADIUS;

      if (truckRef.current) {
        truckRef.current.visible = present || LORRY_NOW[dock].rolling;
        truckRef.current.position.x = truckState.x;
        truckRef.current.position.z = truckState.z;
        truckRef.current.rotation.y = truckState.rotation;
        truckRef.current.updateMatrixWorld(true);
        Object.assign(truckRef.current.userData, {
          vehicleType: 'autonomous-articulated-truck',
          dock,
          active: truckState.active,
          phase: truckState.phase,
          servicePhase: truckState.servicePhase,
          speed: truckState.speed,
          acceleration: allowAdvance ? displayController.motion.acceleration : 0,
          steeringAngle: truckState.steeringAngle,
          wheelRotation: wheelRotationRef.current,
          wheelTravel: displayController.wheelTravel,
          routeDistance: displayController.phaseDistance,
          trailerAngle: truckState.trailerAngle,
          articulation: truckState.articulation,
          parkingBrake: truckState.parkingBrake,
          chocksDeployed: truckState.chocksDeployed,
          dockLocked: truckState.dockLocked,
          levelerDeployed: truckState.levelerDeployed,
          doorOpenAmount: truckState.doorOpenAmount,
          landingGearAmount: truckState.landingGearAmount,
          safetyHold: safetyHoldActive,
          stopped: Math.abs(truckState.speed) <= 0.01,
        });
      }

      const physicallyDocked = isTruckPhysicallyDocked(truckState);
      const transferReady = isTruckTransferReady(truckState);
      const cabRegistryId = `${dock}-truck-cab`;
      const trailerRegistryId = `${dock}-truck-trailer`;
      if (present) {
        const trailerYaw = truckState.rotation + truckState.articulation;
        const trailerOffset = -5.75;
        positionRegistry.register(
          cabRegistryId,
          truckState.x,
          truckState.z,
          Math.sin(truckState.rotation),
          Math.cos(truckState.rotation),
          Math.abs(truckState.speed) <= 0.01,
          0,
          'truck'
        );
        positionRegistry.register(
          trailerRegistryId,
          truckState.x + Math.sin(trailerYaw) * trailerOffset,
          truckState.z + Math.cos(trailerYaw) * trailerOffset,
          Math.sin(trailerYaw),
          Math.cos(trailerYaw),
          Math.abs(truckState.speed) <= 0.01,
          0,
          'truck'
        );
      } else {
        positionRegistry.unregister(cabRegistryId);
        positionRegistry.unregister(trailerRegistryId);
      }
      const telemetry = TRUCK_TELEMETRY_SNAPSHOTS[dock];
      telemetry.speedMps = truckState.speed;
      telemetry.steeringRadians = truckState.steeringAngle;
      telemetry.phase =
        truckState.servicePhase === 'approach' ? truckState.phase : truckState.servicePhase;
      telemetry.stopReason = safetyHoldActive
        ? 'safety-hold'
        : truckState.active
          ? Math.abs(truckState.speed) <= 0.01
            ? truckState.phase
            : 'none'
          : 'scheduled';
      telemetry.articulationRadians = truckState.articulation;
      telemetry.transferReady = transferReady;
      vehicleTelemetryRegistry.publish(telemetry);
      const lifecycle = getTruckLifecycle(truckState);
      if (allowAdvance && physicallyDocked !== lastDockedStateRef.current[dock]) {
        lastDockedStateRef.current[dock] = physicallyDocked;
        useTruckScheduleStore.getState().setTruckDocked(dock, physicallyDocked);
      }
      if (allowAdvance && transferReady !== lastTransferReadyRef.current[dock]) {
        lastTransferReadyRef.current[dock] = transferReady;
        useTruckScheduleStore.getState().setTruckTransferReady(dock, transferReady);
      }
      if (allowAdvance && lifecycle !== lastLifecycleRef.current[dock]) {
        lastLifecycleRef.current[dock] = lifecycle;
        useTruckScheduleStore.getState().setTruckLifecycle(dock, lifecycle);
      }

      const nextVisual = getDockVisualState(truckState);
      if (dockVisualChanged(visualRef.current, nextVisual)) {
        visualRef.current = nextVisual;
        setVisual(nextVisual);
      }

      const vehicleId = `${dock}-truck`;
      if (audioReady && shouldRunThisFrame(4)) {
        // Cab height; the engine loop then follows camera distance and walls.
        audioManager.registerSoundPosition(vehicleId, truckState.x, 1.5, truckState.z);
        audioManager.updateTruckSpatialVolume(vehicleId);
      }
      const shouldBeep =
        allowAdvance && truckState.active && !safetyHoldActive && truckState.reverseLights;
      if (shouldBeep !== backupBeeperRef.current[dock]) {
        backupBeeperRef.current[dock] = shouldBeep;
        if (shouldBeep) audioManager.startBackupBeeper?.(vehicleId);
        else audioManager.stopBackupBeeper?.(vehicleId);
      }

      const engineMoving =
        allowAdvance && truckState.active && !safetyHoldActive && Math.abs(truckState.speed) > 0.05;
      if (audioReady && engineMoving !== engineMovingRef.current[dock]) {
        engineMovingRef.current[dock] = engineMoving;
        audioManager.updateTruckEngine(vehicleId, engineMoving);
      }

      // The step that is seen: the controller's, unless the drawn visit is on (ART D4).
      const heard = heardPhase(dock, truckState.phase);
      if (allowAdvance && heard !== phaseRef.current) {
        if (audioReady) {
          if (truckState.phase === 'docked') {
            // playTruckArrival schedules its own air brake after the horn.
            audioManager.playTruckArrival();
            audioManager.updateTruckEngine(vehicleId, false);
          } else if (truckState.phase === 'preparing_to_leave') {
            // ART C14: a lorry worth it sounds two short notes as it moves off instead.
            if (!(goodLorry && soundsTwoNotes())) audioManager.playTruckHorn?.(vehicleId, false);
          } else if (truckState.phase === 'pulling_out') {
            audioManager.playTruckDeparture();
            audioManager.updateTruckEngine(vehicleId, true);
          } else if (heard === 'stopping_to_back') {
            audioManager.playAirBrake?.();
          } else if (heard === 'slowing' && phaseRef.current === 'entering') {
            audioManager.playJakeBrake?.(vehicleId, 1.5);
          }
        }
        phaseRef.current = heard;
      }

      if (allowAdvance && truckState.servicePhase !== servicePhaseRef.current) {
        if (audioReady) {
          const step = truckState.servicePhase;
          // ART B14: each sound at the step its part starts to move on.
          if (step === 'leveler-deploying' || (dockWallOn && step === 'door-closing')) {
            audioManager.playDockLevelerSound();
          } else if (step === (dockWallOn ? 'chocking' : 'door-opening')) {
            audioManager.playDoorOpen();
          } else if (step === (dockWallOn ? 'leveler-stowing' : 'door-closing')) {
            audioManager.playDoorClose();
          }
        }
        servicePhaseRef.current = truckState.servicePhase;
      }

      const latestSchedule = useTruckScheduleStore.getState().truckSchedule[dock];
      const status: 'arriving' | 'loading' | 'departing' | 'clear' = !truckState.active
        ? 'clear'
        : physicallyDocked
          ? 'loading'
          : lifecycle === 'departing'
            ? 'departing'
            : 'arriving';
      const etaMinutes = truckState.active ? 0 : Math.ceil(latestSchedule.nextArrivalMinutes);
      const statusKey = `${status}-${etaMinutes}-${truckState.servicePhase}`;
      if (allowAdvance && statusKey !== lastDockUpdateRef.current[dock]) {
        lastDockUpdateRef.current[dock] = statusKey;
        updateDockStatus(dock, { status, etaMinutes });
      }
    };

    advanceTruck(
      'shipping',
      shippingControllerRef,
      shippingPreviousControllerRef,
      shippingAccumulatorRef,
      shippingTruckStateRef,
      shippingTruckRef,
      shippingWheelRotation,
      shippingStateRef,
      shippingServicePhaseRef,
      shippingDockVisualRef,
      setShippingDockVisual
    );
    advanceTruck(
      'receiving',
      receivingControllerRef,
      receivingPreviousControllerRef,
      receivingAccumulatorRef,
      receivingTruckStateRef,
      receivingTruckRef,
      receivingWheelRotation,
      receivingStateRef,
      receivingServicePhaseRef,
      receivingDockVisualRef,
      setReceivingDockVisual
    );
  };

  replayPresentationRef.current = () => tickTrucks(0, true);

  return (
    <group>
      <TruckAnimationManager />
      <PalletStaging dock="shipping" />
      <PalletStaging dock="receiving" />
      {/* The working dock's pallet island and waiting loads, off every truck path. */}
      <DockYardDressing />
      {/* Tyre tracks and oil on both yards, from the trucks' real paths. */}
      <YardWearMarks />
      {/* Setts, gutters, tarmac lanes and planted strips over the poured yard (ART D20). */}
      {yardGroundOn && <YardGround />}
      {/* The truck wash beside the staging bays, and the mill's lorry it washes (ART D8). */}
      {washMoved && <MillTruckWash />}
      {/* Chips, pores, cracks, mends and loose grit by your feet (ART D13). */}
      {groundFineOn && <GroundFine />}
      {/* ========== SHIPPING DOCK (Front of building, z=50) ========== */}
      {/* Wall is at z=48, so dock elements must be at z>=48 to not clip */}
      <group position={[0, 0, 50]}>
        {/* Dock platform - split into two sections with forklift channel in center */}
        <DockPlatformSection side={-1} castShadow />
        <DockPlatformSection side={1} castShadow />
        {/* Forklift channel floor. A thin slab: the docked trailer's rear tandem
            stands on this strip, and a 0.3 m block swallowed the tyres. */}
        <mesh position={[0, 0.01, 1.2]} receiveShadow>
          <boxGeometry args={[4, 0.02, 5.8]} />
          <meshStandardMaterial color="#374151" roughness={0.9} />
        </mesh>
        {/* Yellow safety stripes on channel edges */}
        <mesh position={[-1.85, 0.03, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.3, 5.8]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.85} />
        </mesh>
        <mesh position={[1.85, 0.03, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.3, 5.8]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.85} />
        </mesh>

        {/* Dock bumpers - centered for single bay (narrower to fit platform) */}
        {(dockWall ? SIDE_BUMPER_BLOCKS : DOCK_BUMPER_BLOCKS).map((block) => (
          <mesh key={block.x} position={[block.x, block.y, block.u]}>
            <boxGeometry args={[block.width, block.height, block.depth]} />
            <meshStandardMaterial {...DOCK_RUBBER_FINISH} />
          </mesh>
        ))}

        {/* Dock deck at trailer-bed height, door to bumper face */}
        {dockWall ? (
          <>
            <DockPlate dock="shipping" />
            <DockShutter dock="shipping" />
          </>
        ) : (
          <>
            <DockLeveler isDeployed={shippingDockVisual.levelerDeployed} />

            {/* Roll-up dock door - at wall opening */}
            <RollUpDoor position={[0, 0, -1.8]} isOpen={shippingDockVisual.doorsOpen} />
          </>
        )}

        {/* Dock shelter - centered (in front of wall) */}
        <DockShelter
          position={[0, dockWall ? DOCK_SHELTER_LIFT : 0, 1]}
          isCompressed={shippingDockVisual.dockLocked}
        />

        {/* Status lights for single bay */}
        {dockWall ? (
          WALL_STATUS_LAMPS.map((at) => (
            <DockStatusLight key={at[0]} position={[...at]} isRestrained={shippingLocked} />
          ))
        ) : (
          <>
            <DockStatusLight position={[-5, 4, -1.78]} isRestrained={shippingLocked} />
            <DockStatusLight position={[5, 4, -1.78]} isRestrained={shippingLocked} />
          </>
        )}
        {dockWall ? <DockApronFloods onWall /> : <DockApronFloods />}
        {dockFitted && (
          <>
            <DockFittings dock="shipping" wall={dockWall} />
            <DockMirrorLabels />
            <ManifestHolder position={manifestAt(dockWall)} />
          </>
        )}

        {/* Concrete bollards around dock - single bay */}
        <OptimizedBollardInstances
          positions={[
            [-5.5, 0, 2],
            [5.5, 0, 2],
            [-5.5, 0, 5],
            [5.5, 0, 5],
          ]}
        />

        <DockFacadeSign
          dock="shipping"
          title="SHIPPING"
          subtitle="DOCK 1 - OUTBOUND"
          // Lit paint: #22c55e reflects too little to read at 22:00 (forms' request).
          subtitleColor="#9fe3b4"
          onWall={dockWall}
          lettersBehind={dockFitted && !dockWall}
        />

        {/* Wheel chocks - deployed when truck is docked (centered bay) */}
        {WHEEL_CHOCK_SPOTS.shipping.map((spot, i) => (
          <WheelChock key={i} {...spot} isDeployed={shippingDockVisual.chocksDeployed} />
        ))}
      </group>

      {/* ========== FRONT TRUCK YARD ========== */}
      <group position={[0, 0, 50]}>
        {/* The yard stack, on CLAUDE.md's exterior ground scheme: one Y for all
            three surfaces, separated by polygonOffset alone - yard unbiased (0) in front of the
            terrain's `exteriorBase` +6 and the shuttle turnaround's +3, apron
            `exteriorTop` -1 in front of the yard, paint in front of both
            (`OptimizedStripeInstances` carries `strong` -4). The stack and its
            reasoning live in `truckbay/yardSurfaces.ts`.

            This was a pure Y-separation stack: yard 0.08, apron 0.12, paint
            0.16. The comment on the yard cited "main asphalt at y=-0.05", a
            surface that no longer exists anywhere in this file, and 0.08 was
            clearance for `TerrainGround`'s old 0.05 default. Against the
            terrain's real datum of -0.02 that left the single largest authored
            ground plane on the site - 60 x 60 m - floating 10 cm over the
            asphalt the terrain splat already paints beneath it, with the apron
            14 cm up and the paint 18 cm up. */}
        <mesh
          position={[0, EXTERIOR_LAYERS.ground, 30]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial {...YARD_TARMAC_SURFACE} />
        </mesh>

        {/* Dock apron, in front of the yard it sits on */}
        <mesh
          position={[0, EXTERIOR_LAYERS.ground, 8]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[20, 16]} />
          <meshStandardMaterial {...APRON_CONCRETE_SURFACE} />
        </mesh>

        {/* The east dispatch reservation replaces two former lane dashes.
            Working if no road stripe crosses the occupied flour-pallet bays. */}
        {/* ART finPaving: goes when finPaving is on for good, with the guide line
            below; the lane's dashes are in `yardLaneDashes.ts`. */}
        {!(paintPlain && yardGroundOn) && (
          <>
            <OptimizedStripeInstances positions={SHIPPING_EAST_LANE_STRIPES} />
            <OptimizedStripeInstances positions={SHIPPING_WEST_LANE_STRIPES} />
          </>
        )}

        {/* The blue guide line and the red stop bar, in outward metres from
            `truckbay/dockApronLayout.ts`. Both used to start at the dock line,
            under the platforms and channel slab; the 0.10-0.15 m lines also
            broke into dashes at review distance. */}
        {!paintPlain && (
          <DockPaintLine
            position={[0, EXTERIOR_LAYERS.groundOverlay, spanOf(DOCK_GUIDE_LINES).centre]}
            width={DOCK_GUIDE_LINES.width}
            length={spanOf(DOCK_GUIDE_LINES).length}
            along="z"
            color={DOCK_PAINT.blue}
            bias="moderate"
            renderOrder={10}
          />
        )}

        <DockPaintLine
          position={[0, EXTERIOR_LAYERS.groundOverlay, DOCK_STOP_BAR.u]}
          width={DOCK_STOP_BAR.depth}
          length={DOCK_STOP_BAR.width}
          along="x"
          color={DOCK_PAINT.red}
          bias="moderate"
          renderOrder={10}
        />

        {/* Speed bumps relocated to service lanes on yard edges */}
        {/* ART finYard: goes when finYard is on for good. No lane runs over either of them. */}
        {!artOn('finYard') && (
          <OptimizedSpeedBumpInstances
            bumps={[{ position: [-28, 0, 45] }, { position: [28, 0, 45] }]}
          />
        )}

        {/* Traffic cones - relocated to dock edges to not block truck path */}
        <OptimizedTrafficConeInstances
          positions={[
            [-8, 0, 5],
            [-6, 0, 5],
            [6, 0, 5],
            [8, 0, 5],
          ]}
        />

        {/* Concrete bollards at yard edges - moved outward to not block trucks */}
        <OptimizedBollardInstances
          positions={[
            [-28, 0, 55],
            [28, 0, 55],
            [-28, 0, 35],
            // ART finYard: a metre before the mast, which stands on x 27.8 now.
            [artOn('finYard') ? 26.75 : 28, 0, 35],
          ]}
        />

        {/* No idling signs - relocated near bollards at yard perimeter */}
        <NoIdlingSign position={[-30, 0, 45]} rotation={Math.PI / 2} />
        <NoIdlingSign position={[30, 0, 45]} rotation={-Math.PI / 2} />

        {[
          WEST_MASTS[0],
          [SHIPPING_TASK_LIGHT.mast[0], SHIPPING_TASK_LIGHT.mast[2]],
          WEST_MASTS[1],
          [30, 55],
        ].map(([x, z], i) => {
          const isTaskOptic =
            x === SHIPPING_TASK_LIGHT.mast[0] && z === SHIPPING_TASK_LIGHT.mast[2];
          return (
            <group key={i} position={[x, 0, z]}>
              {(!isTaskOptic || !shippingTaskLightEnabled) && (
                <ExteriorLampPool radius={YARD_MAST.poolRadius} />
              )}
              {/* Light pole - 14 units tall, centered at y=7, so top is at y=14 */}
              <mesh position={[0, 7, 0]}>
                <cylinderGeometry args={[0.12, 0.15, 14, 8]} />
                <meshStandardMaterial {...mastPaint} />
              </mesh>
              {isTaskOptic && (
                <mesh
                  name="shipping-staging-task-bracket"
                  position={SHIPPING_TASK_BRACKET_LOCAL}
                  quaternion={SHIPPING_TASK_BRACKET_ORIENTATION}
                >
                  <cylinderGeometry args={[0.055, 0.055, SHIPPING_TASK_BRACKET_LENGTH, 8]} />
                  <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
                </mesh>
              )}
              {/* One existing optic turns toward working stock. Its whole head
                sits outboard on a bracket, keeping the aperture clear of the pole. */}
              <group
                name={isTaskOptic ? 'shipping-staging-task-optic' : `shipping-yard-mast-head-${i}`}
                position={
                  isTaskOptic ? SHIPPING_TASK_HEAD_LOCAL : [0, SHIPPING_TASK_LIGHT.pivotHeight, 0]
                }
                quaternion={isTaskOptic ? SHIPPING_TASK_ORIENTATION : undefined}
                userData={isTaskOptic ? { exteriorLampGain: SHIPPING_TASK_GAIN } : undefined}
              >
                <mesh position={[0, 0.2, 0]}>
                  <boxGeometry args={[2, 0.4, 1]} />
                  <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
                </mesh>
                <mesh position={[0, -0.03, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
                  <boxGeometry args={[1.55, 0.08, 0.72]} />
                </mesh>
                {isTaskOptic
                  ? shippingTaskLightEnabled && (
                      <ExteriorDownlight
                        name="shipping-staging-task-light"
                        gain={SHIPPING_TASK_GAIN}
                        position={[0, SHIPPING_TASK_LIGHT.sourceOffset, 0]}
                        intensity={SHIPPING_TASK_LIGHT.intensity}
                        distance={SHIPPING_TASK_LIGHT.distance}
                        angle={SHIPPING_TASK_LIGHT.angle}
                        penumbra={SHIPPING_TASK_LIGHT.penumbra}
                        color={SHIPPING_TASK_LIGHT.colour}
                      />
                    )
                  : yardLampsEnabled && (
                      <ExteriorPointLight position={[0, 0, 0]} intensity={30} distance={35} />
                    )}
              </group>
            </group>
          );
        })}

        {/* Guard shack porch light, kept out of YardDetailLOD so the point-light
            count never changes with camera distance. */}
        {showDecorativeAnimations && yardLampsEnabled && (
          <ExteriorPointLight position={GUARD_SHACK_LAMP_SHIPPING} intensity={15} distance={15} />
        )}

        {/* Painted on the yard, so it takes the yard's overlay datum. At the
            literal 0.05 it was UNDER the tarmac slab at 0.08 and had never
            been visible in any capture; it is 1 cm of clean separation now. */}
        {/* Across the open apron west of the trucks' loop, reading upright
            from the overview camera, clear of every wheel line and the
            pallet island (TRUCK_STAGING_LETTERING). */}
        <Text
          surface="painted-ground"
          position={[
            SHIPPING_STAGING_LETTERING.x,
            EXTERIOR_LAYERS.groundOverlay,
            SHIPPING_STAGING_LETTERING.z - SHIPPING_YARD_ORIGIN_Z,
          ]}
          rotation={[-Math.PI / 2, 0, SHIPPING_STAGING_LETTERING.yaw]}
          fontSize={SHIPPING_STAGING_LETTERING.fontSize}
          scale={[1, SHIPPING_STAGING_LETTERING.stretch ?? 1, 1]}
          color={TRUCK_STAGING_LETTERING.color}
          anchorX="center"
          anchorY="middle"
        >
          {TRUCK_STAGING_LETTERING.text}
        </Text>

        {/* The road tunnel the trucks disappear into is SITE_LAYOUT.roadTunnels.south,
            mounted with the continuous exterior (FactoryExterior) so it is
            present at every graphics tier, including low. */}

        {/* Road extension connecting truck yard to tunnel. Ground datum with
            `exteriorTop`, centre line on the overlay datum with
            `exteriorOverlay`. Both carried literal clearances (0.07 / 0.09) for
            `TerrainGround`'s old 0.05 default and NEITHER had a polygonOffset,
            so the offsets are new and are now what holds them off the terrain. */}
        {/* The full 16 m carriageway (`VALLEY_ROAD_HALF_WIDTH`), x 12-28, z
            105-225. It was 10 m on the 16 m terrain road, so the 3 m either
            side, edge lines included, showed the darker terrain tarmac and
            every lane was two-tone (2026-11-07). */}
        <mesh
          position={[20, EXTERIOR_LAYERS.ground, 115]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[16, 120]} />
          <meshStandardMaterial {...ROAD_TARMAC_SURFACE} />
        </mesh>
        {/* ART D16, A9: goes when either is on for good. FactoryExterior paints the dashes. */}
        {!oneCentreLine && (
          <mesh position={[20, EXTERIOR_LAYERS.groundOverlay, 115]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.15, 120]} />
            <meshStandardMaterial
              color="#fbbf24"
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
              polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
              roughness={0.85}
            />
          </mesh>
        )}

        {/* Ultra yard equipment is distance-culled as one authored LOD cluster.
            The objects reappear near the yard instead of burdening overview views. */}
        {showDecorativeAnimations && (
          <YardDetailLOD centre={[0, 100]}>
            {/* Weight scale at yard entrance, world (-16, 100), booth to the
                west. On the dock lane at (0, 102) the trucks, which now line up
                north of z 96 before backing in, drove across its 0.2 m deck
                with no ride height (truckController footprint test). */}
            <WeightScale
              position={[-16, 0, scaleZ]}
              rotation={Math.PI}
              weightKg={SHIPPING_SCALE_WEIGHT_KG}
            />

            {/* Guard shack at entrance - relocated to periphery */}
            <GuardShack
              position={[45, 0, 60]}
              rotation={-Math.PI / 2}
              gateOpen={shippingDockVisual.gateOpen}
            />

            {/* Intercom call box at guard shack - relocated with guard shack */}
            <IntercomCallBox position={[40, 0, 60]} rotation={-Math.PI / 2} />

            {/* Yard jockey patrolling */}
            {/* ART D5: goes when D5 is on for good; `YardShunt` drives one that works. */}
            {!shunting && <YardJockey position={[-35, 0, 40]} rotation={0} />}

            {/* Truck wash station - relocated to west periphery */}
            {/* ART D8: goes, with `TruckWashStation`, when D8 is on for good. */}
            {!washMoved && <TruckWashStation position={[-65, 0, 50]} rotation={0} />}

            {/* Cardboard compactor/baler for recycling - relocated to west periphery */}
            {/* ART B10: CardboardCompactor goes, here and at receiving, when B10 is on for good. */}
            {MODELLED_BALER ? (
              <YardCompactor
                // ART finPaving: it stood in the yard tractor's way; now by the west fence.
                position={artOn('finPaving') ? [-92.4, BALER_PAD_HEIGHT, 12] : [-65, 0, 25]}
                rotation={Math.PI / 2}
                label={BALER_LABEL}
              />
            ) : (
              <CardboardCompactor position={[-65, 0, 25]} rotation={Math.PI / 2} />
            )}

            {/* Time clock station */}
            {stationsOn ? (
              <KeypadPost position={[18, 0, 50]} rotation={Math.PI / 2} />
            ) : (
              <YardAccessNode position={[18, 0, 50]} rotation={Math.PI / 2} />
            )}

            {/* Air hose station */}
            <AirHoseStation position={[30, 0, 20]} rotation={-Math.PI / 2} />

            {/* Scale ticket kiosk, beside the scale on its booth side */}
            <ScaleTicketKiosk
              position={[-19, 0, scaleZ]}
              rotation={Math.PI}
              weightKg={SHIPPING_SCALE_WEIGHT_KG}
            />

            {/* Overhead crane in maintenance bay.
                This sits inside the FRONT TRUCK YARD group (offset +50 in z), and the
                MaintenanceBay is mounted OUTSIDE that group at world [85,0,30]. Local z=-20
                therefore lands the crane over the bay at world z=30 (was local z=30 -> world
                z=80, leaving it floating ~50 units north of the bay with no support). */}
            {/* ART D12: goes, with `OverheadCrane`, when D12 is on for good. */}
            {!artOn('D12') && (
              <OverheadCrane
                position={[
                  MAINTENANCE_GARAGE_POSITION[0],
                  5.5,
                  MAINTENANCE_GARAGE_POSITION[2] - SHIPPING_YARD_ORIGIN_Z,
                ]}
                spanWidth={10}
              />
            )}

            {/* Stretch wrap machine - moved out of dock apron to staging side */}
            {/* ART B1: goes when B1 is on for good, with StretchWrapMachine. Pallets are
                wrapped indoors, on the packing line, and never out in the rain. */}
            {!artOn('B1') && (
              <StretchWrapMachine position={[-28, 0, 24]} isActive={shippingDockVisual.doorsOpen} />
            )}

            {/* Pallet jack charging station - relocated to opposite staging lane */}
            <PalletJackChargingStation position={[26, 0, 24]} rotation={0} />

            {/* Truck alignment guides */}
            {!dockFitted && <TruckAlignmentGuides position={[0, 0, 0]} />}
          </YardDetailLOD>
        )}

        {/* Static decorative components (no useFrame) - always render */}
        {/* Fuel island - TESTING */}
        {/* <FuelIsland position={[-25, 0, 35]} rotation={Math.PI / 2} /> */}

        {/* Tire inspection area - TESTING */}
        {/* <TireInspectionArea position={[25, 0, 35]} rotation={Math.PI / 2} /> */}

        {/* Visitor parking lot */}

        {/* Propane tank cage - TESTING */}
        {/* <PropaneTankCage position={[38, 0, 10]} rotation={0} /> */}

        {/* Dumpster area - TESTING */}
        {/* <DumpsterArea position={[-35, 0, 15]} rotation={Math.PI / 2} /> */}

        {/* Manifest holder at dock - centered */}
        {!dockFitted && <ManifestHolder position={[5.5, 3, -1]} rotation={0} />}

        {/* Dock bumpers with wear indicators - moved forward to avoid wall */}
        <DockBumperWithWear
          position={[-DOCK_WEAR_BUMPER.x, DOCK_WEAR_BUMPER.y, 0]}
          wearLevel={0.3}
        />
        <DockBumperWithWear
          position={[DOCK_WEAR_BUMPER.x, DOCK_WEAR_BUMPER.y, 0]}
          wearLevel={0.4}
        />

        {/* Floor markings - centered */}
        <DockFloorMarkings />

        {/* Safety mirrors */}
        {!dockFitted && (
          <>
            <SafetyMirror position={[-6, 3, 5]} rotation={Math.PI / 4} />
            <SafetyMirror position={[6, 3, 5]} rotation={-Math.PI / 4} />
          </>
        )}

        {/* Fire extinguisher stations */}
        <FireExtinguisherStation position={[-5.5, 0, 0]} rotation={Math.PI / 2} />
        <FireExtinguisherStation position={[5.5, 0, 0]} rotation={-Math.PI / 2} />

        {/* PERFORMANCE: TruckAlignmentGuides and PalletJackChargingStation moved to showDecorativeAnimations block */}
      </group>

      {/* ========== SERVICE ASSETS (outside the front truck yard) ========== */}
      {/* Maintenance bay - positioned at actual world coordinates */}
      <MaintenanceBay
        position={MAINTENANCE_GARAGE_POSITION}
        rotation={SITE_LAYOUT.serviceYard.maintenanceGarage.rotation}
      />

      {/* Trailer drop yard - positioned away from dock */}
      <TrailerDropYard
        position={TRAILER_DROP_YARD_POSITION}
        rotation={SITE_LAYOUT.serviceYard.trailerDropYard.rotation}
      />

      {/* Fleet telemetry hub - positioned east of shipping dock at world coordinates */}
      <FleetTelemetryHub
        position={FLEET_TELEMETRY_HUB_POSITION}
        rotation={SITE_LAYOUT.serviceYard.fleetTelemetryHub.rotation}
      />

      {/* Shipping truck */}
      <group ref={shippingTruckRef} name="shipping-truck" position={[20, 0, 160]}>
        <TruckVisualLOD
          colour="#275d76"
          company="FLOUR EXPRESS"
          plateNumber="FLR 2847"
          wheelRotationRef={shippingWheelRotation}
          stateRef={shippingTruckStateRef}
          grime={0.82}
        />
      </group>

      {/* ========== RECEIVING DOCK (Back of building, z=-50) ========== */}
      {/* Wall is at z=-48, dock rotated 180deg so local -z = world +z */}
      <group position={[0, 0, -50]} rotation={[0, Math.PI, 0]}>
        {/* Dock platform - split into two sections with forklift channel in center */}
        <DockPlatformSection side={-1} />
        <DockPlatformSection side={1} />
        {/* Forklift channel floor. A thin slab: the docked trailer's rear tandem
            stands on this strip, and a 0.3 m block swallowed the tyres. */}
        <mesh position={[0, 0.01, 1.2]} receiveShadow>
          <boxGeometry args={[4, 0.02, 5.8]} />
          <meshStandardMaterial color="#374151" roughness={0.9} />
        </mesh>
        {/* Yellow safety stripes on channel edges */}
        <mesh position={[-1.85, 0.03, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.3, 5.8]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.85} />
        </mesh>
        <mesh position={[1.85, 0.03, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.3, 5.8]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.85} />
        </mesh>

        {/* Dock bumpers - centered for single bay (narrower to fit platform) */}
        {(dockWall ? SIDE_BUMPER_BLOCKS : DOCK_BUMPER_BLOCKS).map((block) => (
          <mesh key={block.x} position={[block.x, block.y, block.u]}>
            <boxGeometry args={[block.width, block.height, block.depth]} />
            <meshStandardMaterial {...DOCK_RUBBER_FINISH} />
          </mesh>
        ))}

        {dockWall ? (
          <>
            <DockPlate dock="receiving" />
            <DockShutter dock="receiving" />
          </>
        ) : (
          <>
            <DockLeveler isDeployed={receivingDockVisual.levelerDeployed} />

            {/* Roll-up dock door - at wall opening */}
            <RollUpDoor position={[0, 0, -1.8]} isOpen={receivingDockVisual.doorsOpen} />
          </>
        )}

        {/* Dock shelter */}
        <DockShelter
          position={[0, dockWall ? DOCK_SHELTER_LIFT : 0, 1]}
          isCompressed={grainIn || receivingDockVisual.dockLocked}
        />

        {dockWall ? (
          WALL_STATUS_LAMPS.map((at) => (
            <DockStatusLight key={at[0]} position={[...at]} isRestrained={receivingLocked} />
          ))
        ) : (
          <>
            <DockStatusLight position={[-5, 4, -1.78]} isRestrained={receivingLocked} />
            <DockStatusLight position={[5, 4, -1.78]} isRestrained={receivingLocked} />
          </>
        )}
        {dockWall ? <DockApronFloods onWall tip /> : <DockApronFloods />}
        {dockFitted && (
          <>
            <DockFittings dock="receiving" wall={dockWall} />
            <DockMirrorLabels />
            <ManifestHolder position={manifestAt(dockWall)} />
          </>
        )}

        {/* Concrete bollards around dock */}
        <OptimizedBollardInstances
          positions={[
            [-5.5, 0, 2],
            [5.5, 0, 2],
            [-5.5, 0, 5],
            [5.5, 0, 5],
          ]}
        />

        <DockFacadeSign
          dock="receiving"
          title="RECEIVING"
          subtitle="DOCK 2 - INBOUND"
          subtitleColor="#f97316"
          onWall={dockWall}
          lettersBehind={dockFitted && !dockWall}
        />

        {/* Wheel chocks - deployed when truck is docked */}
        {WHEEL_CHOCK_SPOTS.receiving.map((spot, i) => (
          <WheelChock key={i} {...spot} isDeployed={receivingDockVisual.chocksDeployed} />
        ))}
      </group>

      {/* ========== BACK TRUCK YARD ========== */}
      <group position={[0, 0, -50]}>
        {/* The yard stack, on CLAUDE.md's exterior ground scheme: one Y for all
            three surfaces, separated by polygonOffset alone - yard unbiased (0) in front of the
            terrain's `exteriorBase` +6 and the shuttle turnaround's +3, apron
            `exteriorTop` -1 in front of the yard, paint in front of both
            (`OptimizedStripeInstances` carries `strong` -4). The stack and its
            reasoning live in `truckbay/yardSurfaces.ts`.

            This was a pure Y-separation stack: yard 0.08, apron 0.12, paint
            0.16. The comment on the yard cited "main asphalt at y=-0.05", a
            surface that no longer exists anywhere in this file, and 0.08 was
            clearance for `TerrainGround`'s old 0.05 default. Against the
            terrain's real datum of -0.02 that left the single largest authored
            ground plane on the site - 60 x 60 m - floating 10 cm over the
            asphalt the terrain splat already paints beneath it, with the apron
            14 cm up and the paint 18 cm up. */}
        <mesh
          position={[0, EXTERIOR_LAYERS.ground, -30]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial {...YARD_TARMAC_SURFACE} />
        </mesh>

        {/* Dock apron, in front of the yard it sits on */}
        <mesh
          position={[0, EXTERIOR_LAYERS.ground, -8]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[20, 16]} />
          <meshStandardMaterial {...APRON_CONCRETE_SURFACE} />
        </mesh>

        {/* Road markings, on the ground-overlay datum in front of the apron */}
        {/* ART finPaving: goes when finPaving is on for good, with the guide line below. */}
        {!(paintPlain && yardGroundOn) && (
          <>
            <OptimizedStripeInstances positions={RECEIVING_WEST_LANE_STRIPES} />
            <OptimizedStripeInstances positions={RECEIVING_EAST_LANE_STRIPES} />
          </>
        )}

        {/* The blue guide line and the red stop bar, mirrored into this yard's
            outward -z from `truckbay/dockApronLayout.ts`. */}
        {(paintPlain ? [] : grainIn ? clearOfGrate([DOCK_GUIDE_MARK]) : [DOCK_GUIDE_MARK]).map(
          (mark) => (
            <DockPaintLine
              key={mark.id}
              position={[0, EXTERIOR_LAYERS.groundOverlay, -spanOf(mark).centre]}
              width={DOCK_GUIDE_LINES.width}
              length={spanOf(mark).length}
              along="z"
              color={DOCK_PAINT.blue}
              bias="moderate"
              renderOrder={10}
            />
          )
        )}

        <DockPaintLine
          position={[0, EXTERIOR_LAYERS.groundOverlay, -DOCK_STOP_BAR.u]}
          width={DOCK_STOP_BAR.depth}
          length={DOCK_STOP_BAR.width}
          along="x"
          color={DOCK_PAINT.red}
          bias="moderate"
          renderOrder={10}
        />

        {/* Speed bumps relocated to service lanes on yard edges */}
        {/* ART endYard: goes when endYard is on for good. Both lay off the lane, over its kerb. */}
        {!artOn('endYard') && (
          <OptimizedSpeedBumpInstances
            bumps={[{ position: [-28, 0, -45] }, { position: [28, 0, -45] }]}
          />
        )}

        {/* Traffic cones - relocated to dock edges to not block truck path */}
        <OptimizedTrafficConeInstances
          positions={[
            [-8, 0, -5],
            [-6, 0, -5],
            [6, 0, -5],
            [8, 0, -5],
          ]}
        />

        {/* Concrete bollards at yard edges - moved outward to not block trucks */}
        <OptimizedBollardInstances
          positions={[
            [-28, 0, -55],
            [28, 0, -55],
            // Off the tyre deck and the diesel island, each beside its mast (D18).
            stationsOn ? [-28.9, 0, -31.2] : [-28, 0, -35],
            stationsOn ? [31.1, 0, -33.4] : [28, 0, -35],
          ]}
        />

        {/* No idling signs - relocated near bollards at yard perimeter */}
        <NoIdlingSign position={[-30, 0, -45]} rotation={-Math.PI / 2} />
        <NoIdlingSign position={[30, 0, -45]} rotation={Math.PI / 2} />

        {[
          // The deck runs under the one, the shelter's roof past the other (D18).
          stationsOn ? [-30, -31.2] : [-30, -35],
          stationsOn ? [31.1, -35] : [30, -35],
          [-30, -55],
          [30, -55],
        ].map(([x, z], i) => (
          <group key={i} position={[x, 0, z]}>
            <ExteriorLampPool radius={YARD_MAST.poolRadius} />
            {/* Light pole - 14 units tall, centered at y=7, so top is at y=14 */}
            <mesh position={[0, 7, 0]}>
              <cylinderGeometry args={[0.12, 0.15, 14, 8]} />
              <meshStandardMaterial {...mastPaint} />
            </mesh>
            {/* Fixture - positioned at y=14.2 so it sits flush on pole top at y=14 */}
            <mesh position={[0, 14.2, 0]}>
              <boxGeometry args={[2, 0.4, 1]} />
              <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
            </mesh>
            <mesh position={[0, 13.97, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
              <boxGeometry args={[1.55, 0.08, 0.72]} />
            </mesh>
            {yardLampsEnabled && (
              <ExteriorPointLight position={[0, 14, 0]} intensity={30} distance={35} />
            )}
          </group>
        ))}

        {/* Guard shack porch light, kept out of YardDetailLOD (see above). */}
        {showDecorativeAnimations && yardLampsEnabled && (
          <ExteriorPointLight position={GUARD_SHACK_LAMP_RECEIVING} intensity={15} distance={15} />
        )}

        {/* Painted on the yard, so it takes the yard's overlay datum. At the
            literal 0.05 it was UNDER the tarmac slab at 0.08 and had never
            been visible in any capture; it is 1 cm of clean separation now. */}
        {/* The shipping legend turned half a revolution about the site origin. */}
        <Text
          surface="painted-ground"
          position={[
            -TRUCK_STAGING_LETTERING.x,
            EXTERIOR_LAYERS.groundOverlay,
            -(TRUCK_STAGING_LETTERING.z - SHIPPING_YARD_ORIGIN_Z),
          ]}
          rotation={[-Math.PI / 2, 0, TRUCK_STAGING_LETTERING.yaw + Math.PI]}
          fontSize={TRUCK_STAGING_LETTERING.fontSize}
          color={TRUCK_STAGING_LETTERING.color}
          anchorX="center"
          anchorY="middle"
        >
          {TRUCK_STAGING_LETTERING.text}
        </Text>

        {/* Road tunnel: SITE_LAYOUT.roadTunnels.north, mounted in FactoryExterior. */}

        {/* Road extension connecting truck yard to tunnel. Ground datum with
            `exteriorTop`, centre line on the overlay datum with
            `exteriorOverlay`. Both carried literal clearances (0.07 / 0.09) for
            `TerrainGround`'s old 0.05 default and NEITHER had a polygonOffset,
            so the offsets are new and are now what holds them off the terrain. */}
        {/* The full 16 m carriageway, x -28 to -12, z -225 to -105: see the
            shipping road above (2026-11-07). */}
        <mesh
          position={[-20, EXTERIOR_LAYERS.ground, -115]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[16, 120]} />
          <meshStandardMaterial {...ROAD_TARMAC_SURFACE} />
        </mesh>
        {/* ART D16, A9: goes when either is on for good. FactoryExterior paints the dashes. */}
        {!oneCentreLine && (
          <mesh
            position={[-20, EXTERIOR_LAYERS.groundOverlay, -115]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[0.15, 120]} />
            <meshStandardMaterial
              color="#fbbf24"
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
              polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
              roughness={0.85}
            />
          </mesh>
        )}

        {/* Receiving-yard counterpart to the shipping detail LOD above. */}
        {showDecorativeAnimations && (
          <YardDetailLOD centre={[0, -100]}>
            {/* Weight scale at yard entrance: the shipping placement turned half
                a revolution, world (16, -100), off the back-in lane. */}
            <WeightScale
              position={[16, 0, -50]}
              rotation={0}
              weightKg={RECEIVING_SCALE_WEIGHT_KG}
            />

            {/* Guard shack at entrance - relocated to periphery */}
            <GuardShack
              position={[-45, 0, -60]}
              rotation={Math.PI / 2}
              gateOpen={receivingDockVisual.gateOpen}
            />

            {/* Intercom call box at guard shack - relocated with guard shack */}
            <IntercomCallBox position={[-40, 0, -60]} rotation={Math.PI / 2} />

            {/* Fuel island */}
            <FuelIsland position={[25, 0, -35]} rotation={-Math.PI / 2} />

            {/* Tire inspection area, world (-27.5, -85). Its road-side posts are
                at x -24, 0.1 m off the inbound truck's lane, which keeps right at
                x -22.5; at -25 they stood in it once the trucks stopped driving
                the x -20 centre line (truckController footprint test). */}
            {stationsOn ? (
              <TyreCheck position={[-27.5, 0, -35]} rotation={-Math.PI / 2} />
            ) : (
              <TireInspectionArea position={[-27.5, 0, -35]} rotation={-Math.PI / 2} />
            )}

            {/* Yard jockey patrolling. World (35, -92): the shipping jockey's
                place turned half a revolution, pulled 2 m clear of the fuel
                island canopy. At local (0, -25) its 16 m shuttle crossed the
                receiving truck's back-in lane at z -75. */}
            {/* ART D5: goes when D5 is on for good. */}
            {!shunting && <YardJockey position={[35, 0, -42]} rotation={Math.PI} />}

            {/* Dumpster area for receiving - relocated to east periphery */}
            <DumpsterArea position={[65, 0, -25]} rotation={-Math.PI / 2} />
            {liveryOn && <BinLivery position={[65, 0, -25]} rotation={[0, -Math.PI / 2, 0]} />}

            {/* Cardboard compactor/baler for receiving area - relocated to east periphery */}
            {MODELLED_BALER ? (
              <YardCompactor
                position={[65, artOn('finPaving') ? BALER_PAD_HEIGHT : 0, -15]}
                rotation={-Math.PI / 2}
                label={BALER_LABEL}
              />
            ) : (
              <CardboardCompactor position={[65, 0, -15]} rotation={-Math.PI / 2} />
            )}

            {/* Time clock station for receiving area - moved to yard */}
            {stationsOn ? (
              <KeypadPost position={[-18, 0, -52]} rotation={-Math.PI / 2} />
            ) : (
              <YardAccessNode position={[-18, 0, -52]} rotation={-Math.PI / 2} />
            )}

            {/* Air hose station */}
            <AirHoseStation position={[-30, 0, -20]} rotation={Math.PI / 2} />

            {/* Scale ticket kiosk */}
            <ScaleTicketKiosk
              position={[19, 0, -50]}
              rotation={0}
              weightKg={RECEIVING_SCALE_WEIGHT_KG}
            />

            {/* Stretch wrap machine - moved to yard */}
            {/* ART B1: goes when B1 is on for good */}
            {!artOn('B1') && (
              <StretchWrapMachine
                position={[28, 0, -24]}
                rotation={Math.PI}
                isActive={receivingDockVisual.doorsOpen}
              />
            )}

            {/* Pallet jack charging station */}
            <PalletJackChargingStation position={[-26, 0, -24]} rotation={Math.PI / 2} />

            {/* Truck alignment guides, turned to face this yard: the component
                is authored for the front yard, and unrotated its lines ran 6.5 m
                through the -48 wall with the projectors inside the mill. */}
            <group rotation={[0, Math.PI, 0]}>
              {!dockFitted && <TruckAlignmentGuides position={[0, 0, 0]} />}
            </group>
          </YardDetailLOD>
        )}

        {/* Manifest holder at dock - centered */}
        {!dockFitted && <ManifestHolder position={[5.5, 3, 1]} rotation={0} />}

        {/* Dock bumpers with wear indicators - moved forward to avoid wall */}
        <DockBumperWithWear
          position={[-DOCK_WEAR_BUMPER.x, DOCK_WEAR_BUMPER.y, 0]}
          wearLevel={0.5}
        />
        <DockBumperWithWear
          position={[DOCK_WEAR_BUMPER.x, DOCK_WEAR_BUMPER.y, 0]}
          wearLevel={0.2}
        />

        {/* Floor markings - centered */}
        <group rotation={[0, Math.PI, 0]}>
          <DockFloorMarkings marks={grainIn ? clearOfGrate(DOCK_MARKS) : DOCK_MARKS} />
        </group>

        {/* Safety mirrors */}
        {!dockFitted && (
          <>
            <SafetyMirror position={[-6, 3, -5]} rotation={Math.PI + Math.PI / 4} />
            <SafetyMirror position={[6, 3, -5]} rotation={Math.PI - Math.PI / 4} />
          </>
        )}

        {/* Fire extinguisher stations */}
        <FireExtinguisherStation position={[-5.5, 0, 0]} rotation={Math.PI / 2} />
        <FireExtinguisherStation position={[5.5, 0, 0]} rotation={-Math.PI / 2} />

        {/* PERFORMANCE: TruckAlignmentGuides and PalletJackChargingStation moved to showDecorativeAnimations block */}
      </group>

      {/* Receiving truck */}
      <group ref={receivingTruckRef} name="receiving-truck" position={[-20, 0, -160]}>
        <TruckVisualLOD
          colour="#9a4e35"
          company="GRAIN CO"
          plateNumber="GRN 5921"
          wheelRotationRef={receivingWheelRotation}
          stateRef={receivingTruckStateRef}
          grime={0.52}
        />
      </group>
      {grainIn && <GrainIntake stateRef={receivingTruckStateRef} />}
    </group>
  );
};

// Realistic truck with all the bells and whistles
export const RealisticTruck: React.FC<{
  color: string;
  company: string;
  plateNumber: string;
  wheelRotation: React.MutableRefObject<number>;
  throttle: React.MutableRefObject<number>;
  trailerAngle: React.MutableRefObject<number>;
  getTruckState: () => TruckAnimState;
}> = ({ color, company, plateNumber, wheelRotation, throttle, trailerAngle, getTruckState }) => {
  const frontLeftWheelRef = useRef<THREE.Mesh>(null);
  const frontRightWheelRef = useRef<THREE.Mesh>(null);
  const rearWheelsRef = useRef<THREE.Group>(null);
  const trailerRef = useRef<THREE.Group>(null);
  const leftDoorRef = useRef<THREE.Mesh>(null);
  const rightDoorRef = useRef<THREE.Mesh>(null);
  const brakeLightLeftRef = useRef<THREE.MeshStandardMaterial>(null);
  const brakeLightRightRef = useRef<THREE.MeshStandardMaterial>(null);
  const reverseLightLeftRef = useRef<THREE.MeshStandardMaterial>(null);
  const reverseLightRightRef = useRef<THREE.MeshStandardMaterial>(null);
  const leftSignalRef = useRef<THREE.MeshStandardMaterial>(null);
  const rightSignalRef = useRef<THREE.MeshStandardMaterial>(null);
  const markerLightsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  // Physics refs
  const cabBodyRef = useRef<THREE.Group>(null);
  const steerLeftRef = useRef<THREE.Group>(null);
  const steerRightRef = useRef<THREE.Group>(null);

  const quality = useGraphicsStore((state) => state.graphics.quality);
  const truckId = useMemo(() => `truck-${company}-${Math.random()}`, [company]);

  // Only show minor details on high/ultra quality
  const showMinorDetails = quality === 'high' || quality === 'ultra';

  // Register truck components with the animation manager
  useEffect(() => {
    // Need to ensure refs are initialized before registering
    const checkAndRegister = () => {
      if (frontLeftWheelRef.current && trailerRef.current) {
        registerTruckComponents(truckId, {
          cabRef: cabBodyRef,
          trailerRef,
          frontLeftWheelRef,
          frontRightWheelRef,
          rearWheelsRef,
          leftDoorRef,
          rightDoorRef,
          brakeLightLeftRef,
          brakeLightRightRef,
          reverseLightLeftRef,
          reverseLightRightRef,
          leftSignalRef,
          rightSignalRef,
          markerLightsRef,
          cabBodyRef,
          wheelRotation,
          trailerAngle,
          steerLeftRef,
          steerRightRef,
          getTruckState,
        });
      }
    };

    // Use a small timeout to ensure refs are initialized
    const timeoutId = setTimeout(checkAndRegister, 0);

    return () => {
      clearTimeout(timeoutId);
      unregisterTruckComponents(truckId);
    };
  }, [truckId, getTruckState]);

  const isEngineRunning = getTruckState().phase !== 'docked' || throttle.current > 0.05;

  return (
    <group>
      {/* === CAB === */}
      <group position={[0, 0, 2]} ref={cabBodyRef}>
        {/* Main cab body */}
        <mesh position={[0, 2, 0]} castShadow>
          <boxGeometry args={[2.8, 2.4, 2.2]} />
          <meshStandardMaterial color={color} metalness={0.4} roughness={0.6} />
        </mesh>

        {/* Hood */}
        <mesh position={[0, 1.2, 1.5]}>
          <boxGeometry args={[2.6, 1, 1.2]} />
          <meshStandardMaterial color={color} metalness={0.4} roughness={0.6} />
        </mesh>

        {/* Windshield */}
        <mesh position={[0, 2.6, 1.2]} rotation={[0.3, 0, 0]}>
          <planeGeometry args={[2.4, 1.4]} />
          <meshStandardMaterial color="#1e3a5f" metalness={0.95} roughness={0.05} />
        </mesh>

        {/* Side windows */}
        {[-1.41, 1.41].map((x, i) => (
          <mesh key={i} position={[x, 2.4, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[1.8, 1.2]} />
            <meshStandardMaterial
              color="#1e3a5f"
              metalness={0.9}
              roughness={0.1}
              transparent
              opacity={0.8}
            />
          </mesh>
        ))}

        {/* Roof fairing */}
        <mesh position={[0, 3.5, -0.3]}>
          <boxGeometry args={[2.6, 0.8, 1.8]} />
          <meshStandardMaterial color={color} metalness={0.4} roughness={0.6} />
        </mesh>

        {/* === CAB MARKER LIGHTS (orange roof lights) === */}
        {[-1.1, -0.55, 0, 0.55, 1.1].map((x, i) => (
          <mesh key={i} position={[x, 3.95, 0.5]}>
            <boxGeometry args={[0.15, 0.08, 0.1]} />
            <meshStandardMaterial
              ref={(el) => {
                if (el) markerLightsRef.current[i] = el;
              }}
              color="#f97316"
              emissive="#f97316"
              emissiveIntensity={0.4}
            />
          </mesh>
        ))}

        {/* Exhaust stacks */}
        <mesh position={[-1.2, 2.8, -0.8]}>
          <cylinderGeometry args={[0.08, 0.1, 1.5, 8]} />
          <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[1.2, 2.8, -0.8]}>
          <cylinderGeometry args={[0.08, 0.1, 1.5, 8]} />
          <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
        </mesh>

        {/* Exhaust smoke */}
        {showMinorDetails && (
          <>
            <ExhaustSmoke
              position={[-1.2, 3.6, -0.8]}
              throttle={throttle.current}
              isRunning={isEngineRunning}
            />
            <ExhaustSmoke
              position={[1.2, 3.6, -0.8]}
              throttle={throttle.current}
              isRunning={isEngineRunning}
            />
          </>
        )}

        {/* Side mirrors */}
        {[-1.6, 1.6].map((x, i) => (
          <group key={i} position={[x, 2.2, 1]}>
            <mesh>
              <boxGeometry args={[0.1, 0.4, 0.3]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[x > 0 ? 0.15 : -0.15, 0, 0]}>
              <boxGeometry args={[0.05, 0.3, 0.25]} />
              <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.1} />
            </mesh>
          </group>
        ))}

        {/* Headlights */}
        {[-0.9, 0.9].map((x, i) => (
          <mesh key={i} position={[x, 1.4, 2.1]}>
            <circleGeometry args={[0.2, 16]} />
            <meshStandardMaterial color="#fef3c7" emissive="#fef3c7" emissiveIntensity={0.5} />
          </mesh>
        ))}

        {/* Turn signals (front) */}
        <mesh position={[-1.3, 1.2, 2.1]}>
          <circleGeometry args={[0.1, 12]} />
          <meshStandardMaterial
            ref={leftSignalRef}
            color="#f97316"
            emissive="#f97316"
            emissiveIntensity={0.1}
          />
        </mesh>
        <mesh position={[1.3, 1.2, 2.1]}>
          <circleGeometry args={[0.1, 12]} />
          <meshStandardMaterial
            ref={rightSignalRef}
            color="#f97316"
            emissive="#f97316"
            emissiveIntensity={0.1}
          />
        </mesh>

        {/* Grille */}
        <mesh position={[0, 1.2, 2.11]}>
          <planeGeometry args={[1.8, 0.8]} />
          <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
        </mesh>

        {/* Front bumper */}
        <mesh position={[0, 0.5, 2]}>
          <boxGeometry args={[2.8, 0.4, 0.3]} />
          <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
        </mesh>

        {/* Front license plate */}
        <LicensePlate position={[0, 0.5, 2.16]} plateNumber={plateNumber} />

        {/* Headlight beams - only on high/ultra quality */}
        {showMinorDetails && (
          <>
            <HeadlightBeam
              position={[-0.9, 1.4, 2.1]}
              rotation={[-0.1, 0, 0]}
              isOn={isEngineRunning}
            />
            <HeadlightBeam
              position={[0.9, 1.4, 2.1]}
              rotation={[-0.1, 0, 0]}
              isOn={isEngineRunning}
            />
          </>
        )}

        {/* === FUEL TANKS (on cab sides) === */}
        <FuelTank position={[-1.6, 0.8, -0.3]} side="left" />
        <FuelTank position={[1.6, 0.8, -0.3]} side="right" />

        {/* === DEF TANKS (smaller blue tanks next to fuel) === */}
        <DEFTank position={[-1.6, 0.5, 0.5]} side="left" />
        <DEFTank position={[1.6, 0.5, 0.5]} side="right" />

        {/* === CB ANTENNA (on roof) === */}
        {showMinorDetails && <CBAntennaComponent position={[1, 4, -0.2]} />}

        {/* === SUN VISOR (above windshield) === */}
        {showMinorDetails && <SunVisor position={[0, 3.3, 1.4]} color={color} />}
      </group>

      {/* === FIFTH WHEEL COUPLING (between cab and trailer) === */}
      <FifthWheelCoupling position={[0, 1.1, 0]} />

      {/* === TRAILER (articulated) === */}
      <group ref={trailerRef} position={[0, 0, -5]}>
        {/* Main trailer body */}
        <mesh position={[0, 2.5, 0]}>
          <boxGeometry args={[3.2, 3.8, 11]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.4} roughness={0.4} />
        </mesh>

        {/* Trailer roof ribs */}
        {[-4, -2, 0, 2, 4].map((z, i) => (
          <mesh key={i} position={[0, 4.45, z]}>
            <boxGeometry args={[3.3, 0.1, 0.3]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.3} />
          </mesh>
        ))}

        {/* Trailer undercarriage */}
        <mesh position={[0, 0.6, 0]}>
          <boxGeometry args={[2.8, 0.4, 10]} />
          <meshStandardMaterial color="#1f2937" roughness={0.8} />
        </mesh>

        {/* === AIR TANKS (under trailer) === */}
        <AirTank position={[-0.8, 0.25, 2]} />
        <AirTank position={[0.8, 0.25, 2]} />
        <AirTank position={[-0.8, 0.25, 0]} />
        <AirTank position={[0.8, 0.25, 0]} />

        {/* === GLAD HANDS (air brake connections) === */}
        <GladHands position={[0, 1.2, 5.3]} />

        {/* === DOT MARKER LIGHTS (along trailer sides) === */}
        <DOTMarkerLights side="left" />
        <DOTMarkerLights side="right" />

        {/* === ICC REFLECTIVE TAPE (along trailer sides) === */}
        <ICCReflectiveTape side="left" />
        <ICCReflectiveTape side="right" />

        {/* === HAZMAT PLACARDS on trailer === */}
        {/* Front of trailer */}
        <HazmatPlacard position={[0, 3.5, 5.51]} rotation={[0, 0, 0]} type="non-hazardous" />
        {/* Rear of trailer */}
        <HazmatPlacard position={[0, 3.5, -5.51]} rotation={[0, Math.PI, 0]} type="non-hazardous" />
        {/* Left side */}
        <HazmatPlacard
          position={[-1.61, 3.5, 0]}
          rotation={[0, -Math.PI / 2, 0]}
          type="non-hazardous"
        />
        {/* Right side */}
        <HazmatPlacard
          position={[1.61, 3.5, 0]}
          rotation={[0, Math.PI / 2, 0]}
          type="non-hazardous"
        />

        {/* === SLIDING TANDEM AXLES === */}
        <SlidingTandemAxles position={[0, 0, -3.25]} />

        {/* === LANDING GEAR (front of trailer) === */}
        <LandingGear position={[0, 0, 4.5]} />

        {/* === ENHANCED MUD FLAPS with company logos === */}
        <MudflapWithLogo position={[-1.7, 0.35, -4.8]} company={company} />
        <MudflapWithLogo position={[1.7, 0.35, -4.8]} company={company} />

        {/* Logos */}
        {company === 'GRAIN CO' ? (
          <>
            <GrainCoLogo side="right" />
            <GrainCoLogo side="left" />
          </>
        ) : (
          <>
            <FlourExpressLogo side="right" />
            <FlourExpressLogo side="left" />
          </>
        )}

        {/* === ANIMATED TRAILER DOORS === */}
        {/* Left door */}
        <group position={[-1.55, 2.2, -5.5]}>
          <mesh ref={leftDoorRef} position={[0.75, 0, 0]}>
            <boxGeometry args={[1.5, 3.4, 0.1]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.4} />
          </mesh>
        </group>
        {/* Right door */}
        <group position={[1.55, 2.2, -5.5]}>
          <mesh ref={rightDoorRef} position={[-0.75, 0, 0]}>
            <boxGeometry args={[1.5, 3.4, 0.1]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.4} />
          </mesh>
        </group>

        {/* Door hinges */}
        {[-1.6, 1.6].map((x, i) => (
          <group key={i}>
            <mesh position={[x, 1.5, -5.5]}>
              <cylinderGeometry args={[0.05, 0.05, 0.3, 6]} />
              <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[x, 3, -5.5]}>
              <cylinderGeometry args={[0.05, 0.05, 0.3, 6]} />
              <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
            </mesh>
          </group>
        ))}

        {/* === REAR LIGHTS === */}
        <mesh position={[-1.4, 1.8, -5.56]}>
          <boxGeometry args={[0.4, 0.6, 0.05]} />
          <meshStandardMaterial
            ref={brakeLightLeftRef}
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={0.2}
          />
        </mesh>
        <mesh position={[1.4, 1.8, -5.56]}>
          <boxGeometry args={[0.4, 0.6, 0.05]} />
          <meshStandardMaterial
            ref={brakeLightRightRef}
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={0.2}
          />
        </mesh>

        <mesh position={[-1.4, 1.1, -5.56]}>
          <boxGeometry args={[0.3, 0.3, 0.05]} />
          <meshStandardMaterial
            ref={reverseLightLeftRef}
            color="#ffffff"
            emissive="#ffffff"
            emissiveIntensity={0}
          />
        </mesh>
        <mesh position={[1.4, 1.1, -5.56]}>
          <boxGeometry args={[0.3, 0.3, 0.05]} />
          <meshStandardMaterial
            ref={reverseLightRightRef}
            color="#ffffff"
            emissive="#ffffff"
            emissiveIntensity={0}
          />
        </mesh>

        {/* Reflectors */}
        <mesh position={[0, 0.8, -5.56]}>
          <boxGeometry args={[2, 0.15, 0.05]} />
          <meshStandardMaterial color="#ef4444" metalness={0.8} roughness={0.2} />
        </mesh>

        {/* DOT bumper */}
        <mesh position={[0, 0.4, -5.4]}>
          <boxGeometry args={[3, 0.3, 0.15]} />
          <meshStandardMaterial color="#dc2626" roughness={0.6} />
        </mesh>

        {/* Rear license plate */}
        <LicensePlate
          position={[0, 0.6, -5.58]}
          rotation={[0, Math.PI, 0]}
          plateNumber={plateNumber}
        />

        {/* Rear wheels (dual) */}
        <group ref={rearWheelsRef}>
          {[-1.3, -1.55, 1.3, 1.55].map((x, i) => (
            <group key={i}>
              <mesh position={[x, 0.55, -2.5]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.55, 0.55, 0.3, 12]} />
                <meshStandardMaterial color="#1f2937" roughness={0.7} />
              </mesh>
              <mesh position={[x, 0.55, -4]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.55, 0.55, 0.3, 12]} />
                <meshStandardMaterial color="#1f2937" roughness={0.7} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* === FRONT WHEELS === */}
      <group ref={steerLeftRef} position={[-1.4, 0.55, 2.5]}>
        <mesh ref={frontLeftWheelRef} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.55, 0.55, 0.35, 12]} />
          <meshStandardMaterial color="#1f2937" roughness={0.7} />
        </mesh>
        {/* Hub */}
        <mesh position={[-0.18, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.2, 0.2, 0.05, 12]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.1} />
        </mesh>
      </group>

      <group ref={steerRightRef} position={[1.4, 0.55, 2.5]}>
        <mesh ref={frontRightWheelRef} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.55, 0.55, 0.35, 12]} />
          <meshStandardMaterial color="#1f2937" roughness={0.7} />
        </mesh>
        {/* Hub */}
        <mesh position={[0.18, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.2, 0.2, 0.05, 12]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.1} />
        </mesh>
      </group>

      {/* Wheel hubs (chrome) - REMOVED: now inside steering groups */}
    </group>
  );
};

// GRAIN CO Logo - Heritage shield design with stylized wheat icon
const GrainCoLogo: React.FC<{ side: 'left' | 'right' }> = ({ side }) => {
  const xPos = side === 'right' ? 1.61 : -1.61;
  const rotY = side === 'right' ? Math.PI / 2 : -Math.PI / 2;

  return (
    <group position={[xPos, 2.5, 0]} rotation={[0, rotY, 0]}>
      {/* Base panel - deep maroon */}
      <mesh position={[0, 0, -0.04]}>
        <boxGeometry args={[9, 3.2, 0.08]} />
        <meshStandardMaterial color="#450a0a" metalness={0.5} roughness={0.5} />
      </mesh>

      {/* Main panel - rich red */}
      <mesh position={[0, 0, 0.01]}>
        <boxGeometry args={[8.7, 3, 0.05]} />
        <meshStandardMaterial color="#991b1b" metalness={0.35} roughness={0.55} />
      </mesh>

      {/* Gold border frame - top */}
      <mesh position={[0, 1.4, 0.05]}>
        <boxGeometry args={[8.5, 0.08, 0.03]} />
        <meshStandardMaterial color="#d4a017" metalness={0.9} roughness={0.1} />
      </mesh>
      {/* Gold border frame - bottom */}
      <mesh position={[0, -1.4, 0.05]}>
        <boxGeometry args={[8.5, 0.08, 0.03]} />
        <meshStandardMaterial color="#d4a017" metalness={0.9} roughness={0.1} />
      </mesh>
      {/* Gold border frame - left */}
      <mesh position={[-4.2, 0, 0.05]}>
        <boxGeometry args={[0.08, 2.72, 0.03]} />
        <meshStandardMaterial color="#d4a017" metalness={0.9} roughness={0.1} />
      </mesh>
      {/* Gold border frame - right */}
      <mesh position={[4.2, 0, 0.05]}>
        <boxGeometry args={[0.08, 2.72, 0.03]} />
        <meshStandardMaterial color="#d4a017" metalness={0.9} roughness={0.1} />
      </mesh>

      {/* === SHIELD MEDALLION with WHEAT === */}
      <group position={[-2.8, 0, 0.06]}>
        {/* Shield outer - gold */}
        <mesh position={[0, 0.05, 0]}>
          <boxGeometry args={[1.6, 1.9, 0.06]} />
          <meshStandardMaterial color="#d4a017" metalness={0.85} roughness={0.15} />
        </mesh>
        {/* Shield bottom point */}
        <mesh position={[0, -1.05, 0]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.6, 0.6, 0.06]} />
          <meshStandardMaterial color="#d4a017" metalness={0.85} roughness={0.15} />
        </mesh>

        {/* Shield inner - dark */}
        <mesh position={[0, 0.1, 0.04]}>
          <boxGeometry args={[1.35, 1.6, 0.04]} />
          <meshStandardMaterial color="#7f1d1d" metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[0, -0.85, 0.04]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.42, 0.42, 0.04]} />
          <meshStandardMaterial color="#7f1d1d" metalness={0.4} roughness={0.5} />
        </mesh>

        {/* Wheat Icon - 3 stalks with chevron grains */}
        <group position={[0, 0.15, 0.08]}>
          {/* Center stalk */}
          <mesh position={[0, -0.3, 0]}>
            <boxGeometry args={[0.04, 0.6, 0.02]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* Center grain head - chevrons */}
          {[0.4, 0.25, 0.1, -0.05].map((y, i) => (
            <group key={`cg-${i}`} position={[0, y, 0]}>
              <mesh position={[-0.08, 0, 0]} rotation={[0, 0, 0.5]}>
                <boxGeometry args={[0.12, 0.04, 0.02]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.75} roughness={0.25} />
              </mesh>
              <mesh position={[0.08, 0, 0]} rotation={[0, 0, -0.5]}>
                <boxGeometry args={[0.12, 0.04, 0.02]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.75} roughness={0.25} />
              </mesh>
            </group>
          ))}

          {/* Left stalk */}
          <mesh position={[-0.25, -0.35, 0]} rotation={[0, 0, 0.15]}>
            <boxGeometry args={[0.035, 0.5, 0.02]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* Left grain head */}
          {[0.3, 0.18, 0.06].map((y, i) => (
            <group key={`lg-${i}`} position={[-0.28 - i * 0.02, y, 0]}>
              <mesh position={[-0.06, 0, 0]} rotation={[0, 0, 0.5]}>
                <boxGeometry args={[0.1, 0.035, 0.02]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.75} roughness={0.25} />
              </mesh>
              <mesh position={[0.06, 0, 0]} rotation={[0, 0, -0.5]}>
                <boxGeometry args={[0.1, 0.035, 0.02]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.75} roughness={0.25} />
              </mesh>
            </group>
          ))}

          {/* Right stalk */}
          <mesh position={[0.25, -0.35, 0]} rotation={[0, 0, -0.15]}>
            <boxGeometry args={[0.035, 0.5, 0.02]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* Right grain head */}
          {[0.3, 0.18, 0.06].map((y, i) => (
            <group key={`rg-${i}`} position={[0.28 + i * 0.02, y, 0]}>
              <mesh position={[-0.06, 0, 0]} rotation={[0, 0, 0.5]}>
                <boxGeometry args={[0.1, 0.035, 0.02]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.75} roughness={0.25} />
              </mesh>
              <mesh position={[0.06, 0, 0]} rotation={[0, 0, -0.5]}>
                <boxGeometry args={[0.1, 0.035, 0.02]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.75} roughness={0.25} />
              </mesh>
            </group>
          ))}

          {/* Ribbon tie */}
          <mesh position={[0, -0.55, 0]}>
            <boxGeometry args={[0.5, 0.08, 0.02]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* Ribbon tails */}
          <mesh position={[-0.3, -0.65, 0]} rotation={[0, 0, 0.3]}>
            <boxGeometry args={[0.15, 0.06, 0.02]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0.3, -0.65, 0]} rotation={[0, 0, -0.3]}>
            <boxGeometry args={[0.15, 0.06, 0.02]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      </group>

      {/* Company name - GRAIN CO */}
      <Text
        position={[1.3, 0.5, 0.08]}
        fontSize={1.0}
        color="#fbbf24"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.15}
        fontWeight="bold"
      >
        GRAIN CO
      </Text>

      {/* Decorative line under name */}
      <mesh position={[1.3, 0.05, 0.06]}>
        <boxGeometry args={[4, 0.05, 0.02]} />
        <meshStandardMaterial color="#d4a017" metalness={0.85} roughness={0.15} />
      </mesh>

      {/* Est. banner */}
      <group position={[1.3, -0.35, 0.06]}>
        <mesh>
          <boxGeometry args={[2.8, 0.4, 0.03]} />
          <meshStandardMaterial color="#7f1d1d" metalness={0.3} roughness={0.6} />
        </mesh>
        {/* Banner edge accents */}
        <mesh position={[-1.5, 0, 0]}>
          <boxGeometry args={[0.15, 0.5, 0.03]} />
          <meshStandardMaterial color="#d4a017" metalness={0.85} roughness={0.15} />
        </mesh>
        <mesh position={[1.5, 0, 0]}>
          <boxGeometry args={[0.15, 0.5, 0.03]} />
          <meshStandardMaterial color="#d4a017" metalness={0.85} roughness={0.15} />
        </mesh>
        <Text
          position={[0, 0, 0.03]}
          fontSize={0.22}
          color="#fef3c7"
          anchorX="center"
          anchorY="middle"
          letterSpacing={0.08}
        >
          EST. 1952
        </Text>
      </group>

      {/* Tagline */}
      <Text
        position={[1.3, -0.85, 0.08]}
        fontSize={0.2}
        color="#fcd34d"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.12}
      >
        PREMIUM MILLING QUALITY
      </Text>
    </group>
  );
};

// FLOUR EXPRESS Logo - Dynamic arrow design with clock badge
const FlourExpressLogo: React.FC<{ side: 'left' | 'right' }> = ({ side }) => {
  const xPos = side === 'right' ? 1.61 : -1.61;
  const rotY = side === 'right' ? Math.PI / 2 : -Math.PI / 2;

  return (
    <group position={[xPos, 2.5, 0]} rotation={[0, rotY, 0]}>
      {/* Base panel - deep navy */}
      <mesh position={[0, 0, -0.04]}>
        <boxGeometry args={[9, 3.2, 0.08]} />
        <meshStandardMaterial color="#020617" metalness={0.5} roughness={0.5} />
      </mesh>

      {/* Main panel - navy blue */}
      <mesh position={[0, 0, 0.01]}>
        <boxGeometry args={[8.7, 3, 0.05]} />
        <meshStandardMaterial color="#0f172a" metalness={0.4} roughness={0.5} />
      </mesh>

      {/* Blue border frame - top */}
      <mesh position={[0, 1.4, 0.05]}>
        <boxGeometry args={[8.5, 0.08, 0.03]} />
        <meshStandardMaterial color="#3b82f6" metalness={0.8} roughness={0.2} />
      </mesh>
      {/* Blue border frame - bottom */}
      <mesh position={[0, -1.4, 0.05]}>
        <boxGeometry args={[8.5, 0.08, 0.03]} />
        <meshStandardMaterial color="#3b82f6" metalness={0.8} roughness={0.2} />
      </mesh>

      {/* === FORWARD ARROW ICON === */}
      <group position={[-2.8, 0, 0.06]}>
        {/* Circle background - blue gradient effect */}
        <mesh position={[0, 0, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[1.0, 1.0, 0.06, 32]} />
          <meshStandardMaterial color="#1e40af" metalness={0.7} roughness={0.25} />
        </mesh>

        {/* Inner circle */}
        <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.85, 0.85, 0.04, 32]} />
          <meshStandardMaterial color="#1e3a8a" metalness={0.5} roughness={0.4} />
        </mesh>

        {/* Arrow - main shaft */}
        <mesh position={[-0.1, 0, 0.05]}>
          <boxGeometry args={[0.8, 0.25, 0.03]} />
          <meshStandardMaterial color="#ffffff" metalness={0.6} roughness={0.3} />
        </mesh>

        {/* Arrow - head top */}
        <mesh position={[0.35, 0.2, 0.05]} rotation={[0, 0, -0.7]}>
          <boxGeometry args={[0.45, 0.2, 0.03]} />
          <meshStandardMaterial color="#ffffff" metalness={0.6} roughness={0.3} />
        </mesh>

        {/* Arrow - head bottom */}
        <mesh position={[0.35, -0.2, 0.05]} rotation={[0, 0, 0.7]}>
          <boxGeometry args={[0.45, 0.2, 0.03]} />
          <meshStandardMaterial color="#ffffff" metalness={0.6} roughness={0.3} />
        </mesh>

        {/* Speed lines */}
        {[-0.15, 0, 0.15].map((y, i) => (
          <mesh key={i} position={[-0.65 - i * 0.05, y, 0.05]}>
            <boxGeometry args={[0.2 - i * 0.04, 0.04, 0.02]} />
            <meshStandardMaterial color="#60a5fa" metalness={0.6} roughness={0.3} />
          </mesh>
        ))}
      </group>

      {/* === DYNAMIC STRIPE behind text === */}
      <mesh position={[0.5, 0, 0.04]} rotation={[0, 0, -0.05]}>
        <boxGeometry args={[5.5, 0.12, 0.02]} />
        <meshStandardMaterial color="#3b82f6" metalness={0.7} roughness={0.25} />
      </mesh>

      {/* Company name - FLOUR */}
      <Text
        position={[0.8, 0.45, 0.08]}
        fontSize={0.9}
        color="#ffffff"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.1}
        fontWeight="bold"
      >
        FLOUR
      </Text>

      {/* EXPRESS */}
      <Text
        position={[0.8, -0.35, 0.08]}
        fontSize={0.7}
        color="#60a5fa"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.18}
        fontWeight="bold"
      >
        EXPRESS
      </Text>

      {/* === 24/7 CLOCK BADGE === */}
      <group position={[3.4, 0.6, 0.06]}>
        {/* Outer ring - red */}
        <mesh position={[0, 0, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.55, 0.55, 0.06, 24]} />
          <meshStandardMaterial color="#dc2626" metalness={0.7} roughness={0.25} />
        </mesh>

        {/* Inner circle - white */}
        <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.45, 0.45, 0.04, 24]} />
          <meshStandardMaterial color="#fef2f2" metalness={0.3} roughness={0.5} />
        </mesh>

        {/* Clock face marks */}
        {[0, 1, 2, 3].map((_: unknown, i: number) => (
          <mesh
            key={i}
            position={[
              Math.sin((i * Math.PI) / 2) * 0.32,
              Math.cos((i * Math.PI) / 2) * 0.32,
              0.05,
            ]}
          >
            <boxGeometry args={[0.04, 0.08, 0.02]} />
            <meshStandardMaterial color="#1f2937" />
          </mesh>
        ))}

        {/* Clock hands */}
        <mesh position={[0.08, 0.08, 0.05]} rotation={[0, 0, -0.8]}>
          <boxGeometry args={[0.22, 0.03, 0.02]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        <mesh position={[0.02, -0.06, 0.05]} rotation={[0, 0, 0.3]}>
          <boxGeometry args={[0.15, 0.025, 0.02]} />
          <meshStandardMaterial color="#dc2626" />
        </mesh>

        {/* Center dot */}
        <mesh position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 0.02, 12]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      </group>

      {/* 24/7 text below clock */}
      <Text
        position={[3.4, -0.1, 0.07]}
        fontSize={0.25}
        color="#dc2626"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
      >
        24/7
      </Text>

      {/* Tagline */}
      <Text
        position={[0.5, -0.9, 0.08]}
        fontSize={0.18}
        color="#94a3b8"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.15}
      >
        FAST + RELIABLE DELIVERY
      </Text>
    </group>
  );
};

// Air hose station for tire inflation
const AirHoseStation: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => {
  const hoseRef = useRef<THREE.Group>(null);
  const animId = useRef(`airhose-${Math.random().toString(36).substr(2, 9)}`);

  useEffect(() => {
    const id = animId.current;
    registerAnimation(id, 'custom', null, {}, (time) => {
      if (hoseRef.current) {
        hoseRef.current.rotation.z = Math.sin(time * 0.5) * 0.02;
      }
    });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 1.5, 0]}>
              <cylinderGeometry args={[0.1, 0.12, 3, 12]} />
              <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.4, 0.2]}>
              <boxGeometry args={[0.6, 0.6, 0.4]} />
              <meshStandardMaterial color="#dc2626" metalness={0.4} roughness={0.6} />
            </mesh>
            <mesh position={[0, 2.5, 0.12]}>
              <circleGeometry args={[0.12, 16]} />
              <meshStandardMaterial color="#fef3c7" />
            </mesh>
            <mesh position={[0, 2.5, 0.13]}>
              <ringGeometry args={[0.1, 0.12, 16]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[0.15, 2, 0.15]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.15, 0.15, 0.1, 16]} />
              <meshStandardMaterial color="#f97316" roughness={0.6} />
            </mesh>
            <mesh position={[0, 3.125, 0.05]}>
              <boxGeometry args={[0.5, 0.25, 0.02]} />
              <meshStandardMaterial color="#1e40af" />
            </mesh>
          </>
        }
      >
        <group position={[0, 0, 0.140000004]}>
          <GeneratedModel asset="yardAirHoseBody" />
        </group>
      </GeneratedBoundary>
      <group ref={hoseRef} position={[0.2, 1.5, 0.2]}>
        {[0, 1, 2, 3, 4].map((_: unknown, i: number) => (
          <mesh key={i} position={[0, -i * 0.15, 0]}>
            <torusGeometry args={[0.08 + i * 0.01, 0.015, 8, 16, Math.PI * 1.5]} />
            <meshStandardMaterial color="#1f2937" roughness={0.8} />
          </mesh>
        ))}
        <mesh position={[0.1, -0.8, 0]}>
          <cylinderGeometry args={[0.02, 0.03, 0.15, 8]} />
          <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>
      <Text position={[0, 3.125, 0.07]} fontSize={0.08} color="#ffffff" anchorX="center">
        AIR
      </Text>
    </group>
  );
};

// Scale ticket kiosk
const ScaleTicketKiosk: React.FC<{
  position: [number, number, number];
  rotation?: number;
  weightKg: number;
}> = ({ position, rotation = 0, weightKg }) => {
  const displayRef = useRef<THREE.MeshStandardMaterial>(null);
  const animId = useRef(`kiosk-${Math.random().toString(36).substr(2, 9)}`);

  useEffect(() => {
    const id = animId.current;
    registerAnimation(id, 'custom', null, {}, (time) => {
      if (displayRef.current) {
        displayRef.current.emissiveIntensity = 0.6 + Math.sin(time * 2) * 0.1;
      }
    });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 1.5, 0]}>
              <boxGeometry args={[0.8, 1.8, 0.6]} />
              <meshStandardMaterial color="#374151" roughness={0.6} />
            </mesh>
            <mesh position={[0, 2.5, 0.1]}>
              <boxGeometry args={[1, 0.1, 0.9]} />
              <meshStandardMaterial color="#475569" roughness={0.7} />
            </mesh>
            <mesh position={[0, 1.4, 0.31]}>
              <boxGeometry args={[0.25, 0.05, 0.02]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[0, 1.1, 0.31]}>
              <boxGeometry args={[0.3, 0.25, 0.03]} />
              <meshStandardMaterial color="#475569" roughness={0.5} />
            </mesh>
            <mesh position={[0.25, 1.5, 0.31]}>
              <boxGeometry args={[0.12, 0.2, 0.03]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[0, 2.1, 0.31]}>
              <circleGeometry args={[0.08, 16]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
          </>
        }
      >
        <group position={[0, 0.600000024, 0.100000009]}>
          <GeneratedModel asset="yardScaleKioskBody" />
        </group>
      </GeneratedBoundary>
      <mesh position={[0, 1.8, 0.31]}>
        <planeGeometry args={[0.5, 0.35]} />
        <meshStandardMaterial
          ref={displayRef}
          color="#0f172a"
          emissive="#22c55e"
          emissiveIntensity={0.5}
        />
      </mesh>
      <Text position={[0, 1.9, 0.32]} fontSize={0.06} color="#22c55e" anchorX="center">
        {`WEIGHT: ${formatScaleWeight(weightKg)}`}
      </Text>
      <Text position={[0, 1.75, 0.32]} fontSize={0.04} color="#22c55e" anchorX="center">
        TICKET #: 847291
      </Text>
      <Text position={[0, 2.35, 0.31]} fontSize={0.06} color="#fef3c7" anchorX="center">
        SCALE TICKET
      </Text>
    </group>
  );
};

// Trailer drop yard with empty trailers
/** The drop yard's trailers, centred in their bays: the coupling point sits half a trailer ahead. */
const DROP_YARD_TRAILERS: readonly ParkedTrailerPlacement[] = TRAILER_DROP_YARD.trailers.map(
  ({ x, z, accent }) => ({
    position: [x, 0, z + PARKED_TRAILER_HALF.length] as const,
    rotation: 0,
    accent,
  })
);

/** Two trailers and the tractor that moves them (art entry D5), or the three that never moved. */
const DropYardTrailers: React.FC = () =>
  useArtSwitch('D5') ? (
    <YardShunt kit={PARKED_TRAILER_KIT} />
  ) : (
    // ART D5: goes when D5 is on for good, with DROP_YARD_TRAILERS
    <ParkedTrailers placements={DROP_YARD_TRAILERS} />
  );

/** The pad is the lane's own tarmac, which `YardGround` lays (D20). */
const DROP_YARD_PAVED = artOn('finPaving') && artOn('D20');
const TrailerDropYard: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => (
  <group position={position} rotation={[0, rotation, 0]}>
    {/* ART finPaving: the brown sheet goes when finPaving is on for good. The pad is
        the yard's own tarmac (`SHUNT` in yardGroundLayout.ts), worn bay by bay. */}
    {!DROP_YARD_PAVED && (
      // ART D5: the pad took no shadow, so everything on it seemed to float.
      <mesh
        position={[0, FLOOR_LAYERS.wornPrimary, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow={artOn('D5')}
      >
        <planeGeometry args={[20, 30]} />
        <meshStandardMaterial color="#57534e" roughness={0.95} />
      </mesh>
    )}
    {/* Bay lines between the trailers, not under them. */}
    {TRAILER_DROP_YARD.bayLines.xs.map((x) => (
      <DockPaintLine
        key={x}
        position={[
          x,
          DROP_YARD_PAVED ? EXTERIOR_LAYERS.groundOverlay : FLOOR_LAYERS.truckMarkings,
          (TRAILER_DROP_YARD.bayLines.z0 + TRAILER_DROP_YARD.bayLines.z1) / 2,
        ]}
        width={TRAILER_DROP_YARD.bayLines.width}
        length={TRAILER_DROP_YARD.bayLines.z1 - TRAILER_DROP_YARD.bayLines.z0}
        along="z"
        color="#ddd5bd"
        bias={DROP_YARD_PAVED ? 'exteriorOverlay' : 'moderate'}
        renderOrder={RENDER_ORDER.floorMarkings}
      />
    ))}
    <DropYardTrailers />
    <group position={[-10, 0, 0]}>
      <mesh position={[0, 2, 0]}>
        <cylinderGeometry args={[0.08, 0.1, 4, 8]} />
        <meshStandardMaterial color={yardBlue('#64748b')} />
      </mesh>
      {artOn('D14') ? (
        <MillSign sign={DROP_YARD_SIGN} position={[0, 4, 0]} />
      ) : (
        // ART D14: goes when D14 is on for good.
        <>
          <mesh position={[0, 4, 0]}>
            <boxGeometry args={[2, 0.6, 0.1]} />
            <meshStandardMaterial color="#1e40af" />
          </mesh>
          <Text position={[0, 4, 0.06]} fontSize={0.15} color="#ffffff" anchorX="center">
            DROP YARD
          </Text>
        </>
      )}
    </group>
  </group>
);

// Maintenance bay/garage
/** Materials for `maintenanceBayDressing()`, by part kind. */
const BAY_DRESSING_MATERIALS: Record<BayPartKind, THREE.Material> = {
  roof: new THREE.MeshStandardMaterial({ color: '#2d3d43', roughness: 0.6, metalness: 0.42 }),
  trim: applyWorldSurface(
    new THREE.MeshStandardMaterial({ color: '#9aa3a6', roughness: 0.55, metalness: 0.1 }),
    'painted'
  ),
  steel: applyWorldSurface(
    new THREE.MeshStandardMaterial({ color: '#8f979b', roughness: 0.45, metalness: 0.5 }),
    'metal'
  ),
  dark: new THREE.MeshStandardMaterial({ color: '#1b2124', roughness: 0.85, metalness: 0 }),
  concrete: new THREE.MeshStandardMaterial({ color: '#9c988f', roughness: 0.9, metalness: 0 }),
};
const BAY_DRESSING_BOX = new THREE.BoxGeometry(1, 1, 1);
const BAY_DRESSING_PIPE = new THREE.CylinderGeometry(1, 1, 1, 10);
/** The dressing laid out once: boxes as given, pipes as a unit cylinder between their ends. */
const BAY_DRESSING = (() => {
  const { boxes, pipes } = maintenanceBayDressing();
  const up = new THREE.Vector3(0, 1, 0);
  return {
    boxes,
    pipes: pipes.map(({ from, to, radius }) => {
      const a = new THREE.Vector3(...from);
      const b = new THREE.Vector3(...to);
      const quaternion = new THREE.Quaternion().setFromUnitVectors(
        up,
        b.clone().sub(a).normalize()
      );
      return {
        position: a.clone().add(b).multiplyScalar(0.5),
        quaternion,
        scale: [radius, a.distanceTo(b), radius] as [number, number, number],
      };
    }),
  };
})();

/** Eave overhang, gutters, a louvred vent and a cable entry (`maintenanceBayDressing.ts`). */
const MaintenanceBayDressing: React.FC = () => (
  <group name="maintenance-bay-dressing">
    {BAY_DRESSING.boxes.map((part, index) => (
      <mesh
        key={`box-${index}`}
        geometry={BAY_DRESSING_BOX}
        material={BAY_DRESSING_MATERIALS[part.kind]}
        position={[...part.position]}
        rotation={part.rotation ? [...part.rotation] : undefined}
        scale={[...part.scale]}
        castShadow
        receiveShadow
      />
    ))}
    {BAY_DRESSING.pipes.map((pipe, index) => (
      <mesh
        key={`pipe-${index}`}
        geometry={BAY_DRESSING_PIPE}
        material={BAY_DRESSING_MATERIALS.steel}
        position={pipe.position}
        quaternion={pipe.quaternion}
        scale={pipe.scale}
        castShadow
        receiveShadow
      />
    ))}
  </group>
);

const MaintenanceBay: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => (
  <group name="maintenance-garage" position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <>
          <mesh position={[0, 3, 0]} castShadow receiveShadow>
            <boxGeometry args={[12, 6, 10]} />
            <meshStandardMaterial color="#536873" roughness={0.76} metalness={0.08} />
          </mesh>
          <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
            <boxGeometry args={[12.3, 0.76, 10.3]} />
            <meshStandardMaterial color="#31444c" roughness={0.84} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={`garage-roof-${side}`}
              position={[side * 3.05, 6.25, 0]}
              rotation={[0, 0, -side * 0.1]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[6.35, 0.3, 10.8]} />
              <meshStandardMaterial color="#2d3d43" roughness={0.6} metalness={0.42} />
            </mesh>
          ))}
          <mesh position={[0, 6.58, 0]} castShadow>
            <boxGeometry args={[0.34, 0.28, 11]} />
            <meshStandardMaterial color="#718087" roughness={0.48} metalness={0.58} />
          </mesh>
          <mesh position={[0, 5.36, 5.72]} castShadow>
            <boxGeometry args={[11.2, 0.2, 1.5]} />
            <meshStandardMaterial color="#33454d" roughness={0.58} metalness={0.38} />
          </mesh>
          {[-5.2, 5.2].map((x) => (
            <mesh key={`garage-canopy-post-${x}`} position={[x, 2.64, 5.72]} castShadow>
              <boxGeometry args={[0.16, 5.28, 0.16]} />
              <meshStandardMaterial color="#435860" roughness={0.5} metalness={0.52} />
            </mesh>
          ))}
          {[-3, 3].map((x, i) => (
            <group key={i} position={[x, 2.5, 5.01]}>
              <mesh>
                <boxGeometry args={[4, 5, 0.2]} />
                <meshStandardMaterial color="#374151" roughness={0.5} />
              </mesh>
            </group>
          ))}
          <group position={[6.02, 1.35, 2.2]} rotation={[0, Math.PI / 2, 0]}>
            <mesh>
              <boxGeometry args={[2.3, 2.7, 0.12]} />
              <meshStandardMaterial color="#29383e" roughness={0.6} metalness={0.3} />
            </mesh>
            <mesh position={[0.72, 0, 0.08]}>
              <sphereGeometry args={[0.08, 8, 6]} />
              <meshStandardMaterial color="#d8b64c" roughness={0.35} metalness={0.7} />
            </mesh>
          </group>
          <group position={[-6.3, 1.65, 2.6]} rotation={[0, -Math.PI / 2, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.8, 3.3, 0.58]} />
              <meshStandardMaterial color="#68757a" roughness={0.58} metalness={0.28} />
            </mesh>
            <mesh position={[0, -1.78, 0]}>
              <cylinderGeometry args={[0.11, 0.11, 0.32, 8]} />
              <meshStandardMaterial color="#2d3d43" roughness={0.5} metalness={0.55} />
            </mesh>
          </group>
          {[-5, -4, 4, 5].map((x, i) => (
            <mesh key={i} position={[x, 1, 4.5]}>
              <boxGeometry args={[0.8, 2, 0.5]} />
              <meshStandardMaterial color="#dc2626" roughness={0.5} />
            </mesh>
          ))}
          <mesh position={[0, 5.55, 6.49]}>
            <boxGeometry args={[5, 0.72, 0.1]} />
            <meshStandardMaterial color="#dca736" roughness={0.48} metalness={0.16} />
          </mesh>
          <group position={[2.8, 7.05, -1.2]}>
            <mesh geometry={ROOF_VENT_STACK} castShadow>
              <meshStandardMaterial color="#617078" roughness={0.45} metalness={0.62} />
            </mesh>
            <mesh geometry={ROOF_VENT_CAP} position={[0, 0.67, 0]} castShadow>
              <meshStandardMaterial color="#38484f" roughness={0.52} metalness={0.52} />
            </mesh>
          </group>
        </>
      }
    >
      <group position={[-0.182943583, -0.289999992, 0.519999981]}>
        {artOn('D14') || artOn('D12') ? (
          <GarageBody />
        ) : (
          <GeneratedModel asset="yardMaintenanceBody" />
        )}
      </group>
    </GeneratedBoundary>
    <MaintenanceBayDressing />
    {artOn('D12') && <Garage />}
    {/* ART D12: the painted panes go when D12 is on for good. */}
    {!artOn('D12') &&
      [-3, 3].map((x, i) => (
        <group key={i} position={[x, 2.5, 5.01]}>
          {[0, 1, 2].map((row) =>
            [0, 1, 2].map((col) => (
              <mesh key={`${row}-${col}`} position={[-0.8 + col * 0.8, 1 - row * 0.8, 0.11]}>
                <boxGeometry args={[0.5, 0.5, 0.02]} />
                <meshStandardMaterial color="#1e3a5f" metalness={0.8} roughness={0.1} />
              </mesh>
            ))
          )}
        </group>
      ))}
    {[-1, 1].map((side) => (
      <mesh
        key={`garage-side-window-${side}`}
        name={`maintenance-side-pane-${side}`}
        position={[side * 6.01, 3.2, -1.1]}
        rotation={[0, (side * Math.PI) / 2, 0]}
        material={WORKSHOP_GLAZING}
      >
        <planeGeometry args={[3.4, 1.5]} />
      </mesh>
    ))}
    <group position={[-6.3, 1.65, 2.6]} rotation={[0, -Math.PI / 2, 0]}>
      <mesh position={[0, 0.25, 0.3]}>
        <boxGeometry args={[1.18, 1.35, 0.05]} />
        <meshStandardMaterial color="#173b50" metalness={0.58} roughness={0.24} />
      </mesh>
      <mesh position={[-0.48, 1.18, 0.31]}>
        <circleGeometry args={[0.08, 12]} />
        <meshStandardMaterial color="#35c98a" emissive="#177a57" emissiveIntensity={0.45} />
      </mesh>
      <mesh position={[0.48, 1.18, 0.31]}>
        <circleGeometry args={[0.08, 12]} />
        <meshStandardMaterial color="#d9a441" emissive="#7a5117" emissiveIntensity={0.35} />
      </mesh>
    </group>
    <mesh position={[0, 0.05, 8]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[8, 3]} />
      <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
    </mesh>
    {[-3.7, 3.7].map((x) => (
      <mesh
        key={`garage-apron-guide-${x}`}
        position={[x, 0.065, 8]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[0.16, 3]} />
        <meshStandardMaterial
          color="#e6b93d"
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
          polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
          roughness={0.85}
        />
      </mesh>
    ))}
    {/* ART D14: the text goes when D14 is on for good. */}
    {artOn('D14') ? (
      <MillSign sign={GARAGE_SIGN} position={[0, 5.55, 6.52]} castShadow={false} />
    ) : (
      <Text
        position={[0, 5.55, 6.55]}
        fontSize={0.34}
        color="#18252b"
        anchorX="center"
        anchorY="middle"
      >
        MAINTENANCE
      </Text>
    )}
    {[-5, 5].map((x, i) => (
      <mesh key={i} position={[x, 5.5, 5.3]}>
        <boxGeometry args={[0.3, 0.2, 0.15]} />
        <meshStandardMaterial color="#fef3c7" emissive="#fef3c7" emissiveIntensity={0.4} />
      </mesh>
    ))}
  </group>
);

// Stretch wrap machine for pallets
const StretchWrapMachine: React.FC<{
  position: [number, number, number];
  rotation?: number;
  isActive: boolean;
}> = ({ position, rotation = 0, isActive }) => {
  const turntableRef = useRef<THREE.Mesh>(null);
  const armRef = useRef<THREE.Group>(null);
  const wrapRollRef = useRef<THREE.Mesh>(null);
  const animId = useRef(`wrapper-${Math.random().toString(36).substr(2, 9)}`);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  useEffect(() => {
    const id = animId.current;
    registerAnimation(id, 'custom', null, {}, (_time, delta) => {
      if (isActiveRef.current) {
        if (turntableRef.current) turntableRef.current.rotation.y += delta * 2;
        if (armRef.current) armRef.current.rotation.y -= delta * 2;
        if (wrapRollRef.current) wrapRollRef.current.rotation.x += delta * 8;
      }
    });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 0.05, 0]}>
              <cylinderGeometry args={[1.2, 1.2, 0.1, 24]} />
              <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.2, 0]}>
              <boxGeometry args={[1, 0.15, 1.2]} />
              <meshStandardMaterial color="#92400e" roughness={0.9} />
            </mesh>
            <mesh position={[0, 0.65, 0]}>
              <boxGeometry args={[0.8, 0.8, 0.9]} />
              <meshStandardMaterial color="#d4a574" roughness={0.7} />
            </mesh>
            <mesh position={[1.5, 1.5, 0]}>
              <boxGeometry args={[0.15, 3, 0.15]} />
              <meshStandardMaterial color="#1f2937" metalness={0.5} roughness={0.5} />
            </mesh>
            <mesh position={[1.8, 1.2, 0.3]}>
              <boxGeometry args={[0.25, 0.4, 0.1]} />
              <meshStandardMaterial color="#1f2937" roughness={0.5} />
            </mesh>
          </>
        }
      >
        <group position={[0.362499952, -1e-9, 0]}>
          <GeneratedModel asset="yardStretchWrapBody" />
        </group>
      </GeneratedBoundary>
      <mesh ref={turntableRef} position={[0, 0.12, 0]}>
        <cylinderGeometry args={[1, 1, 0.04, 24]} />
        <meshStandardMaterial color="#64748b" metalness={0.5} roughness={0.5} />
      </mesh>
      <group ref={armRef} position={[1.5, 1.5, 0]}>
        <mesh position={[-0.75, 0, 0]}>
          <boxGeometry args={[1.5, 0.1, 0.1]} />
          <meshStandardMaterial color="#f97316" roughness={0.5} />
        </mesh>
        <group position={[-1.4, 0, 0]}>
          <mesh>
            <boxGeometry args={[0.2, 0.5, 0.2]} />
            <meshStandardMaterial color="#374151" roughness={0.5} />
          </mesh>
          <mesh ref={wrapRollRef} position={[0, 0, 0.15]} rotation={[0, Math.PI / 2, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 0.15, 12]} />
            <meshStandardMaterial color="#f5f5f4" transparent opacity={0.7} />
          </mesh>
        </group>
      </group>
      <mesh position={[1.76, 1.3, 0.36]}>
        <cylinderGeometry args={[0.04, 0.04, 0.02, 12]} />
        <meshStandardMaterial
          color={isActive ? '#22c55e' : '#64748b'}
          emissive={isActive ? '#22c55e' : '#000000'}
          emissiveIntensity={isActive ? 0.5 : 0}
        />
      </mesh>
    </group>
  );
};

// Dock bumpers with wear indicators
/** Laminated dock-bumper rubber and the steel that armours a platform's yard face. */
const DOCK_PAD_RUBBER = new THREE.MeshStandardMaterial({
  name: 'dock-pad-rubber',
  ...DOCK_RUBBER_FINISH,
});
const DOCK_FACE_STEEL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'dock-face-steel',
    color: '#8a8e91',
    roughness: 0.5,
    metalness: 0.55,
  }),
  'metal'
);
const DOCK_DRESSING_BOX = new THREE.BoxGeometry(1, 1, 1);
const DOCK_PLATFORM_DRESSING_PARTS = dockPlatformDressingParts();

/**
 * One 2 m dock platform section beside the forklift channel (see
 * DOCK_PLATFORM_SECTION), its yard face armoured with bumper pads, a nosing
 * lip and corner angles (`dockPlatformDressingParts()`).
 */
const DockPlatformSection: React.FC<{ side: -1 | 1; castShadow?: boolean }> = ({
  side,
  castShadow = false,
}) => (
  <group position={[side * DOCK_PLATFORM_SECTION.x, 0, DOCK_PLATFORM_SECTION.u]}>
    <mesh position={[0, DOCK_PLATFORM_SECTION.height / 2, 0]} receiveShadow castShadow={castShadow}>
      <boxGeometry
        args={[
          DOCK_PLATFORM_SECTION.width,
          DOCK_PLATFORM_SECTION.height,
          DOCK_PLATFORM_SECTION.depth,
        ]}
      />
      <meshStandardMaterial color="#475569" roughness={0.8} />
    </mesh>
    {DOCK_PLATFORM_DRESSING_PARTS.map((part, index) => (
      <mesh
        key={index}
        geometry={DOCK_DRESSING_BOX}
        material={part.kind === 'rubber' ? DOCK_PAD_RUBBER : DOCK_FACE_STEEL}
        position={[...part.position]}
        scale={[...part.scale]}
        receiveShadow
        castShadow={castShadow}
      />
    ))}
  </group>
);

const DockBumperWithWear: React.FC<{ position: [number, number, number]; wearLevel: number }> = ({
  position,
  wearLevel,
}) => {
  const bumperRef = useRef<THREE.Mesh>(null);
  const wearColor = wearLevel > 0.7 ? '#ef4444' : wearLevel > 0.4 ? '#f59e0b' : '#22c55e';

  return (
    <group position={position}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 0, -0.22]}>
              <boxGeometry args={[0.9, 0.5, 0.04]} />
              <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
            </mesh>
          </>
        }
      >
        <group position={[0, -0.25, -0.219999999]}>
          <GeneratedModel asset="yardBumperBody" />
        </group>
      </GeneratedBoundary>
      <mesh
        ref={bumperRef}
        scale={[1, 1, (0.3 - wearLevel * 0.1) / 0.27]}
        userData={{ noStaticBatch: true }}
      >
        <GeneratedBoundary fallback={<boxGeometry args={[0.8, 0.4, 0.27]} />}>
          <GeneratedGeometrySurface
            asset="dockBumperRubber"
            original={DOCK_SURFACE_GEOMETRY.bumper}
            meshRef={bumperRef}
          />
        </GeneratedBoundary>
        <meshStandardMaterial {...DOCK_RUBBER_FINISH} />
      </mesh>
      <mesh position={[0, 0.22, 0.16]}>
        <boxGeometry args={[0.7, 0.03, 0.05]} />
        <meshStandardMaterial color={wearColor} emissive={wearColor} emissiveIntensity={0.2} />
      </mesh>
      {[0, 1, 2, 3, 4].map((_: unknown, i: number) => (
        <mesh key={i} position={[-0.3 + i * 0.15, -0.22, 0.18]}>
          <boxGeometry args={[0.08, 0.02, 0.01]} />
          <meshStandardMaterial color={i / 4 <= 1 - wearLevel ? '#22c55e' : '#374151'} />
        </mesh>
      ))}
    </group>
  );
};

/**
 * Wall-pack floods beside the dock door and the pools they throw on the apron
 * (`DOCK_FLOOD_HEADS`, `DOCK_FLOOD_POOLS` in `truckbay/dockApronLayout.ts`).
 * Lenses and pools ride the shared exterior lamp level, so they are dark by
 * day and add no light source at any tier.
 */
const TIP_LAMPS_ON = artOn('endNight');
const DockApronFloods: React.FC<{ onWall?: boolean; tip?: boolean }> = ({
  onWall = false,
  tip = false,
}) => (
  <group name="dock-apron-floods">
    {floodHeads(onWall).xs.map((x) => (
      <group key={x} position={[x, DOCK_FLOOD_HEADS.y, floodHeads(onWall).u]}>
        <mesh>
          <boxGeometry args={[0.62, 0.3, 0.42]} />
          <meshStandardMaterial color="#374151" roughness={0.45} metalness={0.5} />
        </mesh>
        <mesh position={[0, -0.16, 0.04]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
          <boxGeometry args={[0.5, 0.03, 0.3]} />
        </mesh>
      </group>
    ))}
    {tip &&
      TIP_LAMPS_ON &&
      TIP_LAMPS.xs.map((x) => (
        <group key={x} position={[x, 0, TIP_LAMPS.u]}>
          <ExteriorLampPool radius={TIP_LAMPS.radius} look={TIP_LAMPS.look} />
        </group>
      ))}
    {DOCK_FLOOD_POOLS.map((pool) => (
      <group key={pool.x} position={[pool.x, 0, pool.u]}>
        <ExteriorLampPool
          radius={pool.radius}
          look={tip && TIP_LAMPS_ON ? TIP_LAMPS.wide : undefined}
        />
      </group>
    ))}
  </group>
);

/**
 * Wear on the dock paint: tonal drift and scuffing from the shared world
 * surface, with no grime or dust (those are wall and ledge terms) and a
 * relief of 3 mm over a 0.3 m period. Thermoplastic on a working apron is
 * never one flat colour.
 */
const DOCK_PAINT_WEAR = {
  macroPeriod: 4,
  macro: 0.2,
  mesoPeriod: 0.3,
  meso: 0.3,
  // endGround: paint is a third of a millimetre thick and lies as flat as its ground.
  // ART endGround: the 0.003 goes when endGround is on for good.
  reliefMetres: artOn('endGround') ? 0.0004 : 0.003,
  mesoFadeMetres: 45,
  grime: 0,
  dust: 0,
  edge: 0,
  bareColor: '#a49d92',
} as const;

/** Lit, worn dock paint. The alpha mask is line coverage, not translucency. */
export function createDockPaintMaterial(
  color: string,
  mask: THREE.Texture | null,
  bias: 'moderate' | 'exteriorOverlay'
): THREE.MeshStandardMaterial {
  return applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.85,
      metalness: 0,
      alphaMap: mask,
      transparent: mask !== null,
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET[bias].factor,
      polygonOffsetUnits: POLYGON_OFFSET[bias].units,
      depthWrite: false,
    }),
    'painted',
    DOCK_PAINT_WEAR
  );
}

/**
 * One thin painted line on the ground, drawn on a widened quad with the paint
 * in a mipmapped mask so it cannot break into dashes at distance
 * (`truckbay/paintLine.ts`). `along` is the ground axis the line runs on.
 */
const DockPaintLine: React.FC<{
  position: [number, number, number];
  width: number;
  length: number;
  along: 'z' | 'x';
  color: string;
  bias?: 'moderate' | 'exteriorOverlay';
  renderOrder?: number;
}> = ({ position, width, length, along, color, bias = 'exteriorOverlay', renderOrder }) => {
  const [atX, , atZ] = position;
  const { quadWidth, core } = paintLineQuad(width);
  const worn = artOn('finPaving');
  const mask = (worn ? wornPaintLineMask : paintLineMask)(core, along === 'z' ? 'u' : 'v');
  const material = useMemo(() => createDockPaintMaterial(color, mask, bias), [color, mask, bias]);
  useEffect(() => () => material.dispose(), [material]);
  const plane = useMemo(
    () => (worn ? wornPaintPlane(quadWidth, length, along, atX + atZ) : null),
    [worn, quadWidth, length, along, atX, atZ]
  );
  useEffect(() => () => plane?.dispose(), [plane]);
  return (
    <mesh
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={renderOrder}
      material={material}
      // ART E5: the paint took no shade, so receiving's lines shone sunlit, white
      // where the sun glanced off them, on an apron that lay in the hall's shadow.
      receiveShadow={artOn('E5')}
    >
      {plane ? (
        <primitive object={plane} attach="geometry" dispose={null} />
      ) : (
        <planeGeometry args={along === 'z' ? [quadWidth, length] : [length, quadWidth]} />
      )}
    </mesh>
  );
};

/** A dock marking: a line running outward (narrow in x) or across (narrow in u). */
const DockMarkingPlane: React.FC<{ mark: DockMarking }> = ({ mark }) => {
  const { centre, length } = spanOf(mark);
  const runsAcross = length < THIN_PAINT_LIMIT && mark.width >= THIN_PAINT_LIMIT;
  return (
    <DockPaintLine
      position={[mark.x, EXTERIOR_LAYERS.groundOverlay, centre]}
      width={runsAcross ? length : mark.width}
      length={runsAcross ? mark.width : length}
      along={runsAcross ? 'x' : 'z'}
      color={mark.color}
      renderOrder={RENDER_ORDER.floorMarkings}
    />
  );
};

/**
 * Dock floor paint: the green truck bay, the blue walkway, the yellow staging
 * box and the KEEP CLEAR box, laid out in outward metres from the dock
 * line (`truckbay/dockApronLayout.ts`). Mount it at the dock origin; the
 * receiving dock mounts it under a pi turn about Y so that "outward" points into
 * its own yard.
 *
 * It used to be centred 3 m out with everything spanning u -2..8, so at
 * shipping most of the paint lay under the platforms and channel slab and the
 * KEEP CLEAR zone sat at u -3, inside the building wall.
 */
/** The blue guide line, as a mark like the others. */
const DOCK_GUIDE_MARK: DockMarking = {
  id: 'guide',
  x: 0,
  width: DOCK_GUIDE_LINES.width,
  u0: DOCK_GUIDE_LINES.u0,
  u1: DOCK_GUIDE_LINES.u1,
  color: DOCK_PAINT.blue,
};
const DOCK_MARKS = artOn('finPaving')
  ? DOCK_PLAIN_MARKINGS
  : // ART finPaving: goes when finPaving is on for good
    [...DOCK_FLOOR_MARKINGS, ...DOCK_KEEP_CLEAR_OUTLINE];
const DockFloorMarkings: React.FC<{ marks?: readonly DockMarking[] }> = ({
  marks = DOCK_MARKS,
}) => (
  <group>
    {marks.map((mark) => (
      <DockMarkingPlane key={mark.id} mark={mark} />
    ))}
    {/* Reads from the yard: the glyph tops face the dock. Lettered as road
        paint is: large, heavy and drawn out 1.5x along the approach, so it
        still reads at a driver's grazing angle (0.4 m plain glyphs were
        legible only from above). About 3.8 m by 0.6 m inside the 4.5 m by 1.5 m box. */}
    <Text
      surface="painted-ground"
      position={[DOCK_KEEP_CLEAR.x, EXTERIOR_LAYERS.groundOverlay, spanOf(DOCK_KEEP_CLEAR).centre]}
      rotation={[-Math.PI / 2, 0, 0]}
      scale={[1, 1.5, 1]}
      fontSize={0.58}
      outlineWidth={0.018}
      outlineColor={DOCK_PAINT.red}
      color={DOCK_PAINT.red}
      anchorX="center"
      anchorY="middle"
      renderOrder={RENDER_ORDER.floorText}
    >
      KEEP CLEAR
    </Text>
  </group>
);

// Safety mirror at blind corners
const SafetyMirror: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <>
          <mesh position={[0, 0, -0.3]}>
            <boxGeometry args={[0.08, 0.08, 0.6]} />
            <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh>
            <boxGeometry args={[1.2, 0.9, 0.08]} />
            <meshStandardMaterial color="#f97316" roughness={0.5} />
          </mesh>
        </>
      }
    >
      <group position={[0, -0.449999988, -0.280000012]}>
        <GeneratedModel asset="yardSafetyMirrorBody" />
      </group>
    </GeneratedBoundary>
    <mesh position={[0, 0, 0.05]}>
      <circleGeometry args={[0.4, 32]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.95} roughness={0.05} />
    </mesh>
    {/* A label, 1 cm off the mirror disc: at the disc's own depth its glyph
        quads lay on the disc. */}
    <Text
      position={[0, -0.35, 0.05 + SURFACE_LAYERS.label]}
      fontSize={0.05}
      color="#1f2937"
      anchorX="center"
    >
      CHECK FOR FORKLIFTS
    </Text>
  </group>
);

// Fire extinguisher station
const FireExtinguisherStation: React.FC<{
  position: [number, number, number];
  rotation?: number;
}> = ({ position, rotation = 0 }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <>
          <mesh position={[0, 1.2, 0]}>
            <boxGeometry args={[0.5, 0.8, 0.08]} />
            <meshStandardMaterial color="#dc2626" roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.2, 0.06]}>
            <boxGeometry args={[0.35, 0.15, 0.08]} />
            <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.4} />
          </mesh>
          <group position={[0, 1, 0.15]}>
            <mesh>
              <cylinderGeometry args={[0.08, 0.08, 0.5, 16]} />
              <meshStandardMaterial color="#dc2626" metalness={0.4} roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.28, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 0.08, 12]} />
              <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[0.05, 0.28, 0]} rotation={[0, 0, 0.3]}>
              <boxGeometry args={[0.12, 0.03, 0.03]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[0.08, 0.15, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.015, 0.015, 0.15, 8]} />
              <meshStandardMaterial color="#1f2937" roughness={0.8} />
            </mesh>
            <mesh position={[0.16, 0.15, 0]}>
              <coneGeometry args={[0.025, 0.06, 8]} />
              <meshStandardMaterial color="#1f2937" roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.1, 0.085]}>
              <circleGeometry args={[0.025, 12]} />
              <meshStandardMaterial color="#22c55e" />
            </mesh>
          </group>
          <mesh position={[0, 1.7, 0.03]}>
            <boxGeometry args={[0.4, 0.15, 0.02]} />
            <meshStandardMaterial color="#dc2626" />
          </mesh>
        </>
      }
    >
      <group position={[0, 0.75, 0.0975]}>
        <GeneratedModel asset="yardExtinguisherBody" />
      </group>
    </GeneratedBoundary>
    <Text position={[0, 1.7, 0.05]} fontSize={0.05} color="#ffffff" anchorX="center">
      FIRE EXTINGUISHER
    </Text>
  </group>
);

// Truck alignment laser projectors, either side of the bay. Their lines are
// not drawn: a laser line on concrete in daylight is all but invisible, and
// the three pulsing green ground lines this drew over the bay centre were one
// more see-through colour in the overlay the apron paint used to read as.
const TruckAlignmentGuides: React.FC<{ position: [number, number, number] }> = ({ position }) => {
  return (
    <group position={position}>
      {/* Laser projector units */}
      {[-2.5, 2.5].map((x, i) => (
        <group key={i} position={[x, 0.3, DOCK_LASER_PROJECTOR_U]}>
          <mesh>
            <boxGeometry args={[0.2, 0.15, 0.2]} />
            <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.05, -0.11]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.02, 12]} />
            <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// Electric pallet jack charging station
const PalletJackChargingStation: React.FC<{
  position: [number, number, number];
  rotation?: number;
}> = ({ position, rotation = 0 }) => {
  const chargeIndicatorRef = useRef<THREE.Mesh>(null);
  const animId = useRef(`charger-${Math.random().toString(36).substr(2, 9)}`);

  useEffect(() => {
    const id = animId.current;
    registerAnimation(id, 'custom', null, {}, (time) => {
      if (chargeIndicatorRef.current) {
        const blink = Math.sin(time * 2) > 0;
        (chargeIndicatorRef.current.material as THREE.MeshStandardMaterial).emissiveIntensity =
          blink ? 0.8 : 0.2;
      }
    });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 0.3, 0]}>
              <boxGeometry args={[1.5, 0.6, 1]} />
              <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
            </mesh>
            <mesh position={[0, 1, -0.4]}>
              <boxGeometry args={[1.2, 1, 0.2]} />
              <meshStandardMaterial color="#1f2937" roughness={0.6} />
            </mesh>
            <mesh position={[0.5, 0.4, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.15, 0.02, 8, 24]} />
              <meshStandardMaterial color="#1f2937" roughness={0.8} />
            </mesh>
            <group position={[0, 0, 1.5]}>
              <mesh position={[0, 0.3, 0]}>
                <boxGeometry args={[0.6, 0.4, 1.5]} />
                <meshStandardMaterial color="#fbbf24" roughness={0.5} />
              </mesh>
              {[-0.25, 0.25].map((x, i) => (
                <mesh key={i} position={[x, 0.1, 1]}>
                  <boxGeometry args={[0.15, 0.08, 1.2]} />
                  <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
                </mesh>
              ))}
              <mesh position={[0, 0.8, -0.6]}>
                <boxGeometry args={[0.4, 0.6, 0.15]} />
                <meshStandardMaterial color="#1f2937" roughness={0.7} />
              </mesh>
              {[
                [-0.35, -0.5],
                [0.35, -0.5],
                [-0.3, 1.4],
                [0.3, 1.4],
              ].map(([x, z], i) => (
                <mesh key={i} position={[x, 0.08, z]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.08, 0.08, i < 2 ? 0.15 : 0.1, 12]} />
                  <meshStandardMaterial color="#1f2937" roughness={0.8} />
                </mesh>
              ))}
            </group>
          </>
        }
      >
        <group position={[0, -1.2e-8, 1.299999952]}>
          <GeneratedModel asset="yardPalletChargerBody" />
        </group>
      </GeneratedBoundary>
      <mesh position={[0, 1.2, -0.29]}>
        <planeGeometry args={[0.6, 0.3]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.3} />
      </mesh>
      <mesh ref={chargeIndicatorRef} position={[0.4, 1.3, -0.29]}>
        <circleGeometry args={[0.05, 12]} />
        <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={0.5} />
      </mesh>
      <mesh
        position={[0, EXTERIOR_LAYERS.groundOverlay, 0.8]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={RENDER_ORDER.floorMarkings}
      >
        <planeGeometry args={[1.5, 3]} />
        <meshStandardMaterial
          color="#fbbf24"
          transparent
          opacity={0.2}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
          polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
        />
      </mesh>
      <Text position={[0, 1.6, -0.35]} fontSize={0.1} color="#ffffff" anchorX="center">
        CHARGING STATION
      </Text>
    </group>
  );
};

// Hazmat placard for trailers
const HazmatPlacard: React.FC<{
  position: [number, number, number];
  rotation?: [number, number, number];
  type: 'flammable' | 'corrosive' | 'oxidizer' | 'toxic' | 'non-hazardous';
}> = ({ position, rotation = [0, 0, 0], type }) => {
  const placardColors = {
    flammable: { bg: '#ef4444', symbol: '#ffffff', number: '3' },
    corrosive: { bg: '#ffffff', symbol: '#1f2937', number: '8' },
    oxidizer: { bg: '#fbbf24', symbol: '#1f2937', number: '5.1' },
    toxic: { bg: '#ffffff', symbol: '#1f2937', number: '6' },
    'non-hazardous': { bg: '#22c55e', symbol: '#ffffff', number: '' },
  };

  const { bg, symbol, number } = placardColors[type];

  return (
    <group position={position} rotation={rotation}>
      {/* Diamond shape - rotated square */}
      <mesh rotation={[0, 0, Math.PI / 4]}>
        <planeGeometry args={[0.35, 0.35]} />
        <meshStandardMaterial color={bg} />
      </mesh>

      {/* Border */}
      <mesh rotation={[0, 0, Math.PI / 4]} position={[0, 0, 0.001]}>
        <ringGeometry args={[0.16, 0.175, 4]} />
        <meshStandardMaterial color={symbol} />
      </mesh>

      {/* Hazard class number */}
      {number && (
        <Text
          position={[0, -0.08, 0.01]}
          fontSize={0.08}
          color={symbol}
          anchorX="center"
          anchorY="middle"
        >
          {number}
        </Text>
      )}

      {/* Symbol indicator - simplified */}
      {type === 'flammable' && (
        <mesh position={[0, 0.05, 0.01]}>
          <coneGeometry args={[0.04, 0.08, 8]} />
          <meshStandardMaterial color={symbol} />
        </mesh>
      )}
    </group>
  );
};

// Overhead crane for maintenance bay
const OverheadCrane: React.FC<{ position: [number, number, number]; spanWidth?: number }> = ({
  position,
  spanWidth = 10,
}) => {
  const trolleyRef = useRef<THREE.Group>(null);
  const hookRef = useRef<THREE.Group>(null);
  const animId = useRef(`crane-${Math.random().toString(36).substr(2, 9)}`);

  useEffect(() => {
    const id = animId.current;
    registerAnimation(id, 'custom', null, { spanWidth }, (time, _delta, _mesh, data) => {
      if (trolleyRef.current) {
        trolleyRef.current.position.x =
          Math.sin(time * 0.2) * ((data as { spanWidth: number }).spanWidth / 2 - 1);
      }
      if (hookRef.current) {
        hookRef.current.rotation.z = Math.sin(time * 0.5) * 0.05;
      }
    });
    return () => unregisterAnimation(id);
  }, [spanWidth]);

  return (
    <group position={position}>
      <GeneratedBoundary
        enabled={spanWidth === 10}
        fallback={
          <>
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[spanWidth, 0.6, 0.8]} />
              <meshStandardMaterial color="#fbbf24" roughness={0.5} />
            </mesh>
            {[-spanWidth / 2, spanWidth / 2].map((x, i) => (
              <group key={i} position={[x, 0, 0]}>
                <mesh>
                  <boxGeometry args={[0.8, 0.8, 1.2]} />
                  <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
                </mesh>
                {[-0.5, 0.5].map((z, j) => (
                  <mesh key={j} position={[0, -0.3, z]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.15, 0.15, 0.2, 12]} />
                    <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
                  </mesh>
                ))}
              </group>
            ))}
            {[-1, 1].map((side, i) => (
              <mesh key={i} position={[side * (spanWidth / 2 - 0.5), 0, 0.41]}>
                <planeGeometry args={[0.8, 0.5]} />
                <meshStandardMaterial color={i % 2 === 0 ? '#fbbf24' : '#1f2937'} />
              </mesh>
            ))}
            <mesh position={[0, 0.35, 0.41]}>
              <planeGeometry args={[1.5, 0.3]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
          </>
        }
      >
        <group position={[0, -0.450000018, 0]}>
          <GeneratedModel asset="yardCraneBody" />
        </group>
      </GeneratedBoundary>
      <group ref={trolleyRef} position={[0, -0.4, 0]}>
        <mesh>
          <boxGeometry args={[1.2, 0.4, 0.6]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, -0.3, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.4, 12]} />
          <meshStandardMaterial color="#f97316" roughness={0.5} />
        </mesh>
        <mesh position={[0, -1.2, 0]}>
          <cylinderGeometry args={[0.015, 0.015, 1.5, 6]} />
          <meshStandardMaterial color="#1f2937" metalness={0.8} roughness={0.2} />
        </mesh>
        <group ref={hookRef} position={[0, -2, 0]}>
          <mesh>
            <boxGeometry args={[0.3, 0.2, 0.15]} />
            <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, -0.2, 0]} rotation={[0, 0, 0]}>
            <torusGeometry args={[0.1, 0.025, 6, 12, Math.PI * 1.5]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.8} roughness={0.2} />
          </mesh>
        </group>
      </group>
      <Text position={[0, 0.35, 0.42]} fontSize={0.12} color="#fbbf24" anchorX="center">
        5 TON CAPACITY
      </Text>
    </group>
  );
};

// Cardboard compactor/baler for recycling
const CardboardCompactor: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => {
  const ramRef = useRef<THREE.Mesh>(null);
  const animId = useRef(`compactor-${Math.random().toString(36).substr(2, 9)}`);

  // Memoize random cardboard scrap dimensions to prevent NaN errors from Math.random() in geometry args
  const cardboardScraps = useMemo(
    () => [
      {
        x: 0.8,
        z: 1.5,
        width: 0.3 + Math.random() * 0.2,
        height: 0.4 + Math.random() * 0.2,
        rot: Math.random() * Math.PI,
      },
      {
        x: -0.5,
        z: 1.8,
        width: 0.3 + Math.random() * 0.2,
        height: 0.4 + Math.random() * 0.2,
        rot: Math.random() * Math.PI,
      },
      {
        x: 1.2,
        z: 1.2,
        width: 0.3 + Math.random() * 0.2,
        height: 0.4 + Math.random() * 0.2,
        rot: Math.random() * Math.PI,
      },
    ],
    []
  );

  useEffect(() => {
    const id = animId.current;
    registerAnimation(id, 'custom', null, {}, (time) => {
      if (ramRef.current) {
        const cycle = Math.floor(time / 8) % 2;
        const t = (time % 8) / 8;
        if (cycle === 0 && t < 0.5) {
          ramRef.current.position.y = 1.8 - t * 1.2;
        } else if (cycle === 0) {
          ramRef.current.position.y = 1.2 + (t - 0.5) * 1.2;
        }
      }
    });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 1.2, 0]}>
              <boxGeometry args={[2.5, 2.4, 2]} />
              <meshStandardMaterial color="#22c55e" roughness={0.6} />
            </mesh>
            <mesh position={[0, 2, 1.01]}>
              <boxGeometry args={[1.8, 1, 0.1]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[-1.26, 0.8, 0]}>
              <boxGeometry args={[0.1, 1.4, 1.6]} />
              <meshStandardMaterial color="#16a34a" roughness={0.5} />
            </mesh>
            <mesh position={[1.3, 1.5, 0.8]}>
              <boxGeometry args={[0.15, 0.5, 0.4]} />
              <meshStandardMaterial color="#374151" roughness={0.6} />
            </mesh>
            <mesh position={[0, 2.5, 1.01]}>
              <planeGeometry args={[1, 0.3]} />
              <meshStandardMaterial color="#16a34a" />
            </mesh>
          </>
        }
      >
        <group position={[0.032500029, -4.8e-8, 0.029999971]}>
          <GeneratedModel asset="yardCompactorBody" />
        </group>
      </GeneratedBoundary>
      <mesh ref={ramRef} position={[0, 1.8, 0]}>
        <boxGeometry args={[2.3, 0.3, 1.8]} />
        <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
      </mesh>
      {[0.1, 0, -0.1].map((y, i) => (
        <mesh key={i} position={[1.38, 1.5 + y, 0.8]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.03, 0.03, 0.02, 12]} />
          <meshStandardMaterial
            color={['#22c55e', '#ef4444', '#fbbf24'][i]}
            emissive={['#22c55e', '#ef4444', '#fbbf24'][i]}
            emissiveIntensity={0.3}
          />
        </mesh>
      ))}
      {cardboardScraps.map((scrap, i) => (
        <mesh
          key={i}
          position={[scrap.x, 0.02 + i * 0.02, scrap.z]}
          rotation={[-Math.PI / 2, 0, scrap.rot]}
        >
          <planeGeometry args={[scrap.width, scrap.height]} />
          <meshStandardMaterial color="#a16207" roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <Text position={[0, 2.435, 1.071]} fontSize={0.12} color="#ffffff" anchorX="center">
        CARDBOARD ONLY
      </Text>
      <mesh position={[0, FLOOR_LAYERS.puddle, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.15, 16]} />
        <meshStandardMaterial
          color="#1f2937"
          metalness={0.6}
          roughness={0.4}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
          polygonOffsetUnits={POLYGON_OFFSET.standard.units}
        />
      </mesh>
    </group>
  );
};

// Intercom/call box for guard shack
const IntercomCallBox: React.FC<{ position: [number, number, number]; rotation?: number }> = ({
  position,
  rotation = 0,
}) => {
  const speakerRef = useRef<THREE.Mesh>(null);
  const animId = useRef(`intercom-${Math.random().toString(36).substr(2, 9)}`);

  useEffect(() => {
    const id = animId.current;
    registerAnimation(id, 'custom', null, {}, (time) => {
      if (speakerRef.current) {
        const active = Math.sin(time * 0.5) > 0.8;
        (speakerRef.current.material as THREE.MeshStandardMaterial).emissiveIntensity = active
          ? 0.8
          : 0.1;
      }
    });
    return () => unregisterAnimation(id);
  }, []);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <>
            <mesh position={[0, 0.75, 0]}>
              <cylinderGeometry args={[0.05, 0.06, 1.5, 8]} />
              <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[0, 1.26625, 0.08]}>
              <boxGeometry args={[0.3, 0.4675, 0.15]} />
              <meshStandardMaterial color="#1f2937" roughness={0.6} />
            </mesh>
            <mesh position={[0, 1.35, 0.16]}>
              <circleGeometry args={[0.08, 16]} />
              <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.5} />
            </mesh>
            <group position={[0, 1.1, 0.16]}>
              {[
                [-0.04, 0.04],
                [0, 0.04],
                [0.04, 0.04],
                [-0.04, 0],
                [0, 0],
                [0.04, 0],
                [-0.04, -0.04],
                [0, -0.04],
                [0.04, -0.04],
              ].map(([x, y], i) => (
                <mesh key={i} position={[x, y, 0]}>
                  <boxGeometry args={[0.025, 0.025, 0.01]} />
                  <meshStandardMaterial color="#475569" />
                </mesh>
              ))}
            </group>
            <mesh position={[0, 1.52, 0.16]}>
              <planeGeometry args={[0.25, 0.06]} />
              <meshStandardMaterial color="#fbbf24" />
            </mesh>
          </>
        }
      >
        <group position={[0, 0, 0.052500004]}>
          <GeneratedModel asset="yardIntercomBody" />
        </group>
      </GeneratedBoundary>
      <mesh position={[0, 1.2, 0.16]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 0.02, 12]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.3} />
      </mesh>
      <mesh ref={speakerRef} position={[0.08, 1.4, 0.16]}>
        <circleGeometry args={[0.015, 8]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.1} />
      </mesh>
      <Text position={[0, 1.52, 0.17]} fontSize={0.025} color="#1f2937" anchorX="center">
        CALL FOR ENTRY
      </Text>
    </group>
  );
};
