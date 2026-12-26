import { FarmFenceRun } from './scenery/FarmFenceRun';
import type { FarmFenceEnd } from './scenery/farmFenceGeometry';
import {
  BUS_SHELTER_SITE,
  BUS_TURNAROUND,
  FARM_FURROW_PITCH,
  FARM_REALM_PATHS,
  FRONT_POND_APPROACH,
  inRealmPatch,
  inRealmPath,
  LAKE_APPROACH_PATH,
  WORLD_REALM_PATCHES,
  WORLD_REALM_PATHS,
  type RealmPath,
} from '../constants/publicRealmLayout';
import { inPerimeterKerbFootprint, PERIMETER_KERB_CROSSINGS } from './exterior/perimeterKerbLayout';
import { FarmPublicRealm, SOUTH_FIELD_OFFSET_Z } from './scenery/WorldPublicRealm';
import {
  generateSleeperWoodNormal,
  generateSleeperWoodRoughness,
} from '../textures/railwayBallast';
import { generateGravelPathNormal } from '../textures/gravelPath';
import { generatePavedPathNormal, generatePavedPathRoughness } from '../textures/pavedPath';
import { FarmHarvester } from './scenery/FarmHarvester';
import { WheatPlot } from './wheat/WheatPlot';
import { artOn } from '../runtime/artSwitches';
import { HarvestMarks } from './memory/HarvestMarks';
import { climbingRose } from './scenery/climbingRose';
import {
  barrowWheel,
  cottageChimney,
  foxglove,
  grindstone,
  henScrape,
  kitchenDoor,
} from './farm/farmRepairs';
import { layBale, roundBale, squareBales } from './farm/farmStraw';
import { createHayHeap, HAY_RACKS } from './farm/hayHeap';
import { feederTimber, looseStraw } from './farm/looseStraw';
import { createSaltLick, createStrawSkep, layStone } from './farm/strawSkep';
import { baleMaterial } from './wheat/strawBale';
import { useArtSwitch } from '../runtime/useArtSwitch';
import { FIELD_SHELTER, HEN_RAMP, PADDOCK_TROUGH, type FarmKind } from '../simulation/farmDay';
import { FieldCrow } from './farm/FieldCrow';
import { FieldShelter, ShelterLamplight, TroughWater } from './farm/FieldShelter';
import { PigWallow } from './farm/PigWallow';
import { useFarmLife } from './farm/useFarmLife';
import { receiveHarvestLight } from './scenery/harvestLights';
import {
  FEED_REACH,
  GRAIN_FEED,
  GRAIN_SHOOTS,
  placeStool,
  tillerReach,
} from './scenery/harvestStraw';
import { HARVEST_LANES, HALF_CROP, FIELD_CENTRE_Z } from '../simulation/farmHarvest';
import { batterHat, FIGURE, FIGURE_TOP, ScarecrowCraft } from './scenery/ScarecrowCraft';
import { CROW_PERCH } from '../simulation/crowFlight';
import { ServiceEntranceLighting } from './exterior/ServiceEntranceLighting';
import {
  EXTERIOR_LAMP_LENS_MATERIAL,
  EXTERIOR_LAMP_LEVEL,
  ExteriorLampPool,
} from './exterior/ExteriorLighting';
import { SceneText as Text } from './shared/SceneText';
import React, { useRef, useState, useMemo, useEffect, useLayoutEffect } from 'react';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import { DistanceLod } from './performance/DistanceLod';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import Fireflies from './effects/Fireflies';
import { WingsOr } from './smallWings/WingsOr';
import { HeartParticle } from './effects/HeartParticle';
import { playCritterSound } from '../utils/critterAudio';
import { shouldRunThisFrame } from '../utils/frameThrottle';
import { applyWorldSurface, markWetGround } from '../utils/worldSurface';
import { createColorDataTexture } from '../utils/textureGenerator';
import { Cat } from './scenery/Cat';
import { AuthoredPropTrim } from './scenery/AuthoredPropTrim';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  stepChickenSpace,
  createChickenSpaceWorkspace,
  CHICKEN_CLEARANCE_RADIUS,
  stepPigSpace,
  createPigSpaceWorkspace,
  COW_SPACE,
  creatureCadence,
  cowGrazeDepth,
  creatureForageWeight,
  creaturePerchLook,
  creaturePoseBlend,
} from '../simulation/creatureMotion';
import { CreatureBody, type CreatureRigHandle } from './models/RiggedCreatureModel';
import type { StrainId } from './models/strains/coats';
import { FarmYoung } from './farm/FarmYoung';
import { CHICKEN_WALK } from './models/chickenWalk';
import {
  GeneratedBody,
  GeneratedBoundary,
  GeneratedModel,
  instanceScale,
  instanceYaw,
} from './models/GeneratedModel';
import { GeneratedWindmillBody } from './models/GeneratedWindmill';
import { HenhouseInspection } from './models/HenhouseInspection';
import { startHenhouseInspection, startWindmillLesson } from '../utils/sceneInteractables';
import {
  InstancedTreeField,
  InstancedGrassClutter,
  InstancedMulch,
  useVegetationDensity,
  type TreeInstance,
  type ClutterSpec,
} from './scenery/InstancedFoliage';
import { WindDriver, applyWindShader } from './scenery/WindDriver';
import { composeWorldSurface, RIB_CROWN_PHASE } from '../utils/worldSurface';
import { GardenPlot as PlotGeometry } from './garden/gardenPlot';
import { PlantedBeds } from './garden/PlantedBeds';
import { PROCEDURAL_TEXTURES } from '../utils/sharedMaterials';
import { EXTERIOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../constants/renderLayers';
import { grazedShort } from '../constants/sheepField';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { LAKE_BASIN, sampleLakeBankHeight, sampleLakeBasinHeight } from './terrain/lakeBasin';
import { onRailwayRoad } from '../constants/railwayRoadLayout';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { createAtmosphereState, sampleAtmosphere } from '../simulation/atmosphere';
import {
  createAnimalWanderPlan,
  getAnimalActivityMultiplier,
  getWindmillAngularSpeed,
  type WanderBounds,
} from '../simulation/ambientWorld';
import { KITCHEN_BEDS_APART, SEASONS } from '../shaders/seasonShade';

/** Hoisted so the barnyard material does not allocate a Vector2 per render. */
const FARM_COBBLE_NORMAL_SCALE = new THREE.Vector2(0.4, 0.4);

/**
 * Every lathe profile in this file was designed and previewed in Blender before
 * it was written down - `scripts/blender/specs/gen_farm_windmill.py` generates
 * the points and probes them against the parts they have to sit against, and
 * `scripts/blender/machine_part_preview.py --spec scripts/blender/specs/
 * farm-windmill.json` renders each one at its real instance scale and viewing
 * distance. The numbers below are transcribed from that spec unchanged; if a
 * profile needs to move, change it there, look at the render, and copy back.
 */
const lathe = (points: [number, number][], segments: number) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );

/**
 * Barnyard wallow with an authored, asymmetric shoreline. The old circle only
 * became a smoother circle when its segment count doubled. This keeps the same
 * four-metre maximum footprint while turning the budget into a muddy outline
 * shaped by hoof traffic and drainage.
 */
function createMudPuddleGeometry(): THREE.ShapeGeometry {
  const outline: ReadonlyArray<readonly [number, number]> = [
    [2, 0],
    [1.78, 0.62],
    [1.45, 1.18],
    [0.83, 1.63],
    [0, 1.82],
    [-0.68, 1.67],
    [-1.43, 1.26],
    [-1.92, 0.58],
    [-2, 0],
    [-1.86, -0.72],
    [-1.34, -1.4],
    [-0.55, -1.82],
    [0, -2],
    [0.73, -1.72],
    [1.4, -1.35],
    [1.82, -0.68],
  ];
  const shape = new THREE.Shape();
  shape.moveTo(outline[0][0], outline[0][1]);
  outline.slice(1).forEach(([x, y]) => shape.lineTo(x, y));
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/**
 * Windmill tower - replaces `CylinderGeometry(0.8, 1.2, 6, 20)`, a straight
 * truncated cone. Drawn once at scale 1.5, so 3.6 m across the base and 9 m
 * tall: the tallest thing in the farm and read against open sky.
 *
 * A tower mill is not a cone. Four features carry at 30 m and all four are in
 * this profile:
 *  - a splayed base course, giving a crisp ground line instead of a cut edge;
 *  - a BATTERED wall - the taper is concave, steeper at the foot and near
 *    vertical at the curb, which is what separates masonry from sheet pipe;
 *  - a corbelled reefing gallery at world y 1.86-2.06, the one horizontal break
 *    in the taper (a parapet ring above it was built and rejected on the render:
 *    shelf plus ring reads as a pipe coupling, one shelf reads as a balcony);
 *  - a curb band at world y 5.32-5.68, the ring the cap turns on and the collar
 *    the windshaft emerges from.
 *
 * The batter is load-bearing, not decoration. The blade arms sweep down to
 * world y 2.499 with their inner face at z = 0.975, and the straight cone this
 * replaces is 1.033 wide there - the sails have been passing through the
 * masonry. The battered wall is 0.901 at that height, so they now clear it by
 * 0.074 (0.11 m in world). Nothing between world y 2.5 and 6.0 exceeds 0.862.
 *
 * Envelope is identical to the cone: max radius 1.2, y in [-3, +3]. The top
 * radius is free (0.8 -> 0.64) because it is not on the envelope and is hidden
 * under the cap's underside disc; the narrower top is what turns the cap from a
 * lid into an overhanging crown.
 *
 * 34 profile points at the SAME 20 segments as before - 34 x 21 = 714 vertices
 * (LatheGeometry duplicates the seam ring, so it is points x (segments + 1);
 * the Blender harness prints points x segments and reads 34 low). Drawn once
 * for the single windmill, and it carries no pointer handlers, so it needs no
 * picking proxy.
 */
function createWindmillTowerGeometry(): THREE.LatheGeometry {
  return lathe(
    [
      [0.0, -3.0], // underside cap centre
      [1.2, -3.0], // ground line - envelope max radius
      [1.198, -2.93], // base course, near vertical
      [1.17, -2.88], // chamfer off the base course; the batter springs here
      [1.147, -2.687], // battered wall: concave, sampled every 0.193
      [1.125, -2.493],
      [1.102, -2.3],
      [1.08, -2.107],
      [1.057, -1.913],
      [1.036, -1.72],
      [1.014, -1.527],
      [0.992, -1.333],
      [0.971, -1.14],
      [1.036, -1.108], // gallery corbel springs off the wall
      [1.118, -1.066],
      [1.15, -1.03], // deck edge - the gallery's widest point
      [1.15, -0.986], // deck fascia
      [1.128, -0.962], // kerb chamfer
      [0.986, -0.938], // deck top - the flat that reads as a shadow line
      [0.948, -0.93], // wall resumes
      [0.904, -0.529], // battered wall continues, sampled every 0.401
      [0.862, -0.128],
      [0.821, 0.274],
      [0.782, 0.675],
      [0.744, 1.076],
      [0.708, 1.477],
      [0.674, 1.879],
      [0.646, 2.28],
      [0.8, 2.316], // curb band, corbelled sharply out
      [0.8, 2.68],
      [0.728, 2.72], // chamfer back to the wall
      [0.64, 2.78],
      [0.64, 3.0], // top - hidden under the cap
      [0.0, 3.0],
    ],
    20
  );
}

/**
 * Windmill cap - replaces `ConeGeometry(1, 1.5, 20)`, a plain spike. Drawn at
 * scale 1.5: 3 m across and 2.25 m tall, sitting on a 1.92 m tower top.
 *
 * An ogee ("boat") cap, the English tower-mill form: a boarded fascia with a
 * drip lip at the eave, a near-vertical skirt for the bottom third, a knuckle
 * where the flank turns over into the swell, then a neck, a finial ball and a
 * point. A first pass with the knuckle low read as a plain hemisphere at 9 m;
 * holding the skirt at ~0.93 until y = -0.23 is what makes the ogee legible.
 *
 * Envelope identical to the cone: max radius 1.0, y in [-0.75, +0.75]. That is
 * not a formality - the blade arms sweep vertically through the eave plane at
 * radius 0.975-1.025, so the eave rim holds 1.0 for a single ring at the bottom
 * and tucks in and up immediately, reaching 0.975 at y = -0.707 against the
 * cone's -0.7125. The pre-existing 25 mm graze is unchanged, not deepened.
 *
 * 28 points at the tower's 20 segments so their facet boundaries line up at the
 * eave. 588 vertices, drawn once.
 *
 * Known limit: LatheGeometry averages normals across adjacent profile segments,
 * so the drip lip is a shaded ring rather than a crease. At 9 m the cap reads as
 * dome-plus-eave; the ogee knuckle is the softest feature here. Duplicating the
 * lip's two points would harden it if that ever matters.
 */
function createWindmillCapGeometry(): THREE.LatheGeometry {
  return lathe(
    [
      [0.0, -0.75], // underside centre - envelope min y
      [0.965, -0.75], // underside, flat to just inside the rim
      [1.0, -0.744], // eave rim - envelope max radius
      [0.986, -0.716], // drip lip tucks in and up
      [0.948, -0.686], // head of the boarded fascia
      [0.936, -0.61], // skirt: the boarded flank runs near vertical
      [0.932, -0.48],
      [0.926, -0.35],
      [0.914, -0.232],
      [0.892, -0.128], // knuckle - the ogee turns over here
      [0.852, -0.032],
      [0.788, 0.07],
      [0.7, 0.17],
      [0.596, 0.262],
      [0.478, 0.344],
      [0.352, 0.414],
      [0.238, 0.462],
      [0.14, 0.5],
      [0.08, 0.52],
      [0.058, 0.538], // neck
      [0.052, 0.566],
      [0.136, 0.598], // finial ball
      [0.158, 0.64],
      [0.134, 0.684],
      [0.08, 0.712],
      [0.04, 0.73], // point
      [0.014, 0.75], // envelope max y
      [0.0, 0.75],
    ],
    20
  );
}

/**
 * Windshaft boss - replaces `CylinderGeometry(0.2, 0.2, 0.3, 12)`.
 *
 * The old hub was a plain drum lathed about Y and drawn with no rotation, so it
 * stood as a vertical peg while the sails turned about Z: the one part of the
 * windmill whose axis pointed the wrong way. This profile is lathed about the
 * same axis and the MESH is rotated a quarter turn about X so that axis lies
 * along Z. Rotating swaps which axes the half-extents fall on but not their
 * values or the centre, and the mesh is the only user of the geometry.
 *
 * The shape is a cast-iron poll end: a tail flange that stays buried in the
 * tower's curb band, a waisted barrel, a socket collar wide enough to span the
 * blade-arm plane (boss-local 0.075-0.125, where the arms actually cross), and
 * a domed nose that caps the crossing. The nose is deliberately shallow - the
 * envelope only leaves 0.034 of length past the collar.
 *
 * Envelope unchanged: max radius 0.2, axial half-length 0.15. 16 points at the
 * same 12 segments - 208 vertices, drawn once.
 */
function createWindmillHubGeometry(): THREE.LatheGeometry {
  return lathe(
    [
      [0.0, -0.15], // inboard face centre - envelope min axial
      [0.12, -0.15],
      [0.15, -0.138],
      [0.17, -0.12], // tail flange, buried in the tower curb
      [0.17, -0.094],
      [0.15, -0.08],
      [0.134, -0.03], // waisted barrel
      [0.138, 0.014],
      [0.184, 0.042], // sail-socket collar shoulder
      [0.2, 0.062], // collar - envelope max radius
      [0.2, 0.116], // collar band spans the blade-arm plane
      [0.186, 0.126],
      [0.15, 0.136], // nose cap
      [0.096, 0.146],
      [0.04, 0.15],
      [0.0, 0.15], // nose centre - envelope max axial
    ],
    12
  );
}

/** Brimmed straw hat restored from the authored field effigy; crown y=0.168 at r=0.2.
 * Braided wheat-straw rings, weathered frayed brim and a rustic crimson-umber hatband
 * replace the former uniform mustard plastic dome while keeping the exact perch height.
 */
function createStrawHatGeometry(): THREE.LatheGeometry {
  const geometry = lathe(
    [
      [0.0, -0.148], // underside centre - a shallow dome under the crown
      [0.21, -0.156],
      [0.39, -0.176],
      [0.522, -0.192],
      [0.6, -0.2], // brim edge - envelope max radius and min y
      [0.545, -0.163], // brim upper face sweeps back up
      [0.438, -0.122],
      [0.356, -0.084],
      [0.326, -0.058], // brim break into the crown
      [0.328, -0.052], // subtle hatband lower bead
      [0.324, 0.008], // rustic cloth hatband
      [0.312, 0.022], // hatband upper lip
      [0.31, 0.058],
      [0.292, 0.098], // crown shoulder rounds over
      [0.252, 0.14],
      [0.192, 0.172],
      [0.116, 0.193],
      [0.052, 0.2],
      [0.0, 0.2], // crown top - envelope max y
    ],
    28
  );
  const pos = geometry.getAttribute('position');
  const colours = new Float32Array(pos.count * 3);
  const strawLight = new THREE.Color('#dec175');
  const strawMid = new THREE.Color('#b69048');
  const strawDeep = new THREE.Color('#84622b');
  const bandCol = new THREE.Color('#7a2e26');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const angle = Math.atan2(z, x);
    // Concentric braided straw plaits plus radial weave variation across rings.
    const plait = 0.5 + 0.5 * Math.sin(r * 46 + y * 38);
    const stitch = 0.5 + 0.5 * Math.cos(angle * 14 + Math.round(r * 18) * 1.4);
    const weave = plait * 0.58 + stitch * 0.42;
    c.copy(strawDeep)
      .lerp(strawMid, 0.45 + weave * 0.55)
      .lerp(strawLight, Math.max(0, weave - 0.45) * 1.25);
    // Darker shaded underside and subtly toasted brim edge.
    const underside = y < -0.145 && r < 0.56 ? 1 : 0;
    const brimEdge = THREE.MathUtils.smoothstep(r, 0.5, 0.6) * 0.42;
    c.lerp(strawDeep, underside * 0.48 + brimEdge);
    // Woven crimson-umber cloth ribbon tied around the crown base.
    const isBand = y >= -0.056 && y <= 0.018 && r > 0.29 && r < 0.34;
    if (isBand) {
      c.copy(bandCol).multiplyScalar(0.84 + 0.2 * stitch);
    }
    colours[i * 3] = c.r;
    colours[i * 3 + 1] = c.g;
    colours[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
}

/**
 * Round hay bale - replaces `CylinderGeometry(0.5, 0.5, 0.8, 16)`.
 *
 * The smallest of these redesigns and the one closest to being left alone: the
 * cylinder's proportions were already right. What it lacked was corners. A
 * machine-rolled bale has no square edge anywhere - the ends roll over into the
 * barrel - and a hard 90 degree rim is what made it read as an oil drum at the
 * 4 m the farm path passes it. The rolled shoulder is the whole of the change
 * and the only part that carries; the wall between the shoulders is straight to
 * within 3 mm, which is honest to a net-wrapped bale and is not a barrel.
 *
 * Envelope unchanged: max radius 0.5 (now at mid-height rather than along the
 * whole wall), axial half-length 0.4. The end face is held flat out to r 0.44 so
 * the twine ring still lies on it; the ring's outer radius comes in to match.
 *
 * 15 points at the same 16 segments - 255 vertices, shared across four bales
 * (four draw calls, one one-off vertex cost).
 */
function createHayBaleGeometry(): THREE.LatheGeometry {
  return lathe(
    [
      [0.0, -0.4],
      [0.23, -0.4],
      [0.44, -0.4], // end face stays flat out to 0.44 for the twine ring
      [0.47, -0.39],
      [0.489, -0.366], // shoulder rolls over
      [0.497, -0.33],
      [0.4995, -0.255],
      [0.5, 0.0], // barrel bulge - envelope max radius
      [0.4995, 0.255],
      [0.497, 0.33],
      [0.489, 0.366],
      [0.47, 0.39],
      [0.44, 0.4],
      [0.23, 0.4],
      [0.0, 0.4],
    ],
    16
  );
}

// Create farm-specific cobble textures with proper world-scale repeat
// Barnyard is 20x15 units, path is 3x14 units - tile every 10 units
const farmBarnyardCobbleColor = PROCEDURAL_TEXTURES.cobblestoneColor.clone();
const farmBarnyardCobbleNormal = PROCEDURAL_TEXTURES.cobblestoneNormal.clone();
// Share the same64-cell source as colour and relief, at the existing256px.
const farmBarnyardCobbleRoughness = PROCEDURAL_TEXTURES.cobblestoneRoughness.clone();
farmBarnyardCobbleColor.wrapS = farmBarnyardCobbleColor.wrapT = THREE.RepeatWrapping;
farmBarnyardCobbleNormal.wrapS = farmBarnyardCobbleNormal.wrapT = THREE.RepeatWrapping;
farmBarnyardCobbleRoughness.wrapS = farmBarnyardCobbleRoughness.wrapT = THREE.RepeatWrapping;
farmBarnyardCobbleColor.repeat.set(2, 1.5); // 20/10, 15/10
farmBarnyardCobbleNormal.repeat.set(2, 1.5);
farmBarnyardCobbleRoughness.repeat.set(2, 1.5);
farmBarnyardCobbleColor.anisotropy = 8;

const CROW_BEAK_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#fb8c00',
  roughness: 0.72,
  metalness: 0,
});
const FARM_BARNYARD_COBBLE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: farmBarnyardCobbleColor,
    normalMap: farmBarnyardCobbleNormal,
    normalScale: FARM_COBBLE_NORMAL_SCALE,
    roughnessMap: farmBarnyardCobbleRoughness,
    roughness: 1.0,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
    polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
  }),
  'paving',
  { lichen: 0.06, weatherWet: true, wetPools: 0.8 }
);
const FARM_MUD_PUDDLE_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: PROCEDURAL_TEXTURES.mudColor,
  roughnessMap: PROCEDURAL_TEXTURES.mudRoughness,
  roughness: 0.9,
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
  polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
});
farmBarnyardCobbleNormal.anisotropy = 8;
farmBarnyardCobbleRoughness.anisotropy = 8;
farmBarnyardCobbleColor.needsUpdate = true;
farmBarnyardCobbleNormal.needsUpdate = true;
farmBarnyardCobbleRoughness.needsUpdate = true;

const farmPathCobbleColor = markWetGround(PROCEDURAL_TEXTURES.cobblestoneColor.clone(), 0.8);
const farmPathCobbleNormal = PROCEDURAL_TEXTURES.cobblestoneNormal.clone();
farmPathCobbleColor.wrapS = farmPathCobbleColor.wrapT = THREE.RepeatWrapping;
farmPathCobbleNormal.wrapS = farmPathCobbleNormal.wrapT = THREE.RepeatWrapping;
farmPathCobbleColor.repeat.set(0.3, 1.4); // 3/10, 14/10
farmPathCobbleNormal.repeat.set(0.3, 1.4);
farmPathCobbleColor.anisotropy = 8;
farmPathCobbleNormal.anisotropy = 8;
farmPathCobbleColor.needsUpdate = true;
farmPathCobbleNormal.needsUpdate = true;

// ============================================================
// CUTE FARM AREA - North-West Corner (OPTIMIZED)
// Position: Center at [75, 0, 120] - by the lake
// A charming farm that "supplies the mill" with grain
//
// PERFORMANCE OPTIMIZATIONS:
// - Shared geometries/materials via module-level constants
// - Single useFrame for all animations (throttled to 15 FPS)
// - React.memo on static components
// - Animation throttling: windmill 30 FPS, animals 15 FPS
// ============================================================

// Shared Geometries - created once at module load
type GrainPoint = [number, number, number];

// Ripe straw under the ears, a little green still in the lower leaves.
// The same straw and splay feed the near and distant silhouettes.
const GRAIN_STEM_COLOURS = ['#dabb6e', '#c4ac60', '#aa9f52'] as const;

/** Stands a culm on its root and leans it quadratically toward its tip. */
function bendCulm(
  stem: THREE.BufferGeometry,
  x: number,
  z: number,
  height: number,
  leanX: number,
  leanZ: number
) {
  stem.translate(0, height / 2, 0);
  const p = stem.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / height;
    p.setX(i, p.getX(i) + x + leanX * t * t);
    p.setZ(i, p.getZ(i) + z + leanZ * t * t);
  }
  stem.computeVertexNormals();
  // A split cylinder seam should not draw a black line down the straw.
  const n = stem.getAttribute('normal');
  const radial = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(n.getY(i)) > 0.95) continue; // end caps
    const t = p.getY(i) / height;
    const dx = p.getX(i) - x - leanX * t * t;
    const dz = p.getZ(i) - z - leanZ * t * t;
    radial.set(dx, (-2 * t * (dx * leanX + dz * leanZ)) / height, dz).normalize();
    n.setXYZ(i, radial.x, radial.y, radial.z);
  }
  return stem;
}

// The two LODs share the same occlusion gradient up the straw.
function shadeCulm(stem: THREE.BufferGeometry, height: number) {
  const stalk = stem.getAttribute('color');
  for (let k = 0; k < stalk.count; k++) {
    const t = stem.getAttribute('position').getY(k) / height;
    stalk.setXYZ(
      k,
      stalk.getX(k) * (0.28 + 0.72 * t),
      stalk.getY(k) * (0.31 + 0.69 * t),
      stalk.getZ(k) * (0.27 + 0.73 * t)
    );
  }
}

// The ear bends outward under its own weight. Deform the rachis, husks,
// beards and distant spindle together, holding the attachment point fixed.
function dressGrainEar(g: THREE.BufferGeometry, shoot: number) {
  const [x, z, height, leanX, leanZ] = GRAIN_SHOOTS[shoot];
  const radius = Math.hypot(leanX, leanZ);
  const dx = leanX / radius,
    dz = leanZ / radius;
  const start = Math.atan2(2 * radius, height);
  // A short upright leader and two heavier ears at the sides. Travel along
  // the curve in metres, carrying thickness and normals around its axis.
  const curl = shoot === 0 ? 1.53 : shoot === 1 ? 3.85 : 3.07;
  const cos0 = Math.cos(start),
    sin0 = Math.sin(start);
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal');
  const c = g.getAttribute('color');
  const normal = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getY(i) - height);
    const angle = start + curl * t;
    const along = Math.cos(angle),
      down = Math.sin(angle);
    const across = (p.getX(i) - x - leanX) * dx + (p.getZ(i) - z - leanZ) * dz;
    const bend = (cos0 - along) / curl + across * (along - 1);
    p.setXYZ(
      i,
      p.getX(i) + bend * dx,
      p.getY(i) + (down - sin0) / curl - t - across * down,
      p.getZ(i) + bend * dz
    );
    normal.fromBufferAttribute(n, i);
    const face = normal.x * dx + normal.z * dz,
      rise = normal.y / (1 - curl * across);
    const turn = face * (along - 1) + rise * down;
    normal.set(normal.x + turn * dx, rise * along - face * down, normal.z + turn * dz);
    normal.normalize();
    n.setXYZ(i, normal.x, normal.y, normal.z);
    const sun = THREE.MathUtils.smoothstep(t, 0, 0.21);
    const crease = 0.7 + 0.3 * THREE.MathUtils.smoothstep(normal.y, -0.85, 0.15);
    c.setXYZ(
      i,
      c.getX(i) * crease,
      c.getY(i) * crease * (0.81 + 0.19 * sun),
      c.getZ(i) * crease * (0.68 + 0.32 * sun)
    );
  }
}

// With the same eight triangles, let the glume swell below its midpoint
// and taper into the awn. Smooth normals meet across the duplicated poles.
function grainHusk() {
  const husk = new THREE.OctahedronGeometry(1, 0);
  const p = husk.getAttribute('position'),
    n = husk.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    n.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i));
    p.setY(i, p.getY(i) === 0 ? -0.24 : p.getY(i));
  }
  return husk.scale(0.023, 0.039, 0.019);
}

// PlotGeometry preserves one record per triangle corner. Keep that layout for
// root and seam sampling, but let the GPU reuse the same lit corner across
// neighbouring triangles. Compare the actual bits (UV seams and signed zeros
// included); this is the last operation after dressing normals and colours.
function indexGrainCorners(g: THREE.BufferGeometry) {
  const count = g.attributes.position.count;
  if (g.index || count >= 65535) return;
  const attributes = Object.values(g.attributes);
  if (attributes.some((a) => !(a.array instanceof Float32Array))) return;
  const streams = attributes.map(({ array, itemSize }) => ({
    bits: new Uint32Array(array.buffer, array.byteOffset, array.length),
    itemSize,
  }));
  const first = new Map<string, number>();
  const indices = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    let key = '';
    for (const { bits, itemSize } of streams) {
      for (let j = 0; j < itemSize; j++) key += bits[i * itemSize + j] + ',';
    }
    const found = first.get(key);
    if (found === undefined) first.set(key, i);
    indices[i] = found ?? i;
  }
  if (first.size < count * 0.95) g.setIndex(new THREE.BufferAttribute(indices, 1));
}

/** A whole cereal stool in shared ground-root metres, never separate leaf origins.
 * Working if leaf anchors are actual culm vertices and every tip shares the
 * unchanged wind/shadow field. Three instanced surfaces, no texture or CPU sway.
 */
export function createGrainPlantGeometries(redWinter = false) {
  const hue = redWinter ? ['#e2a761', '#bf7546', '#efb969'] : ['#ffda89', '#edc172', '#ffe7ab'];
  const stems = new PlotGeometry(),
    leaves = new PlotGeometry(),
    ears = new PlotGeometry();
  function leaf(anchor: GrainPoint, theta: number, length: number) {
    const dx = Math.sin(theta),
      dz = Math.cos(theta),
      sx = Math.cos(theta),
      sz = -Math.sin(theta);
    const at = (distance: number, lift: number, width: number): GrainPoint => [
      anchor[0] + dx * distance + sx * width,
      anchor[1] + lift,
      anchor[2] + dz * distance + sz * width,
    ];
    const points = [
      anchor,
      at(length * 0.32, 0.07, -0.035),
      at(length * 0.32, 0.07, 0.035),
      at(length * 0.72, 0.035, -0.022),
      at(length * 0.72, 0.035, 0.022),
      at(length, -0.06, 0),
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    g.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([0.5, 0, 0, 0.32, 1, 0.32, 0, 0.72, 1, 0.72, 0.5, 1], 2)
    );
    g.setIndex([0, 2, 1, 1, 2, 4, 1, 4, 3, 3, 4, 5]);
    g.computeVertexNormals();
    // Give the two sides of the blade different pitches without adding a
    // longitudinal seam. The root remains exactly on its culm vertex.
    const normals = g.getAttribute('normal');
    const blade = new THREE.Vector3();
    for (let i = 1; i <= 4; i++) {
      const bank = (i % 2 ? -1 : 1) * 0.46;
      blade.fromBufferAttribute(normals, i);
      blade.x += sx * bank;
      blade.z += sz * bank;
      blade.normalize();
      normals.setXYZ(i, blade.x, blade.y, blade.z);
    }
    return g;
  }
  function awn(a: GrainPoint, b: GrainPoint, acrossZ = true) {
    const w = 0.0022,
      offset = acrossZ ? [0, 0, w] : [w, 0, 0];
    const points = [a.map((v, i) => v - offset[i]), a.map((v, i) => v + offset[i]), b];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    g.setIndex([0, 1, 2]);
    g.computeVertexNormals();
    return g;
  }
  GRAIN_SHOOTS.forEach(([x, z, height, leanX, leanZ], shoot) => {
    // Four sides free the triangles for another pair of kernels.
    // Every leaf still starts on a real quarter-height ring vertex.
    const stem = bendCulm(
      new THREE.CylinderGeometry(0.0115, 0.021, height, 4, 4),
      x,
      z,
      height,
      leanX,
      leanZ
    );
    stems.add(stem, GRAIN_STEM_COLOURS[shoot]);
    shadeCulm(stem, height);
    for (let i = 0; i < 3; i++) {
      const t = (i + 1) / 4,
        theta = ((i * 3 + shoot) * Math.PI) / 2,
        radius = 0.021 + (0.0115 - 0.021) * t;
      const anchor: GrainPoint = [
        x + leanX * t * t + Math.sin(theta) * radius,
        height * t,
        z + leanZ * t * t + Math.cos(theta) * radius,
      ];
      leaves.add(leaf(anchor, theta, 0.3 - i * 0.02), ['#92a05d', '#c4af58', '#e4c677'][i]);
      const pigment = leaves.parts[leaves.parts.length - 1].getAttribute('color');
      const gradation = [0.44, 0.73, 0.94, 0.9, 1, 1];
      for (let j = 0; j < pigment.count; j++) {
        const light = gradation[j];
        pigment.setXYZ(
          j,
          pigment.getX(j) * light,
          pigment.getY(j) * light,
          pigment.getZ(j) * light
        );
      }
    }
    const first = ears.parts.length;
    const tipX = x + leanX,
      tipZ = z + leanZ;
    // One tapered rachis carries five staggered pairs. The less exposed
    // kernels at each end are slimmer and stand closer to the axis.
    ears.add(
      new THREE.ConeGeometry(0.0113, 0.22, 3, 2).translate(tipX, height + 0.11, tipZ),
      '#af8140'
    );
    for (let row = 0; row < 5; row++) {
      const weight = 1 - 0.055 * (row - 1.8) ** 2;
      for (const side of [-1, 1]) {
        const y = height + 0.029 + row * 0.037 + side * 0.008;
        const yaw = (row - 2) * 0.31 + shoot * 0.29 + side * 0.31;
        const dx = side * Math.cos(yaw),
          dz = -side * Math.sin(yaw);
        const pitch = (redWinter ? 0.29 : 0.39) + 0.26 * weight - row * 0.048;
        const r = 0.0065 + 0.007 * weight;
        const husk = grainHusk()
          .scale(weight, 0.93, 0.885 * weight)
          .rotateZ(-side * pitch)
          .rotateY(yaw)
          .translate(tipX + dx * r, y, tipZ + dz * r);
        ears.add(husk, hue[(row + side + 1 + shoot) % 3]);
        const glume = husk.getAttribute('color'),
          face = husk.getAttribute('normal');
        for (let i = 0; i < glume.count; i++) {
          const tip = 0.5 + 0.5 * face.getY(i);
          const rib = Math.max(0, face.getX(i) * dx + face.getZ(i) * dz);
          const lit = 0.72 + 0.3 * tip + 0.18 * rib;
          glume.setXYZ(
            i,
            Math.min(1, glume.getX(i) * lit),
            glume.getY(i) * lit * (0.81 + 0.2 * tip),
            glume.getZ(i) * lit * (0.75 + 0.26 * tip)
          );
        }
        // Start each beard inside its own husk so both still meet at full bend.
        const base = r + Math.sin(pitch) * 0.019;
        const length =
          (redWinter ? 0.167 : 0.092) * (1 + 0.135 * Math.cos(3.49 * row + side + shoot));
        const whisker = base + length * (0.28 + 0.09 * (4 - row));
        ears.add(
          awn(
            [tipX + dx * base, y + Math.cos(pitch) * 0.019, tipZ + dz * base],
            [tipX + dx * whisker, y + length, tipZ + dz * whisker],
            Math.abs(dx) > Math.abs(dz)
          ),
          redWinter ? '#f3bd78' : '#fee4a9'
        );
      }
    }
    ears.add(
      awn([tipX, height + 0.11, tipZ], [tipX + 0.015, height + 0.295, tipZ], false),
      '#f4e1ac'
    );
    for (let i = first; i < ears.parts.length; i++) dressGrainEar(ears.parts[i], shoot);
  });
  const result = { stems: stems.finish(), leaves: leaves.finish(), ears: ears.finish() };
  for (const [name, g] of Object.entries(result)) {
    g.name = `rooted-cereal-${name}`;
    indexGrainCorners(g);
  }
  return result;
}
export const GRAIN_PLANT_GEOMETRY = createGrainPlantGeometries();
// The south field grows a shorter, bearded red winter wheat. Both plots
// contribute to one farm consignment, never a second inventory credit.
const winterPlant = createGrainPlantGeometries(true);
winterPlant.stems.dispose();
winterPlant.leaves.dispose();
const winterEars = winterPlant.ears;
winterEars.name = 'red-winter-wheat-ears';

/** Open fallback basin in the original box envelope, merged into one draw.
 * Working if a centre ray reaches water and rim/base rays still hit timber.
 */
function createFallbackTroughBody() {
  const boards = [
    new THREE.BoxGeometry(1.5, 0.075, 0.6).translate(0, -0.2125, 0),
    ...[-1, 1].flatMap((side) => [
      new THREE.BoxGeometry(1.5, 0.425, 0.075).translate(0, 0.0375, side * 0.2625),
      new THREE.BoxGeometry(0.1, 0.425, 0.45).translate(side * 0.7, 0.0375, 0),
    ]),
  ];
  const body = mergeGeometries(boards);
  boards.forEach((board) => board.dispose());
  if (!body) throw new Error('Fallback trough boards must share geometry attributes');
  return body;
}

export const FARM_TROUGH_GEOMETRIES = {
  body: createFallbackTroughBody(),
  water: new THREE.BoxGeometry(1.3, 0.05, 0.45),
  leg: new THREE.BoxGeometry(0.15, 0.2, 0.5),
};
/** The distant stool: the same shoots on the same root datum, so the wind
 * field, instance matrices and shadows carry over unchanged. Each ear is one
 * straw spindle covering the spikelets' silhouette (the 10 spikelets and 11
 * awns are 3 cm and 2 mm, under a pixel beyond ~25 m), and each culm is an open
 * triangular tube widened 15% to keep its apparent width. Leaves are shared by
 * both levels. Working if the far stool costs about a seventh of the near stems and
 * ears and the field does not change tone when it swaps.
 */
function grainSpindles(colour: string) {
  const ears = new PlotGeometry();
  GRAIN_SHOOTS.forEach(([x, z, height, leanX, leanZ], shoot) => {
    ears.add(
      new THREE.OctahedronGeometry(1, 0)
        .scale(0.05, 0.11, 0.019)
        .translate(x + leanX, height + 0.11, z + leanZ),
      colour
    );
    dressGrainEar(ears.parts[shoot], shoot);
  });
  return ears.finish();
}

// The red plot used to turn back to pale wheat at the far switch.
export const GRAIN_WINTER_EARS = { near: winterEars, far: grainSpindles('#d39557') };
GRAIN_WINTER_EARS.far.name = 'red-winter-wheat-far-ears';

export function createGrainPlantFarGeometries() {
  const stems = new PlotGeometry();
  GRAIN_SHOOTS.forEach(([x, z, height, leanX, leanZ], shoot) => {
    stems.add(
      bendCulm(
        new THREE.CylinderGeometry(0.0115 * 1.15, 0.021 * 1.15, height, 3, 2, true),
        x,
        z,
        height,
        leanX,
        leanZ
      ),
      GRAIN_STEM_COLOURS[shoot]
    );
    shadeCulm(stems.parts[shoot], height);
  });
  const result = { stems: stems.finish(), ears: grainSpindles('#e7c181') };
  for (const [name, g] of Object.entries(result)) {
    g.name = `rooted-cereal-far-${name}`;
    indexGrainCorners(g);
  }
  return result;
}
export const GRAIN_PLANT_FAR_GEOMETRY = createGrainPlantFarGeometries();
/** Field-origin distance at which the far stool takes over. It holds until the
 * camera is back inside 90% of this, and the field reaches ~19 m from its
 * origin, so the nearest far stool is always >= 21 m away, where a spikelet is
 * about a pixel at 720p. */
export const GRAIN_FIELD_LOD_DISTANCE = 45;
export const GRAIN_FIELD_LOD_HYSTERESIS = 0.1;

// The secondary ears use one 128 x 256 cutout drawn from overlapping pointed
// kernels. Bake a lit crease and awns into each husk. The left margin stays
// opaque white so the SAME draw carries untextured stems and curved leaves.
function tillerAtlas() {
  const w = 128,
    h = 256,
    rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = (x + y * w) * 4,
        X = x - 71;
      let light = 0;
      if (Math.abs(X) < 3 && y < 203) light = 0.74;
      for (let row = 0; row < 6; row++) {
        for (const side of [-1, 1]) {
          const lift = y - (row * 28 + 11 + side * 5),
            across = side * X;
          if (lift < 0 || lift > 95) continue;
          const t = lift / 55,
            tip = 22 - row * 0.86;
          const axis = 1 + t * tip;
          if (
            t > 0.77 &&
            Math.abs(across - (tip * 0.77 + (lift - 42) * (0.38 - 0.012 * row))) <
              1.17 * (1 - (lift - 42) / 68)
          )
            light = 0.96;
          if (t >= 1) continue;
          const radius = 1 - Math.abs(t - 0.398) * (t < 0.398 ? 2.49 : 1.66);
          const u = (across - axis) / (Math.sqrt(radius) * 13 + 0.01);
          if (Math.abs(u) < 1) {
            const rim = 0.225 * (1 - u * u),
              keel = 0.093 * (1 - Math.min(1, Math.abs(u + 0.255) * 6));
            light = 0.58 + 0.138 * t + rim + keel + 0.045 * side;
          }
        }
      }
      rgba[p] = x < 10 ? 255 : Math.min(255, light * 293);
      rgba[p + 1] = x < 10 ? 255 : Math.min(255, light * 232);
      rgba[p + 2] = x < 10 ? 255 : Math.min(255, light * 137);
      rgba[p + 3] = light > 0 || x < 10 ? 255 : 0;
    }
  const map = createColorDataTexture(rgba, w, h);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 2;
  return map;
}

// Bowed tillers fan out from the same planting crown as the three modelled
// ears. The panel folds down the spine to keep two kernel faces in the sun.
function grainTillers(far: boolean) {
  const positions: number[] = [],
    colours: number[] = [],
    indices: number[] = [],
    uv: number[] = [];
  const pigment = new THREE.Color();
  for (let j = 0; j < (far ? 6 : 11); j++) {
    const angle = j * 2.39996,
      dx = Math.sin(angle),
      dz = Math.cos(angle);
    const distance = tillerReach(j);
    const h = 1.198 + 0.161 * Math.cos(2.735 * j + 0.36),
      wide = far ? 1.48 : 1;
    const vertex = (y: number, r: number, w: number, colour: string, u = 0.032, v = 0.42) => {
      positions.push(dx * r + dz * w, y, dz * r - dx * w);
      pigment.set(colour);
      colours.push(pigment.r, pigment.g, pigment.b);
      uv.push(u, v);
      return positions.length / 3 - 1;
    };
    const root = vertex(0, distance * 0.435, -0.015 * wide, '#785e33');
    vertex(0, distance * 0.435, 0.015 * wide, '#806332');
    vertex(0.59 * h, distance * 0.66, -0.012 * wide, '#d5a54a');
    vertex(0.59 * h, distance * 0.66, 0.012 * wide, '#ddc069');
    vertex(h, distance, -0.008 * wide, '#f4da94');
    vertex(h, distance, 0.008 * wide, '#f4cc65');
    const tris = [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4];
    if (far) {
      vertex(h + 0.081, distance + 0.012, -0.046 * wide, '#e7b552');
      vertex(h + 0.105, distance + 0.022, 0.042 * wide, '#fada82');
      vertex(h + 0.246, distance + 0.069, 0.008, '#ffe5a5');
      tris.push(4, 5, 7, 4, 7, 6, 6, 7, 8);
    } else {
      for (const t of [0, 1])
        for (const s of [-1, 0, 1]) {
          const r = distance + t * (0.066 + 0.023 * Math.cos(j)) - 0.034 * Math.abs(s);
          vertex(
            h - 0.014 + t * 0.323,
            r,
            s * 0.074,
            t ? '#fffbe5' : '#f8deac',
            0.555 + s * 0.415,
            t
          );
        }
      vertex(h * 0.69, distance + 0.032, 0.103, '#e4bc6b');
      vertex(h * 0.664, distance + 0.014, 0.088, '#b18635');
      vertex(h * 0.62, distance + 0.169, 0.256, '#ecc984');
      vertex(h * 0.511, distance * 0.8, -0.126, '#ad973f');
      vertex(h * 0.482, distance * 0.81, -0.138, '#a1883a');
      vertex(h * 0.332, distance * 0.89, -0.252, '#bfab43');
      tris.push(
        6,
        7,
        10,
        6,
        10,
        9,
        7,
        8,
        11,
        7,
        11,
        10,
        3,
        12,
        13,
        12,
        14,
        13,
        2,
        15,
        16,
        16,
        15,
        17
      );
    }
    for (const i of tris) indices.push(root + i);
  }
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.name = far ? 'cereal-distant-tillers' : 'cereal-tillers';
  return g;
}
// The farm can be scaled down to a millimetre of regrowth. Use its actual
// Y basis as the lever, so the young blade cannot travel a whole mature
// ear's width. Keep this identical in the atlas, solid and both depth draws.
function grainWind(material: THREE.Material, cacheKey: string) {
  const heightRef = 1.8,
    strengthScale = 1.4;
  applyWindShader(material, { heightRef, strengthScale, cacheKey });
  // Three includes material defines in the program key, including on the
  // shared depth host. Both crops use the same variant.
  material.defines = { ...material.defines, MILL_GRAIN_FLEX: 1, MILL_GRAIN_FEED: 1 };
  const sway = material.onBeforeCompile;
  const relight =
    material instanceof THREE.MeshDepthMaterial
      ? ''
      : `
  #if MILL_GRAIN_FLEX && defined( USE_INSTANCING ) && ! defined( FLAT_SHADED )
    // Inverse transpose of the local shear. WindDriver's tip offset is
    // quadratic, hence 2t / height. Pull the slope back through the actual
    // stool height: red winter wheat is shorter, but bends in the same gust.
    float bladeSlope = ${((2 * strengthScale) / heightRef).toFixed(6)} * millosGust * uWindStrength
      * clamp( position.y / ${heightRef.toFixed(4)}, 0., 1. )
      * sqrt( grainLever / max( dot( millosCol1, millosCol1 ), 1e-5 ) );
    vec3 bladeWind = viewMatrix[ 0 ].xyz * uWindDir.x + viewMatrix[ 2 ].xyz * uWindDir.y;
    vec3 up = viewMatrix[ 1 ].xyz;
    transformedNormal -= up * ( bladeSlope * (1. - gathering) * dot( transformedNormal, bladeWind ) );
    // Inverse transpose of the downward compression and feed shear.
    if (gathering > 0.) {
      vec3 along = mat3(viewMatrix) * normalize(millosM2);
      float drop = 0.78 * gathering;
      transformedNormal += up * (drop * dot(transformedNormal, up)
        - lean * dot(transformedNormal, along)) / (1. - drop);
    }
    vNormal = normalize( transformedNormal );
  #endif`;
  material.onBeforeCompile = (shader, renderer) => {
    sway.call(material, shader, renderer);
    shader.uniforms.uFeedNorth = GRAIN_FEED.north;
    shader.uniforms.uFeedSouth = GRAIN_FEED.south;
    shader.vertexShader =
      'uniform vec4 uFeedNorth, uFeedSouth;\n' +
      shader.vertexShader.replace(
        '  transformed += millosOffset;',
        `  #if MILL_GRAIN_FLEX
  float grainLever = min( dot( millosM1, millosM1 ), 1.0 );
  millosOffset *= grainLever;
  #endif
  #if MILL_GRAIN_FEED && defined( USE_INSTANCING )
  // All seven draws share the root ordering. Only the leading edge
  // needs the pullback to the stool's yaw and non-uniform scale.
  vec4 feed = abs(modelMatrix[3].z - uFeedNorth.w) < 0.01 ? uFeedNorth : uFeedSouth;
  float gathering = 0.;
  float lean = 0.;
  if (float(gl_InstanceID) >= feed.x && feed.z != 0.) {
    float reach = abs(instanceMatrix[3].z - feed.y);
    float pull = feed.z * (1. - smoothstep(0., ${FEED_REACH.toFixed(4)}, reach));
    gathering = abs(pull);
    lean = -0.19 * pull;
    millosOffset *= 1. - gathering;
    float height = position.y * length(millosCol1);
    millosOffset.xz += lean * height * vec2(millosCol0.z, millosCol2.z) / millosScaleSq;
    transformed.y *= 1. - 0.78 * gathering;
  }
  #endif
  transformed += millosOffset;
${relight}`
      );
  };
  if (
    material instanceof THREE.MeshStandardMaterial ||
    material instanceof THREE.MeshLambertMaterial
  )
    receiveHarvestLight(material, cacheKey);
}

const tillers = grainTillers(false),
  distantTillers = grainTillers(true);
const tillerMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  map: tillerAtlas(),
  alphaTest: 0.38,
});
grainWind(tillerMaterial, 'millos_wheat_tillers_v3');

const SG = {
  fencePost: new THREE.CylinderGeometry(0.08, 0.1, 1, 6),
  hayBale: createHayBaleGeometry(),
  // 0.43 outer, not 0.48: the bale's end face is now flat only out to r 0.44
  // before the shoulder rolls away, and the old rim floated 44 mm off the hay.
  hayRing: new THREE.RingGeometry(0.2, 0.43, 16),
  troughBody: FARM_TROUGH_GEOMETRIES.body,
  troughWater: FARM_TROUGH_GEOMETRIES.water,
  troughLeg: FARM_TROUGH_GEOMETRIES.leg,
  gardenFrame: new THREE.BoxGeometry(3, 0.3, 2),
  gardenSoil: new THREE.BoxGeometry(2.8, 0.15, 1.8),
  carrotTop: new THREE.ConeGeometry(0.08, 0.15, 6),
  carrotLeaf: new THREE.ConeGeometry(0.1, 0.2, 4),
  cabbage: new THREE.SphereGeometry(0.2, 8, 8),
  mudPuddle: createMudPuddleGeometry(),
  chickenBody: new THREE.SphereGeometry(0.2, 8, 8),
  chickenHead: new THREE.SphereGeometry(0.12, 8, 8),
  chickenBeak: new THREE.ConeGeometry(0.03, 0.08, 4),
  chickenComb: new THREE.BoxGeometry(0.08, 0.1, 0.02),
  chickenWattle: new THREE.SphereGeometry(0.03, 6, 6),
  chickenTail: new THREE.BoxGeometry(0.15, 0.02, 0.1),
  chickenLeg: new THREE.CylinderGeometry(0.015, 0.015, 0.15, 4),
  pigBody: new THREE.SphereGeometry(0.4, 12, 12),
  pigHead: new THREE.SphereGeometry(0.25, 10, 10),
  pigSnout: new THREE.CylinderGeometry(0.12, 0.12, 0.1, 8),
  pigNostril: new THREE.SphereGeometry(0.02, 6, 6),
  pigEar: new THREE.ConeGeometry(0.08, 0.15, 4),
  pigEye: new THREE.SphereGeometry(0.03, 6, 6),
  pigLeg: new THREE.CylinderGeometry(0.06, 0.05, 0.2, 6),
  pigTail: new THREE.TorusGeometry(0.06, 0.02, 8, 12, Math.PI * 1.5),
  cowBody: new THREE.SphereGeometry(0.5, 12, 12),
  cowSpot: new THREE.SphereGeometry(0.18, 8, 8),
  cowSpotSmall: new THREE.SphereGeometry(0.15, 8, 8),
  cowHead: new THREE.BoxGeometry(0.35, 0.3, 0.28),
  cowMuzzle: new THREE.BoxGeometry(0.15, 0.18, 0.22),
  cowNostril: new THREE.SphereGeometry(0.025, 6, 6),
  cowEye: new THREE.SphereGeometry(0.04, 6, 6),
  cowEar: new THREE.BoxGeometry(0.12, 0.06, 0.08),
  cowHorn: new THREE.ConeGeometry(0.03, 0.15, 6),
  cowLeg: new THREE.CylinderGeometry(0.06, 0.05, 0.4, 6),
  cowUdder: new THREE.SphereGeometry(0.12, 8, 8),
  cowTail: new THREE.CylinderGeometry(0.02, 0.015, 0.5, 6),
  cowTailTuft: new THREE.SphereGeometry(0.05, 6, 6),
  sheepBody: new THREE.SphereGeometry(0.45, 12, 12),
  sheepFluff: new THREE.SphereGeometry(0.15, 8, 8),
  sheepHead: new THREE.SphereGeometry(0.18, 10, 10),
  sheepEar: new THREE.BoxGeometry(0.1, 0.05, 0.08),
  sheepEye: new THREE.SphereGeometry(0.025, 6, 6),
  sheepLeg: new THREE.CylinderGeometry(0.04, 0.035, 0.25, 6),
  // The windmill is a 6 m landmark read against open sky. Segment counts here
  // are unchanged (20 for the tower and cap so their facets line up at the
  // eave, 12 for the hub); what changed is the shape - see the profile
  // factories above.
  //
  // Deliberately NOT applied to the trees below: their faceting reads as the
  // site's stylization rather than as a defect, and a smooth cone is no more
  // tree-like than a hexagonal one.
  windmillTower: createWindmillTowerGeometry(),
  windmillCap: createWindmillCapGeometry(),
  windmillHub: createWindmillHubGeometry(),
  windmillBladeArm: new THREE.BoxGeometry(0.15, 3, 0.05),
  windmillBladeSail: new THREE.BoxGeometry(0.5, 2.5, 0.02),
  // 0.18 deep, not 0.1: the battered wall drops from r 1.181 to 0.988 across
  // the door's height, so a 0.1 panel that sat flush at the sill floated 65 mm
  // off the wall at the head. Deeper and tilted (see the call site) it stays
  // 60-70 mm proud along its whole height instead.
  windmillDoor: new THREE.BoxGeometry(0.6, 1.6, 0.18),
  // Grain Field
  cornStalk: GRAIN_PLANT_GEOMETRY.stems,
  cornLeaf: GRAIN_PLANT_GEOMETRY.leaves,
  cornEar: GRAIN_PLANT_GEOMETRY.ears,
  scarecrowPole: new THREE.CylinderGeometry(0.08, 0.08, 2.5, 5),
  scarecrowArm: new THREE.CylinderGeometry(0.06, 0.06, 1.8, 5),
  strawHat: createStrawHatGeometry(),
  crowBody: new THREE.ConeGeometry(0.1, 0.3, 4),
  crowHead: new THREE.SphereGeometry(0.08, 4, 4),
};

const FARM_DAY_WINDOW_COLOR = new THREE.Color('#2f4652');
const FARM_NIGHT_WINDOW_COLOR = new THREE.Color('#f5dfa8');

// Shared Materials - with procedural textures
const SM = {
  // Painted board siding. `PROCEDURAL_TEXTURES.panelNormal` is dropped here and
  // on every wood/stone/plaster material below rather than replaced: its bevel
  // is 0.64 px at 256, below one texel, so the mip chain erases it and at
  // normalScale 0.1-0.2 it was contributing nothing. The correct replacement
  // (`machinePanelNormal`) is a sheet-metal panel bevel and has no business on
  // barn boards - so the honest fix is no map and one less texture fetch.
  barnRed: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#a83420',
      roughness: 0.66,
    }),
    'painted',
    { grime: 0.14, weatherWet: true }
  ),
  // Sheet-metal barn roof - the one surface here a panel bevel actually fits.
  // The old `brushedMetal` binding decoded a roughness/metalness/AO pack as a
  // tangent normal, which is a near-constant tilt of about (-0.37, +0.90) over
  // the whole cone: a uniform lighting bias, not relief.
  barnRoof: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#3f454b',
      roughness: 0.42,
      normalMap: PROCEDURAL_TEXTURES.machinePanelNormal,
      normalScale: new THREE.Vector2(0.48, 0.48),
      envMapIntensity: 1.35,
    }),
    'masonry',
    { lichen: 0.14, weatherWet: true }
  ),
  whiteTrim: applyWorldSurface(
    new THREE.MeshStandardMaterial({ color: '#f5f5f5', roughness: 0.62 }),
    'painted',
    { grime: 0.12, weatherWet: true }
  ),
  barnDoor: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#5d4037',
      roughness: 0.68,
    }),
    'painted',
    { grime: 0.14, weatherWet: true }
  ),
  barnWindow: new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.9 }),
  // Weathervane finial. F0 0.56 - a genuine CONDUCTOR at metalness 1 (0.7 was
  // the invalid half-metal band). The `roughnessMap` is dropped rather than
  // swapped for the ORM: the cone is 0.3 m, so a 512 map tiled once over it is
  // sub-pixel at any viewing distance and mips to its 0.582 mean. That mean is
  // folded into the authored roughness instead.
  gold: new THREE.MeshStandardMaterial({
    color: '#ffd700',
    roughness: 0.2,
    metalness: 1,
    envMapIntensity: 1.35,
  }),
  // Weathervane spindle: a 0.1 m rod. F0 0.05 - painted iron, DIELECTRIC. Same
  // mis-decoded normal map as `barnRoof` had, dropped outright here because
  // nothing tiled onto a 0.1 m member survives the mip chain.
  darkMetal: new THREE.MeshStandardMaterial({
    color: '#424242',
    roughness: 0.4,
    metalness: 0.22,
    envMapIntensity: 1.05,
  }),
  chickenFeather: new THREE.MeshStandardMaterial({ color: '#f5f5dc', roughness: 0.9 }),
  chickenBeak: new THREE.MeshStandardMaterial({ color: '#ff9800', roughness: 0.7 }),
  chickenComb: new THREE.MeshStandardMaterial({ color: '#d32f2f', roughness: 0.7 }),
  chickenTail: new THREE.MeshStandardMaterial({ color: '#5d4037', roughness: 0.8 }),
  pigPink: new THREE.MeshStandardMaterial({ color: '#ffb6c1', roughness: 0.8 }),
  pigSnout: new THREE.MeshStandardMaterial({ color: '#ff9999', roughness: 0.7 }),
  pigNostril: new THREE.MeshStandardMaterial({ color: '#cc6666', roughness: 0.8 }),
  black: new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.5 }),
  cowWhite: new THREE.MeshStandardMaterial({ color: '#f5f5f5', roughness: 0.85 }),
  cowBlack: new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.85 }),
  cowMuzzle: new THREE.MeshStandardMaterial({ color: '#ffcccc', roughness: 0.8 }),
  cowNostril: new THREE.MeshStandardMaterial({ color: '#333333', roughness: 0.8 }),
  cowHorn: new THREE.MeshStandardMaterial({ color: '#e0e0e0', roughness: 0.6 }),
  sheepWool: new THREE.MeshStandardMaterial({ color: '#f5f5f5', roughness: 1 }),
  sheepFace: new THREE.MeshStandardMaterial({ color: '#2d2d2d', roughness: 0.8 }),
  sheepEye: new THREE.MeshStandardMaterial({ color: '#ffd700', roughness: 0.5 }),
  woodBrown: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#5d4037',
      normalMap: generateSleeperWoodNormal(256),
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: generateSleeperWoodRoughness(256),
      roughness: 0.82,
      metalness: 0,
    }),
    'masonry',
    { lichen: 0.06, weatherWet: true }
  ),
  woodLight: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#8d6e63',
      normalMap: generateSleeperWoodNormal(256),
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: generateSleeperWoodRoughness(256),
      roughness: 0.8,
      metalness: 0,
    }),
    'masonry',
    { lichen: 0.06, weatherWet: true }
  ),
  woodTan: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#a1887f',
      normalMap: generateSleeperWoodNormal(256),
      normalScale: new THREE.Vector2(0.46, 0.46),
      roughnessMap: generateSleeperWoodRoughness(256),
      roughness: 0.78,
      metalness: 0,
    }),
    'masonry',
    { lichen: 0.06, weatherWet: true }
  ),
  soil: new THREE.MeshStandardMaterial({
    color: '#3e2723',
    normalMap: generateGravelPathNormal(512),
    normalScale: new THREE.Vector2(0.34, 0.34),
    roughness: 0.98,
    metalness: 0,
  }),
  stone: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#d4c9bc',
      normalMap: generatePavedPathNormal(512),
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: generatePavedPathRoughness(512),
      roughness: 0.78,
      metalness: 0,
    }),
    'masonry',
    { lichen: 0.12, grime: 0.24, grimeHeight: 0.85, weatherWet: true }
  ),
  // Water is a DIELECTRIC - metalness 0.1 was tinting the specular with the
  // pond's own blue and leaving it chalky now that there is an environment.
  water: new THREE.MeshStandardMaterial({
    color: '#1e4654',
    roughness: 0.05,
    metalness: 0,
    envMapIntensity: 1.68,
    transparent: true,
    opacity: 0.84,
    // Transparent overlay surface: writing depth made the water occlude
    // ground/objects behind it inconsistently by camera angle (sort flicker)
    depthWrite: false,
  }),
  hay: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#d4a574',
      roughness: 0.95,
      normalMap: PROCEDURAL_TEXTURES.rubberNormal,
      normalScale: new THREE.Vector2(0.2, 0.2),
    }),
    'vegetation'
  ),
  hayDark: new THREE.MeshStandardMaterial({ color: '#c4956a', roughness: 0.95 }),
  carrotOrange: new THREE.MeshStandardMaterial({ color: '#ff7043', roughness: 0.8 }),
  vegetableGreen: new THREE.MeshStandardMaterial({ color: '#4caf50', roughness: 0.8 }),
  cabbageGreen: new THREE.MeshStandardMaterial({ color: '#81c784', roughness: 0.85 }),
  houseWall: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#f5f5dc',
      roughness: 0.75,
    }),
    'masonry',
    { lichen: 0, weatherWet: true }
  ),
  roofBrown: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#8B4513',
      roughness: 0.72,
    }),
    'masonry',
    { lichen: 0, weatherWet: true }
  ),
  chimneyRed: applyWorldSurface(
    new THREE.MeshStandardMaterial({ color: '#8B0000', roughness: 0.74 }),
    'masonry',
    { lichen: 0.08, weatherWet: true }
  ),
  // Window glass: dielectric by day, warm hearth glow at dawn, dusk, and night.
  windowBlue: new THREE.MeshStandardMaterial({
    color: '#2f4652',
    emissive: '#ffc462',
    emissiveIntensity: 0,
    roughness: 0.1,
    metalness: 0,
    envMapIntensity: 1.38,
  }),
  shutterGreen: applyWorldSurface(
    new THREE.MeshStandardMaterial({ color: '#2e7d32', roughness: 0.56 }),
    'painted',
    { grime: 0.12, weatherWet: true }
  ),
  coopBrown: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#8B4513',
      roughness: 0.76,
    }),
    'masonry',
    { lichen: 0.06, weatherWet: true }
  ),
  coopDark: applyWorldSurface(
    new THREE.MeshStandardMaterial({ color: '#6d4c41', roughness: 0.76 }),
    'masonry',
    { lichen: 0.06, weatherWet: true }
  ),
  coopRoof: applyWorldSurface(
    new THREE.MeshStandardMaterial({ color: '#2e7d32', roughness: 0.56 }),
    'painted',
    { weatherWet: true }
  ),
  windmillSail: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#f7f0e2',
      roughness: 0.78,
      side: THREE.DoubleSide,
    }),
    'fabric'
  ),
  // Every rooted part has linear vertex colours; a restrained instance tint
  // carries broad ripening patches across the shared three-surface plant.
  cornGreen: new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.9,
    side: THREE.DoubleSide,
  }),
  strawHat: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
    }),
    'vegetation'
  ),
  crowBlack: new THREE.MeshStandardMaterial({ color: '#212121', roughness: 0.6 }),
};

// The crop sways. `SM.cornGreen` is consumed ONLY by the grain InstancedMeshes
// inside `InstancedGrainField` (grep), and InstancedMesh is already excluded
// from StaticMeshBatch merging, so the `onBeforeCompile` this adds costs no
// batching. Do NOT do this to a building material.
grainWind(SM.cornGreen, 'millos_corn_v1_flex1_lamps1');
// ...and then carries the vegetation finish on top of the sway. Composed, not
// applied: the wind injection owns the material's single `onBeforeCompile`
// slot, so `applyWorldSurface` declines it outright. `worldRest` samples the
// field at the rest vertex, because a 1.8 m stalk swaying 0.22 m at the tip
// travels most of a 0.3 m noise cell and the break-up would crawl up the crop
// on every gust. See `utils/worldSurface.composeWorldSurface`.
composeWorldSurface(SM.cornGreen, 'vegetation', {
  cacheKey: 'millos_corn_v1_flex1_lamps1',
  worldRest: true,
});

/** Matching depth material so the crop's shadow sways with the crop. */
const cornDepthMaterial = new THREE.MeshDepthMaterial({
  depthPacking: THREE.RGBADepthPacking,
  side: THREE.DoubleSide,
});
// Three copies each source's alpha test and map onto its custom depth
// host. Crossing zero changes the material version. Keep the atlas draw
// separate so the two plots never invalidate each other's solid shadows.
const tillerDepthMaterial = new THREE.MeshDepthMaterial({
  depthPacking: THREE.RGBADepthPacking,
  side: THREE.DoubleSide,
  alphaTest: tillerMaterial.alphaTest,
  map: tillerMaterial.map,
});
for (const depth of [cornDepthMaterial, tillerDepthMaterial])
  grainWind(depth, 'millos_corn_v1_depth');

interface StaticPartTransform {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}

const SHEEP_FLUFF_PARTS: readonly StaticPartTransform[] = [
  { position: [0.2, 0.7, 0.2] },
  { position: [-0.2, 0.75, 0.15] },
  { position: [0, 0.8, -0.2] },
  { position: [0.15, 0.65, -0.25] },
];
const SHEEP_EAR_PARTS: readonly StaticPartTransform[] = [
  { position: [0.35, 0.65, 0.15], rotation: [0, 0.5, 0.5] },
  { position: [0.35, 0.65, -0.15], rotation: [0, -0.5, -0.5] },
];
const SHEEP_EYE_PARTS: readonly StaticPartTransform[] = [
  { position: [0.52, 0.6, 0.08] },
  { position: [0.52, 0.6, -0.08] },
];
const SHEEP_LEG_PARTS: readonly StaticPartTransform[] = [
  { position: [0.2, 0.12, 0.18] },
  { position: [0.2, 0.12, -0.18] },
  { position: [-0.2, 0.12, 0.18] },
  { position: [-0.2, 0.12, -0.18] },
];
const CHICKEN_LEG_PARTS: readonly StaticPartTransform[] = [
  { position: [0.05, 0.08, 0.05] },
  { position: [0.05, 0.08, -0.05] },
];
const PIG_NOSTRIL_PARTS: readonly StaticPartTransform[] = [
  { position: [0.61, 0.37, 0.04] },
  { position: [0.61, 0.37, -0.04] },
];
const PIG_EAR_PARTS: readonly StaticPartTransform[] = [
  { position: [0.25, 0.6, 0.15], rotation: [0.5, 0.3, 0] },
  { position: [0.25, 0.6, -0.15], rotation: [0.5, -0.3, 0] },
];
const PIG_EYE_PARTS: readonly StaticPartTransform[] = [
  { position: [0.5, 0.48, 0.12] },
  { position: [0.5, 0.48, -0.12] },
];
const PIG_LEG_PARTS: readonly StaticPartTransform[] = [
  { position: [0.15, 0.1, 0.2] },
  { position: [0.15, 0.1, -0.2] },
  { position: [-0.15, 0.1, 0.2] },
  { position: [-0.15, 0.1, -0.2] },
];
const COW_NOSTRIL_PARTS: readonly StaticPartTransform[] = [
  { position: [0.88, 0.62, 0.05] },
  { position: [0.88, 0.62, -0.05] },
];
const COW_EYE_PARTS: readonly StaticPartTransform[] = [
  { position: [0.7, 0.78, 0.12] },
  { position: [0.7, 0.78, -0.12] },
];
const COW_EAR_PARTS: readonly StaticPartTransform[] = [
  { position: [0.5, 0.82, 0.18], rotation: [0, 0.5, 0.3] },
  { position: [0.5, 0.82, -0.18], rotation: [0, -0.5, -0.3] },
];
const COW_HORN_PARTS: readonly StaticPartTransform[] = [
  { position: [0.45, 0.92, 0.1], rotation: [0, 0, 0.3] },
  { position: [0.45, 0.92, -0.1], rotation: [0, 0, -0.3] },
];
const COW_LEG_PARTS: readonly StaticPartTransform[] = [
  { position: [0.3, 0.2, 0.25] },
  { position: [0.3, 0.2, -0.25] },
  { position: [-0.35, 0.2, 0.25] },
  { position: [-0.35, 0.2, -0.25] },
];

const InstancedAnimalParts = React.memo<{
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  transforms: readonly StaticPartTransform[];
  castShadow?: boolean;
}>(({ geometry, material, transforms, castShadow = false }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const object = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    transforms.forEach((transform, index) => {
      object.position.fromArray(transform.position);
      object.rotation.set(...(transform.rotation ?? [0, 0, 0]));
      object.scale.fromArray(transform.scale ?? [1, 1, 1]);
      object.updateMatrix();
      mesh.setMatrixAt(index, object.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [object, transforms]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, transforms.length]}
      castShadow={castShadow}
      dispose={null}
    />
  );
});
InstancedAnimalParts.displayName = 'InstancedAnimalParts';

// Static components with React.memo
const FARM_SHARED_GEOS = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(0, 6.5, 10, 4),
  circle: new THREE.CircleGeometry(0.8, 32),
  cylinder2: new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8),
  cone: new THREE.ConeGeometry(0.15, 0.6, 4),
  cylinder3: new THREE.CylinderGeometry(0, 4, 6.5, 4),
  cylinder4: new THREE.CylinderGeometry(0.1, 0.1, 2.1, 8),
  cone2: new THREE.ConeGeometry(0.03, 0.1, 4),
  plane: new THREE.PlaneGeometry(0.88, 0.25, 1, 1),
  plane2: new THREE.PlaneGeometry(0.78, 0.15, 1, 1),
  plane3: new THREE.PlaneGeometry(0.8, 0.15, 1, 1),
};

const BarnPrimitiveBody = React.memo(() => (
  <group>
    <mesh position={[0, 3, 0]} castShadow receiveShadow scale={[10, 6, 8]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.barnRed} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 11, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
      <primitive object={FARM_SHARED_GEOS.cylinder} attach="geometry" dispose={null} />
      <primitive object={SM.barnRoof} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 0.15, 4.01]} scale={[10.2, 0.3, 0.1]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.whiteTrim} attach="material" dispose={null} />
    </mesh>
    <mesh position={[5.01, 3, 0]} scale={[0.1, 6.2, 8.2]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.whiteTrim} attach="material" dispose={null} />
    </mesh>
    <mesh position={[-5.01, 3, 0]} scale={[0.1, 6.2, 8.2]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.whiteTrim} attach="material" dispose={null} />
    </mesh>
    <mesh position={[-1.5, 2, 4.05]} scale={[2.5, 4, 0.1]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.barnDoor} attach="material" dispose={null} />
    </mesh>
    <mesh position={[1.5, 2, 4.05]} scale={[2.5, 4, 0.1]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.barnDoor} attach="material" dispose={null} />
    </mesh>
    {[-1.5, 1.5].map((x) => (
      <React.Fragment key={x}>
        <mesh position={[x, 2, 4.1]} rotation={[0, 0, Math.PI / 4]} scale={[0.15, 5, 0.05]}>
          <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
          <primitive object={SM.whiteTrim} attach="material" dispose={null} />
        </mesh>
        <mesh position={[x, 2, 4.1]} rotation={[0, 0, -Math.PI / 4]} scale={[0.15, 5, 0.05]}>
          <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
          <primitive object={SM.whiteTrim} attach="material" dispose={null} />
        </mesh>
      </React.Fragment>
    ))}
    {/* Gable louvre: a 1.6 m near-black disc face-on against red siding, so its
        OUTLINE is the whole read and a 16-gon showed its corners (0.312 m facet
        chord). 32 halves that for 16 vertices on a mesh drawn once, and stays a
        multiple of 4 so the disc still reaches exactly +-0.8. */}
    <mesh position={[0, 5, 4.05]}>
      <primitive object={FARM_SHARED_GEOS.circle} attach="geometry" dispose={null} />
      <primitive object={SM.barnWindow} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 16.75, 0]} castShadow>
      <primitive object={FARM_SHARED_GEOS.cylinder2} attach="geometry" dispose={null} />
      <primitive object={SM.darkMetal} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0.3, 17.25, 0]} castShadow>
      <primitive object={FARM_SHARED_GEOS.cone} attach="geometry" dispose={null} />
      <primitive object={SM.gold} attach="material" dispose={null} />
    </mesh>
  </group>
));
BarnPrimitiveBody.displayName = 'BarnPrimitiveBody';

export const Barn = React.memo<{ position: [number, number, number] }>(({ position }) => (
  <group position={position}>
    <GeneratedBody asset="barn" fallback={<BarnPrimitiveBody />} />
    <ServiceEntranceLighting site="barn" />
    {artOn('B25') && <HarvestMarks />}
  </group>
));
Barn.displayName = 'Barn';

const ChickenCoopPrimitiveBody = React.memo(() => (
  <group>
    <mesh position={[0, 0.8, 0]} castShadow receiveShadow scale={[3, 1.6, 2.5]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.coopBrown} attach="material" dispose={null} />
    </mesh>
    {/* A-Frame Roof */}
    <mesh
      position={[0, 2.3, 0.75]}
      rotation={[Math.PI / 4, 0, 0]}
      castShadow
      scale={[3.5, 0.15, 2]}
    >
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.coopRoof} attach="material" dispose={null} />
    </mesh>
    <mesh
      position={[0, 2.3, -0.75]}
      rotation={[-Math.PI / 4, 0, 0]}
      castShadow
      scale={[3.5, 0.15, 2]}
    >
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.coopRoof} attach="material" dispose={null} />
    </mesh>
    {/* Raised Door */}
    <mesh position={[1.51, 0.68, 0]} scale={[0.1, 0.6, 0.5]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.black} attach="material" dispose={null} />
    </mesh>
    {/* Ramp - Reversed slope */}
    <mesh position={[2.2, 0.2, 0]} rotation={[0, 0, -0.4]} castShadow scale={[1.5, 0.08, 0.4]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.woodTan} attach="material" dispose={null} />
    </mesh>
    <mesh position={[-1.6, 0.6, 0]} castShadow scale={[0.5, 0.8, 2]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.coopDark} attach="material" dispose={null} />
    </mesh>
  </group>
));
ChickenCoopPrimitiveBody.displayName = 'ChickenCoopPrimitiveBody';

const ChickenCoop = React.memo<{ position: [number, number, number] }>(({ position }) => (
  <group
    name="farm-henhouse"
    position={position}
    userData={{ noStaticBatch: true }}
    onClick={(event) => {
      if (event.delta > 4 || document.pointerLockElement) return;
      event.stopPropagation();
      startHenhouseInspection();
    }}
  >
    <HenhouseInspection fallback={<ChickenCoopPrimitiveBody />} />
  </group>
));
ChickenCoop.displayName = 'ChickenCoop';

const FenceSectionPrimitiveBody = React.memo<{ length: number }>(({ length }) => {
  const railGeom = useMemo(() => new THREE.BoxGeometry(length, 0.08, 0.06), [length]);
  // Dispose the per-instance rail geometry on unmount / length change
  // (matches the Machines.tsx convention; previously leaked on remount).
  useEffect(() => () => railGeom.dispose(), [railGeom]);
  return (
    <group>
      <mesh position={[-length / 2, 0.5, 0]} castShadow>
        <primitive object={SG.fencePost} attach="geometry" dispose={null} />
        <primitive object={SM.woodBrown} attach="material" dispose={null} />
      </mesh>
      <mesh position={[length / 2, 0.5, 0]} castShadow>
        <primitive object={SG.fencePost} attach="geometry" dispose={null} />
        <primitive object={SM.woodBrown} attach="material" dispose={null} />
      </mesh>
      <mesh position={[0, 0.7, 0]} castShadow>
        <primitive object={railGeom} attach="geometry" />
        <primitive object={SM.woodLight} attach="material" dispose={null} />
      </mesh>
      <mesh position={[0, 0.35, 0]} castShadow>
        <primitive object={railGeom} attach="geometry" />
        <primitive object={SM.woodLight} attach="material" dispose={null} />
      </mesh>
    </group>
  );
});
FenceSectionPrimitiveBody.displayName = 'FenceSectionPrimitiveBody';

/** Paddock-local centres of the 5 m long runs (z = +-6) and the 4 m side runs (x = +-10).
 * Each continuation shares its neighbour's post and the long runs own the
 * corners. Rotated a quarter turn, a side run's start is its +z end.
 */
export const PADDOCK_LONG_RUNS = [-7.5, -2.5, 2.5, 7.5] as const;
export const PADDOCK_SIDE_RUNS: readonly { z: number; start: FarmFenceEnd; end: FarmFenceEnd }[] = [
  { z: -4, start: 'post', end: 'open' },
  { z: 0, start: 'post', end: 'open' },
  { z: 4, start: 'open', end: 'open' },
];

/** A run shares one authored post at each bay junction, and at each joint
 * with a neighbouring run (`start`/`end`, start = local -x); only its rails
 * stretch.
 */
const FenceSection = React.memo<{
  position: [number, number, number];
  rotation?: number;
  length?: number;
  start?: FarmFenceEnd;
  end?: FarmFenceEnd;
}>(({ position, rotation = 0, length = 4, start = 'free', end = 'free' }) => {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary fallback={<FenceSectionPrimitiveBody length={length} />}>
        <FarmFenceRun length={length} start={start} end={end} />
      </GeneratedBoundary>
    </group>
  );
});
FenceSection.displayName = 'FenceSection';

const HayBalePrimitiveBody = React.memo(() => (
  <group>
    <mesh position={[0, 0.4, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
      <primitive object={SG.hayBale} attach="geometry" dispose={null} />
      <primitive object={SM.hay} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 0.4, 0.41]}>
      <primitive object={SG.hayRing} attach="geometry" dispose={null} />
      <primitive object={SM.hayDark} attach="material" dispose={null} />
    </mesh>
  </group>
));
HayBalePrimitiveBody.displayName = 'HayBalePrimitiveBody';

const HayBale = React.memo<{
  position: [number, number, number];
  rotation?: number;
  /** ART endFarm: this one lies on two others. */
  stacked?: boolean;
}>(({ position, rotation = 0, stacked }) => (
  <group
    position={position}
    rotation={[0, rotation + instanceYaw(position), 0]}
    scale={instanceScale(position)}
  >
    {/* ART finFields: the model goes when finFields is on for good. */}
    {artOn('finFields') ? (
      <mesh
        name="straw-round-bale"
        geometry={roundBale(stacked)}
        material={baleMaterial()}
        castShadow
        receiveShadow
        dispose={null}
      />
    ) : (
      <GeneratedBody asset="haybale" fallback={<HayBalePrimitiveBody />} />
    )}
  </group>
));
HayBale.displayName = 'HayBale';

/** ART finFields: every square bale the farm's plots lay, in one mesh. */
const SquareBales = () => {
  const bales = squareBales();
  return bales ? (
    <mesh
      name="farm-square-bales"
      geometry={bales}
      material={baleMaterial()}
      castShadow
      receiveShadow
      dispose={null}
    />
  ) : null;
};

const WaterTroughPrimitiveBody = React.memo(() => (
  <group>
    <mesh position={[0, 0.3, 0]} castShadow>
      <primitive object={SG.troughBody} attach="geometry" dispose={null} />
      <primitive object={SM.woodBrown} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 0.5, 0]}>
      <primitive object={SG.troughWater} attach="geometry" dispose={null} />
      <primitive object={SM.water} attach="material" dispose={null} />
    </mesh>
    {[-0.6, 0.6].map((x, i) => (
      <mesh key={i} position={[x, 0.1, 0]} castShadow>
        <primitive object={SG.troughLeg} attach="geometry" dispose={null} />
        <primitive object={SM.woodBrown} attach="material" dispose={null} />
      </mesh>
    ))}
  </group>
));
WaterTroughPrimitiveBody.displayName = 'WaterTroughPrimitiveBody';

const WaterTrough = React.memo<{ position: [number, number, number]; rotation?: number }>(
  ({ position, rotation = 0 }) => (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary fallback={<WaterTroughPrimitiveBody />}>
        <GeneratedModel asset="watertrough" />
        <AuthoredPropTrim kind="trough" />
      </GeneratedBoundary>
    </group>
  )
);
WaterTrough.displayName = 'WaterTrough';

const GardenBedPrimitiveBody = React.memo(() => (
  <group>
    <mesh position={[0, 0.15, 0]} receiveShadow>
      <primitive object={SG.gardenFrame} attach="geometry" dispose={null} />
      <primitive object={SM.woodBrown} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 0.25, 0]} receiveShadow>
      <primitive object={SG.gardenSoil} attach="geometry" dispose={null} />
      <primitive object={SM.soil} attach="material" dispose={null} />
    </mesh>
    {[-0.8, -0.4, 0, 0.4, 0.8].map((x, i) => (
      <group key={`carrot-${i}`} position={[x, 0.35, -0.5]}>
        <mesh>
          <primitive object={SG.carrotTop} attach="geometry" dispose={null} />
          <primitive object={SM.carrotOrange} attach="material" dispose={null} />
        </mesh>
        <mesh position={[0, 0.12, 0]}>
          <primitive object={SG.carrotLeaf} attach="geometry" dispose={null} />
          <primitive object={SM.vegetableGreen} attach="material" dispose={null} />
        </mesh>
      </group>
    ))}
    {[-0.6, 0, 0.6].map((x, i) => (
      <mesh key={`cabbage-${i}`} position={[x, 0.4, 0.4]}>
        <primitive object={SG.cabbage} attach="geometry" dispose={null} />
        <primitive object={SM.cabbageGreen} attach="material" dispose={null} />
      </mesh>
    ))}
  </group>
));
GardenBedPrimitiveBody.displayName = 'GardenBedPrimitiveBody';

const GardenBed = React.memo<{ position: [number, number, number] }>(({ position }) => (
  <group position={position}>
    <GeneratedBody
      asset="gardenbed"
      fallback={
        <>
          <GardenBedPrimitiveBody />
          {SEASONS && (
            <group position={[0, 0, KITCHEN_BEDS_APART]}>
              <GardenBedPrimitiveBody />
            </group>
          )}
        </>
      }
    />
  </group>
));
GardenBed.displayName = 'GardenBed';

const FarmhousePrimitiveBody = React.memo(() => (
  <group>
    <mesh position={[0, 2, 0]} castShadow receiveShadow scale={[6, 4, 5]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.houseWall} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 7.25, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
      <primitive object={FARM_SHARED_GEOS.cylinder3} attach="geometry" dispose={null} />
      <primitive object={SM.roofBrown} attach="material" dispose={null} />
    </mesh>
    <mesh position={[2, 5.5, 0]} castShadow scale={[0.8, 2, 0.8]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.chimneyRed} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 1.2, 2.51]} scale={[1.2, 2.2, 0.1]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.barnDoor} attach="material" dispose={null} />
    </mesh>
    {[
      [-1.8, 2.5, 2.51],
      [1.8, 2.5, 2.51],
    ].map((pos, i) => (
      <group key={i} position={pos as [number, number, number]}>
        <mesh scale={[1, 1.2, 0.1]}>
          <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
          <primitive object={SM.windowBlue} attach="material" dispose={null} />
        </mesh>
        <mesh position={[0, 0, 0.06]} scale={[1.1, 0.08, 0.05]}>
          <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
          <primitive object={SM.whiteTrim} attach="material" dispose={null} />
        </mesh>
        <mesh position={[0, 0, 0.06]} scale={[0.08, 1.3, 0.05]}>
          <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
          <primitive object={SM.whiteTrim} attach="material" dispose={null} />
        </mesh>
      </group>
    ))}
    {[-2.4, -1.2, 1.2, 2.4].map((x, i) => (
      <mesh key={`shutter-${i}`} position={[x, 2.5, 2.51]} scale={[0.3, 1.2, 0.08]}>
        <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
        <primitive object={SM.shutterGreen} attach="material" dispose={null} />
      </mesh>
    ))}
    <mesh position={[0, 0.15, 3.2]} receiveShadow scale={[4, 0.3, 1.5]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.woodLight} attach="material" dispose={null} />
    </mesh>
    {[-1.5, 1.5].map((x, i) => (
      <mesh key={i} position={[x, 1.2, 3.8]} castShadow>
        <primitive object={FARM_SHARED_GEOS.cylinder4} attach="geometry" dispose={null} />
        <primitive object={SM.whiteTrim} attach="material" dispose={null} />
      </mesh>
    ))}
    <mesh position={[0, 2.3, 3.5]} rotation={[0.2, 0, 0]} castShadow scale={[4.5, 0.15, 2]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.roofBrown} attach="material" dispose={null} />
    </mesh>
  </group>
));
FarmhousePrimitiveBody.displayName = 'FarmhousePrimitiveBody';

/** The kitchen lantern and its light on the ground; moved with the lantern to the wall (ART F8). */
const KITCHEN_LANTERN = artOn('F8')
  ? { lens: [-0.48, 1.73, -2.45] as const, pool: [-0.48, 0.04, -2.95] as const }
  : { lens: [-1.35, 2.18, -3.26] as const, pool: [-1.35, 0.04, -3.95] as const };

export const Farmhouse = React.memo<{ position: [number, number, number] }>(({ position }) => (
  <group position={position}>
    <GeneratedBody asset="farmhouse" fallback={<FarmhousePrimitiveBody />} />
    {/* Rear kitchen-door wrought-iron lantern glowing onto the doorstep & stone path at dusk */}
    <mesh
      name="farmhouse-kitchen-lantern-lens"
      position={KITCHEN_LANTERN.lens}
      material={EXTERIOR_LAMP_LENS_MATERIAL}
      userData={{ noStaticBatch: true }}
      scale={[0.13, 0.18, 0.13]}
      geometry={FARM_SHARED_GEOS.box}
      dispose={null}
    />
    <group position={KITCHEN_LANTERN.pool}>
      <ExteriorLampPool radius={3.2} />
    </group>
  </group>
));
Farmhouse.displayName = 'Farmhouse';

/**
 * Quarter turn, for the reason spelled out on `CowPrimitiveBody`: every part
 * below is authored facing local +X, the generated sheep faces +Z like the rest
 * of the roster, and the two bodies have to be interchangeable or the fallback
 * points a sheep 90 degrees away from where the shipped one points.
 */
const SheepPrimitiveBody = React.memo(() => (
  <group rotation={[0, -Math.PI / 2, 0]}>
    <mesh position={[0, 0.5, 0]} castShadow>
      <primitive object={SG.sheepBody} attach="geometry" dispose={null} />
      <primitive object={SM.sheepWool} attach="material" dispose={null} />
    </mesh>
    <InstancedAnimalParts
      geometry={SG.sheepFluff}
      material={SM.sheepWool}
      transforms={SHEEP_FLUFF_PARTS}
      castShadow
    />
    <mesh position={[0.4, 0.55, 0]} castShadow>
      <primitive object={SG.sheepHead} attach="geometry" dispose={null} />
      <primitive object={SM.sheepFace} attach="material" dispose={null} />
    </mesh>
    <InstancedAnimalParts
      geometry={SG.sheepEar}
      material={SM.sheepFace}
      transforms={SHEEP_EAR_PARTS}
      castShadow
    />
    <InstancedAnimalParts
      geometry={SG.sheepEye}
      material={SM.sheepEye}
      transforms={SHEEP_EYE_PARTS}
    />
    <InstancedAnimalParts
      geometry={SG.sheepLeg}
      material={SM.sheepFace}
      transforms={SHEEP_LEG_PARTS}
      castShadow
    />
  </group>
));
SheepPrimitiveBody.displayName = 'SheepPrimitiveBody';

// Hover affordance for the pettable animals, matching every other clickable
// object in the scene.
const setPointerCursor = () => {
  document.body.style.cursor = 'pointer';
};
const resetCursor = () => {
  document.body.style.cursor = 'auto';
};

const YardSheep = React.memo<{
  position: [number, number, number];
  rotation?: number;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  groupRef?: React.RefObject<THREE.Group | null>;
  rigRef?: React.RefObject<CreatureRigHandle | null>;
  lively?: boolean;
  strain?: StrainId;
}>(({ position, rotation = 0, onClick, groupRef, rigRef, lively, strain }) => (
  // Four sheep of one model, standing still. Scale variation reads as age
  // rather than as a stamped-out copy, and unlike the wandering animals the
  // sheep keep their authored yaw, so the jitter survives.
  <group
    ref={groupRef}
    position={position}
    rotation={[0, rotation + instanceYaw(position), 0]}
    scale={instanceScale(position)}
    onClick={(e) => {
      if (onClick) {
        e.stopPropagation();
        onClick(e);
      }
    }}
    onPointerOver={onClick ? setPointerCursor : undefined}
    onPointerOut={onClick ? resetCursor : undefined}
  >
    <CreatureBody
      creature="sheep"
      lively={lively}
      strain={strain}
      ref={rigRef}
      fallback={<SheepPrimitiveBody />}
    />
  </group>
));
YardSheep.displayName = 'Sheep';
// ART G4: goes when G4 is on for good, and the yard's sheep with it: the flock has its own field.
const Sheep: React.FC<React.ComponentProps<typeof YardSheep>> = (props) =>
  useArtSwitch('G4') ? null : <YardSheep {...props} />;

// Animated components with refs for centralized animation
// Movement interface
interface AnimalState {
  target: THREE.Vector3;
  isIdle: boolean;
  idleTime: number;
  seed: number;
  sequenceStep: number;
  stridePhase: number;
  moving: boolean;
  cadence: number;
}

// Every wander box is convex and clear of solid obstacles, so no straight leg
// between two targets can cross one. The chickens range on the coop's ramp side
// (the coop spans x 10.5-13.5 and its primitive ramp reaches x ~14.9), clear of
// the sheep at (9, -4); the cows keep 1.2 m off the paddock fence lines at
// x -5/15 and z 9/21, as the pigs already do inside their pen.
const CHICKEN_WANDER_BOUNDS: WanderBounds = { minX: 15.2, maxX: 18.5, minZ: -8.5, maxZ: -1.5 };
const CHICKEN_SPACE = { radius: CHICKEN_CLEARANCE_RADIUS, ...CHICKEN_WALK };
const PIG_WANDER_BOUNDS: WanderBounds = { minX: -14, maxX: -10, minZ: -7, maxZ: -3 };
const COW_WANDER_BOUNDS: WanderBounds = { minX: -3.8, maxX: 13.8, minZ: 10.6, maxZ: 19.4 };

const createAnimalState = (seed: number, bounds: WanderBounds): AnimalState => {
  const plan = createAnimalWanderPlan(seed, 0, bounds);
  return {
    target: new THREE.Vector3(plan.x, 0, plan.z),
    isIdle: false,
    idleTime: 0,
    seed,
    sequenceStep: 1,
    stridePhase: 0,
    moving: false,
    cadence: creatureCadence(seed),
  };
};

const _farmAtmosphere = createAtmosphereState();

// ART E9: the valley walk goes round the barn through (-8, 5), where this one stood.
// It grazes the lawn beside it. `[-8, 0, 5]` goes when E9 is on for good.
const BARN_CORNER_SHEEP: [number, number, number] = artOn('E9') ? [-10.4, 0, 4.1] : [-8, 0, 5];

/** The size `instanceScale` gives each animal from where it is mounted; hens are all one size. */
const FARM_ANIMAL_SCALES = {
  pig: [instanceScale([-12, 0, -5]), instanceScale([-11, 0, -6]), instanceScale([-13, 0, -4])],
  cow: [instanceScale([0, 0, 15]), instanceScale([5, 0, 18]), instanceScale([8, 0, 13])],
  sheep: [
    instanceScale([9, 0, -4]),
    instanceScale([7, 0, 2.5]),
    instanceScale([8, 0, 5]),
    instanceScale(BARN_CORNER_SHEEP),
  ],
};

/** ART G7: a coat for each, in the order they are mounted, and how large each is. */
const FARM_STRAINS = {
  hen: ['red', 'sussex', 'speckled', 'blackrock', 'buff'],
  pig: ['welsh', 'spotted', 'saddleback'],
  cow: ['friesian', 'ayrshire', 'belted'],
  sheep: ['suffolk', 'mule', 'cheviot', 'suffolk'],
} as const satisfies Partial<Record<FarmKind, readonly StrainId[]>>;
const FARM_STRAIN_SCALES = {
  hen: [1, 1.04, 0.95, 1, 1.09],
  pig: [0.98, 1.08, 0.93],
  cow: [1.07, 1, 0.9],
  sheep: [1.04, 1, 0.94, 0.97],
};

/**
 * Quarter turn, same as `CowPrimitiveBody` and for the same measured reason:
 * the parts are authored facing +X while the farm movement driver steers by
 * `atan2(direction.x, direction.z)`, which aligns local +Z to the heading. An
 * unrotated primitive bird walks broadside to wherever it is going - the sidle
 * recorded against this component - and points 90 degrees off the generated
 * bird it stands in for.
 *
 * The turn is on the OUTER group, outside `animRef`, so the peck driver's
 * `rotation.z` write still tips the bird beak-down in the frame it was
 * calibrated in rather than rolling it sideways.
 */
const ChickenPrimitiveBody: React.FC<{
  animRef: React.RefObject<THREE.Group | null>;
}> = ({ animRef }) => (
  <group rotation={[0, -Math.PI / 2, 0]}>
    <group ref={animRef}>
      <mesh position={[0, 0.25, 0]} castShadow>
        <primitive object={SG.chickenBody} attach="geometry" dispose={null} />
        <primitive object={SM.chickenFeather} attach="material" dispose={null} />
      </mesh>
      <mesh position={[0.15, 0.4, 0]} castShadow>
        <primitive object={SG.chickenHead} attach="geometry" dispose={null} />
        <primitive object={SM.chickenFeather} attach="material" dispose={null} />
      </mesh>
      <mesh position={[0.28, 0.38, 0]} rotation={[0, 0, -0.3]}>
        <primitive object={SG.chickenBeak} attach="geometry" dispose={null} />
        <primitive object={SM.chickenBeak} attach="material" dispose={null} />
      </mesh>
      <mesh position={[0.15, 0.52, 0]}>
        <primitive object={SG.chickenComb} attach="geometry" dispose={null} />
        <primitive object={SM.chickenComb} attach="material" dispose={null} />
      </mesh>
      <mesh position={[0.2, 0.32, 0]}>
        <primitive object={SG.chickenWattle} attach="geometry" dispose={null} />
        <primitive object={SM.chickenComb} attach="material" dispose={null} />
      </mesh>
      <mesh position={[-0.2, 0.35, 0]} rotation={[0, 0, 0.8]}>
        <primitive object={SG.chickenTail} attach="geometry" dispose={null} />
        <primitive object={SM.chickenTail} attach="material" dispose={null} />
      </mesh>
    </group>
    <InstancedAnimalParts
      geometry={SG.chickenLeg}
      material={SM.chickenBeak}
      transforms={CHICKEN_LEG_PARTS}
    />
  </group>
);

export const Chicken: React.FC<{
  position: [number, number, number];
  rotation?: number;
  groupRef: React.RefObject<THREE.Group | null>;
  animRef: React.RefObject<THREE.Group | null>;
  rigRef: React.RefObject<CreatureRigHandle | null>;
  lively?: boolean;
  strain?: StrainId;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}> = ({ position, rotation = 0, groupRef, animRef, rigRef, lively, strain, onClick }) => (
  <group
    ref={groupRef}
    position={position}
    rotation={[0, rotation, 0]}
    onClick={(e) => {
      // A hen that is in for the night is only invisible, and a ray still finds her.
      if (onClick && groupRef.current?.visible) {
        e.stopPropagation();
        onClick(e);
      }
    }}
    onPointerOver={() => {
      if (onClick && groupRef.current?.visible) setPointerCursor();
    }}
    onPointerOut={onClick ? resetCursor : undefined}
  >
    <CreatureBody
      creature="chicken"
      lively={lively}
      strain={strain}
      ref={rigRef}
      fallback={<ChickenPrimitiveBody animRef={animRef} />}
    />
  </group>
);

/**
 * Quarter turn, for the same reason as the chicken above: authored facing +X,
 * steered as though it faced +Z. The tail wag is written on `tailRef`, which is
 * inside this group, so its axis is unchanged by the turn.
 */
const PigPrimitiveBody: React.FC<{
  tailRef: React.RefObject<THREE.Mesh | null>;
}> = ({ tailRef }) => (
  <group rotation={[0, -Math.PI / 2, 0]}>
    <mesh position={[0, 0.35, 0]} castShadow>
      <primitive object={SG.pigBody} attach="geometry" dispose={null} />
      <primitive object={SM.pigPink} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0.35, 0.4, 0]} castShadow>
      <primitive object={SG.pigHead} attach="geometry" dispose={null} />
      <primitive object={SM.pigPink} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0.55, 0.35, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
      <primitive object={SG.pigSnout} attach="geometry" dispose={null} />
      <primitive object={SM.pigSnout} attach="material" dispose={null} />
    </mesh>
    <InstancedAnimalParts
      geometry={SG.pigNostril}
      material={SM.pigNostril}
      transforms={PIG_NOSTRIL_PARTS}
    />
    <InstancedAnimalParts
      geometry={SG.pigEar}
      material={SM.pigPink}
      transforms={PIG_EAR_PARTS}
      castShadow
    />
    <InstancedAnimalParts geometry={SG.pigEye} material={SM.black} transforms={PIG_EYE_PARTS} />
    <InstancedAnimalParts
      geometry={SG.pigLeg}
      material={SM.pigPink}
      transforms={PIG_LEG_PARTS}
      castShadow
    />
    <mesh ref={tailRef} position={[-0.4, 0.45, 0]} rotation={[0, 0, 0.5]} castShadow>
      <primitive object={SG.pigTail} attach="geometry" dispose={null} />
      <primitive object={SM.pigPink} attach="material" dispose={null} />
    </mesh>
  </group>
);

/**
 * The generated pig rig stops at `Head`, so it has no tail joint and the
 * primitive's tail wag has no counterpart on it. `tailRef` therefore stays
 * wired to the fallback body, where it still animates if the GLB is missing;
 * `primitiveBodyLeaves.test.ts` records that as a deliberate exception rather
 * than letting it pass silently, because a ref threaded into a fallback is the
 * same defect class as a component nested in one.
 *
 * `rigRef` is the channel that survives the swap: rooting and leg swing on the
 * generated body, driven from the same wander state the tail wag reads.
 */
const Pig: React.FC<{
  position: [number, number, number];
  rotation?: number;
  groupRef: React.RefObject<THREE.Group | null>;
  tailRef: React.RefObject<THREE.Mesh | null>;
  rigRef: React.RefObject<CreatureRigHandle | null>;
  lively?: boolean;
  strain?: StrainId;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}> = ({ position, rotation = 0, groupRef, tailRef, rigRef, lively, strain, onClick }) => (
  // Scale only, for the same reason as the cow: the wander driver owns yaw.
  <group
    ref={groupRef}
    position={position}
    rotation={[0, rotation, 0]}
    scale={instanceScale(position)}
    onClick={(e) => {
      if (onClick) {
        e.stopPropagation();
        onClick(e);
      }
    }}
    onPointerOver={onClick ? setPointerCursor : undefined}
    onPointerOut={onClick ? resetCursor : undefined}
  >
    <CreatureBody
      creature="pig"
      lively={lively}
      strain={strain}
      ref={rigRef}
      fallback={<PigPrimitiveBody tailRef={tailRef} />}
    />
  </group>
);

/**
 * Primitive cow, kept as the Suspense fallback for the rigged GLB.
 *
 * The quarter turn is not decoration. Every part below is authored facing local
 * +X, but the farm movement driver steers with `Math.atan2(direction.x,
 * direction.z)`, which aligns local **+Z** to the heading - so an unrotated cow
 * walks broadside to wherever it is going. The generated asset faces +Z per
 * `public/models/README.md`, and this turn puts the primitive in the same frame
 * so the fallback and the real asset are interchangeable.
 */
/** Walking pace and cycle fitted to each species' actual visible limb length. */
/**
 * A small walking step fitted to the original hen's leg reach. The previous
 * 1.5m/s and 12rad/s asked a 42cm hen to skate through a 79cm cycle.
 */

const CowPrimitiveBody: React.FC<{
  headRef: React.RefObject<THREE.Group | null>;
}> = ({ headRef }) => (
  <group rotation={[0, -Math.PI / 2, 0]}>
    <mesh position={[0, 0.6, 0]} scale={[1.3, 1, 1]} castShadow>
      <primitive object={SG.cowBody} attach="geometry" dispose={null} />
      <primitive object={SM.cowWhite} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0.2, 0.8, 0.3]} castShadow>
      <primitive object={SG.cowSpot} attach="geometry" dispose={null} />
      <primitive object={SM.cowBlack} attach="material" dispose={null} />
    </mesh>
    <mesh position={[-0.3, 0.5, -0.25]} castShadow>
      <primitive object={SG.cowSpotSmall} attach="geometry" dispose={null} />
      <primitive object={SM.cowBlack} attach="material" dispose={null} />
    </mesh>
    <group ref={headRef}>
      <mesh position={[0.6, 0.7, 0]} castShadow>
        <primitive object={SG.cowHead} attach="geometry" dispose={null} />
        <primitive object={SM.cowWhite} attach="material" dispose={null} />
      </mesh>
      <mesh position={[0.8, 0.6, 0]} castShadow>
        <primitive object={SG.cowMuzzle} attach="geometry" dispose={null} />
        <primitive object={SM.cowMuzzle} attach="material" dispose={null} />
      </mesh>
      <InstancedAnimalParts
        geometry={SG.cowNostril}
        material={SM.cowNostril}
        transforms={COW_NOSTRIL_PARTS}
      />
      <InstancedAnimalParts geometry={SG.cowEye} material={SM.black} transforms={COW_EYE_PARTS} />
      <InstancedAnimalParts
        geometry={SG.cowEar}
        material={SM.cowWhite}
        transforms={COW_EAR_PARTS}
        castShadow
      />
      <InstancedAnimalParts
        geometry={SG.cowHorn}
        material={SM.cowHorn}
        transforms={COW_HORN_PARTS}
        castShadow
      />
    </group>
    <InstancedAnimalParts
      geometry={SG.cowLeg}
      material={SM.cowWhite}
      transforms={COW_LEG_PARTS}
      castShadow
    />
    <mesh position={[-0.15, 0.25, 0]} castShadow>
      <primitive object={SG.cowUdder} attach="geometry" dispose={null} />
      <primitive object={SM.cowMuzzle} attach="material" dispose={null} />
    </mesh>
    {/* The tail hangs down and back off the rump. It used to be rotated +0.8,
        which swung it up and forward and left the tuft as a black sphere
        floating 20 cm clear of the tip; the taper is the tell, since
        `cowTail`'s thin end (0.015 against 0.02) is its -Y end and pointed into
        the body. The tuft now sits just past that tip. */}
    <mesh position={[-0.65, 0.7, 0]} rotation={[0, 0, -0.7]} castShadow>
      <primitive object={SG.cowTail} attach="geometry" dispose={null} />
      <primitive object={SM.cowWhite} attach="material" dispose={null} />
    </mesh>
    <mesh position={[-0.83, 0.49, 0]} castShadow>
      <primitive object={SG.cowTailTuft} attach="geometry" dispose={null} />
      <primitive object={SM.cowBlack} attach="material" dispose={null} />
    </mesh>
  </group>
);

/**
 * One paddock cow: the wandering group, with the rigged GLB inside it and the
 * primitive as the Suspense fallback.
 *
 * The group stays owned here rather than inside either body, so
 * the farm movement driver keeps writing one transform whichever body is mounted,
 * and a deployment without `public/models/farm/cow.glb` degrades to the
 * primitive rather than to an empty paddock.
 */
const PaddockCow: React.FC<{
  position: [number, number, number];
  rotation?: number;
  groupRef: React.RefObject<THREE.Group | null>;
  headRef: React.RefObject<THREE.Group | null>;
  rigRef: React.RefObject<CreatureRigHandle | null>;
  lively?: boolean;
  strain?: StrainId;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}> = ({ position, rotation = 0, groupRef, headRef, rigRef, lively, strain, onClick }) => (
  // Scale only, no yaw jitter: the farm movement driver writes `rotation.y` on
  // this group every other frame, so a jittered yaw would be overwritten within
  // one frame of the herd starting to wander. Three identical Holsteins were
  // named by both reviewers; size is the channel that survives the driver.
  <group
    ref={groupRef}
    position={position}
    rotation={[0, rotation, 0]}
    scale={instanceScale(position)}
    onClick={(e) => {
      if (onClick) {
        e.stopPropagation();
        onClick(e);
      }
    }}
    onPointerOver={onClick ? setPointerCursor : undefined}
    onPointerOut={onClick ? resetCursor : undefined}
  >
    <CreatureBody
      creature="cow"
      lively={lively}
      strain={strain}
      ref={rigRef}
      fallback={<CowPrimitiveBody headRef={headRef} />}
    />
  </group>
);

const WindmillPrimitiveBody: React.FC<{
  bladesRef: React.RefObject<THREE.Group | null>;
}> = ({ bladesRef }) => (
  <group>
    <mesh position={[0, 3, 0]} castShadow>
      <primitive object={SG.windmillTower} attach="geometry" dispose={null} />
      <primitive object={SM.stone} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 6.5, 0]} castShadow>
      <primitive object={SG.windmillCap} attach="geometry" dispose={null} />
      <primitive object={SM.woodBrown} attach="material" dispose={null} />
    </mesh>
    {/* Quarter turn about X lays the boss along Z, the axis the sails turn
        about. Its tail stays buried in the tower's curb band and its collar
        spans the plane the blade arms cross in. */}
    <mesh position={[0, 5.5, 0.9]} rotation={[Math.PI / 2, 0, 0]} castShadow>
      <primitive object={SG.windmillHub} attach="geometry" dispose={null} />
      <primitive object={SM.woodBrown} attach="material" dispose={null} />
    </mesh>
    <group ref={bladesRef} position={[0, 5.5, 1]}>
      {[0, 1, 2, 3].map((i) => (
        <group key={i} rotation={[0, 0, (i * Math.PI) / 2]}>
          <mesh position={[0, 1.5, 0]} castShadow>
            <primitive object={SG.windmillBladeArm} attach="geometry" dispose={null} />
            <primitive object={SM.woodLight} attach="material" dispose={null} />
          </mesh>
          {/* Cloth on the trailing side of the arm for a clockwise turn. */}
          <mesh position={[-0.2, 1.5, 0.02]} castShadow>
            <primitive object={SG.windmillBladeSail} attach="geometry" dispose={null} />
            <primitive object={SM.windmillSail} attach="material" dispose={null} />
          </mesh>
        </group>
      ))}
    </group>
    {/* Re-seated for the battered wall. A flat panel cannot hug a curve, so the
        door is leaned back by the wall's own slope over its height (r 1.181 at
        the sill, 0.988 at the head: atan(0.193 / 1.6) = 6.87 deg) and centred
        on the wall radius at its mid-height. It then stands 65-72 mm proud (72
        at the sill, 69 mid, 65 at the head) instead of wedging. */}
    <mesh position={[0, 0.9, 1.059]} rotation={[-0.1199, 0, 0]}>
      <primitive object={SG.windmillDoor} attach="geometry" dispose={null} />
      <primitive object={SM.woodBrown} attach="material" dispose={null} />
    </mesh>
  </group>
);
WindmillPrimitiveBody.displayName = 'WindmillPrimitiveBody';

/**
 * The mill, turning on both paths.
 *
 * The swap cost this animation and has now given it back. The generated asset
 * is a single mesh whose sails are modelled continuous with the cap - welded by
 * position it is one connected shell, so there is nothing to lift out and put
 * a `ref` on - and `GeneratedWindmillBody` therefore turns the sails in the
 * vertex shader against a weight baked from the rest pose. See that file for
 * the measurements that place the hub axis and the two bands.
 *
 * `bladesRef` stays wired to the primitive, which is the only body whose blades
 * are a group the scene driver can write to. It is null whenever the GLB has
 * loaded, so the driver's write is already skipped on the shipping path.
 */
export const WindmillComp: React.FC<{
  position: [number, number, number];
  scale?: number;
  bladesRef: React.RefObject<THREE.Group | null>;
}> = ({ position, scale = 1, bladesRef }) => (
  <group
    name="farm-windmill"
    position={position}
    scale={scale}
    userData={{ noStaticBatch: true }}
    onClick={(event) => {
      if (event.delta > 4 || document.pointerLockElement) return;
      event.stopPropagation();
      startWindmillLesson();
    }}
  >
    <GeneratedWindmillBody fallback={<WindmillPrimitiveBody bladesRef={bladesRef} />} />
  </group>
);

// ===== HORSE (Adapted from VillageArea) =====
// Keep the fallback's four soles on the current farm ground datum and join
// each lower leg to its hoof. The loaded, animated horse is unchanged.
const HORSE_FALLBACK_CONTACT = (() => {
  const scale = 0.6;
  const legOriginY = 1.4;
  const hoofHeight = 0.15;
  const groundY = EXTERIOR_LAYERS.ground / scale;
  const lowerBottomY = groundY + hoofHeight;
  const lower = (oldCenterY: number, oldHeight: number) => {
    const topY = legOriginY + oldCenterY + oldHeight / 2;
    return { centerY: (topY + lowerBottomY) / 2 - legOriginY, height: topY - lowerBottomY };
  };
  return {
    hoofY: groundY + hoofHeight / 2 - legOriginY,
    front: lower(-1.1, 0.7),
    hind: lower(-1.0, 0.8),
  };
})();

const HorsePrimitiveBody = React.memo<{ color?: string; isPaint?: boolean }>(
  ({ color = '#8d6e63', isPaint = false }) => {
    const sockColor = isPaint ? '#f5f5f5' : color;
    const tailColor = isPaint ? '#f5f5f5' : '#3e2723';
    return (
      <group scale={0.6}>
        {/* Main Body Group */}
        <group position={[0, 1.4, 0]}>
          {/* Torso */}
          <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.55, 0.6, 1.2, 12]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          {/* Shoulders */}
          <mesh position={[0, 0.1, 0.7]} castShadow>
            <sphereGeometry args={[0.62, 12, 12]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          {/* Hindquarters */}
          <mesh position={[0, 0.15, -0.7]} castShadow>
            <sphereGeometry args={[0.65, 12, 12]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>

          {/* Paint Spots (if isPaint is true) */}
          {isPaint && (
            <>
              <mesh position={[0.4, 0.2, 0.3]} rotation={[0, 1, 0]}>
                <sphereGeometry args={[0.3, 8, 8]} />
                <meshStandardMaterial color="#f5f5f5" roughness={0.84} metalness={0} />
              </mesh>
              <mesh position={[-0.4, 0.1, -0.4]} rotation={[0, -1, 0]}>
                <sphereGeometry args={[0.35, 8, 8]} />
                <meshStandardMaterial color="#f5f5f5" roughness={0.84} metalness={0} />
              </mesh>
              <mesh position={[0, 0.5, 0]}>
                <sphereGeometry args={[0.4, 8, 8]} />
                <meshStandardMaterial color="#f5f5f5" roughness={0.84} metalness={0} />
              </mesh>
            </>
          )}
        </group>

        {/* Neck - Max upright/proud */}
        <group position={[0, 2.1, 0.9]} rotation={[0.4, 0, 0]}>
          <mesh position={[0, 0.5, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.45, 1.2, 12]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          {/* Paint Spot on Neck */}
          {isPaint && (
            <mesh position={[0.15, 0.6, 0.1]} rotation={[0, 0, -0.2]}>
              <sphereGeometry args={[0.2, 8, 8]} />
              <meshStandardMaterial color="#f5f5f5" roughness={0.84} metalness={0} />
            </mesh>
          )}
          {/* Mane */}
          <mesh position={[0, 0.4, -0.3]} rotation={[0, 0, 0]}>
            <boxGeometry args={[0.1, 1.3, 0.2]} />
            <meshStandardMaterial color="#3e2723" roughness={0.88} metalness={0} />
          </mesh>
        </group>

        {/* Head */}
        <group position={[0, 3.1, 1.6]} rotation={[0.3, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.35, 0.35, 0.7]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          <mesh position={[0, -0.05, 0.35]} castShadow>
            <boxGeometry args={[0.25, 0.25, 0.4]} />
            <meshStandardMaterial color="#5d4037" roughness={0.8} metalness={0} />
          </mesh>
          {/* Face Blaze (if paint) */}
          {isPaint && (
            <mesh position={[0, 0.18, 0.2]} rotation={[0.1, 0, 0]}>
              <boxGeometry args={[0.15, 0.02, 0.4]} />
              <meshStandardMaterial color="#f5f5f5" roughness={0.84} metalness={0} />
            </mesh>
          )}
          {/* Ears - Larger and more prominent */}
          {[-0.12, 0.12].map((x, i) => (
            <mesh key={i} position={[x, 0.35, -0.2]} rotation={[0.2, 0, x > 0 ? -0.3 : 0.3]}>
              <coneGeometry args={[0.08, 0.2, 4]} />
              <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
            </mesh>
          ))}
          {/* Eyes - Moved to side of head */}
          {[-0.16, 0.16].map((x, i) => (
            <mesh key={i} position={[x, 0.1, 0.1]}>
              <sphereGeometry args={[0.065, 8, 8]} />
              <meshStandardMaterial color="#111111" roughness={0.3} metalness={0} />
            </mesh>
          ))}
          {/* Forelock */}
          <mesh position={[0, 0.2, 0.2]} rotation={[0.2, 0, 0]}>
            <boxGeometry args={[0.05, 0.2, 0.3]} />
            <meshStandardMaterial color="#3e2723" roughness={0.88} metalness={0} />
          </mesh>
        </group>

        {/* Legs */}
        {/* Front Left */}
        <group position={[-0.35, 1.4, 0.7]}>
          <mesh position={[0, -0.4, 0]}>
            <cylinderGeometry args={[0.12, 0.15, 0.8, 8]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          <mesh position={[0, HORSE_FALLBACK_CONTACT.front.centerY, 0]}>
            <cylinderGeometry args={[0.1, 0.11, HORSE_FALLBACK_CONTACT.front.height, 8]} />
            <meshStandardMaterial color={sockColor} roughness={0.82} metalness={0} />
          </mesh>
          {/* White sock */}
          <mesh position={[0, HORSE_FALLBACK_CONTACT.hoofY, 0]}>
            <cylinderGeometry args={[0.12, 0.15, 0.15, 8]} />
            <meshStandardMaterial color="#1a1110" roughness={0.72} metalness={0} />
          </mesh>
        </group>
        {/* Front Right */}
        <group position={[0.35, 1.4, 0.7]}>
          <mesh position={[0, -0.4, 0]}>
            <cylinderGeometry args={[0.12, 0.15, 0.8, 8]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          <mesh position={[0, HORSE_FALLBACK_CONTACT.front.centerY, 0]}>
            <cylinderGeometry args={[0.1, 0.11, HORSE_FALLBACK_CONTACT.front.height, 8]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          <mesh position={[0, HORSE_FALLBACK_CONTACT.hoofY, 0]}>
            <cylinderGeometry args={[0.12, 0.15, 0.15, 8]} />
            <meshStandardMaterial color="#1a1110" roughness={0.72} metalness={0} />
          </mesh>
        </group>
        {/* Back Left */}
        <group position={[-0.35, 1.4, -0.7]}>
          <mesh position={[0, -0.3, 0]}>
            <cylinderGeometry args={[0.14, 0.18, 0.8, 8]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          <mesh position={[0, HORSE_FALLBACK_CONTACT.hind.centerY, 0]}>
            <cylinderGeometry args={[0.1, 0.12, HORSE_FALLBACK_CONTACT.hind.height, 8]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          <mesh position={[0, HORSE_FALLBACK_CONTACT.hoofY, 0]}>
            <cylinderGeometry args={[0.12, 0.15, 0.15, 8]} />
            <meshStandardMaterial color="#1a1110" roughness={0.72} metalness={0} />
          </mesh>
        </group>
        {/* Back Right */}
        <group position={[0.35, 1.4, -0.7]}>
          <mesh position={[0, -0.3, 0]}>
            <cylinderGeometry args={[0.14, 0.18, 0.8, 8]} />
            <meshStandardMaterial color={color} roughness={0.82} metalness={0} />
          </mesh>
          <mesh position={[0, HORSE_FALLBACK_CONTACT.hind.centerY, 0]}>
            <cylinderGeometry args={[0.1, 0.12, HORSE_FALLBACK_CONTACT.hind.height, 8]} />
            <meshStandardMaterial color={sockColor} roughness={0.82} metalness={0} />
          </mesh>
          {/* White sock */}
          <mesh position={[0, HORSE_FALLBACK_CONTACT.hoofY, 0]}>
            <cylinderGeometry args={[0.12, 0.15, 0.15, 8]} />
            <meshStandardMaterial color="#1a1110" roughness={0.72} metalness={0} />
          </mesh>
        </group>

        {/* Tail */}
        <group position={[0, 1.7, -1.0]} rotation={[0.2, 0, 0]}>
          <mesh position={[0, -0.4, -0.2]} rotation={[-0.2, 0, 0]}>
            <cylinderGeometry args={[0.08, 0.15, 1.2, 8]} />
            <meshStandardMaterial color={tailColor} roughness={0.88} metalness={0} />
          </mesh>
        </group>
      </group>
    );
  }
);
HorsePrimitiveBody.displayName = 'HorsePrimitiveBody';

/**
 * The generated horse is one paint horse, so the `color` and `isPaint` props no
 * longer select a coat - they are kept because the primitive fallback still
 * honours them, and because the call sites read better naming the animal they
 * asked for. A second coat is a second generation, not a tint: colouring a
 * material that carries a baked albedo washes the whole hide.
 */
const Horse = React.memo<{
  position: [number, number, number];
  rotation?: number;
  color?: string;
  isPaint?: boolean;
  groupRef?: React.RefObject<THREE.Group | null>;
  rigRef?: React.RefObject<CreatureRigHandle | null>;
  lively?: boolean;
  strain?: StrainId;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}>(
  ({
    position,
    rotation = 0,
    color = '#8d6e63',
    isPaint = false,
    groupRef,
    rigRef,
    lively,
    strain,
    onClick,
  }) => (
    <group
      ref={groupRef}
      position={position}
      rotation={[0, rotation, 0]}
      onClick={(e) => {
        if (onClick) {
          e.stopPropagation();
          onClick(e);
        }
      }}
      onPointerOver={onClick ? setPointerCursor : undefined}
      onPointerOut={onClick ? resetCursor : undefined}
    >
      <CreatureBody
        creature="horse"
        lively={lively}
        strain={strain}
        ref={rigRef}
        fallback={<HorsePrimitiveBody color={color} isPaint={isPaint} />}
      />
    </group>
  )
);
Horse.displayName = 'Horse';

const CrowPrimitiveBody = React.memo(() => (
  <group scale={0.6}>
    <mesh position={[0, 0.15, 0]}>
      <primitive object={SG.crowBody} attach="geometry" dispose={null} />
      <primitive object={SM.crowBlack} attach="material" dispose={null} />
    </mesh>
    <mesh position={[0, 0.35, 0.1]}>
      <primitive object={SG.crowHead} attach="geometry" dispose={null} />
      <primitive object={SM.crowBlack} attach="material" dispose={null} />
    </mesh>
    {/* Beak */}
    <mesh
      position={[0, 0.35, 0.18]}
      rotation={[1.5, 0, 0]}
      material={CROW_BEAK_MATERIAL}
      dispose={null}
      geometry={FARM_SHARED_GEOS.cone2}
    />
    {/* Wings */}
    <mesh position={[0.12, 0.2, 0]} rotation={[0, 0, -0.5]} scale={[0.05, 0.25, 0.15]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.crowBlack} attach="material" dispose={null} />
    </mesh>
    <mesh position={[-0.12, 0.2, 0]} rotation={[0, 0, 0.5]} scale={[0.05, 0.25, 0.15]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.crowBlack} attach="material" dispose={null} />
    </mesh>
    {/* Tail */}
    <mesh position={[0, 0.1, -0.15]} rotation={[-0.5, 0, 0]} scale={[0.1, 0.2, 0.02]}>
      <primitive object={FARM_SHARED_GEOS.box} attach="geometry" dispose={null} />
      <primitive object={SM.crowBlack} attach="material" dispose={null} />
    </mesh>
  </group>
));
CrowPrimitiveBody.displayName = 'CrowPrimitiveBody';

/**
 * Crow stab rate. A corvid's investigative peck is a fast, repeated stab rather
 * than a held graze, so this runs well above the cow's 0.5 rad/s bob; at the
 * 15 Hz throttle 4.2 rad/s still leaves nine samples per dip.
 */
const CROW_PECK_RATE = 4.2;
/**
 * Fraction of the cycle the bird spends with its head down. `smoothstep` over
 * the peak of a sine keeps it up and alert most of the time, which is what
 * separates a crow from a grazer.
 */
const CROW_PECK_DUTY = 0.62;

const Crow = React.memo<{ position: [number, number, number]; rotation?: number }>(
  ({ position, rotation = 0 }) => {
    const reducedMotion = useReducedMotion();
    const animationTime = useRef(0);
    const [isExcited, setIsExcited] = useState(false);
    const [hearts, setHearts] = useState<{ id: number; pos: [number, number, number] }[]>([]);
    const nextHeartId = useRef(0);
    const rigRef = useRef<CreatureRigHandle>(null);
    const shakenRef = useRef(false);
    const lastLook = useRef(0);
    // Perch phase, seeded off the crow's own position so two birds on two
    // perches would not stab in lockstep. Deterministic, unlike Math.random,
    // which re-rolls on every remount.
    const phase = useMemo(() => position[0] * 1.7 + position[2] * 0.9, [position]);

    // `stride: 0` for this species - a perched bird has nothing to swing - so
    // the whole of its rig motion is the neck. Runs on the shared 1-in-4
    // throttle; the pet response takes the head off the peck and into a shake
    // for as long as it lasts, rather than adding the two into a scribble.
    useFrame((_state, delta) => {
      const { isTabVisible, gameSpeed } = useGameSimulationStore.getState();
      if (reducedMotion || !isTabVisible || (!isExcited && gameSpeed <= 0)) return;
      animationTime.current += Math.min(delta, 0.1);
      const rig = rigRef.current;
      if (!rig) return;
      if (!shouldRunThisFrame(4)) return;
      const time = animationTime.current;
      if (isExcited) {
        rig.setHeadShake(Math.sin(time * 18) * 0.35);
        shakenRef.current = true;
        rig.setGraze(0);
        return;
      }
      // Each setter rebuilds the pose, so don't rewrite a held head angle.
      const look = creaturePerchLook(time, 601);
      if (look !== lastLook.current || shakenRef.current) {
        rig.setHeadShake(look);
        lastLook.current = look;
        shakenRef.current = false;
      }
      const wave = Math.sin(time * CROW_PECK_RATE + phase);
      rig.setGraze(
        Math.abs(look) > 0.01
          ? 0
          : THREE.MathUtils.smoothstep(wave, CROW_PECK_DUTY, 1) * creatureForageWeight(time, 601)
      );
    });

    useEffect(() => {
      if (!isExcited && shakenRef.current) {
        rigRef.current?.setHeadShake(0);
        lastLook.current = 0;
        shakenRef.current = false;
      }
    }, [isExcited]);

    const handlePet = (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      setIsExcited(true);
      playCritterSound('crow');
      const id = nextHeartId.current++;
      setHearts((prev) => [...prev, { id, pos: [0, 1.0, 0] }]);
    };

    const removeHeart = (id: number) => {
      setHearts((prev) => prev.filter((h) => h.id !== id));
    };

    useEffect(() => {
      if (isExcited) {
        const t = setTimeout(() => setIsExcited(false), 500);
        return () => clearTimeout(t);
      }
    }, [isExcited]);

    return (
      <group
        name="scarecrow-crow"
        position={position}
        rotation={[0, rotation, 0]}
        userData={{ dynamic: true }}
        onClick={handlePet}
        onPointerOver={setPointerCursor}
        onPointerOut={resetCursor}
      >
        <group rotation={[isExcited ? 0.5 : 0, 0, 0]} position={[0, isExcited ? 0.2 : 0, 0]}>
          <CreatureBody creature="crow" ref={rigRef} fallback={<CrowPrimitiveBody />} />
        </group>

        {hearts.map((h) => (
          <HeartParticle key={h.id} position={h.pos} onComplete={() => removeHeart(h.id)} />
        ))}
      </group>
    );
  }
);
Crow.displayName = 'Crow';

/** ART G1: `Crow` goes when G1 is on for good. */
const HatCrow = () =>
  useArtSwitch('G1') ? (
    <FieldCrow rotation={0.5} fallback={<CrowPrimitiveBody />} />
  ) : (
    <Crow position={[0.2, 3.018, 0]} rotation={0.5} />
  );

interface ScarecrowProps {
  position: [number, number, number];
  rotation?: number;
}
/** ART finFields: a person's size, in old clothes. The other one goes when finFields is on for good. */
const FIELD_HAT = artOn('finFields') ? batterHat(SG.strawHat) : SG.strawHat;
/** Its stake and crosspiece, one mesh. */
const FIELD_STAKE = artOn('finFields')
  ? mergeGeometries([
      SG.scarecrowPole.clone().scale(0.6, 1, 0.6).translate(0, 1.25, 0),
      SG.scarecrowArm.clone().rotateZ(1.57).translate(0, 1.8, 0),
    ])!
  : SG.scarecrowPole;
const OldScarecrow = ({ position, rotation = 0 }: ScarecrowProps) => (
  <group name="field-scarecrow" position={position} rotation={[0, rotation, 0]}>
    <group rotation={[0, 0, FIGURE.lean]}>
      <group scale={FIGURE.scale}>
        <mesh castShadow>
          <primitive object={FIELD_STAKE} attach="geometry" dispose={null} />
          <primitive object={SM.woodBrown} attach="material" dispose={null} />
        </mesh>
        <ScarecrowCraft />
      </group>
      <mesh
        position={[0.012, FIGURE.hat, 0]}
        rotation={[-0.2, 0.6, 0.06]}
        scale={FIGURE.brim}
        castShadow
      >
        <primitive object={FIELD_HAT} attach="geometry" dispose={null} />
        <primitive object={SM.strawHat} attach="material" dispose={null} />
      </mesh>
    </group>
    {/* The crow keeps its own frame and size, set down on to the lower hat. */}
    <group
      position={[
        FIGURE_TOP[0] - CROW_PERCH.x,
        FIGURE_TOP[1] - CROW_PERCH.y,
        FIGURE_TOP[2] - CROW_PERCH.z,
      ]}
    >
      <HatCrow />
    </group>
  </group>
);

const PumpkinScarecrow = ({ position, rotation = 0 }: ScarecrowProps) => (
  <group name="field-scarecrow" position={position} rotation={[0, rotation, 0]}>
    {/* Pole */}
    <mesh position={[0, 1.25, 0]} castShadow>
      <primitive object={SG.scarecrowPole} attach="geometry" dispose={null} />
      <primitive object={SM.woodBrown} attach="material" dispose={null} />
    </mesh>
    {/* Arms */}
    <mesh position={[0, 1.8, 0]} rotation={[0, 0, 1.57]} castShadow>
      <primitive object={SG.scarecrowArm} attach="geometry" dispose={null} />
      <primitive object={SM.woodBrown} attach="material" dispose={null} />
    </mesh>
    <ScarecrowCraft />
    {/* Hat */}
    <mesh position={[0, 2.85, 0]} castShadow>
      <primitive object={SG.strawHat} attach="geometry" dispose={null} />
      <primitive object={SM.strawHat} attach="material" dispose={null} />
    </mesh>
    {/* Crow on Hat. Seated on the crown at radius 0.2, where the new profile's
        surface sits at hat-local y 0.168. It was at 3.05, the cone's apex
        height, and so had been perching 0.13 m above the cone's actual
        surface at that radius. */}
    <HatCrow />
  </group>
);

export const Scarecrow = React.memo<ScarecrowProps>((props) =>
  artOn('finFields') ? <OldScarecrow {...props} /> : <PumpkinScarecrow {...props} />
);
Scarecrow.displayName = 'Scarecrow';

export const GRAIN_FIELD_MATERIAL = SM.cornGreen;
export const GRAIN_TILLER_MATERIAL = tillerMaterial;
export const GRAIN_FIELD_DEPTH_MATERIAL = cornDepthMaterial;
// Leave the two turning aprons clear, with an unplanted refuge for the
// scarecrow between the inner strips. Four drills fit each cutter bar.
// Reverse cutting order makes harvesting a count change on all grain draws:
// no instance buffer uploads, and the exact same cut in shadows and both LODs.
function grainFieldRoots() {
  const farm = SITE_LAYOUT.landmarks.farm;
  const cosine = Math.cos(farm.rotation[1]);
  if (Math.abs(Math.sin(farm.rotation[1])) > 1e-9 || farm.scale !== 1) {
    throw new Error('grain field rows assume the farm turned a multiple of a half turn');
  }
  const roots: { x: number; z: number; seed: number; cut: number }[] = [];
  const step = 0.6;
  for (const [lane, centre] of HARVEST_LANES.entries()) {
    const first = Math.round(
      (farm.position[0] + centre * cosine) / FARM_FURROW_PITCH - RIB_CROWN_PHASE - 1.5
    );
    for (let row = first; row < first + 4; row++) {
      const x = ((row + RIB_CROWN_PHASE) * FARM_FURROW_PITCH - farm.position[0]) / cosine;
      const offset = (row % 2 ? 0.7 : 0.3) * step;
      for (let d = offset; d < HALF_CROP * 2; d += step) {
        const seed = Math.sin(row * 37.1 + d * 11.3) * 1000;
        const along = d - HALF_CROP + Math.cos(seed) * 0.14;
        const cut =
          (lane + 0.5 + (lane % 2 ? -along : along) / (2 * HALF_CROP)) / HARVEST_LANES.length;
        roots.push({ x, z: FIELD_CENTRE_Z + along, seed, cut });
      }
    }
  }
  return roots.sort((a, b) => b.cut - a.cut);
}
const GRAIN_FIELD_ROOTS = grainFieldRoots();

export const GRAIN_FIELD_COUNT = GRAIN_FIELD_ROOTS.length;
// Wind (< .16*(.7+1.5)*1.4) blends into the feed (< 2.16*.19), never adds to it.
export const GRAIN_WIND_PADDING = 0.5;

/** Planting roots on the furrow crowns, yaw and uniform scale, shared by every
 * plant part. Working if all three matrix/colour buffers agree and bounds
 * cover storm sway.
 */
export function populateGrainField(meshes: readonly THREE.InstancedMesh[], redWinter = false) {
  const parent = new THREE.Object3D(),
    tint = new THREE.Color();
  // A cool, late patch through the sunny straw. Break up the wave
  // with metre-scale variation once at planting, never on the frame clock.
  const young = new THREE.Color(redWinter ? '#b1b580' : '#a8c682'),
    mature = new THREE.Color(redWinter ? '#ffcc94' : '#fffde8');
  let index = 0;
  for (const root of GRAIN_FIELD_ROOTS) {
    const { seed: rnd, x, z } = root;
    placeStool(parent, root);
    if (redWinter) parent.scale.y *= 0.81 + 0.035 * Math.sin(x * 0.4 + z * 0.27);
    parent.updateMatrix();
    const roll = redWinter ? z * 0.17 - x * 0.22 : x * 0.19 + z * 0.13;
    const ripeness = THREE.MathUtils.smoothstep(
      0.59 +
        Math.sin(roll + 0.51 * Math.sin(z * 0.56 - x * 0.38)) * 0.28 +
        Math.sin(z * 0.41 - x * 0.13) * 0.12 +
        Math.sin(rnd) * 0.1,
      0.06,
      0.94
    );
    tint.copy(young).lerp(mature, ripeness);
    for (const mesh of meshes) {
      mesh.setMatrixAt(index, parent.matrix);
      mesh.setColorAt(index, tint);
    }
    index++;
  }
  for (const mesh of meshes) {
    // Grow from the surface of the bed. A Y offset in the instance matrix
    // would also scale down when the new crop emerges.
    mesh.position.y = EXTERIOR_LAYERS.ground;
    mesh.customDepthMaterial =
      mesh.material === tillerMaterial ? tillerDepthMaterial : GRAIN_FIELD_DEPTH_MATERIAL;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.boundingBox?.expandByScalar(GRAIN_WIND_PADDING);
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += GRAIN_WIND_PADDING;
  }
}

const GrainFieldPart = React.forwardRef<
  THREE.InstancedMesh,
  { name: string; geometry: THREE.BufferGeometry }
>(({ name, geometry }, ref) => (
  <instancedMesh
    name={name}
    ref={ref}
    args={[undefined, undefined, GRAIN_FIELD_COUNT]}
    castShadow
    receiveShadow
  >
    <primitive object={geometry} attach="geometry" />
    <primitive
      object={geometry === tillers ? tillerMaterial : GRAIN_FIELD_MATERIAL}
      attach="material"
      dispose={null}
    />
  </instancedMesh>
));
GrainFieldPart.displayName = 'GrainFieldPart';

/** Leaves are shared; stems and ears swap to the far stool for the whole field
 * at once (it is 28 x 21 m, and every wide camera sees it from 60 m or more).
 */
export const InstancedGrainField = React.memo(({ redWinter = false }: { redWinter?: boolean }) => {
  const stalksRef = useRef<THREE.InstancedMesh>(null);
  const leavesRef = useRef<THREE.InstancedMesh>(null);
  const earsRef = useRef<THREE.InstancedMesh>(null);
  const farStalksRef = useRef<THREE.InstancedMesh>(null);
  const farEarsRef = useRef<THREE.InstancedMesh>(null);
  const tillerRef = useRef<THREE.InstancedMesh>(null);
  const farTillerRef = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(
    () => [stalksRef, leavesRef, earsRef, farStalksRef, farEarsRef, tillerRef, farTillerRef],
    []
  );
  useLayoutEffect(() => {
    const meshes = parts.map((r) => r.current);
    if (meshes.every((m): m is THREE.InstancedMesh => m !== null))
      populateGrainField(meshes, redWinter);
  }, [parts, redWinter]);
  return (
    <group name={redWinter ? 'south-red-winter-wheat' : 'rooted-cereal-field'}>
      <FarmHarvester roots={GRAIN_FIELD_ROOTS} parts={parts} leadHours={redWinter ? 0.65 : 0} />
      <GrainFieldPart name="grain-field-leaves" ref={leavesRef} geometry={SG.cornLeaf} />
      <DistanceLod
        name="grain-field-lod"
        distances={[0, GRAIN_FIELD_LOD_DISTANCE]}
        hysteresis={GRAIN_FIELD_LOD_HYSTERESIS}
      >
        <group name="grain-field-near">
          <GrainFieldPart name="grain-tillers" ref={tillerRef} geometry={tillers} />
          <GrainFieldPart name="grain-field-stems" ref={stalksRef} geometry={SG.cornStalk} />
          <GrainFieldPart
            name="grain-field-ears"
            ref={earsRef}
            geometry={redWinter ? GRAIN_WINTER_EARS.near : SG.cornEar}
          />
        </group>
        <group name="grain-field-far">
          <GrainFieldPart name="grain-far-tillers" ref={farTillerRef} geometry={distantTillers} />
          <GrainFieldPart
            name="grain-field-far-stems"
            ref={farStalksRef}
            geometry={GRAIN_PLANT_FAR_GEOMETRY.stems}
          />
          <GrainFieldPart
            name="grain-field-far-ears"
            ref={farEarsRef}
            geometry={redWinter ? GRAIN_WINTER_EARS.far : GRAIN_PLANT_FAR_GEOMETRY.ears}
          />
        </group>
      </DistanceLod>
    </group>
  );
});
InstancedGrainField.displayName = 'InstancedGrainField';

// ============================================================
// VEGETATION LAYOUT (farm-local coordinates; group is at [75, 0, 120] and
// rotated PI about Y, so these are pre-rotation values)
// ============================================================

/** The same five conifers as before, now one instanced draw for the stand. */
const FARM_TREES: readonly TreeInstance[] = [
  { position: [-32, 0, -20], scale: 1.2, type: 'pine' },
  { position: [28, 0, -12], scale: 1.2, type: 'pine' },
  { position: [-35, 0, 25], scale: 1.2, type: 'pine' },
  { position: [32, 0, 22], scale: 1.2, type: 'pine' },
  { position: [-28, 0, -25], scale: 1.2, type: 'pine' },
];

/** finHills: round field oaks. A fir alone in a pasture is a forester's tree gone astray. */
const FARM_STAND: readonly TreeInstance[] = artOn('finHills')
  ? FARM_TREES.map((tree) => ({ ...tree, type: 'oak' }))
  : FARM_TREES;

const FARM_TREE_SPOTS: readonly (readonly [number, number])[] = FARM_TREES.map(
  (t) => [t.position[0], t.position[2]] as const
);

/** The farm pad is flattened to the -0.02 ground datum and the trees stand on
 *  open terrain, so the mulch takes the overlay layer 1 cm above it -
 *  InstancedMulch's own default. */
const FARM_DECAL_Y = EXTERIOR_LAYERS.groundOverlay;
export const FARM_YARD_SIZE = [20, 15] as const;
const FARM_YARD_PLANE_GEO = new THREE.PlaneGeometry(...FARM_YARD_SIZE);

const FARM_BLOCKERS = [
  { x: 0, z: 0, halfX: 6, halfZ: 5 }, // barn
  { x: 12, z: -5, halfX: 2.6, halfZ: 2.4 }, // chicken coop
  { x: -10, z: 12, halfX: 5.5, halfZ: 4.5 }, // farmhouse
  { x: -15, z: 16, halfX: 2.2, halfZ: 1.6 }, // garden bed
  { x: -15, z: 19, halfX: 2.2, halfZ: 1.6 }, // garden bed
  { x: 15, z: -15, halfX: 3.2, halfZ: 3.2 }, // windmill & flour sack apron
  { x: 12.2, z: -8.0, halfX: 1.2, halfZ: 0.9 }, // chicken coop feeder & drinker station
  { x: -11.8, z: 16.6, halfX: 3.2, halfZ: 1.8 }, // farmhouse firewood log store, rain butt & wheelbarrow
  { x: -12, z: -5, halfX: 3.4, halfZ: 3.4 }, // pig pen + mud puddle
  { x: -16.2, z: -5.4, halfX: 1.8, halfZ: 2.3 }, // pig pen bedding bales, feed chest & bucket
  { x: 8, z: 8, halfX: 4.2, halfZ: 1.8 }, // banked culvert, axis across X
  { x: 0, z: -28.5, halfX: 4.2, halfZ: 1.8 }, // clear crop headland
  { x: 6.3, z: -1, halfX: 1.8, halfZ: 2.6 }, // hay bale stack
  { x: 6.2, z: 10.05, halfX: 1.5, halfZ: 0.9 }, // paddock water trough
  { x: 0.8, z: 9.75, halfX: 1.5, halfZ: 0.8 }, // paddock hay feeder crib
  { x: 14.4, z: 14.5, halfX: 0.55, halfZ: 0.55 }, // paddock mineral salt-lick post
  { x: -16.92, z: 13.7, halfX: 0.55, halfZ: 1.25 }, // farmhouse walk verge lavender & herb stone border
  { x: -16.75, z: 10.45, halfX: 0.45, halfZ: 0.9 }, // farmhouse bench-back cottage lavender border
  { x: -16.95, z: 17.5, halfX: 0.45, halfZ: 0.45 }, // kitchen-garden entrance lantern bollard
  { x: -10.45, z: 18.25, halfX: 1.0, halfZ: 0.8 }, // kitchen-garden glazed timber cold-frame propagator
  { x: -8.95, z: 18.55, halfX: 0.7, halfZ: 0.7 }, // kitchen-garden woven-straw beehive skep & herb clump
  { x: -12.95, z: 19.25, halfX: 0.65, halfZ: 0.7 }, // kitchen-garden terracotta herb pots & seed-tray flags
  { x: 4.35, z: -9.95, halfX: 1.35, halfZ: 1.65 }, // red barn north-east lane verge straw bales & implement rack
  { x: -17.7, z: -5.0, halfX: 1.0, halfZ: 1.2 }, // pig pen feed-sack pallet & hooped oak barrels
  { x: -9.2, z: -17.4, halfX: 1.6, halfZ: 1.8 }, // grainfield headland vintage oak hay-cart
  { x: -14.35, z: -8.85, halfX: 0.45, halfZ: 0.45 }, // pig pen grainfield-corner dusk lantern post
  { x: 11.35, z: 14.35, halfX: 1.35, halfZ: 1.15 }, // covered timber pasture hay-feeder shelter
  { x: -4.36, z: 17.2, halfX: 0.65, halfZ: 1.45 }, // galvanized cattle watering trough & standpipe
  { x: 6.02, z: 22.15, halfX: 0.45, halfZ: 0.45 }, // roadside dairy milk-crate flagstone
  { x: -4.45, z: 19.65, halfX: 0.45, halfZ: 0.45 }, // north-west pasture corner dusk lantern post
  { x: 19.35, z: -11.95, halfX: 0.95, halfZ: 0.85 }, // spare carved granite millstone & wildflower plinth
  { x: 12.95, z: -2.55, halfX: 1.55, halfZ: 0.78 }, // chicken coop split-rail poultry yard craft
  { x: 16.55, z: -19.35, halfX: 1.0, halfZ: 0.75 }, // miller grain-grading bench & flagstones
  { x: 14.65, z: -11.05, halfX: 0.85, halfZ: 1.45 }, // Cotswold-stone hollyhock & marigold border bed
  { x: 17.55, z: 5.55, halfX: 2.05, halfZ: 1.15 }, // weathered-oak pony grooming hitching rail & bales
  { x: 13.15, z: 5.25, halfX: 1.0, halfZ: 0.65 }, // weathered-oak sheep creep-feeder
  { x: 14.35, z: 0.85, halfX: 0.95, halfZ: 0.95 }, // wooden single-wheel harvest wheelbarrow
  { x: 16.25, z: 2.55, halfX: 0.45, halfZ: 0.45 }, // farm-pasture forged dusk lantern post
  { x: 5.48, z: -6.92, halfX: 0.85, halfZ: 0.65 }, // red barn lane-mouth west sunflower & poppy stone bed
  { x: 10.42, z: -8.55, halfX: 0.78, halfZ: 1.25 }, // red barn lane-mouth east sunflower & poppy stone bed
  { x: -5.16, z: 8.8, halfX: 0.78, halfZ: 0.68 }, // lower-left paddock corner wagon wheel & clover tufts
  { x: -19.38, z: 9.35, halfX: 0.48, halfZ: 0.65 }, // kitchen-garden pergola archway west post
  { x: -17.22, z: 9.35, halfX: 0.48, halfZ: 0.65 }, // kitchen-garden pergola archway east post
  { x: -15.62, z: 13.68, halfX: 0.92, halfZ: 0.78 }, // farmhouse cider-press & apple-harvest flagstone pad
  { x: -14.65, z: 5.85, halfX: 0.45, halfZ: 0.45 }, // farmhouse approach lane forged dusk lantern post
  { x: -13.45, z: 5.35, halfX: 0.68, halfZ: 0.68 }, // farmhouse-to-pig-pen margin foxglove & poppy clump
  { x: -15.35, z: 1.45, halfX: 0.72, halfZ: 0.72 }, // pig-pen approach meadow foxglove & poppy clump
  { x: -3.82, z: -4.82, halfX: 0.92, halfZ: 0.78 }, // barn rear duckboard pallet, seed sacks & feed buckets
  { x: 0.75, z: -10.25, halfX: 1.32, halfZ: 0.68 }, // barn rear Cotswold sunflower, poppy & cornflower border bed
  { x: 2.52, z: -9.65, halfX: 0.45, halfZ: 0.45 }, // barn rear forged barnyard dusk lantern post
  { x: 3.15, z: -20.45, halfX: 1.55, halfZ: 1.55 }, // windmill north meadow two-wheeled miller grain-cart
  { x: 4.42, z: -19.55, halfX: 0.58, halfZ: 0.58 }, // windmill north meadow hooped oak flour cask pad
  { x: 12.85, z: -23.45, halfX: 1.45, halfZ: 0.85 }, // windmill east meadow Cotswold border bed & fence corner
  { x: 4.35, z: -23.45, halfX: 0.72, halfZ: 1.38 }, // windmill west meadow Cotswold border bed
  { x: 11.25, z: -18.85, halfX: 0.78, halfZ: 0.52 }, // Millbrook Windmill 1848 carved oak heritage signpost
  { x: 11.15, z: -22.45, halfX: 0.45, halfZ: 0.45 }, // windmill north meadow forged dusk lantern post
  { x: -7.25, z: 17.55, halfX: 0.98, halfZ: 0.85 }, // kitchen-garden Victorian water hand-pump, stone trough & hose-post
  { x: -5.9, z: 13.68, halfX: 0.35, halfZ: 0.72 }, // farmhouse +X compact weathered-oak porch bench
  { x: -5.96, z: 12.66, halfX: 0.3, halfZ: 0.28 }, // farmhouse +X slatted milk-bottle crate
  { x: 14.05, z: 22.28, halfX: 0.92, halfZ: 0.48 }, // roadside paddock +Z Cotswold sunflower & wildflower border bed
  { x: 16.18, z: 19.72, halfX: 0.52, halfZ: 1.08 }, // roadside paddock +X Cotswold sunflower & wildflower border bed
  { x: 16.95, z: 16.85, halfX: 0.62, halfZ: 0.96 }, // paddock viewing weathered-oak & wrought-iron bench on flagstones
  { x: 15.82, z: 21.75, halfX: 0.72, halfZ: 0.62 }, // roadside covered oak FRESH MILK / FARM EGGS honesty-box lectern & basket
  { x: 16.92, z: 21.48, halfX: 0.45, halfZ: 0.45 }, // roadside paddock corner forged Victorian dusk lantern post
  { x: 14.18, z: 20.22, halfX: 0.72, halfZ: 0.56 }, // cow paddock corner oak salt-lick post & twin straw-bale pad
  { x: -4.64, z: 3.82, halfX: 0.36, halfZ: 0.44 }, // red barn -X north-east rustic timber tool rack
  { x: -4.98, z: 4.66, halfX: 0.52, halfZ: 0.46 }, // red barn north-east coopered rainwater barrel & pail
  { x: -10.8, z: -0.3, halfX: 0.72, halfZ: 1.32 }, // barnyard east apron corner Cotswold sunflower & marigold border bed
  { x: -13.6, z: -15.8, halfX: 1.24, halfZ: 1.24 }, // south-east heritage apple orchard tree & Cotswold-stone ring
  { x: -14.72, z: -15.65, halfX: 0.62, halfZ: 0.92 }, // apple orchard harvesting ladder foot & wicker bushel baskets pad
  { x: -18.2, z: -13.4, halfX: 1.14, halfZ: 1.14 }, // south-east heritage pear orchard tree & Cotswold-stone ring
  { x: -18.35, z: -17.85, halfX: 1.32, halfZ: 1.28 }, // farm-to-lake split-rail meadow corner fence & Cotswold wildflower bed
  { x: -15.85, z: -18.65, halfX: 0.56, halfZ: 0.56 }, // Millbrook Orchard & Farm carved oak directional fingerpost
  { x: -15.95, z: -13.55, halfX: 0.45, halfZ: 0.45 }, // south-east orchard-lane forged Victorian dusk lantern post
  { x: 24.2, z: -15.4, halfX: 1.55, halfZ: 1.55 }, // windmill SW forecourt restored oak grain-cart & flour sacks
  { x: 22.65, z: -18.55, halfX: 0.95, halfZ: 1.35 }, // windmill SW split-rail fence dry-stone sunflower & poppy border
  { x: 21.35, z: -13.45, halfX: 0.45, halfZ: 0.45 }, // windmill SW forecourt forged country dusk lantern post
  { x: 16.15, z: 11.15, halfX: 0.65, halfZ: 1.38 }, // farm NW pasture corner Cotswold meadow gateway border bed
  { x: 17.25, z: 13.35, halfX: 0.58, halfZ: 0.58 }, // MILLBROOK FARM carved oak dual-blade directional fingerpost
  { x: 16.85, z: 18.28, halfX: 0.62, halfZ: 0.56 }, // pasture bench coopered oak cider-barrel planter & milk pitcher
  { x: 15.95, z: 15.35, halfX: 0.45, halfZ: 0.45 }, // farm NW pasture verge forged country dusk lantern post
  { x: 6.75, z: 30.62, halfX: 1.05, halfZ: 0.52 }, // north roadside verge Cotswold lavender & wild-rose planter bed
  { x: 5.38, z: 30.55, halfX: 0.38, halfZ: 0.38 }, // north roadside verge hooded dark-iron litter bin
  ...(artOn('G1')
    ? [
        // cattle shelter with its trodden front, and the trough it moved
        {
          x: FIELD_SHELTER.x,
          z: FIELD_SHELTER.z + 0.45,
          halfX: FIELD_SHELTER.width / 2 + 0.2,
          halfZ: FIELD_SHELTER.depth / 2 + 0.65,
        },
        { x: PADDOCK_TROUGH.x, z: PADDOCK_TROUGH.z, halfX: 1.2, halfZ: 0.75 },
        // where the hens wait their turn at the ramp
        { x: HEN_RAMP.foot + 1.4, z: HEN_RAMP.z, halfX: 1.6, halfZ: 0.7 },
      ]
    : []),
] as const;

/** Hard surfaces stay swept even beside attractors. The old openExclude
 * exempted attracted tufts and let them pierce the yard and water trough.
 * Working if every real tuft clears the paving plus its card/storm envelope.
 */
const FARM_SWEPT_GROUND = [
  { x: 0, z: 0, halfX: FARM_YARD_SIZE[0] / 2 + 1, halfZ: FARM_YARD_SIZE[1] / 2 + 1.5 },
  { x: 0, z: -42, halfX: 18, halfZ: 14 }, // grain field
] as const;

const FARM_ATTRACTORS: readonly (readonly [number, number])[] = [
  // barn walls
  [-5.3, -4.3],
  [5.3, -4.3],
  [-5.3, 4.3],
  [5.3, 4.3],
  [0, -4.4],
  [-5.4, 0],
  [5.4, 0],
  // chicken coop
  [10.2, -5],
  [13.8, -5],
  [12, -6.6],
  [12, -3.4],
  // farmhouse
  [-14.4, 12],
  [-5.6, 12],
  [-10, 8.4],
  [-10, 15.6],
  // pig-pen fence runs
  [-12, -8.2],
  [-14, -8.2],
  [-10, -8.2],
  [-12, -1.8],
  [-14, -1.8],
  [-10, -1.8],
  [-15.2, -5],
  [-15.2, -7],
  [-15.2, -3],
  [-8.8, -5],
  [-8.8, -7],
  [-8.8, -3],
  // garden beds, trough, windmill base
  [-17.4, 16],
  [-17.4, 19],
  [-12.6, 17.5],
  [0, -5.6],
  [15, -18.5],
  [15, -11.5],
  // hay bales
  [6, -3.4],
  [7.8, 0],
  [-7.4, 3],
  // tree bases
  [-32, -20],
  [28, -12],
  [-35, 25],
  [32, 22],
  [-28, -25],
];

const LAKE_WALK: RealmPath = {
  start: [LAKE_APPROACH_PATH.start[0], LAKE_APPROACH_PATH.start[2]],
  end: [LAKE_APPROACH_PATH.end[0], LAKE_APPROACH_PATH.end[2]],
  width: LAKE_APPROACH_PATH.width,
};

const FRONT_POND_PATHS: readonly RealmPath[] = FRONT_POND_APPROACH.map((p) => ({
  start: [p.start[0], p.start[2]],
  end: [p.end[0], p.end[2]],
  width: p.width,
}));

export const FARM_CLUTTER: ClutterSpec = {
  // Farm-local; the farm is a half turn, so world is (75 - x, 120 - z). The
  // clutter bounds reach the railway road (D-047) along the farm's north and
  // west sides, and its tufts stood on the tarmac, zebra, and concrete
  // perimeter kerbs. The lake walk, public-realm paths/patches, bus turnaround,
  // perimeter kerbs/crossings, and lake basin + shoreline bank are kept clear.
  accepts: (x, z) => {
    if (FARM_REALM_PATHS.some((p) => inRealmPath(x, z, p, 0.55))) return false;
    const wx = SITE_LAYOUT.landmarks.farm.position[0] - x;
    const wz = SITE_LAYOUT.landmarks.farm.position[2] - z;
    if (artOn('G4') && grazedShort(wx, wz)) return false;
    // Keep grass tufts strictly clear of concrete perimeter kerbs, crossings,
    // paved public-realm paths/patches, and bus turnaround/shelter aprons.
    if (inPerimeterKerbFootprint(wx, wz, 0.75)) return false;
    if (
      PERIMETER_KERB_CROSSINGS.some((p) => inRealmPath(wx, wz, p, 0.65)) ||
      WORLD_REALM_PATHS.some((p) => inRealmPath(wx, wz, p, 0.65)) ||
      WORLD_REALM_PATCHES.some((p) => inRealmPatch(wx, wz, p, 0.65)) ||
      FRONT_POND_PATHS.some((p) => inRealmPath(wx, wz, p, 0.65))
    ) {
      return false;
    }
    if (
      Math.hypot(wx - BUS_TURNAROUND.centre[0], wz - BUS_TURNAROUND.centre[1]) <=
        BUS_TURNAROUND.apronRadius + 0.75 ||
      (Math.abs(wx - BUS_SHELTER_SITE.position[0]) <= 2.95 &&
        Math.abs(wz - BUS_SHELTER_SITE.position[2]) <= 2.95)
    ) {
      return false;
    }
    // Keep grass cards completely clear of the lake water basin and wet bank.
    // With E4 on, clear of the gravel walk round it too.
    const shore = artOn('E4') ? 7.3 : 3.0;
    const lakeRx = LAKE_BASIN.radiusX + shore;
    const lakeRz = LAKE_BASIN.radiusZ + shore;
    if (((wx - LAKE_BASIN.x) / lakeRx) ** 2 + ((wz - LAKE_BASIN.z) / lakeRz) ** 2 < 1) {
      return false;
    }
    if (sampleLakeBasinHeight(wx, wz) !== undefined || sampleLakeBankHeight(wx, wz) !== undefined) {
      return false;
    }
    // A tuft card spreads its blades about half a metre; keep its root 0.9 m off.
    return !onRailwayRoad(wx, wz, 0.9) && !inRealmPath(wx, wz, LAKE_WALK, 0.65);
  },
  count: 700,
  bounds: { minX: -38, maxX: 36, minZ: -30, maxZ: 32 },
  exclude: [...FARM_BLOCKERS, ...FARM_SWEPT_GROUND],
  attractors: FARM_ATTRACTORS,
  // 5 mm under the ground datum: sinking a card base is invisible, floating
  // one is not.
  y: EXTERIOR_LAYERS.ground - 0.005,
  cullDistance: 120,
};

const SHOW_EXTENDED_FARM_WAYSIDES: boolean = false;
function lazyGeometry<T>(factory: () => T): () => T {
  let cached: T | undefined;
  return () => (cached ??= factory());
}

/** A filled sack on its base, tied at the neck. `radius` at the belly, metres tall. */
function tiedSack(radius: number, tall: number): THREE.LatheGeometry {
  const profile: readonly (readonly [number, number])[] = [
    [0, 0],
    [0.84, 0],
    [1, 0.12],
    [0.97, 0.46],
    [0.8, 0.7],
    [0.3, 0.83],
    [0.24, 0.87],
    [0.42, 0.98],
    [0, 0.95],
  ];
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r * radius, y * tall)),
    9
  );
}

/** One rough heap of hay in each feeding rack (`farm/hayHeap.ts`). */
const HAY_HEAPS = artOn('G10');

function createFarmWindmillCoopCraftGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const pine = '#8d6c47';
  const pineDark = '#62482c';
  const burlap = '#c2aa7e';
  const burlapWarm = '#b3996c';
  const sackBand = '#9b3a2e';
  const twine = '#5c462b';
  const stone = '#9c9687';
  const stoneGroove = '#746f62';
  const iron = '#32383d';
  const galv = '#9ea7ab';
  const galvShade = '#788287';
  const fountWhite = '#ebeae2';
  const fountRed = '#c63d2f';
  const wicker = '#a8814a';
  const eggCream = '#f4ebd9';

  // 1. Timber duckboard pallet & three plump burlap flour/grain sacks seated
  // beside the windmill stone plinth (farm-local [17.4, 0, -13.6], clear of sails).
  const sx = 17.45;
  const sz = -13.6;
  for (const dz of [-0.3, 0, 0.3] as const) {
    g.box([0.96, 0.055, 0.085], [sx, 0.0275, sz + dz], pineDark);
  }
  for (let i = 0; i < 5; i += 1) {
    g.box([0.16, 0.032, 0.78], [sx - 0.36 + i * 0.18, 0.072, sz], pine);
  }
  const addFlatSack = (x: number, y: number, z: number, yaw: number, colour: string) => {
    g.add(
      new THREE.SphereGeometry(0.28, 10, 8).scale(1.38, 0.52, 0.92).rotateY(yaw).translate(x, y, z),
      colour
    );
    g.box([0.52, 0.05, 0.24], [x, y + 0.125, z], sackBand, yaw);
  };
  addFlatSack(sx - 0.14, 0.22, sz - 0.14, 0.12, burlap);
  addFlatSack(sx - 0.1, 0.22, sz + 0.18, -0.08, burlapWarm);
  addFlatSack(sx - 0.12, 0.44, sz + 0.02, 0.05, burlap);
  // Upright tied grain sack resting beside the stacked pair.
  g.add(
    new THREE.CylinderGeometry(0.21, 0.26, 0.62, 10).translate(sx + 0.28, 0.39, sz + 0.04),
    burlapWarm
  );
  g.add(
    new THREE.TorusGeometry(0.16, 0.024, 6, 12)
      .rotateX(Math.PI / 2)
      .translate(sx + 0.28, 0.67, sz + 0.04),
    twine
  );
  g.add(new THREE.ConeGeometry(0.17, 0.15, 8).translate(sx + 0.28, 0.75, sz + 0.04), burlap);

  // 2. Carved grooved sandstone millstone propped edge-on beside the windmill
  // stone base (farm-local [12.35, 0, -16.85], clear of garden wall & sails).
  const mx = 12.35;
  const mz = -16.85;
  const mYaw = 0.55;
  const mTilt = 0.16;
  const addMillstonePart = (geom: THREE.BufferGeometry, colour: string) => {
    geom.rotateZ(Math.PI / 2);
    geom.rotateZ(mTilt);
    geom.rotateY(mYaw);
    geom.translate(mx, 0.55, mz);
    g.add(geom, colour);
  };
  g.box([0.46, 0.12, 0.34], [mx, 0.06, mz], stoneGroove, mYaw);
  addMillstonePart(new THREE.CylinderGeometry(0.54, 0.54, 0.17, 20), stone);
  addMillstonePart(new THREE.CylinderGeometry(0.15, 0.15, 0.185, 12), stoneGroove);
  addMillstonePart(new THREE.BoxGeometry(0.195, 0.055, 0.26), iron);

  // 2b. Windmill Forecourt Moss-Stone Stepping Path, Miller's Grain-Sack Hand-Truck,
  // Split-Rail Paddock Guard Fence, Hay Bales, Rest Bench & Forged Dusk Lantern Post (`[15, 0, -15]`)
  const wmMossA = '#787264';
  const wmMossB = '#6a6559';
  const wmBrass = '#c49d44';
  const wmStraw = '#d4b258';
  // Seven weathered moss-stone flagstones curving from windmill oak door toward the brick-kerbed main farm path
  for (const [fx2, fz2, yaw] of [
    [17.35, -16.15, 0.2],
    [16.85, -17.1, 0.35],
    [16.2, -17.95, 0.45],
    [15.45, -18.75, 0.55],
    [14.65, -19.45, 0.6],
    [13.8, -20.05, 0.45],
    [12.85, -20.45, 0.2],
  ] as const) {
    g.box([0.74, 0.034, 0.56], [fx2, 0.017, fz2], fx2 % 2 > 1 ? wmMossA : wmMossB, yaw);
  }
  // Rustic oak miller's grain-sack hand-truck & hooped oak grain barrel beside the forecourt (`[18.55, 0, -18.25]`)
  const htx = 18.55;
  const htz = -18.25;
  for (const dx of [-0.22, 0.22] as const) {
    g.beam([htx + dx, 0.16, htz - 0.18], [htx + dx, 1.12, htz + 0.34], 0.036, pineDark);
  }
  for (const t of [0.22, 0.52, 0.8] as const) {
    g.box([0.5, 0.04, 0.06], [htx, 0.16 + t * 0.96, htz - 0.18 + t * 0.52], pine);
  }
  g.box([0.54, 0.035, 0.32], [htx, 0.06, htz - 0.28], iron); // steel toe plate
  for (const dx of [-0.28, 0.28] as const) {
    g.add(
      new THREE.TorusGeometry(0.14, 0.025, 6, 12)
        .rotateY(Math.PI / 2)
        .translate(htx + dx, 0.15, htz - 0.04),
      iron
    );
  }
  // Tied flour sack propped cleanly onto the hand-truck
  g.add(
    tiedSack(0.23, 0.72)
      .rotateX(0.42)
      .translate(htx, 0.08, htz - 0.38),
    burlap
  );
  // Iron-hooped oak grain barrel beside hand-truck (`[19.45, 0, -17.95]`)
  g.add(new THREE.CylinderGeometry(0.27, 0.25, 0.82, 14).translate(19.45, 0.41, -17.95), pineDark);
  for (const hy of [0.2, 0.44, 0.68] as const) {
    g.add(
      new THREE.TorusGeometry(0.272, 0.014, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(19.45, hy, -17.95),
      iron
    );
  }
  // Short split-rail paddock fence corner + twin golden rectangular hay bales (`[20.6..22.8, 0, -19.8..-16.6]`)
  if (SHOW_EXTENDED_FARM_WAYSIDES) {
    const fencePts: readonly [number, number][] = [
      [22.4, -17.0],
      [21.7, -18.8],
      [20.2, -20.2],
    ];
    for (const [fpx, fpz] of fencePts) {
      g.box([0.11, 1.04, 0.11], [fpx, 0.52, fpz], pineDark);
    }
    for (let s = 0; s < fencePts.length - 1; s += 1) {
      const [ax, az] = fencePts[s];
      const [bx2, bz2] = fencePts[s + 1];
      g.beam([ax, 0.42, az], [bx2, 0.42, bz2], 0.055, pine);
      g.beam([ax, 0.84, az], [bx2, 0.84, bz2], 0.055, pine);
    }
    // Twin stacked golden hay bales tucked cleanly inside the split-rail fence corner (`[20.85, 0, -18.6]`)
    g.box([0.92, 0.42, 0.52], [20.85, 0.21, -18.6], wmStraw, 0.35);
    g.box([0.9, 0.42, 0.52], [20.6, 0.62, -18.75], '#be9a42', 0.18);
  }
  // Slatted oak miller's rest bench tucked parallel along the brick-kerbed main farm path wall
  // (`[10.92, 0, -20.85]`, backrest parallel to x = 10.44 wall, facing +X across stepping stones & windmill)
  const wmbX = 10.92;
  const wmbZ = -20.85;
  for (const dz of [-0.68, 0.68] as const) {
    g.box([0.44, 0.44, 0.07], [wmbX, 0.22, wmbZ + dz], iron);
    g.box([0.07, 0.44, 0.07], [wmbX - 0.18, 0.64, wmbZ + dz], iron);
  }
  for (const dx of [-0.14, 0, 0.14] as const) {
    g.box([0.11, 0.042, 1.58], [wmbX + dx, 0.45, wmbZ], pine);
  }
  for (const by of [0.63, 0.79] as const) {
    g.box([0.04, 0.11, 1.58], [wmbX - 0.18, by, wmbZ], pine);
  }
  // Forged wrought-iron farmyard windmill dusk lantern post (`[19.15, 0, -20.15]`, clear of sails & path)
  const wlx = 19.15;
  const wlz = -20.15;
  g.box([0.48, 0.1, 0.48], [wlx, 0.05, wlz], wmMossA);
  g.add(new THREE.CylinderGeometry(0.13, 0.17, 0.2, 8).translate(wlx, 0.2, wlz), iron);
  g.add(new THREE.CylinderGeometry(0.055, 0.078, 2.08, 8).translate(wlx, 1.32, wlz), iron);
  g.box([0.3, 0.045, 0.3], [wlx, 2.38, wlz], iron);
  for (const dx of [-0.12, 0.12] as const) {
    for (const dz of [-0.12, 0.12] as const) {
      g.box([0.022, 0.3, 0.022], [wlx + dx, 2.55, wlz + dz], iron);
    }
  }
  g.box([0.34, 0.045, 0.34], [wlx, 2.72, wlz], iron);
  g.add(new THREE.ConeGeometry(0.22, 0.18, 4).rotateY(Math.PI / 4).translate(wlx, 2.82, wlz), iron);
  g.add(new THREE.SphereGeometry(0.038, 8, 6).translate(wlx, 2.94, wlz), wmBrass);

  // 3. Chicken coop poultry hopper feeder, red/white bell drinker & wicker egg
  // basket seated cleanly at farm-local [12.2, 0, -8.0] (clear of chicken bounds).
  const cx = 12.2;
  const cz = -8.0;
  // Galvanized conical poultry hopper feeder on circular feed tray.
  g.add(new THREE.CylinderGeometry(0.24, 0.22, 0.08, 14).translate(cx - 0.34, 0.04, cz), galvShade);
  g.add(new THREE.CylinderGeometry(0.14, 0.19, 0.34, 14).translate(cx - 0.34, 0.24, cz), galv);
  g.add(new THREE.ConeGeometry(0.22, 0.14, 14).translate(cx - 0.34, 0.47, cz), galvShade);
  // Red-base / cream-dome poultry bell water fount.
  g.add(
    new THREE.CylinderGeometry(0.21, 0.19, 0.07, 14).translate(cx + 0.16, 0.035, cz + 0.1),
    fountRed
  );
  g.add(
    new THREE.CylinderGeometry(0.13, 0.15, 0.26, 14).translate(cx + 0.16, 0.19, cz + 0.1),
    fountWhite
  );
  g.add(
    new THREE.SphereGeometry(0.13, 10, 8).scale(1, 0.65, 1).translate(cx + 0.16, 0.32, cz + 0.1),
    fountWhite
  );
  // Woven wicker egg-collection basket with cream eggs.
  g.add(
    new THREE.CylinderGeometry(0.2, 0.15, 0.2, 12).translate(cx + 0.56, 0.1, cz - 0.12),
    wicker
  );
  g.add(
    new THREE.TorusGeometry(0.19, 0.018, 6, 14, Math.PI).translate(cx + 0.56, 0.2, cz - 0.12),
    pineDark
  );
  for (const [ex, ez] of [
    [-0.06, -0.05],
    [0.05, -0.06],
    [0, 0.03],
    [-0.07, 0.05],
    [0.07, 0.04],
  ] as const) {
    g.add(
      new THREE.SphereGeometry(0.038, 7, 6)
        .scale(1, 1.25, 1)
        .translate(cx + 0.56 + ex, 0.21, cz - 0.12 + ez),
      eggCream
    );
  }

  // 4. Farmhouse rear kitchen-garden craft: lean-to oak firewood log store flush
  // against the blank +Z farmhouse gable wall ([-10.2, 0, 15.95]), corner oak
  // rainwater butt with downpipe ([-14.15, 0, 15.65]), timber potting bench
  // ([-14.8, 0, 12.6]), and wooden harvest wheelbarrow ([-12.6, 0, 17.6]).
  const logX = -10.2;
  const logZ = 15.98;
  const oakDark = '#523b26';
  const oakSplit = '#a37e54';
  const roofTerracotta = '#964734';
  const soilDark = '#3f2f23';
  const pumpkin = '#d97724';
  const cabbage = '#4d7c43';
  const clayPot = '#b45c3c';
  // Lean-to timber firewood log store frame & sloped terracotta roof
  for (const dx of [-1.25, 0, 1.25] as const) {
    g.box([0.09, 1.56, 0.09], [logX + dx, 0.78, logZ - 0.3], oakDark);
    g.box([0.09, 1.26, 0.09], [logX + dx, 0.63, logZ + 0.32], oakDark);
  }
  g.box([2.62, 0.07, 0.68], [logX, 0.06, logZ], oakDark);
  g.add(
    new THREE.BoxGeometry(2.84, 0.09, 0.92).rotateX(0.36).translate(logX, 1.46, logZ + 0.02),
    roofTerracotta
  );
  // Four stacked rows of split oak firewood logs
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 10; col += 1) {
      const lx = logX - 1.08 + col * 0.24 + (row % 2 === 0 ? 0 : 0.05);
      const ly = 0.17 + row * 0.19;
      g.add(
        new THREE.CylinderGeometry(0.082, 0.088, 0.56, 7)
          .rotateX(Math.PI / 2)
          .translate(lx, ly, logZ + 0.02),
        (row + col) % 2 === 0 ? oakSplit : pine
      );
    }
  }

  // Oak rainwater butt with iron hoops & galvanized downpipe tucked cleanly under the eave corner
  const rx = -13.38;
  const rz = 15.22;
  g.box([0.62, 0.18, 0.62], [rx, 0.09, rz], stoneGroove);
  g.add(new THREE.CylinderGeometry(0.32, 0.28, 0.92, 16).translate(rx, 0.64, rz), oakDark);
  for (const hy of [0.34, 0.64, 0.94] as const) {
    g.add(
      new THREE.TorusGeometry(0.31, 0.014, 6, 16).rotateX(Math.PI / 2).translate(rx, hy, rz),
      iron
    );
  }
  g.add(
    new THREE.CylinderGeometry(0.045, 0.045, 1.24, 10).translate(rx + 0.16, 1.66, rz - 0.14),
    galv
  );

  // Gardener's timber potting bench seated cleanly beside the farmhouse -X gable wall
  const px = -14.12;
  const pz = 12.9;
  for (const dz of [-0.62, 0.62] as const) {
    for (const dx of [-0.24, 0.24] as const) {
      g.box([0.06, 0.84, 0.06], [px + dx, 0.42, pz + dz], pineDark);
    }
  }
  g.box([0.56, 0.04, 1.34], [px, 0.24, pz], pine);
  g.box([0.62, 0.05, 1.44], [px, 0.85, pz], pine);
  // Terracotta pots & galvanized watering can atop the potting bench
  for (const [dy, dz] of [
    [0.95, -0.45],
    [0.95, -0.18],
    [0.95, 0.06],
  ] as const) {
    g.add(
      new THREE.CylinderGeometry(0.085, 0.062, 0.16, 10).translate(px - 0.06, dy, pz + dz),
      clayPot
    );
  }
  g.add(
    new THREE.CylinderGeometry(0.11, 0.12, 0.24, 12).translate(px - 0.02, 0.99, pz + 0.42),
    galv
  );
  g.beam([px - 0.02, 0.94, pz + 0.5], [px - 0.08, 1.12, pz + 0.68], 0.032, galvShade);

  // 4b. Pitched Climbing-Rose & Ivy Timber Wall Trellis fitted strictly inside the triangular
  // farmhouse `-X` plaster gable wall (`farmX = -13.72, z in [10.0, 13.6]`, clear of roof eaves)
  const trellisX = -13.72;
  const trellisOak = '#6a482a';
  const vineDark = '#244d29';
  const vineMid = '#386b38';
  const roseRed = '#b83542';
  const roseCream = '#e8dfc9';
  const slateRoof = '#434d54';
  const troughStoneDark = '#7d7768';
  const troughStoneLight = '#a8a293';
  const trellisPosts: readonly [number, number][] = [
    [10.25, 1.92],
    [11.02, 2.68],
    [11.8, 3.22],
    [12.58, 2.68],
    [13.35, 1.92],
  ];
  for (const [tz2, topY] of trellisPosts) {
    const h = topY - 0.55;
    g.box([0.042, h, 0.042], [trellisX, 0.55 + h / 2, tz2], trellisOak);
  }
  const trellisRails: readonly [number, number][] = [
    [0.85, 3.24],
    [1.38, 3.24],
    [1.9, 3.16],
    [2.45, 2.15],
    [2.95, 1.2],
  ];
  for (const [ty2, rw] of trellisRails) {
    g.box([0.038, 0.042, rw], [trellisX - 0.02, ty2, 11.8], trellisOak);
  }
  // Winding woody climbing-rose vine stems & lush overlapping botanical foliage hugging the pitched gable trellis
  const vineWood = '#543b27';
  const vineBright = '#4b7e43';
  const roseBlush = '#dc8d99';
  const stemPaths: readonly (readonly [number, number, number][])[] = [
    [
      [trellisX - 0.04, 0.34, 10.35],
      [trellisX - 0.04, 1.05, 10.75],
      [trellisX - 0.04, 1.85, 11.2],
      [trellisX - 0.04, 2.65, 11.72],
      [trellisX - 0.04, 3.08, 11.95],
    ],
    [
      [trellisX - 0.04, 0.34, 11.15],
      [trellisX - 0.04, 1.18, 11.68],
      [trellisX - 0.04, 1.98, 12.22],
      [trellisX - 0.04, 2.55, 12.68],
    ],
    [
      [trellisX - 0.04, 0.42, 12.95],
      [trellisX - 0.04, 1.15, 12.62],
      [trellisX - 0.04, 1.78, 13.08],
    ],
  ];
  // ART finFields: the paths, clusters and loose blooms go when finFields is on for good.
  if (artOn('finFields')) {
    const greens = [vineDark, vineMid, vineBright];
    const face = trellisX - 0.03;
    for (const [z, foot, width, height, leaves, seed, blooms] of [
      [11.05, 0.33, 2.1, 2.85, 520, 6, [roseBlush, roseRed]],
      [12.72, 0.02, 1.6, 2.2, 340, 11, [roseCream, roseBlush]],
    ] as const)
      climbingRose(g, {
        foot: [face, foot, z],
        yaw: -Math.PI / 2,
        width,
        height,
        leaves,
        seed,
        greens,
        blooms,
        wood: vineWood,
      });
  } else {
    for (const pts of stemPaths) {
      for (let s = 0; s < pts.length - 1; s += 1) {
        g.beam(pts[s], pts[s + 1], 0.024, vineWood);
      }
    }
    const vineClusters: readonly [number, number, number][] = [
      [10.28, 0.74, 0.18],
      [10.45, 1.12, 0.2],
      [10.68, 1.48, 0.19],
      [10.92, 1.84, 0.21],
      [11.2, 2.18, 0.2],
      [11.5, 2.56, 0.19],
      [11.82, 2.86, 0.18],
      [12.14, 2.62, 0.19],
      [12.46, 2.34, 0.18],
      [12.78, 1.96, 0.19],
      [13.06, 1.62, 0.18],
      [13.24, 1.24, 0.17],
      [10.85, 0.92, 0.19],
      [11.18, 1.28, 0.21],
      [11.55, 1.64, 0.2],
      [11.9, 1.98, 0.21],
      [12.22, 1.68, 0.19],
      [12.56, 1.38, 0.18],
      [11.38, 0.88, 0.18],
      [11.82, 1.24, 0.2],
      [12.3, 1.04, 0.17],
      [12.88, 0.94, 0.17],
    ];
    for (let i = 0; i < vineClusters.length; i += 1) {
      const [vz, vy, vr] = vineClusters[i];
      const leafGeo = new THREE.DodecahedronGeometry(vr * 1.15, 0);
      leafGeo.scale(0.46, 0.96, 1.48);
      leafGeo.translate(trellisX - 0.06, vy, vz);
      g.add(leafGeo, i % 3 === 0 ? vineDark : i % 3 === 1 ? vineMid : vineBright);
      if (i % 2 === 0 || i % 5 === 1) {
        g.add(
          new THREE.DodecahedronGeometry(0.052, 0).translate(
            trellisX - 0.14,
            vy + (i % 2 === 0 ? 0.05 : -0.04),
            vz + (i % 3 === 0 ? 0.07 : -0.06)
          ),
          i % 3 === 0 ? roseRed : i % 3 === 1 ? roseBlush : roseCream
        );
      }
    }
  }
  // Stone-edged climbing-rose planting trough at the foot of the south end of the gable wall
  const troughLavender = '#7d62a8';
  const troughLavenderLight = '#9378be';
  g.box([0.74, 0.3, 1.85], [-14.08, 0.15, 10.65], troughStoneDark);
  g.box([0.8, 0.05, 1.91], [-14.08, 0.32, 10.65], troughStoneLight);
  g.box([0.58, 0.06, 1.68], [-14.08, 0.335, 10.65], soilDark);
  const troughFoliage: readonly [number, number, number, number][] = [
    [-14.16, 9.92, 0.17, 0],
    [-13.98, 10.12, 0.15, 1],
    [-14.18, 10.34, 0.18, 2],
    [-14.0, 10.56, 0.16, 0],
    [-14.17, 10.74, 0.19, 1],
    [-13.99, 10.95, 0.15, 2],
    [-14.16, 11.16, 0.17, 0],
    [-14.01, 11.34, 0.15, 1],
    [-14.12, 10.64, 0.15, 2],
  ];
  troughFoliage.forEach(([fx2, fz2, rad, tone], idx) => {
    const yaw = idx * 0.85;
    g.add(
      new THREE.DodecahedronGeometry(rad, 0)
        .scale(1.12, 0.8 + (idx % 3) * 0.1, 1.18)
        .rotateY(yaw)
        .translate(fx2, 0.42 + (idx % 2) * 0.05, fz2),
      tone === 0 ? vineDark : tone === 1 ? vineMid : vineBright
    );
    if (idx < 7) {
      g.add(
        new THREE.ConeGeometry(0.032, 0.24 + (idx % 3) * 0.03, 5).translate(
          fx2 - 0.03,
          0.61 + (idx % 2) * 0.04,
          fz2 + (idx % 2 === 0 ? 0.04 : -0.04)
        ),
        idx % 2 === 0 ? troughLavender : troughLavenderLight
      );
    }
    if (idx % 3 !== 2) {
      g.add(
        new THREE.DodecahedronGeometry(0.048, 0).translate(
          fx2 - 0.06,
          0.55 + (idx % 2) * 0.04,
          fz2 + 0.03
        ),
        idx % 3 === 0 ? roseRed : idx % 3 === 1 ? roseCream : roseBlush
      );
    }
  });

  // 4c. Farmhouse Rear Kitchen Door (`farmX = -11.35, farmZ = 8.92`): pitched slate weather hood,
  // wrought-iron doorway sconce, milk churns on wall cheek, & flowerbox under green-shuttered window (`-12.68`)
  // The model's door is at x -9.76 in a wall at z 9.75, under the eaves, which shelter it (ART F8).
  const tidyBack = artOn('F8');
  const [kdx, kdz] = tidyBack ? [-9.76, 9.75] : [-11.35, 8.92];
  if (tidyBack) {
    // The lantern hangs on the wall between the door and the window, under the eaves.
    const lx = kdx - 0.72;
    g.box([0.07, 0.2, 0.04], [lx, 1.8, kdz - 0.02], iron);
    g.beam([lx, 1.86, kdz - 0.02], [lx, 1.89, kdz - 0.2], 0.03, iron);
    g.add(
      new THREE.ConeGeometry(0.13, 0.09, 4).rotateY(Math.PI / 4).translate(lx, 1.85, kdz - 0.2),
      iron
    );
    g.box([0.14, 0.028, 0.14], [lx, 1.61, kdz - 0.2], iron);
  } else {
    // ART F8: goes when F8 is on for good.
    // Pitched slate kitchen door canopy & timber knee brackets centered squarely over the brown door
    for (const dx of [-0.58, 0.58] as const) {
      g.box([0.07, 0.07, 0.66], [kdx + dx, 2.24, kdz - 0.3], pineDark);
      g.beam([kdx + dx, 1.86, kdz], [kdx + dx, 2.24, kdz - 0.58], 0.055, pineDark);
    }
    g.add(
      new THREE.BoxGeometry(1.42, 0.055, 0.78).rotateX(-0.34).translate(kdx, 2.38, kdz - 0.32),
      slateRoof
    );
    // Wrought-iron lantern bracket right under the weather hood (`[-11.35, 2.18, 8.74]` matches Farmhouse lens)
    g.box([0.07, 0.18, 0.04], [kdx, 2.28, kdz - 0.08], iron);
    g.add(
      new THREE.ConeGeometry(0.13, 0.09, 4).rotateY(Math.PI / 4).translate(kdx, 2.31, kdz - 0.18),
      iron
    );
    g.box([0.14, 0.028, 0.14], [kdx, 2.07, kdz - 0.18], iron);
  }
  if (tidyBack && artOn('endFarm')) {
    cottageChimney(g);
    kitchenDoor(g);
  }
  // Twin galvanized farm milk churns seated flush beside the left door cheek (`farmX = -10.35..-10.02`)
  const [churnX, churnZ] = tidyBack ? [1.55, 0.78] : [0, 0];
  for (const [mx, mz, mh] of [
    [-10.42 + churnX, 8.68 + churnZ, 0.54],
    [-10.08 + churnX, 8.74 + churnZ, 0.46],
  ] as const) {
    g.add(new THREE.CylinderGeometry(0.105, 0.145, mh, 12).translate(mx, mh / 2, mz), galv);
    g.add(
      new THREE.CylinderGeometry(0.075, 0.105, 0.11, 10).translate(mx, mh + 0.05, mz),
      galvShade
    );
    g.add(new THREE.CylinderGeometry(0.095, 0.085, 0.045, 10).translate(mx, mh + 0.12, mz), galv);
  }
  // Wicker harvest basket nestled beside the right door cheek (`[-12.14, 0, 8.66]`)
  const [basketX, basketZ] = tidyBack ? [-10.72, 9.42] : [-12.14, 8.66];
  g.add(new THREE.CylinderGeometry(0.21, 0.16, 0.26, 12).translate(basketX, 0.13, basketZ), wicker);
  g.round([basketX, 0.28, basketZ], [0.15, 0.09, 0.15], cabbage);
  // Painted timber window flowerbox seated squarely under the green-shuttered kitchen window (`farmX = -12.68`)
  const [sillX, sillY, sillZ] = tidyBack ? [-11.71, 0.8, 9.61] : [-12.68, 1.0, 8.8];
  g.box([1.06, 0.16, 0.24], [sillX, sillY, sillZ], '#4b6c4a');
  g.box([0.96, 0.05, 0.16], [sillX, sillY + 0.095, sillZ], soilDark);
  for (let i = 0; i < 4; i += 1) {
    const fx2 = sillX - 0.36 + i * 0.24;
    g.add(
      new THREE.DodecahedronGeometry(0.105, 0)
        .scale(1.12, 0.78, 0.92)
        .rotateY(i * 0.7)
        .translate(fx2, sillY + 0.16, sillZ - 0.02),
      i % 2 === 0 ? vineDark : vineMid
    );
    if (i % 2 === 1) {
      g.add(
        new THREE.ConeGeometry(0.025, 0.16, 5).translate(fx2 + 0.04, sillY + 0.27, sillZ - 0.01),
        troughLavender
      );
    }
    g.add(
      new THREE.DodecahedronGeometry(0.046, 0).translate(fx2, sillY + 0.23, sillZ - 0.06),
      i % 2 === 0 ? roseRed : '#e3b242'
    );
  }
  // Slatted heritage oak garden bench on the sunny lawn clear of the flagstone path (`[-15.85, 0, 10.65]`, faces +X)
  const bnx = -15.85;
  const bnz = 10.65;
  for (const dz of [-0.66, 0.66] as const) {
    g.box([0.44, 0.44, 0.07], [bnx, 0.22, bnz + dz], iron);
    g.box([0.07, 0.44, 0.07], [bnx - 0.18, 0.64, bnz + dz], iron);
  }
  for (const dx of [-0.14, 0, 0.14] as const) {
    g.box([0.11, 0.042, 1.54], [bnx + dx, 0.45, bnz], pine);
  }
  for (const by of [0.63, 0.79] as const) {
    g.box([0.04, 0.11, 1.54], [bnx - 0.18, by, bnz], pine);
  }

  // Wooden garden wheelbarrow loaded with dark garden soil & harvest produce
  const wx = -12.6;
  const wz = 17.55;
  const wYaw = 0.65;
  const addBarrowPart = (geom: THREE.BufferGeometry, colour: string) => {
    geom.rotateY(wYaw);
    geom.translate(wx, 0, wz);
    g.add(geom, colour);
  };
  addBarrowPart(new THREE.BoxGeometry(0.58, 0.28, 0.78).translate(0, 0.46, 0), pine);
  addBarrowPart(
    new THREE.SphereGeometry(0.28, 10, 8).scale(1.0, 0.55, 1.2).translate(0, 0.6, 0),
    soilDark
  );
  addBarrowPart(new THREE.SphereGeometry(0.13, 8, 6).translate(-0.08, 0.72, 0.06), pumpkin);
  addBarrowPart(new THREE.SphereGeometry(0.11, 8, 6).translate(0.11, 0.71, -0.08), cabbage);
  // Twin timber handles, rear support legs, and front spoked iron wheel
  for (const hx of [-0.26, 0.26] as const) {
    addBarrowPart(new THREE.BoxGeometry(0.055, 0.055, 1.56).translate(hx, 0.36, 0.12), pineDark);
    addBarrowPart(new THREE.BoxGeometry(0.055, 0.34, 0.055).translate(hx, 0.17, 0.42), pineDark);
  }
  addBarrowPart(
    new THREE.TorusGeometry(0.22, 0.035, 8, 14).rotateY(Math.PI / 2).translate(0, 0.22, -0.62),
    iron
  );

  // 4d. Kitchen-Garden `+Z` Window Flowerbox, Stepping Stones, Leaning Garden Tools, Harvest Baskets & Gable Gooseneck Dusk Lantern
  // Sage-green painted timber window flowerbox seated beneath the green-framed `+Z` kitchen window (`[-12.38, 1.04, 15.72]`)
  const kwx = -12.38;
  const kwz = 15.72;
  for (const dx of [-0.36, 0.36] as const) {
    g.box([0.034, 0.034, 0.22], [kwx + dx, 0.94, kwz - 0.02], iron);
    g.beam([kwx + dx, 0.78, kwz - 0.14], [kwx + dx, 0.94, kwz + 0.08], 0.028, iron);
  }
  g.box([1.06, 0.17, 0.24], [kwx, 1.05, kwz], '#4b6c4a');
  g.box([0.96, 0.04, 0.17], [kwx, 1.13, kwz], soilDark);
  for (let i = 0; i < 4; i += 1) {
    const fx2 = kwx - 0.36 + i * 0.24;
    g.add(
      new THREE.DodecahedronGeometry(0.11, 0)
        .scale(1.12, 0.76, 0.9)
        .translate(fx2, 1.2, kwz + 0.02),
      i % 2 === 0 ? vineDark : vineMid
    );
    g.add(
      new THREE.DodecahedronGeometry(0.048, 0).translate(fx2, 1.27, kwz + 0.07),
      i % 2 === 0 ? roseRed : '#e3b242'
    );
  }

  // Six weathered moss-stone stepping stones linking the garden footpath to bench, potting bench & wheelbarrow
  for (const [sx2, sz2, sw, sd, yaw] of [
    [-16.25, 11.45, 0.62, 0.48, 0.08],
    [-15.45, 12.15, 0.66, 0.5, -0.06],
    [-14.78, 12.85, 0.64, 0.48, 0.05],
    [-14.35, 14.15, 0.62, 0.5, -0.07],
    [-13.85, 15.85, 0.66, 0.5, 0.06],
    [-13.25, 16.85, 0.64, 0.48, -0.05],
  ] as const) {
    g.box([sw, 0.034, sd], [sx2, 0.017, sz2], troughStoneDark, yaw);
  }

  // Leaning rustic garden tool trio (spade, fork & rake) resting cleanly against the `-X` cheek of the log store (`[-11.55, 0, 16.0]`)
  for (const [tz2, tilt, headCol, isRake] of [
    [15.82, 0.24, iron, false],
    [16.02, 0.22, galvShade, false],
    [16.22, 0.26, iron, true],
  ] as const) {
    g.beam([-11.72, 0.14, tz2], [-11.48, 1.34, tz2], 0.022, pine);
    if (isRake) {
      g.box([0.04, 0.06, 0.34], [-11.74, 0.12, tz2], headCol);
    } else {
      g.box([0.03, 0.24, 0.18], [-11.73, 0.14, tz2], headCol, tilt);
    }
  }

  // Twin woven wicker harvest baskets overflowing with pumpkins, apples & cabbages beside the wheelbarrow
  for (const [bx2, bz2, col1, col2] of [
    [-13.52, 17.15, pumpkin, roseRed],
    [-11.68, 17.25, cabbage, pumpkin],
  ] as const) {
    g.add(new THREE.CylinderGeometry(0.24, 0.18, 0.28, 12).translate(bx2, 0.14, bz2), wicker);
    g.add(new THREE.SphereGeometry(0.11, 8, 6).translate(bx2 - 0.06, 0.3, bz2 + 0.04), col1);
    g.add(new THREE.SphereGeometry(0.095, 8, 6).translate(bx2 + 0.08, 0.29, bz2 - 0.05), col2);
  }

  // Forged wrought-iron gooseneck kitchen-garden dusk lantern mounted on `-X` farmhouse gable wall (`[-13.76, 2.38, 14.35]`)
  const glx = -13.76;
  const gly = 2.38;
  const glz = 14.35;
  g.box([0.05, 0.26, 0.14], [glx, gly, glz], iron);
  g.beam([glx, gly + 0.06, glz], [glx - 0.36, gly + 0.2, glz], 0.026, iron);
  g.beam([glx - 0.36, gly + 0.2, glz], [glx - 0.44, gly + 0.04, glz], 0.024, iron);
  g.add(new THREE.ConeGeometry(0.2, 0.12, 12).translate(glx - 0.44, gly + 0.02, glz), iron);

  // 5. Pig pen rural farmyard craft (pen at [-12, 0, -5], fence x in [-15,-9],
  // z in [-8,-2], PIG_WANDER_BOUNDS strictly x in [-14,-10], z in [-7,-3]):
  // galvanized/oak feed trough tucked along far -Z rail, oak water trough tucked
  // along -X rail, and exterior feed chest, stacked golden straw bales with sisal
  // twine, galvanized slop bucket, and leaning wooden pitchfork outside -X rail.
  const strawGold = '#c69d4b';
  const strawShade = '#b0863a';
  const mashOchre = '#b88c4a';
  const waterTint = '#5d8fa0';
  // Galvanized & oak pig feed trough flush inside the -Z fence rail ([-12, 0, -7.66])
  const tx = -12.0;
  const tz = -7.66;
  g.box([1.52, 0.26, 0.34], [tx, 0.13, tz], galvShade);
  g.box([1.42, 0.06, 0.26], [tx, 0.24, tz], mashOchre);
  for (const dx of [-0.72, 0, 0.72] as const) {
    g.box([0.07, 0.3, 0.38], [tx + dx, 0.15, tz], oakDark);
  }
  // Oak pig water trough flush inside the -X fence rail ([-14.66, 0, -5.0])
  const wx2 = -14.66;
  const wz2 = -5.0;
  g.box([0.34, 0.28, 1.18], [wx2, 0.14, wz2], pineDark);
  g.box([0.24, 0.05, 1.06], [wx2, 0.26, wz2], waterTint);
  for (const dz of [-0.54, 0.54] as const) {
    g.box([0.38, 0.3, 0.07], [wx2, 0.15, wz2 + dz], iron);
  }
  // Weathered oak lidded pig-feed chest seated outside the -X fence ([-15.82, 0, -6.55])
  const fx = -15.82;
  const fz = -6.55;
  g.box([0.74, 0.68, 1.08], [fx, 0.34, fz], pine);
  g.box([0.82, 0.07, 1.16], [fx, 0.71, fz], pineDark);
  for (const dz of [-0.42, 0.42] as const) {
    g.box([0.04, 0.64, 0.06], [fx - 0.38, 0.34, fz + dz], iron);
  }
  // Galvanized slop bucket with curved wire bail handle beside feed chest ([-15.65, 0, -5.58])
  g.add(new THREE.CylinderGeometry(0.18, 0.14, 0.34, 14).translate(-15.65, 0.17, -5.58), galv);
  g.add(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12).translate(-15.65, 0.31, -5.58), mashOchre);
  g.add(new THREE.TorusGeometry(0.18, 0.012, 6, 12, Math.PI).translate(-15.65, 0.34, -5.58), iron);
  // Three stacked golden rectangular straw bales with sisal twine outside -X rail ([-16.25, 0, -4.4])
  const addStrawBale = (bx: number, by: number, bz: number, yaw: number, col: string) => {
    // ART finFields: the box goes when finFields is on for good.
    if (layBale([bx, by, bz], [0.92, 0.42, 0.52], yaw)) return;
    g.box([0.92, 0.42, 0.52], [bx, by, bz], col, yaw);
    for (const off of [-0.24, 0.24] as const) {
      const ox = Math.cos(yaw) * off;
      const oz = -Math.sin(yaw) * off;
      g.box([0.032, 0.44, 0.54], [bx + ox, by, bz + oz], twine, yaw);
    }
  };
  addStrawBale(-16.25, 0.21, -4.65, 0.06, strawGold);
  addStrawBale(-16.18, 0.21, -4.02, -0.09, strawShade);
  addStrawBale(-16.22, 0.63, -4.34, 0.14, strawGold);
  // Leaning three-tine farm pitchfork resting cleanly against the straw stack
  g.beam([-15.52, 0.02, -4.18], [-15.92, 1.28, -4.22], 0.045, pineDark);
  g.box([0.045, 0.045, 0.34], [-15.52, 0.3, -4.18], iron);
  for (const tzOff of [-0.14, 0, 0.14] as const) {
    g.beam([-15.52, 0.3, -4.18 + tzOff], [-15.46, 0.02, -4.18 + tzOff], 0.024, iron);
  }

  // 6. Cow Paddock & Barn Front Rural Craft (06-farm-parkland-water.png):
  // timber livestock hay feeder crib inside barn-side paddock fence ([0.8, 0, 9.72],
  // clear of COW_WANDER_BOUNDS minZ = 10.6 and water trough at [6.2, 0, 10.05]),
  // mineral salt-lick post along +X fence ([14.42, 0, 14.5]), twin galvanized
  // vintage milk churns & oak milking stool beside barn front door ([3.55, 0, 5.65]),
  // and leaning wooden orchard ladder & stacked timber harvest crate at [-3.55, 0, 5.55].
  const hx = 0.8;
  const hz = 9.72;
  // Four sturdy oak legs + solid lower catch box + V-slatted hay rack filled with golden hay
  for (const dx of [-0.95, 0.95] as const) {
    for (const dz of [-0.28, 0.28] as const) {
      g.box([0.09, 1.05, 0.09], [hx + dx, 0.525, hz + dz], oakDark);
    }
  }
  g.box([2.02, 0.24, 0.68], [hx, 0.42, hz], pine);
  // Sloped upper V-rack rails holding golden hay mound
  for (const side of [-1, 1] as const) {
    g.box([2.04, 0.065, 0.065], [hx, 1.12, hz + side * 0.42], oakDark);
    for (let s = -4; s <= 4; s += 1) {
      g.beam(
        [hx + s * 0.22, 0.52, hz + side * 0.24],
        [hx + s * 0.22, 1.12, hz + side * 0.42],
        0.045,
        pineDark
      );
    }
  }
  if (HAY_HEAPS) g.parts.push(createHayHeap(HAY_RACKS.crib));
  // ART G10: the balls of hay go when G10 is on for good
  else
    for (const ox of [-0.55, 0, 0.55] as const) {
      g.add(
        new THREE.SphereGeometry(0.34, 9, 7).scale(1.15, 0.72, 0.88).translate(hx + ox, 0.84, hz),
        ox === 0 ? strawGold : strawShade
      );
    }
  // Mineral salt-lick post tucked cleanly inside the +X paddock fence ([14.42, 0, 14.5])
  if (artOn('E3')) g.parts.push(createSaltLick(14.42, 14.5, oakDark, pine));
  else {
    // ART E3: the pale cube goes when E3 is on for good
    g.box([0.14, 0.78, 0.14], [14.42, 0.39, 14.5], oakDark);
    g.box([0.28, 0.05, 0.28], [14.42, 0.8, 14.5], pine);
    g.box([0.22, 0.24, 0.22], [14.42, 0.94, 14.5], '#e9dfd5');
  }

  // Twin galvanized vintage milk churns & 3-legged oak milking stool beside barn double doors
  const mx2 = 3.55;
  const mz2 = 5.65;
  for (const [dx, dz, scale] of [
    [-0.22, -0.06, 1.0],
    [0.24, 0.08, 0.94],
  ] as const) {
    const cx2 = mx2 + dx;
    const cz2 = mz2 + dz;
    g.add(
      new THREE.CylinderGeometry(0.17 * scale, 0.18 * scale, 0.46 * scale, 14).translate(
        cx2,
        0.23 * scale,
        cz2
      ),
      galv
    );
    g.add(
      new THREE.CylinderGeometry(0.11 * scale, 0.17 * scale, 0.14 * scale, 14).translate(
        cx2,
        0.53 * scale,
        cz2
      ),
      galvShade
    );
    g.add(
      new THREE.CylinderGeometry(0.115 * scale, 0.11 * scale, 0.1 * scale, 14).translate(
        cx2,
        0.65 * scale,
        cz2
      ),
      galv
    );
    g.add(
      new THREE.CylinderGeometry(0.13 * scale, 0.125 * scale, 0.055 * scale, 14).translate(
        cx2,
        0.72 * scale,
        cz2
      ),
      galvShade
    );
  }
  // Three-legged oak milking stool beside the churns
  const stx = mx2 + 0.72;
  const stz = mz2 + 0.14;
  g.add(new THREE.CylinderGeometry(0.19, 0.19, 0.048, 14).translate(stx, 0.36, stz), pine);
  for (let l = 0; l < 3; l += 1) {
    const a = (l * Math.PI * 2) / 3 + 0.3;
    g.beam(
      [stx + Math.cos(a) * 0.14, 0, stz + Math.sin(a) * 0.14],
      [stx + Math.cos(a) * 0.09, 0.35, stz + Math.sin(a) * 0.09],
      0.04,
      oakDark
    );
  }

  // Leaning wooden orchard ladder & harvest crate beside barn front-right wall ([-3.45, 0, 5.42])
  const ldx = -3.45;
  for (const dx of [-0.22, 0.22] as const) {
    g.beam([ldx + dx, 0, 5.78], [ldx + dx, 2.85, 5.06], 0.055, pineDark);
  }
  for (let r = 0; r < 8; r += 1) {
    const t = (r + 1) / 9;
    const ry = t * 2.85;
    const rz = 5.78 + (5.06 - 5.78) * t;
    g.box([0.46, 0.036, 0.045], [ldx, ry, rz], pine);
  }
  // Slatted wooden harvest crate & galvanized feed bucket beside ladder foot
  g.box([0.66, 0.38, 0.48], [-4.18, 0.19, 5.62], pine);
  g.box([0.68, 0.05, 0.5], [-4.18, 0.36, 5.62], oakDark);
  g.add(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 12).translate(-4.15, 0.15, 6.18), galv);

  // 7. Barn +X Side-Wall & Sheep/Horse Yard Rural Craft (06-farm-parkland-water.png):
  // Barn +X red siding sits at x = +4.66, z in [-5, +5]; hay bales sit at x >= 6.0, z <= 0.5;
  // sheep sit at x >= 7.0; horse sits at [8, 0, -1].
  const barnWhite = '#ede8dc';
  const shutterGreen = '#294836';
  const windowGlass = '#243038';
  const leatherDark = '#4a2e1d';
  const brass = '#b59042';
  const bx = 4.68;

  // Twin white-trimmed multi-pane barn stable windows with open forest-green louvered shutters
  for (const wz of [-1.75, 1.95] as const) {
    // White casing frame & projecting sill
    g.box([0.07, 1.08, 0.94], [bx, 2.48, wz], barnWhite);
    g.box([0.14, 0.07, 1.06], [bx + 0.03, 1.92, wz], barnWhite);
    // Recessed dark-slate glass pane & 2x2 white mullion crossbars
    g.box([0.08, 0.88, 0.74], [bx + 0.015, 2.48, wz], windowGlass);
    g.box([0.095, 0.88, 0.045], [bx + 0.02, 2.48, wz], barnWhite);
    g.box([0.095, 0.045, 0.74], [bx + 0.02, 2.48, wz], barnWhite);
    // Open forest-green louvered shutters flanking each window
    for (const side of [-1, 1] as const) {
      const sz = wz + side * 0.68;
      g.box([0.055, 1.02, 0.38], [bx + 0.01, 2.48, sz], shutterGreen);
      for (let slat = -3; slat <= 3; slat += 1) {
        g.box([0.07, 0.03, 0.3], [bx + 0.02, 2.48 + slat * 0.12, sz], '#1f3728');
      }
      g.box([0.075, 0.045, 0.09], [bx + 0.025, 2.82, wz + side * 0.49], iron);
      g.box([0.075, 0.045, 0.09], [bx + 0.025, 2.14, wz + side * 0.49], iron);
    }
  }

  // Framed heritage timber farmstead nameboard centered above the windows
  g.box([0.07, 0.52, 2.68], [bx, 3.54, 0.1], barnWhite);
  g.box([0.085, 0.4, 2.52], [bx + 0.012, 3.54, 0.1], shutterGreen);

  // Galvanized eave gutter & corner downspout emptying into a hooped oak rainwater barrel
  g.box([0.11, 0.085, 9.4], [4.76, 3.92, 0], galv);
  g.add(new THREE.CylinderGeometry(0.045, 0.045, 2.98, 10).translate(4.78, 2.45, 4.62), galv);
  g.beam([4.78, 0.96, 4.62], [5.14, 0.84, 4.5], 0.075, galv);
  // Stone chocks & iron-hooped oak rainwater barrel at [5.18, 0, 4.48]
  g.box([0.66, 0.08, 0.66], [5.18, 0.04, 4.48], stone);
  g.add(new THREE.CylinderGeometry(0.28, 0.25, 0.78, 14).translate(5.18, 0.46, 4.48), pineDark);
  for (const hy of [0.22, 0.48, 0.74] as const) {
    g.add(new THREE.CylinderGeometry(0.292, 0.292, 0.036, 14).translate(5.18, hy, 4.48), iron);
  }
  g.add(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 14).translate(5.18, 0.83, 4.48), '#2c5364');

  // Wall-mounted oak tack & tool rail with hanging leather bridle, brass horseshoe & leaning pitchfork
  g.box([0.06, 0.14, 1.65], [bx + 0.02, 1.38, 2.1], oakDark);
  for (const pz of [1.55, 2.1, 2.65] as const) {
    g.box([0.14, 0.04, 0.04], [bx + 0.08, 1.38, pz], iron);
  }
  // Coiled leather bridle/halter hanging on center peg
  g.box([0.05, 0.42, 0.24], [bx + 0.11, 1.15, 2.1], leatherDark);
  g.box([0.06, 0.06, 0.06], [bx + 0.12, 1.05, 2.1], brass);
  // Brass lucky horseshoe above tack rail
  g.box([0.04, 0.14, 0.14], [bx + 0.03, 1.62, 2.1], brass);
  // Leaning pitchfork beside the tack rail (clear of hay bales at z <= 0.5)
  g.beam([4.98, 0.34, 1.24], [4.76, 1.64, 1.28], 0.036, pine);
  g.box([0.045, 0.045, 0.28], [4.98, 0.34, 1.24], iron);
  for (const tz of [-0.11, 0, 0.11] as const) {
    g.beam([4.98, 0.34, 1.24 + tz], [5.03, 0.04, 1.24 + tz], 0.02, iron);
  }

  // Two-step oak horse mounting block seated cleanly beside barn wall ([5.24, 0, 3.32])
  g.box([0.56, 0.24, 0.72], [5.38, 0.12, 3.32], pineDark);
  g.box([0.32, 0.48, 0.72], [5.14, 0.24, 3.32], oakDark);
  g.box([0.34, 0.04, 0.76], [5.14, 0.49, 3.32], pine);

  // Galvanized sheep grain & mineral creep trough on oak trestle legs ([5.56, 0, 1.95], clear of sheep at x>=7)
  const stx2 = 5.56;
  const stz2 = 1.95;
  for (const dz of [-0.54, 0.54] as const) {
    g.beam([stx2 - 0.22, 0, stz2 + dz], [stx2 - 0.12, 0.44, stz2 + dz], 0.055, oakDark);
    g.beam([stx2 + 0.22, 0, stz2 + dz], [stx2 + 0.12, 0.44, stz2 + dz], 0.055, oakDark);
  }
  g.box([0.36, 0.2, 1.26], [stx2, 0.42, stz2], galv);
  g.box([0.3, 0.04, 1.18], [stx2, 0.51, stz2], strawGold);

  // Rustic oak horse hitching rail ([9.95, 0, -2.2..+0.2], clear of horse [8,0,-1], sheep [9,0,-4] & coop [12,0,-5])
  for (const hz2 of [-2.2, 0.2] as const) {
    g.add(new THREE.CylinderGeometry(0.08, 0.09, 1.18, 10).translate(9.95, 0.59, hz2), oakDark);
  }
  g.add(
    new THREE.CylinderGeometry(0.058, 0.058, 2.65, 10)
      .rotateX(Math.PI / 2)
      .translate(9.95, 1.06, -1.0),
    pineDark
  );
  // Galvanized horse water bucket seated beside hitching post
  g.add(new THREE.CylinderGeometry(0.18, 0.14, 0.34, 12).translate(9.65, 0.17, 0.18), galv);
  g.add(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 12).translate(9.65, 0.31, 0.18), '#3b6b80');

  // 8. Barn -X Side-Wall & Rear (-Z) Gable Elevation Rural Craft (06-farm-parkland-water.png):
  // Seats the -X stable windows flush against the measured barn.glb -X red siding face
  // (x = -4.3835 -> frame center -4.415, sill outer -4.515) and enriches the bare red -Z rear gable
  // (z = -4.96) with white-trimmed upper hay-loft double doors, lower rear Dutch service door,
  // wrought-iron gooseneck barn lantern, leaning farm cart wheel, galvanized watering trough,
  // straw bales, and wooden wheelbarrow (strictly clear of pig pen, hay bale, and chicken coop).
  const bx2 = -4.415;
  const barnWeatheredWhite = '#d4cdbd';
  for (const wz of [-1.75, 1.95] as const) {
    g.box([0.07, 1.08, 0.94], [bx2, 2.48, wz], barnWeatheredWhite);
    g.box([0.14, 0.07, 1.06], [bx2 - 0.03, 1.92, wz], barnWeatheredWhite);
    g.box([0.08, 0.88, 0.74], [bx2 - 0.015, 2.48, wz], windowGlass);
    g.box([0.095, 0.88, 0.045], [bx2 - 0.02, 2.48, wz], barnWeatheredWhite);
    g.box([0.095, 0.045, 0.74], [bx2 - 0.02, 2.48, wz], barnWeatheredWhite);
    for (const side of [-1, 1] as const) {
      const sz = wz + side * 0.68;
      g.box([0.055, 1.02, 0.38], [bx2 - 0.01, 2.48, sz], shutterGreen);
      for (let slat = -3; slat <= 3; slat += 1) {
        g.box([0.07, 0.03, 0.3], [bx2 - 0.02, 2.48 + slat * 0.12, sz], '#1f3728');
      }
      g.box([0.075, 0.045, 0.09], [bx2 - 0.025, 2.82, wz + side * 0.49], iron);
      g.box([0.075, 0.045, 0.09], [bx2 - 0.025, 2.14, wz + side * 0.49], iron);
    }
  }
  // -X galvanized eave gutter, downspout & hooped oak rainwater barrel at [-5.18, 0, -4.48]
  g.box([0.11, 0.085, 9.4], [-4.76, 3.92, 0], galv);
  g.add(new THREE.CylinderGeometry(0.045, 0.045, 2.98, 10).translate(-4.78, 2.45, -4.62), galv);
  g.beam([-4.78, 0.96, -4.62], [-5.14, 0.84, -4.5], 0.075, galv);
  g.box([0.66, 0.08, 0.66], [-5.18, 0.04, -4.48], stone);
  g.add(new THREE.CylinderGeometry(0.28, 0.25, 0.78, 14).translate(-5.18, 0.46, -4.48), pineDark);
  for (const hy of [0.22, 0.48, 0.74] as const) {
    g.add(new THREE.CylinderGeometry(0.292, 0.292, 0.036, 14).translate(-5.18, hy, -4.48), iron);
  }
  g.add(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 14).translate(-5.18, 0.83, -4.48), '#2c5364');

  // Leaning spoked wooden farm wagon wheel & harvest crates beside -X barn wall ([-5.02, 0, -0.35])
  const wheelX = -5.06;
  const wheelZ = -0.35;
  g.add(
    new THREE.TorusGeometry(0.56, 0.055, 8, 18)
      .rotateY(Math.PI / 2)
      .rotateZ(-0.14)
      .translate(wheelX, 0.58, wheelZ),
    oakDark
  );
  g.add(
    new THREE.CylinderGeometry(0.1, 0.1, 0.16, 10)
      .rotateZ(Math.PI / 2)
      .translate(wheelX, 0.58, wheelZ),
    iron
  );
  for (let sp = 0; sp < 4; sp += 1) {
    const a = (sp * Math.PI) / 4;
    g.beam(
      [wheelX, 0.58 - Math.sin(a) * 0.52, wheelZ - Math.cos(a) * 0.52],
      [wheelX, 0.58 + Math.sin(a) * 0.52, wheelZ + Math.cos(a) * 0.52],
      0.035,
      pine
    );
  }
  g.box([0.64, 0.42, 0.54], [-5.28, 0.21, -2.65], pine);
  g.box([0.52, 0.34, 0.46], [-5.26, 0.59, -2.65], pineDark);

  // Rear (-Z) gable wall (rearZ = -4.96): upper white-trimmed hay-loft double doors cleanly above the
  // horizontal trim band & pulley beam, lower timber Dutch service door, gooseneck dusk lantern,
  // stacked golden straw bales & wooden wheelbarrow.
  const rearZ = -4.96;
  // Upper hay-loft double doors (y = 4.24..5.56, x = -0.92..+0.92) seated cleanly above horizontal trim
  g.box([1.96, 1.4, 0.08], [0, 4.92, rearZ], barnWeatheredWhite);
  g.box([1.76, 1.22, 0.095], [0, 4.92, rearZ - 0.01], '#7c1a16');
  g.box([0.065, 1.24, 0.11], [0, 4.92, rearZ - 0.02], barnWeatheredWhite);
  for (const dx of [-0.44, 0.44] as const) {
    g.beam(
      [dx - 0.38, 4.35, rearZ - 0.05],
      [dx + 0.38, 5.49, rearZ - 0.05],
      0.058,
      barnWeatheredWhite
    );
    g.beam(
      [dx - 0.38, 5.49, rearZ - 0.05],
      [dx + 0.38, 4.35, rearZ - 0.05],
      0.058,
      barnWeatheredWhite
    );
    for (const hy of [4.5, 5.34] as const) {
      g.box([0.3, 0.055, 0.04], [dx + (dx < 0 ? -0.24 : 0.24), hy, rearZ - 0.06], iron);
    }
  }
  // Lower rear Dutch service door (y = 0..2.32, x = -0.85..+0.85) with dressed stone threshold
  g.box([2.06, 0.12, 0.72], [0, 0.06, rearZ - 0.34], stone);
  g.box([1.84, 2.38, 0.08], [0, 1.25, rearZ], barnWeatheredWhite);
  g.box([1.62, 2.2, 0.095], [0, 1.24, rearZ - 0.01], pineDark);
  g.box([1.66, 0.07, 0.11], [0, 1.18, rearZ - 0.02], barnWeatheredWhite);
  g.beam([-0.74, 0.24, rearZ - 0.05], [0.74, 1.12, rearZ - 0.05], 0.06, pine);
  g.beam([-0.74, 1.28, rearZ - 0.05], [0.74, 2.22, rearZ - 0.05], 0.06, pine);
  g.box([0.14, 0.06, 0.06], [0.58, 1.08, rearZ - 0.08], iron);

  // Forged wrought-iron gooseneck barn yard lantern above the rear Dutch door ([0, 2.86, rearZ - 0.36])
  g.add(
    new THREE.CylinderGeometry(0.08, 0.08, 0.04, 10)
      .rotateX(Math.PI / 2)
      .translate(0, 2.86, rearZ - 0.02),
    iron
  );
  g.beam([0, 2.86, rearZ - 0.02], [0, 2.98, rearZ - 0.38], 0.034, iron);
  g.beam([0, 2.98, rearZ - 0.38], [0, 2.82, rearZ - 0.44], 0.034, iron);
  g.add(new THREE.CylinderGeometry(0.07, 0.22, 0.14, 12).translate(0, 2.74, rearZ - 0.44), iron);

  // Stacked golden rectangular straw bales & wooden wheelbarrow beside rear-east corner ([+2.85, 0, -5.68])
  // ART finFields: the boxes and their bands go when finFields is on for good.
  if (layBale([2.75, 0.28, -5.56], [1.22, 0.56, 0.72], 0.02)) {
    layBale([4.02, 0.28, -5.6], [1.22, 0.56, 0.72], -0.05);
    layBale([3.35, 0.83, -5.54], [1.18, 0.54, 0.68], 0.07);
  } else {
    g.box([1.22, 0.56, 0.72], [2.75, 0.28, -5.56], strawGold);
    g.box([1.22, 0.56, 0.72], [3.98, 0.28, -5.56], '#be9444');
    g.box([1.18, 0.54, 0.68], [3.35, 0.83, -5.54], strawGold);
    // Subtle compressed straw-flake horizontal banding so rectangular bales read textured alongside round bales
    for (const [bx, by, bz, bw, bd] of [
      [2.75, 0.28, -5.56, 1.23, 0.73],
      [3.98, 0.28, -5.56, 1.23, 0.73],
      [3.35, 0.83, -5.54, 1.19, 0.69],
    ] as const) {
      g.box([bw, 0.04, bd], [bx, by - 0.12, bz], strawShade);
      g.box([bw, 0.035, bd], [bx, by + 0.11, bz], strawShade);
    }
    for (const bx of [2.42, 3.08, 3.65, 4.3] as const) {
      g.box([0.03, 0.58, 0.74], [bx, 0.28, -5.56], leatherDark);
    }
    for (const bx of [3.02, 3.68] as const) {
      g.box([0.03, 0.56, 0.7], [bx, 0.83, -5.54], leatherDark);
    }
  }
  // Wooden farm wheelbarrow with red spoked wheel cleanly clear of rear Dutch door threshold ([-2.75, 0, -5.85])
  const wbx = -2.75;
  const wbz = -5.85;
  g.box([0.74, 0.36, 0.96], [wbx, 0.46, wbz], pine);
  if (!layBale([wbx, 0.66, wbz], [0.68, 0.24, 0.88], 0, false))
    g.box([0.66, 0.16, 0.86], [wbx, 0.64, wbz], strawGold);
  for (const dx of [-0.28, 0.28] as const) {
    g.beam([wbx + dx, 0.34, wbz - 0.5], [wbx + dx, 0.42, wbz + 0.86], 0.045, oakDark);
    g.box([0.05, 0.34, 0.05], [wbx + dx, 0.17, wbz + 0.32], oakDark);
  }
  // ART endFarm: the solid red disc goes when endFarm is on for good.
  if (artOn('endFarm')) barrowWheel(g, [wbx, 0.24, wbz - 0.62]);
  else
    g.add(
      new THREE.CylinderGeometry(0.24, 0.24, 0.07, 14)
        .rotateZ(Math.PI / 2)
        .translate(wbx, 0.24, wbz - 0.62),
      '#b52d24'
    );

  // 9. Barn Front (+Z) Gambrel Hay-Fork Hoist Beam & Pulley, +X Window Geranium Flowerboxes,
  // Front-Left Vintage Two-Wheeled Hay-Cart & Forged Barnyard Dusk Lantern Post:
  // 9a. Projecting oak hay-fork trolley beam, iron knee-brace, cast-iron pulley wheel, hanging
  // hemp hoist rope with double-tine hay hook, and golden hay sheaves on the open hayloft sill.
  g.box([0.18, 0.22, 1.48], [0, 6.72, 4.98], oakDark);
  g.beam([0, 6.18, 4.38], [0, 6.66, 5.44], 0.055, iron);
  // Cast-iron pulley yoke & wheel at [0, 6.46, 5.42]
  g.box([0.1, 0.22, 0.14], [0, 6.54, 5.42], iron);
  g.add(
    new THREE.TorusGeometry(0.16, 0.035, 8, 16).rotateY(Math.PI / 2).translate(0, 6.42, 5.42),
    iron
  );
  // Taut hemp hoist rope & forged double-tine hay grapple hook clear of barn gooseneck lamp
  g.add(new THREE.CylinderGeometry(0.02, 0.02, 1.72, 6).translate(0, 5.56, 5.42), twine);
  g.box([0.12, 0.14, 0.06], [0, 4.66, 5.42], iron);
  g.beam([0, 4.64, 5.42], [-0.22, 4.44, 5.42], 0.03, iron);
  g.beam([0, 4.64, 5.42], [0.22, 4.44, 5.42], 0.03, iron);
  // Protruding golden straw sheaves tucked inside the open hayloft hatch sill (y = 4.35..4.52)
  for (const [hx, hz, hyaw] of [
    [-0.45, 4.38, 0.18],
    [0.05, 4.42, -0.1],
    [0.48, 4.36, 0.24],
  ] as const) {
    if (!layBale([hx, 4.46, hz], [0.52, 0.24, 0.34], hyaw, false))
      g.box([0.52, 0.24, 0.34], [hx, 4.46, hz], strawGold, hyaw);
  }

  // 9b. Rustic red-cedar & wrought-iron geranium window flowerboxes beneath both +X barn windows
  for (const wz of [-1.75, 1.95] as const) {
    g.box([0.24, 0.2, 0.98], [4.84, 1.76, wz], pineDark);
    g.box([0.28, 0.04, 1.04], [4.84, 1.87, wz], oakDark);
    g.box([0.18, 0.04, 0.9], [4.84, 1.86, wz], '#3e2d20');
    for (const cz of [-0.34, 0.34] as const) {
      g.beam([4.69, 1.54, wz + cz], [4.94, 1.68, wz + cz], 0.032, iron);
    }
    for (let f = -1; f <= 1; f += 1) {
      const fz = wz + f * 0.28;
      g.add(
        new THREE.DodecahedronGeometry(0.11, 0).scale(1.0, 0.85, 1.15).translate(4.86, 1.93, fz),
        f === 0 ? '#3f7339' : '#2d582e'
      );
      g.add(
        new THREE.DodecahedronGeometry(0.062, 0).translate(4.9, 2.0, fz),
        f === 0 ? '#e3a628' : '#c63b36'
      );
    }
  }

  // 9c. Vintage two-wheeled timber & iron-rimmed farm hay-cart parked on front-left cobble apron
  // ([-4.55, 0, +6.65], clear of barn doors x in [-2.8, +2.8], ladder [-3.45, 5.42], and fence z=9.7)
  const hcx = -4.55;
  const hcz = 6.65;
  const hcYaw = 0.28;
  const addCart = (geom: THREE.BufferGeometry, col: string) => {
    geom.rotateY(hcYaw);
    geom.translate(hcx, 0, hcz);
    g.add(geom, col);
  };
  // Twin iron-rimmed spoked oak cart wheels
  for (const wx of [-0.62, 0.62] as const) {
    addCart(
      new THREE.TorusGeometry(0.42, 0.04, 8, 16).rotateY(Math.PI / 2).translate(wx, 0.44, 0),
      iron
    );
    addCart(
      new THREE.CylinderGeometry(0.075, 0.075, 0.14, 10)
        .rotateZ(Math.PI / 2)
        .translate(wx, 0.44, 0),
      oakDark
    );
    for (let s = 0; s < 4; s += 1) {
      addCart(
        new THREE.BoxGeometry(0.03, 0.8, 0.04).rotateX((s * Math.PI) / 4).translate(wx, 0.44, 0),
        pine
      );
    }
  }
  // Axle, slatted bed, side raves & oak pulling shafts resting on ground chock
  addCart(
    new THREE.CylinderGeometry(0.042, 0.042, 1.32, 8).rotateZ(Math.PI / 2).translate(0, 0.44, 0),
    iron
  );
  addCart(new THREE.BoxGeometry(1.06, 0.07, 1.56).translate(0, 0.56, 0), pine);
  for (const sx of [-0.51, 0.51] as const) {
    addCart(new THREE.BoxGeometry(0.055, 0.34, 1.56).translate(sx, 0.76, 0), pineDark);
    addCart(
      new THREE.BoxGeometry(0.07, 0.07, 1.18).rotateX(0.24).translate(sx * 0.78, 0.38, 1.24),
      oakDark
    );
  }
  addCart(new THREE.BoxGeometry(1.06, 0.34, 0.055).translate(0, 0.76, -0.76), pineDark);
  // Loaded golden rectangular straw bales & tied burlap flour sack in cart bed
  const cartBale = [hcx - 0.26 * Math.sin(hcYaw), 0.8, hcz - 0.26 * Math.cos(hcYaw)] as const;
  if (!layBale(cartBale, [0.84, 0.42, 0.62], hcYaw)) {
    addCart(new THREE.BoxGeometry(0.84, 0.42, 0.62).translate(0, 0.8, -0.26), strawGold);
    addCart(new THREE.BoxGeometry(0.86, 0.04, 0.64).translate(0, 0.8, -0.26), twine);
  }
  addCart(
    new THREE.CylinderGeometry(0.24, 0.28, 0.56, 10).rotateX(0.32).translate(0.06, 0.86, 0.32),
    burlap
  );
  addCart(
    new THREE.CylinderGeometry(0.25, 0.25, 0.08, 10).rotateX(0.32).translate(0.06, 0.86, 0.32),
    sackBand
  );

  // 9d. Forged Timber-and-Iron Barnyard Dusk Lantern Post at front-right cobble corner ([+8.85, 0, +4.45])
  const blx = 8.85;
  const blz = 4.45;
  g.box([0.38, 0.14, 0.38], [blx, 0.07, blz], stone);
  g.add(new THREE.CylinderGeometry(0.075, 0.1, 2.22, 8).translate(blx, 1.25, blz), iron);
  g.box([0.32, 0.045, 0.32], [blx, 2.38, blz], iron);
  for (const px of [-0.13, 0.13] as const) {
    for (const pz of [-0.13, 0.13] as const) {
      g.box([0.026, 0.3, 0.026], [blx + px, 2.55, blz + pz], iron);
    }
  }
  g.add(new THREE.ConeGeometry(0.25, 0.18, 4).rotateY(Math.PI / 4).translate(blx, 2.8, blz), iron);

  // 10. Cow Paddock Roadside Verge, Meadow Margin & Farmhouse +X Paddock Elevation (06-farm-parkland-water.png):
  // 10a. Weathered oak roadside Milk-Churn Collection Stand with 3 galvanized dairy churns (`[+7.2, 0, +22.25]`)
  const msx = 7.2;
  const msz = 22.25;
  for (const dx of [-0.64, 0.64] as const) {
    for (const dz of [-0.36, 0.36] as const) {
      g.box([0.09, 0.62, 0.09], [msx + dx, 0.31, msz + dz], oakDark);
    }
    g.box([0.06, 0.06, 0.78], [msx + dx, 0.24, msz], pineDark);
  }
  g.box([1.48, 0.06, 0.06], [msx, 0.24, msz - 0.34], pineDark);
  g.box([1.48, 0.06, 0.06], [msx, 0.24, msz + 0.34], pineDark);
  for (const dz of [-0.32, -0.11, 0.11, 0.32] as const) {
    g.box([1.54, 0.055, 0.19], [msx, 0.64, msz + dz], pine);
  }
  // Wooden farmer's step crate in front of the milk stand
  g.box([0.62, 0.28, 0.42], [msx - 0.38, 0.14, msz - 0.62], pineDark);
  // Three staggered galvanized vintage dairy milk churns standing atop the timber milk platform
  for (const [ox, oz, sc] of [
    [-0.42, -0.08, 1.0],
    [0.02, 0.06, 0.94],
    [0.44, -0.05, 0.98],
  ] as const) {
    const cx3 = msx + ox;
    const cz3 = msz + oz;
    const baseY = 0.67;
    g.add(
      new THREE.CylinderGeometry(0.155 * sc, 0.17 * sc, 0.44 * sc, 14).translate(
        cx3,
        baseY + 0.22 * sc,
        cz3
      ),
      galv
    );
    g.add(
      new THREE.CylinderGeometry(0.1 * sc, 0.155 * sc, 0.13 * sc, 14).translate(
        cx3,
        baseY + 0.505 * sc,
        cz3
      ),
      galvShade
    );
    g.add(
      new THREE.CylinderGeometry(0.105 * sc, 0.1 * sc, 0.095 * sc, 14).translate(
        cx3,
        baseY + 0.615 * sc,
        cz3
      ),
      galv
    );
    g.add(
      new THREE.CylinderGeometry(0.12 * sc, 0.115 * sc, 0.05 * sc, 14).translate(
        cx3,
        baseY + 0.685 * sc,
        cz3
      ),
      galvShade
    );
  }

  // 10b. Heritage Oak & Dark-Green Enamel Pasture Signboard on roadside verge (`[+10.4, 0, +22.25]`, angled toward road)
  const psx = 10.4;
  const psz = 22.25;
  const signGreen = '#244736';
  const sYaw = 0.28;
  const cS = Math.cos(sYaw);
  const sS = Math.sin(sYaw);
  const sPt = (lx: number, ly: number, lz: number): [number, number, number] => [
    psx + lx * cS + lz * sS,
    ly,
    psz - lx * sS + lz * cS,
  ];
  for (const dx of [-0.58, 0.58] as const) {
    g.box([0.1, 1.48, 0.1], sPt(dx, 0.74, 0), oakDark, sYaw);
  }
  g.box([1.38, 0.58, 0.07], sPt(0, 1.12, 0), oakDark, sYaw);
  g.box([1.24, 0.45, 0.09], sPt(0, 1.12, 0), signGreen, sYaw);
  g.box([1.54, 0.08, 0.34], sPt(0, 1.5, 0), roofTerracotta, sYaw);

  // 10c. Forged Countryside Dusk Lantern Post anchoring the south-east paddock verge (`[+12.75, 0, +21.75]`)
  const plx = 12.75;
  const plz = 21.75;
  g.box([0.38, 0.14, 0.38], [plx, 0.07, plz], stone);
  g.add(new THREE.CylinderGeometry(0.075, 0.1, 2.22, 8).translate(plx, 1.25, plz), iron);
  g.box([0.32, 0.045, 0.32], [plx, 2.38, plz], iron);
  for (const px of [-0.13, 0.13] as const) {
    for (const pz of [-0.13, 0.13] as const) {
      g.box([0.026, 0.3, 0.026], [plx + px, 2.55, plz + pz], iron);
    }
  }
  g.add(new THREE.ConeGeometry(0.25, 0.18, 4).rotateY(Math.PI / 4).translate(plx, 2.8, plz), iron);

  // 10d. Wildflower meadow margin clumps (field stones, staggered foliage, buttercups, daisies & clover)
  // tucked strictly along outer paddock fence line (`z = 21.55`) & far inner corner (`[-4.35, 20.15]`,
  // strictly outside COW_WANDER_BOUNDS `minX = -3.8, maxZ = 19.4`).
  const buttercup = '#e3b82b';
  const clover = '#8e6eb4';
  const daisy = '#f2efe6';
  const meadowSpots: readonly [number, number, number][] = [
    [-2.4, 21.58, 1.0],
    [1.6, 21.62, 0.92],
    [5.4, 21.56, 1.05],
    [10.0, 21.6, 0.88],
    [14.8, 21.52, 0.95],
    [15.48, 18.4, 0.92],
    [15.52, 13.6, 0.98],
    [-4.3, 20.32, 0.9],
    [-0.8, 20.52, 0.85],
  ];
  // ART E3: the faceted stone and the big blooms go when E3 is on for good. (Under 0.034 a ball
  // is the eye of a flower to `plantMarks.ts`, and draws none.)
  const bloomSize = artOn('E3') ? 0.042 : 0.052;
  meadowSpots.forEach(([fx, fz, sc], mi) => {
    if (artOn('E3'))
      g.parts.push(layStone([fx, 0.05, fz], [0.23 * sc, 0.12, 0.17 * sc], stone, mi * 1.3));
    else
      g.add(
        new THREE.DodecahedronGeometry(0.22 * sc, 0).scale(1.25, 0.62, 1.0).translate(fx, 0.1, fz),
        stone
      );
    for (const [ox, oz, rad, col] of [
      [-0.24, 0.1, 0.16, vineDark],
      [0.06, -0.08, 0.19, vineMid],
      [0.28, 0.12, 0.15, vineDark],
    ] as const) {
      g.add(
        new THREE.DodecahedronGeometry(rad * sc, 0)
          .scale(1.15, 0.78, 1.05)
          .translate(fx + ox, 0.17 * sc, fz + oz),
        col
      );
      const bCol =
        (mi + (ox > 0 ? 1 : 0)) % 3 === 0
          ? buttercup
          : (mi + (ox > 0 ? 1 : 0)) % 3 === 1
            ? clover
            : daisy;
      g.add(
        new THREE.DodecahedronGeometry(bloomSize * sc, 0).translate(
          fx + ox * 0.9,
          0.32 * sc,
          fz + oz * 0.9
        ),
        bCol
      );
    }
  });

  // Cattle scratching / rubbing post wrapped in coarse sisal rope in far SW paddock corner (`[-4.35, 0, 20.15]`,
  // strictly outside COW_WANDER_BOUNDS `minX = -3.8, maxZ = 19.4`)
  g.add(new THREE.CylinderGeometry(0.11, 0.13, 1.38, 10).translate(-4.35, 0.69, 20.15), oakDark);
  for (let r = 0; r < 6; r += 1) {
    g.add(
      new THREE.TorusGeometry(0.125, 0.022, 6, 12)
        .rotateX(Math.PI / 2)
        .translate(-4.35, 0.56 + r * 0.11, 20.15),
      twine
    );
  }

  // 10e. Farmhouse `+X` Paddock-Facing Wall Craft (`farmX = -6.28`, visible across the cow paddock):
  // chamfered terracotta-and-oak side-door rain canopy centered over brown door (`z = 11.78`), limestone doorstep
  // with coir mat & muddy green wellington boots, forged wall coach lantern (`z = 11.02`), and sage-green
  // cottage geranium window flowerbox flush under the green-shuttered window (`z = 12.88`).
  // The model's wall is at x -7.70 and its door at z 11.51: the craft hung 1.4 m in front (ART F8).
  const tidyFront = artOn('F8');
  const [fdx, fdz, lanternZ, boxY, boxZ] = tidyFront
    ? [-7.7, 11.51, 10.4, 0.8, 13.15]
    : [-6.28, 11.78, 11.02, 0.96, 12.88];
  if (tidyFront) {
    // A small porch over the door: two oak posts on stone pads, a tiled gable, open sides.
    const [out, eaves, ridge] = [0.98, 2.2, 2.72];
    for (const side of [-1, 1] as const) {
      const pz = fdz + side * 0.62;
      g.box([0.2, 0.1, 0.2], [fdx + out - 0.09, 0.05, pz], stone);
      g.box([0.1, 2.02, 0.1], [fdx + out - 0.09, 1.11, pz], oakDark);
      g.box([out, 0.1, 0.1], [fdx + out / 2, eaves - 0.05, pz], oakDark);
      g.beam([fdx + out - 0.09, 1.72, pz], [fdx + out - 0.42, eaves - 0.08, pz], 0.06, oakDark);
      g.beam(
        [fdx + out - 0.09, 1.78, pz],
        [fdx + out - 0.09, eaves - 0.06, pz - side * 0.34],
        0.06,
        oakDark
      );
      // Tiles in five lapped courses up each slope.
      const run = 0.8;
      const slope = Math.atan2(ridge - eaves, run - 0.03);
      for (let course = 0; course < 5; course += 1) {
        const at = (course + 0.5) / 5;
        g.add(
          new THREE.BoxGeometry(out + 0.12, 0.035, 0.24)
            .rotateX(side * (slope - 0.09))
            .translate(
              fdx + (out + 0.12) / 2,
              eaves + 0.05 + at * (ridge - eaves),
              fdz + side * run * (1 - at)
            ),
          course % 2 === 0 ? roofTerracotta : '#9c4a30'
        );
      }
      g.beam(
        [fdx + out + 0.07, eaves + 0.01, fdz + side * run],
        [fdx + out + 0.07, ridge + 0.02, fdz],
        0.075,
        oakDark
      );
    }
    g.box([0.1, 0.1, 1.34], [fdx + out - 0.09, eaves - 0.05, fdz], oakDark);
    g.box([0.07, 0.42, 0.08], [fdx + out - 0.09, eaves + 0.2, fdz], oakDark);
    g.box([out + 0.16, 0.06, 0.13], [fdx + (out + 0.16) / 2, ridge + 0.05, fdz], roofTerracotta);
  } else {
    // ART F8: goes when F8 is on for good.
    for (const dz of [-0.52, 0.52] as const) {
      g.box([0.62, 0.07, 0.07], [fdx + 0.28, 2.24, fdz + dz], oakDark);
      g.beam([fdx, 1.84, fdz + dz], [fdx + 0.52, 2.24, fdz + dz], 0.052, oakDark);
    }
    g.add(
      new THREE.BoxGeometry(0.72, 0.06, 1.32).rotateZ(-0.34).translate(fdx + 0.32, 2.38, fdz),
      roofTerracotta
    );
  }
  // Limestone doorstep slab, woven coir doormat & pair of dark-green muddy wellies beside door cheek
  const matOut = tidyFront ? 0.78 : 0.34;
  if (tidyFront) g.box([1.24, 0.08, 1.52], [fdx + 0.62, 0.04, fdz], stone);
  // ART F8: goes when F8 is on for good.
  else g.box([0.7, 0.08, 1.2], [fdx + 0.32, 0.04, fdz], stone);
  g.box([0.46, 0.024, 0.72], [fdx + matOut, 0.09, fdz], '#9c7848');
  const [bootOut, bootUp] = tidyFront ? [0.12, 0.05] : [0, 0];
  for (const wz3 of [fdz - 0.54, fdz - 0.68] as const) {
    g.add(
      new THREE.CylinderGeometry(0.052, 0.056, 0.34, 8).translate(
        fdx + 0.24 + bootOut,
        0.21 + bootUp,
        wz3
      ),
      '#2b4d32'
    );
    g.box([0.16, 0.06, 0.09], [fdx + 0.28 + bootOut, 0.07 + bootUp, wz3], '#2b4d32');
  }
  // Forged wrought-iron wall coach lantern beside the `+X` farmhouse door (`[-6.16, 2.08, 11.02]`)
  const lanternUp = tidyFront ? 0.12 : 0;
  g.box([0.05, 0.2, 0.07], [fdx + 0.03, 2.16 + lanternUp, lanternZ], iron);
  g.beam(
    [fdx + 0.03, 2.16 + lanternUp, lanternZ],
    [fdx + 0.24, 2.22 + lanternUp, lanternZ],
    0.032,
    iron
  );
  g.add(
    new THREE.ConeGeometry(0.13, 0.1, 4)
      .rotateY(Math.PI / 4)
      .translate(fdx + 0.24, 2.24 + lanternUp, lanternZ),
    iron
  );
  g.box([0.14, 0.028, 0.14], [fdx + 0.24, 1.98 + lanternUp, lanternZ], iron);
  // A rose where the shutter without a window used to hang, on three wires from a stone trough.
  if (tidyFront) {
    const rz = 10.4;
    g.box([0.3, 0.26, 0.72], [fdx + 0.2, 0.13, rz], stone);
    g.box([0.22, 0.03, 0.62], [fdx + 0.2, 0.265, rz], soilDark);
    for (const y of [0.75, 1.2, 1.65]) g.box([0.015, 0.015, 0.8], [fdx + 0.03, y, rz], iron);
    climbingRose(g, {
      foot: [fdx + 0.03, 0.26, rz],
      yaw: Math.PI / 2,
      width: 0.94,
      height: 1.68,
      leaves: 190,
      seed: 4,
      greens: [vineDark, vineMid, vineBright],
      blooms: [roseRed, roseBlush],
      wood: oakDark,
    });
  }
  // Sage-green cottage window flowerbox under the green-shuttered `+X` window (`z = 12.88`)
  g.box([0.24, 0.16, 1.12], [fdx + 0.12, boxY, boxZ], '#4b6c4a');
  g.box([0.16, 0.04, 1.02], [fdx + 0.12, boxY + 0.08, boxZ], soilDark);
  for (let i = 0; i < 4; i += 1) {
    const fz2 = boxZ - 0.38 + i * 0.25;
    g.add(
      new THREE.DodecahedronGeometry(0.105, 0)
        .scale(0.9, 0.78, 1.12)
        .translate(fdx + 0.14, boxY + 0.15, fz2),
      i % 2 === 0 ? vineDark : vineMid
    );
    g.add(
      new THREE.DodecahedronGeometry(0.048, 0).translate(fdx + 0.18, boxY + 0.23, fz2),
      i % 2 === 0 ? roseRed : buttercup
    );
  }

  // 11. Wave BZ Windmill Forecourt & Chicken-Yard Craft (`06-farm-parkland-water.png`, strictly clear of
  // windmill sail sweep, chicken coop ramp `[12, -5]`, and hen wander space):
  // 11a. Vintage cast-iron miller's grain-sack platform scale, dressed flagstone apron & stacked burlap flour sacks (`[19.2, 0, -14.2]`)
  const scX = 19.25;
  const scZ = -14.2;
  g.box([1.85, 0.04, 1.55], [scX, 0.02, scZ], troughStoneDark, 0.2);
  // Cast-iron sack platform weigh scale with vertical steel pillar & brass balance beam
  g.box([0.62, 0.12, 0.68], [scX - 0.32, 0.08, scZ + 0.12], iron, 0.2);
  g.box([0.52, 0.04, 0.56], [scX - 0.32, 0.15, scZ + 0.12], pine, 0.2);
  g.box([0.07, 1.02, 0.07], [scX - 0.52, 0.62, scZ + 0.06], iron, 0.2);
  g.box([0.48, 0.045, 0.06], [scX - 0.32, 1.12, scZ + 0.08], wmBrass, 0.2);
  // Flour sack resting squarely on scale platform + twin plump tied sacks beside it
  g.add(
    tiedSack(0.24, 0.7)
      .rotateY(0.3)
      .translate(scX - 0.26, 0.17, scZ + 0.14),
    burlap
  );
  g.add(
    tiedSack(0.25, 0.76)
      .rotateZ(-0.05)
      .translate(scX + 0.32, 0.03, scZ - 0.16),
    burlap
  );
  g.add(
    // Laid down, slumped to two thirds of its width.
    tiedSack(0.24, 0.74)
      .rotateZ(-Math.PI / 2)
      .scale(1, 0.62, 1)
      .rotateY(0.45)
      .translate(scX + 0.02, 0.185, scZ + 0.44),
    '#ccb07c'
  );
  // 11b. Rustic oak & emerald enamel "FRESH EGGS" chicken-yard signboard, lidded poultry-grain chest,
  // galvanized feed bucket & golden straw bale along foreground coop verge (`[18.2, 0, -9.8]`)
  const esX = 18.25;
  const esZ = -9.85;
  const esYaw = -0.58;
  const cosE = Math.cos(esYaw);
  const sinE = Math.sin(esYaw);
  const esPt = (lx: number, ly: number, lz: number): [number, number, number] => [
    esX + lx * cosE + lz * sinE,
    ly,
    esZ - lx * sinE + lz * cosE,
  ];
  for (const lx of [-0.46, 0.46] as const) {
    g.box([0.085, 1.56, 0.085], esPt(lx, 0.78, 0), oakDark, esYaw);
  }
  g.box([1.14, 0.075, 0.34], esPt(0, 1.58, 0), roofTerracotta, esYaw);
  g.box([0.96, 0.52, 0.06], esPt(0, 1.24, 0), '#1f4b3a', esYaw);
  g.box([0.84, 0.4, 0.072], esPt(0, 1.24, 0), '#f2ebd8', esYaw);
  // Lidded oak poultry-grain chest, galvanized corn scoop bucket & golden straw bale beside signboard
  g.box([0.84, 0.56, 0.56], [19.35, 0.28, -9.25], pine, 0.38);
  g.box([0.9, 0.065, 0.62], [19.35, 0.58, -9.25], pineDark, 0.38);
  g.add(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 12).translate(18.62, 0.15, -8.92), galv);
  g.add(
    new THREE.CylinderGeometry(0.145, 0.145, 0.03, 12).translate(18.62, 0.28, -8.92),
    strawGold
  );
  addStrawBale(19.95, 0.21, -10.15, 0.42, strawGold);
  // 11c. Two rustic dry-stone & country wildflower/lavender border clumps framing windmill & coop verge
  const lavenderWm = '#7d62a8';
  for (const [bx, bz, seed] of [
    [20.8, -15.65, 1],
    [17.4, -11.55, 4],
  ] as const) {
    for (let s = 0; s < 4; s += 1) {
      const ang = (s / 4) * Math.PI * 2 + seed * 0.5;
      g.add(
        new THREE.DodecahedronGeometry(0.24 + (s % 2) * 0.06, 0)
          .scale(1.25, 0.6, 1.05)
          .translate(bx + Math.cos(ang) * 0.42, 0.11, bz + Math.sin(ang) * 0.36),
        s % 2 === 0 ? troughStoneDark : troughStoneLight
      );
    }
    for (let k = 0; k < 5; k += 1) {
      const ang = (k / 5) * Math.PI * 2 + seed * 0.7;
      const rad = k === 0 ? 0.0 : 0.36;
      const lx = bx + Math.cos(ang) * rad;
      const lz = bz + Math.sin(ang) * rad;
      g.add(
        new THREE.DodecahedronGeometry(0.2 + (k % 2) * 0.04, 0)
          .scale(1.18, 0.76, 1.08)
          .rotateY(ang)
          .translate(lx, 0.25 + (k % 2) * 0.05, lz),
        k % 2 === 0 ? vineDark : vineMid
      );
      if (k % 2 === 0) {
        g.add(new THREE.ConeGeometry(0.04, 0.28, 5).translate(lx, 0.46, lz), lavenderWm);
      } else {
        g.add(
          new THREE.DodecahedronGeometry(0.06, 0).translate(lx, 0.42, lz),
          k === 1 ? buttercup : roseRed
        );
      }
    }
  }
  // 11d. Second symmetrical country cast-iron dusk lantern post beside Chicken-Yard entrance (`[17.85, 0, -7.85]`)
  const clx2 = 17.85;
  const clz2 = -7.85;
  g.box([0.46, 0.1, 0.46], [clx2, 0.05, clz2], wmMossA);
  g.add(new THREE.CylinderGeometry(0.125, 0.165, 0.2, 8).translate(clx2, 0.2, clz2), iron);
  g.add(new THREE.CylinderGeometry(0.054, 0.076, 2.08, 8).translate(clx2, 1.32, clz2), iron);
  g.box([0.3, 0.045, 0.3], [clx2, 2.38, clz2], iron);
  for (const dx of [-0.12, 0.12] as const) {
    for (const dz of [-0.12, 0.12] as const) {
      g.box([0.022, 0.3, 0.022], [clx2 + dx, 2.55, clz2 + dz], iron);
    }
  }
  g.box([0.34, 0.045, 0.34], [clx2, 2.72, clz2], iron);
  g.add(
    new THREE.ConeGeometry(0.22, 0.18, 4).rotateY(Math.PI / 4).translate(clx2, 2.82, clz2),
    iron
  );
  g.add(new THREE.SphereGeometry(0.038, 8, 6).translate(clx2, 2.94, clz2), wmBrass);

  // 12. Wave CF Farm Barnyard & Windmill Foreground Meadow Craft (`localX in [20.5, 25.0], localZ in [-12.0, -2.2]`,
  // strictly clear of `CHICKEN_WANDER_BOUNDS` `maxX = 18.5`, sheep `x <= 9`, coop `[12, -5]`, windmill `[15, -15]`,
  // and buffer-pinned `FARM_REALM_GEOMETRY`):
  const oakWarm = '#755336';
  const troughWater = '#2e5868';
  if (SHOW_EXTENDED_FARM_WAYSIDES) {
    const pumpkinOrange = '#d46a22';
    const pumpkinRib = '#b85418';
    const pumpGreen = '#244738';

    // 12a. Vintage Spoked-Wheel Oak & Iron Farm Harvest Hand-Cart on mossy flagstone apron (`[22.35, 0, -7.35]`)
    const cfx = 22.35;
    const cfz = -7.35;
    const cfYaw = -0.36;
    const cosC = Math.cos(cfYaw);
    const sinC = Math.sin(cfYaw);
    const hcPt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cfx + lx * cosC + lz * sinC,
      ly,
      cfz - lx * sinC + lz * cosC,
    ];
    g.box([2.55, 0.045, 2.15], [cfx, 0.022, cfz], troughStoneDark, cfYaw);
    // Twin iron-rimmed 8-spoke wooden wheels (`rad = 0.46`) seated solidly on flagstone slab
    for (const wxSide of [-0.56, 0.56] as const) {
      const addCartWheel = (geom: THREE.BufferGeometry, col: string) => {
        geom.rotateY(Math.PI / 2);
        geom.translate(wxSide, 0.48, 0.05);
        geom.rotateY(cfYaw);
        geom.translate(cfx, 0, cfz);
        g.add(geom, col);
      };
      addCartWheel(new THREE.TorusGeometry(0.42, 0.034, 7, 18), oakWarm);
      addCartWheel(new THREE.TorusGeometry(0.455, 0.015, 6, 18), iron);
      addCartWheel(
        new THREE.CylinderGeometry(0.072, 0.072, 0.14, 10).rotateX(Math.PI / 2),
        oakDark
      );
      for (let sp = 0; sp < 8; sp += 1) {
        addCartWheel(
          new THREE.CylinderGeometry(0.018, 0.022, 0.37, 6)
            .translate(0, 0.2, 0)
            .rotateZ((sp * Math.PI) / 4),
          pine
        );
      }
    }
    // Iron axle, oak cart bed, slatted harvest side rails, forward draw-shafts & resting prop legs
    g.box([1.24, 0.06, 0.06], hcPt(0, 0.48, 0.05), iron, cfYaw);
    g.box([1.02, 0.065, 1.56], hcPt(0, 0.58, 0), oakDark, cfYaw);
    for (const sx of [-0.48, 0.48] as const) {
      for (const sz of [-0.68, 0, 0.68] as const) {
        g.box([0.055, 0.44, 0.055], hcPt(sx, 0.8, sz), oakDark, cfYaw);
      }
      for (const ry of [0.74, 0.94] as const) {
        g.box([0.042, 0.075, 1.56], hcPt(sx, ry, 0), oakWarm, cfYaw);
      }
      // Forward hand-pull shafts & grounded rear stabilizer legs
      g.beam(hcPt(sx * 0.78, 0.56, 0.76), hcPt(sx * 0.72, 0.42, 1.58), 0.036, oakWarm);
      g.box([0.055, 0.56, 0.055], hcPt(sx * 0.72, 0.3, -0.62), oakDark, cfYaw);
    }
    // Front & rear slat boards
    for (const sz of [-0.74, 0.74] as const) {
      g.box([0.96, 0.32, 0.045], hcPt(0, 0.76, sz), oakWarm, cfYaw);
    }
    // Cargo loaded in cart: golden straw bale, tied burlap grain sack & three ribbed harvest pumpkins
    g.box([0.78, 0.36, 0.56], hcPt(0, 0.8, -0.34), strawGold, cfYaw);
    for (const off of [-0.18, 0.18] as const) {
      g.box([0.032, 0.38, 0.58], hcPt(off, 0.8, -0.34), twine, cfYaw);
    }
    g.add(
      new THREE.DodecahedronGeometry(0.24, 1)
        .scale(1.15, 0.72, 0.95)
        .translate(...hcPt(-0.14, 0.76, 0.28)),
      burlap
    );
    for (const [px2, py2, pz2, pr] of [
      [0.24, 0.74, 0.32, 0.155],
      [0.08, 0.72, 0.54, 0.13],
      [0.22, 1.08, -0.26, 0.14],
    ] as const) {
      const pPos = hcPt(px2, py2, pz2);
      g.add(
        new THREE.DodecahedronGeometry(pr, 1)
          .scale(1.14, 0.82, 1.14)
          .translate(pPos[0], pPos[1], pPos[2]),
        pr > 0.145 ? pumpkinOrange : pumpkinRib
      );
      g.add(
        new THREE.CylinderGeometry(0.014, 0.022, 0.09, 6).translate(
          pPos[0],
          pPos[1] + pr * 0.95,
          pPos[2]
        ),
        vineDark
      );
    }

    // 12b. Weathered Limestone Livestock Watering Trough, Cast-Iron Heritage Hand Water Pump & Milk Churn (`[21.45, 0, -4.45]`)
    const wtx = 21.45;
    const wtz = -4.45;
    g.box([1.68, 0.04, 1.24], [wtx, 0.02, wtz], troughStoneLight, 0.16);
    // Carved limestone water trough filled with deep-blue reflective water
    g.box([1.14, 0.48, 0.62], [wtx - 0.18, 0.28, wtz], troughStoneDark, 0.16);
    g.box([1.2, 0.06, 0.68], [wtx - 0.18, 0.53, wtz], troughStoneLight, 0.16);
    g.box([0.96, 0.04, 0.44], [wtx - 0.18, 0.545, wtz], troughWater, 0.16);
    // Cast-iron Victorian village pitcher water pump mounted beside trough end (`[wtx + 0.56, 0, wtz - 0.1]`)
    const pmx = wtx + 0.56;
    const pmz = wtz - 0.1;
    g.box([0.36, 0.12, 0.36], [pmx, 0.08, pmz], troughStoneDark);
    g.add(new THREE.CylinderGeometry(0.075, 0.105, 0.76, 10).translate(pmx, 0.52, pmz), pumpGreen);
    g.add(new THREE.CylinderGeometry(0.115, 0.115, 0.24, 10).translate(pmx, 0.96, pmz), pumpGreen);
    g.add(new THREE.SphereGeometry(0.075, 10, 6).translate(pmx, 1.12, pmz), wmBrass);
    // Pump spout aimed cleanly over the trough basin & curved iron pump lever handle
    g.box([0.28, 0.055, 0.055], [pmx - 0.18, 0.88, pmz], iron);
    g.beam([pmx + 0.06, 0.98, pmz], [pmx + 0.42, 0.72, pmz], 0.028, iron);
    // Galvanized steel dairy milk churn seated on stone apron beside pump
    g.add(
      new THREE.CylinderGeometry(0.15, 0.165, 0.48, 12).translate(wtx + 0.52, 0.28, wtz + 0.38),
      galv
    );
    g.add(
      new THREE.CylinderGeometry(0.1, 0.15, 0.14, 12).translate(wtx + 0.52, 0.59, wtz + 0.38),
      galv
    );
    g.add(
      new THREE.CylinderGeometry(0.115, 0.115, 0.05, 12).translate(wtx + 0.52, 0.68, wtz + 0.38),
      iron
    );

    // 12c. Rustic Split-Rail Oak Farmyard Entrance Fence Corner & Ajar Five-Bar Gate (`x = 24.45, z in [-11.6, -5.8]`)
    for (const [fpx, fpz] of [
      [24.45, -5.8],
      [24.45, -8.7],
      [24.45, -11.6],
      [22.35, -11.6],
    ] as const) {
      g.box([0.13, 1.12, 0.13], [fpx, 0.56, fpz], oakDark);
    }
    for (const ry of [0.42, 0.86] as const) {
      g.box([0.055, 0.095, 5.88], [24.45, ry, -8.7], oakWarm);
      g.box([2.18, 0.095, 0.055], [23.4, ry, -11.6], oakWarm);
    }
    // Hospitably ajar oak five-bar farm gate hinged from `[24.45, -5.8]` angled slightly inward
    const gYaw = 0.42;
    const cosG = Math.cos(gYaw);
    const sinG = Math.sin(gYaw);
    const gPt = (lx: number, ly: number, lz: number): [number, number, number] => [
      24.45 + lx * cosG + lz * sinG,
      ly,
      -5.8 - lx * sinG + lz * cosG,
    ];
    for (const lx of [0.08, 1.85] as const) {
      g.box([0.09, 1.06, 0.08], gPt(lx, 0.58, 0), oakDark, gYaw);
    }
    for (const ry of [0.24, 0.44, 0.64, 0.84, 1.02] as const) {
      g.box([1.82, 0.065, 0.04], gPt(0.96, ry, 0), oakWarm, gYaw);
    }
    g.beam(gPt(0.12, 0.24, 0), gPt(1.82, 1.0, 0), 0.045, oakWarm);

    // 12d. Two lush mossy fieldstone & country wildflower/lavender meadow border beds framing foreground yard
    for (const [bx2, bz2, seed2] of [
      [23.35, -9.85, 2],
      [20.75, -2.55, 5],
    ] as const) {
      for (let s = 0; s < 5; s += 1) {
        const ang = (s / 5) * Math.PI * 2 + seed2 * 0.4;
        g.add(
          new THREE.DodecahedronGeometry(0.24 + (s % 2) * 0.05, 0)
            .scale(1.24, 0.58, 1.05)
            .translate(bx2 + Math.cos(ang) * 0.46, 0.1, bz2 + Math.sin(ang) * 0.38),
          s % 2 === 0 ? troughStoneDark : troughStoneLight
        );
      }
      for (let k = 0; k < 6; k += 1) {
        const ang = (k / 6) * Math.PI * 2 + seed2 * 0.6;
        const rad = k === 0 ? 0.0 : 0.38;
        const lx2 = bx2 + Math.cos(ang) * rad;
        const lz2 = bz2 + Math.sin(ang) * rad;
        g.add(
          new THREE.DodecahedronGeometry(0.21 + (k % 2) * 0.04, 0)
            .scale(1.16, 0.78, 1.06)
            .rotateY(ang)
            .translate(lx2, 0.24 + (k % 2) * 0.05, lz2),
          k % 2 === 0 ? vineDark : vineMid
        );
        if (k % 2 === 0) {
          g.add(new THREE.ConeGeometry(0.04, 0.3, 5).translate(lx2, 0.48, lz2), lavenderWm);
        } else {
          g.add(
            new THREE.DodecahedronGeometry(0.062, 0).translate(lx2, 0.44, lz2),
            k === 1 ? buttercup : k === 3 ? roseRed : daisy
          );
        }
      }
    }

    // 12e. Third Country Cast-Iron Dusk Lantern Post illuminating foreground harvest cart & water pump (`[21.85, 0, -3.45]`)
    const clx3 = 21.85;
    const clz3 = -3.45;
    g.box([0.46, 0.1, 0.46], [clx3, 0.05, clz3], wmMossA);
    g.add(new THREE.CylinderGeometry(0.125, 0.165, 0.2, 8).translate(clx3, 0.2, clz3), iron);
    g.add(new THREE.CylinderGeometry(0.054, 0.076, 2.08, 8).translate(clx3, 1.32, clz3), iron);
    g.box([0.3, 0.045, 0.3], [clx3, 2.38, clz3], iron);
    for (const dx of [-0.12, 0.12] as const) {
      for (const dz of [-0.12, 0.12] as const) {
        g.box([0.022, 0.3, 0.022], [clx3 + dx, 2.55, clz3 + dz], iron);
      }
    }
    g.box([0.34, 0.045, 0.34], [clx3, 2.72, clz3], iron);
    g.add(
      new THREE.ConeGeometry(0.22, 0.18, 4).rotateY(Math.PI / 4).translate(clx3, 2.82, clz3),
      iron
    );
    g.add(new THREE.SphereGeometry(0.038, 8, 6).translate(clx3, 2.94, clz3), wmBrass);
  }

  // 13. Farmhouse Front Yard / Kitchen Garden & Red Barn Yard English Farmyard Craft:
  // Strictly clear of FARM_REALM_PATHS, foreground oak trunk [-11.5, 0, 20.5], COW/PIG/CHICKEN
  // wander bounds, barn front double doors (x in [-2.8, +2.8], z = 5.0), sheep, horse & cart.
  const sageLeaf = '#5d7d57';
  const coldFrameGlass = '#9cb3ba';
  const skepDark = '#2d2219';

  // 13a. Farmhouse Walk Verge Dry-Stone Lavender & Cottage Herb Border (`[-16.92, 0, 13.7]`,
  // spans x in [-17.26, -16.58], z in [12.65, 14.75], 19 cm east of FARMHOUSE_NORTH_WALK)
  const addCottageBorder = (
    bx: number,
    bz: number,
    width: number,
    length: number,
    wallH: number,
    clumpCount: number,
    seed: number
  ) => {
    g.box([width, wallH, length], [bx, wallH / 2, bz], troughStoneDark);
    g.box([width + 0.06, 0.045, length + 0.06], [bx, wallH + 0.02, bz], troughStoneLight);
    g.box([width - 0.12, 0.07, length - 0.12], [bx, wallH + 0.04, bz], soilDark);
    // Subtle dressed masonry buttress quoins along the stone kerb for crisp shadow relief
    const jointCount = Math.max(2, Math.round(length / 0.52));
    for (let j = 0; j < jointCount; j += 1) {
      const jz = bz - length / 2 + ((j + 0.5) / jointCount) * length;
      g.box([width + 0.025, wallH * 0.72, 0.06], [bx, wallH * 0.42, jz], stoneGroove);
    }
    const baseY = wallH + 0.075;
    for (let i = 0; i < clumpCount; i += 1) {
      const frac = clumpCount === 1 ? 0.5 : i / (clumpCount - 1);
      const cz2 = bz - length * 0.41 + frac * (length * 0.82);
      const cx2 = bx + ((i + seed) % 2 === 0 ? -0.1 : 0.1) * (width / 0.68);
      const rad = 0.145 + ((i + seed) % 3) * 0.022;
      const yaw = (i + seed) * 0.92;
      g.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(1.14, 0.78 + ((i + seed) % 2) * 0.12, 1.18)
          .rotateY(yaw)
          .translate(cx2, baseY + 0.08 + ((i + seed) % 2) * 0.04, cz2),
        (i + seed) % 4 === 0
          ? vineDark
          : (i + seed) % 4 === 1
            ? vineMid
            : (i + seed) % 4 === 2
              ? sageLeaf
              : vineBright
      );
      g.add(
        new THREE.ConeGeometry(0.034, 0.27 + ((i + seed) % 3) * 0.035, 5).translate(
          cx2 + ((i + seed) % 2 === 0 ? 0.03 : -0.03),
          baseY + 0.28 + ((i + seed) % 2) * 0.04,
          cz2 + ((i + seed) % 3 === 0 ? 0.04 : -0.04)
        ),
        (i + seed) % 2 === 0 ? troughLavender : troughLavenderLight
      );
      if (i % 3 !== 1) {
        g.add(
          new THREE.DodecahedronGeometry(0.05, 0).translate(
            cx2 - ((i + seed) % 2 === 0 ? 0.05 : -0.05),
            baseY + 0.21 + ((i + seed) % 2) * 0.03,
            cz2 + 0.04
          ),
          (i + seed) % 3 === 0 ? buttercup : (i + seed) % 3 === 1 ? roseRed : daisy
        );
      }
    }
  };
  addCottageBorder(-16.92, 13.7, 0.68, 2.1, 0.22, 9, 1);
  // Companion low stone-backed lavender & rosemary border tucked behind the garden bench (`[-16.75, 0, 10.45]`)
  addCottageBorder(-16.75, 10.45, 0.58, 1.4, 0.18, 6, 4);

  // 13b. Farmhouse Kitchen-Garden Glazed Timber Cold-Frame Propagator (`[-10.45, 0, 18.25]`,
  // 2.48 m clear of foreground oak tree [-11.5, 20.5], 1.81 m clear of log store, 2.25 m clear of wheelbarrow)
  const cfx2 = -10.45;
  const cfz2 = 18.25;
  const cfYaw2 = 0.16;
  const cosF = Math.cos(cfYaw2);
  const sinF = Math.sin(cfYaw2);
  const cfPt = (lx: number, ly: number, lz: number): [number, number, number] => [
    cfx2 + lx * cosF + lz * sinF,
    ly,
    cfz2 - lx * sinF + lz * cosF,
  ];
  // Weathered limestone ground curb seated flush at y = 0
  g.box([1.56, 0.05, 1.08], [cfx2, 0.025, cfz2], troughStoneDark, cfYaw2);
  // Weathered oak boarded cold-frame box (taller rear wall at local -Z, lower sunlit front at local +Z)
  g.box([1.44, 0.54, 0.06], cfPt(0, 0.32, -0.44), oakDark, cfYaw2);
  g.box([1.44, 0.3, 0.06], cfPt(0, 0.2, 0.44), oakDark, cfYaw2);
  for (const sx2 of [-0.69, 0.69] as const) {
    g.box([0.06, 0.38, 0.92], cfPt(sx2, 0.24, 0), oakWarm, cfYaw2);
    g.box([0.075, 0.54, 0.075], cfPt(sx2, 0.32, -0.44), oakDark, cfYaw2);
    g.box([0.075, 0.32, 0.075], cfPt(sx2, 0.21, 0.44), oakDark, cfYaw2);
    // Forged iron corner straps
    g.box([0.085, 0.05, 0.085], cfPt(sx2, 0.32, 0.44), iron, cfYaw2);
  }
  // Rich dark compost soil bed inside the cold-frame with young faceted seedlings & clay seedling pots
  g.box([1.3, 0.18, 0.8], cfPt(0, 0.14, 0), soilDark, cfYaw2);
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const sp = cfPt(-0.46 + col * 0.31, 0.27, -0.18 + row * 0.36);
      g.add(
        new THREE.DodecahedronGeometry(0.068, 0)
          .scale(1.15, 0.85, 1.1)
          .rotateY((row * 4 + col) * 0.8)
          .translate(sp[0], sp[1], sp[2]),
        (row + col) % 2 === 0 ? vineMid : vineBright
      );
    }
  }
  for (const [ptx, ptz] of [
    [-0.5, 0.22],
    [-0.28, 0.26],
    [0.48, -0.2],
  ] as const) {
    const pp = cfPt(ptx, 0.28, ptz);
    g.add(new THREE.CylinderGeometry(0.068, 0.05, 0.11, 8).translate(pp[0], pp[1], pp[2]), clayPot);
  }
  // Hinged glazed timber sash lid propped slightly ajar on a notched oak prop stick
  const addColdFrameSash = (geom: THREE.BufferGeometry, col: string) => {
    geom.rotateX(0.14);
    geom.translate(0, 0.545, 0.02);
    geom.rotateY(cfYaw2);
    geom.translate(cfx2, 0, cfz2);
    g.add(geom, col);
  };
  addColdFrameSash(new THREE.BoxGeometry(1.48, 0.045, 0.065).translate(0, 0, -0.45), pine);
  addColdFrameSash(new THREE.BoxGeometry(1.48, 0.045, 0.065).translate(0, 0, 0.45), pine);
  for (const mx2 of [-0.71, -0.24, 0.24, 0.71] as const) {
    addColdFrameSash(new THREE.BoxGeometry(0.055, 0.045, 0.96).translate(mx2, 0, 0), pine);
  }
  // Dielectric translucent-tinted glazing panes seated inside the oak sash frame
  addColdFrameSash(new THREE.BoxGeometry(1.36, 0.014, 0.84), coldFrameGlass);
  // Wooden ventilation prop-stick holding the sash front corner gently ajar
  g.beam(cfPt(0.66, 0.34, 0.44), cfPt(0.66, 0.475, 0.44), 0.024, pineDark);

  // 13c. Traditional English Woven-Straw Beehive Skep on Oak Stand & Bee-Herb Clump (`[-8.95, 0, 18.55]`)
  const bhx = -8.95;
  const bhz = 18.55;
  g.box([0.78, 0.05, 0.78], [bhx, 0.025, bhz], troughStoneLight);
  for (const dx of [-0.21, 0.21] as const) {
    for (const dz of [-0.21, 0.21] as const) {
      g.box([0.065, 0.42, 0.065], [bhx + dx, 0.26, bhz + dz], oakDark);
    }
  }
  g.box([0.56, 0.045, 0.62], [bhx, 0.48, bhz + 0.03], oakWarm); // top deck + projecting alighting board
  const newSkep = artOn('G9');
  if (newSkep) g.parts.push(createStrawSkep());
  else {
    // ART G9: the five smooth rings and the box go when G9 is on for good
    // Stacked coiled wheat-straw dome skep
    const skepCoils: readonly [number, number, number][] = [
      [0.24, 0.54, 0.048],
      [0.235, 0.625, 0.048],
      [0.215, 0.71, 0.048],
      [0.18, 0.79, 0.046],
      [0.13, 0.865, 0.044],
    ];
    skepCoils.forEach(([rad, cy2, tube], ci) => {
      g.add(
        new THREE.TorusGeometry(rad, tube, 7, 14).rotateX(Math.PI / 2).translate(bhx, cy2, bhz),
        ci % 2 === 0 ? strawGold : strawShade
      );
    });
    g.add(new THREE.CylinderGeometry(0.14, 0.22, 0.38, 12).translate(bhx, 0.7, bhz), strawShade);
    g.add(new THREE.ConeGeometry(0.13, 0.14, 10).translate(bhx, 0.94, bhz), strawGold);
    g.add(new THREE.SphereGeometry(0.042, 7, 6).translate(bhx, 1.02, bhz), twine);
    // Dark arched bee entrance notch on front lower rim
    g.box([0.11, 0.09, 0.05], [bhx, 0.55, bhz + 0.268], skepDark);
  }
  // Bee-friendly mossy stones, lavender & buttercups beside the hive plinth
  for (const [fx3, fz3, sd3] of [
    [bhx - 0.52, bhz + 0.3, 2],
    [bhx + 0.52, bhz + 0.26, 5],
  ] as const) {
    if (newSkep) g.parts.push(layStone([fx3, 0.06, fz3], [0.2, 0.1, 0.17], troughStoneDark, sd3));
    else
      g.add(
        new THREE.DodecahedronGeometry(0.16, 0).scale(1.25, 0.55, 1.05).translate(fx3, 0.08, fz3),
        troughStoneDark
      );
    g.add(
      new THREE.DodecahedronGeometry(0.15, 0)
        .scale(1.12, 0.78, 1.08)
        .rotateY(sd3)
        .translate(fx3, 0.18, fz3 - 0.08),
      sd3 === 2 ? vineDark : vineMid
    );
    g.add(
      new THREE.ConeGeometry(0.032, 0.26, 5).translate(fx3 + 0.03, 0.36, fz3 - 0.06),
      sd3 === 2 ? troughLavender : troughLavenderLight
    );
    g.add(
      new THREE.DodecahedronGeometry(newSkep ? 0.037 : 0.046, 0).translate(
        fx3 - 0.05,
        0.3,
        fz3 - 0.04
      ),
      buttercup
    );
  }

  // 13d. Terracotta Herb-Pot Cluster & Wooden Seed-Tray Crate on Mossy Flagstones (`[-12.95, 0, 19.25]`)
  g.box([0.74, 0.04, 0.62], [-12.94, 0.02, 19.16], troughStoneDark, 0.08);
  g.box([0.66, 0.04, 0.56], [-12.56, 0.02, 19.54], troughStoneLight, -0.09);
  for (const [tx2, tz2, pr, ph, pSeed] of [
    [-13.06, 19.04, 0.14, 0.24, 0],
    [-12.74, 19.12, 0.115, 0.2, 1],
    [-12.98, 19.38, 0.125, 0.22, 2],
  ] as const) {
    g.add(
      new THREE.CylinderGeometry(pr, pr * 0.74, ph, 10).translate(tx2, 0.04 + ph / 2, tz2),
      clayPot
    );
    g.add(
      new THREE.CylinderGeometry(pr * 1.08, pr * 1.04, 0.035, 10).translate(
        tx2,
        0.04 + ph - 0.015,
        tz2
      ),
      clayPot
    );
    g.add(
      new THREE.CylinderGeometry(pr * 0.9, pr * 0.9, 0.03, 10).translate(
        tx2,
        0.04 + ph + 0.005,
        tz2
      ),
      soilDark
    );
    g.add(
      new THREE.DodecahedronGeometry(pr * 0.92, 0)
        .scale(1.12, 0.85, 1.08)
        .rotateY(pSeed * 1.1)
        .translate(tx2, 0.04 + ph + 0.09, tz2),
      pSeed === 0 ? vineDark : pSeed === 1 ? sageLeaf : vineMid
    );
    g.add(
      new THREE.ConeGeometry(0.028, 0.21, 5).translate(tx2 + 0.02, 0.04 + ph + 0.23, tz2 - 0.02),
      pSeed % 2 === 0 ? troughLavender : troughLavenderLight
    );
  }
  // Slatted wooden garden seed-tray crate & hand trowel on second flagstone
  const stx3 = -12.56;
  const stz3 = 19.52;
  g.box([0.52, 0.2, 0.36], [stx3, 0.14, stz3], pine, -0.14);
  g.box([0.54, 0.032, 0.38], [stx3, 0.24, stz3], pineDark, -0.14);
  g.box([0.44, 0.05, 0.28], [stx3, 0.23, stz3], soilDark, -0.14);
  for (const [ox, oz] of [
    [-0.12, -0.05],
    [0.02, 0.04],
    [0.13, -0.04],
  ] as const) {
    g.add(
      new THREE.DodecahedronGeometry(0.052, 0).translate(stx3 + ox, 0.285, stz3 + oz),
      ox < 0 ? vineMid : vineBright
    );
  }
  // Small iron & wood garden hand trowel resting atop crate rim
  g.box([0.14, 0.025, 0.032], [stx3 - 0.14, 0.265, stz3 + 0.16], oakDark, 0.22);
  g.box([0.11, 0.018, 0.055], [stx3 - 0.02, 0.265, stz3 + 0.18], iron, 0.22);

  // 13e. Forged Wrought-Iron Cottage Garden Dusk Lantern Bollard at Kitchen-Garden Entrance (`[-16.95, 0, 17.5]`)
  const glx2 = -16.95;
  const glz2 = 17.5;
  g.box([0.4, 0.14, 0.4], [glx2, 0.07, glz2], troughStoneLight);
  g.add(new THREE.CylinderGeometry(0.11, 0.14, 0.14, 8).translate(glx2, 0.21, glz2), iron);
  g.add(new THREE.CylinderGeometry(0.052, 0.072, 0.84, 8).translate(glx2, 0.7, glz2), iron);
  g.box([0.26, 0.04, 0.26], [glx2, 1.12, glz2], iron);
  for (const dx of [-0.1, 0.1] as const) {
    for (const dz of [-0.1, 0.1] as const) {
      g.box([0.022, 0.28, 0.022], [glx2 + dx, 1.27, glz2 + dz], iron);
    }
  }
  g.box([0.3, 0.04, 0.3], [glx2, 1.42, glz2], iron);
  g.add(new THREE.ConeGeometry(0.2, 0.14, 4).rotateY(Math.PI / 4).translate(glx2, 1.5, glz2), iron);
  g.add(new THREE.SphereGeometry(0.034, 8, 6).translate(glx2, 1.59, glz2), wmBrass);

  // 13f. Red Barn Yard: Foreground Cobble Grain-Sack Duckboard Pallet & Hooped Oak Grain Cask (`[5.55, 0, 6.85]`,
  // 100% seated on cobblestone pad z <= 7.5, 3.07 m clear of sheep [8,5], 2.75 m clear of barn doors)
  const bpx = 5.55;
  const bpz = 6.85;
  const bpYaw = -0.16;
  const cosP = Math.cos(bpYaw);
  const sinP = Math.sin(bpYaw);
  const bpPt = (lx: number, ly: number, lz: number): [number, number, number] => [
    bpx + lx * cosP + lz * sinP,
    ly,
    bpz - lx * sinP + lz * cosP,
  ];
  for (const dz of [-0.36, 0, 0.36] as const) {
    g.box([1.28, 0.06, 0.09], bpPt(0, 0.03, dz), oakDark, bpYaw);
  }
  for (let s = 0; s < 5; s += 1) {
    g.box([0.21, 0.034, 0.92], bpPt(-0.5 + s * 0.25, 0.077, 0), pine, bpYaw);
  }
  const addBarnSack = (lx: number, ly: number, lz: number, yawOff: number, col: string) => {
    const p = bpPt(lx, ly, lz);
    g.add(
      new THREE.DodecahedronGeometry(0.26, 1)
        .scale(1.42, 0.54, 0.94)
        .rotateY(bpYaw + yawOff)
        .translate(p[0], p[1], p[2]),
      col
    );
    g.box([0.5, 0.048, 0.24], bpPt(lx, ly + 0.12, lz), sackBand, bpYaw + yawOff);
  };
  addBarnSack(-0.22, 0.22, -0.18, 0.09, burlap);
  addBarnSack(-0.18, 0.22, 0.2, -0.07, burlapWarm);
  addBarnSack(-0.2, 0.44, 0.02, 0.05, burlap);
  // Upright twine-tied flour sack resting on the right half of the duckboard pallet
  const usPos = bpPt(0.36, 0.39, 0.02);
  g.add(
    new THREE.CylinderGeometry(0.2, 0.25, 0.58, 10).translate(usPos[0], usPos[1], usPos[2]),
    burlapWarm
  );
  g.add(
    new THREE.TorusGeometry(0.16, 0.022, 6, 12)
      .rotateX(Math.PI / 2)
      .translate(usPos[0], 0.65, usPos[2]),
    twine
  );
  g.add(new THREE.ConeGeometry(0.165, 0.14, 8).translate(usPos[0], 0.73, usPos[2]), burlap);
  // Iron-hooped oak grain cask seated cleanly beside the duckboard pallet (`[6.48, 0, 7.05]`)
  g.add(new THREE.CylinderGeometry(0.23, 0.21, 0.58, 14).translate(6.48, 0.29, 7.05), pineDark);
  g.add(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 12).translate(6.48, 0.58, 7.05), pine);
  for (const hy of [0.14, 0.34, 0.5] as const) {
    g.add(
      new THREE.TorusGeometry(0.232, 0.013, 6, 14).rotateX(Math.PI / 2).translate(6.48, hy, 7.05),
      iron
    );
  }

  // 13g. Red Barn Yard: Carved Weathered Limestone Barnyard Watering Trough & Bucket (`[3.55, 0, 8.15]`,
  // tucked neatly along paddock fence outer verge, clear of barn double doors x <= 2.8 & fence z = 9.0)
  const btx = 3.55;
  const btz = 8.15;
  g.box([1.72, 0.04, 0.88], [btx + 0.14, 0.02, btz], troughStoneDark);
  for (const dx of [-0.46, 0.46] as const) {
    g.box([0.22, 0.12, 0.52], [btx + dx, 0.1, btz], stoneGroove);
  }
  g.box([1.36, 0.4, 0.56], [btx, 0.34, btz], troughStoneDark);
  g.box([1.42, 0.06, 0.62], [btx, 0.55, btz], troughStoneLight);
  g.box([1.16, 0.03, 0.38], [btx, 0.568, btz], troughWater);
  // Galvanized watering bucket with wire bail seated on the trough flagstone cheek
  g.add(
    new THREE.CylinderGeometry(0.16, 0.13, 0.3, 12).translate(btx + 0.84, 0.19, btz + 0.04),
    galv
  );
  g.add(
    new THREE.CylinderGeometry(0.145, 0.145, 0.025, 12).translate(btx + 0.84, 0.31, btz + 0.04),
    troughWater
  );
  g.add(
    new THREE.TorusGeometry(0.155, 0.011, 6, 12, Math.PI).translate(btx + 0.84, 0.34, btz + 0.04),
    iron
  );

  // 13h. Red Barn Yard: Second Symmetrical Forged Barnyard Dusk Lantern Post (`[-2.75, 0, 8.32]`,
  // balances the east barnyard lantern at [8.85, 0, 4.45], clear of barn doors, cart shafts & fence z = 9.0)
  const blx2 = -2.75;
  const blz2 = 8.32;
  g.box([0.38, 0.14, 0.38], [blx2, 0.07, blz2], stone);
  g.add(new THREE.CylinderGeometry(0.075, 0.1, 2.22, 8).translate(blx2, 1.25, blz2), iron);
  g.box([0.32, 0.045, 0.32], [blx2, 2.38, blz2], iron);
  for (const px2 of [-0.13, 0.13] as const) {
    for (const pz2 of [-0.13, 0.13] as const) {
      g.box([0.026, 0.3, 0.026], [blx2 + px2, 2.55, blz2 + pz2], iron);
    }
  }
  g.add(
    new THREE.ConeGeometry(0.25, 0.18, 4).rotateY(Math.PI / 4).translate(blx2, 2.8, blz2),
    iron
  );
  g.add(new THREE.SphereGeometry(0.038, 8, 6).translate(blx2, 2.91, blz2), wmBrass);

  // 13i. Red Barn Yard: East Cobble-Edge Dry-Stone & Perennial Lavender Verge Border (`x = 10.38, z in [1.45, 5.45]`)
  // + Three South Fence-Verge Mossy Fieldstone & Wildflower Clumps anchoring trough & lantern into turf
  addCottageBorder(10.38, 3.45, 0.68, 4.0, 0.2, 12, 3);
  for (const [vx, vz, vs] of [
    [2.38, 8.48, 1],
    [4.92, 8.48, 2],
    [-2.05, 8.5, 3],
  ] as const) {
    for (let s = 0; s < 3; s += 1) {
      const ang = (s / 3) * Math.PI * 2 + vs * 0.7;
      g.add(
        new THREE.DodecahedronGeometry(0.18 + (s % 2) * 0.04, 0)
          .scale(1.22, 0.56, 1.04)
          .translate(vx + Math.cos(ang) * 0.26, 0.09, vz + Math.sin(ang) * 0.18),
        s % 2 === 0 ? troughStoneDark : troughStoneLight
      );
    }
    for (let k = 0; k < 4; k += 1) {
      const ang = (k / 4) * Math.PI * 2 + vs * 0.5;
      const rad = k === 0 ? 0 : 0.24;
      const lx3 = vx + Math.cos(ang) * rad;
      const lz3 = vz + Math.sin(ang) * rad * 0.75;
      g.add(
        new THREE.DodecahedronGeometry(0.16 + (k % 2) * 0.03, 0)
          .scale(1.15, 0.76, 1.05)
          .rotateY(ang)
          .translate(lx3, 0.21 + (k % 2) * 0.04, lz3),
        k % 2 === 0 ? vineDark : vineMid
      );
      if (k % 2 === 0) {
        g.add(new THREE.ConeGeometry(0.032, 0.26, 5).translate(lx3, 0.41, lz3), troughLavender);
      } else {
        g.add(
          new THREE.DodecahedronGeometry(0.05, 0).translate(lx3, 0.37, lz3),
          k === 1 ? buttercup : daisy
        );
      }
    }
  }

  // 13j. Red Barn North-East Farm-Lane Verge: Stacked Golden Straw Bales, Oak A-Frame Implement Rack
  // & Mossy Fieldstone Hedgerow Clump (`[4.15..5.05, 0, -9.15..-11.45]`, clear of stone path wall x ~ 6.0)
  // ART endFarm: 0.3 m further from what stands beside them, so that somebody can turn the crank.
  const apart = artOn('endFarm') ? 0.3 : 0;
  addStrawBale(4.15, 0.21, -9.1 + apart, 0.08, strawGold);
  addStrawBale(4.2, 0.21, -9.75 + apart, -0.06, strawShade);
  addStrawBale(4.18, 0.63, -9.42 + apart, 0.12, strawGold);
  const irx = 4.55;
  const irz = -10.55;
  // ART endFarm: the rack, whose riddle read as a wheel with no axle, goes when endFarm is on for good.
  if (artOn('endFarm')) grindstone(g, irx - 0.12, irz - 0.1, 0.35);
  if (artOn('endFarm')) henScrape(g, 16.6, -4.6, 1.9, 2.7);
  else {
    // Weathered oak A-frame harvest implement rack with leaning hay rake & hanging wooden grain riddle
    for (const dz of [-0.46, 0.46] as const) {
      g.beam([irx - 0.34, 0, irz + dz], [irx, 1.24, irz + dz], 0.055, oakDark);
      g.beam([irx + 0.34, 0, irz + dz], [irx, 1.24, irz + dz], 0.055, oakDark);
    }
    g.box([0.07, 0.08, 1.12], [irx, 1.22, irz], oakWarm);
    g.box([0.055, 0.06, 0.98], [irx - 0.18, 0.62, irz], pineDark);
    g.box([0.055, 0.06, 0.98], [irx + 0.18, 0.62, irz], pineDark);
    // Hanging wooden grain riddle / sieve on the rack crossbar
    g.add(
      new THREE.TorusGeometry(0.22, 0.032, 7, 14)
        .rotateY(Math.PI / 2)
        .translate(irx + 0.06, 0.92, irz - 0.18),
      pine
    );
    g.add(
      new THREE.CylinderGeometry(0.2, 0.2, 0.018, 12)
        .rotateZ(Math.PI / 2)
        .translate(irx + 0.06, 0.92, irz - 0.18),
      burlapWarm
    );
    // Leaning wooden hay rake propped against the A-frame rack
    g.beam([irx + 0.44, 0.1, irz + 0.28], [irx + 0.08, 1.38, irz + 0.24], 0.024, pine);
    g.box([0.04, 0.055, 0.42], [irx + 0.45, 0.1, irz + 0.28], oakDark);
  }
  // Mossy fieldstone & lavender/buttercup hedgerow clump softening the farm-lane stone wall base
  const hgx = 5.05;
  const hgz = -11.45;
  for (let s = 0; s < 4; s += 1) {
    const ang = (s / 4) * Math.PI * 2 + 0.4;
    g.add(
      new THREE.DodecahedronGeometry(0.22 + (s % 2) * 0.05, 0)
        .scale(1.25, 0.58, 1.05)
        .translate(hgx + Math.cos(ang) * 0.36, 0.1, hgz + Math.sin(ang) * 0.32),
      s % 2 === 0 ? troughStoneDark : troughStoneLight
    );
  }
  for (let k = 0; k < 5; k += 1) {
    const ang = (k / 5) * Math.PI * 2 + 0.6;
    const rad = k === 0 ? 0 : 0.32;
    const lx4 = hgx + Math.cos(ang) * rad;
    const lz4 = hgz + Math.sin(ang) * rad;
    g.add(
      new THREE.DodecahedronGeometry(0.19 + (k % 2) * 0.04, 0)
        .scale(1.16, 0.78, 1.08)
        .rotateY(ang)
        .translate(lx4, 0.24 + (k % 2) * 0.04, lz4),
      k % 2 === 0 ? vineDark : vineMid
    );
    if (k % 2 === 0) {
      g.add(new THREE.ConeGeometry(0.036, 0.29, 5).translate(lx4, 0.46, lz4), troughLavender);
    } else {
      g.add(
        new THREE.DodecahedronGeometry(0.055, 0).translate(lx4, 0.42, lz4),
        k === 1 ? buttercup : roseRed
      );
    }
  }

  const geometry = g.finish();
  geometry.name = 'farm-windmill-coop-craft';
  return geometry;
}

const FARM_WINDMILL_COOP_CRAFT_GEOMETRY = createFarmWindmillCoopCraftGeometry();
const FARM_WINDMILL_COOP_CRAFT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const FARM_BARN_REAR_LANTERN_LENS = (() => {
  const lens = new PlotGeometry();
  lens.add(new THREE.CylinderGeometry(0.14, 0.12, 0.06, 12).translate(0, 2.65, -5.4), '#ffe6ba');
  // Farmhouse `-X` gable kitchen-garden gooseneck dusk lantern lens (`[-14.20, 2.31, 14.35]`)
  lens.add(new THREE.SphereGeometry(0.088, 10, 8).translate(-14.2, 2.31, 14.35), '#ffe6ba');
  // Windmill forecourt Victorian farmyard dusk lantern lens (`[+19.15, 2.55, -20.15]`)
  lens.box([0.19, 0.26, 0.19], [19.15, 2.55, -20.15], '#ffe6ba');
  // Barnyard front-right cobble-corner dusk lantern post lens (`[+8.85, 2.55, +4.45]`)
  lens.box([0.2, 0.26, 0.2], [8.85, 2.55, 4.45], '#ffe6ba');
  // South-east paddock verge countryside dusk lantern post lens (`[+12.75, 2.55, +21.75]`)
  lens.box([0.2, 0.26, 0.2], [12.75, 2.55, 21.75], '#ffe6ba');
  // Farmhouse `+X` paddock-facing doorway coach lantern lens (`[-6.04, 2.09, 11.02]`)
  if (artOn('F8')) lens.box([0.11, 0.18, 0.11], [-7.46, 2.21, 10.4], '#ffe6ba');
  // ART F8: goes when F8 is on for good.
  else lens.box([0.11, 0.18, 0.11], [-6.04, 2.09, 11.02], '#ffe6ba');
  // Windmill/Chicken-Yard country dusk lantern post lens (`[17.85, 2.55, -7.85]`)
  lens.box([0.19, 0.26, 0.19], [17.85, 2.55, -7.85], '#ffe6ba');
  // Foreground harvest-cart & water-pump country dusk lantern post lens (`[21.85, 2.55, -3.45]`)
  if (SHOW_EXTENDED_FARM_WAYSIDES) {
    lens.box([0.19, 0.26, 0.19], [21.85, 2.55, -3.45], '#ffe6ba');
  }
  // Farmhouse kitchen-garden entrance cottage dusk lantern bollard lens (`[-16.95, 1.27, 17.5]`)
  lens.box([0.16, 0.24, 0.16], [-16.95, 1.27, 17.5], '#ffe6ba');
  // Red barnyard front-left symmetrical dusk lantern post lens (`[-2.75, 2.55, 8.32]`)
  lens.box([0.2, 0.26, 0.2], [-2.75, 2.55, 8.32], '#ffe6ba');
  const g = lens.finish();
  g.name = 'farm-yard-lantern-lenses';
  return g;
})();

export const FarmWindmillCoopCraft: React.FC = React.memo(() => (
  <group name="farm-windmill-coop-craft-group">
    <mesh
      name="farm-windmill-coop-craft"
      geometry={FARM_WINDMILL_COOP_CRAFT_GEOMETRY}
      material={FARM_WINDMILL_COOP_CRAFT_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
    <Text
      position={[4.744, 3.54, 0.1]}
      rotation={[0, Math.PI / 2, 0]}
      fontSize={0.21}
      color="#f5efe0"
      anchorX="center"
      anchorY="middle"
      fontWeight="bold"
      surface="painted"
    >
      MILLBROOK BARN
    </Text>
    <mesh
      name="farm-barn-rear-lantern-lens"
      geometry={FARM_BARN_REAR_LANTERN_LENS}
      material={EXTERIOR_LAMP_LENS_MATERIAL}
      userData={{ noStaticBatch: true }}
      dispose={null}
    />
    <group position={[18.25, 0, -9.85]} rotation={[0, -0.58, 0]}>
      <Text
        position={[0, 1.24, 0.048]}
        fontSize={0.095}
        color="#111827"
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        fontWeight="bold"
        surface="painted"
      >
        {'FRESH EGGS\nMILLBROOK FARM'}
      </Text>
      <Text
        position={[0, 1.24, -0.048]}
        rotation={[0, Math.PI, 0]}
        fontSize={0.095}
        color="#111827"
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        fontWeight="bold"
        surface="painted"
      >
        {'FRESH EGGS\nMILLBROOK FARM'}
      </Text>
    </group>
    <group position={[10.4, 0, 22.25]} rotation={[0, 0.28, 0]}>
      <Text
        position={[0, 1.12, 0.058]}
        fontSize={0.088}
        maxWidth={1.14}
        color="#f5efe0"
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        fontWeight="bold"
        surface="painted"
      >
        {'MILLBROOK PASTURES\nPLEASE SHUT THE GATE'}
      </Text>
      <Text
        position={[0, 1.12, -0.058]}
        rotation={[0, Math.PI, 0]}
        fontSize={0.088}
        maxWidth={1.14}
        color="#f5efe0"
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        fontWeight="bold"
        surface="painted"
      >
        {'MILLBROOK PASTURES\nPLEASE SHUT THE GATE'}
      </Text>
    </group>
    <group position={[0, 0.05, -5.6]}>
      <ExteriorLampPool radius={3.6} />
    </group>
    <group position={[-14.2, 0.05, 14.35]}>
      <ExteriorLampPool radius={4.4} />
    </group>
    <group position={[19.15, 0.05, -20.15]}>
      <ExteriorLampPool radius={4.8} />
    </group>
    <group position={[8.85, 0.05, 4.45]}>
      <ExteriorLampPool radius={4.8} />
    </group>
    <group position={[12.75, 0.05, 21.75]}>
      <ExteriorLampPool radius={4.8} />
    </group>
    {/* ART F8: the second place goes when F8 is on for good. */}
    <group position={artOn('F8') ? [-7.07, 0.05, 10.78] : [-5.65, 0.05, 11.4]}>
      <ExteriorLampPool radius={3.6} />
    </group>
    <group position={[17.85, 0.05, -7.85]}>
      <ExteriorLampPool radius={4.8} />
    </group>
    {SHOW_EXTENDED_FARM_WAYSIDES && (
      <group position={[21.85, 0.05, -3.45]}>
        <ExteriorLampPool radius={4.8} />
      </group>
    )}
    <group position={[-16.95, 0.05, 17.5]}>
      <ExteriorLampPool radius={4.4} />
    </group>
    <group position={[-2.75, 0.05, 8.32]}>
      <ExteriorLampPool radius={4.8} />
    </group>
  </group>
));
FarmWindmillCoopCraft.displayName = 'FarmWindmillCoopCraft';

/**
 * Rural farmyard craft for the Pig Pen, Grainfield Headland, Cow Paddock, and
 * Roadside Dairy Verge. Built into two strictly dielectric static merged meshes
 * (matte timber/stone/foliage/straw + satin painted-iron/galvanized/glass/brass)
 * plus a shared dusk lantern lens geometry, keeping FARM_REALM_GEOMETRY untouched
 * and staying clear of every animal wander bound, fence rail, and paved path.
 */
function createFarmPaddockAndPigPenCraftGeometries(): {
  matte: THREE.BufferGeometry;
  satin: THREE.BufferGeometry;
} {
  const m = new PlotGeometry();
  const s = new PlotGeometry();

  // Matte palette (timber, dressed mossy stone, straw, burlap, foliage, blooms)
  const oakDark = '#523b26';
  const oakWarm = '#755336';
  const pine = '#8d6c47';
  const pineDark = '#62482c';
  const slateDark = '#3c454c';
  const slateMid = '#4c5760';
  const stoneMoss = '#787564';
  const stoneLight = '#a5a08f';
  const stoneDark = '#666356';
  const strawGold = '#d6b45a';
  const strawShade = '#bd9840';
  const burlap = '#c2aa7e';
  const burlapWarm = '#b19668';
  const sackBand = '#9b3a2e';
  const twine = '#5c462b';
  const mashOchre = '#b88c4a';
  const leafDark = '#29512b';
  const leafMid = '#3d6e39';
  const leafSage = '#587852';
  const ryeBlade = '#4c7738';
  const poppyRed = '#c62d2a';
  const poppyCore = '#231c18';
  const cornflower = '#3b6db8';
  const daisyWhite = '#f5f2e8';
  const buttercup = '#e6bc2c';
  const cloverLilac = '#9476bd';
  const saltPink = '#e2c8be';
  const saltCap = '#f0e4dc';
  const plaqueGreen = '#244736';
  const plaqueCream = '#efe8d6';

  // Satin dielectric palette (metalness: 0; weathered galvanized, iron, brass, glass, water)
  const iron = '#30363b';
  const galvLight = '#aeb7bc';
  const galvMid = '#8e989d';
  const galvDark = '#6f797e';
  const brass = '#b8933e';
  const troughWater = '#3a6c80';
  const milkCream = '#f3eee0';
  const bottleGlass = '#d2e2e8';
  const foilRed = '#c4342c';

  const addStrawWisp = (x: number, z: number, len: number, yaw: number, shade = false) => {
    if (HAY_HEAPS) m.parts.push(looseStraw(x, z, len, yaw, shade ? strawShade : strawGold));
    // ART G10: the stick goes when G10 is on for good
    else m.box([len, 0.016, 0.024], [x, 0.012, z], shade ? strawShade : strawGold, yaw);
  };

  const addMeadowClump = (cx: number, cz: number, seed: number, variant: 'poppy' | 'pasture') => {
    // Low mossy fieldstones anchoring the clump into turf
    for (let i = 0; i < 3; i += 1) {
      const ang = (i / 3) * Math.PI * 2 + seed * 0.65;
      m.add(
        new THREE.DodecahedronGeometry(0.15 + (i % 2) * 0.04, 0)
          .scale(1.24, 0.48, 1.05)
          .rotateY(ang)
          .translate(cx + Math.cos(ang) * 0.28, 0.06, cz + Math.sin(ang) * 0.24),
        i % 2 === 0 ? stoneMoss : stoneLight
      );
    }
    // Faceted basal foliage clusters (strictly DodecahedronGeometry, zero smooth spheres)
    const leafCount = variant === 'poppy' ? 6 : 5;
    for (let k = 0; k < leafCount; k += 1) {
      const ang = (k / leafCount) * Math.PI * 2 + seed * 0.52;
      const rad = k === 0 ? 0.03 : 0.26 + (k % 2) * 0.08;
      const lx = cx + Math.cos(ang) * rad;
      const lz = cz + Math.sin(ang) * rad;
      m.add(
        new THREE.DodecahedronGeometry(0.15 + (k % 2) * 0.035, 0)
          .scale(1.16, 0.72, 1.08)
          .rotateY(ang)
          .translate(lx, 0.14 + (k % 2) * 0.03, lz),
        k % 3 === 0 ? leafDark : k % 3 === 1 ? leafMid : leafSage
      );
      // Narrow angled ryegrass / meadow blades radiating upward
      const bladeH = 0.28 + ((k + seed) % 3) * 0.06;
      const bx = lx + Math.cos(ang + 0.4) * 0.06;
      const bz = lz + Math.sin(ang + 0.4) * 0.06;
      m.beam(
        [bx, 0.04, bz],
        [bx + Math.cos(ang) * 0.09, bladeH, bz + Math.sin(ang) * 0.09],
        0.022,
        ryeBlade
      );

      if (variant === 'poppy') {
        const stemTopY = 0.36 + ((k + seed) % 3) * 0.055;
        m.beam(
          [lx, 0.12, lz],
          [lx + Math.cos(ang) * 0.04, stemTopY, lz + Math.sin(ang) * 0.04],
          0.016,
          leafMid
        );
        const bxTop = lx + Math.cos(ang) * 0.04;
        const bzTop = lz + Math.sin(ang) * 0.04;
        if (k % 3 === 0) {
          // Crimson field poppy with dark center
          m.add(
            new THREE.DodecahedronGeometry(0.064, 0)
              .scale(1.18, 0.56, 1.18)
              .rotateY(ang)
              .translate(bxTop, stemTopY + 0.02, bzTop),
            poppyRed
          );
          m.add(
            new THREE.DodecahedronGeometry(0.024, 0).translate(bxTop, stemTopY + 0.048, bzTop),
            poppyCore
          );
        } else if (k % 3 === 1) {
          // Blue cornflower
          m.add(
            new THREE.DodecahedronGeometry(0.054, 0)
              .scale(1.1, 0.75, 1.1)
              .rotateY(ang)
              .translate(bxTop, stemTopY + 0.02, bzTop),
            cornflower
          );
        } else {
          // White oxeye daisy with golden center
          m.add(
            new THREE.DodecahedronGeometry(0.056, 0)
              .scale(1.2, 0.48, 1.2)
              .translate(bxTop, stemTopY + 0.02, bzTop),
            daisyWhite
          );
          m.add(
            new THREE.DodecahedronGeometry(0.024, 0).translate(bxTop, stemTopY + 0.042, bzTop),
            buttercup
          );
        }
      } else {
        const bloomY = 0.3 + ((k + seed) % 2) * 0.06;
        if (k % 3 === 0) {
          m.add(new THREE.DodecahedronGeometry(0.048, 0).translate(lx, bloomY, lz), buttercup);
        } else if (k % 3 === 1) {
          m.add(
            new THREE.ConeGeometry(0.036, 0.14, 5).translate(lx, bloomY + 0.03, lz),
            (k + seed) % 2 === 0 ? daisyWhite : cloverLilac
          );
        } else {
          m.add(
            new THREE.DodecahedronGeometry(0.052, 0)
              .scale(1.15, 0.52, 1.15)
              .translate(lx, bloomY, lz),
            daisyWhite
          );
          m.add(
            new THREE.DodecahedronGeometry(0.022, 0).translate(lx, bloomY + 0.022, lz),
            buttercup
          );
        }
      }
    }
  };

  const addForgedLanternPost = (lx: number, lz: number) => {
    // Dressed mossy limestone plinth seated solidly at y = 0
    m.box([0.48, 0.12, 0.48], [lx, 0.06, lz], stoneMoss);
    m.box([0.4, 0.045, 0.4], [lx, 0.142, lz], stoneLight);
    // Tapered forged wrought-iron shaft, scrolled collar, 4-post cage, pyramidal cap & brass finial
    s.add(new THREE.CylinderGeometry(0.115, 0.155, 0.2, 8).translate(lx, 0.26, lz), iron);
    s.add(new THREE.CylinderGeometry(0.052, 0.075, 2.02, 8).translate(lx, 1.36, lz), iron);
    s.box([0.3, 0.045, 0.3], [lx, 2.38, lz], iron);
    for (const dx of [-0.12, 0.12] as const) {
      for (const dz of [-0.12, 0.12] as const) {
        s.box([0.024, 0.3, 0.024], [lx + dx, 2.55, lz + dz], iron);
      }
    }
    s.box([0.34, 0.045, 0.34], [lx, 2.72, lz], iron);
    s.add(new THREE.ConeGeometry(0.23, 0.18, 4).rotateY(Math.PI / 4).translate(lx, 2.82, lz), iron);
    s.add(new THREE.OctahedronGeometry(0.042, 0).translate(lx, 2.94, lz), brass);
  };

  // =========================================================================
  // 1. FARM PIG PEN & GRAINFIELD EDGE (r105-farm-pig-pen-grainfield.png)
  // =========================================================================

  // 1a. Organic mud-wallow perimeter: mossy limestone cobbles, low tufted sedge/clover,
  // and scattered golden straw wisps around [-12, 0, -5] (clear of pigs & troughs).
  const wallowCx = -12.0;
  const wallowCz = -5.0;
  for (let i = 0; i < 16; i += 1) {
    const ang = (i / 16) * Math.PI * 2 + 0.14;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    // Push slightly wider along the pig diagonal quadrants to stay cleanly outside pig footprints
    const diagBoost = Math.abs(cosA * sinA) > 0.3 ? 0.16 : 0;
    const rad = 2.06 + (i % 3) * 0.07 + diagBoost;
    const px = wallowCx + cosA * rad;
    const pz = wallowCz + sinA * rad;
    // Skip sectors directly blocking the -Z feed trough or -X water trough
    if (pz < -7.25 && Math.abs(px + 12.0) < 0.95) continue;
    if (px < -14.25 && Math.abs(pz + 5.0) < 0.85) continue;
    m.add(
      new THREE.DodecahedronGeometry(0.14 + (i % 2) * 0.035, 0)
        .scale(1.26, 0.38, 1.04)
        .rotateY(ang * 1.3)
        .translate(px, 0.032, pz),
      i % 3 === 0 ? stoneMoss : i % 3 === 1 ? stoneDark : stoneLight
    );
  }
  // Low tufted sedge & clover clusters hugging outer mud rim inside the fence
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + 0.28;
    const rad = 2.26 + (i % 2) * 0.12;
    const sx = wallowCx + Math.cos(ang) * rad;
    const sz = wallowCz + Math.sin(ang) * rad;
    if (sx < -14.32 || sx > -9.55 || sz < -7.25 || sz > -2.65) continue;
    for (let b = 0; b < 3; b += 1) {
      const ba = ang + (b - 1) * 0.55;
      m.beam(
        [sx, 0.02, sz],
        [sx + Math.cos(ba) * 0.09, 0.2 + (b % 2) * 0.07, sz + Math.sin(ba) * 0.09],
        0.02,
        b % 2 === 0 ? ryeBlade : leafMid
      );
    }
    m.add(
      new THREE.DodecahedronGeometry(0.08, 0)
        .scale(1.18, 0.56, 1.08)
        .rotateY(ang)
        .translate(sx + Math.cos(ang) * 0.06, 0.06, sz + Math.sin(ang) * 0.06),
      i % 2 === 0 ? leafDark : leafSage
    );
    if (i % 2 === 0) {
      m.add(
        new THREE.DodecahedronGeometry(0.028, 0).translate(
          sx + Math.cos(ang) * 0.07,
          0.12,
          sz + Math.sin(ang) * 0.07
        ),
        i % 4 === 0 ? daisyWhite : cloverLilac
      );
    }
  }
  // Scattered golden straw wisps around the wallow rim, pen corners, and exterior bales
  const pigStrawWisps: readonly [number, number, number, number][] = [
    [-13.85, -3.15, 0.34, 0.4],
    [-13.42, -2.78, 0.28, -0.5],
    [-12.55, -2.68, 0.36, 0.2],
    [-11.45, -2.72, 0.3, -0.7],
    [-10.25, -2.95, 0.34, 0.9],
    [-9.68, -3.85, 0.32, 1.3],
    [-9.62, -5.25, 0.36, 0.5],
    [-9.78, -6.65, 0.28, -0.4],
    [-10.65, -7.25, 0.34, 0.7],
    [-13.45, -7.22, 0.32, -0.6],
    [-14.15, -6.55, 0.28, 1.1],
    [-14.22, -3.72, 0.36, -0.3],
    [-15.48, -4.85, 0.38, 0.25],
    [-15.72, -3.55, 0.34, -0.45],
    [-16.75, -3.82, 0.32, 0.8],
    [-16.82, -4.92, 0.36, -0.2],
    [-16.65, -6.15, 0.3, 0.65],
    [-17.15, -4.15, 0.34, -0.85],
  ];
  pigStrawWisps.forEach(([wx, wz, len, yaw], idx) => {
    addStrawWisp(wx, wz, len, yaw, idx % 2 === 1);
  });

  // 1b. Galvanized farm water standpipe & antique-brass bib-tap on a mossy stone
  // splash-pad directly at the north (-Z) end of the pig water trough ([-14.66, 0, -5.0]).
  const spX = -14.64;
  const spZ = -5.84;
  m.box([0.54, 0.055, 0.56], [spX, 0.0275, spZ], stoneMoss);
  m.box([0.46, 0.024, 0.48], [spX, 0.06, spZ], stoneLight);
  for (const [dx, dz] of [
    [-0.24, -0.24],
    [0.24, -0.22],
    [0.23, 0.22],
    [-0.22, 0.24],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.085, 0)
        .scale(1.2, 0.48, 1.1)
        .translate(spX + dx, 0.045, spZ + dz),
      stoneDark
    );
  }
  // Oak backing post & pipe clamps
  m.box([0.1, 0.96, 0.1], [spX - 0.1, 0.5, spZ - 0.08], oakDark);
  m.box([0.13, 0.036, 0.13], [spX - 0.1, 0.99, spZ - 0.08], pineDark);
  // Galvanized vertical standpipe, elbow, and brass bib-tap aimed +Z over the water trough
  s.add(
    new THREE.CylinderGeometry(0.028, 0.032, 0.86, 10).translate(spX - 0.02, 0.48, spZ - 0.02),
    galvMid
  );
  for (const cy of [0.36, 0.72] as const) {
    s.box([0.14, 0.032, 0.09], [spX - 0.06, cy, spZ - 0.05], iron);
  }
  s.add(
    new THREE.CylinderGeometry(0.034, 0.034, 0.12, 8)
      .rotateX(Math.PI / 2)
      .translate(spX - 0.02, 0.88, spZ + 0.04),
    galvDark
  );
  // Antique brass bib-tap body, spout, and cross T-handle
  s.add(
    new THREE.CylinderGeometry(0.026, 0.026, 0.16, 8)
      .rotateX(Math.PI / 2)
      .translate(spX - 0.02, 0.88, spZ + 0.14),
    brass
  );
  s.add(
    new THREE.CylinderGeometry(0.022, 0.018, 0.1, 8)
      .rotateX(0.35)
      .translate(spX - 0.02, 0.83, spZ + 0.22),
    brass
  );
  s.add(
    new THREE.CylinderGeometry(0.014, 0.014, 0.075, 8).translate(spX - 0.02, 0.93, spZ + 0.13),
    brass
  );
  s.box([0.11, 0.02, 0.024], [spX - 0.02, 0.965, spZ + 0.13], brass);

  // 1c. Weathered-oak & corrugated-tin Pig Feed Canopy framing the existing timber
  // feed chest ([-15.82, 0, -6.55], x in [-16.23, -15.41], z in [-7.13, -5.97], top y = 0.745).
  // Strictly clear of -X fence (x = -15.0) and slop bucket ([-15.65, -5.58]).
  const cnBackX = -15.26;
  const cnFrontX = -16.46;
  const cnZ1 = -7.32;
  const cnZ2 = -5.84;
  const cnMidZ = (cnZ1 + cnZ2) / 2;
  const cnSpanZ = cnZ2 - cnZ1;
  const cnBackH = 1.56;
  const cnFrontH = 1.28;
  const cnPlinthH = 0.1;
  const cnSlope = Math.atan2(cnBackH - cnFrontH, cnBackX - cnFrontX);

  for (const [px, pz, h] of [
    [cnBackX, cnZ1, cnBackH],
    [cnBackX, cnZ2, cnBackH],
    [cnFrontX, cnZ1, cnFrontH],
    [cnFrontX, cnZ2, cnFrontH],
  ] as const) {
    m.box([0.2, cnPlinthH, 0.2], [px, cnPlinthH / 2, pz], stoneMoss);
    m.box([0.095, h, 0.095], [px, cnPlinthH + h / 2, pz], oakDark);
  }
  // Dressed mossy front threshold flagstone in front of feed chest
  m.box([0.42, 0.04, 1.18], [-16.58, 0.02, cnMidZ], stoneLight);
  // Top timber wall plates, rafters, and diagonal oak knee braces
  m.box([0.09, 0.09, cnSpanZ + 0.22], [cnBackX, cnPlinthH + cnBackH - 0.04, cnMidZ], oakWarm);
  m.box([0.09, 0.09, cnSpanZ + 0.22], [cnFrontX, cnPlinthH + cnFrontH - 0.04, cnMidZ], oakWarm);
  for (const rz of [cnZ1, cnMidZ, cnZ2] as const) {
    m.beam(
      [cnFrontX - 0.1, cnPlinthH + cnFrontH, rz],
      [cnBackX + 0.08, cnPlinthH + cnBackH, rz],
      0.075,
      oakDark
    );
  }
  for (const bz of [cnZ1, cnZ2] as const) {
    const dir = bz === cnZ1 ? 1 : -1;
    m.beam(
      [cnFrontX, cnPlinthH + cnFrontH - 0.34, bz],
      [cnFrontX, cnPlinthH + cnFrontH - 0.04, bz + dir * 0.32],
      0.055,
      pineDark
    );
    m.beam(
      [cnBackX, cnPlinthH + cnBackH - 0.36, bz],
      [cnBackX, cnPlinthH + cnBackH - 0.04, bz + dir * 0.32],
      0.055,
      pineDark
    );
  }
  // Corrugated-tin pitched lean-to roof (dielectric satin zinc-grey sheet + 11 crisp ribs)
  const cnRoofMidX = (cnFrontX + cnBackX) / 2 - 0.02;
  const cnRoofMidY = cnPlinthH + (cnFrontH + cnBackH) / 2 + 0.065;
  const cnRoofW = 1.54;
  const cnRoofL = 1.92;
  s.add(
    new THREE.BoxGeometry(cnRoofW, 0.032, cnRoofL)
      .rotateZ(cnSlope)
      .translate(cnRoofMidX, cnRoofMidY, cnMidZ),
    galvDark
  );
  for (let r = 0; r < 11; r += 1) {
    const rzOff = -cnRoofL * 0.45 + (r / 10) * (cnRoofL * 0.9);
    s.add(
      new THREE.BoxGeometry(cnRoofW + 0.02, 0.026, 0.065)
        .translate(0, 0.024, rzOff)
        .rotateZ(cnSlope)
        .translate(cnRoofMidX, cnRoofMidY, cnMidZ),
      r % 2 === 0 ? galvLight : galvMid
    );
  }
  // Painted timber front fascia board & heritage farm feed nameplate
  m.box([0.045, 0.12, cnRoofL], [cnFrontX - 0.14, cnPlinthH + cnFrontH + 0.01, cnMidZ], oakDark);
  m.box([0.055, 0.16, 0.78], [cnFrontX - 0.16, cnPlinthH + cnFrontH - 0.06, cnMidZ], plaqueGreen);
  m.box([0.062, 0.045, 0.58], [cnFrontX - 0.165, cnPlinthH + cnFrontH - 0.05, cnMidZ], plaqueCream);

  // 1d. Feed & Straw Station outside Pig Pen (left of existing 3 hay bales):
  // weathered timber pallet with 3 plump burlap pig-meal sacks, 2 iron-hooped oak
  // grain barrels, galvanized feed scoop & bucket, and a leaning steel pitchfork.
  const palX = -17.78;
  const palZ = -4.55;
  const palYaw = 0.14;
  const cosPal = Math.cos(palYaw);
  const sinPal = Math.sin(palYaw);
  const palPt = (lx: number, ly: number, lz: number): [number, number, number] => [
    palX + lx * cosPal + lz * sinPal,
    ly,
    palZ - lx * sinPal + lz * cosPal,
  ];
  for (const dz of [-0.34, 0, 0.34] as const) {
    m.box([1.12, 0.055, 0.085], palPt(0, 0.0275, dz), oakDark, palYaw);
  }
  for (let i = 0; i < 5; i += 1) {
    m.box([0.19, 0.034, 0.88], palPt(-0.44 + i * 0.22, 0.072, 0), pine, palYaw);
  }
  const addPigMealSack = (lx: number, ly: number, lz: number, yawOff: number, col: string) => {
    const p = palPt(lx, ly, lz);
    m.add(
      new THREE.DodecahedronGeometry(0.25, 1)
        .scale(1.38, 0.52, 0.92)
        .rotateY(palYaw + yawOff)
        .translate(p[0], p[1], p[2]),
      col
    );
    m.box([0.48, 0.046, 0.22], palPt(lx, ly + 0.115, lz), sackBand, palYaw + yawOff);
  };
  addPigMealSack(-0.2, 0.21, -0.17, 0.08, burlap);
  addPigMealSack(-0.16, 0.21, 0.19, -0.07, burlapWarm);
  // Upright twine-tied burlap pig-meal sack on the right half of the pallet
  const usP = palPt(0.32, 0.37, 0.02);
  m.add(
    new THREE.CylinderGeometry(0.19, 0.24, 0.56, 10).translate(usP[0], usP[1], usP[2]),
    burlapWarm
  );
  m.add(
    new THREE.TorusGeometry(0.155, 0.022, 6, 12)
      .rotateX(Math.PI / 2)
      .translate(usP[0], 0.63, usP[2]),
    twine
  );
  m.add(new THREE.ConeGeometry(0.16, 0.13, 8).translate(usP[0], 0.71, usP[2]), burlap);

  // Two iron-hooped oak grain barrels beside the pallet
  const addGrainBarrel = (
    bx: number,
    bz: number,
    rad: number,
    height: number,
    openTop: boolean
  ) => {
    m.add(
      new THREE.CylinderGeometry(rad, rad * 0.92, height, 14).translate(bx, height / 2, bz),
      pineDark
    );
    for (const frac of [0.2, 0.52, 0.84] as const) {
      s.add(
        new THREE.TorusGeometry(rad * 1.01, 0.014, 6, 14)
          .rotateX(Math.PI / 2)
          .translate(bx, height * frac, bz),
        iron
      );
    }
    if (openTop) {
      m.add(
        new THREE.CylinderGeometry(rad * 0.86, rad * 0.86, 0.04, 12).translate(
          bx,
          height - 0.01,
          bz
        ),
        mashOchre
      );
    } else {
      m.add(
        new THREE.CylinderGeometry(rad * 0.94, rad * 0.94, 0.036, 12).translate(
          bx,
          height + 0.01,
          bz
        ),
        pine
      );
    }
  };
  addGrainBarrel(-17.34, -5.66, 0.25, 0.78, false);
  addGrainBarrel(-18.04, -5.46, 0.23, 0.64, true);
  // Galvanized feed scoop resting atop the closed tall barrel
  s.add(
    new THREE.CylinderGeometry(0.068, 0.055, 0.19, 10)
      .rotateZ(Math.PI / 2)
      .rotateY(0.45)
      .translate(-17.32, 0.85, -5.66),
    galvLight
  );
  m.box([0.12, 0.032, 0.032], [-17.44, 0.85, -5.72], oakDark, 0.45);
  // Galvanized feed bucket with wire bail seated beside pallet & tall barrel
  s.add(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 12).translate(-17.08, 0.15, -5.06), galvLight);
  m.add(
    new THREE.CylinderGeometry(0.145, 0.145, 0.03, 12).translate(-17.08, 0.27, -5.06),
    mashOchre
  );
  s.add(new THREE.TorusGeometry(0.155, 0.011, 6, 12, Math.PI).translate(-17.08, 0.3, -5.06), iron);
  // Leaning wooden-handled four-tine steel pitchfork propped against the shorter barrel
  m.beam([-18.34, 0.28, -5.1], [-18.06, 1.32, -5.42], 0.034, pine);
  s.box([0.04, 0.04, 0.34], [-18.34, 0.28, -5.1], iron, 0.35);
  for (const off of [-0.14, -0.045, 0.045, 0.14] as const) {
    s.beam([-18.34, 0.28, -5.1 + off], [-18.4, 0.02, -5.06 + off], 0.018, iron);
  }

  // 1e. Grainfield Headland Split-Rail Oak Fence & Open Wooden Harvest Gate Posts
  // along z = -28.6 (1.8 m clear of wheatfield soil at z = -30.4, clear of brick path x = 5.7).
  if (SHOW_EXTENDED_FARM_WAYSIDES) {
    const hfZ = -28.6;
    const leftFencePosts = [-15.6, -13.6, -11.6] as const;
    for (const fx of leftFencePosts) {
      m.box([0.12, 1.08, 0.12], [fx, 0.54, hfZ], oakDark);
    }
    for (const ry of [0.44, 0.86] as const) {
      m.box([6.08, 0.09, 0.055], [-12.6, ry, hfZ], oakWarm);
    }
    m.beam([-15.56, 0.12, hfZ], [-14.2, 0.84, hfZ], 0.06, pineDark);
    // Twin heavy chamfered oak harvest gate posts framing the 3.4 m wagon opening
    for (const gx of [-9.6, -6.2] as const) {
      m.box([0.18, 1.36, 0.18], [gx, 0.68, hfZ], oakDark);
      m.box([0.22, 0.06, 0.22], [gx, 1.38, hfZ], pineDark);
      m.add(
        new THREE.ConeGeometry(0.14, 0.12, 4).rotateY(Math.PI / 4).translate(gx, 1.46, hfZ),
        oakWarm
      );
    }
    // Right short split-rail fence wing (-6.2 to -1.8)
    for (const fx of [-4.0, -1.8] as const) {
      m.box([0.12, 1.08, 0.12], [fx, 0.54, hfZ], oakDark);
    }
    for (const ry of [0.44, 0.86] as const) {
      m.box([4.46, 0.09, 0.055], [-4.0, ry, hfZ], oakWarm);
    }
    // Open 5-bar oak harvest gate hinged at [-9.6, 0, -28.6] swung hospitably open toward the meadow
    const hgYaw = -0.92;
    const cosHg = Math.cos(hgYaw);
    const sinHg = Math.sin(hgYaw);
    const hgPt = (lx: number, ly: number, lz: number): [number, number, number] => [
      -9.6 + lx * cosHg + lz * sinHg,
      ly,
      hfZ - lx * sinHg + lz * cosHg,
    ];
    for (const lx of [0.1, 2.86] as const) {
      m.box([0.09, 1.12, 0.08], hgPt(lx, 0.62, 0), oakDark, hgYaw);
    }
    for (const ry of [0.24, 0.44, 0.64, 0.84, 1.04] as const) {
      m.box([2.84, 0.068, 0.042], hgPt(1.48, ry, 0), oakWarm, hgYaw);
    }
    m.beam(hgPt(0.14, 0.24, 0), hgPt(2.82, 1.02, 0), 0.048, oakWarm);
    for (const hy of [0.36, 0.94] as const) {
      s.box([0.38, 0.045, 0.06], hgPt(0.24, hy, 0), iron, hgYaw);
    }

    // 1f. Two-Wheeled Weathered-Oak Vintage Farm Hay-Cart loaded with golden tied wheat
    // sheaves & straw bales at [-9.2, 0, -17.4], yaw = 0.56 (center-left headland midground).
    const hcX = -9.2;
    const hcZ = -17.4;
    const hcYaw = 0.56;
    const cosHc = Math.cos(hcYaw);
    const sinHc = Math.sin(hcYaw);
    const hcPt = (lx: number, ly: number, lz: number): [number, number, number] => [
      hcX + lx * cosHc + lz * sinHc,
      ly,
      hcZ - lx * sinHc + lz * cosHc,
    ];
    // Twin spoked timber wheels with dark wrought-iron tires seated solidly on y = 0
    for (const wxSide of [-0.74, 0.74] as const) {
      const addWheelPart = (target: PlotGeometry, geom: THREE.BufferGeometry, col: string) => {
        geom.rotateY(Math.PI / 2);
        geom.translate(wxSide, 0.52, -0.08);
        geom.rotateY(hcYaw);
        geom.translate(hcX, 0, hcZ);
        target.add(geom, col);
      };
      addWheelPart(m, new THREE.TorusGeometry(0.47, 0.038, 7, 18), oakWarm);
      addWheelPart(s, new THREE.TorusGeometry(0.51, 0.016, 6, 18), iron);
      addWheelPart(
        m,
        new THREE.CylinderGeometry(0.082, 0.082, 0.16, 10).rotateX(Math.PI / 2),
        oakDark
      );
      addWheelPart(
        s,
        new THREE.CylinderGeometry(0.088, 0.088, 0.045, 10).rotateX(Math.PI / 2),
        iron
      );
      for (let sp = 0; sp < 8; sp += 1) {
        addWheelPart(
          m,
          new THREE.CylinderGeometry(0.02, 0.024, 0.42, 6)
            .translate(0, 0.22, 0)
            .rotateZ((sp * Math.PI) / 4),
          pine
        );
      }
    }
    // Iron axle, planked oak deck, slatted harvest side-rails & flared hay raves
    s.box([1.62, 0.07, 0.07], hcPt(0, 0.52, -0.08), iron, hcYaw);
    m.box([1.26, 0.08, 2.08], hcPt(0, 0.64, 0), oakDark, hcYaw);
    for (let p = -2; p <= 2; p += 1) {
      m.box([0.22, 0.03, 2.04], hcPt(p * 0.24, 0.69, 0), pine, hcYaw);
    }
    for (const sx of [-0.6, 0.6] as const) {
      const out = Math.sign(sx);
      for (const sz of [-0.94, -0.32, 0.32, 0.94] as const) {
        m.beam(hcPt(sx, 0.66, sz), hcPt(sx + out * 0.12, 1.24, sz), 0.052, oakDark);
      }
      for (const [ry, off] of [
        [0.86, 0.04],
        [1.06, 0.08],
        [1.22, 0.12],
      ] as const) {
        m.box([0.045, 0.075, 2.08], hcPt(sx + out * off, ry, 0), oakWarm, hcYaw);
      }
      // Resting front timber shafts sloping smoothly down onto a ground chock
      m.beam(hcPt(sx * 0.72, 0.6, 0.98), hcPt(sx * 0.62, 0.09, 2.42), 0.068, oakWarm);
    }
    // Timber resting chock under the shaft tips & rear slatted headboard
    m.box([0.92, 0.08, 0.16], hcPt(0, 0.04, 2.28), oakDark, hcYaw);
    for (const ry of [0.84, 1.06] as const) {
      m.box([1.24, 0.08, 0.045], hcPt(0, ry, -0.98), oakWarm, hcYaw);
    }
    // Golden rectangular straw bales in lower cart bed
    for (const [bz, col] of [
      [-0.5, strawGold],
      [0.18, strawShade],
    ] as const) {
      m.box([1.02, 0.44, 0.6], hcPt(0, 0.92, bz), col, hcYaw);
      for (const tx of [-0.26, 0.26] as const) {
        m.box([0.032, 0.46, 0.62], hcPt(tx, 0.92, bz), twine, hcYaw);
      }
    }
    // Six golden tied wheat sheaves heaped atop the cart bed
    const addWheatSheaf = (lx: number, ly: number, lz: number, pitch: number, roll: number) => {
      const p = hcPt(lx, ly, lz);
      const sheaf = (geom: THREE.BufferGeometry, col: string) => {
        geom.rotateX(pitch);
        geom.rotateZ(roll);
        geom.rotateY(hcYaw);
        geom.translate(p[0], p[1], p[2]);
        m.add(geom, col);
      };
      sheaf(new THREE.CylinderGeometry(0.11, 0.17, 0.44, 7).translate(0, -0.18, 0), strawShade);
      sheaf(new THREE.CylinderGeometry(0.19, 0.1, 0.48, 7).translate(0, 0.22, 0), strawGold);
      sheaf(new THREE.TorusGeometry(0.105, 0.02, 6, 10).rotateX(Math.PI / 2), twine);
      sheaf(
        new THREE.DodecahedronGeometry(0.19, 0).scale(1.05, 0.72, 1.05).translate(0, 0.48, 0),
        '#e2c16b'
      );
    };
    addWheatSheaf(-0.28, 1.24, -0.52, -0.34, 0.22);
    addWheatSheaf(0.26, 1.26, -0.46, -0.28, -0.24);
    addWheatSheaf(-0.22, 1.28, 0.16, 0.22, 0.18);
    addWheatSheaf(0.28, 1.24, 0.22, 0.3, -0.2);
    addWheatSheaf(0.02, 1.46, -0.14, -0.12, 0.08);
    addWheatSheaf(-0.04, 1.02, 0.74, 0.68, -0.1);
    // Loose straw wisps scattered beneath the cart wheels
    for (const [dx, dz, yaw] of [
      [-0.95, -0.4, 0.3],
      [0.92, 0.35, -0.5],
      [0.15, -1.18, 0.85],
      [-0.35, 1.25, -0.25],
    ] as const) {
      const wp = hcPt(dx, 0, dz);
      addStrawWisp(wp[0], wp[2], 0.4, hcYaw + yaw, dx > 0);
    }

    // 1g. Field-edge wildflower & crimson poppy clusters along the wheatfield border + cart verge
    const headlandClumps: readonly [number, number, number][] = [
      [-14.6, -27.8, 1],
      [-10.2, -27.9, 3],
      [-5.4, -28.0, 5],
      [-2.2, -27.7, 7],
      [-10.9, -18.6, 9],
    ];
    headlandClumps.forEach(([fx, fz, sd]) => addMeadowClump(fx, fz, sd, 'poppy'));
  }

  // 1h. Forged Farmyard Dusk Lantern Post beside pig pen / grainfield corner ([-14.35, 0, -8.85])
  addForgedLanternPost(-14.35, -8.85);

  // =========================================================================
  // 2. FARM COW PADDOCK CORNER & ROADSIDE DAIRY VERGE (r105-farm-cow-paddock.png)
  // =========================================================================

  // 2a. Covered Timber Pasture Hay-Feeder Shelter in open right-center pasture
  // at [11.35, 0, 14.35], yaw = -0.22 (3.6 m clear of Cow 2 [8, 13], 5.3 m clear of barn fence).
  const sfX = 11.35;
  const sfZ = 14.35;
  const sfYaw = -0.22;
  const cosSf = Math.cos(sfYaw);
  const sinSf = Math.sin(sfYaw);
  const sfPt = (lx: number, ly: number, lz: number): [number, number, number] => [
    sfX + lx * cosSf + lz * sinSf,
    ly,
    sfZ - lx * sinSf + lz * cosSf,
  ];
  if (HAY_HEAPS)
    feederTimber(m, sfPt, sfYaw, {
      dark: oakDark,
      warm: oakWarm,
      pale: pine,
      bar: pineDark,
      stone: stoneMoss,
    });
  // ART G10: the timber without grain goes when G10 is on for good
  const plain = m.parts.length;
  // Four mossy limestone plinth blocks & stout weathered-oak corner posts
  for (const dx of [-0.82, 0.82] as const) {
    for (const dz of [-0.52, 0.52] as const) {
      m.box([0.26, 0.14, 0.26], sfPt(dx, 0.07, dz), stoneMoss, sfYaw);
      m.box([0.11, 1.56, 0.11], sfPt(dx, 0.92, dz), oakDark, sfYaw);
      // Diagonal knee braces stiffening the shelter eaves
      m.beam(sfPt(dx, 1.32, dz), sfPt(dx - Math.sign(dx) * 0.34, 1.66, dz), 0.055, pineDark);
    }
  }
  // Eaves plates & end tie beams
  for (const dz of [-0.52, 0.52] as const) {
    m.box([1.86, 0.09, 0.09], sfPt(0, 1.68, dz), oakWarm, sfYaw);
  }
  for (const dx of [-0.82, 0.82] as const) {
    m.box([0.09, 0.09, 1.18], sfPt(dx, 1.68, 0), oakWarm, sfYaw);
    // King-post gable strut supporting ridge beam
    m.box([0.08, 0.48, 0.08], sfPt(dx, 1.94, 0), oakDark, sfYaw);
  }
  m.box([2.06, 0.09, 0.09], sfPt(0, 2.18, 0), oakDark, sfYaw);
  // Solid lower oak catch-trough crib & V-slatted hay rack
  m.box([1.62, 0.26, 0.74], sfPt(0, 0.44, 0), pine, sfYaw);
  m.box([1.66, 0.05, 0.78], sfPt(0, 0.58, 0), oakDark, sfYaw);
  for (const side of [-1, 1] as const) {
    m.box([1.68, 0.065, 0.065], sfPt(0, 1.18, side * 0.46), oakDark, sfYaw);
    for (let sl = -3; sl <= 3; sl += 1) {
      m.beam(
        sfPt(sl * 0.23, 0.56, side * 0.26),
        sfPt(sl * 0.23, 1.18, side * 0.46),
        0.044,
        pineDark
      );
    }
  }
  if (HAY_HEAPS) {
    m.parts.length = plain;
    m.parts.push(createHayHeap(HAY_RACKS.covered));
  }
  // ART G10: the lumps of hay go when G10 is on for good
  for (const [ox, oy, oz, sc, col] of [
    [-0.48, 0.9, 0, 0.34, strawShade],
    [0.0, 0.96, 0.02, 0.38, strawGold],
    [0.48, 0.9, -0.02, 0.34, strawShade],
    [-0.22, 1.12, 0.01, 0.26, strawGold],
    [0.24, 1.11, -0.01, 0.25, '#e0bf62'],
  ] as const) {
    if (HAY_HEAPS) break;
    const hp = sfPt(ox, oy, oz);
    m.add(
      new THREE.DodecahedronGeometry(sc, 1)
        .scale(1.14, 0.74, 0.88)
        .rotateY(sfYaw + ox)
        .translate(hp[0], hp[1], hp[2]),
      col
    );
  }
  // Pitched weathered-slate & timber shelter roof (two slopes meeting cleanly at y = 2.22)
  const sfPitch = 0.56;
  const addShelterRoof = (geom: THREE.BufferGeometry, col: string) => {
    geom.rotateY(sfYaw);
    geom.translate(sfX, 0, sfZ);
    m.add(geom, col);
  };
  for (const side of [-1, 1] as const) {
    addShelterRoof(
      new THREE.BoxGeometry(2.18, 0.065, 0.96)
        .rotateX(side * sfPitch)
        .translate(0, 1.94, side * 0.41),
      slateDark
    );
    // Overlapping slate course battens seated flush on both roof slopes
    for (const cOff of [-0.26, 0.0, 0.26] as const) {
      addShelterRoof(
        new THREE.BoxGeometry(2.2, 0.028, 0.16)
          .translate(0, 0.044, side * cOff)
          .rotateX(side * sfPitch)
          .translate(0, 1.94, side * 0.41),
        slateMid
      );
    }
    // Projecting timber gable bargeboards
    for (const gx of [-1.06, 1.06] as const) {
      addShelterRoof(
        new THREE.BoxGeometry(0.055, 0.1, 1.0)
          .rotateX(side * sfPitch)
          .translate(gx, 1.92, side * 0.41),
        oakDark
      );
    }
  }
  // Ridge cap timber board
  addShelterRoof(new THREE.BoxGeometry(2.24, 0.08, 0.14).translate(0, 2.22, 0), oakDark);
  // Scattered golden straw wisps around the shelter plinths
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + 0.2;
    const sp = sfPt(
      Math.cos(ang) * (1.05 + (i % 2) * 0.24),
      0,
      Math.sin(ang) * (0.78 + (i % 3) * 0.14)
    );
    addStrawWisp(sp[0], sp[2], 0.34, sfYaw + ang, i % 2 === 1);
  }

  // 2b. Riveted Galvanized Steel Cattle Watering Trough & Standpipe along the back-left /
  // north-east paddock fence at [-4.36, 0, 17.2] (strictly outside COW_WANDER_BOUNDS minX = -3.8).
  const wtX = -4.36;
  const wtZ = 17.2;
  // Dressed mossy flagstone splash pad & perimeter cobbles
  m.box([1.06, 0.045, 2.58], [wtX + 0.04, 0.0225, wtZ + 0.02], stoneMoss);
  for (const dz of [-0.84, 0, 0.84] as const) {
    m.box([0.96, 0.018, 0.76], [wtX + 0.04, 0.048, wtZ + 0.02 + dz], stoneLight);
  }
  for (const [dx, dz] of [
    [0.54, -1.1],
    [0.56, -0.35],
    [0.55, 0.42],
    [0.54, 1.15],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.11, 0)
        .scale(1.2, 0.44, 1.1)
        .translate(wtX + dx, 0.04, wtZ + dz),
      stoneDark
    );
  }
  // Riveted galvanized steel cattle trough body, rolled rim, stiffening ribs, and clear water
  const trZ = wtZ + 0.14;
  s.box([0.64, 0.54, 1.88], [wtX, 0.315, trZ], galvMid);
  s.box([0.7, 0.05, 1.94], [wtX, 0.585, trZ], galvLight);
  // Horizontal rivet-band collar & vertical side stiffening ribs
  s.box([0.67, 0.045, 1.91], [wtX, 0.34, trZ], galvDark);
  for (const rz of [-0.62, -0.2, 0.22, 0.64] as const) {
    s.box([0.68, 0.5, 0.045], [wtX, 0.315, trZ + rz], galvLight);
  }
  s.box([0.54, 0.036, 1.76], [wtX, 0.545, trZ], troughWater);
  // Weathered timber float-valve cover box at the -Z end of the trough
  const fvZ = wtZ - 0.96;
  m.box([0.6, 0.52, 0.42], [wtX, 0.305, fvZ], oakDark);
  m.add(new THREE.BoxGeometry(0.66, 0.055, 0.48).rotateX(-0.14).translate(wtX, 0.585, fvZ), pine);
  // Galvanized pasture standpipe clamped to an oak collar post with brass shutoff wheel
  const pstZ = wtZ - 1.32;
  m.box([0.1, 1.04, 0.1], [wtX - 0.28, 0.54, pstZ], oakDark);
  s.add(
    new THREE.CylinderGeometry(0.032, 0.036, 1.02, 10).translate(wtX - 0.16, 0.55, pstZ),
    galvMid
  );
  s.box([0.16, 0.035, 0.09], [wtX - 0.22, 0.42, pstZ], iron);
  s.box([0.16, 0.035, 0.09], [wtX - 0.22, 0.82, pstZ], iron);
  // Feed elbow entering the float-valve box + antique-brass shutoff valve wheel
  s.beam([wtX - 0.16, 0.96, pstZ], [wtX - 0.08, 0.56, fvZ - 0.16], 0.044, galvDark);
  s.add(
    new THREE.TorusGeometry(0.068, 0.015, 6, 12)
      .rotateX(Math.PI / 2)
      .translate(wtX - 0.16, 1.08, pstZ),
    brass
  );
  s.add(new THREE.CylinderGeometry(0.016, 0.016, 0.06, 8).translate(wtX - 0.16, 1.05, pstZ), brass);

  // 2c. Dairy Milk-Stand & Pasture Verge Craft beside the foreground milk-churn table
  // ([7.2, 0, 22.25]): pair of brushed-grey milking pails, wooden milk-crate with 6 glass
  // milk bottles, pressed mineral salt-lick post inside the fence corner, and 6 meadow clumps.
  const addMilkingPail = (px: number, pz: number, rTop: number, h: number) => {
    s.add(new THREE.CylinderGeometry(rTop, rTop * 0.78, h, 14).translate(px, h / 2, pz), galvLight);
    s.add(
      new THREE.TorusGeometry(rTop * 1.01, 0.012, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(px, h - 0.01, pz),
      galvDark
    );
    s.add(
      new THREE.CylinderGeometry(rTop * 0.9, rTop * 0.9, 0.025, 12).translate(px, h - 0.04, pz),
      milkCream
    );
    s.add(new THREE.TorusGeometry(rTop * 0.98, 0.009, 6, 14, Math.PI).translate(px, h, pz), iron);
  };
  addMilkingPail(8.36, 22.22, 0.16, 0.34);
  addMilkingPail(8.72, 22.02, 0.145, 0.3);

  // Weathered wooden milk-crate with 6 glass milk bottles on a mossy flagstone at [6.02, 0, 22.15]
  const mcX = 6.02;
  const mcZ = 22.15;
  const mcYaw = 0.16;
  const cosMc = Math.cos(mcYaw);
  const sinMc = Math.sin(mcYaw);
  const mcPt = (lx: number, ly: number, lz: number): [number, number, number] => [
    mcX + lx * cosMc + lz * sinMc,
    ly,
    mcZ - lx * sinMc + lz * cosMc,
  ];
  m.box([0.66, 0.04, 0.54], [mcX, 0.02, mcZ], stoneMoss, mcYaw);
  // Slatted oak dairy bottle crate (base, corner posts, side slats, bottle dividers)
  m.box([0.46, 0.028, 0.34], mcPt(0, 0.054, 0), pineDark, mcYaw);
  for (const dx of [-0.21, 0.21] as const) {
    for (const dz of [-0.15, 0.15] as const) {
      m.box([0.034, 0.22, 0.034], mcPt(dx, 0.16, dz), oakDark, mcYaw);
    }
    for (const ry of [0.1, 0.21] as const) {
      m.box([0.026, 0.06, 0.34], mcPt(dx, ry, 0), pine, mcYaw);
    }
  }
  for (const dz of [-0.155, 0.155] as const) {
    for (const ry of [0.1, 0.21] as const) {
      m.box([0.46, 0.06, 0.026], mcPt(0, ry, dz), pine, mcYaw);
    }
  }
  // Six dielectric cream-filled glass milk bottles with crimson dairy foil caps
  for (const bx of [-0.13, 0, 0.13] as const) {
    for (const bz of [-0.072, 0.072] as const) {
      const bp = mcPt(bx, 0, bz);
      s.add(
        new THREE.CylinderGeometry(0.042, 0.042, 0.14, 10).translate(bp[0], 0.138, bp[2]),
        milkCream
      );
      s.add(
        new THREE.CylinderGeometry(0.022, 0.042, 0.07, 10).translate(bp[0], 0.242, bp[2]),
        bottleGlass
      );
      s.add(
        new THREE.CylinderGeometry(0.025, 0.024, 0.028, 10).translate(bp[0], 0.288, bp[2]),
        foilRed
      );
    }
  }

  // Pressed mineral salt-lick block on a timber post inside the foreground fence corner
  // at [11.35, 0, 20.28] (strictly outside COW_WANDER_BOUNDS maxZ = 19.4, inside z = 21.0 fence).
  const slX = 11.35;
  const slZ = 20.28;
  m.box([0.32, 0.08, 0.32], [slX, 0.04, slZ], stoneMoss);
  m.box([0.14, 0.82, 0.14], [slX, 0.45, slZ], oakDark);
  m.box([0.34, 0.05, 0.34], [slX, 0.88, slZ], pine);
  m.box([0.24, 0.25, 0.24], [slX, 1.03, slZ], saltPink);
  m.box([0.22, 0.04, 0.22], [slX, 1.16, slZ], saltCap);
  // Small pitched timber rain-hood cap sheltering the salt-lick block
  for (const dx of [-0.15, 0.15] as const) {
    m.box([0.04, 0.42, 0.04], [slX + dx, 1.1, slZ], oakDark);
  }
  m.add(
    new THREE.BoxGeometry(0.46, 0.045, 0.26).rotateX(0.32).translate(slX, 1.35, slZ + 0.11),
    oakWarm
  );
  m.add(
    new THREE.BoxGeometry(0.46, 0.045, 0.26).rotateX(-0.32).translate(slX, 1.35, slZ - 0.11),
    oakWarm
  );

  // Six natural meadow wildflower & clover clusters hugging paddock fence posts and roadside verge
  const dairyMeadowClumps: readonly [number, number, number][] = [
    [7.85, 21.48, 2],
    [11.65, 21.54, 4],
    [3.6, 21.52, 6],
    [6.6, 20.42, 8],
    [-4.42, 14.2, 10],
    [8.75, 9.52, 12],
  ];
  dairyMeadowClumps.forEach(([fx, fz, sd]) => {
    // ART G1: the last clump goes for good; the cattle shelter stands there.
    if (sd === 12 && artOn('G1')) return;
    addMeadowClump(fx, fz, sd, 'pasture');
  });

  // 2d. Forged Pasture-Corner Dusk Lantern Post beside the cattle watering trough ([-4.45, 0, 19.65])
  addForgedLanternPost(-4.45, 19.65);

  const matte = m.finish();
  matte.name = 'farm-paddock-pigpen-craft-matte';
  const satin = s.finish();
  satin.name = 'farm-paddock-pigpen-craft-satin';
  return { matte, satin };
}

const FARM_PADDOCK_PIGPEN_CRAFT_GEOMETRIES = createFarmPaddockAndPigPenCraftGeometries();
const FARM_PADDOCK_PIGPEN_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const FARM_PADDOCK_PIGPEN_SATIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.46,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);
const FARM_PADDOCK_PIGPEN_LANTERN_LENS = (() => {
  const lens = new PlotGeometry();
  // Pig pen / grainfield corner forged dusk lantern post lens ([-14.35, 2.55, -8.85])
  lens.box([0.2, 0.26, 0.2], [-14.35, 2.55, -8.85], '#ffe6ba');
  // North-west pasture corner forged dusk lantern post lens ([-4.45, 2.55, 19.65])
  lens.box([0.2, 0.26, 0.2], [-4.45, 2.55, 19.65], '#ffe6ba');
  const g = lens.finish();
  g.name = 'farm-paddock-pigpen-lantern-lenses';
  return g;
})();

const FarmPaddockAndPigPenCraft: React.FC = React.memo(() => (
  <group name="farm-paddock-pigpen-craft-group">
    <mesh
      name="farm-paddock-pigpen-craft-matte"
      geometry={FARM_PADDOCK_PIGPEN_CRAFT_GEOMETRIES.matte}
      material={FARM_PADDOCK_PIGPEN_MATTE_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
    <mesh
      name="farm-paddock-pigpen-craft-satin"
      geometry={FARM_PADDOCK_PIGPEN_CRAFT_GEOMETRIES.satin}
      material={FARM_PADDOCK_PIGPEN_SATIN_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
    <mesh
      name="farm-paddock-pigpen-lantern-lenses"
      geometry={FARM_PADDOCK_PIGPEN_LANTERN_LENS}
      material={EXTERIOR_LAMP_LENS_MATERIAL}
      userData={{ noStaticBatch: true }}
      dispose={null}
    />
    <group position={[-14.35, 0.04, -8.85]}>
      <ExteriorLampPool radius={4.6} />
    </group>
    <group position={[-4.45, 0.04, 19.65]}>
      <ExteriorLampPool radius={4.4} />
    </group>
  </group>
));
FarmPaddockAndPigPenCraft.displayName = 'FarmPaddockAndPigPenCraft';

/**
 * Rural farmyard craft for the Windmill & Chicken Coop Paddock and the Sheep &
 * Horse Foreground Pasture. Built into two strictly dielectric merged meshes
 * (matte stone/timber/foliage/fabric/produce + satin iron/galvanized/brass/water)
 * plus a shared dusk lantern lens mesh, keeping FARM_REALM_GEOMETRY untouched
 * and staying clear of every animal wander bound, fence rail, and paved path.
 */
function createFarmWindmillAndPastureCraftGeometries(): {
  matte: THREE.BufferGeometry;
  satin: THREE.BufferGeometry;
} {
  const m = new PlotGeometry();
  const s = new PlotGeometry();

  // Matte dielectric palette (roughness 0.84, metalness 0)
  const oakDark = '#523b26';
  const oakWarm = '#755336';
  const pine = '#8d6c47';
  const pineDark = '#62482c';
  const graniteLight = '#a8a296';
  const graniteMid = '#8e887c';
  const graniteDark = '#69645a';
  const stoneMoss = '#787564';
  const stoneLight = '#a5a08f';
  const cotswoldWarm = '#b8a888';
  const cotswoldCap = '#ccc0a2';
  const cotswoldShade = '#96876b';
  const soilDark = '#3f2f23';
  const strawGold = '#d6b45a';
  const strawShade = '#bd9840';
  const twine = '#5c462b';
  const hempLight = '#b59a68';
  const hempDark = '#917749';
  const linenCream = '#e8dfc9';
  const linenOat = '#d1c2a1';
  const linenFlax = '#bfa980';
  const flourCream = '#f2ecdc';
  const wickerLight = '#b3894f';
  const wickerDark = '#876233';
  const eggCream = '#f3ebd8';
  const eggSpeckle = '#d4b48c';
  const eggBrown = '#a8764c';
  const blanketTerracotta = '#b54c33';
  const blanketCream = '#ede3ce';
  const blanketTrim = '#6e2c22';
  const leatherDark = '#4a2e1d';
  const pumpkinOrange = '#d86d22';
  const pumpkinDeep = '#b95318';
  const carrotOrange = '#e66c22';
  const turnipCream = '#ebe5d2';
  const turnipPurple = '#7d4478';
  const leafDark = '#29512b';
  const leafMid = '#3d6e39';
  const leafSage = '#587852';
  const ryeBlade = '#4c7738';
  const lavenderA = '#7d62a8';
  const lavenderB = '#9478bf';
  const poppyRed = '#c62d2a';
  const poppyCore = '#231c18';
  const daisyWhite = '#f5f2e8';
  const buttercup = '#e6bc2c';
  const cloverLilac = '#9476bd';
  const hollyhockRose = '#c23648';
  const hollyhockCoral = '#df6e4a';
  const hollyhockBlush = '#f0dfd0';
  const marigoldOrange = '#e68a1e';
  const marigoldGold = '#f0b528';

  // Satin dielectric palette (roughness 0.46, metalness 0)
  const iron = '#30363b';
  const galvLight = '#aeb7bc';
  const galvMid = '#8e989d';
  const galvDark = '#6f797e';
  const brass = '#b8933e';
  const brassBright = '#cfa94c';
  const waterTint = '#3a6c80';

  const makeLocalFrame = (cx: number, cz: number, yaw: number) => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cosY + lz * sinY,
      ly,
      cz - lx * sinY + lz * cosY,
    ];
    const addMatte = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(yaw);
      geom.translate(cx, 0, cz);
      m.add(geom, col);
    };
    const addSatin = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(yaw);
      geom.translate(cx, 0, cz);
      s.add(geom, col);
    };
    return { pt, addMatte, addSatin };
  };

  const addStrawWisp = (x: number, z: number, len: number, yaw: number, shade = false) => {
    if (HAY_HEAPS) m.parts.push(looseStraw(x, z, len, yaw, shade ? strawShade : strawGold));
    // ART G10: the stick goes when G10 is on for good
    else m.box([len, 0.016, 0.024], [x, 0.012, z], shade ? strawShade : strawGold, yaw);
  };

  const addTwineStrawBale = (bx: number, by: number, bz: number, yaw: number, col: string) => {
    if (layBale([bx, by, bz], [0.9, 0.42, 0.5], yaw)) return;
    m.box([0.9, 0.42, 0.5], [bx, by, bz], col, yaw);
    for (const off of [-0.24, 0.24] as const) {
      const ox = Math.cos(yaw) * off;
      const oz = -Math.sin(yaw) * off;
      m.box([0.032, 0.44, 0.52], [bx + ox, by, bz + oz], twine, yaw);
    }
  };

  const addPastureWildflowerClump = (cx: number, cz: number, seed: number) => {
    // Low mossy fieldstones anchoring the clump into pasture grass
    for (let i = 0; i < 3; i += 1) {
      const ang = (i / 3) * Math.PI * 2 + seed * 0.65;
      m.add(
        new THREE.DodecahedronGeometry(0.14 + (i % 2) * 0.035, 0)
          .scale(1.24, 0.46, 1.05)
          .rotateY(ang)
          .translate(cx + Math.cos(ang) * 0.26, 0.055, cz + Math.sin(ang) * 0.23),
        i % 2 === 0 ? stoneMoss : stoneLight
      );
    }
    // Faceted basal foliage clusters (strictly DodecahedronGeometry, zero smooth spheres)
    for (let k = 0; k < 6; k += 1) {
      const ang = (k / 6) * Math.PI * 2 + seed * 0.48;
      const rad = k === 0 ? 0.03 : 0.24 + (k % 2) * 0.09;
      const lx = cx + Math.cos(ang) * rad;
      const lz = cz + Math.sin(ang) * rad;
      m.add(
        new THREE.DodecahedronGeometry(0.14 + (k % 2) * 0.03, 0)
          .scale(1.16, 0.72, 1.08)
          .rotateY(ang)
          .translate(lx, 0.13 + (k % 2) * 0.03, lz),
        k % 3 === 0 ? leafDark : k % 3 === 1 ? leafMid : leafSage
      );
      // Angled meadow ryegrass blades
      const bladeH = 0.26 + ((k + seed) % 3) * 0.055;
      const bx = lx + Math.cos(ang + 0.45) * 0.055;
      const bz = lz + Math.sin(ang + 0.45) * 0.055;
      m.beam(
        [bx, 0.04, bz],
        [bx + Math.cos(ang) * 0.085, bladeH, bz + Math.sin(ang) * 0.085],
        0.02,
        ryeBlade
      );
      const bloomY = 0.31 + ((k + seed) % 3) * 0.045;
      if ((k + seed) % 4 === 0) {
        // Crimson poppy with dark core
        m.beam([lx, 0.12, lz], [lx, bloomY, lz], 0.015, leafMid);
        m.add(
          new THREE.DodecahedronGeometry(0.06, 0)
            .scale(1.18, 0.54, 1.18)
            .rotateY(ang)
            .translate(lx, bloomY + 0.018, lz),
          poppyRed
        );
        m.add(
          new THREE.DodecahedronGeometry(0.022, 0).translate(lx, bloomY + 0.042, lz),
          poppyCore
        );
      } else if ((k + seed) % 4 === 1) {
        // Golden buttercup
        m.add(new THREE.DodecahedronGeometry(0.048, 0).translate(lx, bloomY, lz), buttercup);
      } else if ((k + seed) % 4 === 2) {
        // White oxeye daisy with golden center
        m.add(
          new THREE.DodecahedronGeometry(0.054, 0)
            .scale(1.18, 0.48, 1.18)
            .translate(lx, bloomY, lz),
          daisyWhite
        );
        m.add(new THREE.DodecahedronGeometry(0.022, 0).translate(lx, bloomY + 0.02, lz), buttercup);
      } else {
        // Clover cone spike
        m.add(
          new THREE.ConeGeometry(0.036, 0.15, 5).translate(lx, bloomY + 0.035, lz),
          (k + seed) % 2 === 0 ? cloverLilac : lavenderB
        );
      }
    }
  };

  // =========================================================================
  // 1. FARM WINDMILL & CHICKEN COOP PADDOCK (r108-farm-windmill-coop.png)
  // =========================================================================

  // 1a. Carved Spare Granite Millstone & Wildflower Plinth in open green grass
  // between windmill base and signboard at [19.35, 0, -11.95], yaw = -0.42.
  const msX = 19.35;
  const msZ = -11.95;
  const msYaw = -0.42;
  const msF = makeLocalFrame(msX, msZ, msYaw);
  // Stepped mossy limestone plinth & back-rest curb seated solidly at y = 0
  m.box([1.14, 0.24, 0.64], msF.pt(0, 0.12, -0.14), stoneMoss, msYaw);
  m.box([1.2, 0.05, 0.7], msF.pt(0, 0.265, -0.14), stoneLight, msYaw);
  m.box([0.74, 0.22, 0.26], msF.pt(0, 0.39, -0.18), stoneMoss, msYaw);
  m.box([0.78, 0.04, 0.3], msF.pt(0, 0.51, -0.18), stoneLight, msYaw);
  // Corner limestone quoin relief & front stone chock block under the leaning millstone
  for (const qx of [-0.52, 0.52] as const) {
    m.box([0.14, 0.22, 0.14], msF.pt(qx, 0.11, 0.16), graniteDark, msYaw);
  }
  m.box([0.56, 0.075, 0.24], msF.pt(0, 0.0375, 0.32), graniteDark, msYaw);
  // Carved weathered granite spare millstone leaning back at 0.22 rad against plinth curb
  const msTilt = -0.22;
  const addMillstoneGeom = (target: PlotGeometry, geom: THREE.BufferGeometry, col: string) => {
    geom.rotateX(msTilt);
    geom.translate(0, 0.59, 0.2);
    geom.rotateY(msYaw);
    geom.translate(msX, 0, msZ);
    target.add(geom, col);
  };
  // Main dressed granite drum & chamfered front/rear bevel rings
  addMillstoneGeom(
    m,
    new THREE.CylinderGeometry(0.55, 0.55, 0.18, 20).rotateX(Math.PI / 2),
    graniteMid
  );
  addMillstoneGeom(
    m,
    new THREE.TorusGeometry(0.535, 0.034, 7, 20).translate(0, 0, 0.072),
    graniteLight
  );
  addMillstoneGeom(
    m,
    new THREE.TorusGeometry(0.535, 0.034, 7, 20).translate(0, 0, -0.072),
    graniteDark
  );
  // Eight radial carved stone grinding furrow ribs on the sunlit front face
  for (let fl = 0; fl < 8; fl += 1) {
    const ang = (fl / 8) * Math.PI * 2 + 0.2;
    addMillstoneGeom(
      m,
      new THREE.BoxGeometry(0.32, 0.032, 0.024).translate(0.32, 0, 0.095).rotateZ(ang),
      fl % 2 === 0 ? graniteLight : graniteDark
    );
  }
  // Recessed square spindle eye & satin forged-iron rynd bar
  addMillstoneGeom(m, new THREE.BoxGeometry(0.17, 0.17, 0.205), graniteDark);
  addMillstoneGeom(s, new THREE.BoxGeometry(0.22, 0.048, 0.215), iron);
  addMillstoneGeom(s, new THREE.BoxGeometry(0.06, 0.06, 0.22), iron);
  // Surrounding faceted lavender, crimson poppies & white oxeye daisies around plinth cheeks
  const msBorderSpots: readonly [number, number, number][] = [
    [-0.78, 0.18, 1],
    [-0.64, -0.44, 2],
    [0.04, -0.58, 3],
    [0.68, -0.38, 4],
    [0.78, 0.2, 5],
    [-0.44, 0.46, 6],
  ];
  msBorderSpots.forEach(([ox, oz, idx]) => {
    const p = msF.pt(ox, 0, oz);
    m.add(
      new THREE.DodecahedronGeometry(0.14 + (idx % 2) * 0.035, 0)
        .scale(1.25, 0.48, 1.05)
        .rotateY(idx * 0.9)
        .translate(p[0], 0.055, p[2]),
      idx % 2 === 0 ? stoneMoss : stoneLight
    );
    m.add(
      new THREE.DodecahedronGeometry(0.15 + (idx % 2) * 0.03, 0)
        .scale(1.16, 0.78, 1.08)
        .rotateY(idx * 0.7)
        .translate(p[0], 0.17, p[2]),
      idx % 3 === 0 ? leafDark : idx % 3 === 1 ? leafMid : leafSage
    );
    // Faceted lavender spike
    m.add(
      new THREE.ConeGeometry(0.034, 0.28 + (idx % 2) * 0.05, 5).translate(
        p[0] + 0.04,
        0.37,
        p[2] - 0.03
      ),
      idx % 2 === 0 ? lavenderA : lavenderB
    );
    // Alternating crimson poppies & white oxeye daisies
    if (idx % 2 === 1) {
      m.beam([p[0] - 0.04, 0.14, p[2] + 0.04], [p[0] - 0.06, 0.42, p[2] + 0.06], 0.015, leafMid);
      m.add(
        new THREE.DodecahedronGeometry(0.06, 0)
          .scale(1.18, 0.54, 1.18)
          .translate(p[0] - 0.06, 0.44, p[2] + 0.06),
        poppyRed
      );
      m.add(
        new THREE.DodecahedronGeometry(0.022, 0).translate(p[0] - 0.06, 0.464, p[2] + 0.06),
        poppyCore
      );
    } else {
      m.add(
        new THREE.DodecahedronGeometry(0.054, 0)
          .scale(1.18, 0.48, 1.18)
          .translate(p[0] - 0.05, 0.34, p[2] + 0.05),
        daisyWhite
      );
      m.add(
        new THREE.DodecahedronGeometry(0.022, 0).translate(p[0] - 0.05, 0.362, p[2] + 0.05),
        buttercup
      );
    }
  });

  // 1b. Chicken Coop Poultry-Yard Craft on the sunny +Z apron beside farm-coop.glb
  // (x in [11.55, 14.4], z in [-3.15, -1.95], strictly clear of coop, ramp & 5 chickens).
  // Rustic L-shaped split-rail poultry-yard corner guard rail
  const coopRailPosts: readonly [number, number][] = [
    [11.55, -1.95],
    [11.55, -3.15],
    [13.45, -3.15],
  ];
  for (const [rpx, rpz] of coopRailPosts) {
    m.box([0.095, 0.76, 0.095], [rpx, 0.38, rpz], oakDark);
    m.add(
      new THREE.ConeGeometry(0.068, 0.065, 4).rotateY(Math.PI / 4).translate(rpx, 0.79, rpz),
      oakWarm
    );
  }
  for (const ry of [0.3, 0.6] as const) {
    m.box([0.045, 0.075, 1.24], [11.55, ry, -2.55], oakWarm);
    m.box([1.94, 0.075, 0.045], [12.5, ry, -3.15], oakWarm);
  }
  // Weathered-oak poultry feed trough at [12.55, 0, -2.55], yaw = 0.08
  const ptX = 12.55;
  const ptZ = -2.55;
  const ptYaw = 0.08;
  const ptF = makeLocalFrame(ptX, ptZ, ptYaw);
  for (const lx of [-0.46, 0.46] as const) {
    m.beam(ptF.pt(lx, 0, -0.15), ptF.pt(lx, 0.34, 0), 0.042, oakDark);
    m.beam(ptF.pt(lx, 0, 0.15), ptF.pt(lx, 0.34, 0), 0.042, oakDark);
    m.box([0.045, 0.18, 0.24], ptF.pt(lx, 0.18, 0), pineDark, ptYaw);
  }
  // Sloped V-trough boards, top anti-roost dowel bar & golden cracked grain feed
  ptF.addMatte(
    new THREE.BoxGeometry(1.02, 0.18, 0.035).rotateX(0.42).translate(0, 0.17, 0.08),
    pine
  );
  ptF.addMatte(
    new THREE.BoxGeometry(1.02, 0.18, 0.035).rotateX(-0.42).translate(0, 0.17, -0.08),
    pine
  );
  m.box([0.96, 0.06, 0.16], ptF.pt(0, 0.11, 0), oakDark, ptYaw);
  m.box([0.92, 0.05, 0.15], ptF.pt(0, 0.22, 0), strawGold, ptYaw);
  ptF.addMatte(
    new THREE.CylinderGeometry(0.018, 0.018, 1.04, 8).rotateZ(Math.PI / 2).translate(0, 0.33, 0),
    oakDark
  );
  // Galvanized conical poultry water-fount on a mossy stone pad at [13.52, 0, -2.62]
  const wfX = 13.52;
  const wfZ = -2.62;
  m.add(new THREE.CylinderGeometry(0.28, 0.3, 0.045, 10).translate(wfX, 0.0225, wfZ), stoneMoss);
  s.add(new THREE.CylinderGeometry(0.23, 0.21, 0.075, 14).translate(wfX, 0.082, wfZ), galvMid);
  s.add(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 14).translate(wfX, 0.115, wfZ), waterTint);
  s.add(new THREE.CylinderGeometry(0.078, 0.165, 0.34, 14).translate(wfX, 0.27, wfZ), galvLight);
  s.add(
    new THREE.TorusGeometry(0.145, 0.012, 6, 14).rotateX(Math.PI / 2).translate(wfX, 0.17, wfZ),
    galvDark
  );
  s.add(new THREE.ConeGeometry(0.1, 0.095, 14).translate(wfX, 0.48, wfZ), galvDark);
  s.add(new THREE.TorusGeometry(0.065, 0.009, 6, 12, Math.PI).translate(wfX, 0.51, wfZ), iron);
  // Woven wicker egg-collecting basket brimming with speckled eggs on mossy stepping stone [14.08, 0, -2.28]
  const ebX = 14.08;
  const ebZ = -2.28;
  m.box([0.62, 0.045, 0.52], [ebX, 0.0225, ebZ], stoneMoss, -0.22);
  m.box([0.52, 0.016, 0.42], [ebX, 0.05, ebZ], stoneLight, -0.22);
  m.add(new THREE.CylinderGeometry(0.21, 0.155, 0.22, 12).translate(ebX, 0.165, ebZ), wickerLight);
  for (const wy of [0.1, 0.18, 0.265] as const) {
    const rBand = 0.16 + ((wy - 0.06) / 0.22) * 0.055;
    m.add(
      new THREE.TorusGeometry(rBand, 0.014, 6, 14).rotateX(Math.PI / 2).translate(ebX, wy, ebZ),
      wickerDark
    );
  }
  m.add(
    new THREE.TorusGeometry(0.205, 0.017, 6, 14, Math.PI).rotateY(0.35).translate(ebX, 0.27, ebZ),
    wickerDark
  );
  m.add(new THREE.CylinderGeometry(0.185, 0.185, 0.04, 10).translate(ebX, 0.25, ebZ), strawGold);
  const basketEggs: readonly [number, number, number, string][] = [
    [-0.075, 0.29, -0.055, eggCream],
    [0.015, 0.295, -0.07, eggSpeckle],
    [0.085, 0.29, -0.03, eggBrown],
    [-0.085, 0.29, 0.035, eggBrown],
    [0.0, 0.305, 0.005, eggCream],
    [0.075, 0.292, 0.055, eggSpeckle],
    [-0.025, 0.292, 0.085, eggCream],
    [0.045, 0.325, -0.02, eggSpeckle],
    [-0.04, 0.322, 0.025, eggBrown],
  ];
  for (const [ex, ey, ez, col] of basketEggs) {
    m.add(
      new THREE.IcosahedronGeometry(0.036, 1)
        .scale(1.0, 1.32, 1.0)
        .translate(ebX + ex, ey, ebZ + ez),
      col
    );
  }

  // 1c. Miller's Grain-Grading Bench tucked beside windmill flagstones at [16.55, 0, -19.35], yaw = 0.42
  const gbX = 16.55;
  const gbZ = -19.35;
  const gbYaw = 0.42;
  const gbF = makeLocalFrame(gbX, gbZ, gbYaw);
  // Dressed mossy flagstone apron seated solidly at y = 0
  m.box([1.68, 0.04, 0.94], [gbX, 0.02, gbZ], stoneMoss, gbYaw);
  m.box([1.56, 0.015, 0.84], [gbX, 0.045, gbZ], stoneLight, gbYaw);
  // Weathered-oak bench frame, lower slatted shelf & planked worktop
  for (const lx of [-0.62, 0.62] as const) {
    for (const lz of [-0.26, 0.26] as const) {
      m.box([0.075, 0.76, 0.075], gbF.pt(lx, 0.42, lz), oakDark, gbYaw);
    }
    m.box([0.06, 0.06, 0.56], gbF.pt(lx, 0.24, 0), pineDark, gbYaw);
  }
  for (const lz of [-0.25, 0.25] as const) {
    m.box([1.28, 0.06, 0.055], gbF.pt(0, 0.24, lz), pineDark, gbYaw);
  }
  for (const sz of [-0.16, 0, 0.16] as const) {
    m.box([1.24, 0.032, 0.13], gbF.pt(0, 0.275, sz), pine, gbYaw);
  }
  for (const tz of [-0.21, 0, 0.21] as const) {
    m.box([1.42, 0.048, 0.19], gbF.pt(0, 0.815, tz), oakWarm, gbYaw);
  }
  m.box([1.42, 0.095, 0.042], gbF.pt(0, 0.885, -0.3), oakDark, gbYaw);
  // Antique-brass balance scales on left of bench (lx = -0.40)
  const scLx = -0.4;
  const scBase = gbF.pt(scLx, 0.855, 0.02);
  s.add(
    new THREE.CylinderGeometry(0.085, 0.105, 0.035, 12).translate(scBase[0], scBase[1], scBase[2]),
    brass
  );
  s.add(
    new THREE.CylinderGeometry(0.018, 0.028, 0.34, 10).translate(
      scBase[0],
      scBase[1] + 0.18,
      scBase[2]
    ),
    brass
  );
  s.box([0.38, 0.022, 0.024], gbF.pt(scLx, 1.2, 0.02), brassBright, gbYaw);
  s.add(
    new THREE.OctahedronGeometry(0.026, 0).translate(scBase[0], scBase[1] + 0.37, scBase[2]),
    brassBright
  );
  for (const side of [-0.165, 0.165] as const) {
    const panP = gbF.pt(scLx + side, 0.99, 0.02);
    const armP = gbF.pt(scLx + side, 1.2, 0.02);
    s.beam([armP[0], armP[1], armP[2]], [panP[0], panP[1] + 0.02, panP[2] - 0.04], 0.008, brass);
    s.beam([armP[0], armP[1], armP[2]], [panP[0], panP[1] + 0.02, panP[2] + 0.04], 0.008, brass);
    s.add(
      new THREE.CylinderGeometry(0.072, 0.052, 0.024, 12).translate(panP[0], panP[1], panP[2]),
      brassBright
    );
  }
  const grainPan = gbF.pt(scLx + 0.165, 1.015, 0.02);
  m.add(
    new THREE.DodecahedronGeometry(0.045, 0)
      .scale(1.1, 0.55, 1.1)
      .translate(grainPan[0], grainPan[1], grainPan[2]),
    strawGold
  );
  // Shallow oak flour-grading tray & carved wooden flour scoop in bench center (lx = 0.04)
  m.box([0.36, 0.055, 0.28], gbF.pt(0.04, 0.865, 0.04), pineDark, gbYaw);
  m.box([0.3, 0.035, 0.22], gbF.pt(0.04, 0.885, 0.04), flourCream, gbYaw);
  gbF.addMatte(
    new THREE.CylinderGeometry(0.036, 0.032, 0.12, 8)
      .rotateZ(Math.PI / 2)
      .rotateY(0.45)
      .translate(0.05, 0.925, 0.06),
    pine
  );
  m.box([0.1, 0.024, 0.024], gbF.pt(-0.04, 0.93, 0.1), oakDark, gbYaw + 0.45);
  // Three tied linen grain sample bags on right of tabletop + two fuller sacks on lower shelf
  const sampleBags: readonly [number, number, number, string][] = [
    [0.34, 0.93, -0.06, linenCream],
    [0.5, 0.92, 0.04, linenOat],
    [0.38, 0.92, 0.12, linenFlax],
  ];
  for (const [bx, by, bz, col] of sampleBags) {
    const bp = gbF.pt(bx, by, bz);
    m.add(
      new THREE.DodecahedronGeometry(0.078, 1)
        .scale(1.0, 1.18, 0.92)
        .translate(bp[0], bp[1], bp[2]),
      col
    );
    m.add(
      new THREE.TorusGeometry(0.045, 0.011, 6, 10)
        .rotateX(Math.PI / 2)
        .translate(bp[0], by + 0.088, bp[2]),
      twine
    );
    m.add(new THREE.ConeGeometry(0.052, 0.06, 7).translate(bp[0], by + 0.125, bp[2]), col);
  }
  for (const [sx2, col] of [
    [-0.26, linenOat],
    [0.24, linenFlax],
  ] as const) {
    const sp = gbF.pt(sx2, 0.4, 0.02);
    m.add(
      new THREE.DodecahedronGeometry(0.18, 1)
        .scale(1.25, 0.65, 1.0)
        .rotateY(gbYaw + sx2)
        .translate(sp[0], sp[1], sp[2]),
      col
    );
  }

  // 1d. Cotswold-stone hollyhock & marigold border bed along windmill-to-coop verge
  // at [14.65, 0, -11.05], yaw = 0.34 (strictly clear of windmill, clump & CHICKEN_WANDER_BOUNDS).
  const cbX = 14.65;
  const cbZ = -11.05;
  const cbYaw = 0.34;
  const cbF = makeLocalFrame(cbX, cbZ, cbYaw);
  const cbLen = 2.45;
  const cbWid = 0.74;
  const cbH = 0.24;
  m.box([cbWid, cbH, cbLen], [cbX, cbH / 2, cbZ], cotswoldWarm, cbYaw);
  m.box([cbWid + 0.06, 0.045, cbLen + 0.06], [cbX, cbH + 0.02, cbZ], cotswoldCap, cbYaw);
  m.box([cbWid - 0.14, 0.065, cbLen - 0.14], [cbX, cbH + 0.042, cbZ], soilDark, cbYaw);
  for (let j = 0; j < 5; j += 1) {
    const jz = -cbLen * 0.42 + (j / 4) * (cbLen * 0.84);
    m.box([cbWid + 0.03, cbH * 0.74, 0.07], cbF.pt(0, cbH * 0.42, jz), cotswoldShade, cbYaw);
  }
  // Nine lush faceted foliage cushions, six tall cottage hollyhock spires & golden marigolds
  const cbBaseY = cbH + 0.075;
  for (let i = 0; i < 9; i += 1) {
    const frac = i / 8;
    const lz = -cbLen * 0.42 + frac * (cbLen * 0.84);
    const lx = i % 2 === 0 ? -0.11 : 0.12;
    const fp = cbF.pt(lx, cbBaseY + 0.08 + (i % 2) * 0.03, lz);
    m.add(
      new THREE.DodecahedronGeometry(0.155 + (i % 3) * 0.02, 0)
        .scale(1.16, 0.78, 1.18)
        .rotateY(i * 0.85)
        .translate(fp[0], fp[1], fp[2]),
      i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : leafSage
    );
    // Low bright marigold cushions edging the sunlit stone rim
    const mp = cbF.pt(lx + (lx > 0 ? 0.1 : -0.1), cbBaseY + 0.19, lz + 0.04);
    m.add(
      new THREE.DodecahedronGeometry(0.058, 0)
        .scale(1.15, 0.72, 1.15)
        .rotateY(i * 0.7)
        .translate(mp[0], mp[1], mp[2]),
      i % 2 === 0 ? marigoldOrange : marigoldGold
    );
    // Trailing lavender cones at alternating spots
    if (i % 2 === 1) {
      const lp = cbF.pt(lx - 0.06, cbBaseY + 0.29, lz - 0.05);
      m.add(
        new THREE.ConeGeometry(0.032, 0.25, 5).translate(lp[0], lp[1], lp[2]),
        i % 4 === 1 ? lavenderA : lavenderB
      );
    }
  }
  // Six tall English cottage hollyhock spires rising above the border
  const hollyhocks: readonly [number, number, number, string][] = [
    [-0.08, -0.92, 0.84, hollyhockRose],
    [0.06, -0.56, 0.96, hollyhockCoral],
    [-0.06, -0.18, 1.02, hollyhockBlush],
    [0.07, 0.18, 0.92, hollyhockRose],
    [-0.07, 0.56, 0.98, hollyhockCoral],
    [0.05, 0.92, 0.82, hollyhockBlush],
  ];
  hollyhocks.forEach(([hx, hz, spireH, bloomCol], hi) => {
    const baseP = cbF.pt(hx, cbBaseY + 0.04, hz);
    const tipP = cbF.pt(hx + (hi % 2 === 0 ? 0.03 : -0.03), cbBaseY + spireH, hz);
    m.beam(baseP, tipP, 0.022, leafMid);
    m.add(
      new THREE.ConeGeometry(0.03, 0.1, 5).translate(tipP[0], tipP[1] + 0.04, tipP[2]),
      leafSage
    );
    for (let b = 0; b < 5; b += 1) {
      const frac = 0.28 + b * 0.155;
      const ang = hi * 1.4 + b * 2.1;
      const bx = THREE.MathUtils.lerp(baseP[0], tipP[0], frac) + Math.cos(ang) * 0.048;
      const by = THREE.MathUtils.lerp(baseP[1], tipP[1], frac);
      const bz = THREE.MathUtils.lerp(baseP[2], tipP[2], frac) + Math.sin(ang) * 0.048;
      m.add(
        new THREE.DodecahedronGeometry(0.058 - b * 0.005, 0)
          .scale(1.15, 0.72, 1.15)
          .rotateY(ang)
          .translate(bx, by, bz),
        bloomCol
      );
    }
  });

  // =========================================================================
  // 2. FARM SHEEP & HORSE FOREGROUND PASTURE (r108-farm-sheep-horse-pasture.png)
  // =========================================================================

  // 2a. Weathered-Oak Pony Grooming Hitching Rail & Tack Station in open foreground-right
  // green pasture at [17.15, 0, 5.45], yaw = -0.34 (clear of cow fence, sheep, horse & chickens).
  const hrX = 17.15;
  const hrZ = 5.45;
  const hrYaw = -0.34;
  const hrF = makeLocalFrame(hrX, hrZ, hrYaw);
  // Twin mossy stone plinths, chamfered oak hitching posts & wrought-iron tie rings
  for (const px of [-1.16, 1.16] as const) {
    m.box([0.3, 0.14, 0.3], hrF.pt(px, 0.07, 0), stoneMoss, hrYaw);
    m.box([0.24, 0.04, 0.24], hrF.pt(px, 0.155, 0), stoneLight, hrYaw);
    m.box([0.14, 1.12, 0.14], hrF.pt(px, 0.72, 0), oakDark, hrYaw);
    hrF.addMatte(
      new THREE.ConeGeometry(0.11, 0.1, 4).rotateY(Math.PI / 4).translate(px, 1.33, 0),
      oakWarm
    );
    // Diagonal timber knee-brace & satin wrought-iron hitching ring
    m.beam(hrF.pt(px, 0.76, 0), hrF.pt(px - Math.sign(px) * 0.28, 1.05, 0), 0.05, pineDark);
    hrF.addSatin(new THREE.TorusGeometry(0.052, 0.012, 6, 12).translate(px, 0.92, 0.095), iron);
    s.box([0.04, 0.04, 0.06], hrF.pt(px, 0.94, 0.075), iron, hrYaw);
  }
  // Heavy rounded oak horizontal crossbar & lower rail
  hrF.addMatte(
    new THREE.CylinderGeometry(0.065, 0.065, 2.64, 10).rotateZ(Math.PI / 2).translate(0, 1.06, 0),
    oakWarm
  );
  m.box([2.28, 0.07, 0.055], hrF.pt(0, 0.42, 0), pineDark, hrYaw);
  // Coiled hemp lead-rope hung over left end of crossbar (lx = -0.76)
  for (let c = 0; c < 4; c += 1) {
    hrF.addMatte(
      new THREE.TorusGeometry(0.13 + (c % 2) * 0.008, 0.017, 6, 14)
        .rotateY(Math.PI / 2)
        .translate(-0.82 + c * 0.036, 0.96, 0),
      c % 2 === 0 ? hempLight : hempDark
    );
  }
  m.beam(hrF.pt(-0.76, 0.85, 0.08), hrF.pt(-0.72, 0.52, 0.1), 0.022, hempLight);
  const clipP = hrF.pt(-0.72, 0.49, 0.1);
  s.add(
    new THREE.CylinderGeometry(0.016, 0.012, 0.06, 8).translate(clipP[0], clipP[1], clipP[2]),
    brassBright
  );
  // Draped terracotta-and-cream woven horse blanket folded over crossbar (lx = +0.18)
  hrF.addMatte(
    new THREE.CylinderGeometry(0.082, 0.082, 0.78, 10)
      .rotateZ(Math.PI / 2)
      .translate(0.18, 1.07, 0),
    blanketTerracotta
  );
  for (const side of [-1, 1] as const) {
    hrF.addMatte(
      new THREE.BoxGeometry(0.78, 0.56, 0.034)
        .rotateX(side * -0.09)
        .translate(0.18, 0.79, side * 0.095),
      blanketTerracotta
    );
    // Cream woven border stripe & dark terracotta selvedge trim near bottom hem
    hrF.addMatte(
      new THREE.BoxGeometry(0.79, 0.075, 0.038)
        .rotateX(side * -0.09)
        .translate(0.18, 0.62, side * 0.112),
      blanketCream
    );
    hrF.addMatte(
      new THREE.BoxGeometry(0.79, 0.042, 0.038)
        .rotateX(side * -0.09)
        .translate(0.18, 0.535, side * 0.12),
      blanketTrim
    );
  }
  // Galvanized grooming bucket & oak curry brush on mossy stone slab at (lx = -0.76, lz = +0.48)
  m.box([0.74, 0.04, 0.58], hrF.pt(-0.76, 0.02, 0.48), stoneMoss, hrYaw);
  const bkP = hrF.pt(-0.88, 0.19, 0.46);
  s.add(
    new THREE.CylinderGeometry(0.16, 0.125, 0.3, 14).translate(bkP[0], bkP[1], bkP[2]),
    galvLight
  );
  s.add(
    new THREE.TorusGeometry(0.162, 0.011, 6, 14)
      .rotateX(Math.PI / 2)
      .translate(bkP[0], bkP[1] + 0.14, bkP[2]),
    galvDark
  );
  s.add(
    new THREE.CylinderGeometry(0.145, 0.145, 0.02, 12).translate(bkP[0], bkP[1] + 0.11, bkP[2]),
    waterTint
  );
  s.add(
    new THREE.TorusGeometry(0.158, 0.009, 6, 14, Math.PI)
      .rotateY(hrYaw)
      .translate(bkP[0], bkP[1] + 0.15, bkP[2]),
    iron
  );
  // Oak-backed oval grooming curry brush with leather hand-strap seated beside bucket
  m.box([0.16, 0.032, 0.095], hrF.pt(-0.56, 0.085, 0.52), oakWarm, hrYaw + 0.4);
  m.box([0.15, 0.03, 0.085], hrF.pt(-0.56, 0.056, 0.52), leatherDark, hrYaw + 0.4);
  m.box([0.045, 0.02, 0.105], hrF.pt(-0.56, 0.108, 0.52), leatherDark, hrYaw + 0.4);
  // Pair of twine-bound golden straw bales beside the right hitching post + loose straw wisps
  const bale1 = hrF.pt(1.56, 0.21, -0.16);
  const bale2 = hrF.pt(1.36, 0.21, 0.48);
  addTwineStrawBale(bale1[0], bale1[1], bale1[2], hrYaw + 0.22, strawGold);
  addTwineStrawBale(bale2[0], bale2[1], bale2[2], hrYaw - 0.18, strawShade);
  for (let w = 0; w < 10; w += 1) {
    const wp = hrF.pt(-1.1 + w * 0.34, 0, w % 2 === 0 ? 0.62 : -0.46);
    addStrawWisp(wp[0], wp[2], 0.32, hrYaw + w * 0.55, w % 2 === 1);
  }

  // 2b. Weathered-Oak Sheep Creep-Feeder filled with golden hay near outer sheep-yard verge
  // at [13.15, 0, 5.25], yaw = 0.22 (clear of sheep, east lavender border & cow fence).
  const scfX = 13.15;
  const scfZ = 5.25;
  const scfYaw = 0.22;
  const scfF = makeLocalFrame(scfX, scfZ, scfYaw);
  // Timber skid runners & 4 corner posts
  for (const lz of [-0.28, 0.28] as const) {
    m.box([1.54, 0.065, 0.085], scfF.pt(0, 0.0325, lz), oakDark, scfYaw);
    for (const lx of [-0.66, 0.66] as const) {
      m.box([0.08, 0.84, 0.08], scfF.pt(lx, 0.48, lz), oakDark, scfYaw);
    }
  }
  // Solid boarded lower oak catch-manger & angled V-slatted hay rack
  m.box([1.36, 0.2, 0.54], scfF.pt(0, 0.24, 0), pine, scfYaw);
  m.box([1.4, 0.045, 0.58], scfF.pt(0, 0.35, 0), oakDark, scfYaw);
  for (const side of [-1, 1] as const) {
    m.box([1.42, 0.06, 0.06], scfF.pt(0, 0.88, side * 0.34), oakWarm, scfYaw);
    for (let sl = -3; sl <= 3; sl += 1) {
      m.beam(
        scfF.pt(sl * 0.2, 0.34, side * 0.18),
        scfF.pt(sl * 0.2, 0.88, side * 0.34),
        0.036,
        pineDark
      );
    }
  }
  if (HAY_HEAPS) m.parts.push(createHayHeap(HAY_RACKS.sheep));
  // ART G10: the lumps of hay go when G10 is on for good
  const sheepHayMounds: readonly [number, number, number, number, string][] = [
    [-0.4, 0.62, 0, 0.26, strawShade],
    [0.0, 0.68, 0.01, 0.29, strawGold],
    [0.4, 0.62, -0.01, 0.26, strawShade],
    [-0.18, 0.81, 0, 0.21, strawGold],
    [0.2, 0.8, 0, 0.2, '#e2c168'],
  ];
  for (const [hx, hy, hz, r, col] of HAY_HEAPS ? [] : sheepHayMounds) {
    const hp = scfF.pt(hx, hy, hz);
    m.add(
      new THREE.DodecahedronGeometry(r, 1)
        .scale(1.16, 0.72, 0.86)
        .rotateY(scfYaw + hx)
        .translate(hp[0], hp[1], hp[2]),
      col
    );
  }
  for (let w = 0; w < 6; w += 1) {
    const ang = (w / 6) * Math.PI * 2 + 0.3;
    const wp = scfF.pt(Math.cos(ang) * 0.84, 0, Math.sin(ang) * 0.48);
    addStrawWisp(wp[0], wp[2], 0.3, scfYaw + ang, w % 2 === 1);
  }

  // 2c. Classic Wooden Single-Wheel Farm Wheelbarrow brimming with pumpkins, carrots & turnips
  // near the chicken-coop approach path at [14.35, 0, 0.85], yaw = 0.62.
  const wbX = 14.35;
  const wbZ = 0.85;
  const wbYaw = 0.62;
  const wbF = makeLocalFrame(wbX, wbZ, wbYaw);
  // Twin tapered oak handles, rear support legs with cross-brace & forged wheel brackets
  for (const hx of [-0.26, 0.26] as const) {
    m.beam(wbF.pt(hx * 0.58, 0.25, -0.68), wbF.pt(hx, 0.44, 0.96), 0.048, oakDark);
    m.box([0.052, 0.38, 0.052], wbF.pt(hx * 0.94, 0.19, 0.36), oakDark, wbYaw);
  }
  m.box([0.52, 0.045, 0.045], wbF.pt(0, 0.14, 0.36), pineDark, wbYaw);
  // Eight-spoke wooden front wheel with satin wrought-iron tire seated cleanly at y = 0
  wbF.addMatte(
    new THREE.TorusGeometry(0.22, 0.024, 7, 16).rotateY(Math.PI / 2).translate(0, 0.25, -0.68),
    oakWarm
  );
  wbF.addSatin(
    new THREE.TorusGeometry(0.244, 0.012, 6, 16).rotateY(Math.PI / 2).translate(0, 0.25, -0.68),
    iron
  );
  wbF.addMatte(
    new THREE.CylinderGeometry(0.048, 0.048, 0.11, 10)
      .rotateZ(Math.PI / 2)
      .translate(0, 0.25, -0.68),
    oakDark
  );
  for (let sp = 0; sp < 4; sp += 1) {
    wbF.addMatte(
      new THREE.BoxGeometry(0.024, 0.42, 0.028)
        .rotateX((sp * Math.PI) / 4)
        .translate(0, 0.25, -0.68),
      pine
    );
  }
  s.box([0.34, 0.032, 0.032], wbF.pt(0, 0.25, -0.68), iron, wbYaw);
  // Flared planked wooden barrow tray & soil/straw liner bed
  m.box([0.62, 0.05, 0.84], wbF.pt(0, 0.4, -0.04), oakDark, wbYaw);
  for (const side of [-1, 1] as const) {
    wbF.addMatte(
      new THREE.BoxGeometry(0.042, 0.32, 0.86)
        .rotateZ(side * -0.18)
        .translate(side * 0.33, 0.55, -0.04),
      pine
    );
  }
  wbF.addMatte(
    new THREE.BoxGeometry(0.68, 0.36, 0.042).rotateX(0.32).translate(0, 0.57, -0.49),
    oakWarm
  );
  wbF.addMatte(
    new THREE.BoxGeometry(0.62, 0.26, 0.042).rotateX(-0.18).translate(0, 0.53, 0.39),
    oakWarm
  );
  m.box([0.56, 0.12, 0.74], wbF.pt(0, 0.49, -0.04), soilDark, wbYaw);
  // Three ribbed orange harvest pumpkins with green stems
  const wbPumpkins: readonly [number, number, number, number, string][] = [
    [-0.14, 0.65, -0.16, 0.155, pumpkinOrange],
    [0.14, 0.64, -0.22, 0.135, pumpkinDeep],
    [-0.02, 0.72, 0.08, 0.14, pumpkinOrange],
  ];
  for (const [px, py, pz, pr, col] of wbPumpkins) {
    const pp = wbF.pt(px, py, pz);
    m.add(
      new THREE.DodecahedronGeometry(pr, 1).scale(1.16, 0.82, 1.16).translate(pp[0], pp[1], pp[2]),
      col
    );
    m.add(
      new THREE.CylinderGeometry(0.014, 0.022, 0.08, 6).translate(pp[0], pp[1] + pr * 0.92, pp[2]),
      leafDark
    );
  }
  // Bunch of five tapered orange carrots with feathery green crowns
  for (let c = 0; c < 5; c += 1) {
    const cx = 0.16 + (c % 2) * 0.07 - 0.03;
    const cy = 0.63 + Math.floor(c / 2) * 0.042;
    const cz = 0.12 + c * 0.045;
    wbF.addMatte(
      new THREE.ConeGeometry(0.028, 0.21, 6)
        .rotateX(1.32 + (c % 2) * 0.14)
        .rotateY(0.25 - c * 0.1)
        .translate(cx, cy, cz),
      carrotOrange
    );
    const lp = wbF.pt(cx, cy + 0.045, cz + 0.1);
    m.add(new THREE.ConeGeometry(0.032, 0.095, 5).translate(lp[0], lp[1], lp[2]), leafMid);
  }
  // Four plump cream-and-purple-top turnips with green leaf rosettes
  const wbTurnips: readonly [number, number, number][] = [
    [-0.2, 0.62, 0.18],
    [-0.08, 0.61, 0.28],
    [0.06, 0.61, 0.29],
    [-0.15, 0.68, 0.04],
  ];
  for (const [tx, ty, tz] of wbTurnips) {
    const tp = wbF.pt(tx, ty, tz);
    m.add(
      new THREE.DodecahedronGeometry(0.064, 1)
        .scale(1.06, 0.92, 1.06)
        .translate(tp[0], tp[1], tp[2]),
      turnipCream
    );
    m.add(
      new THREE.DodecahedronGeometry(0.048, 0)
        .scale(1.12, 0.56, 1.12)
        .translate(tp[0], tp[1] + 0.044, tp[2]),
      turnipPurple
    );
    m.add(new THREE.ConeGeometry(0.026, 0.075, 5).translate(tp[0], tp[1] + 0.082, tp[2]), leafDark);
  }

  // 2d. Six natural meadow wildflower & clover clusters across the open foreground pasture & fence line
  const foregroundPastureClumps: readonly [number, number, number][] = [
    [15.65, 8.35, 1],
    [17.95, 9.65, 3],
    [19.85, 7.85, 5],
    [15.25, 3.65, 7],
    [18.65, 2.35, 9],
    [11.95, 7.65, 11],
  ];
  foregroundPastureClumps.forEach(([fx, fz, sd]) => addPastureWildflowerClump(fx, fz, sd));

  // 2e. Forged Farm-Pasture Dusk Lantern Post illuminating hitching rail, wheelbarrow & coop approach
  // at [16.25, 0, 2.55] (paired with EXTERIOR_LAMP_LENS_MATERIAL + <ExteriorLampPool radius={4.6} />).
  const plX = 16.25;
  const plZ = 2.55;
  m.box([0.48, 0.12, 0.48], [plX, 0.06, plZ], stoneMoss);
  m.box([0.4, 0.045, 0.4], [plX, 0.142, plZ], stoneLight);
  s.add(new THREE.CylinderGeometry(0.115, 0.155, 0.2, 8).translate(plX, 0.26, plZ), iron);
  s.add(new THREE.CylinderGeometry(0.052, 0.075, 2.02, 8).translate(plX, 1.36, plZ), iron);
  s.box([0.3, 0.045, 0.3], [plX, 2.38, plZ], iron);
  for (const dx of [-0.12, 0.12] as const) {
    for (const dz of [-0.12, 0.12] as const) {
      s.box([0.024, 0.3, 0.024], [plX + dx, 2.55, plZ + dz], iron);
    }
  }
  s.box([0.34, 0.045, 0.34], [plX, 2.72, plZ], iron);
  s.add(new THREE.ConeGeometry(0.23, 0.18, 4).rotateY(Math.PI / 4).translate(plX, 2.82, plZ), iron);
  s.add(new THREE.OctahedronGeometry(0.042, 0).translate(plX, 2.94, plZ), brass);

  const matte = m.finish();
  matte.name = 'farm-windmill-pasture-craft-matte';
  const satin = s.finish();
  satin.name = 'farm-windmill-pasture-craft-satin';
  return { matte, satin };
}

const get_FARM_WINDMILL_PASTURE_CRAFT_GEOMETRIES = lazyGeometry(
  createFarmWindmillAndPastureCraftGeometries
);
const FARM_WINDMILL_PASTURE_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const FARM_WINDMILL_PASTURE_SATIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.46,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);
const FARM_WINDMILL_PASTURE_LANTERN_LENS = (() => {
  const lens = new PlotGeometry();
  // Farm-pasture forged dusk lantern post lens ([16.25, 2.55, 2.55])
  lens.box([0.2, 0.26, 0.2], [16.25, 2.55, 2.55], '#ffe6ba');
  const g = lens.finish();
  g.name = 'farm-windmill-pasture-lantern-lenses';
  return g;
})();

const FarmWindmillAndPastureCraft: React.FC = React.memo(() => {
  const FARM_WINDMILL_PASTURE_CRAFT_GEOMETRIES = get_FARM_WINDMILL_PASTURE_CRAFT_GEOMETRIES();
  return (
    <group name="farm-windmill-pasture-craft-group">
      <mesh
        name="farm-windmill-pasture-craft-matte"
        geometry={FARM_WINDMILL_PASTURE_CRAFT_GEOMETRIES.matte}
        material={FARM_WINDMILL_PASTURE_MATTE_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="farm-windmill-pasture-craft-satin"
        geometry={FARM_WINDMILL_PASTURE_CRAFT_GEOMETRIES.satin}
        material={FARM_WINDMILL_PASTURE_SATIN_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="farm-windmill-pasture-lantern-lenses"
        geometry={FARM_WINDMILL_PASTURE_LANTERN_LENS}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      <group position={[16.25, 0.04, 2.55]}>
        <ExteriorLampPool radius={4.6} />
      </group>
    </group>
  );
});
FarmWindmillAndPastureCraft.displayName = 'FarmWindmillAndPastureCraft';

/**
 * Rural farmyard craft for the Red Barn front barnyard / wheatfield lane mouth
 * and the Farmhouse -X end gable / kitchen-garden approach. Built into two
 * strictly dielectric static merged meshes (matte stone/timber/foliage/wicker
 * + satin wrought-iron/galvanized/brass/ceramic) plus a shared dusk lantern
 * lens mesh, keeping FARM_REALM_GEOMETRY untouched and staying clear of every
 * animal wander bound, barn door, existing prop, and paved walk.
 */
function createFarmBarnAndFarmhouseDetailCraftGeometries(): {
  matte: THREE.BufferGeometry;
  satin: THREE.BufferGeometry;
} {
  const m = new PlotGeometry();
  const s = new PlotGeometry();

  // Matte dielectric palette (roughness 0.84, metalness 0)
  const oakDark = '#523b26';
  const oakWarm = '#755336';
  const pine = '#8d6c47';
  const pineDark = '#62482c';
  const creamBright = '#f1ead8';
  const creamWarm = '#dbd0b8';
  const barnGreen = '#244736';
  const sageVent = '#4f6e52';
  const sageVentShade = '#3a543d';
  const ventBacking = '#242926';
  const stoneMoss = '#787564';
  const stoneLight = '#a8a293';
  const stoneDark = '#625f52';
  const limestoneSill = '#cfc6b1';
  const soilDark = '#3f2f23';
  const sisalLight = '#bfa36f';
  const sisalDark = '#987c4b';
  const twine = '#5c462b';
  const clayPot = '#b65d3d';
  const clayShade = '#93462c';
  const wickerLight = '#b58b50';
  const wickerDark = '#876233';
  const appleRed = '#c62f2b';
  const appleDeep = '#9c2220';
  const appleGreen = '#6e9f36';
  const appleGold = '#c4a63e';
  const leafDark = '#29512b';
  const leafMid = '#3d6e39';
  const leafSage = '#5b7c56';
  const ryeBlade = '#4c7738';
  const sunflowerGold = '#efb922';
  const sunflowerWarm = '#d9981c';
  const sunflowerCore = '#3c2818';
  const poppyRed = '#c82d2a';
  const poppyCore = '#231c18';
  const runnerScarlet = '#d63029';
  const runnerCoral = '#ea5338';
  const lavenderA = '#7d62a8';
  const lavenderB = '#9679c2';
  const driedLavender = '#6e588e';
  const foxgloveRose = '#b9447a';
  const foxgloveBlush = '#d87ea6';
  const buttercup = '#e6bc2c';
  const cloverLilac = '#9476bd';
  const daisyWhite = '#f4f0e4';

  // Satin dielectric palette (roughness 0.46, metalness 0)
  const iron = '#30363b';
  const galvLight = '#aeb7bc';
  const galvMid = '#8e989d';
  const galvDark = '#6f797e';
  const brass = '#b8933e';
  const milkCream = '#f4efe2';
  const jugGlaze = '#8a5d36';
  const jugStone = '#c8b290';

  const makeLocalFrame = (cx: number, cz: number, yaw: number) => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cosY + lz * sinY,
      ly,
      cz - lx * sinY + lz * cosY,
    ];
    return { pt };
  };

  // =========================================================================
  // 1. RED BARN FRONT BARNYARD & WHEATFIELD LANE (`Barn` at [0, 0, 0])
  // Measured barn.glb front +Z red plank face = 4.193, upper hayloft cream
  // lintel y in [5.96, 6.17], existing hoist beam y in [6.61, 6.83], cream
  // gable bargeboard peak at [0, 7.72].
  // =========================================================================

  // 1a. Painted Timber "MILLBROOK FARM" Crest Plaque & Wrought-Iron / Cream Barn Star Medallion
  // mounted 8 mm proud (back z = 4.201) of the red siding (z = 4.193).
  const barnWallZ = 4.201;
  // Crest Plaque centered right above hayloft lintel ([0, 6.38, 4.201], clear of hoist beam y >= 6.61)
  const plqY = 6.38;
  m.box([2.38, 0.36, 0.044], [0, plqY, barnWallZ + 0.022], creamWarm);
  m.box([2.24, 0.27, 0.016], [0, plqY, barnWallZ + 0.049], barnGreen);
  // Subtle cream inner border rails (staggered 6 mm proud of green field)
  for (const dy of [-0.115, 0.115] as const) {
    m.box([2.14, 0.018, 0.01], [0, plqY + dy, barnWallZ + 0.06], creamBright);
  }
  for (const dx of [-1.06, 1.06] as const) {
    m.box([0.018, 0.24, 0.01], [dx, plqY, barnWallZ + 0.06], creamBright);
  }
  // Forged iron corner straps & antique-brass rosettes anchoring the plaque to the gable
  for (const sx of [-1.14, 1.14] as const) {
    for (const sy of [-0.14, 0.14] as const) {
      s.box([0.1, 0.065, 0.018], [sx, plqY + sy, barnWallZ + 0.048], iron);
      s.add(
        new THREE.OctahedronGeometry(0.022, 0).translate(
          sx * 0.92,
          plqY + sy * 0.62,
          barnWallZ + 0.064
        ),
        brass
      );
    }
  }
  for (const sx of [-0.88, 0.88] as const) {
    s.add(
      new THREE.OctahedronGeometry(0.036, 0)
        .scale(1.25, 0.72, 0.5)
        .translate(sx, plqY, barnWallZ + 0.066),
      brass
    );
  }

  // Hero 5-Pointed Wrought-Iron & Cream Barn Star Medallion centered above hoist beam ([0, 7.22, 4.201])
  const starY = 7.22;
  m.add(
    new THREE.CylinderGeometry(0.32, 0.32, 0.022, 20)
      .rotateX(Math.PI / 2)
      .translate(0, starY, barnWallZ + 0.011),
    barnGreen
  );
  s.add(new THREE.TorusGeometry(0.335, 0.022, 8, 24).translate(0, starY, barnWallZ + 0.032), iron);
  s.add(new THREE.TorusGeometry(0.295, 0.01, 6, 20).translate(0, starY, barnWallZ + 0.03), brass);
  // Five crisp bevelled two-tone cream star points radiating cleanly from center
  for (let p = 0; p < 5; p += 1) {
    const a = Math.PI / 2 + (p * Math.PI * 2) / 5;
    const armLen = 0.29;
    const midR = 0.145;
    const mx = Math.cos(a) * midR;
    const my = starY + Math.sin(a) * midR;
    // Left sunlit ridge & right shaded ridge of each star point
    m.add(
      new THREE.ConeGeometry(0.066, armLen, 4)
        .scale(1.0, 1.0, 0.42)
        .rotateZ(a - Math.PI / 2)
        .translate(mx, my, barnWallZ + 0.044),
      p % 2 === 0 ? creamBright : creamWarm
    );
    // Forged wrought-iron cardinal rivets around outer iron ring
    const rx = Math.cos(a) * 0.335;
    const ry = starY + Math.sin(a) * 0.335;
    s.add(new THREE.OctahedronGeometry(0.018, 0).translate(rx, ry, barnWallZ + 0.056), iron);
  }
  s.add(
    new THREE.CylinderGeometry(0.068, 0.074, 0.026, 12)
      .rotateX(Math.PI / 2)
      .translate(0, starY, barnWallZ + 0.054),
    iron
  );
  s.add(new THREE.OctahedronGeometry(0.04, 0).translate(0, starY, barnWallZ + 0.072), brass);

  // 1b. Barn Front-Left Jamb Dairy Cluster: Pair of Galvanized Milk Pails, Three-Legged
  // Milking Stool & Coiled Sisal Rope (x in [-3.10, -2.30], z in [4.62, 5.65], strictly clear
  // of closed barn doors x >= -1.95, ladder x in [-3.72, -3.18], crate & hay-cart x <= -3.8).
  const addGalvMilkPail = (px: number, pz: number, rTop: number, h: number, bailYaw: number) => {
    s.add(new THREE.CylinderGeometry(rTop, rTop * 0.77, h, 14).translate(px, h / 2, pz), galvLight);
    s.add(
      new THREE.TorusGeometry(rTop * 1.01, 0.012, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(px, h - 0.01, pz),
      galvDark
    );
    s.add(
      new THREE.TorusGeometry(rTop * 0.87, 0.008, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(px, h * 0.45, pz),
      galvMid
    );
    s.add(
      new THREE.CylinderGeometry(rTop * 0.9, rTop * 0.9, 0.024, 12).translate(px, h - 0.036, pz),
      milkCream
    );
    s.add(
      new THREE.TorusGeometry(rTop * 0.98, 0.009, 6, 14, Math.PI)
        .rotateY(bailYaw)
        .translate(px, h, pz),
      iron
    );
  };
  addGalvMilkPail(-2.48, 4.92, 0.155, 0.33, 0.35);
  addGalvMilkPail(-2.82, 5.14, 0.14, 0.29, -0.45);

  // Three-legged wooden milking stool seated solidly on cobbles at [-2.58, 0, 5.48]
  const msX = -2.58;
  const msZ = 5.48;
  m.add(new THREE.CylinderGeometry(0.185, 0.18, 0.046, 14).translate(msX, 0.355, msZ), oakWarm);
  m.add(new THREE.CylinderGeometry(0.145, 0.145, 0.024, 12).translate(msX, 0.322, msZ), oakDark);
  for (let l = 0; l < 3; l += 1) {
    const a = (l * Math.PI * 2) / 3 + 0.42;
    const bA = ((l + 1) * Math.PI * 2) / 3 + 0.42;
    m.beam(
      [msX + Math.cos(a) * 0.145, 0, msZ + Math.sin(a) * 0.145],
      [msX + Math.cos(a) * 0.088, 0.34, msZ + Math.sin(a) * 0.088],
      0.036,
      oakDark
    );
    // Horizontal stretcher rung tying the splayed legs together
    m.beam(
      [msX + Math.cos(a) * 0.125, 0.12, msZ + Math.sin(a) * 0.125],
      [msX + Math.cos(bA) * 0.125, 0.12, msZ + Math.sin(bA) * 0.125],
      0.02,
      pineDark
    );
  }

  // Coiled sisal farm rope resting neatly beside the left barn jamb ([-2.94, 0, 4.72])
  const rpX = -2.94;
  const rpZ = 4.72;
  const ropeRings: readonly [number, number, number][] = [
    [0.2, 0.026, 0.026],
    [0.185, 0.072, 0.025],
    [0.165, 0.116, 0.024],
    [0.142, 0.156, 0.022],
  ];
  ropeRings.forEach(([rad, ry, tube], idx) => {
    m.add(
      new THREE.TorusGeometry(rad, tube, 7, 16).rotateX(Math.PI / 2).translate(rpX, ry, rpZ),
      idx % 2 === 0 ? sisalLight : sisalDark
    );
  });
  m.beam([rpX + 0.16, 0.024, rpZ + 0.12], [rpX + 0.34, 0.022, rpZ + 0.24], 0.032, sisalLight);

  // Forged Iron Barn-Door Tie-Back Hooks & Mossy Stone Door-Stops flanking both lower jambs
  for (const side of [-1, 1] as const) {
    // Forged iron tie-back hook mounted 8 mm proud on red siding just outside each cream jamb
    const hx = side * 2.36;
    const hy = 0.94;
    s.box([0.1, 0.18, 0.018], [hx, hy, barnWallZ + 0.009], iron);
    s.beam([hx, hy, barnWallZ + 0.015], [hx, hy, barnWallZ + 0.19], 0.026, iron);
    s.beam(
      [hx, hy, barnWallZ + 0.19],
      [hx + side * 0.07, hy + 0.08, barnWallZ + 0.21],
      0.022,
      iron
    );
    s.add(
      new THREE.TorusGeometry(0.042, 0.01, 6, 12).translate(hx, hy - 0.055, barnWallZ + 0.04),
      iron
    );
    // Mossy dressed limestone door-stop block with resting iron lifting ring beside lower jamb cheek
    const dsX = side * 2.26;
    const dsZ = 4.56;
    m.box([0.28, 0.2, 0.24], [dsX, 0.1, dsZ], stoneMoss);
    m.box([0.25, 0.04, 0.21], [dsX, 0.22, dsZ], stoneLight);
    s.add(
      new THREE.TorusGeometry(0.052, 0.011, 6, 12).rotateX(Math.PI / 2).translate(dsX, 0.248, dsZ),
      iron
    );
    s.box([0.045, 0.022, 0.045], [dsX, 0.246, dsZ - 0.042], iron);
  }

  // 1c. Two Dry-Stone Farmyard Sunflower, Poppy & Lavender Corner Beds flanking the mouth
  // of the stone lane leading out to the wheatfield (`FARM_REALM_PATHS[0]` x in [6.4, 9.6],
  // z in [-28.2, -7.5]): West bed [5.48, 0, -6.92], East bed [10.42, 0, -8.55].
  const addSunflower = (sx: number, baseY: number, sz: number, stemH: number, faceYaw: number) => {
    // Sturdy green stalk + twin faceted broad leaves
    m.beam([sx, baseY, sz], [sx, baseY + stemH, sz], 0.028, leafMid);
    for (const [lyFrac, side] of [
      [0.36, -1],
      [0.62, 1],
    ] as const) {
      const lx = sx + Math.cos(faceYaw + side * 0.9) * 0.11;
      const lz = sz + Math.sin(faceYaw + side * 0.9) * 0.11;
      m.add(
        new THREE.DodecahedronGeometry(0.095, 0)
          .scale(1.3, 0.45, 0.95)
          .rotateY(faceYaw + side * 0.8)
          .translate(lx, baseY + stemH * lyFrac, lz),
        side < 0 ? leafDark : leafMid
      );
    }
    // Sunflower head slightly nodded forward toward the yard (+Z / faceYaw)
    const headY = baseY + stemH + 0.04;
    const addHead = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateX(0.24);
      geom.rotateY(faceYaw);
      geom.translate(sx, headY, sz);
      m.add(geom, col);
    };
    addHead(
      new THREE.CylinderGeometry(0.088, 0.072, 0.042, 10).rotateX(Math.PI / 2),
      sunflowerCore
    );
    addHead(
      new THREE.CylinderGeometry(0.11, 0.08, 0.026, 10)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.022),
      leafDark
    );
    for (let pt = 0; pt < 10; pt += 1) {
      const pa = (pt / 10) * Math.PI * 2;
      addHead(
        new THREE.DodecahedronGeometry(0.042, 0)
          .scale(0.62, 1.55, 0.36)
          .rotateZ(pa - Math.PI / 2)
          .translate(Math.cos(pa) * 0.125, Math.sin(pa) * 0.125, 0.008),
        pt % 2 === 0 ? sunflowerGold : sunflowerWarm
      );
    }
  };

  const addLaneMouthStoneBed = (
    bx: number,
    bz: number,
    width: number,
    length: number,
    wallH: number,
    seed: number,
    sunflowerSpots: readonly (readonly [number, number, number, number])[]
  ) => {
    // Stepped dry-stone masonry wall, dressed coping rim, stone quoins & proud compost soil
    m.box([width, wallH, length], [bx, wallH / 2, bz], stoneMoss);
    m.box([width + 0.07, 0.05, length + 0.07], [bx, wallH + 0.025, bz], stoneLight);
    m.box([width - 0.14, 0.075, length - 0.14], [bx, wallH + 0.045, bz], soilDark);
    const courseJoints = Math.max(2, Math.round(length / 0.48));
    for (let j = 0; j < courseJoints; j += 1) {
      const jz = bz - length / 2 + ((j + 0.5) / courseJoints) * length;
      m.box([width + 0.03, wallH * 0.68, 0.065], [bx, wallH * 0.44, jz], stoneDark);
    }
    const baseY = wallH + 0.08;
    // Tall farmyard sunflowers rising at back of bed
    for (const [ox, oz, sh, fyaw] of sunflowerSpots) {
      addSunflower(bx + ox, baseY, bz + oz, sh, fyaw);
    }
    // Lush faceted basal foliage, crimson field poppies & 5-sided lavender spikes
    const count = Math.max(6, Math.round((width + length) * 3.2));
    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const lz = bz - length * 0.38 + t * (length * 0.76);
      const lx = bx + ((i + seed) % 2 === 0 ? -0.24 : 0.24) * (width * 0.85);
      const rad = 0.145 + ((i + seed) % 3) * 0.022;
      const yaw = (i + seed) * 0.9;
      m.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(1.16, 0.76, 1.14)
          .rotateY(yaw)
          .translate(lx, baseY + 0.08 + ((i + seed) % 2) * 0.035, lz),
        (i + seed) % 3 === 0 ? leafDark : (i + seed) % 3 === 1 ? leafMid : leafSage
      );
      if ((i + seed) % 2 === 0) {
        // 5-sided lavender spike
        m.add(
          new THREE.ConeGeometry(0.035, 0.29 + ((i + seed) % 3) * 0.04, 5).translate(
            lx + 0.03,
            baseY + 0.29,
            lz - 0.03
          ),
          (i + seed) % 4 === 0 ? lavenderA : lavenderB
        );
      } else {
        // Crimson field poppy on slender green stem
        const py = baseY + 0.33 + ((i + seed) % 2) * 0.06;
        m.beam([lx, baseY + 0.06, lz], [lx - 0.02, py, lz + 0.02], 0.015, leafMid);
        m.add(
          new THREE.DodecahedronGeometry(0.062, 0)
            .scale(1.18, 0.55, 1.18)
            .rotateY(yaw)
            .translate(lx - 0.02, py + 0.02, lz + 0.02),
          poppyRed
        );
        m.add(
          new THREE.DodecahedronGeometry(0.023, 0).translate(lx - 0.02, py + 0.045, lz + 0.02),
          poppyCore
        );
      }
    }
  };
  if (SHOW_EXTENDED_FARM_WAYSIDES) {
    addLaneMouthStoneBed(5.48, -6.92, 1.24, 0.88, 0.28, 1, [
      [-0.3, -0.18, 1.08, 0.22],
      [0.08, -0.22, 1.24, 0.05],
      [0.36, -0.12, 0.98, -0.18],
    ]);
    addLaneMouthStoneBed(10.42, -8.55, 1.12, 2.05, 0.28, 5, [
      [0.24, -0.62, 1.18, -0.35],
      [0.28, -0.14, 1.32, -0.22],
      [0.22, 0.36, 1.12, -0.12],
      [0.2, 0.72, 0.96, -0.28],
    ]);
  }

  // 1d. Weathered Spoked Wooden Wagon Wheel Leaning Against the Mossy Lower-Left Paddock
  // Corner Fence Post ([-5.0, 0, 9.0]), with buttercup & clover tufts ([-5.16, 0, 8.80],
  // strictly clear of hay-cart [-4.55, 6.65], hay feeder [0.8, 9.72], cows, & lantern [-2.75, 8.32]).
  const wwX = -5.16;
  const wwZ = 8.8;
  const wwYaw = 0.62;
  const wwTilt = 0.24;
  const addWagonWheelGeom = (target: PlotGeometry, geom: THREE.BufferGeometry, col: string) => {
    geom.rotateX(wwTilt);
    geom.translate(0, 0.565, 0);
    geom.rotateY(wwYaw);
    geom.translate(wwX, 0, wwZ);
    target.add(geom, col);
  };
  // Low mossy stone chock seating the wheel tire cleanly at y = 0
  m.box([0.48, 0.055, 0.22], [-5.24, 0.0275, 8.69], stoneMoss, wwYaw);
  // Wooden felloe rim, satin rusted-iron outer tire band, turned oak nave hub, iron hub bands & 10 spokes
  addWagonWheelGeom(m, new THREE.TorusGeometry(0.54, 0.044, 8, 20), oakWarm);
  addWagonWheelGeom(s, new THREE.TorusGeometry(0.582, 0.015, 6, 20), iron);
  addWagonWheelGeom(
    m,
    new THREE.CylinderGeometry(0.11, 0.11, 0.24, 12).rotateX(Math.PI / 2),
    oakDark
  );
  for (const hz of [-0.085, 0.085] as const) {
    addWagonWheelGeom(s, new THREE.TorusGeometry(0.112, 0.012, 6, 14).translate(0, 0, hz), iron);
  }
  for (let sp = 0; sp < 5; sp += 1) {
    addWagonWheelGeom(
      m,
      new THREE.BoxGeometry(0.032, 1.04, 0.034).rotateZ((sp * Math.PI) / 5),
      sp % 2 === 0 ? pine : oakWarm
    );
  }
  // Mossy corner stones + faceted buttercup & lilac/white clover tufts around wheel & fence post
  const cornerTufts: readonly [number, number, number][] = [
    [-5.68, 8.95, 1],
    [-5.12, 8.46, 3],
    [-4.72, 8.74, 5],
  ];
  for (const [cx, cz, sd] of cornerTufts) {
    m.add(
      new THREE.DodecahedronGeometry(0.145, 0)
        .scale(1.26, 0.48, 1.06)
        .rotateY(sd)
        .translate(cx, 0.055, cz),
      sd % 2 === 0 ? stoneLight : stoneMoss
    );
    for (let k = 0; k < 4; k += 1) {
      const ang = (k / 4) * Math.PI * 2 + sd * 0.6;
      const rad = k === 0 ? 0.04 : 0.22;
      const lx = cx + Math.cos(ang) * rad;
      const lz = cz + Math.sin(ang) * rad;
      m.add(
        new THREE.DodecahedronGeometry(0.125 + (k % 2) * 0.025, 0)
          .scale(1.16, 0.72, 1.08)
          .rotateY(ang)
          .translate(lx, 0.13, lz),
        k % 2 === 0 ? leafDark : leafMid
      );
      m.beam(
        [lx, 0.04, lz],
        [lx + Math.cos(ang) * 0.07, 0.28 + (k % 2) * 0.05, lz + Math.sin(ang) * 0.07],
        0.018,
        ryeBlade
      );
      if (k % 2 === 0) {
        m.add(new THREE.DodecahedronGeometry(0.046, 0).translate(lx, 0.29, lz), buttercup);
      } else {
        m.add(
          new THREE.ConeGeometry(0.034, 0.14, 5).translate(lx, 0.31, lz),
          (k + sd) % 2 === 0 ? cloverLilac : daisyWhite
        );
      }
    }
  }

  // =========================================================================
  // 2. FARMHOUSE END GABLE & KITCHEN-GARDEN APPROACH (`Farmhouse` at [-10, 0, 12])
  // Measured farmhouse.glb -X bare cream plaster gable face = -12.781,
  // -X roof verge overhang reaches x = -13.000 with apex at [-13.000, 4.968, 12.000].
  // =========================================================================

  // 2a. Sage-Green Louvered Attic Gable Vent with Cream Stone Sill (mounted 6 mm proud of
  // -X plaster wall at x = -12.787, centered at z = 12.00, y = 3.60), Decorative Timber
  // Gable Bargeboard Finial at the -X roof apex, Hanging Herb-Drying Rack & Trio of
  // Wall-Mounted Terracotta Herb Pots beside the downpipe corner (z in [13.64, 14.52]).
  const fhWallX = -12.787; // 6 mm proud of measured -12.781 farmhouse.glb -X gable plaster face
  const ventY = 3.6;
  const ventZ = 12.0;
  // Recessed dark backing, cream outer casing, projecting dressed limestone sill & pitched drip hood
  m.box([0.016, 0.66, 0.64], [fhWallX - 0.008, ventY, ventZ], ventBacking);
  for (const dz of [-0.35, 0.35] as const) {
    m.box([0.052, 0.78, 0.085], [fhWallX - 0.026, ventY, ventZ + dz], creamWarm);
  }
  m.box([0.056, 0.085, 0.8], [fhWallX - 0.028, ventY + 0.365, ventZ], creamWarm);
  m.box([0.13, 0.075, 0.92], [fhWallX - 0.065, ventY - 0.405, ventZ], limestoneSill);
  m.box([0.11, 0.032, 0.88], [fhWallX - 0.055, ventY - 0.452, ventZ], stoneLight);
  // Sage-green inner surround, central vertical mullion & 6 rain-shedding angled louver slats
  for (const dz of [-0.295, 0, 0.295] as const) {
    m.box([0.036, 0.66, dz === 0 ? 0.044 : 0.055], [fhWallX - 0.036, ventY, ventZ + dz], sageVent);
  }
  m.box([0.04, 0.052, 0.64], [fhWallX - 0.038, ventY + 0.31, ventZ], sageVent);
  m.box([0.04, 0.052, 0.64], [fhWallX - 0.038, ventY - 0.31, ventZ], sageVent);
  for (let sl = 0; sl < 6; sl += 1) {
    const sy = ventY - 0.22 + sl * 0.088;
    m.add(
      new THREE.BoxGeometry(0.055, 0.02, 0.56).rotateZ(0.42).translate(fhWallX - 0.034, sy, ventZ),
      sl % 2 === 0 ? sageVent : sageVentShade
    );
  }
  // Subtle pitched slate-and-cream weather hood cap over the attic vent
  m.add(
    new THREE.BoxGeometry(0.11, 0.04, 0.46)
      .rotateX(0.32)
      .translate(fhWallX - 0.055, ventY + 0.46, ventZ + 0.2),
    oakDark
  );
  m.add(
    new THREE.BoxGeometry(0.11, 0.04, 0.46)
      .rotateX(-0.32)
      .translate(fhWallX - 0.055, ventY + 0.46, ventZ - 0.2),
    oakDark
  );

  // Decorative Timber Gable Bargeboard Trim, Scalloped Collar-Tie & Roof-Apex Finial
  // seated flush at the measured -X roof verge apex ([-13.000, 4.968, 12.000])
  const finX = -12.97;
  const apexY = 4.96;
  // Twin pitched scalloped oak gable bargeboard strips hugging the upper roof verge
  m.beam([finX, apexY - 0.02, 12.0], [finX, 3.86, 10.82], 0.072, oakDark);
  m.beam([finX, apexY - 0.02, 12.0], [finX, 3.86, 13.18], 0.072, oakDark);
  // Horizontal carved collar-tie beam & diagonal queen braces spanning under the apex
  m.box([0.06, 0.085, 1.32], [finX + 0.015, 4.38, 12.0], oakWarm);
  m.beam([finX + 0.015, 4.38, 11.72], [finX + 0.015, 4.68, 12.0], 0.042, oakWarm);
  m.beam([finX + 0.015, 4.38, 12.28], [finX + 0.015, 4.68, 12.0], 0.042, oakWarm);
  // Turned oak king-post finial with lower carved acorn drop & upper wrought-iron/brass spire
  m.box([0.075, 0.86, 0.075], [finX, 4.56, 12.0], oakDark);
  m.add(
    new THREE.ConeGeometry(0.052, 0.14, 6).rotateX(Math.PI).translate(finX, 4.07, 12.0),
    oakWarm
  );
  m.add(new THREE.CylinderGeometry(0.036, 0.052, 0.34, 8).translate(finX, 5.14, 12.0), oakDark);
  s.add(new THREE.CylinderGeometry(0.012, 0.02, 0.24, 6).translate(finX, 5.4, 12.0), iron);
  s.add(new THREE.OctahedronGeometry(0.044, 0).translate(finX, 5.32, 12.0), brass);

  // Wooden Hanging Herb-Drying Rack (bundles of dried lavender & rosemary) mounted 6 mm proud
  // on the -X gable wall beside the +Z / downpipe corner (z in [13.64, 14.52], y in [1.80, 2.36])
  const rackZ = 14.08;
  const rackY = 2.3;
  m.box([0.042, 0.1, 0.96], [fhWallX - 0.021, rackY, rackZ], oakDark);
  for (const dz of [-0.38, 0.38] as const) {
    s.box([0.14, 0.034, 0.034], [fhWallX - 0.08, rackY - 0.01, rackZ + dz], iron);
    s.beam(
      [fhWallX - 0.02, rackY - 0.12, rackZ + dz],
      [fhWallX - 0.13, rackY - 0.01, rackZ + dz],
      0.02,
      iron
    );
  }
  m.add(
    new THREE.CylinderGeometry(0.02, 0.02, 0.92, 8)
      .rotateX(Math.PI / 2)
      .translate(fhWallX - 0.135, rackY - 0.02, rackZ),
    oakWarm
  );
  // Five upside-down tied dried lavender & rosemary herb bundles dangling beneath the oak rail
  for (let b = 0; b < 5; b += 1) {
    const bz = rackZ - 0.34 + b * 0.17;
    const isLavender = b % 2 === 0;
    const bLen = isLavender ? 0.34 : 0.3;
    // Hanging twine loop + tied stem collar
    m.beam([fhWallX - 0.135, rackY - 0.03, bz], [fhWallX - 0.135, rackY - 0.11, bz], 0.012, twine);
    m.add(
      new THREE.CylinderGeometry(0.022, 0.042, 0.14, 6).translate(
        fhWallX - 0.135,
        rackY - 0.17,
        bz
      ),
      leafSage
    );
    m.add(
      new THREE.TorusGeometry(0.028, 0.008, 5, 10)
        .rotateX(Math.PI / 2)
        .translate(fhWallX - 0.135, rackY - 0.13, bz),
      twine
    );
    // Upside-down faceted dried flower/herb plume
    for (let sOff = -1; sOff <= 1; sOff += 1) {
      const oy = rackY - 0.19 - bLen * 0.42 - Math.abs(sOff) * 0.025;
      if (isLavender) {
        m.add(
          new THREE.ConeGeometry(0.028, 0.16, 5)
            .rotateX(Math.PI)
            .translate(fhWallX - 0.135 + (sOff === 0 ? -0.016 : 0.012), oy, bz + sOff * 0.026),
          sOff === 0 ? driedLavender : lavenderA
        );
      } else {
        m.add(
          new THREE.DodecahedronGeometry(0.046, 0)
            .scale(0.85, 1.45, 0.85)
            .rotateY(b + sOff)
            .translate(fhWallX - 0.135 + (sOff === 0 ? -0.014 : 0.01), oy, bz + sOff * 0.026),
          sOff === 0 ? leafDark : leafSage
        );
      }
    }
  }

  // Trio of Wall-Mounted Terracotta Herb Pots in wrought-iron wall-ring brackets below the rack
  const wallPots: readonly [number, number, number][] = [
    [13.76, 1.34, 0],
    [14.08, 1.46, 1],
    [14.4, 1.28, 2],
  ];
  for (const [pz, py, idx] of wallPots) {
    // Wrought-iron wall backplate & circular bracket ring (6 mm proud of -12.781)
    s.box([0.018, 0.16, 0.06], [fhWallX - 0.009, py + 0.03, pz], iron);
    s.beam([fhWallX - 0.015, py + 0.04, pz], [fhWallX - 0.055, py + 0.04, pz], 0.018, iron);
    s.add(
      new THREE.TorusGeometry(0.092, 0.01, 6, 12)
        .rotateX(Math.PI / 2)
        .translate(fhWallX - 0.14, py + 0.04, pz),
      iron
    );
    // Tapered terracotta pot, rim, dark soil & faceted herb cluster
    m.add(
      new THREE.CylinderGeometry(0.095, 0.068, 0.17, 10).translate(fhWallX - 0.14, py, pz),
      clayPot
    );
    m.add(
      new THREE.CylinderGeometry(0.104, 0.098, 0.03, 10).translate(fhWallX - 0.14, py + 0.075, pz),
      clayShade
    );
    m.add(
      new THREE.CylinderGeometry(0.086, 0.086, 0.024, 10).translate(fhWallX - 0.14, py + 0.09, pz),
      soilDark
    );
    m.add(
      new THREE.DodecahedronGeometry(0.088, 0)
        .scale(1.12, 0.84, 1.12)
        .rotateY(idx * 1.1)
        .translate(fhWallX - 0.14, py + 0.155, pz),
      idx === 0 ? leafDark : idx === 1 ? leafSage : leafMid
    );
    m.add(
      new THREE.ConeGeometry(0.024, 0.17, 5).translate(
        fhWallX - 0.15,
        py + 0.26,
        pz + (idx === 1 ? 0.02 : -0.02)
      ),
      idx === 1 ? lavenderB : lavenderA
    );
  }

  // 2b. Rustic Split-Oak Kitchen-Garden Pergola Archway Draped with Climbing Ivy & Scarlet
  // Runner-Bean Blooms spanning FARMHOUSE_NORTH_WALK (`x = -18.3, width = 1.7 -> x in [-19.15, -17.45]`)
  // right beside the farmhouse bench (`[-15.85, 10.65]`) at z = 9.35.
  // Posts sit cleanly outside paving at x = -19.38 and x = -17.22, z = 9.05 & 9.65 (clear of
  // brick planter z >= 10.2, bench border z >= 9.75 & connecting walk z <= 8.85).
  const pgX = -18.3;
  const pgZ = 9.35;
  const pgHalfSpan = 1.08; // posts at x = -19.38 and -17.22 (16 cm clear of walk edges)
  const pgHalfDepth = 0.3; // paired posts at z = 9.05 and 9.65
  for (const side of [-1, 1] as const) {
    const px = pgX + side * pgHalfSpan;
    for (const dz of [-pgHalfDepth, pgHalfDepth] as const) {
      // Mossy limestone post plinth & stout split-oak upright post
      m.box([0.24, 0.1, 0.24], [px, 0.05, pgZ + dz], stoneMoss);
      m.box([0.115, 2.44, 0.115], [px, 1.32, pgZ + dz], oakDark);
      // Curved diagonal knee brace into overhead lintel
      m.beam([px, 1.98, pgZ + dz], [px - side * 0.44, 2.48, pgZ + dz], 0.062, oakWarm);
    }
    // Side ladder trellis rungs & crossed lattice slats for climbing vines
    for (const ry of [0.46, 0.92, 1.38, 1.84, 2.28] as const) {
      m.box([0.048, 0.052, pgHalfDepth * 2 + 0.08], [px, ry, pgZ], oakWarm);
    }
    m.beam([px, 0.46, pgZ - pgHalfDepth], [px, 1.84, pgZ + pgHalfDepth], 0.032, pine);
    m.beam([px, 0.46, pgZ + pgHalfDepth], [px, 1.84, pgZ - pgHalfDepth], 0.032, pine);
  }
  // Overhead notched oak cross-lintels & five projecting pergola rafters
  for (const dz of [-pgHalfDepth, pgHalfDepth] as const) {
    m.box([pgHalfSpan * 2 + 0.68, 0.11, 0.095], [pgX, 2.52, pgZ + dz], oakDark);
  }
  for (let r = -2; r <= 2; r += 1) {
    const rx = pgX + r * 0.56;
    m.box([0.075, 0.09, pgHalfDepth * 2 + 0.56], [rx, 2.61, pgZ], oakWarm);
  }
  // Climbing faceted ivy foliage & scarlet runner-bean blooms draping both legs and overhead canopy
  for (const side of [-1, 1] as const) {
    const px = pgX + side * pgHalfSpan;
    for (let step = 0; step < 7; step += 1) {
      const vy = 0.36 + step * 0.33;
      const vz = pgZ + ((step + (side > 0 ? 1 : 0)) % 2 === 0 ? -0.22 : 0.22);
      const vx = px + side * (step % 2 === 0 ? 0.05 : -0.06);
      m.add(
        new THREE.DodecahedronGeometry(0.145 + (step % 2) * 0.03, 0)
          .scale(0.92, 1.15, 1.18)
          .rotateY(step * 0.8 + side)
          .translate(vx, vy, vz),
        step % 3 === 0 ? leafDark : step % 3 === 1 ? leafMid : leafSage
      );
      if (step >= 1) {
        m.add(
          new THREE.DodecahedronGeometry(0.048, 0).translate(
            vx - side * 0.06,
            vy + 0.05,
            vz + (step % 2 === 0 ? 0.08 : -0.08)
          ),
          step % 2 === 0 ? runnerScarlet : runnerCoral
        );
      }
    }
  }
  // Overhead garland of ivy leaves, scarlet runner-bean blooms & hanging slender green bean pods
  for (let k = 0; k < 9; k += 1) {
    const t = k / 8;
    const kx = pgX - pgHalfSpan - 0.08 + t * (pgHalfSpan * 2 + 0.16);
    const kz = pgZ + (k % 2 === 0 ? -0.22 : 0.22);
    const ky = 2.66 + (k % 3 === 1 ? 0.05 : 0);
    m.add(
      new THREE.DodecahedronGeometry(0.17 + (k % 2) * 0.035, 0)
        .scale(1.22, 0.72, 1.16)
        .rotateY(k * 0.7)
        .translate(kx, ky, kz),
      k % 3 === 0 ? leafDark : k % 3 === 1 ? leafMid : leafSage
    );
    if (k % 2 === 0) {
      m.add(
        new THREE.DodecahedronGeometry(0.054, 0).translate(kx, ky + 0.08, kz + 0.09),
        k % 4 === 0 ? runnerScarlet : runnerCoral
      );
    } else if (k > 0 && k < 8) {
      // Slender hanging green runner-bean pod below the rafter
      m.beam([kx, 2.54, kz], [kx + 0.03, 2.32, kz + 0.02], 0.018, leafMid);
    }
  }

  // 2c. Vintage Oak Cider-Press / Apple-Harvest Crate & Wicker Bushel Basket Cluster brimming
  // with faceted red & green orchard apples on a mossy flagstone pad near the potting table
  // (`[-15.62, 0, 13.68]`, strictly clear of potting table [-14.12, 12.9], bench [-15.85, 10.65],
  // lavender border [-16.92, 13.7], stepping stones & raised garden beds [-15, 16]).
  const cpX = -15.62;
  const cpZ = 13.68;
  const cpYaw = 0.08;
  const cpF = makeLocalFrame(cpX, cpZ, cpYaw);
  // Dressed mossy limestone flagstone pad seated solidly at y = 0
  m.box([1.38, 0.044, 1.1], [cpX, 0.022, cpZ], stoneMoss, cpYaw);
  for (const [fx, fz, fw, fd] of [
    [-0.32, -0.22, 0.6, 0.48],
    [0.32, -0.2, 0.58, 0.5],
    [-0.3, 0.26, 0.62, 0.46],
    [0.32, 0.26, 0.56, 0.46],
  ] as const) {
    m.box([fw, 0.016, fd], cpF.pt(fx, 0.048, fz), stoneLight, cpYaw);
  }

  // Vintage Oak & Iron Cider-Press on left half of pad (local [-0.26, 0, -0.04])
  const prX = -0.26;
  const prZ = -0.04;
  for (const dx of [-0.26, 0.26] as const) {
    for (const dz of [-0.24, 0.24] as const) {
      m.box([0.072, 0.52, 0.072], cpF.pt(prX + dx, 0.3, prZ + dz), oakDark, cpYaw);
    }
    m.box([0.055, 0.055, 0.52], cpF.pt(prX + dx, 0.18, prZ), pineDark, cpYaw);
  }
  m.box([0.58, 0.055, 0.055], cpF.pt(prX, 0.18, prZ - 0.24), pineDark, cpYaw);
  m.box([0.58, 0.055, 0.055], cpF.pt(prX, 0.18, prZ + 0.24), pineDark, cpYaw);
  // Sloped oak press catch-tray deck & projecting pouring lip
  m.box([0.66, 0.06, 0.64], cpF.pt(prX, 0.57, prZ), oakWarm, cpYaw);
  m.box([0.14, 0.045, 0.2], cpF.pt(prX, 0.565, prZ + 0.36), oakDark, cpYaw);
  // Slatted cylindrical oak apple-press basket with 2 forged iron hoops
  const basketP = cpF.pt(prX, 0.81, prZ);
  m.add(
    new THREE.CylinderGeometry(0.21, 0.21, 0.42, 12).translate(basketP[0], basketP[1], basketP[2]),
    pine
  );
  for (let st = 0; st < 10; st += 1) {
    const sa = (st / 10) * Math.PI * 2;
    const sp = cpF.pt(prX + Math.cos(sa) * 0.22, 0.81, prZ + Math.sin(sa) * 0.22);
    m.box([0.036, 0.43, 0.022], sp, st % 2 === 0 ? oakWarm : pine, cpYaw - sa);
  }
  for (const hy of [0.68, 0.94] as const) {
    const hp = cpF.pt(prX, hy, prZ);
    s.add(
      new THREE.TorusGeometry(0.232, 0.013, 6, 16)
        .rotateX(Math.PI / 2)
        .translate(hp[0], hp[1], hp[2]),
      iron
    );
  }
  // Heavy oak press bridge posts, head beam, iron acme screw spindle & cast-iron cross-bar wheel
  for (const dx of [-0.29, 0.29] as const) {
    m.box([0.075, 0.86, 0.085], cpF.pt(prX + dx, 1.0, prZ), oakDark, cpYaw);
  }
  m.box([0.74, 0.11, 0.11], cpF.pt(prX, 1.44, prZ), oakDark, cpYaw);
  const scP = cpF.pt(prX, 1.24, prZ);
  s.add(new THREE.CylinderGeometry(0.028, 0.028, 0.68, 10).translate(scP[0], scP[1], scP[2]), iron);
  const whP = cpF.pt(prX, 1.58, prZ);
  s.add(
    new THREE.TorusGeometry(0.18, 0.018, 6, 14)
      .rotateX(Math.PI / 2)
      .translate(whP[0], whP[1], whP[2]),
    iron
  );
  s.box([0.36, 0.026, 0.026], whP, iron, cpYaw);
  s.box([0.026, 0.026, 0.36], whP, iron, cpYaw);
  // Glazed stoneware cider jug seated cleanly beneath the pouring spout
  const jgP = cpF.pt(prX, 0.056, prZ + 0.38);
  const jgHandleP = cpF.pt(prX + 0.065, 0.296, prZ + 0.38);
  s.add(
    new THREE.CylinderGeometry(0.11, 0.095, 0.22, 12).translate(jgP[0], jgP[1] + 0.11, jgP[2]),
    jugStone
  );
  s.add(
    new THREE.CylinderGeometry(0.045, 0.11, 0.09, 12).translate(jgP[0], jgP[1] + 0.26, jgP[2]),
    jugGlaze
  );
  s.add(
    new THREE.CylinderGeometry(0.036, 0.042, 0.05, 10).translate(jgP[0], jgP[1] + 0.32, jgP[2]),
    jugGlaze
  );
  s.add(
    new THREE.TorusGeometry(0.048, 0.012, 5, 10, Math.PI * 1.3)
      .rotateY(cpYaw)
      .translate(jgHandleP[0], jgHandleP[1], jgHandleP[2]),
    jugGlaze
  );

  // Slatted Oak Apple-Harvest Crate brimming with faceted red & green orchard apples (local [0.36, 0, -0.24])
  const acP = cpF.pt(0.36, 0, -0.24);
  const acYaw = cpYaw - 0.24;
  const acF = makeLocalFrame(acP[0], acP[2], acYaw);
  m.box([0.52, 0.035, 0.38], acF.pt(0, 0.072, 0), pineDark, acYaw);
  for (const dx of [-0.24, 0.24] as const) {
    for (const dz of [-0.17, 0.17] as const) {
      m.box([0.038, 0.26, 0.038], acF.pt(dx, 0.19, dz), oakDark, acYaw);
    }
    for (const ry of [0.12, 0.24] as const) {
      m.box([0.026, 0.07, 0.38], acF.pt(dx, ry, 0), pine, acYaw);
    }
  }
  for (const dz of [-0.175, 0.175] as const) {
    for (const ry of [0.12, 0.24] as const) {
      m.box([0.52, 0.07, 0.026], acF.pt(0, ry, dz), pine, acYaw);
    }
  }
  const crateApples: readonly [number, number, number, string][] = [
    [-0.14, 0.25, -0.07, appleRed],
    [-0.02, 0.26, -0.08, appleGreen],
    [0.11, 0.25, -0.06, appleDeep],
    [-0.12, 0.25, 0.06, appleGreen],
    [0.01, 0.27, 0.07, appleRed],
    [0.13, 0.25, 0.06, appleGold],
    [-0.06, 0.33, 0.0, appleRed],
    [0.06, 0.32, -0.01, appleGreen],
    [0.0, 0.36, 0.02, appleDeep],
  ];
  for (const [ax, ay, az, col] of crateApples) {
    const ap = acF.pt(ax, ay, az);
    m.add(
      new THREE.DodecahedronGeometry(0.056, 0)
        .scale(1.06, 0.94, 1.06)
        .rotateY(ax * 9 + az * 7)
        .translate(ap[0], ap[1], ap[2]),
      col
    );
  }

  // Woven Wicker Bushel Basket heaped with faceted red & green orchard apples (local [0.34, 0, 0.28])
  const bkP = cpF.pt(0.34, 0.056, 0.28);
  m.add(
    new THREE.CylinderGeometry(0.24, 0.175, 0.28, 14).translate(bkP[0], bkP[1] + 0.14, bkP[2]),
    wickerLight
  );
  for (const [ry, rad] of [
    [0.07, 0.19],
    [0.16, 0.215],
    [0.265, 0.242],
  ] as const) {
    m.add(
      new THREE.TorusGeometry(rad, 0.014, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(bkP[0], bkP[1] + ry, bkP[2]),
      wickerDark
    );
  }
  for (const side of [-1, 1] as const) {
    m.add(
      new THREE.TorusGeometry(0.05, 0.012, 5, 10, Math.PI)
        .rotateY(cpYaw + Math.PI / 2)
        .translate(bkP[0] + side * 0.235, bkP[1] + 0.265, bkP[2]),
      wickerDark
    );
  }
  const bushelApples: readonly [number, number, number, string][] = [
    [-0.1, 0.29, -0.08, appleRed],
    [0.04, 0.3, -0.1, appleGreen],
    [0.12, 0.29, 0.01, appleDeep],
    [-0.11, 0.29, 0.07, appleGold],
    [0.02, 0.3, 0.11, appleRed],
    [-0.03, 0.35, -0.02, appleGreen],
    [0.07, 0.35, 0.03, appleRed],
    [0.01, 0.39, 0.0, appleDeep],
  ];
  for (const [ax, ay, az, col] of bushelApples) {
    m.add(
      new THREE.DodecahedronGeometry(0.058, 0)
        .scale(1.06, 0.94, 1.06)
        .rotateY(ax * 11 - az * 8)
        .translate(bkP[0] + ax, bkP[1] + ay, bkP[2] + az),
      col
    );
  }

  // 2d. Two Meadow Poppy, Foxglove & Wildflower Clumps + Forged Farm-Lane Dusk Lantern Post
  // framing the open green margin between the stone walk (z >= 6.93) and the pig pen (z = -2.0).
  const standing = artOn('finFields') && m.planted;
  const addFoxglovePoppyClump = (cx: number, cz: number, seed: number) => {
    // Low mossy fieldstones anchoring the meadow clump into turf
    for (let i = 0; i < 3; i += 1) {
      const ang = (i / 3) * Math.PI * 2 + seed * 0.7;
      m.add(
        new THREE.DodecahedronGeometry(0.155 + (i % 2) * 0.035, 0)
          .scale(1.24, 0.46, 1.06)
          .rotateY(ang)
          .translate(cx + Math.cos(ang) * 0.3, 0.055, cz + Math.sin(ang) * 0.26),
        i % 2 === 0 ? stoneMoss : stoneLight
      );
    }
    // Tall English Foxglove spires (3 staggered stems with tiered faceted rose/blush bell florets)
    for (let f = 0; f < 3; f += 1) {
      const fang = (f / 3) * Math.PI * 2 + seed * 0.5;
      const fx = cx + Math.cos(fang) * (f === 0 ? 0.06 : 0.2);
      const fz = cz + Math.sin(fang) * (f === 0 ? 0.05 : 0.18);
      const spireH = 0.74 + (f === 0 ? 0.18 : f * 0.05);
      // ART endFarm: the square rod that stood out over its flowers goes when endFarm is on for good.
      if (standing && artOn('endFarm')) {
        foxglove(m, [fx, 0, fz], fang, spireH, f % 2 === 0 ? foxgloveRose : foxgloveBlush);
        continue;
      }
      m.beam(
        [fx, 0.06, fz],
        [fx + Math.cos(fang) * 0.05, spireH, fz + Math.sin(fang) * 0.05],
        0.018,
        leafMid
      );
      // ART finFields: the loose bells go when finFields is on for good. These hang on the stem.
      if (standing) {
        const lean = (y: number) => (0.05 * (y - 0.06)) / (spireH - 0.06);
        const mid = spireH - 0.17;
        m.spike(
          [fx + Math.cos(fang) * lean(mid), mid, fz + Math.sin(fang) * lean(mid)],
          0.42,
          f % 2 === 0 ? foxgloveRose : foxgloveBlush,
          [Math.cos(fang) * 0.07, 1, Math.sin(fang) * 0.07]
        );
        continue;
      }
      // Tiered downward-cupped foxglove bell florets along the upper half of each spire
      for (let tier = 0; tier < 5; tier += 1) {
        const ty = spireH * 0.48 + tier * (spireH * 0.105);
        const bellAng = fang + tier * 1.45;
        const bx = fx + Math.cos(bellAng) * 0.042;
        const bz = fz + Math.sin(bellAng) * 0.042;
        m.add(
          new THREE.ConeGeometry(0.032 - tier * 0.0025, 0.07, 5)
            .rotateX(0.45)
            .rotateY(bellAng)
            .translate(bx, ty, bz),
          (tier + f) % 2 === 0 ? foxgloveRose : foxgloveBlush
        );
      }
    }
    // Basal faceted foliage, meadow grass blades, crimson field poppies, lavender spikes & daisies
    for (let k = 0; k < 6; k += 1) {
      const ang = (k / 6) * Math.PI * 2 + seed * 0.42;
      const rad = k === 0 ? 0.05 : 0.28 + (k % 2) * 0.1;
      const lx = cx + Math.cos(ang) * rad;
      const lz = cz + Math.sin(ang) * rad;
      m.add(
        new THREE.DodecahedronGeometry(0.15 + (k % 2) * 0.03, 0)
          .scale(1.16, 0.72, 1.08)
          .rotateY(ang)
          .translate(lx, 0.14 + (k % 2) * 0.025, lz),
        k % 3 === 0 ? leafDark : k % 3 === 1 ? leafMid : leafSage
      );
      m.beam(
        [lx, 0.04, lz],
        [lx + Math.cos(ang) * 0.085, 0.29 + (k % 3) * 0.05, lz + Math.sin(ang) * 0.085],
        0.02,
        ryeBlade
      );
      const bloomY = 0.34 + ((k + seed) % 3) * 0.05;
      if (standing && k % 3 !== 0) m.beam([lx, 0.12, lz], [lx, bloomY, lz], 0.012, leafMid);
      if (k % 3 === 0) {
        m.beam([lx, 0.12, lz], [lx, bloomY, lz], 0.015, leafMid);
        m.add(
          new THREE.DodecahedronGeometry(0.062, 0)
            .scale(1.18, 0.55, 1.18)
            .rotateY(ang)
            .translate(lx, bloomY + 0.02, lz),
          poppyRed
        );
        m.add(
          new THREE.DodecahedronGeometry(0.023, 0).translate(lx, bloomY + 0.045, lz),
          poppyCore
        );
      } else if (k % 3 === 1) {
        m.add(
          new THREE.ConeGeometry(0.034, 0.25, 5).translate(lx, bloomY + 0.04, lz),
          (k + seed) % 2 === 0 ? lavenderA : lavenderB
        );
      } else {
        m.add(
          new THREE.DodecahedronGeometry(0.052, 0)
            .scale(1.18, 0.48, 1.18)
            .translate(lx, bloomY, lz),
          daisyWhite
        );
        m.add(new THREE.DodecahedronGeometry(0.022, 0).translate(lx, bloomY + 0.02, lz), buttercup);
      }
    }
  };
  addFoxglovePoppyClump(-13.45, 5.35, 2);
  addFoxglovePoppyClump(-15.35, 1.45, 7);

  // Forged Farm-Lane Dusk Lantern Post framing the farmhouse-to-pig-pen green margin
  // at [-14.65, 0, 5.85] (paired with EXTERIOR_LAMP_LENS_MATERIAL + <ExteriorLampPool radius={4.6} />).
  const flX = -14.65;
  const flZ = 5.85;
  m.box([0.48, 0.12, 0.48], [flX, 0.06, flZ], stoneMoss);
  m.box([0.4, 0.045, 0.4], [flX, 0.142, flZ], stoneLight);
  s.add(new THREE.CylinderGeometry(0.115, 0.155, 0.2, 8).translate(flX, 0.26, flZ), iron);
  s.add(new THREE.CylinderGeometry(0.052, 0.075, 2.02, 8).translate(flX, 1.36, flZ), iron);
  s.box([0.3, 0.045, 0.3], [flX, 2.38, flZ], iron);
  for (const dx of [-0.12, 0.12] as const) {
    for (const dz of [-0.12, 0.12] as const) {
      s.box([0.024, 0.3, 0.024], [flX + dx, 2.55, flZ + dz], iron);
    }
  }
  s.box([0.34, 0.045, 0.34], [flX, 2.72, flZ], iron);
  s.add(new THREE.ConeGeometry(0.23, 0.18, 4).rotateY(Math.PI / 4).translate(flX, 2.82, flZ), iron);
  s.add(new THREE.OctahedronGeometry(0.042, 0).translate(flX, 2.94, flZ), brass);

  const matte = m.finish();
  matte.name = 'farm-barn-farmhouse-detail-craft-matte';
  const satin = s.finish();
  satin.name = 'farm-barn-farmhouse-detail-craft-satin';
  return { matte, satin };
}

const FARM_BARN_FARMHOUSE_DETAIL_GEOMETRIES = createFarmBarnAndFarmhouseDetailCraftGeometries();
const FARM_BARN_FARMHOUSE_DETAIL_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const FARM_BARN_FARMHOUSE_DETAIL_SATIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.46,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);
const FARM_BARN_FARMHOUSE_DETAIL_LANTERN_LENS = (() => {
  const lens = new PlotGeometry();
  // Farmhouse-to-pig-pen green margin forged dusk lantern post lens ([-14.65, 2.55, 5.85])
  lens.box([0.2, 0.26, 0.2], [-14.65, 2.55, 5.85], '#ffe6ba');
  const g = lens.finish();
  g.name = 'farm-barn-farmhouse-detail-lantern-lenses';
  return g;
})();

const FarmBarnAndFarmhouseDetailCraft: React.FC = React.memo(() => (
  <group name="farm-barn-farmhouse-detail-craft-group">
    <mesh
      name="farm-barn-farmhouse-detail-craft-matte"
      geometry={FARM_BARN_FARMHOUSE_DETAIL_GEOMETRIES.matte}
      material={FARM_BARN_FARMHOUSE_DETAIL_MATTE_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
    <mesh
      name="farm-barn-farmhouse-detail-craft-satin"
      geometry={FARM_BARN_FARMHOUSE_DETAIL_GEOMETRIES.satin}
      material={FARM_BARN_FARMHOUSE_DETAIL_SATIN_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
    <mesh
      name="farm-barn-farmhouse-detail-lantern-lenses"
      geometry={FARM_BARN_FARMHOUSE_DETAIL_LANTERN_LENS}
      material={EXTERIOR_LAMP_LENS_MATERIAL}
      userData={{ noStaticBatch: true }}
      dispose={null}
    />
    <group position={[-14.65, 0.04, 5.85]}>
      <ExteriorLampPool radius={4.6} />
    </group>
    <Text
      position={[0, 6.38, 4.268]}
      fontSize={0.135}
      color="#f6f2e6"
      anchorX="center"
      anchorY="middle"
      fontWeight="bold"
      surface="painted"
    >
      MILLBROOK FARM
    </Text>
  </group>
));
FarmBarnAndFarmhouseDetailCraft.displayName = 'FarmBarnAndFarmhouseDetailCraft';

/**
 * Rural farmyard craft for the Red Barn rear -Z elevation & grainfield headland
 * (r115-farm-barn-rear-grainfield.png) and the Farm Windmill north meadow & walk
 * (r115-farm-windmill-north-meadow.png). Built into two strictly dielectric static
 * merged meshes (matte timber/stone/leather/burlap/foliage + satin wrought-iron/
 * galvanized/brass) plus a shared dusk lantern lens mesh, keeping FARM_REALM_GEOMETRY
 * untouched and staying strictly clear of the spinning windmill sails, barn Dutch
 * door, rainwater barrel, wheelbarrow, stone paths & walls, and animal wander bounds.
 */
function createFarmRearAndWindmillMeadowCraftGeometries(): {
  matte: THREE.BufferGeometry;
  satin: THREE.BufferGeometry;
} {
  const m = new PlotGeometry();
  const s = new PlotGeometry();

  // Matte dielectric palette (roughness 0.84, metalness 0)
  const oakDark = '#523b26';
  const oakWarm = '#755336';
  const pine = '#8d6c47';
  const pineDark = '#62482c';
  const creamBright = '#f1ead8';
  const creamWarm = '#dbd0b8';
  const barnGreen = '#244736';
  const roofTerracotta = '#964734';
  const leatherDark = '#442818';
  const leatherTan = '#7a4b2a';
  const burlap = '#c2aa7e';
  const burlapWarm = '#b19668';
  const sackBand = '#9b3a2e';
  const flourDust = '#efe8d6';
  const strawGold = '#d6b45a';
  const strawShade = '#bd9840';
  const oatGrain = '#dfc888';
  const twine = '#5c462b';
  const hempLight = '#bfa36f';
  const hempDark = '#987c4b';
  const cotswoldWarm = '#b8a888';
  const cotswoldCap = '#ccc0a2';
  const cotswoldShade = '#96876b';
  const stoneMoss = '#787564';
  const stoneLight = '#a8a293';
  const soilDark = '#3f2f23';
  const leafDark = '#29512b';
  const leafMid = '#3d6e39';
  const leafSage = '#5b7c56';
  const ryeBlade = '#4c7738';
  const sunflowerGold = '#efb922';
  const sunflowerWarm = '#d9981c';
  const sunflowerCore = '#3c2818';
  const poppyRed = '#c82d2a';
  const poppyCore = '#231c18';
  const cornflower = '#3b6db8';
  const lavenderA = '#7d62a8';
  const lavenderB = '#9679c2';

  // Satin dielectric palette (roughness 0.46, metalness 0)
  const iron = '#30363b';
  const galvLight = '#aeb7bc';
  const galvMid = '#8e989d';
  const galvDark = '#6f797e';
  const brass = '#b8933e';
  const brassBright = '#cfa94c';

  const makeLocalFrame = (cx: number, cz: number, yaw: number) => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cosY + lz * sinY,
      ly,
      cz - lx * sinY + lz * cosY,
    ];
    const addMatte = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(yaw);
      geom.translate(cx, 0, cz);
      m.add(geom, col);
    };
    const addSatin = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(yaw);
      geom.translate(cx, 0, cz);
      s.add(geom, col);
    };
    return { pt, addMatte, addSatin };
  };

  const addStrawWisp = (x: number, z: number, len: number, yaw: number, shade = false) => {
    if (HAY_HEAPS) m.parts.push(looseStraw(x, z, len, yaw, shade ? strawShade : strawGold));
    // ART G10: the stick goes when G10 is on for good
    else m.box([len, 0.016, 0.024], [x, 0.012, z], shade ? strawShade : strawGold, yaw);
  };

  const addSunflower = (sx: number, baseY: number, sz: number, stemH: number, faceYaw: number) => {
    m.beam([sx, baseY, sz], [sx, baseY + stemH, sz], 0.028, leafMid);
    for (const [lyFrac, side] of [
      [0.36, -1],
      [0.62, 1],
    ] as const) {
      const lx = sx + Math.cos(faceYaw + side * 0.9) * 0.11;
      const lz = sz + Math.sin(faceYaw + side * 0.9) * 0.11;
      m.add(
        new THREE.DodecahedronGeometry(0.095, 0)
          .scale(1.3, 0.45, 0.95)
          .rotateY(faceYaw + side * 0.8)
          .translate(lx, baseY + stemH * lyFrac, lz),
        side < 0 ? leafDark : leafMid
      );
    }
    const headY = baseY + stemH + 0.04;
    const addHead = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateX(0.24);
      geom.rotateY(faceYaw);
      geom.translate(sx, headY, sz);
      m.add(geom, col);
    };
    addHead(
      new THREE.CylinderGeometry(0.088, 0.072, 0.042, 10).rotateX(Math.PI / 2),
      sunflowerCore
    );
    addHead(
      new THREE.CylinderGeometry(0.11, 0.08, 0.026, 10)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.022),
      leafDark
    );
    for (let pt = 0; pt < 10; pt += 1) {
      const pa = (pt / 10) * Math.PI * 2;
      addHead(
        new THREE.DodecahedronGeometry(0.042, 0)
          .scale(0.62, 1.55, 0.36)
          .rotateZ(pa - Math.PI / 2)
          .translate(Math.cos(pa) * 0.125, Math.sin(pa) * 0.125, 0.008),
        pt % 2 === 0 ? sunflowerGold : sunflowerWarm
      );
    }
  };

  const addCotswoldMeadowBed = (
    bx: number,
    bz: number,
    sizeX: number,
    sizeZ: number,
    yaw: number,
    seed: number,
    sunflowerFaceYaw: number,
    sunflowerOffsets: readonly (readonly [number, number, number])[]
  ) => {
    const f = makeLocalFrame(bx, bz, yaw);
    const wallH = 0.28;
    // Coursed Cotswold dry-stone walls, overhanging dressed cap rim & proud dark compost soil
    m.box([sizeX, wallH, sizeZ], [bx, wallH / 2, bz], cotswoldWarm, yaw);
    m.box([sizeX + 0.07, 0.05, sizeZ + 0.07], [bx, wallH + 0.025, bz], cotswoldCap, yaw);
    m.box([sizeX - 0.14, 0.075, sizeZ - 0.14], [bx, wallH + 0.045, bz], soilDark, yaw);
    // Masonry vertical joint relief staggered along the longer axis
    const longAlongX = sizeX >= sizeZ;
    const majorLen = longAlongX ? sizeX : sizeZ;
    const joints = Math.max(3, Math.round(majorLen / 0.48));
    for (let j = 0; j < joints; j += 1) {
      const off = -majorLen * 0.42 + (j / (joints - 1)) * (majorLen * 0.84);
      if (longAlongX) {
        m.box([0.065, wallH * 0.68, sizeZ + 0.03], f.pt(off, wallH * 0.44, 0), cotswoldShade, yaw);
      } else {
        m.box([sizeX + 0.03, wallH * 0.68, 0.065], f.pt(0, wallH * 0.44, off), cotswoldShade, yaw);
      }
    }
    // Corner mossy fieldstones anchoring the bed perimeter cleanly into turf
    for (const [cxOff, czOff] of [
      [-sizeX * 0.56, -sizeZ * 0.48],
      [sizeX * 0.56, -sizeZ * 0.46],
      [-sizeX * 0.54, sizeZ * 0.48],
      [sizeX * 0.55, sizeZ * 0.46],
    ] as const) {
      const cp = f.pt(cxOff, 0.06, czOff);
      m.add(
        new THREE.DodecahedronGeometry(0.145, 0)
          .scale(1.24, 0.48, 1.06)
          .rotateY(yaw + cxOff * 2)
          .translate(cp[0], cp[1], cp[2]),
        cxOff < 0 ? stoneMoss : stoneLight
      );
    }
    const baseY = wallH + 0.08;
    // Tall golden farmyard sunflowers rising behind the wildflowers
    sunflowerOffsets.forEach(([ox, oz, sh], si) => {
      const sp = f.pt(ox, baseY, oz);
      addSunflower(sp[0], baseY, sp[2], sh, sunflowerFaceYaw + ((si % 3) - 1) * 0.16);
    });
    // Lush faceted foliage cushions, crimson poppies, blue cornflowers & 5-sided lavender spikes
    const count = 10;
    for (let i = 0; i < count; i += 1) {
      const frac = i / (count - 1);
      const majorOff = -majorLen * 0.4 + frac * (majorLen * 0.8);
      const minorSpan = (longAlongX ? sizeZ : sizeX) * 0.24;
      const minorOff = ((i + seed) % 2 === 0 ? -1 : 1) * minorSpan;
      const lx = longAlongX ? majorOff : minorOff;
      const lz = longAlongX ? minorOff : majorOff;
      const fp = f.pt(lx, baseY + 0.085 + ((i + seed) % 2) * 0.032, lz);
      const ang = (i + seed) * 0.85;
      m.add(
        new THREE.DodecahedronGeometry(0.15 + ((i + seed) % 3) * 0.022, 0)
          .scale(1.16, 0.76, 1.14)
          .rotateY(ang)
          .translate(fp[0], fp[1], fp[2]),
        (i + seed) % 3 === 0 ? leafDark : (i + seed) % 3 === 1 ? leafMid : leafSage
      );
      // Narrow angled grass/herb leaves
      m.beam(
        [fp[0], baseY + 0.02, fp[2]],
        [
          fp[0] + Math.cos(ang) * 0.075,
          baseY + 0.28 + (i % 3) * 0.04,
          fp[2] + Math.sin(ang) * 0.075,
        ],
        0.018,
        ryeBlade
      );
      const kind = (i + seed) % 3;
      if (kind === 0) {
        // Crimson field poppy with dark center
        const py = baseY + 0.34 + (i % 2) * 0.06;
        m.beam([fp[0], baseY + 0.06, fp[2]], [fp[0] - 0.02, py, fp[2] + 0.02], 0.015, leafMid);
        m.add(
          new THREE.DodecahedronGeometry(0.062, 0)
            .scale(1.18, 0.55, 1.18)
            .rotateY(ang)
            .translate(fp[0] - 0.02, py + 0.02, fp[2] + 0.02),
          poppyRed
        );
        m.add(
          new THREE.DodecahedronGeometry(0.023, 0).translate(
            fp[0] - 0.02,
            py + 0.045,
            fp[2] + 0.02
          ),
          poppyCore
        );
      } else if (kind === 1) {
        // Blue meadow cornflower cluster
        const cy = baseY + 0.31 + (i % 2) * 0.05;
        m.beam([fp[0], baseY + 0.06, fp[2]], [fp[0] + 0.02, cy, fp[2] - 0.02], 0.014, leafSage);
        m.add(
          new THREE.DodecahedronGeometry(0.054, 0)
            .scale(1.12, 0.72, 1.12)
            .rotateY(ang)
            .translate(fp[0] + 0.02, cy + 0.02, fp[2] - 0.02),
          cornflower
        );
      } else {
        // 5-sided lavender spire
        m.add(
          new THREE.ConeGeometry(0.035, 0.3 + (i % 2) * 0.04, 5).translate(
            fp[0] + 0.03,
            baseY + 0.3,
            fp[2] - 0.03
          ),
          (i + seed) % 2 === 0 ? lavenderA : lavenderB
        );
      }
    }
  };

  const addForgedLanternPost = (lx: number, lz: number) => {
    m.box([0.48, 0.12, 0.48], [lx, 0.06, lz], stoneMoss);
    m.box([0.4, 0.045, 0.4], [lx, 0.142, lz], stoneLight);
    s.add(new THREE.CylinderGeometry(0.115, 0.155, 0.2, 8).translate(lx, 0.26, lz), iron);
    s.add(new THREE.CylinderGeometry(0.052, 0.075, 2.02, 8).translate(lx, 1.36, lz), iron);
    s.box([0.3, 0.045, 0.3], [lx, 2.38, lz], iron);
    for (const dx of [-0.12, 0.12] as const) {
      for (const dz of [-0.12, 0.12] as const) {
        s.box([0.024, 0.3, 0.024], [lx + dx, 2.55, lz + dz], iron);
      }
    }
    s.box([0.34, 0.045, 0.34], [lx, 2.72, lz], iron);
    s.add(new THREE.ConeGeometry(0.23, 0.18, 4).rotateY(Math.PI / 4).translate(lx, 2.82, lz), iron);
    s.add(new THREE.OctahedronGeometry(0.042, 0).translate(lx, 2.94, lz), brass);
  };

  // =========================================================================
  // 1. RED BARN REAR -Z ELEVATION & GRAINFIELD HEADLAND
  // Measured barn.glb rear -Z red vertical plank outer face = -4.193.
  // Wall hardware mounts 8 mm proud (back z = -4.201), strictly clear of
  // rear Dutch door (x in [-0.92, +0.92]), gooseneck lamp, pulley beam,
  // horizontal cream trim (y = 3.74..3.97), corner posts (|x| >= 4.17),
  // rainwater barrel ([-5.18, -4.48]) & wheelbarrow ([-2.75, -5.85]).
  // =========================================================================
  const rearBarnWallZ = -4.201;

  // 1a. Painted Timber "HAY & GRAIN STORE" Heritage Plaque on +X rear flank
  // ([+2.82, 2.68, -4.201], x in [+1.88, +3.76], y in [2.46, 2.90]).
  const rpqX = 2.82;
  const rpqY = 2.68;
  // Weathered cream outer chamfered frame + dark-oak top weather-drip molding cap
  m.box([1.88, 0.44, 0.044], [rpqX, rpqY, rearBarnWallZ - 0.022], creamWarm);
  m.box([1.96, 0.055, 0.095], [rpqX, rpqY + 0.24, rearBarnWallZ - 0.045], oakDark);
  // Deep heritage barn-green signboard field (staggered 5 mm proud of outer frame)
  m.box([1.74, 0.34, 0.016], [rpqX, rpqY, rearBarnWallZ - 0.049], barnGreen);
  // Crisp cream inner border rails (staggered 6 mm proud of green field)
  for (const dy of [-0.145, 0.145] as const) {
    m.box([1.64, 0.018, 0.01], [rpqX, rpqY + dy, rearBarnWallZ - 0.06], creamBright);
  }
  for (const dx of [-0.81, 0.81] as const) {
    m.box([0.018, 0.305, 0.01], [rpqX + dx, rpqY, rearBarnWallZ - 0.06], creamBright);
  }
  // Forged iron corner straps, brass rosettes & flanking antique-brass wheat diamonds
  for (const sx of [-0.89, 0.89] as const) {
    for (const sy of [-0.175, 0.175] as const) {
      s.box([0.1, 0.068, 0.018], [rpqX + sx, rpqY + sy, rearBarnWallZ - 0.048], iron);
      s.add(
        new THREE.OctahedronGeometry(0.02, 0).translate(
          rpqX + sx * 0.9,
          rpqY + sy * 0.65,
          rearBarnWallZ - 0.064
        ),
        brass
      );
    }
  }
  for (const sx of [-0.56, 0.56] as const) {
    s.add(
      new THREE.OctahedronGeometry(0.032, 0)
        .scale(1.25, 0.72, 0.5)
        .translate(rpqX + sx, rpqY - 0.062, rearBarnWallZ - 0.066),
      brassBright
    );
  }

  // 1b. Wrought-Iron Harness & Horse-Collar Peg Rack on -X rear flank
  // ([-2.38, 2.22, -4.201], x in [-3.31, -1.45], strictly clear of door & pallet).
  const hrkX = -2.38;
  const hrkY = 2.22;
  m.box([1.86, 0.22, 0.044], [hrkX, hrkY, rearBarnWallZ - 0.022], oakDark);
  for (const dy of [-0.125, 0.125] as const) {
    m.box([1.92, 0.036, 0.056], [hrkX, hrkY + dy, rearBarnWallZ - 0.028], oakWarm);
  }
  // Forged iron end-mounting straps & brass lag-bolt heads
  for (const sx of [-0.88, 0.88] as const) {
    s.box([0.09, 0.23, 0.018], [hrkX + sx, hrkY, rearBarnWallZ - 0.049], iron);
    for (const dy of [-0.065, 0.065] as const) {
      s.add(
        new THREE.OctahedronGeometry(0.018, 0).translate(
          hrkX + sx,
          hrkY + dy,
          rearBarnWallZ - 0.062
        ),
        brass
      );
    }
  }
  // Five forged wrought-iron upturned harness pegs
  const pegXs = [-3.1, -2.74, -2.38, -2.02, -1.66] as const;
  for (const px of pegXs) {
    s.add(
      new THREE.CylinderGeometry(0.034, 0.038, 0.016, 10)
        .rotateX(Math.PI / 2)
        .translate(px, hrkY, rearBarnWallZ - 0.052),
      brass
    );
    s.beam([px, hrkY, rearBarnWallZ - 0.05], [px, hrkY - 0.02, rearBarnWallZ - 0.19], 0.024, iron);
    s.beam(
      [px, hrkY - 0.02, rearBarnWallZ - 0.19],
      [px, hrkY + 0.075, rearBarnWallZ - 0.225],
      0.02,
      iron
    );
  }
  // Peg 1 (-3.10): Coiled hemp plow-reins & dangling lead tails
  for (let c = 0; c < 3; c += 1) {
    m.add(
      new THREE.TorusGeometry(0.145 + (c % 2) * 0.008, 0.018, 6, 16)
        .scale(0.84, 1.18, 1.0)
        .translate(pegXs[0], hrkY - 0.18, rearBarnWallZ - 0.12 - c * 0.032),
      c % 2 === 0 ? hempLight : hempDark
    );
  }
  m.beam(
    [pegXs[0] - 0.05, hrkY - 0.32, rearBarnWallZ - 0.14],
    [pegXs[0] - 0.09, hrkY - 0.62, rearBarnWallZ - 0.15],
    0.02,
    hempLight
  );
  m.beam(
    [pegXs[0] + 0.04, hrkY - 0.32, rearBarnWallZ - 0.15],
    [pegXs[0] + 0.07, hrkY - 0.56, rearBarnWallZ - 0.16],
    0.02,
    hempDark
  );
  // Peg 2 (-2.74): Hero Padded Saddle-Leather & Brass-Hamed Draft Horse Collar
  const colX = pegXs[1];
  const colY = hrkY - 0.29;
  const colZ = rearBarnWallZ - 0.155;
  m.add(
    new THREE.TorusGeometry(0.24, 0.055, 8, 20).scale(0.76, 1.24, 0.68).translate(colX, colY, colZ),
    leatherDark
  );
  m.add(
    new THREE.TorusGeometry(0.185, 0.032, 7, 18)
      .scale(0.74, 1.22, 0.65)
      .translate(colX, colY, colZ - 0.024),
    leatherTan
  );
  // Twin curved antique-brass hames & shoulder rein terrets flanking the horse collar
  for (const side of [-1, 1] as const) {
    s.add(
      new THREE.TorusGeometry(0.235, 0.016, 6, 16, Math.PI * 0.86)
        .rotateZ(side > 0 ? -Math.PI * 0.43 : Math.PI * 0.57)
        .scale(0.78, 1.24, 1.0)
        .translate(colX + side * 0.025, colY, colZ - 0.042),
      brassBright
    );
    s.add(
      new THREE.TorusGeometry(0.028, 0.008, 5, 10).translate(
        colX + side * 0.185,
        colY + 0.15,
        colZ - 0.055
      ),
      brass
    );
  }
  // Peg 3 (-2.38): Hanging leather driving bridle, brass cheek rosettes & snaffle bit ring
  const brX = pegXs[2];
  const brZ = rearBarnWallZ - 0.145;
  m.add(
    new THREE.TorusGeometry(0.11, 0.018, 6, 14)
      .scale(0.85, 1.35, 0.7)
      .translate(brX, hrkY - 0.16, brZ),
    leatherDark
  );
  for (const side of [-1, 1] as const) {
    m.beam(
      [brX + side * 0.085, hrkY - 0.24, brZ],
      [brX + side * 0.075, hrkY - 0.58, brZ],
      0.024,
      leatherTan
    );
    s.add(
      new THREE.CylinderGeometry(0.024, 0.024, 0.014, 10)
        .rotateX(Math.PI / 2)
        .translate(brX + side * 0.085, hrkY - 0.28, brZ - 0.016),
      brassBright
    );
    s.add(
      new THREE.TorusGeometry(0.032, 0.008, 5, 10).translate(brX + side * 0.075, hrkY - 0.6, brZ),
      iron
    );
  }
  s.box([0.16, 0.018, 0.018], [brX, hrkY - 0.6, brZ], iron);
  // Peg 4 (-2.02): Suspended turned-oak & iron-capped Draft Singletree Yoke Bar
  const stX = pegXs[3];
  const stZ = rearBarnWallZ - 0.145;
  s.add(new THREE.TorusGeometry(0.034, 0.009, 5, 10).translate(stX, hrkY - 0.08, stZ), iron);
  m.beam([stX, hrkY - 0.11, stZ], [stX, hrkY - 0.28, stZ], 0.02, leatherDark);
  m.add(
    new THREE.CylinderGeometry(0.028, 0.036, 0.54, 10)
      .rotateZ(Math.PI / 2)
      .translate(stX, hrkY - 0.3, stZ),
    oakWarm
  );
  s.box([0.055, 0.068, 0.068], [stX, hrkY - 0.3, stZ], iron);
  for (const side of [-1, 1] as const) {
    s.add(
      new THREE.CylinderGeometry(0.032, 0.032, 0.05, 8)
        .rotateZ(Math.PI / 2)
        .translate(stX + side * 0.27, hrkY - 0.3, stZ),
      iron
    );
    s.add(
      new THREE.TorusGeometry(0.026, 0.008, 5, 10).translate(stX + side * 0.31, hrkY - 0.3, stZ),
      iron
    );
  }
  // Peg 5 (-1.66): Hanging leather halter loop & coiled cotton tether
  m.add(
    new THREE.TorusGeometry(0.115, 0.017, 6, 14)
      .scale(0.8, 1.38, 0.75)
      .translate(pegXs[4], hrkY - 0.17, rearBarnWallZ - 0.14),
    leatherTan
  );
  m.beam(
    [pegXs[4] - 0.03, hrkY - 0.31, rearBarnWallZ - 0.145],
    [pegXs[4] - 0.05, hrkY - 0.54, rearBarnWallZ - 0.155],
    0.022,
    leatherDark
  );
  s.add(
    new THREE.TorusGeometry(0.028, 0.008, 5, 10).translate(
      pegXs[4] - 0.05,
      hrkY - 0.56,
      rearBarnWallZ - 0.155
    ),
    brass
  );

  // 1c. Slatted Timber Duckboard Pallet with Tied Seed-Grain Sacks, Galvanized Feed Buckets
  // & Leaning Wooden Pitchfork tucked by the rear-right (-X, -Z) barn corner
  // ([-3.82, 0, -4.82], clear of rainwater barrel [-5.18, -4.48], wheelbarrow [-2.75, -5.85] & door).
  const bpX = -3.82;
  const bpZ = -4.82;
  const bpYaw = 0.04;
  const bpF = makeLocalFrame(bpX, bpZ, bpYaw);
  for (const dz of [-0.31, 0, 0.31] as const) {
    m.box([1.06, 0.055, 0.082], bpF.pt(0, 0.0275, dz), oakDark, bpYaw);
  }
  for (let i = 0; i < 5; i += 1) {
    m.box([0.18, 0.032, 0.78], bpF.pt(-0.42 + i * 0.21, 0.071, 0), pine, bpYaw);
  }
  // Two stacked plump burlap seed-grain sacks with crimson mill bands on left half of pallet
  const addFlatSeedSack = (lx: number, ly: number, lz: number, yawOff: number, col: string) => {
    const p = bpF.pt(lx, ly, lz);
    m.add(
      new THREE.DodecahedronGeometry(0.23, 1)
        .scale(1.36, 0.52, 0.92)
        .rotateY(bpYaw + yawOff)
        .translate(p[0], p[1], p[2]),
      col
    );
    m.box([0.44, 0.044, 0.2], bpF.pt(lx, ly + 0.105, lz), sackBand, bpYaw + yawOff);
  };
  addFlatSeedSack(-0.18, 0.2, -0.14, 0.1, burlap);
  addFlatSeedSack(-0.15, 0.2, 0.17, -0.08, burlapWarm);
  addFlatSeedSack(-0.17, 0.4, 0.02, 0.04, burlap);
  // Upright twine-tied burlap seed-grain sack on right half of pallet
  const upSackP = bpF.pt(0.3, 0.354, 0.04);
  m.add(
    new THREE.CylinderGeometry(0.185, 0.235, 0.54, 10).translate(
      upSackP[0],
      upSackP[1],
      upSackP[2]
    ),
    burlapWarm
  );
  m.add(
    new THREE.TorusGeometry(0.15, 0.022, 6, 12)
      .rotateX(Math.PI / 2)
      .translate(upSackP[0], 0.605, upSackP[2]),
    twine
  );
  m.add(new THREE.ConeGeometry(0.155, 0.13, 8).translate(upSackP[0], 0.685, upSackP[2]), burlap);

  // Pair of Galvanized Feed Buckets filled with seed grain beside the duckboard pallet
  const addFeedBucket = (
    px: number,
    pz: number,
    rTop: number,
    h: number,
    fillCol: string,
    bailYaw: number
  ) => {
    s.add(new THREE.CylinderGeometry(rTop, rTop * 0.78, h, 14).translate(px, h / 2, pz), galvLight);
    s.add(
      new THREE.TorusGeometry(rTop * 1.01, 0.011, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(px, h - 0.01, pz),
      galvDark
    );
    s.add(
      new THREE.TorusGeometry(rTop * 0.88, 0.008, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(px, h * 0.48, pz),
      galvMid
    );
    m.add(
      new THREE.CylinderGeometry(rTop * 0.9, rTop * 0.9, 0.026, 12).translate(px, h - 0.032, pz),
      fillCol
    );
    s.add(
      new THREE.TorusGeometry(rTop * 0.98, 0.009, 6, 14, Math.PI)
        .rotateY(bailYaw)
        .translate(px, h, pz),
      iron
    );
  };
  addFeedBucket(-4.46, -5.18, 0.16, 0.31, strawGold, 0.42);
  addFeedBucket(-4.14, -5.46, 0.145, 0.27, oatGrain, -0.55);

  // Leaning wooden four-tine hay pitchfork resting cleanly against barn rear siding
  // (x ~ -4.04, strictly clear of white corner post x <= -4.17 & harness rack x >= -3.31).
  m.beam([-4.06, 0.29, -4.48], [-4.02, 1.44, -4.24], 0.032, pine);
  s.box([0.34, 0.038, 0.038], [-4.06, 0.28, -4.48], iron, 0.06);
  for (const off of [-0.14, -0.045, 0.045, 0.14] as const) {
    s.beam([-4.06 + off, 0.28, -4.48], [-4.06 + off, 0.018, -4.54], 0.016, iron);
  }

  // 1d. Cotswold Dry-Stone Rear Barnyard Sunflower, Poppy & Cornflower Border Bed
  // softening the bare foreground grass beside the gravel shoulder & wheatfield path
  // ([+0.75, 0, -10.25], strictly clear of gravel z >= -9.30, bales x >= 3.70 & stone path x >= 6.4).
  addCotswoldMeadowBed(0.75, -10.25, 2.24, 0.88, 0.08, 2, Math.PI + 0.42, [
    [-0.78, 0.18, 1.06],
    [-0.24, 0.22, 1.24],
    [0.32, 0.19, 1.16],
    [0.8, 0.16, 0.98],
  ]);

  // 1e. Forged Barnyard Rear Dusk Lantern Post ([+2.52, 0, -9.65], clear of bales & gravel shoulder)
  addForgedLanternPost(2.52, -9.65);

  // =========================================================================
  // 2. FARM WINDMILL NORTH MEADOW & WALK (`Windmill` at [15, 0, -15])
  // Stone walk FARM_REALM_PATHS[0] occupies x in [6.4, 9.6], with stone walls
  // at x = 5.7 (west) and x = 10.3 (east). Every piece below sits strictly
  // outside x in [5.56, 10.44], clear of windmill sails, bench [11.45, -20.65],
  // stepping flagstones, grinding table, spare millstones, and far hay-cart.
  // =========================================================================

  // 2a. Weathered Oak Two-Wheeled Miller's Grain-Cart & Hooped Oak Flour Cask
  // loaded with tied burlap Millbrook flour sacks on open west meadow grass
  // ([+3.15, 0, -20.45], yaw = 0.44; flour cask pad at [+4.42, 0, -19.55]).
  const mcX = 3.15;
  const mcZ = -20.45;
  const mcYaw = 0.44;
  const mcF = makeLocalFrame(mcX, mcZ, mcYaw);
  // Twin 8-spoke weathered-oak wheels with satin iron tires & banded oak hubs seated on y = 0
  for (const wxSide of [-0.66, 0.66] as const) {
    const addCartWheel = (target: PlotGeometry, geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(Math.PI / 2);
      geom.translate(wxSide, 0.48, -0.06);
      geom.rotateY(mcYaw);
      geom.translate(mcX, 0, mcZ);
      target.add(geom, col);
    };
    addCartWheel(m, new THREE.TorusGeometry(0.44, 0.036, 7, 18), oakWarm);
    addCartWheel(s, new THREE.TorusGeometry(0.478, 0.015, 6, 18), iron);
    addCartWheel(
      m,
      new THREE.CylinderGeometry(0.078, 0.078, 0.15, 10).rotateX(Math.PI / 2),
      oakDark
    );
    addCartWheel(s, new THREE.CylinderGeometry(0.084, 0.084, 0.042, 10).rotateX(Math.PI / 2), iron);
    for (let sp = 0; sp < 8; sp += 1) {
      addCartWheel(
        m,
        new THREE.CylinderGeometry(0.018, 0.022, 0.4, 6)
          .translate(0, 0.2, 0)
          .rotateZ((sp * Math.PI) / 4),
        pine
      );
    }
  }
  // Forged iron axle, planked oak deck, slatted side-raves, headboard & resting draw-shafts
  s.box([1.46, 0.065, 0.065], mcF.pt(0, 0.48, -0.06), iron, mcYaw);
  m.box([1.14, 0.075, 1.88], mcF.pt(0, 0.59, 0), oakDark, mcYaw);
  for (let p = -2; p <= 2; p += 1) {
    m.box([0.2, 0.028, 1.84], mcF.pt(p * 0.215, 0.638, 0), pine, mcYaw);
  }
  for (const sx of [-0.54, 0.54] as const) {
    const out = Math.sign(sx);
    for (const sz of [-0.84, -0.28, 0.28, 0.84] as const) {
      m.beam(mcF.pt(sx, 0.61, sz), mcF.pt(sx + out * 0.08, 1.12, sz), 0.048, oakDark);
    }
    for (const [ry, off] of [
      [0.8, 0.03],
      [0.98, 0.06],
      [1.1, 0.08],
    ] as const) {
      m.box([0.042, 0.07, 1.88], mcF.pt(sx + out * off, ry, 0), oakWarm, mcYaw);
    }
    // Resting oak pulling shafts sloping cleanly onto a grounded timber chock
    m.beam(mcF.pt(sx * 0.72, 0.56, 0.88), mcF.pt(sx * 0.62, 0.08, 2.18), 0.062, oakWarm);
  }
  m.box([0.84, 0.075, 0.15], mcF.pt(0, 0.0375, 2.04), oakDark, mcYaw);
  for (const ry of [0.78, 0.98] as const) {
    m.box([1.12, 0.075, 0.042], mcF.pt(0, ry, -0.89), oakWarm, mcYaw);
  }
  // Cargo: Four plump tied burlap Millbrook flour sacks inside cart bed
  const addCartFlourSack = (lx: number, ly: number, lz: number, yawOff: number, col: string) => {
    const p = mcF.pt(lx, ly, lz);
    m.add(
      new THREE.DodecahedronGeometry(0.26, 1)
        .scale(1.36, 0.54, 0.92)
        .rotateY(mcYaw + yawOff)
        .translate(p[0], p[1], p[2]),
      col
    );
    m.box([0.48, 0.046, 0.22], mcF.pt(lx, ly + 0.12, lz), sackBand, mcYaw + yawOff);
  };
  addCartFlourSack(-0.14, 0.79, -0.44, 0.08, burlap);
  addCartFlourSack(0.16, 0.79, 0.06, -0.1, burlapWarm);
  addCartFlourSack(-0.04, 1.02, -0.22, 0.14, burlap);
  // Upright twine-tied burlap Millbrook flour sack seated toward front of cart bed
  const cartUpP = mcF.pt(-0.18, 0.928, 0.44);
  m.add(
    new THREE.CylinderGeometry(0.2, 0.245, 0.56, 10).translate(cartUpP[0], cartUpP[1], cartUpP[2]),
    burlapWarm
  );
  m.add(
    new THREE.TorusGeometry(0.16, 0.022, 6, 12)
      .rotateX(Math.PI / 2)
      .translate(cartUpP[0], 1.19, cartUpP[2]),
    twine
  );
  m.add(new THREE.ConeGeometry(0.165, 0.14, 8).translate(cartUpP[0], 1.27, cartUpP[2]), burlap);
  // Loose golden straw wisps beneath the miller's grain-cart
  for (const [dx, dz, yaw] of [
    [-0.86, -0.35, 0.4],
    [0.84, 0.28, -0.5],
    [0.12, -1.04, 0.75],
    [-0.28, 1.15, -0.22],
  ] as const) {
    const wp = mcF.pt(dx, 0, dz);
    addStrawWisp(wp[0], wp[2], 0.36, mcYaw + yaw, dx > 0);
  }

  // Hooped Oak Flour Cask with flour-dusted lid, wooden scoop & tied burlap sack
  // seated on a mossy limestone pad beside the cart at [+4.42, 0, -19.55]
  const fkX = 4.42;
  const fkZ = -19.55;
  const fkYaw = -0.18;
  const fkF = makeLocalFrame(fkX, fkZ, fkYaw);
  m.box([1.14, 0.045, 0.96], [fkX, 0.0225, fkZ], stoneMoss, fkYaw);
  m.box([1.02, 0.016, 0.84], [fkX, 0.048, fkZ], stoneLight, fkYaw);
  const caskP = fkF.pt(-0.2, 0.056, -0.04);
  m.add(
    new THREE.CylinderGeometry(0.265, 0.245, 0.8, 14).translate(caskP[0], caskP[1] + 0.4, caskP[2]),
    pineDark
  );
  m.add(
    new THREE.CylinderGeometry(0.245, 0.245, 0.032, 14).translate(
      caskP[0],
      caskP[1] + 0.805,
      caskP[2]
    ),
    flourDust
  );
  for (const hy of [0.16, 0.44, 0.7] as const) {
    s.add(
      new THREE.TorusGeometry(0.268, 0.014, 6, 16)
        .rotateX(Math.PI / 2)
        .translate(caskP[0], caskP[1] + hy, caskP[2]),
      iron
    );
  }
  // Carved wooden flour scoop resting atop the oak cask lid
  fkF.addMatte(
    new THREE.CylinderGeometry(0.042, 0.036, 0.14, 8)
      .rotateZ(Math.PI / 2)
      .rotateY(0.35)
      .translate(-0.18, 0.9, -0.02),
    pine
  );
  m.box([0.11, 0.026, 0.026], fkF.pt(-0.29, 0.905, 0.02), oakDark, fkYaw + 0.35);
  // Smaller tied burlap flour sack resting beside the cask on the flagstone pad
  const padSackP = fkF.pt(0.26, 0.292, 0.1);
  m.add(
    new THREE.CylinderGeometry(0.175, 0.215, 0.48, 10).translate(
      padSackP[0],
      padSackP[1],
      padSackP[2]
    ),
    burlap
  );
  m.add(
    new THREE.TorusGeometry(0.145, 0.02, 6, 12)
      .rotateX(Math.PI / 2)
      .translate(padSackP[0], 0.51, padSackP[2]),
    twine
  );
  m.add(
    new THREE.ConeGeometry(0.148, 0.12, 8).translate(padSackP[0], 0.58, padSackP[2]),
    burlapWarm
  );

  // 2b. Rustic Split-Rail Meadow Fence Corner (2 short weathered oak L-panels)
  // framing the open foreground meadow beside the wooden bench ([11.55..14.35, 0, -24.45..-22.05])
  const meadowFencePosts: readonly [number, number][] = [
    [11.55, -24.45],
    [14.35, -24.45],
    [14.35, -22.05],
  ];
  for (const [fpx, fpz] of meadowFencePosts) {
    m.box([0.12, 1.06, 0.12], [fpx, 0.53, fpz], oakDark);
    m.add(
      new THREE.ConeGeometry(0.088, 0.075, 4).rotateY(Math.PI / 4).translate(fpx, 1.095, fpz),
      oakWarm
    );
  }
  for (const ry of [0.42, 0.84] as const) {
    m.box([2.88, 0.09, 0.055], [12.95, ry, -24.45], oakWarm);
    m.box([0.055, 0.09, 2.48], [14.35, ry, -23.25], oakWarm);
  }
  m.beam([14.35, 0.18, -24.45], [13.52, 0.84, -24.45], 0.052, pineDark);

  // Two Lush Cotswold Poppy, Sunflower & Lavender Meadow Border Beds framing both sides
  // of the windmill stone walk: East bed ([+12.85, 0, -23.45]) tucked cleanly inside the
  // split-rail corner beside the bench, West bed ([+4.35, 0, -23.45]) across the stone walk.
  addCotswoldMeadowBed(12.85, -23.45, 2.15, 0.88, -0.08, 4, Math.PI - 0.55, [
    [-0.72, 0.18, 1.04],
    [-0.2, 0.22, 1.22],
    [0.32, 0.18, 1.14],
    [0.74, 0.16, 0.96],
  ]);
  addCotswoldMeadowBed(4.35, -23.45, 0.92, 2.35, 0.05, 7, Math.PI - 0.5, [
    [-0.18, -0.82, 1.08],
    [-0.22, -0.26, 1.26],
    [-0.18, 0.28, 1.16],
    [-0.16, 0.78, 1.0],
  ]);

  // 2c. Carved Oak "MILLBROOK WINDMILL - 1848" Heritage Signpost framing the east verge
  // of the windmill walk ([+11.25, 0, -18.85], yaw = -0.58, double-sided lettering,
  // strictly clear of east wall x = 10.44, bench [11.45, -20.65] & millstone [12.35, -16.85]).
  const sgX = 11.25;
  const sgZ = -18.85;
  const sgYaw = -0.58;
  const sgF = makeLocalFrame(sgX, sgZ, sgYaw);
  // Mossy dressed limestone plinths & twin chamfered oak posts with pyramidal finials
  for (const dx of [-0.54, 0.54] as const) {
    m.box([0.24, 0.1, 0.24], sgF.pt(dx, 0.05, 0), stoneMoss, sgYaw);
    m.box([0.11, 1.62, 0.11], sgF.pt(dx, 0.91, 0), oakDark, sgYaw);
    sgF.addMatte(
      new THREE.ConeGeometry(0.082, 0.08, 4).rotateY(Math.PI / 4).translate(dx, 1.76, 0),
      oakWarm
    );
    // Diagonal timber knee braces under the rain hood
    m.beam(sgF.pt(dx, 1.38, 0), sgF.pt(dx - Math.sign(dx) * 0.22, 1.66, 0), 0.045, pineDark);
  }
  // Pitched terracotta-and-oak rain hood & bargeboards capping the heritage signpost
  m.box([1.34, 0.075, 0.11], sgF.pt(0, 1.72, 0), oakDark, sgYaw);
  for (const side of [-1, 1] as const) {
    sgF.addMatte(
      new THREE.BoxGeometry(1.44, 0.05, 0.28).rotateX(side * 0.36).translate(0, 1.81, side * 0.11),
      roofTerracotta
    );
  }
  m.box([1.48, 0.055, 0.085], sgF.pt(0, 1.865, 0), oakDark, sgYaw);
  // Carved oak signboard casing & double-sided deep forest-green painted faces
  m.box([1.18, 0.56, 0.072], sgF.pt(0, 1.34, 0), oakDark, sgYaw);
  for (const side of [-1, 1] as const) {
    const faceZ = side * 0.042;
    const borderZ = side * 0.051;
    const textZ = side * 0.057;
    m.box([1.06, 0.44, 0.012], sgF.pt(0, 1.34, faceZ), barnGreen, sgYaw);
    for (const dy of [-0.19, 0.19] as const) {
      m.box([0.98, 0.016, 0.008], sgF.pt(0, 1.34 + dy, borderZ), creamBright, sgYaw);
    }
    for (const dx of [-0.48, 0.48] as const) {
      m.box([0.016, 0.39, 0.008], sgF.pt(dx, 1.34, borderZ), creamBright, sgYaw);
    }
    // Brass date flourishes & wrought-iron corner brackets
    for (const sx of [-0.36, 0.36] as const) {
      const dp = sgF.pt(sx, 1.235, textZ);
      s.add(
        new THREE.OctahedronGeometry(0.024, 0)
          .scale(1.2, 0.75, 0.55)
          .translate(dp[0], dp[1], dp[2]),
        brassBright
      );
    }
    for (const sx of [-0.54, 0.54] as const) {
      for (const sy of [-0.22, 0.22] as const) {
        s.box([0.085, 0.05, 0.016], sgF.pt(sx, 1.34 + sy, faceZ), iron, sgYaw);
      }
    }
  }

  // 2d. Second Forged Meadow Dusk Lantern Post framing the right side of the windmill walk
  // ([+11.15, 0, -22.45], clear of east wall x = 10.44, bench [11.45, -20.65] & bed x >= 11.74).
  addForgedLanternPost(11.15, -22.45);

  const matte = m.finish();
  matte.name = 'farm-rear-windmill-meadow-craft-matte';
  const satin = s.finish();
  satin.name = 'farm-rear-windmill-meadow-craft-satin';
  return { matte, satin };
}

const get_FARM_REAR_WINDMILL_MEADOW_GEOMETRIES = lazyGeometry(
  createFarmRearAndWindmillMeadowCraftGeometries
);
const FARM_REAR_WINDMILL_MEADOW_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const FARM_REAR_WINDMILL_MEADOW_SATIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.46,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);
const FARM_REAR_WINDMILL_MEADOW_LANTERN_LENS = (() => {
  const lens = new PlotGeometry();
  // Red barn rear barnyard forged dusk lantern post lens ([+2.52, 2.55, -9.65])
  lens.box([0.2, 0.26, 0.2], [2.52, 2.55, -9.65], '#ffe6ba');
  // Windmill north meadow forged dusk lantern post lens ([+11.15, 2.55, -22.45])
  lens.box([0.2, 0.26, 0.2], [11.15, 2.55, -22.45], '#ffe6ba');
  const g = lens.finish();
  g.name = 'farm-rear-windmill-meadow-lantern-lenses';
  return g;
})();

const FarmRearAndWindmillMeadowCraft: React.FC = React.memo(() => {
  const FARM_REAR_WINDMILL_MEADOW_GEOMETRIES = get_FARM_REAR_WINDMILL_MEADOW_GEOMETRIES();
  return (
    <group name="farm-rear-windmill-meadow-craft-group">
      <mesh
        name="farm-rear-windmill-meadow-craft-matte"
        geometry={FARM_REAR_WINDMILL_MEADOW_GEOMETRIES.matte}
        material={FARM_REAR_WINDMILL_MEADOW_MATTE_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="farm-rear-windmill-meadow-craft-satin"
        geometry={FARM_REAR_WINDMILL_MEADOW_GEOMETRIES.satin}
        material={FARM_REAR_WINDMILL_MEADOW_SATIN_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="farm-rear-windmill-meadow-lantern-lenses"
        geometry={FARM_REAR_WINDMILL_MEADOW_LANTERN_LENS}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      <group position={[2.52, 0.04, -9.65]}>
        <ExteriorLampPool radius={4.6} />
      </group>
      <group position={[11.15, 0.04, -22.45]}>
        <ExteriorLampPool radius={4.8} />
      </group>
      <Text
        position={[2.82, 2.725, -4.268]}
        rotation={[0, Math.PI, 0]}
        fontSize={0.105}
        color="#f6f2e6"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        surface="painted"
      >
        HAY &amp; GRAIN
      </Text>
      <Text
        position={[2.82, 2.615, -4.268]}
        rotation={[0, Math.PI, 0]}
        fontSize={0.088}
        color="#e5cb85"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        surface="painted"
      >
        STORE
      </Text>
      <group position={[11.25, 1.34, -18.85]} rotation={[0, -0.58, 0]}>
        {([-1, 1] as const).map((side) => (
          <group
            key={`windmill-sign-${side}`}
            position={[0, 0, side * 0.056]}
            rotation={[0, side > 0 ? 0 : Math.PI, 0]}
          >
            <Text
              position={[0, 0.052, 0]}
              fontSize={0.084}
              color="#f6f2e6"
              anchorX="center"
              anchorY="middle"
              fontWeight="bold"
              lineHeight={1.15}
              textAlign="center"
              surface="painted"
            >
              {'MILLBROOK\nWINDMILL'}
            </Text>
            <Text
              position={[0, -0.105, 0]}
              fontSize={0.068}
              color="#e5cb85"
              anchorX="center"
              anchorY="middle"
              fontWeight="bold"
              surface="painted"
            >
              1848
            </Text>
          </group>
        ))}
      </group>
    </group>
  );
});
FarmRearAndWindmillMeadowCraft.displayName = 'FarmRearAndWindmillMeadowCraft';

/**
 * Rural farmyard craft for the Farmhouse +X front entrance, Kitchen-Garden
 * Victorian water hand-pump vignette, and Roadside Cow-Paddock outer verge &
 * foreground corner (r117-farmhouse-south-frontage.png, r117-farm-livestock-pasture.png).
 * Built into two strictly dielectric static merged meshes (matte stone/timber/
 * foliage/straw/wicker at roughness 0.84 + satin cast-iron/galvanized/brass/glass/
 * water at roughness 0.58, both metalness 0) plus a dusk lantern lens mesh,
 * keeping FARM_REALM_GEOMETRY untouched and staying clear of every cow wander
 * bound, fence rail, tree trunk, road kerb, and existing prop.
 */
function createFarmhousePorchAndPastureVergeCraftGeometries(): {
  matte: THREE.BufferGeometry;
  satin: THREE.BufferGeometry;
} {
  const m = new PlotGeometry();
  const s = new PlotGeometry();

  // Matte dielectric palette (roughness 0.84, metalness 0)
  const oakDark = '#523b26';
  const oakWarm = '#755336';
  const pine = '#8d6c47';
  const pineDark = '#62482c';
  const cedarWarm = '#8c5136';
  const cedarDark = '#6c3b25';
  const coirDark = '#6e4e2a';
  const coirMid = '#876439';
  const cotswoldWarm = '#b8a888';
  const cotswoldCap = '#ccc0a2';
  const cotswoldShade = '#96876b';
  const stoneMoss = '#787564';
  const stoneLight = '#a8a293';
  const soilDark = '#3f2f23';
  const roofTerracotta = '#964734';
  const barnGreen = '#244736';
  const creamBright = '#f1ead8';
  const goldPaint = '#dfd0a2';
  const slateChalk = '#2c3438';
  const wickerLight = '#b58b50';
  const wickerDark = '#876233';
  const strawGold = '#d6b45a';
  const strawShade = '#bd9840';
  const twine = '#5c462b';
  const saltPink = '#e2c8be';
  const saltCap = '#f0e4dc';
  const appleRed = '#c62f2b';
  const appleDeep = '#9c2220';
  const appleGreen = '#6e9f36';
  const eggCream = '#f3ebd8';
  const eggSpeckle = '#d4b48c';
  const eggBrown = '#a8764c';
  const hoseGreenA = '#2a5438';
  const hoseGreenB = '#1f412b';
  const leafDark = '#29512b';
  const leafMid = '#3d6e39';
  const leafSage = '#5b7c56';
  const ryeBlade = '#4c7738';
  const sunflowerGold = '#efb922';
  const sunflowerWarm = '#d9981c';
  const sunflowerCore = '#3c2818';
  const poppyRed = '#c82d2a';
  const poppyCore = '#231c18';
  const daisyWhite = '#f5f2e8';
  const buttercup = '#e6bc2c';
  const lavenderA = '#7d62a8';
  const lavenderB = '#9679c2';

  // Satin dielectric palette (roughness 0.58, metalness 0)
  const iron = '#30363b';
  const pumpGreen = '#244738';
  const galvLight = '#aeb7bc';
  const galvMid = '#8e989d';
  const brass = '#b8933e';
  const brassBright = '#cfa94c';
  const troughWater = '#3a6c80';
  const milkCream = '#f4efe2';
  const bottleGlass = '#d2e2e8';
  const foilRed = '#c4342c';

  const makeLocalFrame = (cx: number, cz: number, yaw: number) => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cosY + lz * sinY,
      ly,
      cz - lx * sinY + lz * cosY,
    ];
    const addMatte = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(yaw);
      geom.translate(cx, 0, cz);
      m.add(geom, col);
    };
    const addSatin = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(yaw);
      geom.translate(cx, 0, cz);
      s.add(geom, col);
    };
    return { pt, addMatte, addSatin };
  };

  const addStrawWisp = (x: number, z: number, len: number, yaw: number, shade = false) => {
    if (HAY_HEAPS) m.parts.push(looseStraw(x, z, len, yaw, shade ? strawShade : strawGold));
    // ART G10: the stick goes when G10 is on for good
    else m.box([len, 0.016, 0.024], [x, 0.012, z], shade ? strawShade : strawGold, yaw);
  };

  const addTwineBale = (
    bx: number,
    by: number,
    bz: number,
    len: number,
    wid: number,
    yaw: number,
    col: string
  ) => {
    if (layBale([bx, by, bz], [len, 0.42, wid], yaw)) return;
    m.box([len, 0.42, wid], [bx, by, bz], col, yaw);
    for (const off of [-len * 0.27, len * 0.27] as const) {
      const ox = Math.cos(yaw) * off;
      const oz = -Math.sin(yaw) * off;
      m.box([0.032, 0.436, wid + 0.016], [bx + ox, by, bz + oz], twine, yaw);
    }
  };

  const addSunflower = (sx: number, baseY: number, sz: number, stemH: number, faceYaw: number) => {
    m.beam([sx, baseY, sz], [sx, baseY + stemH, sz], 0.028, leafMid);
    for (const [lyFrac, side] of [
      [0.36, -1],
      [0.62, 1],
    ] as const) {
      const lx = sx + Math.cos(faceYaw + side * 0.9) * 0.11;
      const lz = sz + Math.sin(faceYaw + side * 0.9) * 0.11;
      m.add(
        new THREE.DodecahedronGeometry(0.095, 0)
          .scale(1.3, 0.45, 0.95)
          .rotateY(faceYaw + side * 0.8)
          .translate(lx, baseY + stemH * lyFrac, lz),
        side < 0 ? leafDark : leafMid
      );
    }
    const headY = baseY + stemH + 0.04;
    const addHead = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateX(0.24);
      geom.rotateY(faceYaw);
      geom.translate(sx, headY, sz);
      m.add(geom, col);
    };
    // Dark seed disc & tilted green calyx (staggered cleanly along head normal)
    addHead(
      new THREE.CylinderGeometry(0.088, 0.072, 0.042, 10).rotateX(Math.PI / 2),
      sunflowerCore
    );
    addHead(
      new THREE.CylinderGeometry(0.112, 0.082, 0.026, 10)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.024),
      leafDark
    );
    // Ten faceted botanical sunflower petals radiating around seed disc
    for (let pt = 0; pt < 10; pt += 1) {
      const pa = (pt / 10) * Math.PI * 2;
      addHead(
        new THREE.DodecahedronGeometry(0.042, 0)
          .scale(0.62, 1.55, 0.36)
          .rotateZ(pa - Math.PI / 2)
          .translate(Math.cos(pa) * 0.125, Math.sin(pa) * 0.125, 0.008),
        pt % 2 === 0 ? sunflowerGold : sunflowerWarm
      );
    }
  };

  const addRoadsideCotswoldBed = (
    cx: number,
    cz: number,
    sizeX: number,
    sizeZ: number,
    yaw: number,
    seed: number,
    sunflowerFaceYaw: number,
    sunflowerOffsets: readonly (readonly [number, number, number])[]
  ) => {
    const f = makeLocalFrame(cx, cz, yaw);
    const wallH = 0.24;
    const longAlongX = sizeX >= sizeZ;
    const majorLen = longAlongX ? sizeX : sizeZ;
    // Stepped Cotswold dry-stone walls, dressed coping cap & proud dark compost soil
    m.box([sizeX, wallH, sizeZ], [cx, wallH / 2, cz], cotswoldWarm, yaw);
    m.box([sizeX + 0.06, 0.045, sizeZ + 0.06], [cx, wallH + 0.024, cz], cotswoldCap, yaw);
    m.box([sizeX - 0.14, 0.072, sizeZ - 0.14], [cx, wallH + 0.046, cz], soilDark, yaw);
    const jointCount = Math.max(3, Math.round(majorLen / 0.46));
    for (let j = 0; j < jointCount; j += 1) {
      const frac = j / (jointCount - 1);
      const off = -majorLen * 0.42 + frac * (majorLen * 0.84);
      if (longAlongX) {
        m.box([0.07, wallH * 0.72, sizeZ + 0.032], f.pt(off, wallH * 0.44, 0), cotswoldShade, yaw);
      } else {
        m.box([sizeX + 0.032, wallH * 0.72, 0.07], f.pt(0, wallH * 0.44, off), cotswoldShade, yaw);
      }
    }
    // Corner mossy fieldstones grounding the bed into the turf
    for (const [cxOff, czOff] of [
      [-sizeX * 0.46, -sizeZ * 0.46],
      [sizeX * 0.46, sizeZ * 0.46],
    ] as const) {
      const cp = f.pt(cxOff, 0.055, czOff);
      m.add(
        new THREE.DodecahedronGeometry(0.135, 0)
          .scale(1.22, 0.46, 1.06)
          .rotateY(yaw + cxOff * 2)
          .translate(cp[0], cp[1], cp[2]),
        cxOff < 0 ? stoneMoss : stoneLight
      );
    }
    const baseY = wallH + 0.082;
    // Tall botanical faceted sunflowers rising along the fence-facing side
    sunflowerOffsets.forEach(([ox, oz, sh], si) => {
      const sp = f.pt(ox, baseY, oz);
      addSunflower(sp[0], baseY, sp[2], sh, sunflowerFaceYaw + ((si % 3) - 1) * 0.16);
    });
    // Multi-cluster faceted foliage, 5-sided violet lavender spikes, crimson poppies & white daisies
    const count = 9;
    for (let i = 0; i < count; i += 1) {
      const frac = i / (count - 1);
      const majorOff = -majorLen * 0.4 + frac * (majorLen * 0.8);
      const minorSpan = (longAlongX ? sizeZ : sizeX) * 0.22;
      const minorOff = ((i + seed) % 2 === 0 ? -1 : 1) * minorSpan;
      const lx = longAlongX ? majorOff : minorOff;
      const lz = longAlongX ? minorOff : majorOff;
      const fp = f.pt(lx, baseY + 0.085 + ((i + seed) % 2) * 0.03, lz);
      const ang = (i + seed) * 0.88;
      m.add(
        new THREE.DodecahedronGeometry(0.145 + ((i + seed) % 3) * 0.02, 0)
          .scale(1.16, 0.76, 1.14)
          .rotateY(ang)
          .translate(fp[0], fp[1], fp[2]),
        (i + seed) % 3 === 0 ? leafDark : (i + seed) % 3 === 1 ? leafMid : leafSage
      );
      m.beam(
        [fp[0], baseY + 0.02, fp[2]],
        [fp[0] + Math.cos(ang) * 0.07, baseY + 0.27 + (i % 3) * 0.04, fp[2] + Math.sin(ang) * 0.07],
        0.017,
        ryeBlade
      );
      const kind = (i + seed) % 3;
      if (kind === 0) {
        // 5-sided violet lavender spire
        m.add(
          new THREE.ConeGeometry(0.035, 0.3 + (i % 2) * 0.04, 5).translate(
            fp[0] + 0.03,
            baseY + 0.3,
            fp[2] - 0.03
          ),
          (i + seed) % 2 === 0 ? lavenderA : lavenderB
        );
      } else if (kind === 1) {
        // Crimson field poppy with dark seed center
        const py = baseY + 0.34 + (i % 2) * 0.055;
        m.beam([fp[0], baseY + 0.06, fp[2]], [fp[0] - 0.02, py, fp[2] + 0.02], 0.015, leafMid);
        m.add(
          new THREE.DodecahedronGeometry(0.06, 0)
            .scale(1.18, 0.54, 1.18)
            .rotateY(ang)
            .translate(fp[0] - 0.02, py + 0.02, fp[2] + 0.02),
          poppyRed
        );
        m.add(
          new THREE.DodecahedronGeometry(0.022, 0).translate(
            fp[0] - 0.02,
            py + 0.044,
            fp[2] + 0.02
          ),
          poppyCore
        );
      } else {
        // White oxeye daisy with golden buttercup center
        const dy = baseY + 0.31 + (i % 2) * 0.05;
        m.beam([fp[0], baseY + 0.06, fp[2]], [fp[0] + 0.02, dy, fp[2] - 0.02], 0.014, leafSage);
        m.add(
          new THREE.DodecahedronGeometry(0.056, 0)
            .scale(1.18, 0.48, 1.18)
            .rotateY(ang)
            .translate(fp[0] + 0.02, dy + 0.018, fp[2] - 0.02),
          daisyWhite
        );
        m.add(
          new THREE.DodecahedronGeometry(0.023, 0).translate(
            fp[0] + 0.02,
            dy + 0.038,
            fp[2] - 0.02
          ),
          buttercup
        );
      }
    }
  };

  // =========================================================================
  // 1. KITCHEN-GARDEN VICTORIAN WATER HAND-PUMP VIGNETTE
  // Positioned in open sunlit lawn beside the firewood store, cold-frame,
  // beehive skep & paddock fence at farm [-7.25, 0, 17.55], yaw = -0.18
  // (world [82.25, 0, 102.45], strictly clear of beehive [-8.95, 18.55],
  // firewood store [-10.2, 15.98], tree [-11.5, 20.5] & fence x = -5.0).
  // =========================================================================
  const wpX = -7.25;
  const wpZ = 17.55;
  const wpYaw = -0.18;
  const wpF = makeLocalFrame(wpX, wpZ, wpYaw);

  // Dressed Cotswold-stone splash apron (mossy base curb + 4 staggered inset flagstones)
  m.box([1.56, 0.048, 1.16], wpF.pt(0, 0.024, 0), stoneMoss, wpYaw);
  for (const [fx, fz, col] of [
    [-0.36, -0.25, cotswoldCap],
    [0.36, -0.24, cotswoldWarm],
    [-0.34, 0.27, cotswoldWarm],
    [0.36, 0.26, cotswoldCap],
  ] as const) {
    m.box([0.66, 0.016, 0.48], wpF.pt(fx, 0.056, fz), col, wpYaw);
  }
  // Four mossy perimeter cobbles & damp-corner foliage tufts anchoring apron into grass
  for (const [cxOff, czOff, idx] of [
    [-0.78, -0.56, 0],
    [0.78, -0.54, 1],
    [-0.76, 0.56, 2],
    [0.78, 0.54, 3],
  ] as const) {
    const cp = wpF.pt(cxOff, 0.046, czOff);
    m.add(
      new THREE.DodecahedronGeometry(0.115, 0)
        .scale(1.24, 0.44, 1.06)
        .rotateY(wpYaw + idx * 0.9)
        .translate(cp[0], cp[1], cp[2]),
      idx % 2 === 0 ? stoneMoss : stoneLight
    );
    if (idx === 0 || idx === 2) {
      m.add(
        new THREE.DodecahedronGeometry(0.11, 0)
          .scale(1.15, 0.72, 1.08)
          .rotateY(idx * 1.1)
          .translate(cp[0] - 0.04, 0.12, cp[2] + 0.03),
        idx === 0 ? leafDark : leafMid
      );
      m.add(
        new THREE.DodecahedronGeometry(0.038, 0).translate(cp[0] - 0.05, 0.21, cp[2] + 0.04),
        idx === 0 ? buttercup : daisyWhite
      );
    }
  }

  // Rectangular carved Cotswold-stone catch-trough seated solidly on splash apron
  const trLx = -0.14;
  const trLz = 0.2;
  for (const sx of [-0.28, 0.28] as const) {
    m.box([0.16, 0.08, 0.42], wpF.pt(trLx + sx, 0.104, trLz), cotswoldShade, wpYaw);
  }
  m.box([0.78, 0.07, 0.46], wpF.pt(trLx, 0.179, trLz), cotswoldWarm, wpYaw);
  // Four separate non-overlapping carved stone basin walls + projecting bevel coping rim
  for (const dz of [-0.196, 0.196] as const) {
    m.box([0.78, 0.24, 0.068], wpF.pt(trLx, 0.334, trLz + dz), cotswoldWarm, wpYaw);
    m.box([0.82, 0.032, 0.088], wpF.pt(trLx, 0.47, trLz + dz), cotswoldCap, wpYaw);
  }
  for (const dx of [-0.356, 0.356] as const) {
    m.box([0.068, 0.24, 0.324], wpF.pt(trLx + dx, 0.334, trLz), cotswoldShade, wpYaw);
    m.box([0.088, 0.032, 0.304], wpF.pt(trLx + dx, 0.47, trLz), cotswoldCap, wpYaw);
  }
  // Clear reflective water surface recessed inside the stone catch-trough
  s.box([0.62, 0.028, 0.31], wpF.pt(trLx, 0.412, trLz), troughWater, wpYaw);

  // Victorian Cast-Iron & Galvanized Garden Water Hand-Pump on stepped limestone plinth
  const pmLx = -0.14;
  const pmLz = -0.25;
  const pmBase = wpF.pt(pmLx, 0, pmLz);
  m.box([0.42, 0.1, 0.42], wpF.pt(pmLx, 0.114, pmLz), stoneMoss, wpYaw);
  m.box([0.36, 0.022, 0.36], wpF.pt(pmLx, 0.175, pmLz), stoneLight, wpYaw);
  // Cast-iron bolted mounting flange, pedestal column, heritage green barrel & galvanized sleeve
  s.add(
    new THREE.CylinderGeometry(0.135, 0.155, 0.045, 8).translate(pmBase[0], 0.208, pmBase[2]),
    iron
  );
  for (let b = 0; b < 4; b += 1) {
    const ba = (b / 4) * Math.PI * 2 + Math.PI / 4;
    const bp = wpF.pt(pmLx + Math.cos(ba) * 0.115, 0.236, pmLz + Math.sin(ba) * 0.115);
    s.add(new THREE.OctahedronGeometry(0.016, 0).translate(bp[0], bp[1], bp[2]), galvLight);
  }
  s.add(
    new THREE.CylinderGeometry(0.068, 0.095, 0.42, 10).translate(pmBase[0], 0.44, pmBase[2]),
    iron
  );
  s.add(
    new THREE.CylinderGeometry(0.102, 0.096, 0.34, 12).translate(pmBase[0], 0.82, pmBase[2]),
    pumpGreen
  );
  for (const hy of [0.66, 0.96] as const) {
    s.add(
      new THREE.TorusGeometry(0.106, 0.013, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(pmBase[0], hy, pmBase[2]),
      galvLight
    );
  }
  s.add(
    new THREE.CylinderGeometry(0.088, 0.098, 0.12, 12).translate(pmBase[0], 1.04, pmBase[2]),
    galvMid
  );
  s.add(
    new THREE.CylinderGeometry(0.055, 0.092, 0.072, 10).translate(pmBase[0], 1.135, pmBase[2]),
    iron
  );
  s.add(new THREE.OctahedronGeometry(0.036, 0).translate(pmBase[0], 1.198, pmBase[2]), brassBright);
  // Sweeping antique-brass pitcher spout aimed cleanly +Z over the stone catch-trough
  s.beam(wpF.pt(pmLx, 0.85, pmLz + 0.08), wpF.pt(pmLx, 0.84, pmLz + 0.34), 0.044, brass);
  s.beam(wpF.pt(pmLx, 0.84, pmLz + 0.34), wpF.pt(pmLx, 0.74, pmLz + 0.39), 0.036, brassBright);
  // Cast-iron bucket-hook lug beneath the brass spout
  s.beam(wpF.pt(pmLx, 0.81, pmLz + 0.25), wpF.pt(pmLx, 0.73, pmLz + 0.27), 0.018, iron);
  // Forged fulcrum lug & curved S-profile cast-iron pump lever handle extending -X
  s.box([0.11, 0.09, 0.06], wpF.pt(pmLx - 0.11, 0.98, pmLz), iron, wpYaw);
  s.beam(wpF.pt(pmLx - 0.12, 0.99, pmLz), wpF.pt(pmLx - 0.36, 0.91, pmLz), 0.03, iron);
  s.beam(wpF.pt(pmLx - 0.36, 0.91, pmLz), wpF.pt(pmLx - 0.48, 0.62, pmLz), 0.026, iron);
  const gripP = wpF.pt(pmLx - 0.48, 0.59, pmLz);
  s.add(
    new THREE.DodecahedronGeometry(0.036, 0)
      .scale(0.85, 1.35, 0.85)
      .translate(gripP[0], gripP[1], gripP[2]),
    iron
  );

  // Cooped oak water bucket with iron hoops & arching bail handle seated on apron corner
  const obP = wpF.pt(0.42, 0.064, 0.25);
  m.add(
    new THREE.CylinderGeometry(0.155, 0.122, 0.3, 12).translate(obP[0], obP[1] + 0.15, obP[2]),
    oakWarm
  );
  for (const [hy, hr] of [
    [0.08, 0.132],
    [0.24, 0.152],
  ] as const) {
    s.add(
      new THREE.TorusGeometry(hr, 0.011, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(obP[0], obP[1] + hy, obP[2]),
      iron
    );
  }
  s.add(
    new THREE.CylinderGeometry(0.142, 0.142, 0.022, 12).translate(obP[0], obP[1] + 0.265, obP[2]),
    troughWater
  );
  s.add(
    new THREE.TorusGeometry(0.152, 0.009, 6, 14, Math.PI)
      .rotateY(wpYaw + 0.35)
      .translate(obP[0], obP[1] + 0.3, obP[2]),
    iron
  );
  m.add(
    new THREE.CylinderGeometry(0.017, 0.017, 0.085, 8)
      .rotateZ(Math.PI / 2)
      .rotateY(wpYaw + 0.35)
      .translate(obP[0], obP[1] + 0.452, obP[2]),
    oakDark
  );

  // Red-cedar hose-post with forged iron saddle & coiled dark-green garden hose + brass nozzle
  const hpLx = 0.54;
  const hpLz = -0.22;
  m.box([0.24, 0.08, 0.24], wpF.pt(hpLx, 0.104, hpLz), stoneMoss, wpYaw);
  m.box([0.11, 1.02, 0.11], wpF.pt(hpLx, 0.654, hpLz), cedarWarm, wpYaw);
  wpF.addMatte(
    new THREE.ConeGeometry(0.086, 0.075, 4).rotateY(Math.PI / 4).translate(hpLx, 1.2, hpLz),
    cedarDark
  );
  // Wrought-iron hose saddle hanger bolted to front (+Z) face of cedar post
  s.box([0.095, 0.18, 0.022], wpF.pt(hpLx, 0.86, hpLz + 0.066), iron, wpYaw);
  s.box([0.14, 0.032, 0.16], wpF.pt(hpLx, 0.89, hpLz + 0.14), iron, wpYaw);
  s.box([0.14, 0.08, 0.024], wpF.pt(hpLx, 0.92, hpLz + 0.215), iron, wpYaw);
  // Five neatly looped coils of dark-green garden hose (staggered 28 mm apart, zero coplanar overlap)
  for (let c = 0; c < 5; c += 1) {
    wpF.addMatte(
      new THREE.TorusGeometry(0.168 + (c % 2) * 0.008, 0.017, 7, 16)
        .scale(0.86, 1.18, 1.0)
        .translate(hpLx, 0.72, hpLz + 0.095 + c * 0.028),
      c % 2 === 0 ? hoseGreenA : hoseGreenB
    );
  }
  // Trailing hose tail curving down to the splash apron with turned antique-brass spray nozzle
  m.beam(
    wpF.pt(hpLx + 0.12, 0.56, hpLz + 0.18),
    wpF.pt(hpLx + 0.15, 0.26, hpLz + 0.25),
    0.032,
    hoseGreenA
  );
  m.beam(
    wpF.pt(hpLx + 0.15, 0.26, hpLz + 0.25),
    wpF.pt(hpLx + 0.05, 0.088, hpLz + 0.34),
    0.032,
    hoseGreenB
  );
  wpF.addSatin(
    new THREE.CylinderGeometry(0.012, 0.022, 0.095, 8)
      .rotateX(Math.PI / 2)
      .rotateY(-0.35)
      .translate(hpLx + 0.01, 0.088, hpLz + 0.4),
    brassBright
  );

  // =========================================================================
  // 2. FARMHOUSE +X FRONT ENTRANCE CRAFT (`Farmhouse` at [-10, 0, 12],
  // wall face x = -6.28, brown door z = 11.78, doorstep x in [-6.31, -5.61],
  // z in [11.18, 12.38], flowerbox z in [12.32, 13.44] at y in [0.88, 1.24],
  // cow paddock -X fence at x = -5.0).
  // =========================================================================

  // 2a. Four Weathered Cotswold Stepping Flagstones leading cleanly from front doorstep
  // along the +X corridor toward the barnyard path (clear of fence x = -5.0 & wagon wheel)
  // Under F8 the door is further back, so one more stone reaches its step.
  const tidyFront = artOn('F8');
  const porchStones: readonly [number, number, number, number, number, boolean][] = [
    [-6.08, 11.6, 0.54, 0.5, -0.04, false],
    [-5.44, 11.55, 0.56, 0.48, 0.06, true],
    [-5.52, 10.88, 0.58, 0.46, -0.08, false],
    [-5.72, 10.18, 0.6, 0.48, 0.09, true],
    [-6.24, 9.58, 0.62, 0.5, 0.24, false],
  ];
  for (const [sx, sz, sw, sd, syaw, warm] of porchStones.slice(tidyFront ? 0 : 1)) {
    m.box([sw, 0.032, sd], [sx, 0.016, sz], warm ? cotswoldWarm : stoneMoss, syaw);
    m.box([sw - 0.08, 0.012, sd - 0.08], [sx, 0.038, sz], warm ? cotswoldCap : stoneLight, syaw);
  }

  // 2b. Braided Woven Coir Doormat Perimeter Trim & Textured Weave Ribs enhancing
  // the existing doorstep mat ([-5.94, 0.09, 11.78], size [0.46, 0.024, 0.72], top y = 0.102).
  // Perimeter strips sit strictly outside mat edges; weave ribs sit 6 mm proud of y = 0.102.
  const [matX, matZ] = tidyFront ? [-6.92, 11.51] : [-5.94, 11.78];
  for (const dx of [-0.252, 0.252] as const) {
    m.box([0.04, 0.026, 0.8], [matX + dx, 0.093, matZ], coirDark);
  }
  for (const dz of [-0.382, 0.382] as const) {
    m.box([0.464, 0.026, 0.04], [matX, 0.093, matZ + dz], coirDark);
  }
  for (let r = -2; r <= 2; r += 1) {
    m.box([0.38, 0.008, 0.036], [matX, 0.108, matZ + r * 0.13], r % 2 === 0 ? coirDark : coirMid);
  }

  // 2c. Compact Weathered-Oak Porch Bench beside the +X front window & door
  // at farm [-5.90, 0, 13.68] (faces +X into pasture, z in [13.12, 14.24], x in [-6.11, -5.69],
  // top y = 0.78 m strictly 10 cm below window flowerbox bottom y = 0.88 m, 59 cm clear of fence).
  const pbX = tidyFront ? -7.06 : -5.9;
  const pbZ = 13.68;
  // Twin dressed Cotswold stone foot pavers seated cleanly at y = 0
  for (const dz of [-0.38, 0.38] as const) {
    m.box([0.48, 0.036, 0.48], [pbX, 0.018, pbZ + dz], stoneMoss);
    m.box([0.4, 0.012, 0.4], [pbX, 0.042, pbZ + dz], cotswoldCap);
  }
  // Weathered-oak end frames, lower stretcher rail & armrests
  for (const dz of [-0.48, 0.48] as const) {
    // Front & rear oak legs
    m.box([0.065, 0.56, 0.065], [pbX + 0.16, 0.328, pbZ + dz], oakDark);
    m.box([0.065, 0.73, 0.065], [pbX - 0.16, 0.413, pbZ + dz], oakDark);
    // Side seat apron & armrest cap
    m.box([0.38, 0.055, 0.052], [pbX, 0.41, pbZ + dz], oakWarm);
    m.box([0.42, 0.045, 0.072], [pbX + 0.01, 0.61, pbZ + dz], oakWarm);
  }
  m.box([0.052, 0.052, 0.96], [pbX, 0.2, pbZ], pineDark);
  // Three weathered-oak seat slats & two backrest rails facing +X
  for (const dx of [-0.11, 0.01, 0.13] as const) {
    m.box([0.1, 0.036, 1.1], [pbX + dx, 0.452, pbZ], pine);
  }
  for (const by of [0.6, 0.735] as const) {
    m.box([0.036, 0.095, 1.1], [pbX - 0.175, by, pbZ], oakWarm);
  }
  // Subtle wrought-iron corner bolt heads along backrest ends
  for (const dz of [-0.48, 0.48] as const) {
    for (const by of [0.6, 0.735] as const) {
      s.box([0.018, 0.022, 0.022], [pbX - 0.15, by, pbZ + dz], iron);
    }
  }

  // 2d. Slatted Timber Crate with 3 Cream Glass Milk Bottles by the +X threshold
  // at farm [-5.96, 0, 12.66], yaw = -0.10 (clear of doorstep z = 12.38 & bench z = 13.12)
  const crX = tidyFront ? -7.38 : -5.96;
  const crZ = 12.66;
  const crYaw = -0.1;
  const crF = makeLocalFrame(crX, crZ, crYaw);
  m.box([0.46, 0.036, 0.4], [crX, 0.018, crZ], stoneMoss, crYaw);
  m.box([0.38, 0.012, 0.32], [crX, 0.042, crZ], stoneLight, crYaw);
  // Slatted oak 3-bottle dairy crate
  m.box([0.24, 0.026, 0.36], crF.pt(0, 0.061, 0), pineDark, crYaw);
  for (const dx of [-0.105, 0.105] as const) {
    for (const dz of [-0.165, 0.165] as const) {
      m.box([0.03, 0.21, 0.03], crF.pt(dx, 0.165, dz), oakDark, crYaw);
    }
    for (const ry of [0.108, 0.21] as const) {
      m.box([0.024, 0.056, 0.36], crF.pt(dx, ry, 0), pine, crYaw);
    }
  }
  for (const dz of [-0.168, 0.168] as const) {
    for (const ry of [0.108, 0.21] as const) {
      m.box([0.24, 0.056, 0.024], crF.pt(0, ry, dz), pine, crYaw);
    }
  }
  // Wooden inner bottle dividers
  for (const dz of [-0.056, 0.056] as const) {
    m.box([0.19, 0.032, 0.016], crF.pt(0, 0.18, dz), oakWarm, crYaw);
  }
  // Three cream-filled glass milk bottles with crimson/gold dairy foil caps
  const porchBottles: readonly [number, string][] = [
    [-0.105, foilRed],
    [0.0, brassBright],
    [0.105, foilRed],
  ];
  for (const [bzOff, capCol] of porchBottles) {
    const bp = crF.pt(0, 0.074, bzOff);
    s.add(
      new THREE.CylinderGeometry(0.041, 0.041, 0.145, 10).translate(bp[0], bp[1] + 0.0725, bp[2]),
      milkCream
    );
    s.add(
      new THREE.CylinderGeometry(0.021, 0.041, 0.07, 10).translate(bp[0], bp[1] + 0.18, bp[2]),
      bottleGlass
    );
    s.add(
      new THREE.CylinderGeometry(0.024, 0.023, 0.026, 10).translate(bp[0], bp[1] + 0.228, bp[2]),
      capCol
    );
  }

  // =========================================================================
  // 3. ROADSIDE COW-PADDOCK OUTER VERGE & DAIRY PASTURE FOREGROUND
  // Outer paddock fence corner is at farm [+15.0, 0, +21.0] (world [60, 0, 99]).
  // Railway road south kerb = farmZ 23.25; foreground oak tree = farm [+19.5, 0, +20.0];
  // existing roadside lantern = [12.75, 0, 21.75]; signboard = [10.4, 0, 22.25].
  // =========================================================================

  // 3a. Two Cotswold Dry-Stone Country Roadside Border Beds framing the outside
  // of the paddock fence corner with tall faceted sunflowers, 5-sided violet lavender
  // spikes, crimson poppies & oxeye daisies.
  if (SHOW_EXTENDED_FARM_WAYSIDES) {
    // Bed A (+Z roadside wing): [14.05, 0, 22.28], strictly clear of road kerb (z = 23.25) & lantern [12.75, 21.75]
    addRoadsideCotswoldBed(14.05, 22.28, 1.56, 0.68, 0.03, 1, 0.22, [
      [-0.48, -0.14, 0.96],
      [0.0, -0.16, 1.18],
      [0.48, -0.13, 1.04],
    ]);
    // Bed B (+X outer wing): [16.18, 0, 19.72], strictly clear of fence x = 15.0 & tree [19.5, 20.0]
    addRoadsideCotswoldBed(16.18, 19.72, 0.72, 1.88, -0.04, 5, Math.PI / 2 - 0.18, [
      [-0.14, -0.64, 1.02],
      [-0.16, -0.2, 1.24],
      [-0.14, 0.24, 1.12],
      [-0.13, 0.66, 0.98],
    ]);

    // 3b. Slatted Weathered-Oak & Wrought-Iron Paddock Viewing Bench on 2 Dressed Flagstones
    // at farm [16.95, 0, 16.85], yaw = -0.14 (faces -X directly toward the grazing Holsteins,
    // 1.40 m clear of +X fence, 1.10 m clear of Bed B, 4.05 m clear of tree [19.5, 20.0]).
    const vbX = 16.95;
    const vbZ = 16.85;
    const vbYaw = -0.14;
    const vbF = makeLocalFrame(vbX, vbZ, vbYaw);
    // Two dressed mossy Cotswold flagstones beneath the bench
    for (const dz of [-0.42, 0.42] as const) {
      m.box([0.84, 0.04, 0.76], vbF.pt(0, 0.02, dz), stoneMoss, vbYaw);
      m.box([0.74, 0.014, 0.66], vbF.pt(0, 0.047, dz), cotswoldCap, vbYaw);
    }
    // Forged wrought-iron side standards, scrolled armrests & rear backrest uprights (facing -X)
    for (const dz of [-0.66, 0.66] as const) {
      s.box([0.48, 0.05, 0.06], vbF.pt(0, 0.079, dz), iron, vbYaw);
      s.box([0.055, 0.42, 0.055], vbF.pt(-0.2, 0.28, dz), iron, vbYaw);
      s.box([0.055, 0.42, 0.055], vbF.pt(0.2, 0.28, dz), iron, vbYaw);
      s.box([0.48, 0.052, 0.06], vbF.pt(0, 0.445, dz), iron, vbYaw);
      // Gently raked rear backrest iron uprights (+X back side so viewer faces -X into pasture)
      s.beam(vbF.pt(0.2, 0.45, dz), vbF.pt(0.28, 0.93, dz), 0.048, iron);
      // Forged armrest rail & front post
      s.box([0.045, 0.19, 0.045], vbF.pt(-0.18, 0.56, dz), iron, vbYaw);
      s.box([0.44, 0.042, 0.058], vbF.pt(0.02, 0.65, dz), iron, vbYaw);
    }
    // Diagonal under-seat iron cross-braces
    s.beam(vbF.pt(0, 0.22, -0.64), vbF.pt(0, 0.43, 0), 0.028, iron);
    s.beam(vbF.pt(0, 0.22, 0.64), vbF.pt(0, 0.43, 0), 0.028, iron);
    // Four weathered-oak seat slats & three contoured backrest slats
    for (const dx of [-0.19, -0.065, 0.06, 0.18] as const) {
      m.box([0.105, 0.038, 1.54], vbF.pt(dx, 0.482, 0), oakWarm, vbYaw);
    }
    for (const [bx, by] of [
      [0.215, 0.63],
      [0.242, 0.76],
      [0.268, 0.89],
    ] as const) {
      m.box([0.036, 0.1, 1.54], vbF.pt(bx, by, 0), pine, vbYaw);
    }
    // Antique-brass carriage bolt heads along both bench ends
    for (const dz of [-0.66, 0.66] as const) {
      for (const [bx, by] of [
        [0.19, 0.63],
        [0.218, 0.76],
        [0.244, 0.89],
      ] as const) {
        const bp = vbF.pt(bx, by, dz);
        s.add(new THREE.OctahedronGeometry(0.015, 0).translate(bp[0], bp[1], bp[2]), brass);
      }
    }

    // 3c. Rustic Covered Oak "FRESH MILK / FARM EGGS" Honesty-Box Lectern & Wicker
    // Harvest Basket (apples & eggs) grounding the outer paddock corner at farm [15.82, 0, 21.75],
    // yaw = 0.62 (angled toward roadside & camera, > 1.0 m clear of road kerb, > 0.45 m clear of beds).
    const hbX = 15.82;
    const hbZ = 21.75;
    const hbYaw = 0.62;
    const hbF = makeLocalFrame(hbX, hbZ, hbYaw);

    // Dressed mossy limestone flagstone pad + 2 lighter inset flagstones
    m.box([1.24, 0.044, 0.88], [hbX, 0.022, hbZ], stoneMoss, hbYaw);
    for (const [fx, col] of [
      [-0.28, cotswoldCap],
      [0.29, stoneLight],
    ] as const) {
      m.box([0.52, 0.014, 0.74], hbF.pt(fx, 0.051, 0), col, hbYaw);
    }

    // Covered oak lectern post, knee braces & sloped display desk (local lx = -0.18)
    const lcLx = -0.18;
    m.box([0.32, 0.09, 0.32], hbF.pt(lcLx, 0.103, 0), stoneMoss, hbYaw);
    m.box([0.12, 1.04, 0.12], hbF.pt(lcLx, 0.66, 0), oakDark, hbYaw);
    for (const dx of [-0.22, 0.22] as const) {
      m.beam(hbF.pt(lcLx, 0.78, 0), hbF.pt(lcLx + dx, 1.06, 0), 0.048, pineDark);
    }
    // Sloped oak display desk (pitched forward +Z toward approaching road visitor)
    hbF.addMatte(
      new THREE.BoxGeometry(0.68, 0.048, 0.46).rotateX(0.22).translate(lcLx, 1.1, 0.04),
      oakWarm
    );
    hbF.addMatte(
      new THREE.BoxGeometry(0.68, 0.042, 0.036).rotateX(0.22).translate(lcLx, 1.065, 0.26),
      oakDark
    );
    // Twin rear oak uprights carrying the framed "FRESH MILK / FARM EGGS" header board
    for (const dx of [-0.3, 0.3] as const) {
      m.box([0.072, 0.64, 0.072], hbF.pt(lcLx + dx, 1.4, -0.14), oakDark, hbYaw);
    }
    // Framed oak signboard casing + deep forest-green painted field + cream borders & lettering rhythm
    const sbY = 1.44;
    const sbZ = -0.14;
    m.box([0.74, 0.38, 0.052], hbF.pt(lcLx, sbY, sbZ), oakDark, hbYaw);
    for (const side of [-1, 1] as const) {
      const faceZ = sbZ + side * 0.032;
      const borderZ = sbZ + side * 0.04;
      const textZ = sbZ + side * 0.046;
      m.box([0.64, 0.3, 0.012], hbF.pt(lcLx, sbY, faceZ), barnGreen, hbYaw);
      for (const dy of [-0.126, 0.126] as const) {
        m.box([0.58, 0.014, 0.008], hbF.pt(lcLx, sbY + dy, borderZ), creamBright, hbYaw);
      }
      for (const dx of [-0.285, 0.285] as const) {
        m.box([0.014, 0.262, 0.008], hbF.pt(lcLx + dx, sbY, borderZ), creamBright, hbYaw);
      }
      // Brass diamond dot separator between words
      const dotP = hbF.pt(lcLx, sbY + 0.002, textZ);
      s.add(
        new THREE.OctahedronGeometry(0.018, 0).translate(dotP[0], dotP[1], dotP[2]),
        brassBright
      );
    }
    // Pitched terracotta-shingle & oak rain hood capping the honesty-box lectern
    for (const side of [-1, 1] as const) {
      hbF.addMatte(
        new THREE.BoxGeometry(0.86, 0.048, 0.34)
          .rotateX(side * 0.38)
          .translate(lcLx, 1.72, sbZ + side * 0.135),
        roofTerracotta
      );
    }
    m.box([0.9, 0.052, 0.08], hbF.pt(lcLx, 1.79, sbZ), oakDark, hbYaw);
    // Padlocked oak & iron honesty cash-box bolted to left side of sloped desk
    hbF.addMatte(
      new THREE.BoxGeometry(0.24, 0.17, 0.2).rotateX(0.22).translate(lcLx - 0.14, 1.21, 0.04),
      oakDark
    );
    hbF.addSatin(
      new THREE.BoxGeometry(0.255, 0.028, 0.215).rotateX(0.22).translate(lcLx - 0.14, 1.28, 0.05),
      iron
    );
    // Antique-brass coin-slot escutcheon plate on box lid & hanging brass padlock on front hasp
    hbF.addSatin(
      new THREE.BoxGeometry(0.095, 0.014, 0.038).rotateX(0.22).translate(lcLx - 0.14, 1.305, 0.05),
      brassBright
    );
    hbF.addSatin(
      new THREE.BoxGeometry(0.046, 0.058, 0.022).translate(lcLx - 0.14, 1.18, 0.165),
      brass
    );
    // Small chalk price slate resting on right half of lectern desk
    hbF.addMatte(
      new THREE.BoxGeometry(0.22, 0.022, 0.24).rotateX(0.22).translate(lcLx + 0.16, 1.14, 0.06),
      slateChalk
    );
    hbF.addMatte(
      new THREE.BoxGeometry(0.15, 0.008, 0.032).rotateX(0.22).translate(lcLx + 0.16, 1.156, 0.02),
      creamBright
    );
    hbF.addMatte(
      new THREE.BoxGeometry(0.13, 0.008, 0.028).rotateX(0.22).translate(lcLx + 0.16, 1.142, 0.09),
      goldPaint
    );

    // Woven Wicker Harvest Basket overflowing with orchard apples & farm eggs (local [0.34, 0.058, 0.08])
    const wbP = hbF.pt(0.34, 0.058, 0.08);
    m.add(
      new THREE.CylinderGeometry(0.235, 0.17, 0.25, 14).translate(wbP[0], wbP[1] + 0.125, wbP[2]),
      wickerLight
    );
    for (const [ry, rad] of [
      [0.06, 0.185],
      [0.145, 0.21],
      [0.242, 0.238],
    ] as const) {
      m.add(
        new THREE.TorusGeometry(rad, 0.014, 6, 14)
          .rotateX(Math.PI / 2)
          .translate(wbP[0], wbP[1] + ry, wbP[2]),
        wickerDark
      );
    }
    m.add(
      new THREE.TorusGeometry(0.23, 0.017, 6, 14, Math.PI)
        .rotateY(hbYaw + 0.35)
        .translate(wbP[0], wbP[1] + 0.25, wbP[2]),
      wickerDark
    );
    // Straw bedding nest inside basket
    m.add(
      new THREE.CylinderGeometry(0.21, 0.21, 0.038, 12).translate(wbP[0], wbP[1] + 0.228, wbP[2]),
      strawGold
    );
    // Faceted orchard apples (left half of basket)
    const basketApples: readonly [number, number, number, string][] = [
      [-0.09, 0.275, -0.06, appleRed],
      [-0.02, 0.28, -0.09, appleGreen],
      [-0.11, 0.27, 0.05, appleDeep],
      [-0.03, 0.28, 0.07, appleRed],
      [-0.07, 0.33, 0.0, appleGreen],
    ];
    for (const [ax, ay, az, col] of basketApples) {
      const ap = hbF.pt(0.34 + ax, 0.058 + ay, 0.08 + az);
      m.add(
        new THREE.DodecahedronGeometry(0.052, 0)
          .scale(1.06, 0.94, 1.06)
          .rotateY(ax * 9 + az * 7)
          .translate(ap[0], ap[1], ap[2]),
        col
      );
    }
    // Speckled cream & brown farm eggs nestled on right half of basket
    const basketEggs: readonly [number, number, number, string][] = [
      [0.06, 0.265, -0.06, eggCream],
      [0.12, 0.262, -0.01, eggSpeckle],
      [0.07, 0.268, 0.06, eggBrown],
      [0.11, 0.264, 0.07, eggCream],
      [0.085, 0.295, 0.01, eggSpeckle],
    ];
    for (const [ex, ey, ez, col] of basketEggs) {
      const ep = hbF.pt(0.34 + ex, 0.058 + ey, 0.08 + ez);
      m.add(
        new THREE.IcosahedronGeometry(0.035, 1).scale(1.0, 1.3, 1.0).translate(ep[0], ep[1], ep[2]),
        col
      );
    }

    // 3d. Forged Victorian Roadside Farmstead Dusk Lantern Post grounding the outer
    // paddock corner at farm [16.92, 0, 21.48] (world [58.08, 0, 98.52], clear of road
    // kerb z = 23.25 by 1.77 m & tree [19.5, 20.0] by 2.97 m).
    const rlX = 16.92;
    const rlZ = 21.48;
    m.box([0.48, 0.12, 0.48], [rlX, 0.06, rlZ], stoneMoss);
    m.box([0.4, 0.045, 0.4], [rlX, 0.142, rlZ], cotswoldCap);
    s.add(new THREE.CylinderGeometry(0.115, 0.155, 0.2, 8).translate(rlX, 0.26, rlZ), iron);
    s.add(new THREE.CylinderGeometry(0.052, 0.075, 2.02, 8).translate(rlX, 1.36, rlZ), iron);
    s.box([0.3, 0.045, 0.3], [rlX, 2.38, rlZ], iron);
    for (const dx of [-0.12, 0.12] as const) {
      for (const dz of [-0.12, 0.12] as const) {
        s.box([0.024, 0.3, 0.024], [rlX + dx, 2.55, rlZ + dz], iron);
      }
    }
    s.box([0.34, 0.045, 0.34], [rlX, 2.72, rlZ], iron);
    s.add(
      new THREE.ConeGeometry(0.23, 0.18, 4).rotateY(Math.PI / 4).translate(rlX, 2.82, rlZ),
      iron
    );
    s.add(new THREE.OctahedronGeometry(0.042, 0).translate(rlX, 2.94, rlZ), brassBright);
  }

  // 3e. Inside Foreground Cow-Paddock Corner: Weathered Oak Salt-Lick Block Post &
  // Twin Golden Straw-Bale Resting Cluster on a Mossy Stone Pad at farm [14.18, 0, 20.22]
  // (x in [13.55, 14.81] clear of +X fence 14.90; z in [19.75, 20.69] strictly outside
  // COW_WANDER_BOUNDS maxZ = 19.4 and clear of +Z fence 20.90; 2.83 m clear of [11.35, 20.28]).
  const pcX = 14.18;
  const pcZ = 20.22;
  m.box([1.26, 0.04, 0.94], [pcX, 0.02, pcZ], stoneMoss);
  m.box([0.68, 0.014, 0.78], [pcX - 0.22, 0.047, pcZ], cotswoldWarm);
  m.box([0.42, 0.014, 0.78], [pcX + 0.36, 0.047, pcZ], stoneLight);
  for (const [cxOff, czOff, idx] of [
    [-0.64, -0.44, 0],
    [0.62, -0.46, 1],
    [-0.62, 0.45, 2],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.11, 0)
        .scale(1.22, 0.42, 1.08)
        .rotateY(idx * 1.1)
        .translate(pcX + cxOff, 0.042, pcZ + czOff),
      idx % 2 === 0 ? stoneMoss : stoneLight
    );
  }
  // Weathered oak mineral salt-lick block post at [14.56, 0, 20.42]
  const spX = 14.56;
  const spZ = 20.42;
  m.box([0.28, 0.06, 0.28], [spX, 0.084, spZ], stoneMoss);
  m.box([0.13, 0.74, 0.13], [spX, 0.484, spZ], oakDark);
  s.box([0.15, 0.045, 0.15], [spX, 0.78, spZ], iron);
  m.box([0.32, 0.048, 0.32], [spX, 0.878, spZ], pine);
  m.box([0.23, 0.24, 0.23], [spX, 1.022, spZ], saltPink);
  m.box([0.2, 0.038, 0.2], [spX, 1.161, spZ], saltCap);
  // Twin golden twine-bound straw-bale resting cluster seated on left half of mossy stone pad
  addTwineBale(13.86, 0.264, 20.2, 0.84, 0.48, 0.08, strawGold);
  addTwineBale(13.9, 0.684, 20.18, 0.82, 0.46, -0.14, strawShade);
  // Eight scattered golden straw wisps softening the stone pad perimeter
  const cornerWisps: readonly [number, number, number, number][] = [
    [13.42, 19.72, 0.34, 0.42],
    [13.82, 19.66, 0.3, -0.55],
    [14.28, 19.68, 0.36, 0.28],
    [13.46, 20.66, 0.32, -0.34],
    [14.08, 20.72, 0.34, 0.74],
    [13.44, 20.16, 0.28, 1.12],
    [14.68, 19.84, 0.3, -0.82],
    [14.44, 20.74, 0.28, 0.18],
  ];
  cornerWisps.forEach(([wx, wz, len, yaw], idx) => {
    addStrawWisp(wx, wz, len, yaw, idx % 2 === 1);
  });

  const matte = m.finish();
  matte.name = 'farmhouse-porch-pasture-verge-craft-matte';
  const satin = s.finish();
  satin.name = 'farmhouse-porch-pasture-verge-craft-satin';
  return { matte, satin };
}

const FARMHOUSE_PORCH_PASTURE_VERGE_GEOMETRIES =
  createFarmhousePorchAndPastureVergeCraftGeometries();
const FARMHOUSE_PORCH_PASTURE_VERGE_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const FARMHOUSE_PORCH_PASTURE_VERGE_SATIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.58,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);
const FARMHOUSE_PORCH_PASTURE_VERGE_LANTERN_LENS = (() => {
  const lens = new PlotGeometry();
  // Roadside cow-paddock outer corner forged Victorian dusk lantern post lens ([16.92, 2.55, 21.48])
  lens.box([0.2, 0.26, 0.2], [16.92, 2.55, 21.48], '#ffe6ba');
  const g = lens.finish();
  g.name = 'farmhouse-porch-pasture-verge-lantern-lenses';
  return g;
})();

const FarmhousePorchAndPastureVergeCraft: React.FC = React.memo(() => (
  <group name="farmhouse-porch-pasture-verge-craft-group">
    <mesh
      name="farmhouse-porch-pasture-verge-craft-matte"
      geometry={FARMHOUSE_PORCH_PASTURE_VERGE_GEOMETRIES.matte}
      material={FARMHOUSE_PORCH_PASTURE_VERGE_MATTE_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
    <mesh
      name="farmhouse-porch-pasture-verge-craft-satin"
      geometry={FARMHOUSE_PORCH_PASTURE_VERGE_GEOMETRIES.satin}
      material={FARMHOUSE_PORCH_PASTURE_VERGE_SATIN_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
    {SHOW_EXTENDED_FARM_WAYSIDES && (
      <>
        <mesh
          name="farmhouse-porch-pasture-verge-lantern-lenses"
          geometry={FARMHOUSE_PORCH_PASTURE_VERGE_LANTERN_LENS}
          material={EXTERIOR_LAMP_LENS_MATERIAL}
          userData={{ noStaticBatch: true }}
          dispose={null}
        />
        <group position={[16.92, 0.04, 21.48]}>
          <ExteriorLampPool radius={4.4} />
        </group>
        <group position={[15.82, 1.44, 21.75]} rotation={[0, 0.62, 0]}>
          {([-1, 1] as const).map((side) => (
            <group
              key={`honesty-sign-${side}`}
              position={[-0.18, 0, -0.14 + side * 0.046]}
              rotation={[0, side > 0 ? 0 : Math.PI, 0]}
            >
              <Text
                position={[0, 0.056, 0]}
                fontSize={0.068}
                color="#f6f2e6"
                anchorX="center"
                anchorY="middle"
                fontWeight="bold"
                surface="painted"
              >
                FRESH MILK
              </Text>
              <Text
                position={[0, -0.054, 0]}
                fontSize={0.064}
                color="#e5cb85"
                anchorX="center"
                anchorY="middle"
                fontWeight="bold"
                surface="painted"
              >
                FARM EGGS
              </Text>
            </group>
          ))}
        </group>
      </>
    )}
  </group>
));
FarmhousePorchAndPastureVergeCraft.displayName = 'FarmhousePorchAndPastureVergeCraft';

/**
 * Wave DF (Round 120) Farm East Barn & South-East Heritage Orchard Craft:
 * 1. Red Barn East (-X farm-local, measured siding face x = -4.3835) Elevation & Hay-Yard:
 *    - Twin red-cedar & forged wrought-iron alpine geranium window flowerboxes mounted
 *      flush beneath both -X barn windows (wz = -1.75, +1.95; sill bottom y = 1.885);
 *    - Forged wrought-iron barn side-wall dusk coach lantern centered between the two
 *      -X windows on the red timber siding ([-4.3835, 2.52, +0.10]) with dusk pool;
 *    - Rustic weathered-oak barn tool rack (hay-rake & 4-tine fork) & coopered rainwater
 *      barrel with galvanized pail tucked beside the north-east (-X, +Z) barn corner;
 *    - Compact Cotswold-stone tall-sunflower & marigold corner border bed framing the bare
 *      grass edge east of the cobbled apron beside the pig-pen fence corner ([-10.8, -0.3]).
 * 2. Farm South-East Heritage Orchard & Meadow Gateway (farm x in [-22, -4], z in [-24, -10]):
 *    - Heritage Apple Tree #1 ([-13.6, 0, -15.8]) & Heritage Pear Tree #2 ([-18.2, 0, -13.4])
 *      with tapered bark trunks, branching boughs, faceted DodecahedronGeometry(r, 0) foliage
 *      crowns dotted with faceted crimson apples & golden pears over mossy Cotswold tree rings;
 *    - Leaning weathered-oak orchard harvesting ladder propped against Apple Tree #1 trunk
 *      plus two woven wicker bushel baskets brimming with red & gold apples on stone flags;
 *    - Rustic split-rail farm-to-lake meadow corner fence framing a Cotswold-stone tall-sunflower,
 *      poppy & lavender meadow border bed and a carved oak MILLBROOK ORCHARD & FARM fingerpost;
 *    - Forged Victorian orchard-lane dusk lantern post ([-15.95, 0, -13.55]) warmly linking the
 *      Farm barnyard and Parkland Lake path at dusk.
 */
function createFarmEastBarnAndOrchardCraftGeometries() {
  const m = new PlotGeometry();
  const s = new PlotGeometry();

  // Strictly dielectric matte palette (metalness: 0, roughness: 0.85)
  const cedarWarm = '#8f4f32';
  const cedarDark = '#6b3822';
  const oakDark = '#523b26';
  const oakWarm = '#755336';
  const ashWood = '#b59264';
  const pine = '#94714b';
  const pineDark = '#64492d';
  const barkDark = '#4a3525';
  const barkMid = '#5f4531';
  const cotswoldWarm = '#c9b794';
  const cotswoldLight = '#d8c9a8';
  const cotswoldCap = '#ded2b8';
  const stoneMoss = '#787e6b';
  const stoneDark = '#8b8373';
  const soilDark = '#3d2c1e';
  const mulchDark = '#493424';
  const mulchChip = '#5e432d';
  const strawGold = '#d6b45a';
  const wickerLight = '#b58d52';
  const wickerDark = '#846133';
  const twine = '#5c462b';
  const barnGreen = '#244736';
  const creamWarm = '#e6decb';
  const creamBright = '#f4eedd';

  // Foliage & botanical palette (zero smooth spheres; strictly faceted Dodecahedron/Cone)
  const leafDark = '#29512b';
  const leafMid = '#3d6f36';
  const leafBright = '#538641';
  const leafSun = '#699748';
  const leafSage = '#587852';
  const pearLeafDark = '#325e2f';
  const pearLeafMid = '#45783a';
  const pearLeafBright = '#5c8e45';
  const geraniumCrimson = '#c92d34';
  const geraniumBlush = '#e58292';
  const marigoldGold = '#e8a825';
  const marigoldTangerine = '#de7620';
  const sunflowerPetal = '#f0be2a';
  const sunflowerGold = '#df9a1e';
  const sunflowerCore = '#332215';
  const poppyRed = '#c82d2a';
  const poppyCore = '#221b17';
  const lavenderDeep = '#7358a8';
  const lavenderLight = '#967cc9';
  const daisyWhite = '#f5f2e6';
  const appleRed = '#bf2c26';
  const appleDeep = '#911f1d';
  const appleGold = '#dfb63c';
  const appleBlush = '#d9693b';
  const pearGold = '#d5b038';
  const pearAmber = '#c69732';
  const pearGreen = '#9cb142';

  // Strictly dielectric satin palette (metalness: 0, roughness: 0.58)
  const iron = '#2e3439';
  const ironWarm = '#3b4146';
  const brass = '#b8933e';
  const brassBright = '#cfa94e';
  const galvLight = '#aeb7bc';
  const galvMid = '#8e989d';
  const rainWater = '#2e586a';

  // Local rotated-frame helper for angled signposts & harvest clusters
  const makeFrame = (cx: number, cz: number, yaw: number) => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cosY + lz * sinY,
      ly,
      cz - lx * sinY + lz * cosY,
    ];
    return { pt, yaw };
  };

  // Tall rustic sunflower helper (angled leafy stem, calyx, dark core & 10 faceted golden petals)
  const addSunflower = (
    sx: number,
    baseY: number,
    sz: number,
    height: number,
    leanX: number,
    leanZ: number,
    faceYaw: number,
    headScale = 1.0
  ) => {
    const topX = sx + leanX;
    const topY = baseY + height;
    const topZ = sz + leanZ;
    m.beam([sx, baseY, sz], [topX, topY, topZ], 0.028, leafMid);
    // Two opposing angled faceted stem leaves
    for (const [frac, side] of [
      [0.36, -1],
      [0.62, 1],
    ] as const) {
      const lx = sx + leanX * frac;
      const ly = baseY + height * frac;
      const lz = sz + leanZ * frac;
      const ang = faceYaw + side * 1.15;
      m.add(
        new THREE.DodecahedronGeometry(0.085 * headScale, 0)
          .scale(1.45, 0.34, 0.85)
          .rotateY(ang)
          .translate(lx + Math.sin(ang) * 0.08, ly, lz + Math.cos(ang) * 0.08),
        side < 0 ? leafDark : leafBright
      );
    }
    const dirX = Math.sin(faceYaw);
    const dirZ = Math.cos(faceYaw);
    const sideX = Math.cos(faceYaw);
    const sideZ = -Math.sin(faceYaw);
    const r = 0.125 * headScale;
    // Green sepal calyx backing
    m.add(
      new THREE.DodecahedronGeometry(r * 0.88, 0)
        .scale(1.0, 1.0, 0.45)
        .rotateY(faceYaw)
        .translate(topX - dirX * 0.028, topY, topZ - dirZ * 0.028),
      leafDark
    );
    // Dark seeded center disc (proud of calyx)
    m.add(
      new THREE.DodecahedronGeometry(r * 0.68, 0)
        .scale(1.0, 1.0, 0.36)
        .rotateY(faceYaw)
        .translate(topX + dirX * 0.022, topY, topZ + dirZ * 0.022),
      sunflowerCore
    );
    // Ring of 10 faceted golden petals framing the seed disc
    for (let p = 0; p < 10; p += 1) {
      const pa = (p / 10) * Math.PI * 2;
      const px = topX + sideX * Math.cos(pa) * r * 0.88 + dirX * 0.01;
      const py = topY + Math.sin(pa) * r * 0.88;
      const pz = topZ + sideZ * Math.cos(pa) * r * 0.88 + dirZ * 0.01;
      m.add(
        new THREE.DodecahedronGeometry(0.042 * headScale, 0)
          .scale(1.15, 0.72, 0.46)
          .rotateY(faceYaw)
          .translate(px, py, pz),
        p % 2 === 0 ? sunflowerPetal : sunflowerGold
      );
    }
  };

  // Faceted crimson field poppy helper
  const addPoppy = (
    px: number,
    baseY: number,
    pz: number,
    height: number,
    tiltX: number,
    tiltZ: number
  ) => {
    const tx = px + tiltX;
    const ty = baseY + height;
    const tz = pz + tiltZ;
    m.beam([px, baseY, pz], [tx, ty, tz], 0.015, leafMid);
    m.add(
      new THREE.DodecahedronGeometry(0.064, 0)
        .scale(1.22, 0.56, 1.22)
        .rotateY(px * 3.1 + pz * 2.3)
        .translate(tx, ty + 0.018, tz),
      poppyRed
    );
    m.add(new THREE.DodecahedronGeometry(0.024, 0).translate(tx, ty + 0.046, tz), poppyCore);
  };

  // Faceted bush & lavender spike cluster helper (strictly Dodecahedron + 5-sided Cone)
  const addLavenderTuft = (lx: number, baseY: number, lz: number, seed: number) => {
    m.add(
      new THREE.DodecahedronGeometry(0.14, 0)
        .scale(1.18, 0.72, 1.12)
        .rotateY(seed * 1.1)
        .translate(lx, baseY + 0.09, lz),
      seed % 2 === 0 ? leafSage : leafMid
    );
    for (let k = 0; k < 3; k += 1) {
      const ang = (k / 3) * Math.PI * 2 + seed * 0.7;
      const sx = lx + Math.cos(ang) * 0.065;
      const sz = lz + Math.sin(ang) * 0.065;
      const spikeH = 0.24 + (k % 2) * 0.05;
      m.add(
        new THREE.ConeGeometry(0.032, spikeH, 5)
          .rotateZ(Math.cos(ang) * 0.12)
          .rotateX(Math.sin(ang) * 0.12)
          .translate(sx, baseY + 0.16 + spikeH * 0.45, sz),
        (k + seed) % 2 === 0 ? lavenderDeep : lavenderLight
      );
    }
  };

  // =========================================================================
  // 1. RED BARN EAST (-X FARM-LOCAL) ELEVATION & HAY-YARD CRAFT
  // Measured barn.glb -X red vertical plank outer surface = -4.3835.
  // =========================================================================
  const barnNegXWall = -4.3835;

  // 1a. Twin Red-Cedar & Wrought-Iron Alpine Geranium Window Flowerboxes
  // mounted flush beneath both -X green-shuttered barn windows (wz = -1.75, +1.95).
  // Window sill sits at y in [1.885, 1.955], x in [-4.515, -4.375].
  for (const [wIdx, wz] of ([-1.75, 1.95] as const).entries()) {
    // Red-cedar trough body embedded 3.5 mm into -4.3835 siding (x in [-4.630, -4.380])
    m.box([0.25, 0.21, 1.08], [-4.505, 1.745, wz], cedarWarm);
    // Lower chamfered cedar drip base & molded dark-oak top rim collar (top y = 1.880 < 1.885 sill)
    m.box([0.22, 0.032, 1.02], [-4.492, 1.628, wz], cedarDark);
    m.box([0.29, 0.036, 1.14], [-4.52, 1.862, wz], oakDark);
    // Proud dark potting soil bed inside cedar rim
    m.box([0.19, 0.055, 0.98], [-4.525, 1.878, wz], soilDark);

    // Forged wrought-iron horizontal strap bands & brass rivets (staggered 6 mm proud of cedar)
    for (const bandY of [1.69, 1.795] as const) {
      s.box([0.012, 0.024, 1.092], [-4.636, bandY, wz], iron);
      for (const endSide of [-1, 1] as const) {
        s.box([0.262, 0.024, 0.012], [-4.506, bandY, wz + endSide * 0.546], iron);
      }
      for (const rz of [-0.4, 0, 0.4] as const) {
        s.add(new THREE.OctahedronGeometry(0.012, 0).translate(-4.646, bandY, wz + rz), brass);
      }
    }

    // Twin forged wrought-iron scrolled corbel brackets supporting flowerbox underside
    for (const cz of [-0.36, 0.36] as const) {
      const bz = wz + cz;
      // Vertical wall mounting cleat flush against -4.3835 siding
      s.box([0.026, 0.32, 0.048], [barnNegXWall - 0.01, 1.49, bz], iron);
      // Horizontal upper support rail & diagonal strut under cedar box
      s.box([0.23, 0.028, 0.036], [-4.505, 1.624, bz], iron);
      s.beam([barnNegXWall - 0.012, 1.38, bz], [-4.605, 1.62, bz], 0.026, iron);
      // Decorative forged C-scroll ring tucked inside the bracket triangle
      s.add(new THREE.TorusGeometry(0.058, 0.013, 6, 12).translate(-4.468, 1.545, bz), ironWarm);
      s.add(
        new THREE.OctahedronGeometry(0.014, 0).translate(barnNegXWall - 0.028, 1.41, bz),
        brass
      );
    }

    // Lush faceted alpine geranium foliage, crimson/blush blooms, golden marigolds & trailing ivy
    for (let f = -2; f <= 2; f += 1) {
      const fz = wz + f * 0.2;
      const xOut = -4.56 - (Math.abs(f) % 2) * 0.032;
      const yLift = 1.935 + (f === 0 ? 0.028 : Math.abs(f) === 1 ? 0.014 : 0);
      m.add(
        new THREE.DodecahedronGeometry(0.105 + (f === 0 ? 0.016 : 0), 0)
          .scale(1.05, 0.82, 1.15)
          .rotateY(f * 0.8 + wIdx * 0.7)
          .translate(xOut, yLift, fz),
        f % 2 === 0 ? leafMid : leafDark
      );
      // Crimson & blush-pink geranium florets alternating with golden marigolds
      const bloomCol =
        f === 0
          ? geraniumCrimson
          : Math.abs(f) === 1
            ? (f + wIdx) % 2 === 0
              ? geraniumBlush
              : marigoldGold
            : geraniumCrimson;
      m.add(
        new THREE.DodecahedronGeometry(0.058, 0)
          .scale(1.12, 0.92, 1.12)
          .rotateY(f * 1.1)
          .translate(xOut - 0.035, yLift + 0.095, fz + (f % 2) * 0.02),
        bloomCol
      );
      if (Math.abs(f) <= 1) {
        m.add(
          new THREE.DodecahedronGeometry(0.044, 0)
            .rotateY(f * 1.7 + 0.4)
            .translate(xOut - 0.01, yLift + 0.075, fz + 0.075),
          f === 0 ? marigoldTangerine : geraniumBlush
        );
      }
    }
    // Four trailing English ivy cascades draping over the -X cedar lip
    for (const [tIdx, tzOff] of ([-0.36, -0.11, 0.14, 0.38] as const).entries()) {
      const steps = tIdx % 2 === 0 ? 4 : 3;
      for (let st = 0; st < steps; st += 1) {
        const ty = 1.84 - st * 0.085;
        const tx = -4.645 - (st === 0 ? 0.012 : 0.018) - (st % 2) * 0.008;
        const tz = wz + tzOff + Math.sin(st * 1.3 + tIdx) * 0.025;
        m.add(
          new THREE.DodecahedronGeometry(0.044 - st * 0.005, 0)
            .scale(0.65, 1.05, 1.12)
            .rotateY(st * 0.9 + tIdx)
            .translate(tx, ty, tz),
          (st + tIdx) % 2 === 0 ? leafDark : leafBright
        );
      }
    }
  }

  // 1b. Forged Wrought-Iron Barn Side-Wall Dusk Coach Lantern centered cleanly between
  // the two -X windows on the red timber siding (z = (-1.75 + 1.95) / 2 = +0.10).
  const clZ = 0.1;
  const clY = 2.52;
  // Chamfered dark-oak wall mounting plaque embedded 3.5 mm into -4.3835 siding
  m.box([0.036, 0.44, 0.24], [-4.398, clY, clZ], oakDark);
  // Satin wrought-iron escutcheon backplate (staggered 6 mm proud of oak plaque) + 4 brass bolts
  s.box([0.016, 0.36, 0.17], [-4.424, clY, clZ], iron);
  for (const dy of [-0.14, 0.14] as const) {
    for (const dz of [-0.055, 0.055] as const) {
      s.add(new THREE.OctahedronGeometry(0.013, 0).translate(-4.436, clY + dy, clZ + dz), brass);
    }
  }
  // Forged swan-neck bracket arm arching out to x = -4.82 with decorative lower scroll brace
  s.beam([-4.428, clY + 0.09, clZ], [-4.64, clY + 0.3, clZ], 0.028, iron);
  s.beam([-4.64, clY + 0.3, clZ], [-4.82, clY + 0.24, clZ], 0.026, iron);
  s.beam([-4.428, clY - 0.12, clZ], [-4.72, clY + 0.14, clZ], 0.022, ironWarm);
  s.add(new THREE.TorusGeometry(0.068, 0.013, 6, 12).translate(-4.54, clY + 0.09, clZ), ironWarm);
  // Hanging coach lantern cage at [-4.82, 2.48, +0.10]
  const lX = -4.82;
  const lY = 2.48;
  s.add(new THREE.TorusGeometry(0.032, 0.01, 6, 10).translate(lX, lY + 0.29, clZ), brassBright);
  s.add(new THREE.CylinderGeometry(0.045, 0.065, 0.07, 8).translate(lX, lY + 0.24, clZ), iron);
  s.add(
    new THREE.ConeGeometry(0.21, 0.14, 4).rotateY(Math.PI / 4).translate(lX, lY + 0.17, clZ),
    iron
  );
  s.box([0.27, 0.034, 0.27], [lX, lY + 0.115, clZ], iron);
  for (const dx of [-0.1, 0.1] as const) {
    for (const dz of [-0.1, 0.1] as const) {
      s.beam(
        [lX + dx, lY + 0.11, clZ + dz],
        [lX + dx * 0.78, lY - 0.13, clZ + dz * 0.78],
        0.018,
        iron
      );
    }
  }
  s.box([0.21, 0.032, 0.21], [lX, lY - 0.14, clZ], iron);
  s.add(
    new THREE.ConeGeometry(0.08, 0.09, 4)
      .rotateX(Math.PI)
      .rotateY(Math.PI / 4)
      .translate(lX, lY - 0.195, clZ),
    iron
  );
  s.add(new THREE.OctahedronGeometry(0.022, 0).translate(lX, lY - 0.25, clZ), brassBright);

  // 1c. Rustic Timber Barn Tool Rack & Coopered Water Barrel beside north-east (-X, +Z) barn corner
  // Tool rack tucked flush against -X siding at [-4.62, 0, +3.82] (z in [3.44, 4.16], clear of
  // round hay bale [-6.0, 3.0], white corner post z = 4.19, and right shutter z <= 2.82).
  const trZ = 3.82;
  // Grounded oak base sill runners on cobbles + wall-anchored rear uprights + A-frame front feet
  m.box([0.42, 0.055, 0.74], [-4.61, 0.0275, trZ], oakDark);
  for (const dz of [-0.31, 0.31] as const) {
    m.box([0.075, 1.48, 0.075], [-4.425, 0.76, trZ + dz], oakDark);
    m.beam([-4.78, 0.05, trZ + dz], [-4.45, 1.38, trZ + dz], 0.055, oakWarm);
    m.box([0.36, 0.05, 0.05], [-4.6, 0.48, trZ + dz], pineDark);
  }
  // Horizontal notched ash tool-holder rails
  m.box([0.055, 0.085, 0.76], [-4.54, 1.18, trZ], oakWarm);
  m.box([0.055, 0.075, 0.76], [-4.64, 0.66, trZ], pine);
  // Forged iron twine peg & hanging hemp baler twine coil on north end of rack
  s.box([0.14, 0.026, 0.026], [-4.5, 1.24, trZ + 0.37], iron);
  m.add(
    new THREE.TorusGeometry(0.11, 0.026, 6, 12)
      .rotateY(Math.PI / 2)
      .translate(-4.54, 1.14, trZ + 0.39),
    twine
  );
  // Carved wooden hay-rake seated upright in left slot of tool rack (z ~ 3.64)
  const rkZ = trZ - 0.16;
  m.beam([-4.73, 0.06, rkZ], [-4.56, 1.66, rkZ], 0.032, ashWood);
  m.box([0.048, 0.052, 0.44], [-4.56, 1.66, rkZ], oakWarm);
  for (let t = -3; t <= 3; t += 1) {
    m.beam([-4.57, 1.66, rkZ + t * 0.062], [-4.68, 1.62, rkZ + t * 0.062], 0.015, pineDark);
  }
  // Forged 4-tine hay pitchfork seated upright in right slot of tool rack (z ~ 3.98)
  const pfZ = trZ + 0.15;
  m.beam([-4.72, 0.32, pfZ], [-4.55, 1.54, pfZ], 0.032, ashWood);
  s.box([0.04, 0.04, 0.28], [-4.72, 0.32, pfZ], iron);
  for (const tzOff of [-0.11, -0.036, 0.036, 0.11] as const) {
    s.beam([-4.72, 0.32, pfZ + tzOff], [-4.77, 0.055, pfZ + tzOff], 0.016, iron);
  }

  // Coopered oak rainwater barrel & galvanized watering pail seated on mossy limestone chocks
  // beside the barn's north-east (-X, +Z) corner at [-4.94, 0, +4.64] (clear of corner post
  // [-4.43, 4.34], hay bale [-6, 3], front crate [-4.18, 5.62], ladder & sheep [-8, 5]).
  const cbX = -4.94;
  const cbZ = 4.64;
  m.box([0.68, 0.075, 0.68], [cbX, 0.0375, cbZ], stoneMoss);
  m.box([0.6, 0.025, 0.6], [cbX, 0.085, cbZ], cotswoldWarm);
  // Bulged coopered oak barrel body (lower & upper tapered halves for authentic bilge profile)
  m.add(new THREE.CylinderGeometry(0.31, 0.265, 0.42, 16).translate(cbX, 0.3, cbZ), oakWarm);
  m.add(new THREE.CylinderGeometry(0.275, 0.31, 0.42, 16).translate(cbX, 0.72, cbZ), oakDark);
  // Three satin wrought-iron barrel hoops
  for (const [hy, hr] of [
    [0.22, 0.292],
    [0.51, 0.314],
    [0.82, 0.288],
  ] as const) {
    s.add(
      new THREE.TorusGeometry(hr, 0.015, 6, 16).rotateX(Math.PI / 2).translate(cbX, hy, cbZ),
      iron
    );
  }
  // Recessed dark rainwater surface inside barrel rim + wooden water dipper resting across lip
  s.add(new THREE.CylinderGeometry(0.245, 0.245, 0.028, 14).translate(cbX, 0.895, cbZ), rainWater);
  m.beam([cbX - 0.16, 0.945, cbZ - 0.18], [cbX + 0.18, 0.945, cbZ + 0.22], 0.024, ashWood);
  m.add(
    new THREE.CylinderGeometry(0.068, 0.056, 0.09, 10).translate(cbX - 0.14, 0.93, cbZ - 0.15),
    pine
  );
  // Compact galvanized watering pail with arching iron bail seated beside barrel at [-5.40, 0, +4.78]
  const gpX = -5.4;
  const gpZ = 4.78;
  s.add(new THREE.CylinderGeometry(0.165, 0.13, 0.31, 14).translate(gpX, 0.155, gpZ), galvLight);
  s.add(
    new THREE.TorusGeometry(0.165, 0.011, 6, 14).rotateX(Math.PI / 2).translate(gpX, 0.308, gpZ),
    galvMid
  );
  s.add(
    new THREE.TorusGeometry(0.134, 0.009, 6, 14).rotateX(Math.PI / 2).translate(gpX, 0.032, gpZ),
    galvMid
  );
  s.add(new THREE.CylinderGeometry(0.148, 0.148, 0.025, 12).translate(gpX, 0.28, gpZ), rainWater);
  s.add(
    new THREE.TorusGeometry(0.162, 0.012, 6, 12, Math.PI).rotateY(0.4).translate(gpX, 0.31, gpZ),
    iron
  );

  // 1d. Compact Cotswold-Stone Tall-Sunflower & Marigold Barnyard Corner Border Bed
  // framing the bare grass edge just east of the cobbled apron (x = -10.0) beside the pig-pen
  // fence corner ([-9.0, -2.0]): centered at [-10.80, 0, -0.30] (world [85.80, 0, 120.30]).
  const cbBedX = -10.8;
  const cbBedZ = -0.3;
  // Stepped dressed Cotswold limestone planter wall + cantilevered chamfered coping + dark soil
  m.box([1.06, 0.28, 2.28], [cbBedX, 0.14, cbBedZ], cotswoldWarm);
  m.box([1.14, 0.055, 2.36], [cbBedX, 0.305, cbBedZ], cotswoldCap);
  m.box([0.88, 0.065, 2.1], [cbBedX, 0.328, cbBedZ], soilDark);
  // Coursed limestone relief quoins along long faces (staggered 8 mm proud)
  for (let q = -2; q <= 2; q += 1) {
    const qz = cbBedZ + q * 0.44;
    m.box([0.018, 0.11, 0.34], [cbBedX - 0.538, 0.14 + (q % 2) * 0.04, qz], cotswoldLight);
    m.box([0.018, 0.11, 0.34], [cbBedX + 0.538, 0.14 - (q % 2) * 0.04, qz], stoneDark);
  }
  // Mossy corner fieldstones softening the stone bed into meadow turf
  for (const [ox, oz, idx] of [
    [-0.64, -1.24, 0],
    [0.62, -1.22, 1],
    [-0.64, 1.24, 2],
    [0.62, 1.22, 3],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.14 + (idx % 2) * 0.03, 0)
        .scale(1.24, 0.48, 1.08)
        .rotateY(idx * 0.9)
        .translate(cbBedX + ox, 0.055, cbBedZ + oz),
      idx % 2 === 0 ? stoneMoss : cotswoldWarm
    );
  }
  // Five stately tall sunflowers along the bed spine facing east/south-east
  const barnyardSunflowers: readonly [number, number, number, number, number, number][] = [
    [0.12, -0.78, 1.02, -0.07, -0.05, -1.35],
    [-0.04, -0.36, 1.18, -0.09, 0.03, -1.55],
    [0.08, 0.06, 1.08, -0.08, 0.05, -1.42],
    [-0.08, 0.48, 0.96, -0.06, -0.04, -1.65],
    [0.1, 0.84, 0.84, -0.05, 0.06, -1.28],
  ];
  barnyardSunflowers.forEach(([ox, oz, h, lx, lz, yaw], idx) => {
    addSunflower(cbBedX + ox, 0.34, cbBedZ + oz, h, lx, lz, yaw, 0.96 + (idx % 2) * 0.12);
  });
  // Eight bushy golden & tangerine marigold mounds + 6 violet lavender spikes along the bed edges
  for (let i = 0; i < 8; i += 1) {
    const mz = cbBedZ - 0.92 + (i / 7) * 1.84;
    const mx = cbBedX + (i % 2 === 0 ? -0.26 : 0.24);
    m.add(
      new THREE.DodecahedronGeometry(0.15 + (i % 2) * 0.025, 0)
        .scale(1.16, 0.78, 1.1)
        .rotateY(i * 0.8)
        .translate(mx, 0.42, mz),
      i % 3 === 0 ? leafDark : leafMid
    );
    for (let b = 0; b < 3; b += 1) {
      const ba = (b / 3) * Math.PI * 2 + i * 0.7;
      m.add(
        new THREE.DodecahedronGeometry(0.052, 0).translate(
          mx + Math.cos(ba) * 0.075,
          0.52 + (b % 2) * 0.035,
          mz + Math.sin(ba) * 0.075
        ),
        (i + b) % 2 === 0 ? marigoldGold : marigoldTangerine
      );
    }
  }
  for (const [ox, oz, sd] of [
    [-0.32, -0.68, 1],
    [-0.32, -0.14, 2],
    [-0.32, 0.42, 3],
    [-0.3, 0.86, 4],
    [0.3, -0.52, 5],
    [0.3, 0.62, 6],
  ] as const) {
    addLavenderTuft(cbBedX + ox, 0.34, cbBedZ + oz, sd);
  }

  // =========================================================================
  // 2. FARM SOUTH-EAST HERITAGE ORCHARD & MEADOW GATEWAY
  // Strictly inside farm x in [-22, -4], z in [-24, -10] (world x in [79, 97],
  // z in [130, 144]), >= 2.2 m clear of LAKE_LOOP_PATH, big oak tree [-20, -6],
  // outer lake oak [-25, -25], pig pen & hay-wagon [-9.2, -17.4].
  // =========================================================================

  // Reusable mulched mossy Cotswold-stone heritage tree ring builder
  const addCotswoldTreeRing = (
    tx: number,
    tz: number,
    ringRadius: number,
    stoneCount: number,
    seed: number
  ) => {
    // Proud dark woodchip mulch bed inside ring
    m.add(
      new THREE.CylinderGeometry(ringRadius - 0.14, ringRadius - 0.04, 0.16, 16).translate(
        tx,
        0.08,
        tz
      ),
      mulchDark
    );
    // Scattered faceted bark chips across mulch surface
    for (let c = 0; c < 10; c += 1) {
      const ca = (c / 10) * Math.PI * 2 + seed * 0.6;
      const cr = 0.32 + (c % 3) * 0.19;
      m.add(
        new THREE.DodecahedronGeometry(0.065 + (c % 2) * 0.02, 0)
          .scale(1.4, 0.35, 0.9)
          .rotateY(ca)
          .translate(tx + Math.cos(ca) * cr, 0.165, tz + Math.sin(ca) * cr),
        c % 2 === 0 ? mulchChip : soilDark
      );
    }
    // Irregular mossy Cotswold-stone ring blocks enclosing the mulch
    for (let i = 0; i < stoneCount; i += 1) {
      const ang = (i / stoneCount) * Math.PI * 2 + seed * 0.25;
      const sx = tx + Math.cos(ang) * ringRadius;
      const sz = tz + Math.sin(ang) * ringRadius;
      m.add(
        new THREE.DodecahedronGeometry(0.2 + (i % 3) * 0.028, 0)
          .scale(1.22, 0.72, 1.06)
          .rotateY(ang)
          .translate(sx, 0.115, sz),
        i % 3 === 0 ? stoneMoss : i % 3 === 1 ? cotswoldWarm : cotswoldLight
      );
      // Occasional meadow clover & daisy tufts hugging the outer stone border
      if (i % 4 === 0) {
        const fx = tx + Math.cos(ang + 0.18) * (ringRadius + 0.22);
        const fz = tz + Math.sin(ang + 0.18) * (ringRadius + 0.22);
        m.add(
          new THREE.DodecahedronGeometry(0.11, 0)
            .scale(1.18, 0.65, 1.08)
            .rotateY(ang)
            .translate(fx, 0.08, fz),
          i % 8 === 0 ? leafDark : leafMid
        );
        m.add(
          new THREE.DodecahedronGeometry(0.038, 0).translate(fx, 0.155, fz),
          i % 8 === 0 ? daisyWhite : marigoldGold
        );
      }
    }
  };

  // 2a. Heritage Apple Orchard Tree #1 at farm [-13.6, 0, -15.8] (world [88.6, 0, 135.8])
  const apX = -13.6;
  const apZ = -15.8;
  addCotswoldTreeRing(apX, apZ, 1.1, 14, 1);

  // Flared root buttresses gripping into dark bark mulch
  for (let r = 0; r < 4; r += 1) {
    const ra = (r / 4) * Math.PI * 2 + 0.45;
    m.beam(
      [apX + Math.cos(ra) * 0.44, 0.12, apZ + Math.sin(ra) * 0.44],
      [apX + Math.cos(ra) * 0.1, 0.66, apZ + Math.sin(ra) * 0.1],
      0.13,
      barkDark
    );
  }
  // Sculpted two-segment slightly sinuous tapered bark bole
  m.add(new THREE.CylinderGeometry(0.19, 0.25, 0.96, 9).translate(apX, 0.54, apZ), barkDark);
  m.add(
    new THREE.CylinderGeometry(0.145, 0.195, 0.88, 9)
      .rotateZ(0.06)
      .rotateX(-0.04)
      .translate(apX - 0.02, 1.38, apZ - 0.02),
    barkMid
  );
  // Five spreading heritage apple boughs radiating into the sunlit crown
  const appleBoughs: readonly [number, number, number, number][] = [
    [-0.92, 2.38, -0.45, 0.115],
    [0.86, 2.48, -0.52, 0.11],
    [0.72, 2.52, 0.72, 0.105],
    [-0.78, 2.44, 0.68, 0.11],
    [0.08, 2.74, -0.05, 0.105],
  ];
  for (const [bx, by, bz, rad] of appleBoughs) {
    m.beam([apX - 0.03, 1.72, apZ - 0.02], [apX + bx, by, apZ + bz], rad, barkMid);
    // Secondary branch forks into outer foliage
    m.beam(
      [apX + bx * 0.62, 1.72 + (by - 1.72) * 0.62, apZ + bz * 0.62],
      [apX + bx * 1.18, by + 0.34, apZ + bz * 1.08],
      rad * 0.62,
      barkDark
    );
  }
  // Thirteen overlapping faceted DodecahedronGeometry(r, 0) foliage crown lobes (ZERO smooth spheres!)
  const appleCanopyLobes: readonly [number, number, number, number, number, number, string][] = [
    [0.0, 3.24, 0.0, 0.86, 0.72, 0.84, leafSun],
    [-0.82, 2.72, -0.48, 0.74, 0.62, 0.72, leafMid],
    [0.82, 2.78, -0.54, 0.72, 0.64, 0.7, leafBright],
    [0.74, 2.8, 0.68, 0.7, 0.62, 0.72, leafMid],
    [-0.78, 2.74, 0.64, 0.74, 0.6, 0.72, leafDark],
    [-1.18, 2.42, 0.08, 0.56, 0.52, 0.58, leafBright],
    [1.16, 2.48, 0.12, 0.54, 0.5, 0.56, leafDark],
    [0.05, 2.52, -1.04, 0.62, 0.54, 0.58, leafSun],
    [-0.08, 2.54, 1.02, 0.6, 0.52, 0.58, leafDark],
    [-0.45, 3.08, -0.58, 0.6, 0.56, 0.6, leafBright],
    [0.48, 3.12, 0.44, 0.58, 0.54, 0.58, leafSun],
    [-0.48, 3.04, 0.52, 0.56, 0.52, 0.56, leafMid],
    [0.44, 3.02, -0.54, 0.56, 0.52, 0.56, leafMid],
  ];
  appleCanopyLobes.forEach(([ox, oy, oz, rx, ry, rz, col], idx) => {
    m.add(
      new THREE.DodecahedronGeometry(1.0, 0)
        .scale(rx, ry, rz)
        .rotateY(idx * 0.73)
        .rotateX((idx % 3) * 0.18)
        .translate(apX + ox, oy, apZ + oz),
      col
    );
  });
  // Twenty-four faceted crimson & blush-gold heritage apples hanging visibly across the crown
  const hangingApples: readonly [number, number, number, string][] = [
    [-1.18, 2.58, -0.42, appleRed],
    [-0.86, 2.28, -0.78, appleBlush],
    [-0.42, 2.46, -1.24, appleRed],
    [0.14, 2.38, -1.28, appleGold],
    [0.64, 2.42, -1.06, appleRed],
    [1.12, 2.66, -0.68, appleDeep],
    [1.36, 2.46, -0.08, appleRed],
    [1.18, 2.64, 0.52, appleGold],
    [0.74, 2.38, 0.98, appleRed],
    [0.18, 2.44, 1.24, appleBlush],
    [-0.44, 2.36, 1.12, appleRed],
    [-1.06, 2.52, 0.74, appleDeep],
    [-1.38, 2.38, 0.22, appleGold],
    [-0.96, 2.94, -0.34, appleRed],
    [-0.36, 3.18, -0.82, appleGold],
    [0.34, 3.16, -0.76, appleRed],
    [0.92, 3.02, -0.26, appleBlush],
    [0.76, 3.08, 0.44, appleRed],
    [0.12, 3.24, 0.78, appleGold],
    [-0.58, 3.12, 0.62, appleRed],
    [-0.18, 3.52, -0.28, appleRed],
    [0.28, 3.48, 0.18, appleBlush],
    [-0.74, 2.18, 0.04, appleRed],
    [0.54, 2.18, -0.34, appleGold],
  ];
  hangingApples.forEach(([ax, ay, az, col], idx) => {
    m.add(
      new THREE.DodecahedronGeometry(0.068, 0)
        .scale(1.06, 0.94, 1.06)
        .rotateY(idx * 1.1)
        .translate(apX + ax, ay, apZ + az),
      col
    );
  });
  // Four fallen windfall apples resting on the dark woodchip mulch ring
  for (const [wx, wz, col] of [
    [-0.52, -0.44, appleRed],
    [0.48, -0.58, appleGold],
    [-0.34, 0.62, appleBlush],
    [0.56, 0.34, appleRed],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.056, 0)
        .scale(1.08, 0.92, 1.08)
        .rotateY(wx * 7)
        .translate(apX + wx, 0.195, apZ + wz),
      col
    );
  }

  // Leaning weathered-oak orchard harvesting ladder propped cleanly against Apple Tree #1 trunk
  // Foot rests solidly on the stone harvest pad at [-14.48, 0.04, -16.46], leaning up to fork [-13.86, 2.08, -15.98]
  const ladFootX = -14.48;
  const ladFootZ = -16.46;
  const ladTopX = -13.84;
  const ladTopZ = -15.96;
  const ladPerpLen = Math.hypot(ladTopX - ladFootX, ladTopZ - ladFootZ);
  const ladSx = -(ladTopZ - ladFootZ) / ladPerpLen;
  const ladSz = (ladTopX - ladFootX) / ladPerpLen;
  for (const side of [-1, 1] as const) {
    const off = side * 0.21;
    m.beam(
      [ladFootX + ladSx * off, 0.045, ladFootZ + ladSz * off],
      [ladTopX + ladSx * off, 2.12, ladTopZ + ladSz * off],
      0.048,
      oakDark
    );
    // Small forged iron ladder rest tip gripping the upper trunk fork
    s.beam(
      [ladTopX + ladSx * off, 2.1, ladTopZ + ladSz * off],
      [
        ladTopX + ladSx * off + (ladTopX - ladFootX) * 0.12,
        2.18,
        ladTopZ + ladSz * off + (ladTopZ - ladFootZ) * 0.12,
      ],
      0.022,
      iron
    );
  }
  for (let r = 0; r < 7; r += 1) {
    const t = (r + 0.85) / 7.8;
    const rx = ladFootX + (ladTopX - ladFootX) * t;
    const ry = 0.045 + (2.12 - 0.045) * t;
    const rz = ladFootZ + (ladTopZ - ladFootZ) * t;
    m.beam(
      [rx - ladSx * 0.21, ry, rz - ladSz * 0.21],
      [rx + ladSx * 0.21, ry, rz + ladSz * 0.21],
      0.032,
      ashWood
    );
  }

  // Dressed mossy Cotswold limestone harvest pad & twin woven wicker bushel baskets brimming
  // with faceted crimson & golden apples at [-14.72, 0, -15.52] (world [89.72, 0, 135.52])
  m.box([0.96, 0.048, 1.38], [-14.74, 0.024, -15.62], stoneMoss, 0.12);
  m.box([0.62, 0.048, 0.72], [-14.48, 0.024, -16.44], cotswoldWarm, 0.26);
  for (const [fx, fz, col] of [
    [-14.72, -15.32, cotswoldLight],
    [-14.84, -15.88, cotswoldWarm],
  ] as const) {
    m.box([0.68, 0.016, 0.56], [fx, 0.052, fz], col, 0.12);
  }

  const addWickerAppleBasket = (
    bx: number,
    baseY: number,
    bz: number,
    topR: number,
    botR: number,
    h: number,
    yaw: number,
    seed: number
  ) => {
    // Tapered woven wicker bushel body
    m.add(
      new THREE.CylinderGeometry(topR, botR, h, 14).translate(bx, baseY + h / 2, bz),
      wickerLight
    );
    // Horizontal woven willow bands & rolled top rim
    for (const frac of [0.22, 0.54, 0.86, 0.98] as const) {
      const rr = botR + (topR - botR) * frac + 0.004;
      m.add(
        new THREE.TorusGeometry(rr, 0.014, 6, 14)
          .rotateX(Math.PI / 2)
          .translate(bx, baseY + h * frac, bz),
        wickerDark
      );
    }
    // Twin woven side carry-loop handles
    for (const side of [-1, 1] as const) {
      const hx = bx + Math.cos(yaw) * side * (topR + 0.01);
      const hz = bz - Math.sin(yaw) * side * (topR + 0.01);
      m.add(
        new THREE.TorusGeometry(0.055, 0.013, 6, 10, Math.PI)
          .rotateY(yaw + Math.PI / 2)
          .translate(hx, baseY + h - 0.02, hz),
        wickerDark
      );
    }
    // Golden straw liner bed
    m.add(
      new THREE.CylinderGeometry(topR * 0.92, topR * 0.92, 0.036, 12).translate(
        bx,
        baseY + h - 0.02,
        bz
      ),
      strawGold
    );
    // Brimming pyramid of faceted red, blush & gold apples
    const lowerCount = 7;
    const cols = [appleRed, appleGold, appleDeep, appleBlush] as const;
    for (let i = 0; i < lowerCount; i += 1) {
      const a = (i / lowerCount) * Math.PI * 2 + seed * 0.7;
      const rad = i === 0 ? 0.0 : topR * 0.58;
      m.add(
        new THREE.DodecahedronGeometry(0.058, 0)
          .scale(1.06, 0.94, 1.06)
          .rotateY(a * 1.4)
          .translate(bx + Math.cos(a) * rad, baseY + h + 0.025, bz + Math.sin(a) * rad),
        cols[(i + seed) % cols.length]
      );
    }
    for (let j = 0; j < 4; j += 1) {
      const a = (j / 4) * Math.PI * 2 + seed * 0.4;
      const rad = j === 0 ? 0.0 : topR * 0.3;
      m.add(
        new THREE.DodecahedronGeometry(0.054, 0)
          .scale(1.06, 0.94, 1.06)
          .rotateY(a)
          .translate(
            bx + Math.cos(a) * rad,
            baseY + h + 0.088 + (j === 0 ? 0.032 : 0),
            bz + Math.sin(a) * rad
          ),
        cols[(j + seed + 1) % cols.length]
      );
    }
  };
  addWickerAppleBasket(-14.66, 0.06, -15.32, 0.275, 0.205, 0.34, 0.32, 1);
  addWickerAppleBasket(-14.88, 0.06, -15.86, 0.235, 0.175, 0.29, -0.45, 3);

  // 2b. Heritage Pear Orchard Tree #2 at farm [-18.2, 0, -13.4] (world [93.2, 0, 133.4])
  // Strictly clear of LAKE_LOOP_PATH (~6.7 m), big oak [-20, -6] (7.6 m), and Apple Tree #1 (5.19 m).
  const prX = -18.2;
  const prZ = -13.4;
  addCotswoldTreeRing(prX, prZ, 1.02, 12, 5);

  // Flared pear root spurs & slender ascending trunk
  for (let r = 0; r < 4; r += 1) {
    const ra = (r / 4) * Math.PI * 2 + 0.8;
    m.beam(
      [prX + Math.cos(ra) * 0.38, 0.11, prZ + Math.sin(ra) * 0.38],
      [prX + Math.cos(ra) * 0.09, 0.62, prZ + Math.sin(ra) * 0.09],
      0.115,
      barkDark
    );
  }
  m.add(new THREE.CylinderGeometry(0.165, 0.22, 1.05, 9).translate(prX, 0.58, prZ), barkDark);
  m.add(
    new THREE.CylinderGeometry(0.125, 0.168, 1.02, 9)
      .rotateZ(-0.04)
      .rotateX(0.03)
      .translate(prX + 0.02, 1.54, prZ + 0.015),
    barkMid
  );
  // Five ascending English pear-tree boughs
  const pearBoughs: readonly [number, number, number, number][] = [
    [-0.68, 2.74, -0.44, 0.095],
    [0.64, 2.8, -0.42, 0.092],
    [0.56, 2.86, 0.58, 0.09],
    [-0.58, 2.78, 0.56, 0.092],
    [0.02, 3.18, 0.02, 0.095],
  ];
  for (const [bx, by, bz, rad] of pearBoughs) {
    m.beam([prX + 0.02, 1.94, prZ + 0.01], [prX + bx, by, prZ + bz], rad, barkMid);
  }
  // Twelve faceted pyramidal pear-tree foliage crown clusters (strictly DodecahedronGeometry(r, 0))
  const pearCanopyLobes: readonly [number, number, number, number, number, number, string][] = [
    [0.0, 3.74, 0.0, 0.66, 0.68, 0.66, leafSun],
    [0.04, 3.16, 0.02, 0.84, 0.72, 0.82, pearLeafMid],
    [-0.68, 2.82, -0.42, 0.64, 0.58, 0.64, pearLeafBright],
    [0.68, 2.86, -0.44, 0.62, 0.58, 0.62, pearLeafDark],
    [0.62, 2.88, 0.56, 0.64, 0.56, 0.64, pearLeafMid],
    [-0.64, 2.84, 0.54, 0.64, 0.56, 0.62, pearLeafDark],
    [-0.86, 2.52, 0.06, 0.52, 0.48, 0.52, pearLeafBright],
    [0.86, 2.56, 0.08, 0.5, 0.48, 0.52, pearLeafMid],
    [0.02, 2.58, -0.82, 0.54, 0.48, 0.54, pearLeafBright],
    [-0.04, 2.6, 0.82, 0.54, 0.48, 0.52, pearLeafDark],
    [-0.36, 3.38, -0.34, 0.5, 0.52, 0.5, leafSun],
    [0.36, 3.4, 0.34, 0.5, 0.52, 0.5, pearLeafBright],
  ];
  pearCanopyLobes.forEach(([ox, oy, oz, rx, ry, rz, col], idx) => {
    m.add(
      new THREE.DodecahedronGeometry(1.0, 0)
        .scale(rx, ry, rz)
        .rotateY(idx * 0.85)
        .rotateZ((idx % 3) * 0.14)
        .translate(prX + ox, oy, prZ + oz),
      col
    );
  });
  // Twenty faceted golden-amber & blush pears (faceted lower belly + 5-sided tapered neck)
  const hangingPears: readonly [number, number, number, string][] = [
    [-0.92, 2.62, -0.38, pearGold],
    [-0.58, 2.38, -0.74, pearAmber],
    [0.08, 2.46, -0.96, pearGold],
    [0.62, 2.52, -0.76, pearGreen],
    [0.94, 2.66, -0.26, pearGold],
    [0.98, 2.48, 0.28, pearAmber],
    [0.64, 2.48, 0.78, pearGold],
    [0.06, 2.46, 0.94, pearGreen],
    [-0.56, 2.44, 0.8, pearGold],
    [-0.96, 2.58, 0.38, pearAmber],
    [-0.62, 3.06, -0.44, pearGold],
    [0.06, 3.14, -0.68, pearAmber],
    [0.62, 3.08, -0.38, pearGold],
    [0.66, 3.12, 0.36, pearGreen],
    [-0.08, 3.18, 0.66, pearGold],
    [-0.64, 3.08, 0.34, pearAmber],
    [-0.36, 3.56, -0.32, pearGold],
    [0.34, 3.58, -0.22, pearAmber],
    [0.24, 3.62, 0.36, pearGold],
    [-0.24, 3.72, 0.24, pearGreen],
  ];
  hangingPears.forEach(([px, py, pz, col], idx) => {
    m.add(
      new THREE.DodecahedronGeometry(0.056, 0)
        .scale(0.96, 1.04, 0.96)
        .rotateY(idx * 0.9)
        .translate(prX + px, py, prZ + pz),
      col
    );
    m.add(new THREE.ConeGeometry(0.04, 0.082, 5).translate(prX + px, py + 0.058, prZ + pz), col);
  });
  // Three windfall golden pears resting on the mulch bed
  for (const [wx, wz, col] of [
    [-0.44, -0.38, pearGold],
    [0.42, -0.48, pearAmber],
    [0.28, 0.52, pearGreen],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.052, 0)
        .scale(1.18, 0.86, 0.92)
        .rotateY(wx * 5)
        .translate(prX + wx, 0.19, prZ + wz),
      col
    );
  }

  // 2c. Rustic Split-Rail Farm-to-Lake Meadow Corner Fence + Cotswold-Stone Tall-Sunflower,
  // Poppy & Lavender Meadow Border Bed + Carved Oak MILLBROOK ORCHARD & FARM Fingerpost
  // Corner apex at farm [-19.4, 0, -18.8] (world [94.4, 0, 138.8]), L-wings along +X to -16.8
  // and +Z to -16.6 (strictly clear of both orchard trees & LAKE_LOOP_PATH).
  const fcX = -19.4;
  const fcZ = -18.8;
  const cornerPosts: readonly [number, number][] = [
    [fcX, fcZ],
    [fcX + 1.3, fcZ],
    [fcX + 2.6, fcZ],
    [fcX, fcZ + 1.1],
    [fcX, fcZ + 2.2],
  ];
  for (const [px, pz] of cornerPosts) {
    m.box([0.13, 1.06, 0.13], [px, 0.53, pz], oakDark);
    m.add(
      new THREE.ConeGeometry(0.095, 0.09, 4).rotateY(Math.PI / 4).translate(px, 1.105, pz),
      oakWarm
    );
  }
  for (const ry of [0.42, 0.84] as const) {
    m.box([2.74, 0.09, 0.055], [fcX + 1.3, ry, fcZ], oakWarm);
    m.box([0.055, 0.09, 2.34], [fcX, ry, fcZ + 1.1], oakWarm);
  }
  // Diagonal oak mortised end braces stiffening both meadow fence wings
  m.beam([fcX + 0.06, 0.12, fcZ], [fcX + 1.24, 0.82, fcZ], 0.055, pineDark);
  m.beam([fcX, 0.12, fcZ + 0.06], [fcX, 0.82, fcZ + 1.04], 0.055, pineDark);

  // Cotswold-stone tall-sunflower, poppy & lavender meadow border bed nestled inside the fence corner
  // Centered at farm [-18.1, 0, -17.75] (world [93.1, 0, 137.75])
  const mbX = -18.1;
  const mbZ = -17.75;
  m.box([1.96, 0.27, 0.88], [mbX, 0.135, mbZ], cotswoldWarm);
  m.box([2.04, 0.052, 0.96], [mbX, 0.296, mbZ], cotswoldCap);
  m.box([1.78, 0.062, 0.7], [mbX, 0.318, mbZ], soilDark);
  // Stepped north return stone cheek echoing the L-fence wing
  m.box([0.84, 0.27, 0.72], [fcX + 0.64, 0.135, mbZ + 0.76], cotswoldWarm);
  m.box([0.92, 0.052, 0.8], [fcX + 0.64, 0.296, mbZ + 0.76], cotswoldCap);
  m.box([0.68, 0.062, 0.56], [fcX + 0.64, 0.318, mbZ + 0.76], soilDark);
  // Relief limestone blocks & mossy corner fieldstones
  for (let q = -2; q <= 2; q += 1) {
    m.box([0.32, 0.1, 0.018], [mbX + q * 0.38, 0.14 + (q % 2) * 0.03, mbZ - 0.448], cotswoldLight);
  }
  for (const [fx, fz, idx] of [
    [mbX - 1.06, mbZ - 0.52, 0],
    [mbX + 1.08, mbZ - 0.5, 1],
    [mbX + 1.06, mbZ + 0.48, 2],
    [fcX + 1.12, mbZ + 1.14, 3],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.15 + (idx % 2) * 0.03, 0)
        .scale(1.24, 0.46, 1.08)
        .rotateY(idx * 1.1)
        .translate(fx, 0.055, fz),
      idx % 2 === 0 ? stoneMoss : stoneDark
    );
  }
  // Five tall sunflowers rising along the fence-backed bed spine
  const gatewaySunflowers: readonly [number, number, number, number, number, number][] = [
    [mbX - 0.68, mbZ - 0.16, 1.12, -0.05, -0.08, -2.55],
    [mbX - 0.24, mbZ - 0.18, 1.24, 0.03, -0.09, -2.85],
    [mbX + 0.24, mbZ - 0.14, 1.08, 0.06, -0.08, -2.75],
    [mbX + 0.66, mbZ - 0.12, 0.96, 0.08, -0.07, -2.62],
    [fcX + 0.52, mbZ + 0.72, 1.04, 0.08, 0.04, -2.15],
  ];
  gatewaySunflowers.forEach(([sx, sz, h, lx, lz, yaw], idx) => {
    addSunflower(sx, 0.33, sz, h, lx, lz, yaw, 0.95 + (idx % 2) * 0.12);
  });
  // Seven crimson field poppies & eight violet lavender tufts filling the sunny border bed
  const gatewayPoppies: readonly [number, number, number, number, number][] = [
    [mbX - 0.62, mbZ + 0.14, 0.36, -0.03, 0.04],
    [mbX - 0.26, mbZ + 0.18, 0.42, 0.02, 0.05],
    [mbX + 0.08, mbZ + 0.14, 0.38, -0.04, 0.03],
    [mbX + 0.44, mbZ + 0.18, 0.4, 0.04, 0.05],
    [mbX + 0.74, mbZ + 0.12, 0.34, 0.05, -0.03],
    [fcX + 0.68, mbZ + 0.58, 0.4, 0.04, 0.03],
    [fcX + 0.76, mbZ + 0.92, 0.36, 0.05, 0.04],
  ];
  for (const [px, pz, h, tx, tz] of gatewayPoppies) {
    addPoppy(px, 0.33, pz, h, tx, tz);
  }
  const gatewayLavender: readonly [number, number, number][] = [
    [mbX - 0.76, mbZ + 0.2, 1],
    [mbX - 0.42, mbZ + 0.22, 2],
    [mbX - 0.04, mbZ + 0.24, 3],
    [mbX + 0.34, mbZ + 0.22, 4],
    [mbX + 0.72, mbZ + 0.2, 5],
    [fcX + 0.46, mbZ + 0.44, 6],
    [fcX + 0.74, mbZ + 0.76, 7],
    [fcX + 0.52, mbZ + 0.96, 8],
  ];
  for (const [lx, lz, sd] of gatewayLavender) {
    addLavenderTuft(lx, 0.33, lz, sd);
  }
  // Four oxeye daisy & marigold accents brightening the front stone lip
  for (const [dx, dz, idx] of [
    [mbX - 0.52, mbZ + 0.26, 0],
    [mbX + 0.16, mbZ + 0.26, 1],
    [mbX + 0.56, mbZ + 0.24, 2],
    [fcX + 0.84, mbZ + 0.66, 3],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.052, 0).scale(1.18, 0.56, 1.18).translate(dx, 0.47, dz),
      idx % 2 === 0 ? daisyWhite : marigoldGold
    );
    if (idx % 2 === 0) {
      m.add(new THREE.DodecahedronGeometry(0.022, 0).translate(dx, 0.498, dz), marigoldGold);
    }
  }

  // Carved Oak "MILLBROOK ORCHARD & FARM" Directional Fingerpost at farm [-15.85, 0, -18.65]
  // (world [90.85, 0, 138.65], clear of fence end [-16.8, -18.8] by 0.96 m & Apple Tree by 3.63 m)
  const fpF = makeFrame(-15.85, -18.65, -0.35);
  // Stepped mossy Cotswold limestone plinth
  m.box([0.52, 0.13, 0.52], fpF.pt(0, 0.065, 0), stoneMoss, fpF.yaw);
  m.box([0.42, 0.05, 0.42], fpF.pt(0, 0.155, 0), cotswoldCap, fpF.yaw);
  // Heavy chamfered weathered-oak vertical fingerpost column + finial cap & antique-brass spire
  m.box([0.14, 2.24, 0.14], fpF.pt(0, 1.29, 0), oakDark, fpF.yaw);
  m.box([0.18, 0.055, 0.18], fpF.pt(0, 2.38, 0), oakWarm, fpF.yaw);
  m.add(
    new THREE.ConeGeometry(0.125, 0.12, 4)
      .rotateY(Math.PI / 4 + fpF.yaw)
      .translate(...fpF.pt(0, 2.46, 0)),
    oakDark
  );
  s.add(new THREE.OctahedronGeometry(0.036, 0).translate(...fpF.pt(0, 2.55, 0)), brassBright);

  // Upper framed oak header plaque ("MILLBROOK ORCHARD & FARM") facing south-east meadow approach
  const hdY = 2.08;
  m.box([1.02, 0.36, 0.06], fpF.pt(0, hdY, 0), oakDark, fpF.yaw);
  m.box([1.08, 0.048, 0.095], fpF.pt(0, hdY + 0.195, 0), oakWarm, fpF.yaw);
  // Double-sided deep heritage barn-green signboard fields (staggered 6 mm proud of oak frame)
  for (const face of [-1, 1] as const) {
    const fz = face * 0.036;
    m.box([0.9, 0.26, 0.012], fpF.pt(0, hdY, fz), barnGreen, fpF.yaw);
    // Crisp cream inner border rails (staggered 6 mm proud of green field)
    for (const dy of [-0.11, 0.11] as const) {
      m.box([0.84, 0.014, 0.008], fpF.pt(0, hdY + dy, fz + face * 0.008), creamBright, fpF.yaw);
    }
    // Small carved crimson apple emblem & brass wheat diamond flanking the header
    m.add(
      new THREE.DodecahedronGeometry(0.032, 0)
        .scale(1.0, 1.0, 0.5)
        .translate(...fpF.pt(-0.37, hdY + 0.042, fz + face * 0.014)),
      appleRed
    );
    s.add(
      new THREE.OctahedronGeometry(0.026, 0)
        .scale(1.15, 0.7, 0.5)
        .translate(...fpF.pt(0.37, hdY + 0.042, fz + face * 0.014)),
      brassBright
    );
  }
  // Twin mortised pointed oak directional finger-blades beneath the header plaque
  // Blade 1 (y = 1.68): pointing right (+X/+Z toward Red Barn & Farmyard)
  const b1Yaw = fpF.yaw + 0.35;
  const b1F = makeFrame(-15.85, -18.65, b1Yaw);
  m.box([0.74, 0.17, 0.044], b1F.pt(0.42, 1.68, 0), oakWarm, b1Yaw);
  m.add(
    new THREE.ConeGeometry(0.115, 0.18, 4)
      .rotateZ(-Math.PI / 2)
      .rotateY(b1Yaw)
      .translate(...b1F.pt(0.86, 1.68, 0)),
    oakWarm
  );
  for (const face of [-1, 1] as const) {
    m.box([0.62, 0.11, 0.008], b1F.pt(0.42, 1.68, face * 0.026), barnGreen, b1Yaw);
    m.box([0.44, 0.034, 0.008], b1F.pt(0.4, 1.68, face * 0.032), creamBright, b1Yaw);
  }
  // Blade 2 (y = 1.42): pointing left (-X/+Z toward Parkland Lake & Lakeside Walk)
  const b2Yaw = fpF.yaw - 0.52;
  const b2F = makeFrame(-15.85, -18.65, b2Yaw);
  m.box([0.72, 0.17, 0.044], b2F.pt(-0.41, 1.42, 0), oakWarm, b2Yaw);
  m.add(
    new THREE.ConeGeometry(0.115, 0.18, 4)
      .rotateZ(Math.PI / 2)
      .rotateY(b2Yaw)
      .translate(...b2F.pt(-0.84, 1.42, 0)),
    oakWarm
  );
  for (const face of [-1, 1] as const) {
    m.box([0.6, 0.11, 0.008], b2F.pt(-0.41, 1.42, face * 0.026), creamWarm, b2Yaw);
    m.box([0.42, 0.034, 0.008], b2F.pt(-0.39, 1.42, face * 0.032), barnGreen, b2Yaw);
  }
  // Mossy base fieldstones & poppy/lavender tuft grounding the fingerpost plinth into grass
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    m.add(
      new THREE.DodecahedronGeometry(0.12, 0)
        .scale(1.24, 0.46, 1.05)
        .rotateY(a)
        .translate(-15.85 + Math.cos(a) * 0.34, 0.048, -18.65 + Math.sin(a) * 0.34),
      i % 2 === 0 ? stoneMoss : cotswoldWarm
    );
  }
  addLavenderTuft(-15.5, 0.02, -18.88, 9);
  addPoppy(-16.16, 0.02, -18.84, 0.34, -0.04, -0.03);

  // 2d. Forged Victorian Orchard-Lane Dusk Lantern Post at farm [-15.95, 0, -13.55]
  // (world [90.95, 0, 133.55], 2.26 m clear of Pear Tree #2, 3.25 m clear of Apple Tree #1,
  // 2.32 m clear of bushel baskets, 4.96 m clear of pig-pen lantern, 8.6 m clear of lake path)
  const olX = -15.95;
  const olZ = -13.55;
  m.box([0.5, 0.12, 0.5], [olX, 0.06, olZ], stoneMoss);
  m.box([0.4, 0.048, 0.4], [olX, 0.144, olZ], cotswoldCap);
  s.add(new THREE.CylinderGeometry(0.115, 0.158, 0.22, 8).translate(olX, 0.27, olZ), iron);
  s.add(new THREE.CylinderGeometry(0.052, 0.078, 2.0, 8).translate(olX, 1.37, olZ), iron);
  // Scrolled wrought-iron ladder-rest crossbar beneath lantern head
  s.box([0.42, 0.032, 0.032], [olX, 2.08, olZ], ironWarm);
  for (const dx of [-0.21, 0.21] as const) {
    s.add(new THREE.OctahedronGeometry(0.024, 0).translate(olX + dx, 2.08, olZ), brass);
  }
  s.box([0.3, 0.045, 0.3], [olX, 2.38, olZ], iron);
  for (const dx of [-0.12, 0.12] as const) {
    for (const dz of [-0.12, 0.12] as const) {
      s.box([0.024, 0.3, 0.024], [olX + dx, 2.55, olZ + dz], iron);
    }
  }
  s.box([0.34, 0.045, 0.34], [olX, 2.72, olZ], iron);
  s.add(new THREE.ConeGeometry(0.23, 0.18, 4).rotateY(Math.PI / 4).translate(olX, 2.82, olZ), iron);
  s.add(new THREE.OctahedronGeometry(0.042, 0).translate(olX, 2.94, olZ), brassBright);

  const matte = m.finish();
  matte.name = 'farm-east-barn-orchard-craft-matte';
  const satin = s.finish();
  satin.name = 'farm-east-barn-orchard-craft-satin';
  return { matte, satin };
}

const get_FARM_EAST_BARN_ORCHARD_GEOMETRIES = lazyGeometry(
  createFarmEastBarnAndOrchardCraftGeometries
);
const FARM_EAST_BARN_ORCHARD_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const FARM_EAST_BARN_ORCHARD_SATIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.58,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);
const FARM_EAST_BARN_ORCHARD_LANTERN_LENS = (() => {
  const lens = new PlotGeometry();
  // Red barn -X side-wall dusk coach lantern lens ([-4.82, 2.48, +0.10])
  lens.box([0.16, 0.24, 0.16], [-4.82, 2.48, 0.1], '#ffe6ba');
  // South-east heritage orchard-lane Victorian dusk lantern post lens ([-15.95, 2.55, -13.55])
  lens.box([0.2, 0.26, 0.2], [-15.95, 2.55, -13.55], '#ffe6ba');
  const g = lens.finish();
  g.name = 'farm-east-barn-orchard-lantern-lenses';
  return g;
})();

const FarmEastBarnAndOrchardCraft: React.FC = React.memo(() => {
  const FARM_EAST_BARN_ORCHARD_GEOMETRIES = get_FARM_EAST_BARN_ORCHARD_GEOMETRIES();
  return (
    <group name="farm-east-barn-orchard-craft-group">
      <mesh
        name="farm-east-barn-orchard-craft-matte"
        geometry={FARM_EAST_BARN_ORCHARD_GEOMETRIES.matte}
        material={FARM_EAST_BARN_ORCHARD_MATTE_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="farm-east-barn-orchard-craft-satin"
        geometry={FARM_EAST_BARN_ORCHARD_GEOMETRIES.satin}
        material={FARM_EAST_BARN_ORCHARD_SATIN_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="farm-east-barn-orchard-lantern-lenses"
        geometry={FARM_EAST_BARN_ORCHARD_LANTERN_LENS}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      <group position={[-5.65, 0.04, 0.1]}>
        <ExteriorLampPool radius={4.0} />
      </group>
      <group position={[-15.95, 0.04, -13.55]}>
        <ExteriorLampPool radius={4.6} />
      </group>
      <group position={[-15.85, 2.08, -18.65]} rotation={[0, -0.35, 0]}>
        {([-1, 1] as const).map((side) => (
          <group
            key={`orchard-sign-${side}`}
            position={[0, 0, side * 0.049]}
            rotation={[0, side > 0 ? 0 : Math.PI, 0]}
          >
            <Text
              position={[0, 0.044, 0]}
              fontSize={0.068}
              color="#f6f2e6"
              anchorX="center"
              anchorY="middle"
              fontWeight="bold"
              surface="painted"
            >
              MILLBROOK
            </Text>
            <Text
              position={[0, -0.042, 0]}
              fontSize={0.056}
              color="#e5cb85"
              anchorX="center"
              anchorY="middle"
              fontWeight="bold"
              surface="painted"
            >
              ORCHARD &amp; FARM
            </Text>
          </group>
        ))}
      </group>
    </group>
  );
});
FarmEastBarnAndOrchardCraft.displayName = 'FarmEastBarnAndOrchardCraft';

/**
 * SSR-safe dielectric CanvasTexture plaque generator for the Millbrook Farm
 * dual-blade heritage fingerpost. Returns null cleanly under SSR/Vitest.
 */
function createFarmFingerpostPlaqueTexture(opts: {
  width: number;
  height: number;
  bg: string;
  border: string;
  textColor: string;
  accentColor?: string;
  line1: string;
  line2?: string;
  arrow?: 'left' | 'right';
}): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = opts.bg;
  ctx.fillRect(0, 0, opts.width, opts.height);

  ctx.strokeStyle = opts.border;
  ctx.lineWidth = Math.max(4, Math.round(opts.height * 0.045));
  const pad = Math.round(opts.height * 0.09);
  ctx.strokeRect(pad, pad, opts.width - pad * 2, opts.height - pad * 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (opts.line2) {
    ctx.fillStyle = opts.textColor;
    ctx.font = `800 ${Math.round(opts.height * 0.29)}px Georgia, "Times New Roman", serif`;
    ctx.fillText(opts.line1, opts.width / 2, opts.height * 0.39);

    ctx.fillStyle = opts.accentColor ?? opts.border;
    ctx.fillRect(opts.width * 0.14, opts.height * 0.59, opts.width * 0.72, 4);

    ctx.font = `700 ${Math.round(opts.height * 0.19)}px "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText(opts.line2, opts.width / 2, opts.height * 0.75);
  } else {
    const drawArrow = (dir: 'left' | 'right') => {
      const cy = opts.height / 2;
      const tipX = dir === 'left' ? opts.width * 0.065 : opts.width * 0.935;
      const baseX = dir === 'left' ? opts.width * 0.135 : opts.width * 0.865;
      const halfH = opts.height * 0.21;
      ctx.fillStyle = opts.accentColor ?? opts.textColor;
      ctx.beginPath();
      ctx.moveTo(tipX, cy);
      ctx.lineTo(baseX, cy - halfH);
      ctx.lineTo(baseX, cy + halfH);
      ctx.closePath();
      ctx.fill();
    };
    if (opts.arrow) drawArrow(opts.arrow);
    ctx.fillStyle = opts.textColor;
    ctx.font = `800 ${Math.round(opts.height * 0.34)}px "Helvetica Neue", Arial, sans-serif`;
    const cx =
      opts.arrow === 'left'
        ? opts.width * 0.54
        : opts.arrow === 'right'
          ? opts.width * 0.46
          : opts.width * 0.5;
    ctx.fillText(opts.line1, cx, opts.height * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const MILLBROOK_HEADER_TEX = createFarmFingerpostPlaqueTexture({
  width: 512,
  height: 192,
  bg: '#1f4534',
  border: '#ebe3ce',
  textColor: '#f5efe0',
  accentColor: '#d9bc6e',
  line1: 'MILLBROOK FARM',
  line2: 'DAIRY | MILL | ORCHARD',
});
const MILLBROOK_HEADER_MAT = new THREE.MeshStandardMaterial({
  map: MILLBROOK_HEADER_TEX,
  color: MILLBROOK_HEADER_TEX ? '#ffffff' : '#1f4534',
  roughness: 0.62,
  metalness: 0,
});

const MILLBROOK_BLADE_DAIRY_FRONT_TEX = createFarmFingerpostPlaqueTexture({
  width: 512,
  height: 128,
  bg: '#1f4534',
  border: '#ebe3ce',
  textColor: '#f5efe0',
  accentColor: '#d9bc6e',
  line1: 'FARMHOUSE & DAIRY',
  arrow: 'left',
});
const MILLBROOK_BLADE_DAIRY_FRONT_MAT = new THREE.MeshStandardMaterial({
  map: MILLBROOK_BLADE_DAIRY_FRONT_TEX,
  color: MILLBROOK_BLADE_DAIRY_FRONT_TEX ? '#ffffff' : '#1f4534',
  roughness: 0.62,
  metalness: 0,
});
const MILLBROOK_BLADE_DAIRY_BACK_TEX = createFarmFingerpostPlaqueTexture({
  width: 512,
  height: 128,
  bg: '#1f4534',
  border: '#ebe3ce',
  textColor: '#f5efe0',
  accentColor: '#d9bc6e',
  line1: 'FARMHOUSE & DAIRY',
  arrow: 'right',
});
const MILLBROOK_BLADE_DAIRY_BACK_MAT = new THREE.MeshStandardMaterial({
  map: MILLBROOK_BLADE_DAIRY_BACK_TEX,
  color: MILLBROOK_BLADE_DAIRY_BACK_TEX ? '#ffffff' : '#1f4534',
  roughness: 0.62,
  metalness: 0,
});

const MILLBROOK_BLADE_WINDMILL_FRONT_TEX = createFarmFingerpostPlaqueTexture({
  width: 512,
  height: 128,
  bg: '#ece3cd',
  border: '#1f4534',
  textColor: '#1f4534',
  accentColor: '#8d3a2c',
  line1: 'WINDMILL & ORCHARD',
  arrow: 'right',
});
const MILLBROOK_BLADE_WINDMILL_FRONT_MAT = new THREE.MeshStandardMaterial({
  map: MILLBROOK_BLADE_WINDMILL_FRONT_TEX,
  color: MILLBROOK_BLADE_WINDMILL_FRONT_TEX ? '#ffffff' : '#ece3cd',
  roughness: 0.62,
  metalness: 0,
});
const MILLBROOK_BLADE_WINDMILL_BACK_TEX = createFarmFingerpostPlaqueTexture({
  width: 512,
  height: 128,
  bg: '#ece3cd',
  border: '#1f4534',
  textColor: '#1f4534',
  accentColor: '#8d3a2c',
  line1: 'WINDMILL & ORCHARD',
  arrow: 'left',
});
const MILLBROOK_BLADE_WINDMILL_BACK_MAT = new THREE.MeshStandardMaterial({
  map: MILLBROOK_BLADE_WINDMILL_BACK_TEX,
  color: MILLBROOK_BLADE_WINDMILL_BACK_TEX ? '#ffffff' : '#ece3cd',
  roughness: 0.62,
  metalness: 0,
});

const FARM_WEST_FINGERPOST_POS: readonly [number, number, number] = [17.25, 0, 13.35];
const FARM_WEST_FINGERPOST_YAW = 0.34;
const FARM_WEST_FINGERPOST_BLADE2_YAW = 0.88;

/**
 * Wave DH (Round 122) Farm West Lane, Windmill SW Forecourt & North Roadside Verge Craft:
 * Strictly dielectric (metalness: 0), faceted foliage only (DodecahedronGeometry(r, 0) +
 * 5-sided ConeGeometry lavender spikes), zero overlap with farm-windmill, COW_WANDER_BOUNDS,
 * FARM_TREES, FRONT_PARKLAND_TREES, or RAILWAY_ROAD asphalt (>= 1.50 m clear).
 * 1. Windmill South-West Forecourt & Western Meadow Verge:
 *    - 6-stone Dressed Cotswold Flagstone & Cobble Millers' Turning Apron linking the Windmill
 *      doorway approach smoothly toward the spare granite millstone plinth and west grain lane;
 *    - Restored Heritage Wooden Grain Cart / Miller's Flour-Sack Wagon ([24.20, 0, -15.40],
 *      world [50.80, 0, 135.40]) with 10-spoke iron-rimmed wheels, slatted oak side-raves,
 *      grounded shafts, 4 tied MillOS burlap flour sacks & 3 golden tied wheat sheaves;
 *    - Dry-Stone Cottage Sunflower, Crimson Poppy & Lavender Meadow Border ([22.65, 0, -18.55],
 *      world [52.35, 0, 138.55]) hugging the camera-facing outer edge of the SW split-rail fence;
 *    - Forged Country Dusk Lantern Post ([21.35, 0, -13.45], world [53.65, 0, 133.45]) + dusk pool.
 * 2. Farm North-West Pasture Corner & North Roadside Verge:
 *    - Cotswold-Stone Farm Meadow Gateway Bed ([16.15, 0, 11.15], world [58.85, 0, 108.85])
 *      outside the west cow-paddock fence with sunflowers, crimson poppies, marigolds & lavender;
 *    - Carved Oak & Heritage-Green MILLBROOK FARM Dual-Blade Fingerpost ([17.25, 0, 13.35],
 *      world [57.75, 0, 106.65]) with crisp SSR-safe CanvasTexture blades (FARMHOUSE & DAIRY /
 *      WINDMILL & ORCHARD) and pitched terracotta rain cap;
 *    - Coopered Oak Cider-Barrel Floral Planter & Glazed Stoneware Milk Pitcher ([16.85, 0, 18.28],
 *      world [58.15, 0, 101.72]) beside the existing pasture viewing bench;
 *    - Forged Country Dusk Lantern Post ([15.95, 0, 15.35], world [59.05, 0, 104.65]) + dusk pool;
 *    - North roadside verge Cotswold-stone lavender & wild-rose planter bed ([6.75, 0, 30.62],
 *      world [68.25, 0, 89.38]) paired with a hooded dark-iron litter bin ([5.38, 0, 30.55],
 *      world [69.62, 0, 89.45]) seated on the flush yard kerb channel beside the lone bench.
 */
function createFarmWestLaneAndNorthVergeCraftGeometries(): {
  matte: THREE.BufferGeometry;
  satin: THREE.BufferGeometry;
} {
  const m = new PlotGeometry();
  const s = new PlotGeometry();

  // Strictly dielectric matte palette (roughness 0.85, metalness 0)
  const oakDark = '#523b26';
  const oakWarm = '#765437';
  const pine = '#8f6d47';
  const roofTerracotta = '#964734';
  const burlap = '#c3aa7d';
  const burlapWarm = '#b19668';
  const sackBand = '#9b3a2e';
  const twine = '#5c462b';
  const strawGold = '#d9b759';
  const strawBright = '#e6c66a';
  const strawShade = '#bb963d';
  const cotswoldWarm = '#b9a887';
  const cotswoldCap = '#cdc0a1';
  const cotswoldShade = '#96876b';
  const stoneMoss = '#787564';
  const stoneLight = '#a8a292';
  const stoneDark = '#69665a';
  const soilDark = '#3f2f23';
  const leafDark = '#284f2a';
  const leafMid = '#3d6e39';
  const leafSage = '#5a7b54';
  const ryeBlade = '#4c7738';
  const sunflowerGold = '#efb922';
  const sunflowerWarm = '#d9981c';
  const sunflowerCore = '#3c2818';
  const poppyRed = '#c72e2b';
  const poppyCore = '#231c18';
  const marigoldOrange = '#e6881e';
  const marigoldGold = '#f0b82a';
  const lavenderA = '#7d62a8';
  const lavenderB = '#9679c2';
  const daisyWhite = '#f4f0e4';
  const wildRosePink = '#d66e85';
  const wildRoseCream = '#f3e9d6';
  const geraniumRed = '#c6353a';
  const geraniumCoral = '#df6848';

  // Strictly dielectric satin palette (roughness 0.56, metalness 0)
  const iron = '#2e3439';
  const ironWarm = '#41484e';
  const brass = '#b8933e';
  const brassBright = '#cfa94c';
  const stonewareCream = '#ece4d2';
  const stonewareWarm = '#d8ccb4';
  const stonewareCobalt = '#2d5386';

  const makeFrame = (cx: number, cz: number, yaw: number) => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cosY + lz * sinY,
      ly,
      cz - lx * sinY + lz * cosY,
    ];
    const addMatte = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(yaw);
      geom.translate(cx, 0, cz);
      m.add(geom, col);
    };
    const addSatin = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(yaw);
      geom.translate(cx, 0, cz);
      s.add(geom, col);
    };
    return { pt, addMatte, addSatin };
  };

  const addStrawWisp = (x: number, z: number, len: number, yaw: number, shade = false) => {
    if (HAY_HEAPS) m.parts.push(looseStraw(x, z, len, yaw, shade ? strawShade : strawGold));
    // ART G10: the stick goes when G10 is on for good
    else m.box([len, 0.016, 0.024], [x, 0.012, z], shade ? strawShade : strawGold, yaw);
  };

  const addSunflower = (sx: number, baseY: number, sz: number, stemH: number, faceYaw: number) => {
    m.beam([sx, baseY, sz], [sx, baseY + stemH, sz], 0.028, leafMid);
    for (const [lyFrac, side] of [
      [0.36, -1],
      [0.64, 1],
    ] as const) {
      const lx = sx + Math.cos(faceYaw + side * 0.9) * 0.11;
      const lz = sz + Math.sin(faceYaw + side * 0.9) * 0.11;
      m.add(
        new THREE.DodecahedronGeometry(0.092, 0)
          .scale(1.3, 0.45, 0.95)
          .rotateY(faceYaw + side * 0.8)
          .translate(lx, baseY + stemH * lyFrac, lz),
        side < 0 ? leafDark : leafMid
      );
    }
    const headY = baseY + stemH + 0.04;
    const addHead = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateX(0.24);
      geom.rotateY(faceYaw);
      geom.translate(sx, headY, sz);
      m.add(geom, col);
    };
    addHead(
      new THREE.CylinderGeometry(0.088, 0.072, 0.042, 10).rotateX(Math.PI / 2),
      sunflowerCore
    );
    addHead(
      new THREE.CylinderGeometry(0.11, 0.08, 0.026, 10)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.022),
      leafDark
    );
    for (let ptIdx = 0; ptIdx < 10; ptIdx += 1) {
      const pa = (ptIdx / 10) * Math.PI * 2;
      addHead(
        new THREE.DodecahedronGeometry(0.042, 0)
          .scale(0.62, 1.55, 0.36)
          .rotateZ(pa - Math.PI / 2)
          .translate(Math.cos(pa) * 0.125, Math.sin(pa) * 0.125, 0.008),
        ptIdx % 2 === 0 ? sunflowerGold : sunflowerWarm
      );
    }
  };

  const addCotswoldFlowerBorder = (
    bx: number,
    bz: number,
    baseY0: number,
    sizeX: number,
    sizeZ: number,
    wallH: number,
    yaw: number,
    seed: number,
    sunflowerFaceYaw: number,
    sunflowerOffsets: readonly (readonly [number, number, number])[],
    variant: 'meadow' | 'rose'
  ) => {
    const f = makeFrame(bx, bz, yaw);
    // Coursed Cotswold dry-stone walls, overhanging coping cap & proud dark compost soil
    m.box([sizeX, wallH, sizeZ], [bx, baseY0 + wallH / 2, bz], cotswoldWarm, yaw);
    m.box([sizeX + 0.07, 0.052, sizeZ + 0.07], [bx, baseY0 + wallH + 0.026, bz], cotswoldCap, yaw);
    m.box([sizeX - 0.14, 0.068, sizeZ - 0.14], [bx, baseY0 + wallH + 0.044, bz], soilDark, yaw);
    // Masonry vertical joint relief staggered along the longer axis
    const longAlongX = sizeX >= sizeZ;
    const majorLen = longAlongX ? sizeX : sizeZ;
    const joints = Math.max(3, Math.round(majorLen / 0.46));
    for (let j = 0; j < joints; j += 1) {
      const off = -majorLen * 0.42 + (j / (joints - 1)) * (majorLen * 0.84);
      if (longAlongX) {
        m.box(
          [0.062, wallH * 0.68, sizeZ + 0.028],
          f.pt(off, baseY0 + wallH * 0.44, 0),
          cotswoldShade,
          yaw
        );
      } else {
        m.box(
          [sizeX + 0.028, wallH * 0.68, 0.062],
          f.pt(0, baseY0 + wallH * 0.44, off),
          cotswoldShade,
          yaw
        );
      }
    }
    // Corner mossy fieldstones for meadow turf beds
    if (variant === 'meadow') {
      for (const [cxOff, czOff] of [
        [-sizeX * 0.56, -sizeZ * 0.46],
        [sizeX * 0.56, -sizeZ * 0.45],
        [-sizeX * 0.54, sizeZ * 0.46],
        [sizeX * 0.55, sizeZ * 0.45],
      ] as const) {
        const cp = f.pt(cxOff, baseY0 + 0.058, czOff);
        m.add(
          new THREE.DodecahedronGeometry(0.14, 0)
            .scale(1.24, 0.46, 1.06)
            .rotateY(yaw + cxOff * 2)
            .translate(cp[0], cp[1], cp[2]),
          cxOff < 0 ? stoneMoss : stoneLight
        );
      }
    }
    const soilTopY = baseY0 + wallH + 0.078;
    sunflowerOffsets.forEach(([ox, oz, sh], si) => {
      const sp = f.pt(ox, soilTopY, oz);
      addSunflower(sp[0], soilTopY, sp[2], sh, sunflowerFaceYaw + ((si % 3) - 1) * 0.15);
    });
    const count = 10;
    for (let i = 0; i < count; i += 1) {
      const frac = i / (count - 1);
      const majorOff = -majorLen * 0.41 + frac * (majorLen * 0.82);
      const minorSpan = (longAlongX ? sizeZ : sizeX) * 0.23;
      const minorOff = ((i + seed) % 2 === 0 ? -1 : 1) * minorSpan;
      const lx = longAlongX ? majorOff : minorOff;
      const lz = longAlongX ? minorOff : majorOff;
      const fp = f.pt(lx, soilTopY + 0.085 + ((i + seed) % 2) * 0.03, lz);
      const ang = (i + seed) * 0.88;
      // Faceted foliage cushion (strictly DodecahedronGeometry(r, 0), zero smooth spheres)
      m.add(
        new THREE.DodecahedronGeometry(0.15 + ((i + seed) % 3) * 0.02, 0)
          .scale(1.16, 0.78, 1.14)
          .rotateY(ang)
          .translate(fp[0], fp[1], fp[2]),
        (i + seed) % 3 === 0 ? leafDark : (i + seed) % 3 === 1 ? leafMid : leafSage
      );
      m.beam(
        [fp[0], soilTopY + 0.02, fp[2]],
        [
          fp[0] + Math.cos(ang) * 0.07,
          soilTopY + 0.27 + (i % 3) * 0.04,
          fp[2] + Math.sin(ang) * 0.07,
        ],
        0.018,
        ryeBlade
      );
      const kind = (i + seed) % 3;
      if (variant === 'rose') {
        if (kind === 0) {
          // 5-sided violet lavender spike
          m.add(
            new THREE.ConeGeometry(0.036, 0.31 + (i % 2) * 0.045, 5).translate(
              fp[0] + 0.025,
              soilTopY + 0.31,
              fp[2] - 0.025
            ),
            (i + seed) % 2 === 0 ? lavenderA : lavenderB
          );
        } else {
          // Faceted blush-pink & cream wild-rose blooms
          const ry = soilTopY + 0.26 + (i % 2) * 0.05;
          m.add(
            new THREE.DodecahedronGeometry(0.056, 0)
              .scale(1.18, 0.72, 1.18)
              .rotateY(ang)
              .translate(fp[0] - 0.02, ry, fp[2] + 0.02),
            kind === 1 ? wildRosePink : wildRoseCream
          );
          m.add(
            new THREE.DodecahedronGeometry(0.02, 0).translate(
              fp[0] - 0.02,
              ry + 0.032,
              fp[2] + 0.02
            ),
            marigoldGold
          );
        }
      } else if (kind === 0) {
        // Crimson field poppy with dark center
        const py = soilTopY + 0.34 + (i % 2) * 0.055;
        m.beam([fp[0], soilTopY + 0.06, fp[2]], [fp[0] - 0.02, py, fp[2] + 0.02], 0.015, leafMid);
        m.add(
          new THREE.DodecahedronGeometry(0.062, 0)
            .scale(1.18, 0.54, 1.18)
            .rotateY(ang)
            .translate(fp[0] - 0.02, py + 0.02, fp[2] + 0.02),
          poppyRed
        );
        m.add(
          new THREE.DodecahedronGeometry(0.023, 0).translate(
            fp[0] - 0.02,
            py + 0.046,
            fp[2] + 0.02
          ),
          poppyCore
        );
      } else if (kind === 1) {
        // Golden marigold & oxeye daisy accent
        const my = soilTopY + 0.26 + (i % 2) * 0.045;
        m.add(
          new THREE.DodecahedronGeometry(0.056, 0)
            .scale(1.15, 0.68, 1.15)
            .rotateY(ang)
            .translate(fp[0] + 0.02, my, fp[2] - 0.02),
          i % 4 === 1 ? marigoldOrange : i % 4 === 3 ? marigoldGold : daisyWhite
        );
      } else {
        // 5-sided violet lavender spike
        m.add(
          new THREE.ConeGeometry(0.035, 0.3 + (i % 2) * 0.04, 5).translate(
            fp[0] + 0.03,
            soilTopY + 0.3,
            fp[2] - 0.03
          ),
          (i + seed) % 2 === 0 ? lavenderA : lavenderB
        );
      }
    }
  };

  const addForgedLanternPost = (lx: number, lz: number) => {
    m.box([0.48, 0.12, 0.48], [lx, 0.06, lz], stoneMoss);
    m.box([0.4, 0.045, 0.4], [lx, 0.142, lz], cotswoldCap);
    s.add(new THREE.CylinderGeometry(0.115, 0.155, 0.2, 8).translate(lx, 0.26, lz), iron);
    s.add(new THREE.CylinderGeometry(0.052, 0.075, 2.02, 8).translate(lx, 1.36, lz), iron);
    // Decorative wrought-iron ladder-rest crossbar & brass finials
    s.box([0.4, 0.03, 0.03], [lx, 2.08, lz], ironWarm);
    for (const dx of [-0.2, 0.2] as const) {
      s.add(new THREE.OctahedronGeometry(0.023, 0).translate(lx + dx, 2.08, lz), brass);
    }
    s.box([0.3, 0.045, 0.3], [lx, 2.38, lz], iron);
    for (const dx of [-0.12, 0.12] as const) {
      for (const dz of [-0.12, 0.12] as const) {
        s.box([0.024, 0.3, 0.024], [lx + dx, 2.55, lz + dz], iron);
      }
    }
    s.box([0.34, 0.045, 0.34], [lx, 2.72, lz], iron);
    s.add(new THREE.ConeGeometry(0.23, 0.18, 4).rotateY(Math.PI / 4).translate(lx, 2.82, lz), iron);
    s.add(new THREE.OctahedronGeometry(0.042, 0).translate(lx, 2.94, lz), brassBright);
  };

  // =========================================================================
  // TARGET 1: WINDMILL SOUTH-WEST FORECOURT & WESTERN MEADOW VERGE
  // Camera: world [42.0, 4.8, 138.0] -> [64.0, 2.4, 126.0]
  // Farm-local: [33.0, 4.8, -18.0] -> [11.0, 2.4, -6.0]
  // =========================================================================

  // 1a. Dressed Cotswold Flagstone & Cobble Millers' Turning Apron (6 staggered flat stones
  // linking the windmill doorway approach smoothly toward the millstone plinth & grain cart,
  // strictly clear of windmill base, weigh scale [19.25, -14.2], and clump [20.8, -15.65]).
  const apronStones: readonly [number, number, number, number, number, boolean][] = [
    [17.95, -15.55, 0.8, 0.62, 0.26, true],
    [18.85, -16.05, 0.82, 0.64, 0.14, false],
    [19.65, -16.65, 0.78, 0.58, -0.24, true],
    [21.18, -14.42, 0.86, 0.66, 0.36, false],
    [22.25, -14.85, 0.84, 0.64, 0.24, true],
    [20.68, -13.18, 0.8, 0.62, -0.34, false],
  ];
  apronStones.forEach(([sx, sz, sw, sd, syaw, warm], idx) => {
    m.box([sw, 0.034, sd], [sx, 0.017, sz], warm ? stoneMoss : cotswoldShade, syaw);
    m.box([sw - 0.1, 0.012, sd - 0.1], [sx, 0.04, sz], warm ? cotswoldCap : stoneLight, syaw);
    // Companion Cotswold cobble setts feathering the flagstone edges into meadow turf
    const cosA = Math.cos(syaw);
    const sinA = Math.sin(syaw);
    for (const [ox, oz, ci] of [
      [sw * 0.46, sd * 0.42, 0],
      [-sw * 0.48, -sd * 0.38, 1],
    ] as const) {
      const cx2 = sx + ox * cosA + oz * sinA;
      const cz2 = sz - ox * sinA + oz * cosA;
      m.add(
        new THREE.DodecahedronGeometry(0.088 + ((idx + ci) % 2) * 0.016, 0)
          .scale(1.22, 0.34, 1.05)
          .rotateY(syaw + ci * 1.1)
          .translate(cx2, 0.022, cz2),
        (idx + ci) % 2 === 0 ? cotswoldWarm : stoneDark
      );
    }
  });

  // 1b. Restored Heritage Wooden Grain Cart / Miller's Flour-Sack Wagon on open SW foreground green
  // at farm [24.20, 0, -15.40] (world [50.80, 0, 135.40]), yaw = -0.58.
  // Clear of Pine Tree [28, -12] by 5.10 m, Fence 12c [24.45, -11.6] by 3.81 m,
  // Fence 2b [22.4, -17.0] by 2.41 m, and Clump 11c [20.8, -15.65] by 3.41 m.
  const gcX = 24.2;
  const gcZ = -15.4;
  const gcYaw = -0.58;
  const gcF = makeFrame(gcX, gcZ, gcYaw);
  // Twin 10-spoke weathered-oak cart wheels with satin dark-iron tires & banded oak hubs (y = 0)
  for (const wxSide of [-0.68, 0.68] as const) {
    const addCartWheel = (target: PlotGeometry, geom: THREE.BufferGeometry, col: string) => {
      geom.rotateY(Math.PI / 2);
      geom.translate(wxSide, 0.51, -0.06);
      geom.rotateY(gcYaw);
      geom.translate(gcX, 0, gcZ);
      target.add(geom, col);
    };
    addCartWheel(m, new THREE.TorusGeometry(0.46, 0.036, 7, 20), oakWarm);
    addCartWheel(s, new THREE.TorusGeometry(0.498, 0.015, 6, 20), iron);
    addCartWheel(
      m,
      new THREE.CylinderGeometry(0.082, 0.082, 0.16, 10).rotateX(Math.PI / 2),
      oakDark
    );
    addCartWheel(s, new THREE.CylinderGeometry(0.088, 0.088, 0.044, 10).rotateX(Math.PI / 2), iron);
    for (let sp = 0; sp < 10; sp += 1) {
      addCartWheel(
        m,
        new THREE.CylinderGeometry(0.017, 0.022, 0.42, 6)
          .translate(0, 0.21, 0)
          .rotateZ((sp * Math.PI) / 5),
        pine
      );
    }
  }
  // Forged dark-iron axle, oak bolster, planked wagon deck & flared slatted side-raves
  s.box([1.5, 0.065, 0.065], gcF.pt(0, 0.51, -0.06), iron, gcYaw);
  m.box([1.18, 0.08, 1.94], gcF.pt(0, 0.62, 0), oakDark, gcYaw);
  for (let p = -2; p <= 2; p += 1) {
    m.box([0.21, 0.028, 1.88], gcF.pt(p * 0.22, 0.672, 0), pine, gcYaw);
  }
  for (const sx of [-0.56, 0.56] as const) {
    const out = Math.sign(sx);
    for (const sz of [-0.88, -0.3, 0.3, 0.88] as const) {
      m.beam(gcF.pt(sx, 0.64, sz), gcF.pt(sx + out * 0.09, 1.18, sz), 0.048, oakDark);
    }
    for (const [ry, off] of [
      [0.82, 0.032],
      [1.0, 0.062],
      [1.15, 0.086],
    ] as const) {
      m.box([0.042, 0.072, 1.94], gcF.pt(sx + out * off, ry, 0), oakWarm, gcYaw);
    }
    // Resting oak pulling shafts sloping cleanly onto a grounded oak chock block
    m.beam(gcF.pt(sx * 0.72, 0.58, 0.92), gcF.pt(sx * 0.62, 0.085, 2.22), 0.06, oakWarm);
    // Satin wrought-iron draft hook tips on shaft ends
    const tipP = gcF.pt(sx * 0.62, 0.09, 2.24);
    s.add(new THREE.OctahedronGeometry(0.03, 0).translate(tipP[0], tipP[1], tipP[2]), iron);
  }
  m.box([0.86, 0.078, 0.16], gcF.pt(0, 0.039, 2.08), oakDark, gcYaw);
  // Slatted oak headboard & rear tail-rail
  for (const ry of [0.8, 1.0, 1.14] as const) {
    m.box([1.16, 0.072, 0.042], gcF.pt(0, ry, -0.92), oakWarm, gcYaw);
  }
  m.box([1.14, 0.072, 0.042], gcF.pt(0, 0.82, 0.92), oakWarm, gcYaw);

  // Cargo: Four plump tied MillOS burlap flour sacks + three golden tied wheat sheaves
  const addWagonFlourSack = (lx: number, ly: number, lz: number, yawOff: number, col: string) => {
    const p = gcF.pt(lx, ly, lz);
    m.add(
      new THREE.DodecahedronGeometry(0.26, 1)
        .scale(1.36, 0.54, 0.92)
        .rotateY(gcYaw + yawOff)
        .translate(p[0], p[1], p[2]),
      col
    );
    m.box([0.48, 0.046, 0.22], gcF.pt(lx, ly + 0.125, lz), sackBand, gcYaw + yawOff);
  };
  addWagonFlourSack(-0.18, 0.82, -0.46, 0.09, burlap);
  addWagonFlourSack(0.16, 0.82, 0.04, -0.11, burlapWarm);
  addWagonFlourSack(-0.06, 1.06, -0.24, 0.14, burlap);
  // Upright twine-tied burlap flour sack toward front-left of wagon bed
  const wagUpP = gcF.pt(-0.22, 0.96, 0.48);
  m.add(
    new THREE.CylinderGeometry(0.2, 0.245, 0.56, 10).translate(wagUpP[0], wagUpP[1], wagUpP[2]),
    burlapWarm
  );
  m.add(
    new THREE.TorusGeometry(0.16, 0.022, 6, 12)
      .rotateX(Math.PI / 2)
      .translate(wagUpP[0], 1.22, wagUpP[2]),
    twine
  );
  m.add(new THREE.ConeGeometry(0.165, 0.14, 8).translate(wagUpP[0], 1.3, wagUpP[2]), burlap);

  // Three golden twine-bound wheat sheaves tucked into the right-front cargo bay
  const addWheatSheaf = (lx: number, ly: number, lz: number, pitch: number, roll: number) => {
    const addPart = (geom: THREE.BufferGeometry, col: string) => {
      geom.rotateX(pitch);
      geom.rotateZ(roll);
      geom.translate(lx, ly, lz);
      gcF.addMatte(geom, col);
    };
    addPart(new THREE.CylinderGeometry(0.085, 0.14, 0.34, 8).translate(0, -0.14, 0), strawShade);
    addPart(new THREE.CylinderGeometry(0.165, 0.085, 0.36, 8).translate(0, 0.18, 0), strawGold);
    addPart(new THREE.TorusGeometry(0.095, 0.018, 6, 10).rotateX(Math.PI / 2), twine);
    // Faceted golden wheat-ear crown tufts
    for (let e = 0; e < 5; e += 1) {
      const ea = (e / 5) * Math.PI * 2;
      addPart(
        new THREE.ConeGeometry(0.036, 0.16, 5).translate(
          Math.cos(ea) * 0.075,
          0.39,
          Math.sin(ea) * 0.075
        ),
        e % 2 === 0 ? strawBright : strawGold
      );
    }
  };
  addWheatSheaf(0.28, 0.98, 0.46, 0.18, -0.16);
  addWheatSheaf(0.32, 0.96, -0.46, -0.22, -0.18);
  addWheatSheaf(0.22, 1.12, -0.02, 0.08, -0.24);
  // Loose golden straw wisps grounding the grain cart into the meadow turf
  for (const [dx, dz, yaw] of [
    [-0.88, -0.32, 0.35],
    [0.86, 0.28, -0.48],
    [0.14, -1.08, 0.72],
    [-0.26, 1.18, -0.2],
  ] as const) {
    const wp = gcF.pt(dx, 0, dz);
    addStrawWisp(wp[0], wp[2], 0.36, gcYaw + yaw, dx > 0);
  }

  // 1c. Dry-Stone Cottage Sunflower, Crimson Poppy & Lavender Meadow Border hugging the
  // camera-facing outer front edge of the right-hand split-rail fence ([22.4,-17.0]->[21.7,-18.8])
  // at farm [22.65, 0, -18.55] (world [52.35, 0, 138.55]), clear of hay bales & barrel behind fence.
  addCotswoldFlowerBorder(
    22.65,
    -18.55,
    0,
    0.78,
    2.35,
    0.27,
    -0.36,
    3,
    Math.PI / 2 - 0.45,
    [
      [-0.14, -0.82, 1.02],
      [-0.18, -0.28, 1.24],
      [-0.16, 0.28, 1.14],
      [-0.12, 0.8, 0.96],
    ],
    'meadow'
  );

  // 1d. Forged Country Dusk Lantern Post #1 warming the Windmill forecourt, millstone & grain cart
  // at farm [21.35, 0, -13.45] (world [53.65, 0, 133.45]).
  addForgedLanternPost(21.35, -13.45);

  // =========================================================================
  // TARGET 2: FARM NORTH-WEST PASTURE CORNER & NORTH ROADSIDE VERGE
  // Camera: world [52.0, 4.8, 86.0] -> [70.0, 2.4, 104.0]
  // Farm-local: [23.0, 4.8, 34.0] -> [5.0, 2.4, 16.0]
  // Cow-paddock west fence at farm x = 15.0 (world x = 60.0);
  // Railway Road asphalt at world z in [91.25, 96.75] (farm z in [23.25, 28.75]).
  // =========================================================================

  // 2a. Cotswold-Stone Farm Meadow Gateway Bed outside the west cow-paddock fence
  // at farm [16.15, 0, 11.15] (world [58.85, 0, 108.85]), strictly outside fence x = 15.0
  // & COW_WANDER_BOUNDS (maxX = 13.8), clear of wildflower clump [15.52, 13.6] & hitching rail.
  addCotswoldFlowerBorder(
    16.15,
    11.15,
    0,
    0.82,
    2.25,
    0.28,
    0.06,
    6,
    0.48,
    [
      [-0.16, -0.78, 1.04],
      [-0.18, -0.24, 1.26],
      [-0.16, 0.28, 1.16],
      [-0.14, 0.78, 0.98],
    ],
    'meadow'
  );

  // 2b. Carved Oak & Heritage-Green MILLBROOK FARM Dual-Blade Fingerpost
  // at farm [17.25, 0, 13.35] (world [57.75, 0, 106.65]), cleanly left of oak trunk [19.5, 20.0]
  // from Camera 2, unobstructed, with crisp CanvasTexture blades mounted in JSX below.
  const [fpX, , fpZ] = FARM_WEST_FINGERPOST_POS;
  const fpYaw = FARM_WEST_FINGERPOST_YAW;
  const fpF = makeFrame(fpX, fpZ, fpYaw);
  // Stepped mossy Cotswold limestone plinth
  m.box([0.52, 0.13, 0.52], fpF.pt(0, 0.065, 0), stoneMoss, fpYaw);
  m.box([0.42, 0.05, 0.42], fpF.pt(0, 0.155, 0), cotswoldCap, fpYaw);
  // Heavy chamfered oak vertical column, collar & pitched terracotta rain cap with brass finial
  m.box([0.14, 2.26, 0.14], fpF.pt(0, 1.3, 0), oakDark, fpYaw);
  m.box([0.19, 0.055, 0.19], fpF.pt(0, 2.38, 0), oakWarm, fpYaw);
  // Pitched terracotta-and-oak rain hood capping the upper header plaque
  m.box([1.06, 0.06, 0.095], fpF.pt(0, 2.32, 0), oakDark, fpYaw);
  for (const side of [-1, 1] as const) {
    fpF.addMatte(
      new THREE.BoxGeometry(1.14, 0.048, 0.26).rotateX(side * 0.36).translate(0, 2.41, side * 0.1),
      roofTerracotta
    );
  }
  m.box([1.18, 0.052, 0.08], fpF.pt(0, 2.47, 0), oakDark, fpYaw);
  s.add(new THREE.OctahedronGeometry(0.04, 0).translate(...fpF.pt(0, 2.54, 0)), brassBright);
  // Carved oak header casing (CanvasTexture plaque mounts 8 mm proud on +-Z faces)
  m.box([0.98, 0.34, 0.056], fpF.pt(0, 2.08, 0), oakDark, fpYaw);
  // Wrought-iron corner mounting brackets on oak header frame
  for (const sx of [-0.46, 0.46] as const) {
    for (const sy of [-0.14, 0.14] as const) {
      s.box([0.075, 0.042, 0.064], fpF.pt(sx, 2.08 + sy, 0), iron, fpYaw);
    }
  }
  // Upper Blade 1 (y = 1.64): points local -X toward Farmhouse & Cow Paddock Dairy
  m.box([0.84, 0.19, 0.044], fpF.pt(-0.46, 1.64, 0), oakWarm, fpYaw);
  fpF.addMatte(
    new THREE.ConeGeometry(0.134, 0.18, 4)
      .rotateY(Math.PI / 4)
      .scale(1.0, 1.0, 0.232)
      .rotateZ(Math.PI / 2)
      .translate(-0.97, 1.64, 0),
    oakWarm
  );
  s.box([0.16, 0.21, 0.06], fpF.pt(-0.08, 1.64, 0), iron, fpYaw);
  // Lower Blade 2 (y = 1.36): points rotated +X (yaw = 0.88) south toward Windmill & Orchard
  const b2Yaw = FARM_WEST_FINGERPOST_BLADE2_YAW;
  const b2F = makeFrame(fpX, fpZ, b2Yaw);
  m.box([0.86, 0.19, 0.044], b2F.pt(0.47, 1.36, 0), oakWarm, b2Yaw);
  b2F.addMatte(
    new THREE.ConeGeometry(0.134, 0.18, 4)
      .rotateY(Math.PI / 4)
      .scale(1.0, 1.0, 0.232)
      .rotateZ(-Math.PI / 2)
      .translate(0.99, 1.36, 0),
    oakWarm
  );
  s.box([0.16, 0.21, 0.06], b2F.pt(0.08, 1.36, 0), iron, b2Yaw);
  // Mossy fieldstones & lavender/poppy collar grounding the fingerpost plinth
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    m.add(
      new THREE.DodecahedronGeometry(0.125, 0)
        .scale(1.22, 0.46, 1.06)
        .rotateY(a)
        .translate(fpX + Math.cos(a) * 0.34, 0.048, fpZ + Math.sin(a) * 0.34),
      i % 2 === 0 ? stoneMoss : cotswoldWarm
    );
  }
  for (const [ox, oz, idx] of [
    [0.34, 0.24, 0],
    [-0.36, 0.18, 1],
  ] as const) {
    m.add(
      new THREE.DodecahedronGeometry(0.13, 0)
        .scale(1.15, 0.78, 1.12)
        .rotateY(idx * 1.1)
        .translate(fpX + ox, 0.12, fpZ + oz),
      idx === 0 ? leafDark : leafMid
    );
    m.add(
      new THREE.ConeGeometry(0.032, 0.24, 5).translate(fpX + ox, 0.31, fpZ + oz),
      idx === 0 ? lavenderA : lavenderB
    );
  }

  // 2c. Coopered Oak Cider-Barrel Floral Planter & Glazed Stoneware Milk Pitcher beside the
  // existing pasture viewing bench ([16.95, 0, 16.85]) at farm [16.85, 0, 18.28]
  // (world [58.15, 0, 101.72], clear of bench north edge 17.81, Bed B 18.78 & clump [15.48, 18.4]).
  const cbX = 16.85;
  const cbZ = 18.28;
  const cbYaw = -0.14;
  const cbF = makeFrame(cbX, cbZ, cbYaw);
  // Dressed mossy Cotswold flagstone pad seated solidly at y = 0
  m.box([0.96, 0.044, 0.78], [cbX, 0.022, cbZ], stoneMoss, cbYaw);
  m.box([0.84, 0.014, 0.66], [cbX, 0.051, cbZ], cotswoldCap, cbYaw);
  // Coopered oak half-barrel floral planter (local lx = -0.14, lz = -0.02)
  const brP = cbF.pt(-0.14, 0.058, -0.02);
  m.add(
    new THREE.CylinderGeometry(0.275, 0.235, 0.52, 14).translate(brP[0], brP[1] + 0.26, brP[2]),
    oakWarm
  );
  // Vertical stave shadow ribs & three satin dark-iron cooperage hoops
  for (let st = 0; st < 8; st += 1) {
    const sa = (st / 8) * Math.PI * 2 + cbYaw;
    m.box(
      [0.024, 0.5, 0.018],
      [brP[0] + Math.cos(sa) * 0.258, brP[1] + 0.26, brP[2] + Math.sin(sa) * 0.258],
      oakDark,
      -sa
    );
  }
  for (const [hy, hr] of [
    [0.1, 0.246],
    [0.28, 0.262],
    [0.46, 0.276],
  ] as const) {
    s.add(
      new THREE.TorusGeometry(hr, 0.014, 6, 16)
        .rotateX(Math.PI / 2)
        .translate(brP[0], brP[1] + hy, brP[2]),
      iron
    );
  }
  // Proud dark compost soil & overflowing faceted geranium/marigold/lavender arrangement
  m.add(
    new THREE.CylinderGeometry(0.245, 0.245, 0.05, 12).translate(brP[0], brP[1] + 0.51, brP[2]),
    soilDark
  );
  for (let fl = 0; fl < 7; fl += 1) {
    const fa = (fl / 7) * Math.PI * 2 + 0.35;
    const rad = fl === 0 ? 0.0 : 0.145;
    const fx2 = brP[0] + Math.cos(fa) * rad;
    const fz2 = brP[2] + Math.sin(fa) * rad;
    const fy2 = brP[1] + 0.59 + (fl === 0 ? 0.06 : (fl % 2) * 0.03);
    m.add(
      new THREE.DodecahedronGeometry(0.115 + (fl === 0 ? 0.025 : 0), 0)
        .scale(1.15, 0.78, 1.12)
        .rotateY(fa)
        .translate(fx2, fy2, fz2),
      fl % 3 === 0 ? leafDark : fl % 3 === 1 ? leafMid : leafSage
    );
    if (fl % 3 === 0) {
      m.add(
        new THREE.ConeGeometry(0.03, 0.26, 5).translate(fx2, fy2 + 0.16, fz2),
        fl === 0 ? lavenderA : lavenderB
      );
    } else {
      m.add(
        new THREE.DodecahedronGeometry(0.052, 0)
          .scale(1.15, 0.74, 1.15)
          .rotateY(fa)
          .translate(fx2 + Math.cos(fa) * 0.04, fy2 + 0.1, fz2 + Math.sin(fa) * 0.04),
        fl % 3 === 1 ? geraniumRed : fl % 2 === 0 ? marigoldGold : geraniumCoral
      );
    }
  }
  // Glazed Cream-and-Cobalt Stoneware Milk Pitcher seated beside the barrel (local lx = 0.26, lz = 0.08)
  const mpP = cbF.pt(0.26, 0.058, 0.08);
  s.add(
    new THREE.CylinderGeometry(0.105, 0.125, 0.24, 14).translate(mpP[0], mpP[1] + 0.12, mpP[2]),
    stonewareCream
  );
  s.add(
    new THREE.CylinderGeometry(0.072, 0.105, 0.1, 14).translate(mpP[0], mpP[1] + 0.29, mpP[2]),
    stonewareCream
  );
  s.add(
    new THREE.CylinderGeometry(0.082, 0.072, 0.07, 14).translate(mpP[0], mpP[1] + 0.375, mpP[2]),
    stonewareWarm
  );
  // Decorative cobalt-blue stoneware glaze bands (staggered 4 mm proud of cream pitcher belly)
  for (const [by, br] of [
    [0.14, 0.121],
    [0.2, 0.115],
  ] as const) {
    s.add(
      new THREE.TorusGeometry(br, 0.008, 6, 16)
        .rotateX(Math.PI / 2)
        .translate(mpP[0], mpP[1] + by, mpP[2]),
      stonewareCobalt
    );
  }
  // Curved stoneware pitcher strap handle & pouring lip
  cbF.addSatin(
    new THREE.TorusGeometry(0.092, 0.016, 6, 12, Math.PI * 1.1)
      .rotateZ(-Math.PI / 2)
      .translate(0.365, 0.275, 0.08),
    stonewareCream
  );
  cbF.addSatin(
    new THREE.ConeGeometry(0.028, 0.065, 6).rotateZ(Math.PI / 2.4).translate(0.185, 0.445, 0.08),
    stonewareWarm
  );

  // 2d. Forged Country Dusk Lantern Post #2 warming the west cow-paddock verge, viewing bench,
  // cider-barrel planter & fingerpost at farm [15.95, 0, 15.35] (world [59.05, 0, 104.65]).
  addForgedLanternPost(15.95, 15.35);

  // 2e. North Roadside Verge (across the Railway Road beside FRONT_PARKLAND_BENCHES[0] at
  // world [71.0, 0, 90.0]): Cotswold-stone lavender & wild-rose planter bed + hooded dark-iron
  // litter bin seated on the flat concrete perimeter kerb channel (y = 0.012, world z in [89.01, 89.75],
  // 1.50 m clear of Railway Road north asphalt z = 91.25 and 0.55 m clear of raised kerb z = 90.30).
  const channelY = 0.012;
  addCotswoldFlowerBorder(6.75, 30.62, channelY, 1.88, 0.74, 0.32, 0, 9, 0, [], 'rose');

  // Hooded dark-iron roadside litter bin paired cleanly between planter bed & sidewalk bench
  // at farm [5.38, 0, 30.55] (world [69.62, 0, 89.45], 1.58 m clear of road asphalt).
  const lbX = 5.38;
  const lbZ = 30.55;
  s.add(
    new THREE.CylinderGeometry(0.22, 0.24, 0.06, 12).translate(lbX, channelY + 0.03, lbZ),
    iron
  );
  s.add(new THREE.CylinderGeometry(0.2, 0.19, 0.66, 14).translate(lbX, channelY + 0.39, lbZ), iron);
  // Fluted vertical rib bands & antique-brass heritage crest band
  for (const hy of [0.16, 0.68] as const) {
    s.add(
      new THREE.TorusGeometry(0.205, 0.012, 6, 16)
        .rotateX(Math.PI / 2)
        .translate(lbX, channelY + hy, lbZ),
      brass
    );
  }
  for (let rib = 0; rib < 8; rib += 1) {
    const ra = (rib / 8) * Math.PI * 2;
    s.box(
      [0.02, 0.48, 0.02],
      [lbX + Math.cos(ra) * 0.204, channelY + 0.42, lbZ + Math.sin(ra) * 0.204],
      ironWarm,
      -ra
    );
  }
  // Twin side hood pillars leaving open litter posting slot
  for (const dx of [-0.175, 0.175] as const) {
    s.box([0.042, 0.22, 0.055], [lbX + dx, channelY + 0.82, lbZ], iron);
  }
  // Domed hooded rain canopy & turned antique-brass top finial
  s.add(
    new THREE.CylinderGeometry(0.18, 0.235, 0.1, 14).translate(lbX, channelY + 0.96, lbZ),
    iron
  );
  s.add(new THREE.ConeGeometry(0.185, 0.11, 14).translate(lbX, channelY + 1.065, lbZ), ironWarm);
  s.add(new THREE.OctahedronGeometry(0.032, 0).translate(lbX, channelY + 1.14, lbZ), brassBright);

  const matte = m.finish();
  matte.name = 'farm-west-lane-north-verge-craft-matte';
  const satin = s.finish();
  satin.name = 'farm-west-lane-north-verge-craft-satin';
  return { matte, satin };
}

const get_FARM_WEST_LANE_NORTH_VERGE_GEOMETRIES = lazyGeometry(
  createFarmWestLaneAndNorthVergeCraftGeometries
);
const FARM_WEST_LANE_NORTH_VERGE_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const FARM_WEST_LANE_NORTH_VERGE_SATIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0,
  }),
  'painted',
  { weatherWet: true }
);
const FARM_WEST_LANE_NORTH_VERGE_LANTERN_LENS = (() => {
  const lens = new PlotGeometry();
  // Windmill SW forecourt forged country dusk lantern lens ([21.35, 2.55, -13.45])
  lens.box([0.2, 0.26, 0.2], [21.35, 2.55, -13.45], '#ffe6ba');
  // Farm NW pasture verge forged country dusk lantern lens ([15.95, 2.55, 15.35])
  lens.box([0.2, 0.26, 0.2], [15.95, 2.55, 15.35], '#ffe6ba');
  const g = lens.finish();
  g.name = 'farm-west-lane-north-verge-lantern-lenses';
  return g;
})();

const FarmWestLaneAndNorthVergeCraft: React.FC = React.memo(() => {
  const FARM_WEST_LANE_NORTH_VERGE_GEOMETRIES = get_FARM_WEST_LANE_NORTH_VERGE_GEOMETRIES();
  return (
    <group name="farm-west-lane-north-verge-craft-group">
      <mesh
        name="farm-west-lane-north-verge-craft-matte"
        geometry={FARM_WEST_LANE_NORTH_VERGE_GEOMETRIES.matte}
        material={FARM_WEST_LANE_NORTH_VERGE_MATTE_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="farm-west-lane-north-verge-craft-satin"
        geometry={FARM_WEST_LANE_NORTH_VERGE_GEOMETRIES.satin}
        material={FARM_WEST_LANE_NORTH_VERGE_SATIN_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="farm-west-lane-north-verge-lantern-lenses"
        geometry={FARM_WEST_LANE_NORTH_VERGE_LANTERN_LENS}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      {/* MILLBROOK FARM carved oak dual-blade fingerpost SSR-safe CanvasTexture faces */}
      <group
        name="millbrook-farm-fingerpost-plaques"
        position={[FARM_WEST_FINGERPOST_POS[0], 0, FARM_WEST_FINGERPOST_POS[2]]}
        rotation={[0, FARM_WEST_FINGERPOST_YAW, 0]}
      >
        <mesh
          position={[0, 2.08, 0.036]}
          material={MILLBROOK_HEADER_MAT}
          dispose={null}
          geometry={FARM_SHARED_GEOS.plane}
        />
        <mesh
          position={[0, 2.08, -0.036]}
          rotation={[0, Math.PI, 0]}
          material={MILLBROOK_HEADER_MAT}
          dispose={null}
          geometry={FARM_SHARED_GEOS.plane}
        />
        <mesh
          position={[-0.46, 1.64, 0.029]}
          material={MILLBROOK_BLADE_DAIRY_FRONT_MAT}
          dispose={null}
          geometry={FARM_SHARED_GEOS.plane2}
        />
        <mesh
          position={[-0.46, 1.64, -0.029]}
          rotation={[0, Math.PI, 0]}
          material={MILLBROOK_BLADE_DAIRY_BACK_MAT}
          dispose={null}
          geometry={FARM_SHARED_GEOS.plane2}
        />
      </group>
      <group
        name="millbrook-farm-fingerpost-blade2-plaques"
        position={[FARM_WEST_FINGERPOST_POS[0], 0, FARM_WEST_FINGERPOST_POS[2]]}
        rotation={[0, FARM_WEST_FINGERPOST_BLADE2_YAW, 0]}
      >
        <mesh
          position={[0.47, 1.36, 0.029]}
          material={MILLBROOK_BLADE_WINDMILL_FRONT_MAT}
          dispose={null}
          geometry={FARM_SHARED_GEOS.plane3}
        />
        <mesh
          position={[0.47, 1.36, -0.029]}
          rotation={[0, Math.PI, 0]}
          material={MILLBROOK_BLADE_WINDMILL_BACK_MAT}
          dispose={null}
          geometry={FARM_SHARED_GEOS.plane3}
        />
      </group>
      <group position={[21.35, 0.04, -13.45]}>
        <ExteriorLampPool radius={4.8} />
      </group>
      <group position={[15.95, 0.04, 15.35]}>
        <ExteriorLampPool radius={4.6} />
      </group>
    </group>
  );
});
FarmWestLaneAndNorthVergeCraft.displayName = 'FarmWestLaneAndNorthVergeCraft';

// Main component with single useFrame for all animations
export const FarmArea: React.FC = () => {
  const ripeWheat = useArtSwitch('E7');
  const reducedMotion = useReducedMotion();
  const animationTime = useRef(0);
  const movementElapsed = useRef(0);
  const poseElapsed = useRef(0);
  // --- Chicken Refs & State ---
  const chickenRefs = useMemo(
    () => Array.from({ length: 5 }, () => React.createRef<THREE.Group>()),
    []
  );
  const chickenAnimRefs = useMemo(
    () => Array.from({ length: 5 }, () => React.createRef<THREE.Group>()),
    []
  );
  const chickenStates = useRef<AnimalState[]>(
    Array.from({ length: 5 }, (_, index) => createAnimalState(100 + index, CHICKEN_WANDER_BOUNDS))
  );
  const chickenSpaceElapsed = useRef(0);
  const chickenSpace = useMemo(createChickenSpaceWorkspace, []);
  const chickenSpaceRoots = useMemo<(THREE.Group | null)[]>(() => Array(5).fill(null), []);

  // --- Pig Refs & State ---
  const pigRefs = useMemo(
    () => Array.from({ length: 3 }, () => React.createRef<THREE.Group>()),
    []
  );
  const pigTailRefs = useMemo(
    () => Array.from({ length: 3 }, () => React.createRef<THREE.Mesh>()),
    []
  );
  const pigRigRefs = useMemo(
    () => Array.from({ length: 3 }, () => React.createRef<CreatureRigHandle>()),
    []
  );
  // Root depth and leg-swing blend per pig, held here for the same reason the
  // cow's are: the driver owns the amount and each body owns the pose.
  const pigRoot = useRef<number[]>(new Array(3).fill(0));
  const pigStride = useRef<number[]>(new Array(3).fill(0));
  const pigSpaceElapsed = useRef(0);
  const pigSpace = useMemo(createPigSpaceWorkspace, []);
  const pigSpaceRoots = useMemo<(THREE.Group | null)[]>(() => [null, null, null], []);
  const pigStates = useRef<AnimalState[]>(
    Array.from({ length: 3 }, (_, index) => createAnimalState(200 + index, PIG_WANDER_BOUNDS))
  );

  // --- Cow Refs & State ---
  const cowRefs = useMemo(
    () => Array.from({ length: 3 }, () => React.createRef<THREE.Group>()),
    []
  );
  // Head group of the primitive fallback. Null once the rigged GLB has
  // streamed in - `cowRigRefs` is the live channel from that point on.
  const cowRestReset = useRef<(CreatureRigHandle | null)[]>(new Array(3).fill(null));
  const cowHeadRefs = useMemo(
    () => Array.from({ length: 3 }, () => React.createRef<THREE.Group>()),
    []
  );
  const chickenRigRefs = useMemo(
    () => Array.from({ length: 5 }, () => React.createRef<CreatureRigHandle>()),
    []
  );
  // Peck depth and leg-swing blend per bird, held here for the same reason the
  // cow's are: the rigged body and the primitive fallback express them
  // differently, so the driver owns the amount and each body owns the pose.
  const chickenPeck = useRef<number[]>(new Array(5).fill(0));
  const chickenStride = useRef<number[]>(new Array(5).fill(0));

  const cowRigRefs = useMemo(
    () => Array.from({ length: 3 }, () => React.createRef<CreatureRigHandle>()),
    []
  );
  // Graze amount per cow, 0 (head up) to 1 (muzzle in the sward). Held here
  // rather than read back off a transform because the two bodies express it
  // differently - a neck chain on the rig, one group rotation on the primitive.
  const cowGraze = useRef<number[]>(new Array(3).fill(0));
  // Leg-swing blend, the complement of grazing. Only the rigged body has legs
  // that can swing; the primitive fallback has four fixed cylinders.
  const cowStride = useRef<number[]>(new Array(3).fill(0));
  const cowSpaceElapsed = useRef(0);
  const cowSpace = useMemo(createPigSpaceWorkspace, []);
  const cowSpaceRoots = useMemo<(THREE.Group | null)[]>(() => [null, null, null], []);
  const cowStates = useRef<AnimalState[]>(
    Array.from({ length: 3 }, (_, index) => createAnimalState(300 + index, COW_WANDER_BOUNDS))
  );

  const sheepRefs = useMemo(
    () => Array.from({ length: 4 }, () => React.createRef<THREE.Group>()),
    []
  );
  const sheepRigRefs = useMemo(
    () => Array.from({ length: 4 }, () => React.createRef<CreatureRigHandle>()),
    []
  );
  // Graze amount per sheep. Unlike the cow there is no stride channel: these
  // four are placed around the barnyard rather than inside a paddock and have
  // no wander state, so a leg swing would be marching on the spot.
  const sheepGraze = useRef<number[]>(new Array(4).fill(0));
  const sheepRestReset = useRef<(CreatureRigHandle | null)[]>(new Array(4).fill(null));

  // The horse is a single static animal, so it carries one handle rather than
  // an array, and grazes without a stride for the same reason the sheep do.
  const horseRigRef = useRef<CreatureRigHandle>(null);
  const horseRef = useRef<THREE.Group>(null);
  const horseGraze = useRef(0);
  const horseRestReset = useRef<CreatureRigHandle | null>(null);
  const horseShakeState = useRef(0);

  // ART G1: the wander, space, stride, graze and jump state above and below goes when G1 is on for good.
  const lively = useArtSwitch('G1');
  const wallow = useArtSwitch('G8');
  // ART G7: coats, eyes, hair and young, on top of the lively animals.
  const strains = useArtSwitch('G7') && lively;
  const farmLife = useFarmLife(
    lively,
    {
      hen: { roots: chickenRefs, rigs: chickenRigRefs },
      pig: { roots: pigRefs, rigs: pigRigRefs },
      cow: { roots: cowRefs, rigs: cowRigRefs },
      sheep: { roots: sheepRefs, rigs: sheepRigRefs },
      horse: { rigs: [horseRigRef], roots: strains ? [horseRef] : undefined },
    },
    strains ? FARM_STRAIN_SCALES : FARM_ANIMAL_SCALES,
    strains
  );

  const windmillBladesRef = useRef<THREE.Group>(null);
  const windmillAngleRef = useRef(0);
  const frameCountRef = useRef(0);

  // Petting interaction state
  const [hearts, setHearts] = React.useState<
    { id: number; pos: [number, number, number]; startTime: number }[]
  >([]);
  const nextHeartId = useRef(0);

  // Every pettable animal here mounts and unmounts with the farm, so one reset
  // keeps a hovered animal from leaving the pointer cursor stuck.
  useEffect(() => resetCursor, []);

  // Refs for jumping animation intensity (0 to 1)
  const chickenJumpStates = useRef<number[]>(new Array(5).fill(0));
  const pigJumpStates = useRef<number[]>(new Array(3).fill(0));
  const cowJumpStates = useRef<number[]>(new Array(3).fill(0));
  const sheepJumpStates = useRef<number[]>(new Array(4).fill(0)); // 4 sheep

  const handlePet = React.useCallback(
    (
      pos: [number, number, number],
      type: 'chicken' | 'pig' | 'cow' | 'sheep' | 'horse',
      index: number
    ) => {
      // Spawn heart
      const kind: FarmKind = type === 'chicken' ? 'hen' : type;
      if (farmLife) pos = farmLife.above(kind, index);
      setHearts((prev) => [
        ...prev,
        {
          id: nextHeartId.current++,
          pos: [pos[0], pos[1] + 2, pos[2]],
          startTime: Date.now(),
        },
      ]);
      if (farmLife) {
        farmLife.pet(kind, index);
        playCritterSound(type);
        return;
      }

      // Trigger jump animation
      if (!reducedMotion && type === 'chicken') chickenJumpStates.current[index] = 1.0;
      if (!reducedMotion && type === 'pig') pigJumpStates.current[index] = 1.0;
      // Cows are too heavy to jump, maybe just wiggle?
      if (!reducedMotion && type === 'cow') cowJumpStates.current[index] = 1.0;
      if (!reducedMotion && type === 'sheep') sheepJumpStates.current[index] = 1.0;
      // The horse answers on its rig rather than on a group transform; see the
      // shake driver in `useFrame`.
      if (!reducedMotion && type === 'horse') horseShakeState.current = 1.0;

      playCritterSound(type);
    },
    [reducedMotion, farmLife]
  );

  const removeHeart = React.useCallback((id: number) => {
    setHearts((prev) => prev.filter((h) => h.id !== id));
  }, []);

  useEffect(() => {
    if (!reducedMotion || lively) return;
    [...chickenRefs, ...sheepRefs].forEach((ref) => {
      if (ref.current) ref.current.position.y = 0;
    });
    pigRefs.forEach((ref) => {
      if (ref.current) ref.current.rotation.z = 0;
    });
    [...chickenRigRefs, ...pigRigRefs, ...cowRigRefs, ...sheepRigRefs, horseRigRef].forEach(
      (ref) => {
        ref.current?.setStride(0, 0);
        ref.current?.setHeadShake(0);
      }
    );
    chickenStride.current.fill(0);
    pigStride.current.fill(0);
    cowStride.current.fill(0);
    chickenJumpStates.current.fill(0);
    pigJumpStates.current.fill(0);
    cowJumpStates.current.fill(0);
    sheepJumpStates.current.fill(0);
    horseShakeState.current = 0;
    horseRigRef.current?.setResting?.(0, 500);
    horseRestReset.current = horseRigRef.current;
    cowRigRefs.forEach((ref, i) => {
      ref.current?.setResting?.(0, 300 + i);
      cowRestReset.current[i] = ref.current;
    });
    sheepRigRefs.forEach((ref, i) => {
      ref.current?.setResting?.(0, 400 + i);
      sheepRestReset.current[i] = ref.current;
    });
  }, [
    reducedMotion,
    lively,
    chickenRefs,
    sheepRefs,
    pigRefs,
    chickenRigRefs,
    pigRigRefs,
    cowRigRefs,
    sheepRigRefs,
  ]);

  // Animation offsets
  const chickenOffsets = useMemo(() => [0, 1.2, 2.4, 3.6, 4.8], []);
  const pigOffsets = useMemo(() => [0, 1.5, 3], []);
  const cowOffsets = useMemo(() => [0, 2, 4], []);
  // Spread across a full period rather than the 0-4 the older lists use: four
  // sheep standing in one barnyard with nothing else to distinguish them read
  // as a single animal duplicated if their heads rise and fall together.
  const sheepOffsets = useMemo(() => [0, 1.6, 3.1, 4.7], []);

  const lastLampLevelRef = useRef(-1);

  // SINGLE useFrame - THROTTLED/BATCHED
  useFrame((state, delta) => {
    farmLife?.update(state, delta, reducedMotion);
    const lampLevel = THREE.MathUtils.clamp(EXTERIOR_LAMP_LEVEL.value, 0, 1);
    const windowTarget = lampLevel * 0.88;
    if (
      Math.abs(lampLevel - lastLampLevelRef.current) > 1e-4 ||
      Math.abs(SM.windowBlue.emissiveIntensity - windowTarget) > 0.005
    ) {
      lastLampLevelRef.current = lampLevel;
      SM.windowBlue.color.copy(FARM_DAY_WINDOW_COLOR).lerp(FARM_NIGHT_WINDOW_COLOR, lampLevel);
      SM.windowBlue.emissiveIntensity = windowTarget;
    }
    const { gameDay, gameTime, gameSpeed, weather, isTabVisible } =
      useGameSimulationStore.getState();
    if (reducedMotion && farmLife) return;
    if (reducedMotion) {
      for (let i = 0; i < cowRigRefs.length; i++) {
        const ref = cowRigRefs[i];
        if (ref.current && cowRestReset.current[i] !== ref.current) {
          ref.current.setResting?.(0, 300 + i);
          cowRestReset.current[i] = ref.current;
        }
      }
      for (let i = 0; i < sheepRigRefs.length; i++) {
        const ref = sheepRigRefs[i];
        if (ref.current && sheepRestReset.current[i] !== ref.current) {
          ref.current.setResting?.(0, 400 + i);
          sheepRestReset.current[i] = ref.current;
        }
      }
      // Suspense may fill the horse handle after the preference effect ran.
      if (horseRigRef.current && horseRestReset.current !== horseRigRef.current) {
        horseRigRef.current.setResting?.(0, 500);
        horseRestReset.current = horseRigRef.current;
      }
      return;
    }
    horseRestReset.current = null;
    cowRestReset.current.fill(null);
    sheepRestReset.current.fill(null);
    if (!isTabVisible || gameSpeed <= 0) return;

    // Cap delta for tab-switch recovery (prevents large jumps after tab is inactive)
    const cappedDelta = Number.isFinite(delta) ? Math.min(Math.max(0, delta), 0.1) : 0;
    frameCountRef.current++;
    animationTime.current += cappedDelta;
    movementElapsed.current += cappedDelta;
    poseElapsed.current += cappedDelta;
    const time = animationTime.current;
    const atmosphere = sampleAtmosphere(gameDay, gameTime, weather, _farmAtmosphere);
    const animalActivity = getAnimalActivityMultiplier(weather, gameTime);

    // Windmill: every 2nd frame (30 FPS). The blades face +Z, so a decreasing
    // angle turns them clockwise from the front, matching the generated mill.
    if (frameCountRef.current % 2 === 0 && windmillBladesRef.current) {
      windmillAngleRef.current -=
        movementElapsed.current * getWindmillAngularSpeed(atmosphere.wind);
      windmillBladesRef.current.rotation.z = windmillAngleRef.current;
    }
    // ART G1: from here to the end of this frame loop goes when G1 is on for good.
    if (farmLife) {
      if (frameCountRef.current % 2 === 0) movementElapsed.current = 0;
      return;
    }

    // Animals: every 2nd frame for smooth movement (30 FPS)
    // We update movement slightly more often than the body animations (pecking/wagging)
    if (frameCountRef.current % 2 === 0) {
      const adjustDelta = movementElapsed.current * animalActivity;
      movementElapsed.current = 0;

      // Admit five hens together, retaining quiet/petted peers as obstacles.
      // Working if actual swept travel, rather than a denied attempt, drives feet.
      chickenSpaceElapsed.current += adjustDelta;
      for (let i = 0; i < 5; i++) {
        chickenSpaceRoots[i] = chickenRefs[i].current;
        chickenSpace.held[i] = chickenJumpStates.current[i] > 0 ? 1 : 0;
      }
      while (chickenSpaceElapsed.current + 1e-12 >= 1 / 60) {
        stepChickenSpace(
          chickenSpaceRoots,
          chickenStates.current,
          1 / 60,
          CHICKEN_WANDER_BOUNDS,
          createAnimalWanderPlan,
          chickenSpace,
          CHICKEN_SPACE
        );
        chickenSpaceElapsed.current -= 1 / 60;
      }
      for (let i = 0; i < chickenRefs.length; i++) {
        chickenStride.current[i] = THREE.MathUtils.lerp(
          chickenStride.current[i],
          chickenStates.current[i].moving && !chickenSpace.held[i] ? 1 : 0,
          creaturePoseBlend(0.4, adjustDelta)
        );
        chickenRigRefs[i].current?.setStride(
          chickenStates.current[i].stridePhase + chickenOffsets[i],
          chickenStride.current[i]
        );
      }

      // Fixed admitted steps preserve peer sweeps across display partitions.
      // Working if identical admitted time gives the same herd and stride.
      pigSpaceElapsed.current += adjustDelta;
      for (let i = 0; i < 3; i++) pigSpaceRoots[i] = pigRefs[i].current;
      while (pigSpaceElapsed.current + 1e-12 >= 1 / 60) {
        stepPigSpace(
          pigSpaceRoots,
          pigStates.current,
          1 / 60,
          PIG_WANDER_BOUNDS,
          createAnimalWanderPlan,
          pigSpace
        );
        pigSpaceElapsed.current -= 1 / 60;
      }
      for (let i = 0; i < pigRefs.length; i++) {
        // Feet consume the same 30 Hz travel as the root, while forage retains
        // its existing slower clock. There is no second animation timer.
        pigRigRefs[i].current?.setStride(
          pigStates.current[i].stridePhase + pigOffsets[i],
          pigStride.current[i]
        );
      }

      // Cows share the reviewed joint step, with their measured footprint/gait.
      // Working if ordinary herd travel remains clear and feet consume accepted steps.
      cowSpaceElapsed.current += adjustDelta;
      for (let i = 0; i < 3; i++) cowSpaceRoots[i] = cowRefs[i].current;
      while (cowSpaceElapsed.current + 1e-12 >= 1 / 60) {
        stepPigSpace(
          cowSpaceRoots,
          cowStates.current,
          1 / 60,
          COW_WANDER_BOUNDS,
          createAnimalWanderPlan,
          cowSpace,
          COW_SPACE
        );
        cowSpaceElapsed.current -= 1 / 60;
      }
      for (let i = 0; i < cowRefs.length; i++) {
        cowRigRefs[i].current?.setStride(
          cowStates.current[i].stridePhase + cowOffsets[i],
          cowStride.current[i]
        );
      }
    }

    // Jump/Wiggle Animations for Petting (Every 2nd frame)
    if (frameCountRef.current % 2 === 0) {
      const chickenJumps = chickenJumpStates.current;
      for (let i = 0; i < chickenJumps.length; i++) {
        const val = chickenJumps[i];
        const chicken = chickenRefs[i].current;
        if (val > 0 && chicken) {
          chicken.position.y = Math.sin(val * Math.PI) * 0.5;
          chickenJumps[i] = Math.max(0, val - cappedDelta * 3);
          if (chickenJumps[i] === 0) chicken.position.y = 0;
        }
      }

      const pigJumps = pigJumpStates.current;
      for (let i = 0; i < pigJumps.length; i++) {
        const val = pigJumps[i];
        const pig = pigRefs[i].current;
        if (val > 0 && pig) {
          // Pigs wiggle
          pig.rotation.z = Math.sin(val * 20) * 0.1;
          pigJumps[i] = Math.max(0, val - cappedDelta * 2);
          if (pigJumps[i] === 0) pig.rotation.z = 0;
        }
      }

      // The horse has no jump state of its own - it is a single static animal
      // with no wander group to bounce - so the pet response lives entirely on
      // its rig, as a lateral head sweep. Same decay rate as the cow's.
      if (horseShakeState.current > 0) {
        const angle = Math.sin(horseShakeState.current * 15) * 0.25;
        horseShakeState.current = Math.max(0, horseShakeState.current - cappedDelta * 2);
        horseRigRef.current?.setHeadShake(horseShakeState.current === 0 ? 0 : angle);
      }

      // Cows shake their heads. A shake is a lateral sweep, so it belongs on
      // the vertical axis; the old `rotation.z` write was the nod axis, which
      // made the pet response a vertical bob and left grazing (on `rotation.x`)
      // as a sideways roll of the whole head.
      const cowJumps = cowJumpStates.current;
      for (let i = 0; i < cowJumps.length; i++) {
        const val = cowJumps[i];
        if (val <= 0) continue;
        const angle = Math.sin(val * 15) * 0.2;
        cowJumps[i] = Math.max(0, val - cappedDelta * 2);
        const settled = cowJumps[i] === 0 ? 0 : angle;
        const rig = cowRigRefs[i].current;
        const cowHead = cowHeadRefs[i].current;
        if (rig) rig.setHeadShake(settled);
        else if (cowHead) cowHead.rotation.y = settled;
      }

      // Sheep Jump
      const sheepJumps = sheepJumpStates.current;
      for (let i = 0; i < sheepJumps.length; i++) {
        const val = sheepJumps[i];
        const sheep = sheepRefs[i].current;
        if (val > 0 && sheep) {
          sheep.position.y = Math.sin(val * Math.PI) * 0.5;
          sheepJumps[i] = Math.max(0, val - cappedDelta * 3);
          if (sheepJumps[i] === 0) sheep.position.y = 0;
        }
      }
    }

    // Body animations (Pecking, Wagging, Grazing)
    // Throttle to every 4th frame (15 FPS)
    if (frameCountRef.current % 4 !== 0) return;
    const poseDt = poseElapsed.current;
    const blendPeck = creaturePoseBlend(0.25, poseDt);
    const blendPig = creaturePoseBlend(0.15, poseDt);
    const blendSheep = creaturePoseBlend(0.08, poseDt);
    const blendHorse = creaturePoseBlend(0.06, poseDt);
    const blendCowGraze = creaturePoseBlend(0.1, poseDt);
    const blendCowStride = creaturePoseBlend(0.12, poseDt);

    // Pecking, only when idle. Peckers dip repeatedly where a grazer holds the
    // pose, so this oscillates the whole 0-1 range rather than sitting near the
    // top of it the way the cow's graze does.
    for (let i = 0; i < chickenAnimRefs.length; i++) {
      const ref = chickenAnimRefs[i];
      const idle = chickenStates.current[i].isIdle;
      const target = idle
        ? (0.5 + Math.sin(time * 3 * chickenStates.current[i].cadence + chickenOffsets[i]) * 0.5) *
          creatureForageWeight(time, 100 + i)
        : 0;
      chickenPeck.current[i] = THREE.MathUtils.lerp(chickenPeck.current[i], target, blendPeck);
      const rig = chickenRigRefs[i].current;
      if (rig) {
        rig.setGraze(chickenPeck.current[i]);
      } else if (ref.current) {
        // Local Z, negative, because the primitive bird is authored facing +X:
        // `rotation.x` rolled the whole body sideways about its own length
        // instead of tipping it beak-down, the same transposition the cow's
        // graze carried. `animRef` wraps the body but not the legs, so the bird
        // tips over its feet rather than the feet leaving the ground.
        ref.current.rotation.z = -chickenPeck.current[i] * 0.4;
      }
    }

    for (let i = 0; i < pigTailRefs.length; i++) {
      const ref = pigTailRefs[i];
      if (ref.current) ref.current.rotation.z = Math.sin(time * 5 + pigOffsets[i]) * 0.3;
    }

    // Rooting rather than grazing: a pig works the ground in short shoves, so
    // this drives the full depth when idle and eases out of it when walking,
    // the same shape as the cow's graze on a faster clock. `bend: 1.2` is the
    // shallowest in the roster because the solved pose already puts the snout
    // at 0.062 m - any more and it goes through the ground.
    for (let i = 0; i < pigRigRefs.length; i++) {
      const rig = pigRigRefs[i].current;
      if (!rig) continue;
      const idle = pigStates.current[i].isIdle;
      const target = idle
        ? (0.75 + Math.sin(time * 1.6 * pigStates.current[i].cadence + pigOffsets[i]) * 0.25) *
          creatureForageWeight(time, 200 + i)
        : 0;
      pigRoot.current[i] = THREE.MathUtils.lerp(pigRoot.current[i], target, blendPig);
      pigStride.current[i] = THREE.MathUtils.lerp(
        pigStride.current[i],
        pigStates.current[i].moving ? 1 : 0,
        blendPig
      );
      rig.setGraze(pigRoot.current[i]);
    }

    // Fixed-place grazers take independently timed head-up rests between bouts.
    // Their feet remain planted; no new wander route can cross a fence or path.
    for (let i = 0; i < sheepRigRefs.length; i++) {
      const rig = sheepRigRefs[i].current;
      if (!rig) continue;
      const target =
        (0.6 + Math.sin(time * 0.35 * creatureCadence(400 + i) + sheepOffsets[i]) * 0.4) *
        creatureForageWeight(time, 400 + i);
      sheepGraze.current[i] = THREE.MathUtils.lerp(sheepGraze.current[i], target, blendSheep);
      rig.setGraze(sheepGraze.current[i]);
      rig.setResting?.(time, 400 + i);
    }

    if (horseRigRef.current) {
      // Slower and shallower than the sheep. `reached: 0.44` is a rig limit -
      // that neck curls rather than extends - so driving it to a hard 1.0 buys
      // no more reach and only holds the pose longer.
      const target = (0.55 + Math.sin(time * 0.28) * 0.35) * creatureForageWeight(time, 500);
      horseGraze.current = THREE.MathUtils.lerp(horseGraze.current, target, blendHorse);
      horseRigRef.current.setGraze(horseGraze.current);
      horseRigRef.current.setResting?.(time, 500);
    }

    // Grazing, expressed as an amount rather than an angle so the same driver
    // serves the rigged neck chain and the primitive fallback's head group.
    // Easing both ways rather than snapping to the idle value: a deforming neck
    // shows the step that a rigid box head hid.
    for (let i = 0; i < cowHeadRefs.length; i++) {
      const ref = cowHeadRefs[i];
      const idle = cowStates.current[i].isIdle;
      const target = idle
        ? cowGrazeDepth(time * cowStates.current[i].cadence + 2 * cowOffsets[i]) *
          creatureForageWeight(time, 300 + i)
        : 0;
      cowGraze.current[i] = THREE.MathUtils.lerp(cowGraze.current[i], target, blendCowGraze);
      cowStride.current[i] = THREE.MathUtils.lerp(
        cowStride.current[i],
        cowStates.current[i].moving ? 1 : 0,
        blendCowStride
      );
      const rig = cowRigRefs[i].current;
      if (rig) {
        rig.setGraze(cowGraze.current[i]);
        rig.setResting?.(time, 300 + i);
      } else if (ref.current) {
        // Nose down is a negative rotation about the primitive's local Z, its
        // pitch axis. The previous `rotation.x` write rolled the head sideways
        // about the cow's own length instead - visible as a head cocked 30 cm
        // off the body's midline rather than as a nod.
        ref.current.rotation.z = -cowGraze.current[i] * 0.45;
      }
    }
    poseElapsed.current = 0;
  });

  const chickenData = useMemo(
    () => [
      // Inside CHICKEN_WANDER_BOUNDS, so the first leg cannot cross the coop.
      { pos: [15.8, 0, -3] as [number, number, number], rot: 0.5 },
      { pos: [17, 0, -4.2] as [number, number, number], rot: -0.3 },
      { pos: [16, 0, -7] as [number, number, number], rot: 1.2 },
      { pos: [18, 0, -5.8] as [number, number, number], rot: 2.1 },
      { pos: [15.6, 0, -5.4] as [number, number, number], rot: -1.5 },
    ],
    []
  );
  const pigData = useMemo(
    () => [
      { pos: [-12, 0, -5] as [number, number, number], rot: 0.8 },
      { pos: [-11, 0, -6] as [number, number, number], rot: -0.5 },
      { pos: [-13, 0, -4] as [number, number, number], rot: 1.5 },
    ],
    []
  );
  const cowData = useMemo(
    () => [
      { pos: [0, 0, 15] as [number, number, number], rot: 0.3 },
      { pos: [5, 0, 18] as [number, number, number], rot: -0.8 },
      { pos: [8, 0, 13] as [number, number, number], rot: 1.5 },
    ],
    []
  );

  // Alpha-cut clutter is fill-rate work, so the tier drops it rather than
  // shrinking it: 0 / 0.35 / 1 / 1 for low / medium / high / ultra.
  const density = useVegetationDensity();
  const clutterSpec = useMemo<ClutterSpec>(() => ({ ...FARM_CLUTTER, density }), [density]);

  return (
    <group
      name="authored-farm-site"
      position={SITE_LAYOUT.landmarks.farm.position}
      rotation={SITE_LAYOUT.landmarks.farm.rotation}
      scale={SITE_LAYOUT.landmarks.farm.scale}
    >
      {/* Barnyard cobblestone ground, on the ground datum the farm pad is
          flattened to, so the animals standing on it at y 0 are not buried.
          Coplanar with the terrain; its -2/-2 offset against the terrain's
          exteriorBase holds the depth order. */}
      <mesh
        position={[0, EXTERIOR_LAYERS.ground, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={FARM_BARNYARD_COBBLE_MATERIAL}
        receiveShadow
        dispose={null}
        geometry={FARM_YARD_PLANE_GEO}
      />
      <FarmPublicRealm />
      <Barn position={[0, 0, 0]} />
      <ChickenCoop position={[12, 0, -5]} />
      <Farmhouse position={[-10, 0, 12]} />
      <GardenBed position={[-15, 0, 16]} />
      {/* ART E17: goes when E17 is on for good; both beds are one mesh then. */}
      {!SEASONS && <GardenBed position={[-15, 0, 19]} />}

      {/* No culvert between the barn and the paddock. One lay at (8, -0.3, 8),
          described as under the farm road, but no road crossed it: its pipe
          ran along the paddock's barn-side fence 1 m inside it, the fence posts
          stood on its earth bank, and its west mouth opened 0.3 m from the barn
          wall. Like the headland culvert, it drained nothing. */}
      {chickenData.map((c, i) => (
        <Chicken
          key={`chicken-${i}`}
          position={c.pos}
          rotation={c.rot}
          groupRef={chickenRefs[i]}
          animRef={chickenAnimRefs[i]}
          rigRef={chickenRigRefs[i]}
          lively={lively}
          strain={strains ? FARM_STRAINS.hen[i] : undefined}
          onClick={() => {
            const current = chickenRefs[i].current?.position;
            handlePet(current ? [current.x, current.y, current.z] : c.pos, 'chicken', i);
          }}
        />
      ))}
      <group position={[-12, 0, -5]}>
        {/* The two x runs own the corner posts. */}
        <FenceSection position={[0, 0, -3]} length={6} start="post" end="post" />
        <FenceSection position={[0, 0, 3]} length={6} start="post" end="post" />
        <FenceSection
          position={[-3, 0, 0]}
          rotation={Math.PI / 2}
          length={6}
          start="open"
          end="open"
        />
        <FenceSection
          position={[3, 0, 0]}
          rotation={Math.PI / 2}
          length={6}
          start="open"
          end="open"
        />
        {/* Mud puddle. Was lifted to 0.08 to clear `TerrainGround`'s old 0.05
            default; that default is now the site's declared ground datum
            (-0.02), so 0.08 would hang this decal 10 cm in the air - visible at
            the 4 m `paddock` review camera. `groundOverlay` is the layer
            CLAUDE.md's decision tree names for a marking on exterior ground,
            and the polygonOffset below is what actually keeps it clear. */}
        {wallow ? (
          <PigWallow />
        ) : (
          // ART G8: goes when G8 is on for good
          <mesh
            position={[0, EXTERIOR_LAYERS.groundOverlay, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={RENDER_ORDER.floorEffects}
            material={FARM_MUD_PUDDLE_MATERIAL}
            dispose={null}
          >
            <primitive object={SG.mudPuddle} attach="geometry" dispose={null} />
          </mesh>
        )}
        {/* The pigs render at FarmArea level, not in this pen group, so they
            wander in farm coordinates (PIG_WANDER_BOUNDS) around the pen at
            [-12, 0, -5]. */}
      </group>
      {pigData.map((p, i) => (
        <Pig
          key={`pig-${i}`}
          position={p.pos}
          rotation={p.rot}
          groupRef={pigRefs[i]}
          tailRef={pigTailRefs[i]}
          rigRef={pigRigRefs[i]}
          lively={lively}
          strain={strains ? FARM_STRAINS.pig[i] : undefined}
          onClick={() => {
            const current = pigRefs[i].current?.position;
            handlePet(current ? [current.x, current.y, current.z] : p.pos, 'pig', i);
          }}
        />
      ))}

      <group position={[5, 0, 15]}>
        {/* The long runs span x -10..10, meeting the side runs at the corners.
            Centred at -8..7 they spanned -10.5..9.5: half a metre past one
            corner and half a metre short of the other. Each continuation
            shares its neighbour's post. */}
        {PADDOCK_LONG_RUNS.map((x, index) => (
          <React.Fragment key={`fence-h-${x}`}>
            {[-6, 6].map((z) => (
              <FenceSection
                key={z}
                position={[x, 0, z]}
                length={5}
                start={index === 0 ? 'post' : 'open'}
                end="post"
              />
            ))}
          </React.Fragment>
        ))}
        {/* Side runs, 4 m rather than 5: two 5 m runs centred 4 m apart
            overlapped by a full metre. Three 4 m runs now close the whole
            z -6..6 side; the two run to z 2 left both far corners open by 4 m.
            The long runs own the corner posts. */}
        {[-10, 10].map((x) =>
          PADDOCK_SIDE_RUNS.map(({ z, start, end }) => (
            <FenceSection
              key={`fence-s-${x}-${z}`}
              position={[x, 0, z]}
              rotation={Math.PI / 2}
              length={4}
              start={start}
              end={end}
            />
          ))
        )}
      </group>
      {cowData.map((c, i) => (
        <PaddockCow
          key={`cow-${i}`}
          position={c.pos}
          rotation={c.rot}
          groupRef={cowRefs[i]}
          headRef={cowHeadRefs[i]}
          rigRef={cowRigRefs[i]}
          lively={lively}
          strain={strains ? FARM_STRAINS.cow[i] : undefined}
          onClick={() => {
            const current = cowRefs[i].current?.position;
            handlePet(current ? [current.x, current.y, current.z] : c.pos, 'cow', i);
          }}
        />
      ))}

      <WindmillComp position={[15, 0, -15]} scale={1.5} bladesRef={windmillBladesRef} />
      <FarmWindmillCoopCraft />
      <FarmPaddockAndPigPenCraft />
      {SHOW_EXTENDED_FARM_WAYSIDES && <FarmWindmillAndPastureCraft />}
      <FarmBarnAndFarmhouseDetailCraft />
      {SHOW_EXTENDED_FARM_WAYSIDES && <FarmRearAndWindmillMeadowCraft />}
      <FarmhousePorchAndPastureVergeCraft />
      {SHOW_EXTENDED_FARM_WAYSIDES && <FarmEastBarnAndOrchardCraft />}
      {SHOW_EXTENDED_FARM_WAYSIDES && <FarmWestLaneAndNorthVergeCraft />}
      {/* Moved off [6, 0, -2], which is the exact coordinate of the first
          HayBale below - the two interpenetrated, and a camera aimed at the
          bale returned a close-up of a sheep. The bale is the one that cannot
          move: the third bale at [6.2, 0.8, -1] is stacked on this pair and the
          cat sleeps between them. Clear of the barn (x -5..5), the coop
          ([12, 0, -5]) and the horse ([8, 0, -1]). */}
      <Sheep
        position={[9, 0, -4]}
        rotation={0.6}
        groupRef={sheepRefs[0]}
        rigRef={sheepRigRefs[0]}
        lively={lively}
        strain={strains ? FARM_STRAINS.sheep[0] : undefined}
        onClick={() => handlePet([9, 0, -4], 'sheep', 0)}
      />
      {/* Moved off [7, 0, 1], 1.12 m from the hay bale at [6.5, 0, 0]: measured
          in the assembled scene the two boxes overlapped by 0.74 m in x, 22% of
          the smaller body, so this sheep stood partly inside a bale. Same defect
          class as the water trough the barn swallowed - a neighbour that was
          fine against a thin primitive and is not against a solid generated one.
          [7, 0, 2.5] clears the bale by 2.55 m and the sheep at [8, 0, 5] by
          2.69 m, which still reads as a flock, and stays clear of the barn
          (x -5..5, z -5..5), the horse at [8, 0, -1] and the paddock fence run
          at z = 9. */}
      <Sheep
        position={[7, 0, 2.5]}
        rotation={-0.4}
        groupRef={sheepRefs[1]}
        rigRef={sheepRigRefs[1]}
        lively={lively}
        strain={strains ? FARM_STRAINS.sheep[1] : undefined}
        onClick={() => handlePet([7, 0, 2.5], 'sheep', 1)}
      />
      <Sheep
        position={[8, 0, 5]}
        rotation={1.8}
        groupRef={sheepRefs[2]}
        rigRef={sheepRigRefs[2]}
        lively={lively}
        strain={strains ? FARM_STRAINS.sheep[2] : undefined}
        onClick={() => handlePet([8, 0, 5], 'sheep', 2)}
      />
      <Sheep
        position={BARN_CORNER_SHEEP}
        rotation={2.5}
        groupRef={sheepRefs[3]}
        rigRef={sheepRigRefs[3]}
        lively={lively}
        strain={strains ? FARM_STRAINS.sheep[3] : undefined}
        onClick={() => handlePet(BARN_CORNER_SHEEP, 'sheep', 3)}
      />
      {/* Moved off [0, 0, -4], which the generated barn swallowed: the primitive
          barn's box is [10, 6, 8] and spans z -4..4, so the trough sat exactly
          against its rear wall, but the generated barn is 10 m DEEP and spans
          z -5..5. Measured in the assembled scene, 80% of the trough's volume
          was inside the barn's box (`placement-audit.mjs`). This is the defect
          class the swap creates - the envelope changed and the neighbour did
          not move - so any prop tucked against a replaced building is suspect.
          [-6.5, ., -2] clears the barn's x extent (-4.68..4.68) and puts the
          trough on the barnyard flank where the animals are, rather than hidden
          behind the building. It stands at y 0 like every other animal and
          prop, now that the barnyard sheet sits on the ground datum. */}
      <WaterTrough position={[-6.5, 0, -2]} />
      {/* Concept-art paddock water trough (06-farm-parkland-water.png): seated inside
          the barn-side paddock fence (z = 9) clear of COW_WANDER_BOUNDS (minZ = 10.6). */}
      {/* ART G1: the shelter stands there when G1 is on, and the trough by the road. */}
      <WaterTrough
        position={lively ? [PADDOCK_TROUGH.x, 0, PADDOCK_TROUGH.z] : [6.2, 0, 10.05]}
        rotation={0}
      />
      {lively && <FieldShelter />}
      {lively && <ShelterLamplight />}
      {farmLife && <primitive object={farmLife.shade} dispose={null} />}
      {farmLife?.young && <FarmYoung life={farmLife} />}
      {lively && <TroughWater position={[PADDOCK_TROUGH.x, 0.433, PADDOCK_TROUGH.z]} />}
      {/* ART endFarm: the three lay end to end and ran half a metre into each other; that
          way round goes when endFarm is on for good. Side by side the third lies in the dip
          between two, set back so that the cat has the end of the outer one. */}
      {artOn('endFarm') ? (
        <>
          <HayBale position={[5.67, 0, -0.7]} rotation={0.05} />
          <HayBale position={[6.98, 0, -0.8]} rotation={0.2} />
          <HayBale position={[6.32, 1.13, -0.15]} rotation={0.1} stacked />
        </>
      ) : (
        <>
          <HayBale position={[6, 0, -2]} rotation={0.3} />
          <HayBale position={[6.5, 0, 0]} rotation={-0.2} />
          <HayBale position={[6.2, 0.8, -1]} rotation={0.5} />
        </>
      )}
      {/* Sleeping Orange Cat between hay bales */}
      <Cat position={[6.25, 0, -1]} rotation={0.5} color="#f97316" pose="sleeping" />
      <HayBale position={[-6, 0, 3]} rotation={1.2} />
      <SquareBales />
      {/* Shelter belt: two instanced draws for the whole stand */}
      <InstancedTreeField trees={FARM_STAND} />
      <InstancedMulch spots={FARM_TREE_SPOTS} y={FARM_DECAL_Y} radius={2.3} />

      {/* Ground clutter around fence lines, wall bases and trunks */}
      <InstancedGrassClutter spec={clutterSpec} />

      {/* Shared wind clock (idempotent - the village mounts one too) */}
      <WindDriver />

      {/* No culvert on the headland. One stood here, banked over with earth,
          but no ditch, track or watercourse came to either mouth: from the farm
          camera it read as a bare green half-cylinder lying in the grass. The
          culvert under the farm road (above) keeps its road and its purpose. */}

      {/* Grain Field Background */}
      <group position={[0, 0, -42]}>
        {/* Root-coherent cereal stools, one shared wind field, four draws at either LOD. */}
        {/* ART E7: InstancedGrainField goes when E7 is on for good */}
        {ripeWheat ? <WheatPlot /> : <InstancedGrainField />}
        <Scarecrow position={[0, 0, 0]} rotation={0.2} />
      </group>

      {/* Beyond the hedgerow and apple orchard, clear of both turning circles. */}
      <group position={[0, 0, SOUTH_FIELD_OFFSET_Z - 42]} dispose={null}>
        {ripeWheat ? <WheatPlot redWinter /> : <InstancedGrainField redWinter />}
      </group>

      {/* Paint Horse next to hay bales */}
      {/* ART G7: with it the farm's day leads him to the rail (`HORSE_STAND` in farmDay.ts);
          this place, nose on the bales, goes when G7 is on for good. */}
      <Horse
        position={[8, 0, -1]}
        rotation={-Math.PI / 2}
        color="#8d6e63"
        isPaint={true}
        groupRef={horseRef}
        rigRef={horseRigRef}
        lively={lively}
        strain={strains ? 'bay' : undefined}
        onClick={() => handlePet([8, 0, -1], 'horse', 0)}
      />

      {/* Render Active Hearts */}
      {hearts.map((h) => (
        <HeartParticle key={h.id} position={h.pos} onComplete={() => removeHeart(h.id)} />
      ))}

      {/* ART G9: goes when G9 is on for good (the fireflies are by the water then). */}
      <WingsOr kind="fireflies">
        <Fireflies
          count={60}
          bounds={{ minX: -20, maxX: 20, minY: 0.5, maxY: 4, minZ: -20, maxZ: 20 }}
          color="#ccff66"
        />
      </WingsOr>
      <PlantedBeds />
    </group>
  );
};
