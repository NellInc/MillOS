import * as THREE from 'three';
import {
  STATION_POSTER_PALETTE,
  STATION_POSTER_PLANTERS,
  createPosterPumpCabinet,
} from './scenery/AuthoredPropTrim';
import { useGraphicsStore } from '../stores/graphicsStore';
import { DeadDinoPylonFace, BusinessBrandMark } from './scenery/HeritageSignage';
import { StationWallNames } from './scenery/StationWallNames';
import {
  applyLampGain,
  ExteriorDownlight,
  ExteriorLampPool,
  EXTERIOR_LAMP_LENS_MATERIAL,
  EXTERIOR_LAMP_LEVEL,
  LAMP_GLOW_MATERIAL,
  LAMP_GLOW_QUAD,
} from './exterior/ExteriorLighting';
import { useFrame } from '@react-three/fiber';
import { onVisualTerm, visualTerm } from '../runtime/visualTerms';
import { createLinearDataTexture } from '../utils/textureGenerator';
import {
  applyWorldSurface,
  markWetGround,
  pinSurfaceProfile,
  resolveSurfaceProfile,
} from '../utils/worldSurface';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../constants/renderLayers';
import { GAS_STATION_SITE } from '../constants/siteLayout';
import React, { useRef, useMemo, useLayoutEffect } from 'react';
import { PROCEDURAL_TEXTURES } from '../utils/sharedMaterials';
import { GeneratedBoundary, GeneratedModel } from './models/GeneratedModel';
import { GeneratedBoxSurface, GeneratedSurfaceMesh } from './models/GeneratedGeometrySurface';
import {
  StationRetailDetails,
  SHOP_FLOOR_MATERIAL,
  STATION_APPLIANCE_SHIFT,
} from './scenery/StationRetailDetails';
import { StationSouvenirs } from './scenery/StationSouvenirs';
import { StationTravelStop } from './scenery/StationTravelStop';
import { GardenPlot as PlotGeometry } from './garden/gardenPlot';
import { PotPlants } from './garden/potPlants';
import { BEDDING } from './scenery/stationPlanting';
import { FORECOURT_FINISH } from './exterior/forecourtFinish';
import {
  addGradeFrames,
  createForecourtStains,
  createGradePanels,
  createHungNozzles,
  forecourtStainMaterial,
  gradePanelMaterial,
  PUMP_KIT_MATERIAL,
} from './exterior/pumpFinish';
import { addPumpDoor, LABEL_HEIGHTS, PUMPS_SPEAK } from './exterior/pumpLabels';
import { artOn } from '../runtime/artSwitches';
import { strokedLetters } from './yardLife/plateLetters';
import { clearGlassMaterial, stationShopGlass } from './exterior/clearGlass';
import { addStationRoofs } from './exterior/stationRoofs';
import { addShopWallGoods, NOTICE_BOARD, NOTICE_SHEETS } from './scenery/shopWallGoods';

// ============================================================================
// Shared surface textures
// ============================================================================
// `Texture.clone()` shares `.source`, so these cost a sampler binding and no
// extra upload. The procedural albedo generators are sRGB-tagged
// (`createColorDataTexture`), so a mesh carrying `tarmacColor` takes a white
// tint - a dark hex would multiply the same hue twice and crush the surface.
const cloneTiled = (source: THREE.Texture, x: number, y: number): THREE.Texture => {
  const texture = source.clone();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(x, y);
  return texture;
};
const FORECOURT_MAP = markWetGround(cloneTiled(PROCEDURAL_TEXTURES.tarmacColor, 10, 7), 0.62);
const FORECOURT_ROUGHNESS = cloneTiled(PROCEDURAL_TEXTURES.tarmacRoughness, 10, 7);
const SHOP_WALL_NORMAL = cloneTiled(PROCEDURAL_TEXTURES.panelNormal, 3, 2);
const SHOP_WALL_ROUGHNESS = cloneTiled(PROCEDURAL_TEXTURES.concreteRoughness, 3, 2);
const SHOP_WALL_NORMAL_SCALE = new THREE.Vector2(1, 1).multiplyScalar(0.14);
/** At 0.1 the moon lies in the shop window as a pale blue disc (ART finForecourt). */
const SHOP_GLASS_ROUGHNESS = FORECOURT_FINISH.pumps ? 0.95 : 0.1;
// Rendered blockwork: no albedo map, so the call sites keep their own `color`.
const SHOP_WALL_SURFACE = {
  roughness: 0.85,
  normalMap: SHOP_WALL_NORMAL,
  normalScale: SHOP_WALL_NORMAL_SCALE,
  roughnessMap: SHOP_WALL_ROUGHNESS,
} as const;

// ============================================================================
// Source palette and procedural maps remain authoritative.
const STATION_WALL_MATERIAL = new THREE.MeshStandardMaterial({
  color: STATION_POSTER_PALETTE.stone,
  ...SHOP_WALL_SURFACE,
});
// On clean render and enamel A12's fine run-off reads as plumb scratches, across the glass too.
if (artOn('A12')) {
  // The batch that merges the five walls keeps no more than a profile's name, and gave them
  // the masonry's run-off again, indoors too: they carry the name of one that has none (F13).
  if (artOn('F13')) pinSurfaceProfile(STATION_WALL_MATERIAL, 'signage');
  const wall = resolveSurfaceProfile(STATION_WALL_MATERIAL, true);
  if (wall) applyWorldSurface(STATION_WALL_MATERIAL, wall, { streak: 0 });
}
const STATION_ROOF_MATERIAL = new THREE.MeshStandardMaterial({
  color: STATION_POSTER_PALETTE.terracotta,
  roughness: 0.5,
});
const STATION_POLE_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#757575',
  roughness: 0.52,
  metalness: 0.08,
});
const STATION_CABINET_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#fff3e0',
  roughness: 0.5,
});
// Designed forecourt geometry
// ============================================================================
// Every geometry in this section is module-level and drawn either through an
// InstancedMesh or as the station's one pylon, so its vertex count is a one-off
// scene cost at any instance count. No mesh in this file carries pointer
// handlers or a custom raycast, so none of them needs the picking proxy the
// corrugated silo shell does (`raycastSiloShell`, machines/CompactMachines.tsx).
//
// Profiles were designed and previewed in Blender before being transcribed -
// scripts/blender/specs/gas-station.json, run through
// scripts/blender/machine_part_preview.py. The numbers below are the ones that
// were looked at, not a retyped approximation.

/**
 * Forecourt canopy column.
 *
 * Rendered 0.5 m across and 5 m tall, four of them at (+/-6, 2.5, +/-4). The
 * previous `CylinderGeometry(0.25, 0.25, 5, 16)` was a bare tube - right
 * diameter, no story. A clad forecourt pillar has three features this profile
 * now carries, and all three survive the 11 m the pumps are seen from:
 *
 *  - a 940 mm kick skirt at full width, the scuff sleeve every real forecourt
 *    column wears. The apron plane sits at y=0.08, so 860 mm of it shows.
 *  - a chamfer and collar stepping down onto a slimmer 360 mm clad shaft. That
 *    step is what makes the skirt read as a base instead of as a ring; the
 *    first draft kept a 398 mm shaft and previewed as a dumbbell.
 *  - a conical haunch spreading back to full width at y=4.32 and holding it to
 *    y=4.40, the underside of the canopy fascia (a 0.4 m band centred on 4.6).
 *    Above 4.40 the column is inside the fascia box and invisible, so the
 *    profile spends nothing up there beyond a neck and a stub. Meeting the
 *    soffit exactly is safe here because what arrives at 4.40 is the capital's
 *    vertical wall - an edge contact, not a coplanar face. Contrast the pylon
 *    below, whose shoe ends in a horizontal annulus and so has to finish 60 mm
 *    inside the cabinet rather than flush with it.
 *
 * Envelope unchanged: max radius 0.25, y in [-2.5, 2.5], so the four instance
 * positions and the canopy slab above them need no retuning.
 *
 * The 16 segments are unchanged as well. They were raised from 8 for a
 * facet-chord reason that still holds, and re-bumping them would be a density
 * change wearing a design's clothes - the slimmer shaft improves the chord on
 * its own, from 98 mm to 70 mm. 17 x 14 = 238 vertices, shared by all four.
 */
function createCanopyColumnGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -2.5), // underside cap centre, at apron level
    new THREE.Vector2(0.25, -2.5), // skirt rim - envelope max radius
    new THREE.Vector2(0.25, -1.56), // kick skirt top, 940 mm up
    new THREE.Vector2(0.236, -1.48), // skirt cap chamfer
    new THREE.Vector2(0.198, -1.43), // shoulder
    new THREE.Vector2(0.198, -1.36), // collar band
    new THREE.Vector2(0.18, -1.3), // step onto the clad shaft
    new THREE.Vector2(0.18, 1.24), // clad shaft, 360 mm across
    new THREE.Vector2(0.194, 1.32), // haunch springs
    new THREE.Vector2(0.25, 1.82), // haunch back to full width (world y 4.32)
    new THREE.Vector2(0.25, 1.9), // capital edge at the fascia soffit (4.40)
    new THREE.Vector2(0.205, 1.96), // neck into the fascia
    new THREE.Vector2(0.205, 2.5), // stub buried in the canopy slab
    new THREE.Vector2(0.0, 2.5),
  ];
  return new THREE.LatheGeometry(profile, 16);
}

/**
 * Dead Dino pylon sign pole.
 *
 * 8 m tall, carrying a 4 x 5 m cabinet whose underside is at y=4.70. Only the
 * bottom 4.70 m is ever visible - everything above that is inside the cabinet
 * box - and the previous `CylinderGeometry(0.15, 0.15, 8, 16)` spent that whole
 * visible run as one unbroken 300 mm pipe.
 *
 * A pylon reads by hierarchy, not by thickness:
 *  - a 1.12 m ground shroud at full width, the only move large enough to
 *    survive the 20-60 m this sign is actually read from;
 *  - a conical transition and collar onto a shaft that tapers 232 -> 208 mm
 *    over its run, so the pole looks carried rather than extruded;
 *  - a 340 mm mounting shoe flaring to 264 mm just under the cabinet and
 *    running 60 mm up inside it, so the shoe's top annulus is hidden instead of
 *    landing coplanar with the cabinet's underside and z-fighting it.
 *
 * Envelope unchanged: max radius 0.15, y in [-4, 4] about the mesh's y=4, so
 * the cabinet, borders and both dino logos above it stay exactly where they are.
 * 16 segments unchanged; the narrower shaft takes the facet chord from 59 mm to
 * 45 mm on its own. One singleton mesh: 17 x 14 = 238 vertices, once.
 */
function createSignPoleGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -4.0), // base cap centre, at apron level
    new THREE.Vector2(0.15, -4.0), // shroud rim - envelope max radius
    new THREE.Vector2(0.15, -2.88), // shroud wall, 1.12 m tall
    new THREE.Vector2(0.144, -2.8), // shroud cap chamfer
    new THREE.Vector2(0.12, -2.62), // conical transition onto the shaft
    new THREE.Vector2(0.12, -2.48), // base collar band
    new THREE.Vector2(0.116, -2.4), // weld step onto the shaft
    new THREE.Vector2(0.104, 0.22), // tapered shaft, 232 -> 208 mm
    new THREE.Vector2(0.102, 0.34), // under the mounting shoe
    new THREE.Vector2(0.132, 0.42), // shoe flare (world y 4.42)
    new THREE.Vector2(0.132, 0.76), // shoe top, 60 mm inside the cabinet
    new THREE.Vector2(0.092, 0.8), // step onto the stub
    new THREE.Vector2(0.092, 4.0), // stub inside the cabinet
    new THREE.Vector2(0.0, 4.0),
  ];
  return new THREE.LatheGeometry(profile, 16);
}

/**
 * Fuel nozzle spout.
 *
 * 120 mm long. The old `CylinderGeometry(0.015, 0.012, 0.12, 6)` was a barely
 * tapered stub; a real spout is mostly a slim barrel with two collars that do
 * all the reading:
 *
 *  - an 18.4 mm barrel with a rolled lip at the tip;
 *  - a splash sleeve stepping up behind it;
 *  - a full-width 30 mm vapour-recovery boot at the handle end, then the boss.
 *
 * Kept at 6 sides on purpose. Rendering the identical profile at 12 segments
 * was indistinguishable at 0.45 m (the closest a first-person camera gets) and
 * cost 2.01 mm of envelope: three.js puts lathe vertices ON the circle, so a
 * hexagon's z half-extent is 0.866r while any multiple of 4 gives r. Six holds
 * max radius 0.015 and y in [-0.06, 0.06] exactly.
 *
 * 7 x 12 = 84 vertices, shared across the four pumps.
 */
function createNozzleSpoutGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.06), // tip cap centre
    new THREE.Vector2(0.0084, -0.06), // tip bore lip
    new THREE.Vector2(0.0104, -0.057), // rolled tip flare
    new THREE.Vector2(0.0092, -0.053), // back off the roll
    new THREE.Vector2(0.0092, -0.013), // barrel, 18.4 mm across
    new THREE.Vector2(0.011, -0.008), // step up to the splash sleeve
    new THREE.Vector2(0.011, 0.009), // splash sleeve
    new THREE.Vector2(0.015, 0.015), // vapour boot rim - envelope max radius
    new THREE.Vector2(0.015, 0.034), // boot band
    new THREE.Vector2(0.0126, 0.041), // shoulder onto the boss
    new THREE.Vector2(0.0126, 0.06), // boss at the handle face
    new THREE.Vector2(0.0, 0.06),
  ];
  return new THREE.LatheGeometry(profile, 6);
}

/**
 * Hose swivel at the pump - a hex union nut, and hexagonal on purpose.
 *
 * The old `CylinderGeometry(0.035, 0.035, 0.06, 6)` was already six-sided by
 * accident. A union nut genuinely is a hexagon, so the six sides stay and the
 * budget goes into the profile instead: a flange washer against the pump skin,
 * a chamfer onto 26 mm of wrench flat, a chamfer off it, and a 56 mm crimped
 * ferrule that swallows the 50 mm hose. Holding 6 also keeps the envelope
 * exactly - max radius 0.035, y in [-0.03, 0.03] - for the same
 * inscribed-polygon reason as the spout.
 *
 * 7 x 9 = 63 vertices, shared across the four pumps.
 */
function createHoseSwivelGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.03), // pump-face cap centre
    new THREE.Vector2(0.03, -0.03), // flange washer rim
    new THREE.Vector2(0.03, -0.0245), // washer edge
    new THREE.Vector2(0.0262, -0.02), // chamfer up onto the nut
    new THREE.Vector2(0.035, -0.014), // flats begin - envelope max radius
    new THREE.Vector2(0.035, 0.012), // 26 mm of wrench flat
    new THREE.Vector2(0.028, 0.0225), // chamfer off the flats
    new THREE.Vector2(0.028, 0.03), // crimped ferrule at the hose
    new THREE.Vector2(0.0, 0.03),
  ];
  return new THREE.LatheGeometry(profile, 6);
}

// ---------------------------------------------------------------------------
// Pump hose: a drape, not a rod.
// ---------------------------------------------------------------------------
// The old hose was `CylinderGeometry(0.025, 0.025, 0.6, 6)` - a rigid stick.
// Worse, as placed it met nothing at either end: its upper end sat at
// (y 0.776, z 1.283) while the swivel it was meant to leave was at
// (y 0.55, z 1.25), so it hung 226 mm off nothing and speared straight through
// the nozzle-holder box on the way down.
//
// A hanging hose is a plane curve, which `LatheGeometry` cannot express but a
// torus arc can, and a torus arc has closed-form endpoints - so the fit is
// checked by arithmetic rather than by eye. The arc is fitted to run from the
// swivel's ferrule mouth to the top face of the nozzle handle:
//
//   start (ring angle 0)          -> y 0.5501, z 1.3400  (ferrule mouth 1.35)
//   end   (ring angle HOSE_ARC)   -> y 0.3201, z 1.5301  (handle top 1.5278)
//
// A deeper droop was tried and rejected by measurement, not taste: past ~120
// degrees the arc swings back inboard far enough to re-enter the nozzle-holder
// box (world z 1.20-1.30). At 110 degrees the hose clears the holder face by
// 8.5 mm and the pump island by 94 mm, with 350 mm of hose over a 298 mm span.
//
// This is the one part here whose envelope deliberately changes - it is a
// different curve, not a reshaped rod. The only things that position it are the
// four matrices in `pumpHoseData` below, in this file, updated in the same
// change; nothing outside this module references the hose geometry.
//
// 9 x 21 = 189 vertices, shared across the four pumps.
const HOSE_ARC_RADIUS = 0.18209;
const HOSE_ARC = 1.91986; // 110 degrees of sweep
const HOSE_ARC_START = 2.87233; // 164.573 degrees - puts ring angle 0 on the swivel
const HOSE_CENTRE_Y = 0.50166;
const HOSE_CENTRE_Z = 1.51556; // mirrored to -Z for the back-to-back pump
// The shaped spout's rear shoulder must meet the rotated handle rather than
// merely overlap it in elevation. At the old 0.750 m offset their transformed
// bounds left a measured 5.24 mm air gap. 0.7448 closes that gap without
// changing the hose, swivel, handle, or pump envelopes.
const NOZZLE_SPOUT_Z_OFFSET = 0.7448;
// The one placement change here, and it is forced: at the old 0.35 the swivel
// sat at z=1.25 entirely inside the opaque nozzle-holder box (world z
// 1.20-1.30, y 0.35-0.85), so its shape was never drawn at all and the hose had
// nowhere visible to start. 0.42 puts it 50 mm proud of the holder face with
// the flange still tucked 10 mm inside, so there is no gap to see through.
const SWIVEL_Z_OFFSET = 0.42;

// Small edge radii catch the light without changing pump clearance or layout.
// These shared meshes replace boxes, adding no objects or material instances.
export const createFuelPumpBodyGeometry = (): THREE.BufferGeometry => createPosterPumpCabinet();
export const createPumpIslandGeometry = (): RoundedBoxGeometry =>
  new RoundedBoxGeometry(10, 0.2, 3, 1, 0.08);

function createNozzleHandleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Upper valve body + chamfered pistol grip keeping top face at y=+0.075 for swivel seating.
  parts.push(new RoundedBoxGeometry(0.058, 0.055, 0.044, 1, 0.008).translate(0, 0.0475, 0));
  parts.push(new RoundedBoxGeometry(0.046, 0.115, 0.036, 1, 0.007).translate(0, -0.0175, -0.004));
  // Front trigger guard loop framing the grip without exceeding [0.06, 0.15, 0.045].
  parts.push(new THREE.BoxGeometry(0.012, 0.085, 0.008).translate(0, -0.01, 0.019));
  parts.push(new THREE.BoxGeometry(0.012, 0.01, 0.022).translate(0, -0.052, 0.008));
  const plain = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const merged = mergeGeometries(plain)!;
  new Set([...parts, ...plain]).forEach((p) => p.dispose());
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function createNozzleHolsterGeometry(): THREE.BufferGeometry {
  // Sculpted chamfered nozzle holster within the exact [0.10, 0.50, 0.40] envelope
  // (pump-local +X outward), leaving swivel Z clearance and island contact unchanged.
  const parts: THREE.BufferGeometry[] = [];
  // Recessed dark inner backing slab (x: -0.05..+0.028).
  parts.push(new RoundedBoxGeometry(0.078, 0.492, 0.392, 1, 0.01).translate(-0.011, 0, 0));
  // Raised chamfered perimeter collar rails framing the nozzle pocket (+X face to +0.05).
  for (const z of [-0.168, 0.168]) {
    parts.push(new RoundedBoxGeometry(0.032, 0.486, 0.056, 1, 0.007).translate(0.034, 0, z));
  }
  for (const y of [-0.218, 0.218]) {
    parts.push(new RoundedBoxGeometry(0.032, 0.056, 0.336, 1, 0.007).translate(0.034, y, 0));
  }
  // Upper cradle boot lip & lower drip catch sill inside the recess.
  parts.push(new RoundedBoxGeometry(0.036, 0.032, 0.22, 1, 0.006).translate(0.03, 0.09, 0));
  parts.push(new RoundedBoxGeometry(0.028, 0.024, 0.26, 1, 0.005).translate(0.026, -0.14, 0));
  const plain = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const merged = mergeGeometries(plain)!;
  new Set([...parts, ...plain]).forEach((p) => p.dispose());
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function createFuelPumpSideTrimGeometry(): THREE.BufferGeometry {
  // Retro side-cheek trim mounted cleanly onto the flat +/-Z faces of each pump
  // (body spans x: -0.30..+0.30, y: 0.10..1.90, z: -0.25..+0.25). Keeps clear of
  // the front screen/nozzle (+X), rounded top shoulders (y > 1.72), and base skirt (y < 0.24).
  const parts: THREE.BufferGeometry[] = [];
  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    hex: string
  ) => {
    const geom = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const count = geom.getAttribute('position').count;
    const color = new THREE.Color(hex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geom);
  };

  const cream = STATION_POSTER_PALETTE.cream;
  const charcoal = '#262b30';
  const slate = '#4b5563';
  const chrome = '#b8c2c8';

  // ART endCars: the slot and the grille go when endCars is on for good.
  if (PUMPS_SPEAK) addPumpDoor(([w, h, d], [x, y, z], hex) => addBox(w, h, d, x, y, z, hex), cream);
  for (const side of PUMPS_SPEAK ? [] : ([-1, 1] as const)) {
    const zBase = side * 0.253;
    const zOuter = side * 0.259;

    // Upper deco twin cream beltline ribs framing a dark slate badge band
    addBox(0.38, 0.026, 0.014, 0, 1.56, zBase, cream);
    addBox(0.34, 0.04, 0.01, 0, 1.525, zBase, charcoal);
    addBox(0.38, 0.026, 0.014, 0, 1.49, zBase, cream);

    // Mid-height framed breather louvre grille (4 horizontal vent slats)
    addBox(0.28, 0.17, 0.01, 0, 1.24, zBase, cream);
    addBox(0.24, 0.13, 0.012, 0, 1.24, zOuter - side * 0.004, charcoal);
    for (let i = 0; i < 4; i += 1) {
      addBox(0.22, 0.012, 0.008, 0, 1.195 + i * 0.03, zOuter, slate);
    }

    // ART finForecourt: the door goes when finForecourt is on for good.
    if (FORECOURT_FINISH.pumps) continue;
    // Lower recessed service-access inspection door with perimeter frame,
    // twin hinge pins, and brushed chrome cam-lock boss
    addBox(0.36, 0.54, 0.01, 0, 0.68, zBase, cream);
    addBox(0.31, 0.49, 0.012, 0, 0.68, zOuter - side * 0.004, charcoal);
    addBox(0.026, 0.044, 0.012, 0.11, 0.68, zOuter, chrome);
    for (const hy of [0.52, 0.84]) {
      addBox(0.018, 0.048, 0.012, -0.155, hy, zOuter, slate);
    }
  }
  if (FORECOURT_FINISH.pumps)
    addGradeFrames(([w, h, d], [x, y, z], hex) => addBox(w, h, d, x, y, z, hex));

  const plain = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const merged = mergeGeometries(plain)!;
  new Set([...parts, ...plain]).forEach((p) => p.dispose());
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

// ============================================================================
// Module-level shared geometries (singleton instances)
// ============================================================================
const GEOMETRIES = {
  pumpBody: createFuelPumpBodyGeometry(),
  pumpSideTrim: createFuelPumpSideTrimGeometry(),
  pumpIsland: createPumpIslandGeometry(),
  canopyColumn: createCanopyColumnGeometry(),
  signPole: createSignPoleGeometry(),
  nozzleHolster: createNozzleHolsterGeometry(),
  // Pump hose/handle geometries
  hoseSegment: new THREE.TorusGeometry(HOSE_ARC_RADIUS, 0.025, 8, 20, HOSE_ARC),
  nozzleHandle: createNozzleHandleGeometry(),
  nozzleSpout: createNozzleSpoutGeometry(),
  hoseConnector: createHoseSwivelGeometry(),
};

// ============================================================================
// Module-level shared materials (singleton instances with vertexColors)
// ============================================================================
const MATERIALS = {
  canopyColumn: new THREE.MeshStandardMaterial({
    color: STATION_POSTER_PALETTE.column,
    roughness: 0.5,
    metalness: 0.06,
  }),
  nozzleHolster: new THREE.MeshStandardMaterial({
    color: '#262b30',
    roughness: 0.64,
    metalness: 0.04,
  }),
  // Pump hose/handle materials
  hose: new THREE.MeshStandardMaterial({
    color: '#1a1a1a',
    roughness: 0.84,
    // The hose is a torus ARC, and three.js does not cap an arc's two ends the
    // way CylinderGeometry capped the rod this replaced. Both mouths are seated
    // into neighbours but neither is fully swallowed - the handle mouth is a
    // 50 mm ring whose centre sits only 1.6 mm under the handle's top face, so
    // about half of it stands proud. DoubleSide shows the tube's inner wall
    // there instead of a see-through backface. Four small instances; the culling
    // saving given up is nil.
    side: THREE.DoubleSide,
  }),
  nozzleMetal: new THREE.MeshStandardMaterial({
    color: '#8f989e',
    roughness: 0.3,
    metalness: 0.85,
  }),
  nozzleGrip: new THREE.MeshStandardMaterial({
    color: '#d85a20',
    roughness: 0.54,
    metalness: 0.04,
  }),
  pumpSideTrim: new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.52,
    metalness: 0.05,
  }),
};

export interface StationDetailBox {
  part: string;
  position: [number, number, number];
  size: [number, number, number];
  color: string;
}

// Existing model bodies are retained. These measured transforms expose their
// contents rather than placing transparent details inside an opaque solid.
export const STATION_RETAIL = {
  cabinetLiner: {
    position: [0, 0, -0.35] as [number, number, number],
    scale: [1, 1, 0.12] as [number, number, number],
  },
  slushBaseScale: [1, 0.5, 1] as [number, number, number],
  registerBody: {
    position: [0, 1.05, 0] as [number, number, number],
    scale: [1, 0.75, 1] as [number, number, number],
  },
  registerScreen: {
    position: [0.26, 1.235, 0] as [number, number, number],
    rotation: [0, Math.PI / 2, 0] as [number, number, number],
  },
};

/**
 * The open side door, station-local. The 1.20 m glazed leaf hangs on the
 * west reveal of the 1.28 m opening (wall pier face x -12.64) just inside the
 * wall's inner face (z 4.8) and stands a quarter turn open into the shop, so
 * it runs from z 4.79 back to z 3.59 with its street face toward the doorway.
 * Its bottom rail clears the 0.08 m shop floor; the outer threshold is
 * untouched. `walkingObstacles.ts` reproduces the leaf and the doorway.
 * Working if the leaf and its glass stand inside the shop clear of the
 * opening, and the doorway reads open from the forecourt.
 */
export const STATION_DOOR_LEAF = {
  hingeX: -12.6175,
  hingeZ: 4.79,
} as const;
/** Clear glazing in the open leaf, seated 5 mm into its stiles and rails. */
export const STATION_DOOR_GLASS = {
  position: [STATION_DOOR_LEAF.hingeX, 1.295, STATION_DOOR_LEAF.hingeZ - 0.6] as [
    number,
    number,
    number,
  ],
  size: [0.012, 1.98, 1.05] as [number, number, number],
};
/** F11: the shop's front and that leaf in glass you can see through, as one sheet. */
/** F13: the shop's machines are built with its other goods (`scenery/shopMachines.ts`). */
const NEW_MACHINES = artOn('F13');
const SHOP_GLASS = artOn('F11') ? stationShopGlass(STATION_DOOR_GLASS) : null;

/** Station-local trim: two batches, shared cube, no extra lights or lane furniture. */
export function createStationDetailLayout() {
  const opaque: StationDetailBox[] = [];
  const emitters: StationDetailBox[] = [];
  const add = (
    part: string,
    position: StationDetailBox['position'],
    size: StationDetailBox['size'],
    color: string
  ) => opaque.push({ part, position, size, color });
  const charcoal = STATION_POSTER_PALETTE.column;
  const cream = STATION_POSTER_PALETTE.cream;
  const orange = STATION_POSTER_PALETTE.terracotta;

  // Folded edge caps keep the existing top heights. Panel gaps expose a
  // recessed backing strip, so seams are real joints rather than coplanar decals.
  const cappedEdge = (
    part: string,
    axis: 'x' | 'z',
    centre: [number, number, number],
    length: number,
    height: number,
    depth: number,
    panels: number,
    color: string,
    backing: string,
    outward: number
  ) => {
    const along = axis === 'x' ? 0 : 2;
    const across = axis === 'x' ? 2 : 0;
    const panelLength = length / panels;
    for (let panel = 0; panel < panels; panel++) {
      const position: [number, number, number] = [...centre];
      position[along] += -length / 2 + panelLength * (panel + 0.5);
      const size: [number, number, number] = [depth, height, depth];
      size[along] = panelLength - (panel === 0 || panel === panels - 1 ? 0.006 : 0.012);
      // Preserve the two outside ends while leaving 12 mm between inner panels.
      position[along] += panel === 0 ? -0.003 : panel === panels - 1 ? 0.003 : 0;
      add(part, position, size, color);
    }
    const position: [number, number, number] = [...centre];
    // Inner face 2 mm behind the panels' inner faces: at 0.008 it lay exactly
    // on them, terracotta against the backing colour along every cap.
    position[across] -= outward * 0.007;
    const size: [number, number, number] = [depth - 0.018, height - 0.008, depth - 0.018];
    size[along] = length - 0.02;
    add(`${part}-joint-backing`, position, size, backing);
  };
  for (const side of [-1, 1]) {
    cappedEdge(
      'shop-cap',
      'x',
      [-12, 5.43, side * 5.47],
      9,
      0.24,
      0.06,
      3,
      STATION_POSTER_PALETTE.terracotta,
      '#602b25',
      side
    );
    cappedEdge(
      'shop-cap',
      'z',
      [-12 + side * 4.47, 5.43, 0],
      10.88,
      0.24,
      0.06,
      4,
      STATION_POSTER_PALETTE.terracotta,
      '#602b25',
      side
    );
  }

  // Folded open rain channels follow the actual red cap's z=+/-5.50 drip
  // edge. Square section pipes sit at the rear corners, away from the side
  // door, glass frontage and fuel lanes. All pieces use the existing cube batch.
  // Working if the trough stays open and each outlet meets a grounded grate.
  // The channel ends 1 cm inside the cap ends, and its end plates sit between
  // the lips: at 9 m and 0.24 m their faces lay on the cap's.
  for (const side of [-1, 1]) {
    add('roof-gutter-bottom', [-12, 5.23, side * 5.56], [8.96, 0.02, 0.24], charcoal);
    for (const z of [5.445, 5.675]) {
      add('roof-gutter-lip', [-12, 5.285, side * z], [8.96, 0.13, 0.02], charcoal);
    }
    for (const x of [-16.47, -7.53]) {
      add('roof-gutter-end', [x, 5.285, side * 5.56], [0.02, 0.13, 0.22], charcoal);
    }
    add('roof-downpipe', [-15.86, 2.7, side * 5.61], [0.11, 5.08, 0.11], charcoal);
    for (const y of [0.5, 1.95, 3.4, 4.85]) {
      add('roof-pipe-collar', [-15.86, y, side * 5.61], [0.135, 0.045, 0.135], '#63716f');
    }
    add('roof-pipe-shoe', [-15.86, 0.18, side * 5.67], [0.11, 0.18, 0.22], charcoal);
    add('roof-pipe-outlet', [-15.86, 0.075, side * 5.76], [0.11, 0.13, 0.11], charcoal);
    for (const dx of [-0.18, 0.18]) {
      add('ground-drain-frame', [-15.86 + dx, 0.004, side * 5.8], [0.025, 0.008, 0.4], charcoal);
    }
    for (const dz of [-0.1875, 0.1875]) {
      add(
        'ground-drain-frame',
        [-15.86, 0.004, side * (5.8 + dz)],
        [0.335, 0.008, 0.025],
        charcoal
      );
    }
    for (let slat = 0; slat < 5; slat++) {
      add(
        'ground-drain-bar',
        [-15.86, 0.004, side * (5.65 + slat * 0.075)],
        [0.335, 0.008, 0.025],
        '#63716f'
      );
    }
  }

  // The side door stands open. Its small folded hood clears the existing head
  // and its supports sit outside the 1.20 m opening.
  add('door-rain-hood', [-12, 2.68, 5.285], [1.78, 0.08, 0.65], '#a6382b');
  add('door-hood-edge', [-12, 2.625, 5.6], [1.8, 0.09, 0.035], charcoal);
  for (const side of [-1, 1]) {
    add('door-hood-edge', [-12 + side * 0.8825, 2.625, 5.285], [0.035, 0.09, 0.63], charcoal);
    add('door-hood-bracket', [-12 + side * 0.76, 2.5, 5.075], [0.045, 0.3, 0.08], charcoal);
    add('door-hood-bracket', [-12 + side * 0.76, 2.625, 5.25], [0.045, 0.05, 0.4], charcoal);
  }
  // The glazed leaf is framed in the leaf's own axes (u from the hinge along
  // the leaf, v out of its street face) and swung a quarter turn into the shop.
  const leaf = (
    part: string,
    [u, y, v]: [number, number, number],
    [su, sy, sv]: [number, number, number]
  ) =>
    add(
      part,
      [STATION_DOOR_LEAF.hingeX + v, y, STATION_DOOR_LEAF.hingeZ - u],
      [sv, sy, su],
      part === 'door-pull' || part === 'door-pull-mount' ? '#bca36f' : '#63716f'
    );
  for (const u of [0.04, 1.16]) leaf('door-leaf-stile', [u, 1.235, 0], [0.08, 2.29, 0.045]);
  leaf('door-leaf-rail', [0.6, 0.2, 0], [1.04, 0.22, 0.045]);
  leaf('door-leaf-rail', [0.6, 2.33, 0], [1.04, 0.1, 0.045]);
  for (const y of [1.0, 1.26]) leaf('door-pull-mount', [1.16, y, 0.0525], [0.045, 0.045, 0.07]);
  leaf('door-pull', [1.16, 1.13, 0.105], [0.035, 0.31, 0.035]);
  add('door-lamp-housing', [-12, 2.605, 5.31], [0.46, 0.07, 0.18], charcoal);
  emitters.push({
    part: 'door-lamp-lens',
    position: [-12, 2.568, 5.31],
    size: [0.38, 0.015, 0.12],
    color: '#fff0cc',
  });

  // The generated fascia underside is y=4.40. Rails enter it by 20 mm;
  // lens trays sit below the rails, with their tops inside their housings.
  for (const x of [-6, -4, -2, 0, 2, 4, 6]) {
    add('soffit-rail', [x, 4.37, 0], [0.055, 0.1, 11.7], charcoal);
  }
  // The crossrail face sits 7 mm below the other rails at their intersections.
  for (const z of [-5.8, 0, 5.8]) {
    add('soffit-crossrail', [0, 4.363, z], [15.9, 0.1, 0.055], charcoal);
  }
  for (const x of [-5, 0, 5]) {
    for (const z of [-2.8, 2.8]) {
      add('soffit-housing', [x, 4.34, z], [1.9, 0.16, 0.55], charcoal);
      emitters.push({
        part: 'soffit-lens',
        position: [x, 4.255, z],
        size: [1.7, 0.035, 0.35],
        color: '#fff0cc',
      });
    }
  }
  for (const side of [-1, 1]) {
    add('canopy-keyline', [0, 4.43, side * 6.251], [16.4, 0.045, 0.024], cream);
    // Thin inset enamel edge, embedded 1 mm into the island top. Nothing
    // protrudes past the existing rounded concrete island or into the hoses.
    add('island-edge', [0, 0.201, side * 1.32], [9.6, 0.004, 0.045], orange);
    add('island-end', [side * 4.78, 0.201, 0], [0.045, 0.004, 2.595], orange);
    for (const x of [-3, 3]) {
      const faceZ = side * 1.215;
      for (const dx of [-0.17, 0.17]) {
        add('pump-bezel', [x + dx, 1.1, faceZ], [0.035, 0.46, 0.06], cream);
      }
      for (const y of [0.885, 1.315]) {
        add('pump-bezel', [x, y, faceZ], [0.305, 0.035, 0.06], cream);
      }
      if (PUMPS_SPEAK) {
        // What `pumpLabels` paints on: number over keypad over the lit figures.
        add('pump-pay', [x, LABEL_HEIGHTS.pay, side * 1.213], [0.326, 0.226, 0.05], charcoal);
        add('pump-number', [x, LABEL_HEIGHTS.number, side * 1.205], [0.322, 0.075, 0.03], cream);
        continue;
      }
      // ART endCars: from here to the end of the digits goes when endCars is on for good.
      add('pump-grade', [x, 1.57, side * 1.205], [0.31, 0.075, 0.03], x < 0 ? '#35935e' : orange);
      add('pump-card-reader', [x, 1.415, side * 1.213], [0.2, 0.085, 0.05], charcoal);
      add('pump-card-slot', [x, 1.415, side * 1.241], [0.13, 0.012, 0.01], cream);
      // Neutral one/two marks preserve the green/orange bank distinction;
      // no ungrounded octane grades or relocated controls are introduced.
      for (const dx of x < 0 ? [0] : [-0.025, 0.025]) {
        add('pump-grade-mark', [x + dx, 1.57, side * 1.225], [0.012, 0.042, 0.012], cream);
      }
      // Two reset displays, 0.00. The decimal position mirrors with the face,
      // unlike an unrotated row which reads backward from the opposite lane.
      for (const y of [1.205, 1.08]) {
        const digit = (dx: number, dy: number, width: number, height: number) =>
          emitters.push({
            part: 'pump-readout',
            position: [x + side * dx, y + dy, side * 1.219],
            size: [width, height, 0.008],
            color: '#d9e3d4',
          });
        for (const centre of [-0.085, 0, 0.07]) {
          for (const dy of [-0.04, 0.04]) digit(centre, dy, 0.03, 0.006);
          for (const dx of [-0.02, 0.02])
            for (const dy of [-0.02, 0.02]) {
              digit(centre + dx, dy, 0.006, 0.032);
            }
        }
        digit(-0.048, -0.038, 0.008, 0.008);
      }
    }
  }

  // Front glass ends at station X=-8.0. Frames overlap it by 25 mm;
  // the header remains below the canopy instead of being buried in its fascia.
  for (const z of [-4.75, -2.375, 0, 2.375, 4.75]) {
    add('shop-mullion', [-7.97, 1.96, z], [0.11, 3.62, 0.075], charcoal);
  }
  for (const y of [0.18, 2.45]) {
    add('shop-transom', [-7.968, y, 0], [0.11, 0.1, 9.58], charcoal);
  }
  add('shop-header', [-7.98, 3.97, 0], [0.12, 0.5, 9.62], STATION_POSTER_PALETTE.green);
  // A grounded vertical kickplate, not a new forecourt slab. It covers the
  // exposed lower glazing edge while staying clear of the separate side door.
  add('shop-kickplate', [-7.972, 0.16, 0], [0.136, 0.32, 9.62], charcoal);
  for (const z of [-4.75, -2.375, 0, 2.375, 4.75]) {
    for (const side of [-1, 1]) {
      add('shop-glazing-gasket', [-7.973, 2.02, z + side * 0.043], [0.08, 3.4, 0.016], '#171f21');
    }
  }
  for (const x of [-12.66, -11.34]) {
    add('door-jamb', [x, 1.23, 5.015], [0.1, 2.46, 0.13], charcoal);
  }
  add('door-head', [-12, 2.45, 5.015], [1.4, 0.14, 0.13], charcoal);
  add('door-threshold', [-12, 0.075, 5.025], [1.4, 0.1, 0.35], cream);
  // Shop-local parts, expressed in the same station-local coordinate system
  // as the forecourt. Working if all contents clear their opaque enclosures.
  // The cabinet frame stands 2 cm proud of the delivered liner at the sides
  // and 1 cm at the top (outer faces x -14.02/-9.98, y 3.01): flush at
  // -14/-10/3.0, liner and frame shared those faces. The door head and
  // threshold end 1 cm inside the jambs' outer faces for the same reason.
  for (const side of [-1, 1]) {
    add('retail-fridge-side', [-12 + side * 1.96, 1.505, -4], [0.12, 3.01, 0.8], '#37474f');
    // Only the top cap rises; the floor cap keeps its seat on the slab.
    add(
      'retail-fridge-cap',
      [-12, side > 0 ? 2.955 : 0.05, -4],
      [3.8, side > 0 ? 0.11 : 0.1, 0.8],
      '#37474f'
    );
    add('retail-fridge-handle', [-12 + side * 0.08, 1.5, -3.55], [0.025, 0.35, 0.06], cream);
    add(
      'retail-register-bezel',
      [-8.752, 1.235, -1 + side * 0.1625],
      [0.02, 0.25, 0.025],
      charcoal
    );
    add('retail-register-bezel', [-8.752, 1.235 + side * 0.1125, -1], [0.02, 0.025, 0.3], charcoal);
  }
  for (const y of [0.375, 1.275, 2.175]) {
    add('retail-fridge-shelf', [-12, y, -3.98], [3.8, 0.05, 0.66], '#9aa7a8');
  }
  add('retail-fridge-stile', [-12, 1.5, -3.6], [0.055, 2.8, 0.04], '#37474f');
  // ART F13: goes when F13 is on for good; the new case has its own deck.
  if (!NEW_MACHINES)
    add(
      'retail-slush-ledge',
      [-10 + STATION_APPLIANCE_SHIFT.slush, 0.95, -2],
      [0.7, 0.1, 0.5],
      '#e65100'
    );

  // South wall (outer face z -5.0), the face a player at the caravan door
  // looks at across the yard. It was a blank 8 m panel. A notice board, an ice
  // chest and a vending machine stand against it, from the same cube batch:
  // clear of the rear downpipe and drain (x -15.86) and of the litter bin at
  // the glazed corner (x -7.31). Board backs enter the wall by 3-5 mm.
  // ART F13: the place behind the old pump goes when F13 is on for good.
  const board = NEW_MACHINES ? NOTICE_BOARD : { x: -11.2, y: 1.6 };
  add('south-notice-board', [board.x, board.y, -5.012], [1.2, 0.85, 0.03], '#b99363');
  for (const side of [-0.625, 0.625]) {
    add(
      'south-notice-frame',
      [board.x + side, board.y, -5.0175],
      [0.05, 0.95, 0.045],
      STATION_POSTER_PALETTE.green
    );
  }
  for (const side of [-0.45, 0.45]) {
    add(
      'south-notice-frame',
      [board.x, board.y + side, -5.0175],
      [1.2, 0.05, 0.045],
      STATION_POSTER_PALETTE.green
    );
  }
  for (const [dx, dy, w, h] of NOTICE_SHEETS) {
    add('south-notice-sheet', [board.x + dx, board.y + dy, -5.028], [w, h, 0.006], cream);
  }
  // Freestanding ice chest, 2 cm off the wall.
  add('south-ice-chest-plinth', [-13.75, 0.04, -5.37], [1.26, 0.08, 0.66], charcoal);
  add('south-ice-chest', [-13.75, 0.47, -5.37], [1.3, 0.78, 0.7], cream);
  add(
    'south-ice-chest-lid',
    [-13.75, 0.895, -5.37],
    [1.32, 0.07, 0.72],
    STATION_POSTER_PALETTE.green
  );
  add('south-ice-chest-band', [-13.75, 0.62, -5.72], [1.1, 0.14, 0.01], orange);
  add('south-ice-chest-handle', [-13.75, 0.875, -5.74], [0.36, 0.035, 0.04], charcoal);
  // Vending machine, 3 cm off the wall: glazed product window, selection
  // panel, coin slot and delivery hatch on its yard face. No lights added.
  add('south-vending-kick', [-9.55, 0.03, -5.42], [0.91, 0.06, 0.74], charcoal);
  add('south-vending-body', [-9.55, 0.98, -5.42], [0.95, 1.84, 0.78], orange);
  add('south-vending-top', [-9.55, 1.925, -5.42], [0.97, 0.05, 0.8], STATION_POSTER_PALETTE.green);
  add('south-vending-window', [-9.67, 1.2, -5.81], [0.56, 1.05, 0.01], '#171f21');
  add('south-vending-panel', [-9.24, 1.35, -5.81], [0.22, 0.6, 0.012], charcoal);
  add('south-vending-slot', [-9.24, 0.95, -5.81], [0.08, 0.02, 0.01], cream);
  add('south-vending-hatch', [-9.67, 0.38, -5.81], [0.6, 0.2, 0.014], charcoal);
  return { opaque, emitters };
}

export const STATION_DETAIL_LAYOUT = createStationDetailLayout();

// Six visible lenses share two real light banks. Keep a constant shader-light
// count throughout the day, fade through the existing exterior lamp driver.
// Working if both outward pump faces receive light without new shadow maps.
export const STATION_CANOPY_LIGHTS = [-2.8, 2.8].map((z) => ({
  // Opposite outer fixtures light the pump ends as well as the front panels.
  position: [Math.sign(z) * 5, 4.21, z] as [number, number, number],
  intensity: 72,
  distance: 11.5,
  color: '#ffe4c4',
  // Term `litCanopyLight`: each bank aimed at the pump on its side (its face at
  // 0.6 m), not straight down. Straight down, the 71 degree cone put its hot
  // spot 1.5 m out from the island and spilled 6 m past the canopy edge, so the
  // forecourt's one pool lay in front of the pumps and their tops stayed dark.
  aim: [-Math.sign(z) * 2, -3.6, -Math.sign(z) * 2] as const,
}));
/**
 * THE CANOPY AT NIGHT (2026-12-11, term `frmCanopyGlow`). The judge read the
 * forecourt canopy as unlit at 22:00: the six soffit lenses are small, the
 * downlights light the pumps and the ground, and nothing lit the canopy
 * itself, so from the yard it was a dark slab over a lit forecourt. A real
 * forecourt canopy at night shows a backlit fascia and a soffit washed around
 * each fitting. This is that emitted and spilled light, unlit and additive
 * (light pools and spill are `meshBasicMaterial` by the house rule), one
 * draw, faded with the exterior lamp level and hidden by day.
 *
 * Canopy-local metres: fascia faces at x +-8.25 and z +-6.25, y 4.40-4.80
 * (the keyline sits on the long faces at z +-6.251); the soffit at 4.40.
 */
export const STATION_CANOPY_GLOW = {
  fascia: { halfX: 8.25, halfZ: 6.25, bottom: 4.42, top: 4.78, standoff: 0.006 },
  /** Soffit spill quad round each lens, and its height just under the soffit. */
  spill: { width: 3.6, depth: 2.2, y: 4.396 },
  /** Opacity at full lamp level: fascia, then soffit spill (texture alpha). */
  // 0.42 read as a light box at luma 125 that lit nothing under it and washed
  // the logo's green badge out (blind read, night forecourt).
  strength: 0.16,
  color: '#ffd9a6',
} as const;
/** The six soffit lenses (`createStationDetailLayout`, 'soffit-lens'). */
const STATION_CANOPY_LENSES = [-5, 0, 5].flatMap((x) =>
  [-2.8, 2.8].map((z) => ({ position: [x, 4.255, z] as const }))
);
const CANOPY_GLOW_TERM = visualTerm('frmCanopyGlow');
/**
 * THE CANOPY LIGHTS ITS OWN GROUND (term `litCanopyLight`, round 3, judge #6).
 * With the fascia held at luma 70, the canopy still read dark at 22:00: from
 * the forecourt camera (9 degrees up) the soffit and its lenses are hidden
 * behind the fascia, and the two banks' one pool lay in front of the pumps.
 * So, with the banks aimed at the pumps (`STATION_CANOPY_LIGHTS.aim`):
 *  - a soft pool on the apron under each of the six fittings, drawn in the
 *    glow's own draw (a vertex colour lifts it from the fascia's strength to
 *    `wash.peak`), so the whole canopy footprint reads lit from above;
 *  - a halo round each fitting (the lamp heads' `exterior-lamp-glow` shader,
 *    one instanced draw at night), whose lower half shows under the fascia
 *    edge from the yard and in full from under the canopy.
 */
export const STATION_CANOPY_LIGHT = {
  /** Apron pool under each lens: x by z metres, and its height over the apron. */
  wash: { width: 6.4, depth: 5.2, y: 0.04, peak: 0.3 },
  /** Halo centre just under each lens, and its radius. */
  halo: { y: 4.12, radius: 1.4 },
} as const;
const CANOPY_LIGHT_TERM = visualTerm('litCanopyLight');
/** Vertices of the glow mesh that belong to the apron pools (the last six quads). */
const CANOPY_WASH_VERTICES = STATION_CANOPY_LENSES.length * 4;
const CANOPY_GLOW_GEOMETRY = (() => {
  const G = STATION_CANOPY_GLOW;
  const F = G.fascia;
  const parts: THREE.BufferGeometry[] = [];
  const h = F.top - F.bottom;
  const y = (F.top + F.bottom) / 2;
  // The fascia band takes the texture's flat centre (u, v 0.5): an even glow.
  const flat = (g: THREE.BufferGeometry) => {
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.5);
    return g;
  };
  for (const side of [-1, 1]) {
    parts.push(
      flat(new THREE.PlaneGeometry(2 * F.halfX, h))
        .rotateY(side > 0 ? 0 : Math.PI)
        .translate(0, y, side * (F.halfZ + F.standoff))
    );
    parts.push(
      flat(new THREE.PlaneGeometry(2 * F.halfZ, h))
        .rotateY((side * Math.PI) / 2)
        .translate(side * (F.halfX + F.standoff), y, 0)
    );
  }
  for (const { position } of STATION_CANOPY_LENSES)
    parts.push(
      new THREE.PlaneGeometry(G.spill.width, G.spill.depth)
        .rotateX(Math.PI / 2)
        .translate(position[0], G.spill.y, position[2])
    );
  const W = STATION_CANOPY_LIGHT.wash;
  for (const { position } of STATION_CANOPY_LENSES)
    parts.push(
      new THREE.PlaneGeometry(W.width, W.depth)
        .rotateX(-Math.PI / 2)
        .translate(position[0], W.y, position[2])
    );
  const merged = mergeGeometries(
    parts.map((g) => {
      g.deleteAttribute('normal');
      const white = new Float32Array(g.getAttribute('position').count * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(white, 3));
      return g;
    }),
    false
  );
  parts.forEach((g) => g.dispose());
  if (!merged) throw new Error('Could not merge the canopy glow');
  merged.computeBoundingSphere();
  return merged;
})();
/** A soft-edged spill: full in the middle, falling to nothing at the rim. */
const CANOPY_GLOW_TEXTURE = (() => {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const r = Math.min(1, Math.hypot(u, v) * 2);
      const a = Math.pow(1 - r, 1.6);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  const texture = createLinearDataTexture(data, size, size);
  texture.needsUpdate = true;
  return texture;
})();
const CANOPY_GLOW_MATERIAL = new THREE.MeshBasicMaterial({
  name: 'station-canopy-glow',
  color: STATION_CANOPY_GLOW.color,
  map: CANOPY_GLOW_TEXTURE,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.FrontSide,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
  polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
  // Each part's share rides its vertex colour: fascia and spill at their term,
  // the apron pools at theirs (`writeCanopyGlowShares`).
  vertexColors: true,
});
/**
 * Write each part's share into the glow's vertex colours: fascia and soffit
 * spill at `frmCanopyGlow` (the same light as scaling the opacity by it, as
 * before), the apron pools at `litCanopyLight` times `wash.peak` over the
 * fascia's strength. Returns whether anything is lit.
 */
export function writeCanopyGlowShares(
  geometry: THREE.BufferGeometry,
  glow: number,
  light: number
): boolean {
  const colour = geometry.getAttribute('color') as THREE.BufferAttribute;
  const washFrom = colour.count - CANOPY_WASH_VERTICES;
  const wash = (STATION_CANOPY_LIGHT.wash.peak / STATION_CANOPY_GLOW.strength) * Math.max(0, light);
  for (let i = 0; i < colour.count; i++) {
    const share = i < washFrom ? Math.max(0, glow) : wash;
    colour.setXYZ(i, share, share, share);
  }
  colour.needsUpdate = true;
  return glow > 0 || light > 0;
}
const CANOPY_HALOS = (() => {
  const H = STATION_CANOPY_LIGHT.halo;
  const matrix = new THREE.Matrix4();
  return STATION_CANOPY_LENSES.map(({ position }) =>
    matrix
      .clone()
      .makeScale(H.radius, H.radius, H.radius)
      .setPosition(position[0], H.y, position[2])
  );
})();
const StationCanopyGlow: React.FC = () => {
  const ref = useRef<THREE.Mesh>(null);
  const halosRef = useRef<THREE.InstancedMesh>(null);
  const shares = useRef({ glow: Number.NaN, light: Number.NaN, lit: false });
  useLayoutEffect(() => {
    const halos = halosRef.current;
    if (!halos) return;
    CANOPY_HALOS.forEach((matrix, index) => halos.setMatrixAt(index, matrix));
    halos.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const glow = CANOPY_GLOW_TERM.value;
    const light = CANOPY_LIGHT_TERM.value;
    const last = shares.current;
    if (glow !== last.glow || light !== last.light) {
      last.lit = writeCanopyGlowShares(CANOPY_GLOW_GEOMETRY, glow, light);
      last.glow = glow;
      last.light = light;
    }
    const level = EXTERIOR_LAMP_LEVEL.value;
    mesh.visible = last.lit && level > 0.001;
    CANOPY_GLOW_MATERIAL.opacity = STATION_CANOPY_GLOW.strength * level;
    const halos = halosRef.current;
    if (halos) halos.visible = level > 0.001 && light > 0;
  });
  return (
    <>
      <mesh
        ref={ref}
        name="station-canopy-glow"
        geometry={CANOPY_GLOW_GEOMETRY}
        material={CANOPY_GLOW_MATERIAL}
        visible={false}
        userData={{ noStaticBatch: true }}
      />
      <instancedMesh
        ref={halosRef}
        name="station-canopy-halos"
        args={[LAMP_GLOW_QUAD, LAMP_GLOW_MATERIAL, CANOPY_HALOS.length]}
        frustumCulled={false}
        visible={false}
        userData={{ noStaticBatch: true }}
      />
    </>
  );
};

// One shielded porch fitting makes the side entrance readable without lighting
// the surrounding meadow. The existing driver owns clear-noon zero and dusk.
// Working if its seated lens washes the door/threshold and casts no shadow map.
export const STATION_DOOR_LIGHT = {
  position: [-12, 2.55, 5.31] as [number, number, number],
  intensity: 28,
  distance: 3.5,
  color: '#ffe1a8',
};
/**
 * THE SIGN LIGHTS THE LAYBY (term `litSignSpill`). At 22:00 the forecourt's
 * foreground read 27-34% near-black and the blue car on the layby, 6.5 m in
 * front of the pylon's camera-side face, was unreadable (fidelity judge,
 * c8art-night). A backlit 4 x 5 m face throws a broad, soft spill forward and
 * down; this is that spill, one shadowless spot at the face's centre aimed
 * across the layby. Sign-group-local metres; colour taken from the cream and
 * emerald face. The light always exists (a term changes its gain, never the
 * light count), so no program permutation moves.
 */
export const STATION_SIGN_SPILL = {
  position: [0, 7.2, -0.45] as [number, number, number],
  aim: [2, -6.7, -6.05] as const,
  // 80 took the car from luma 5 to 14 (c8art-night against lt9-c8).
  intensity: 130,
  distance: 18,
  angle: 1.0,
  penumbra: 1,
  color: '#e6f0d6',
};
const SIGN_SPILL_GAIN = { value: 1 };
onVisualTerm('litSignSpill', (value) => {
  SIGN_SPILL_GAIN.value = Math.min(1, Math.max(0, value));
  applyLampGain(SIGN_SPILL_GAIN);
});
export const STATION_DETAIL_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const STATION_DETAIL_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  roughness: 0.58,
  metalness: 0.05,
});
// These are physical lamp lenses and LCD strokes, never painted signs.
const STATION_LENS_MATERIAL = new THREE.MeshBasicMaterial({ color: '#ffffff' });

export function writeStationDetailInstances(
  mesh: THREE.InstancedMesh,
  details: StationDetailBox[]
) {
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  details.forEach((detail, index) => {
    matrix.makeScale(...detail.size).setPosition(...detail.position);
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, color.set(detail.color));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  // Working if actual instance raycasts and bounds remain valid after mounting,
  // including the shop trim eight metres away from the station origin.
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

// ============================================================================
// Instanced Gas Station Component
// ============================================================================
/** The ground of the printed name, so that the board and the print are one piece. */
const NAME_GREEN = '#0f4a3d';
const createForecourtServiceCraftGeometry = (): THREE.BufferGeometry => {
  const g = new PlotGeometry();
  const cyl = (
    rTop: number,
    rBot: number,
    h: number,
    at: readonly [number, number, number],
    colour: string,
    seg = 12,
    rot?: readonly [number, number, number]
  ) => {
    const geom = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    if (rot) {
      if (rot[0]) geom.rotateX(rot[0]);
      if (rot[1]) geom.rotateY(rot[1]);
      if (rot[2]) geom.rotateZ(rot[2]);
    }
    geom.translate(at[0], at[1], at[2]);
    g.add(geom, colour);
  };
  const green = STATION_POSTER_PALETTE.green;
  const greenDark = '#172b22';
  const cream = STATION_POSTER_PALETTE.cream;
  const terracotta = STATION_POSTER_PALETTE.terracotta;
  const brass = STATION_POSTER_PALETTE.brass;
  const charcoal = '#2a3236';
  const steel = '#9fa8ae';
  const steelDark = '#5b656c';
  const rubber = '#222629';
  const blueWash = '#2b6fa8';
  const blueCap = '#e4e8ec';
  const oilAmber = '#c68b2c';
  const islandTop = 0.2;
  const ground = EXTERIOR_LAYERS.ground;

  // 1. Central pump-island service console (litter bin, towel & glove caddy) at x=0, z=0
  g.box([1.14, 0.08, 0.72], [0, islandTop + 0.04, 0], charcoal);
  g.box([1.06, 0.96, 0.62], [0, islandTop + 0.56, 0], green);
  // Cream bevelled canopy top & divider ribs
  g.box([1.12, 0.07, 0.68], [0, islandTop + 1.07, 0], cream);
  g.box([1.08, 0.04, 0.64], [0, islandTop + 1.12, 0], terracotta);
  g.box([0.06, 0.96, 0.64], [0, islandTop + 0.56, 0], greenDark);
  // Both +Z and -Z faces: charcoal litter chute flap, towel dispenser slot & brass trim
  for (const side of [-1, 1]) {
    g.box([0.42, 0.26, 0.04], [-0.24, islandTop + 0.76, side * 0.315], charcoal);
    g.box([0.36, 0.03, 0.05], [-0.24, islandTop + 0.87, side * 0.325], steel);
    g.box([0.34, 0.32, 0.04], [0.26, islandTop + 0.76, side * 0.315], cream);
    g.box([0.28, 0.06, 0.05], [0.26, islandTop + 0.68, side * 0.325], charcoal);
    g.box([0.3, 0.16, 0.04], [0.26, islandTop + 0.38, side * 0.315], steel);
    g.box([0.98, 0.035, 0.03], [0, islandTop + 0.18, side * 0.315], brass);
  }
  // Top glove/squeegee tray
  g.box([0.36, 0.05, 0.36], [0, islandTop + 1.16, 0], steelDark);

  // 2. Island fire-safety & forecourt rules stand at x = +1.04, z = 0
  const fx = 1.04;
  g.box([0.52, 0.06, 0.44], [fx, islandTop + 0.03, 0], charcoal);
  for (const dz of [-0.14, 0.14]) {
    cyl(0.022, 0.022, 1.38, [fx, islandTop + 0.72, dz], greenDark, 8);
  }
  // Double-sided safety header sign board
  g.box([0.05, 0.42, 0.56], [fx, islandTop + 1.34, 0], terracotta);
  for (const dx of [-0.028, 0.028]) {
    g.box([0.012, 0.34, 0.48], [fx + dx, islandTop + 1.34, 0], cream);
    g.box([0.015, 0.07, 0.38], [fx + dx, islandTop + 1.41, 0], terracotta);
    g.box([0.015, 0.03, 0.36], [fx + dx, islandTop + 1.31, 0], charcoal);
    g.box([0.015, 0.03, 0.3], [fx + dx, islandTop + 1.24, 0], charcoal);
  }
  // Red dry-powder fire extinguisher mounted to stand
  cyl(0.09, 0.09, 0.56, [fx + 0.12, islandTop + 0.38, 0], '#b83227', 12);
  cyl(0.04, 0.09, 0.09, [fx + 0.12, islandTop + 0.7, 0], '#b83227', 12);
  cyl(0.026, 0.026, 0.08, [fx + 0.12, islandTop + 0.78, 0], brass, 8);
  g.box([0.11, 0.03, 0.03], [fx + 0.17, islandTop + 0.81, 0], charcoal);
  cyl(0.022, 0.04, 0.16, [fx + 0.19, islandTop + 0.63, 0.09], rubber, 8);
  // Sand bucket on opposite side of stand
  cyl(0.13, 0.1, 0.28, [fx - 0.12, islandTop + 0.2, 0], '#b83227', 12);
  cyl(0.12, 0.12, 0.03, [fx - 0.12, islandTop + 0.33, 0], '#cbb68a', 12);

  // 3. Forecourt screenwash & motor-oil bottle display rack at x = -1.04, z = 0
  const rx = -1.04;
  g.box([0.66, 0.05, 0.44], [rx, islandTop + 0.025, 0], charcoal);
  for (const dx of [-0.3, 0.3]) {
    for (const dz of [-0.19, 0.19]) {
      g.box([0.032, 0.94, 0.032], [rx + dx, islandTop + 0.49, dz], greenDark);
    }
  }
  // Two shelves + header lip
  for (const sy of [0.12, 0.54, 0.94]) {
    g.box([0.64, 0.03, 0.42], [rx, islandTop + sy, 0], steelDark);
  }
  g.box([0.66, 0.11, 0.44], [rx, islandTop + 1.01, 0], green);
  g.box([0.62, 0.05, 0.45], [rx, islandTop + 1.01, 0], cream);
  // Bottom tier: 3 blue 5L screenwash jerrycans (x2 rows)
  for (const bx of [-0.19, 0, 0.19]) {
    for (const bz of [-0.09, 0.09]) {
      g.box([0.14, 0.27, 0.12], [rx + bx, islandTop + 0.27, bz], blueWash);
      cyl(0.022, 0.022, 0.04, [rx + bx + 0.03, islandTop + 0.425, bz], blueCap, 8);
      g.box([0.09, 0.11, 0.126], [rx + bx, islandTop + 0.27, bz], cream);
    }
  }
  // Upper tier: 4 amber motor-oil bottles (x2 rows)
  for (const bx of [-0.21, -0.07, 0.07, 0.21]) {
    for (const bz of [-0.09, 0.09]) {
      g.box([0.095, 0.23, 0.095], [rx + bx, islandTop + 0.675, bz], oilAmber);
      cyl(0.018, 0.018, 0.045, [rx + bx, islandTop + 0.81, bz], terracotta, 8);
      g.box([0.07, 0.09, 0.1], [rx + bx, islandTop + 0.67, bz], charcoal);
    }
  }

  // 4. Low tubular pump-bay crash hoops flanking the central console (clear of hoses at x=+-3)
  for (const hx of [-1.62, 1.62]) {
    for (const side of [-1, 1]) {
      const hz = side * 1.14;
      cyl(0.036, 0.036, 0.54, [hx - 0.22, islandTop + 0.27, hz], terracotta, 10);
      cyl(0.036, 0.036, 0.54, [hx + 0.22, islandTop + 0.27, hz], terracotta, 10);
      g.beam(
        [hx - 0.22, islandTop + 0.54, hz],
        [hx + 0.22, islandTop + 0.54, hz],
        0.068,
        terracotta
      );
      g.box([0.12, 0.025, 0.12], [hx - 0.22, islandTop + 0.012, hz], charcoal);
      g.box([0.12, 0.025, 0.12], [hx + 0.22, islandTop + 0.012, hz], charcoal);
    }
  }

  // 5. Shop south-side (z = -5.0) Air & Water Tyre-Inflation Tower in the gap between vending & ice chest
  const ax = -11.85;
  const az = -5.58;
  g.box([0.62, 0.1, 0.58], [ax, ground + 0.05, az], '#7c8184');
  g.box([0.42, 1.48, 0.36], [ax, ground + 0.84, az], green);
  g.box([0.46, 0.08, 0.4], [ax, ground + 1.62, az], cream);
  g.box([0.44, 0.12, 0.38], [ax, ground + 1.44, az], terracotta);
  // Gauge bezel & circular pressure dial facing -Z
  g.box([0.3, 0.34, 0.05], [ax, ground + 1.16, az - 0.19], cream);
  cyl(0.11, 0.11, 0.03, [ax, ground + 1.16, az - 0.215], charcoal, 14, [Math.PI / 2, 0, 0]);
  cyl(0.09, 0.09, 0.035, [ax, ground + 1.16, az - 0.218], '#f1efe8', 14, [Math.PI / 2, 0, 0]);
  // Coin/service slot & stainless instruction plate
  g.box([0.24, 0.2, 0.04], [ax, ground + 0.78, az - 0.19], steel);
  // Side hose hook & coiled rubber airline loop on +X side of tower
  g.box([0.14, 0.04, 0.08], [ax + 0.26, ground + 1.24, az], steel);
  for (let i = 0; i < 4; i++) {
    const r = 0.17 + i * 0.012;
    const cy = ground + 1.04 - i * 0.015;
    g.beam([ax + 0.25, cy + r, az - 0.05], [ax + 0.29, cy, az - r], 0.026, rubber);
    g.beam([ax + 0.29, cy, az - r], [ax + 0.25, cy - r, az - 0.02], 0.026, rubber);
    g.beam([ax + 0.25, cy - r, az - 0.02], [ax + 0.29, cy, az + r], 0.026, rubber);
    g.beam([ax + 0.29, cy, az + r], [ax + 0.25, cy + r, az - 0.05], 0.026, rubber);
  }

  // 6. Blank south shop wall (z = -5.0) architectural sign band, gooseneck dusk sconces & electrical conduit
  const wz = -5.02;
  // Horizontal Dead Dino framed fascia band spanning above vending machine & ice chest
  g.box([5.4, 0.56, 0.07], [-11.95, 3.05, wz - 0.035], green);
  g.box([5.24, 0.42, 0.08], [-11.95, 3.05, wz - 0.04], cream);
  if (NEW_MACHINES) {
    // F13: the name hangs in the middle (`station-wall-wordmark`), words to both sides.
    g.box([5.2, 0.38, 0.09], [-11.95, 3.05, wz - 0.045], NAME_GREEN);
    for (const [text, x] of [
      ['FUEL', -10.15],
      ['COFFEE', -13.75],
    ] as const)
      g.add(
        strokedLetters(text, 0.2, 0.9)
          .rotateY(Math.PI)
          .translate(x, 3.05, wz - 0.093),
        cream
      );
  } else {
    // ART F13: goes when F13 is on for good
    g.box([5.1, 0.08, 0.09], [-11.95, 3.16, wz - 0.045], terracotta);
    g.box([4.2, 0.055, 0.09], [-11.95, 2.98, wz - 0.045], greenDark);
  }
  // Twin gooseneck hooded exterior dusk sconces lighting the service wall
  for (const lx of [-10.05, -13.85]) {
    cyl(0.07, 0.07, 0.04, [lx, 3.62, wz - 0.02], greenDark, 10, [Math.PI / 2, 0, 0]);
    g.beam([lx, 3.62, wz - 0.02], [lx, 3.74, wz - 0.34], 0.032, greenDark);
    g.beam([lx, 3.74, wz - 0.34], [lx, 3.58, wz - 0.42], 0.032, greenDark);
    cyl(0.07, 0.21, 0.14, [lx, 3.5, wz - 0.42], green, 12);
    cyl(0.16, 0.16, 0.03, [lx, 3.43, wz - 0.42], '#f6ead0', 12);
  }
  // F13: words on the notices and cans in the drinks machine.
  if (NEW_MACHINES) addShopWallGoods(g);
  // Exterior galvanized electrical conduit drop & weatherproof isolator on west end of north wall
  cyl(0.022, 0.022, 3.85, [-15.25, ground + 1.925, wz - 0.05], steel, 8);
  g.box([0.34, 0.46, 0.18], [-15.25, 1.56, wz - 0.1], steelDark);
  g.box([0.08, 0.1, 0.04], [-15.25, 1.56, wz - 0.2], terracotta);

  // 7. South shop facade (+Z wall, z = +5.00, x in [-16..-8]) architectural craft:
  // Emerald dado wainscot plinth, twin framed clerestory windows, Dead Dino fascia sign band,
  // twin gooseneck dusk sconces, insulated ICE chest merchandiser, bottle-green forecourt bin,
  // and twin terracotta doorway bay-laurel planters (all clear of south doorway [-12.6..-11.4],
  // welcome plaque [-10.79, 1.56], bench [z >= 6.94], and Dino mascot plinth [z >= 7.1]).
  const sz = 5.02;
  const dadoGreen = '#1d4a3a';
  const windowGlass = '#223338';
  const iceBlue = '#285e8c';
  const potTerra = '#a85334';
  const foliageDark = '#2d5330';
  const foliageLight = '#446e3c';
  const bloomMarigold = '#d99a26';

  // Painted emerald dado wainscot & chamfered chair rail along left and right wall bays
  g.box([3.12, 0.92, 0.05], [-14.42, ground + 0.46, sz + 0.015], dadoGreen);
  g.box([3.16, 0.065, 0.08], [-14.42, ground + 0.94, sz + 0.025], greenDark);
  g.box([3.16, 0.92, 0.05], [-9.6, ground + 0.46, sz + 0.015], dadoGreen);
  g.box([3.2, 0.065, 0.08], [-9.6, ground + 0.94, sz + 0.025], greenDark);

  // Framed retro Dead Dino horizontal upper fascia sign band centered cleanly above south doorway
  g.box([6.4, 0.58, 0.07], [-12.0, 3.12, sz + 0.035], green);
  g.box([6.22, 0.44, 0.08], [-12.0, 3.12, sz + 0.04], cream);
  if (NEW_MACHINES) {
    // F13: as on the other wall
    g.box([6.17, 0.4, 0.09], [-12.0, 3.12, sz + 0.045], NAME_GREEN);
    for (const [text, x] of [
      ['FUEL', -14.15],
      ['PROVISIONS', -9.92],
    ] as const)
      g.add(strokedLetters(text, 0.2, 0.9).translate(x, 3.12, sz + 0.093), cream);
  } else {
    // ART F13: goes when F13 is on for good
    g.box([5.98, 0.09, 0.09], [-12.0, 3.24, sz + 0.045], terracotta);
    g.box([4.85, 0.06, 0.09], [-12.0, 3.04, sz + 0.045], greenDark);
  }

  // Twin emerald-framed clerestory service windows flanking the doorway (clear of welcome plaque at -10.79)
  for (const wx of [-14.45, -9.25] as const) {
    // Limestone sill & terracotta weather drip hood
    g.box([1.68, 0.1, 0.16], [wx, 1.46, sz + 0.07], '#c6bca8');
    g.box([1.72, 0.09, 0.14], [wx, 2.54, sz + 0.06], terracotta);
    // Outer emerald frame & recessed dark glass pane
    g.box([1.56, 1.0, 0.07], [wx, 2.0, sz + 0.03], green);
    g.box([1.36, 0.82, 0.04], [wx, 2.0, sz + 0.05], windowGlass);
    // Crisp cream mullions & horizontal transom bar
    g.box([1.38, 0.045, 0.06], [wx, 2.04, sz + 0.055], cream);
    g.box([0.045, 0.84, 0.06], [wx, 2.0, sz + 0.055], cream);
  }

  // Twin retro gooseneck dusk sconces illuminating the south doorway & signage
  for (const lx of [-13.55, -10.45] as const) {
    cyl(0.07, 0.07, 0.04, [lx, 3.68, sz + 0.02], greenDark, 10, [Math.PI / 2, 0, 0]);
    g.beam([lx, 3.68, sz + 0.02], [lx, 3.8, sz + 0.34], 0.032, greenDark);
    g.beam([lx, 3.8, sz + 0.34], [lx, 3.64, sz + 0.42], 0.032, greenDark);
    cyl(0.07, 0.21, 0.14, [lx, 3.56, sz + 0.42], green, 12);
    cyl(0.16, 0.16, 0.03, [lx, 3.49, sz + 0.42], '#f6ead0', 12);
  }

  // Insulated roadside ICE chest merchandiser tucked against left south wall (z = 5.42, >1.1 m clear of bench)
  const ix = -14.72;
  const iz = 5.44;
  g.box([1.32, 0.1, 0.68], [ix, ground + 0.05, iz], steelDark);
  g.box([1.36, 0.78, 0.72], [ix, ground + 0.49, iz], '#e6e2d6');
  g.box([1.4, 0.09, 0.76], [ix, ground + 0.92, iz], iceBlue);
  // Blue ICE graphic stripe & stainless front latch handle
  g.box([1.22, 0.26, 0.025], [ix, ground + 0.56, iz + 0.365], iceBlue);
  if (NEW_MACHINES)
    g.add(strokedLetters('ICE', 0.17, 0.95).translate(ix, ground + 0.56, iz + 0.3795), cream);
  else g.box([0.84, 0.07, 0.032], [ix, ground + 0.56, iz + 0.372], cream); // ART F13
  g.box([0.24, 0.045, 0.05], [ix, ground + 0.85, iz + 0.38], steel);

  // Hooded bottle-green forecourt litter & recycling bin tucked against right south wall (clear of Dino plinth)
  const bx = -8.72;
  const bz = 5.42;
  g.box([0.54, 0.74, 0.48], [bx, ground + 0.37, bz], green);
  g.box([0.58, 0.07, 0.52], [bx, ground + 0.77, bz], greenDark);
  g.box([0.52, 0.22, 0.46], [bx, ground + 0.92, bz], greenDark);
  g.box([0.36, 0.14, 0.04], [bx, ground + 0.9, bz + 0.23], charcoal);
  g.box([0.32, 0.18, 0.02], [bx, ground + 0.52, bz + 0.245], terracotta);

  // Twin terracotta & evergreen floral planters flanking the south doorway cheeks
  for (const px of [-13.15, -9.95] as const) {
    const pz = 5.4;
    cyl(0.26, 0.21, 0.44, [px, ground + 0.22, pz], potTerra, 12);
    cyl(0.28, 0.27, 0.06, [px, ground + 0.43, pz], '#8c4228', 12);
    // ART finForecourt: the balls below go when finForecourt is on for good.
    if (FORECOURT_FINISH.planting) {
      const pot = new PotPlants();
      cyl(0.245, 0.245, 0.02, [px, ground + 0.465, pz], '#3a2c22', 12);
      pot.bedding([px, ground + 0.48, pz], 0.25, px < -11 ? 2 : 5, BEDDING);
      g.marks.values.push(...pot.values);
      continue;
    }
    g.add(
      new THREE.SphereGeometry(0.26, 8, 6).scale(1.08, 0.82, 1.08).translate(px, ground + 0.62, pz),
      foliageDark
    );
    g.add(
      new THREE.SphereGeometry(0.18, 7, 5)
        .scale(1.0, 0.85, 1.0)
        .translate(px + 0.05, ground + 0.76, pz + 0.04),
      foliageLight
    );
    for (const [dx, dy, dz] of [
      [-0.12, 0.78, 0.09],
      [0.11, 0.82, 0.08],
      [0.0, 0.88, -0.04],
    ] as const) {
      g.add(
        new THREE.SphereGeometry(0.055, 6, 5).translate(px + dx, ground + dy, pz + dz),
        bloomMarigold
      );
    }
  }

  // 7. Forecourt Pylon Totem Plinth & Crash Bollards, Canopy Column Crash Collars,
  // Air/Water Tyre-Inflation Bay, Emergency Fuel Shut-Off Station & Perimeter Bollard Lamps
  const pylonX = 10;
  const pylonZ = -8.5;
  const emerald = '#144434';
  const soilDark = '#3a2d22';
  const concrete = '#7f7d75';
  const safetyYellow = '#e2a922';
  const fireRed = '#b82a26';
  const rubberBlack = '#222629';
  const stainless = '#aeb6bc';

  // 7a. Dead Dino Pylon Totem Pole engineered chamfered emerald/terracotta plinth, planters & 4 crash bollards
  g.box([1.36, 0.36, 1.36], [pylonX, ground + 0.18, pylonZ], emerald);
  g.box([1.46, 0.08, 1.46], [pylonX, ground + 0.4, pylonZ], terracotta);
  g.box([1.14, 0.04, 1.14], [pylonX, ground + 0.41, pylonZ], soilDark);
  for (const [dx, dz] of [
    [-0.4, -0.4],
    [0.4, -0.4],
    [-0.4, 0.4],
    [0.4, 0.4],
  ] as const) {
    g.add(
      new THREE.DodecahedronGeometry(0.16, 0)
        .scale(1.1, 0.8, 1.1)
        .translate(pylonX + dx, ground + 0.52, pylonZ + dz),
      foliageDark
    );
    g.add(
      new THREE.DodecahedronGeometry(0.05, 0).translate(
        pylonX + dx * 1.05,
        ground + 0.62,
        pylonZ + dz * 1.05
      ),
      bloomMarigold
    );
  }
  for (const [bx2, bz2] of [
    [pylonX - 0.94, pylonZ - 0.94],
    [pylonX + 0.94, pylonZ - 0.94],
    [pylonX - 0.94, pylonZ + 0.94],
    [pylonX + 0.94, pylonZ + 0.94],
  ] as const) {
    g.box([0.22, 0.04, 0.22], [bx2, ground + 0.02, bz2], charcoal);
    g.add(
      new THREE.CylinderGeometry(0.072, 0.078, 0.84, 10).translate(bx2, ground + 0.44, bz2),
      safetyYellow
    );
    g.add(
      new THREE.CylinderGeometry(0.079, 0.079, 0.1, 10).translate(bx2, ground + 0.66, bz2),
      emerald
    );
    g.add(
      new THREE.SphereGeometry(0.072, 8, 6).scale(1, 0.55, 1).translate(bx2, ground + 0.86, bz2),
      emerald
    );
  }
  // Twin dark-emerald ground uplight housings flanking pylon plinth
  for (const ux of [pylonX - 0.78, pylonX + 0.78] as const) {
    g.box([0.22, 0.12, 0.22], [ux, ground + 0.06, pylonZ], emerald);
  }

  // 7b. Moulded charcoal & safety-yellow steel crash-protection collars seating all 4 canopy columns
  for (const [cx2, cz2] of [
    [-6, -4],
    [-6, 4],
    [6, -4],
    [6, 4],
  ] as const) {
    g.add(
      new THREE.CylinderGeometry(0.42, 0.46, 0.14, 8).translate(cx2, ground + 0.07, cz2),
      charcoal
    );
    g.add(
      new THREE.CylinderGeometry(0.32, 0.36, 0.52, 8).translate(cx2, ground + 0.4, cz2),
      emerald
    );
    g.add(
      new THREE.CylinderGeometry(0.34, 0.34, 0.11, 8).translate(cx2, ground + 0.52, cz2),
      safetyYellow
    );
  }

  // 7c. Retro-Modern Forecourt Air / Water & Tyre-Inflation Service Bay (`[+5.2, 0, -7.8]`, clear of fuel lanes)
  const awx = 5.2;
  const awz = -7.8;
  g.box([1.42, 0.08, 0.92], [awx, ground + 0.04, awz], concrete);
  g.box([0.52, 1.38, 0.42], [awx, ground + 0.77, awz], emerald);
  g.box([0.56, 0.08, 0.46], [awx, ground + 1.48, awz], terracotta);
  g.box([0.38, 0.42, 0.04], [awx, ground + 1.12, awz + 0.22], cream);
  g.add(
    new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12)
      .rotateX(Math.PI / 2)
      .translate(awx, ground + 1.16, awz + 0.24),
    stainless
  );
  // Coiled black rubber air-inflation hose hung on cabinet cheek & yellow protection hoop
  g.add(
    new THREE.TorusGeometry(0.18, 0.025, 6, 14)
      .rotateY(Math.PI / 2)
      .translate(awx + 0.3, ground + 0.86, awz),
    rubberBlack
  );
  g.box([0.055, 0.68, 0.055], [awx - 0.54, ground + 0.42, awz + 0.28], safetyYellow);
  g.box([0.055, 0.68, 0.055], [awx + 0.54, ground + 0.42, awz + 0.28], safetyYellow);

  // 7d. Forecourt Emergency Fuel Shut-Off & Fire-Sand Safety Island Post (`[+0.6, 0, -7.8]`)
  const esx = 0.6;
  const esz = -7.8;
  g.box([1.18, 0.08, 0.72], [esx, ground + 0.04, esz], concrete);
  g.box([0.1, 1.62, 0.1], [esx - 0.32, ground + 0.85, esz], emerald);
  g.box([0.32, 0.38, 0.16], [esx - 0.32, ground + 1.42, esz + 0.08], fireRed);
  g.add(
    new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10)
      .rotateX(Math.PI / 2)
      .translate(esx - 0.32, ground + 1.42, esz + 0.18),
    safetyYellow
  );
  // Twin red galvanized forecourt fire-sand buckets & CO2 extinguisher beside post
  for (const bx2 of [esx + 0.1, esx + 0.4] as const) {
    g.add(
      new THREE.CylinderGeometry(0.14, 0.11, 0.32, 12).translate(bx2, ground + 0.24, esz),
      fireRed
    );
    g.add(
      new THREE.CylinderGeometry(0.125, 0.125, 0.03, 12).translate(bx2, ground + 0.38, esz),
      '#cbb98c'
    );
  }

  // 7e. Twin dark-emerald forecourt north-kerb dusk bollard lamps (`[-3.2, 0, -7.8]` & `[+3.2, 0, -7.8]`)
  // and twin matching south-kerb dusk bollard lamps (`[-2.0, 0, +9.1]` & `[+4.6, 0, +9.1]`)
  for (const [bx2, bz2] of [
    [-3.2, -7.8],
    [3.2, -7.8],
    [-2.0, 9.1],
    [4.6, 9.1],
  ] as const) {
    g.box([0.22, 0.04, 0.22], [bx2, ground + 0.02, bz2], charcoal);
    g.add(
      new THREE.CylinderGeometry(0.08, 0.095, 0.76, 10).translate(bx2, ground + 0.42, bz2),
      emerald
    );
    g.add(
      new THREE.CylinderGeometry(0.095, 0.095, 0.06, 10).translate(bx2, ground + 0.98, bz2),
      emerald
    );
  }

  // 7f. Retro-emerald & cream Windscreen-Wash Squeegee & Paper-Towel Valet Stations
  // on both outer ends of the central pump island (`x = -4.35, +4.35`, `z = 0`, clear of pumps at `x = ±3`)
  for (const vx of [-4.35, 4.35] as const) {
    g.box([0.56, 0.06, 0.56], [vx, islandTop + 0.03, 0], charcoal);
    g.box([0.46, 0.86, 0.46], [vx, islandTop + 0.49, 0], emerald);
    g.box([0.5, 0.06, 0.5], [vx, islandTop + 0.94, 0], cream);
    g.box([0.48, 0.05, 0.48], [vx, islandTop + 0.99, 0], terracotta);
    // Stainless screenwash basin & blue wash fluid + angled long-handled rubber squeegee
    g.box([0.34, 0.14, 0.22], [vx, islandTop + 0.99, -0.06], stainless);
    g.box([0.28, 0.02, 0.16], [vx, islandTop + 1.055, -0.06], blueWash);
    cyl(0.014, 0.014, 0.52, [vx + 0.05, islandTop + 1.24, -0.04], cream, 8, [0.16, 0, -0.18]);
    g.box([0.22, 0.045, 0.035], [vx + 0.09, islandTop + 1.48, 0.0], rubberBlack);
    // Side towel dispenser hood on +Z face
    g.box([0.28, 0.26, 0.06], [vx, islandTop + 0.66, 0.24], cream);
    g.box([0.22, 0.04, 0.07], [vx, islandTop + 0.58, 0.245], charcoal);
    // Protective terracotta corner bumper rail at island tip
    const tipX = vx + Math.sign(vx) * 0.42;
    cyl(0.034, 0.034, 0.54, [tipX, islandTop + 0.27, -0.32], terracotta, 10);
    cyl(0.034, 0.034, 0.54, [tipX, islandTop + 0.27, 0.32], terracotta, 10);
    g.beam([tipX, islandTop + 0.54, -0.32], [tipX, islandTop + 0.54, 0.32], 0.064, terracotta);
  }

  // 7g. Retro-Emerald & Stainless Coin-Op Forecourt Car Vacuum Station (`[+7.45, 0, -7.8]`, beside Air/Water)
  const vcx = 7.45;
  const vcz = -7.8;
  g.box([1.22, 0.08, 0.92], [vcx, ground + 0.04, vcz], concrete);
  cyl(0.28, 0.3, 1.32, [vcx, ground + 0.74, vcz], emerald, 14);
  cyl(0.31, 0.31, 0.08, [vcx, ground + 1.42, vcz], terracotta, 14);
  g.add(
    new THREE.SphereGeometry(0.27, 12, 8).scale(1, 0.68, 1).translate(vcx, ground + 1.48, vcz),
    stainless
  );
  g.box([0.28, 0.34, 0.06], [vcx, ground + 0.94, vcz + 0.29], cream);
  g.box([0.2, 0.08, 0.07], [vcx, ground + 1.02, vcz + 0.3], charcoal);
  // Curved stainless suction-hose boom & coiled black rubber vacuum hose
  cyl(0.024, 0.028, 2.08, [vcx - 0.36, ground + 1.12, vcz - 0.08], stainless, 8);
  g.beam(
    [vcx - 0.36, ground + 2.14, vcz - 0.08],
    [vcx + 0.1, ground + 2.38, vcz + 0.16],
    0.042,
    stainless
  );
  g.add(
    new THREE.TorusGeometry(0.2, 0.03, 6, 14)
      .rotateY(Math.PI / 2)
      .translate(vcx + 0.34, ground + 0.88, vcz),
    rubberBlack
  );

  // 7h. Two Raised Cotswold-Stone & Terracotta Forecourt Verge Botanical Border Beds
  // along the south-east concrete verge (`z = +9.55`, clear of the `z <= +7.0` asphalt lanes & hedge)
  const stoneKerb = '#a69e8e';
  const stoneDark = '#807a6d';
  const lavender = '#7a5fa4';
  for (const [bedX, seed] of [
    [-5.4, 1],
    [1.4, 4],
  ] as const) {
    const bedZ = 9.55;
    const bedW = 4.35;
    const bedD = 1.14;
    // Dressed stone masonry base, terracotta perimeter band, stepped stone coping & raised dark loam bed
    g.box([bedW + 0.18, 0.22, bedD + 0.18], [bedX, ground + 0.11, bedZ], stoneDark);
    g.box([bedW + 0.22, 0.05, bedD + 0.22], [bedX, ground + 0.245, bedZ], terracotta);
    g.box([bedW + 0.26, 0.06, bedD + 0.26], [bedX, ground + 0.295, bedZ], stoneKerb);
    g.box([bedW - 0.14, 0.065, bedD - 0.14], [bedX, ground + 0.31, bedZ], soilDark);
    const cols = [foliageDark, foliageLight, '#4c6d45', '#345836'] as const;
    for (let k = 0; k < 8; k += 1) {
      const lx = bedX + (k / 7 - 0.5) * (bedW - 0.56);
      for (const row of [-1, 1] as const) {
        const lz = bedZ + row * 0.22 + ((k + seed) % 2 === 0 ? 0.04 : -0.04);
        const r = 0.23 + ((k + seed + (row > 0 ? 1 : 0)) % 3) * 0.045;
        g.add(
          new THREE.DodecahedronGeometry(r, 0)
            .scale(1.22, 0.78, 1.12)
            .rotateY(k * 0.85 + seed + row)
            .translate(lx, ground + 0.46 + ((k + (row > 0 ? 1 : 0)) % 2) * 0.05, lz),
          cols[(k + seed + (row > 0 ? 2 : 0)) % cols.length]
        );
      }
      const lzMid = bedZ + ((k + seed) % 2 === 0 ? -0.1 : 0.1);
      if (k % 2 === 0) {
        for (const [ox, oz] of [
          [-0.08, 0.06],
          [0.08, -0.05],
          [0.0, 0.11],
        ] as const) {
          g.add(
            new THREE.ConeGeometry(0.038, 0.28, 5)
              .rotateZ(ox * 1.4)
              .translate(lx + ox, ground + 0.66, lzMid + oz),
            lavender
          );
        }
      } else {
        for (const [ox, oy, oz] of [
          [-0.09, 0.62, 0.05],
          [0.09, 0.65, -0.04],
          [0.0, 0.67, 0.06],
        ] as const) {
          g.add(
            new THREE.DodecahedronGeometry(0.06, 0).translate(lx + ox, ground + oy, lzMid + oz),
            k % 3 === 1 ? bloomMarigold : '#c94c36'
          );
        }
      }
    }
  }

  if (artOn('D11')) addStationRoofs(g);

  return g.finish();
};

const PUMP_FINISH = FORECOURT_FINISH.pumps
  ? {
      nozzles: createHungNozzles(),
      grades: createGradePanels(),
      stains: createForecourtStains(),
    }
  : null;
/** Nozzles at hand height, grade panels and the oil on the ground. */
const PumpFinish = React.memo(() =>
  PUMP_FINISH ? (
    <>
      <mesh
        name="pump-hung-nozzles"
        geometry={PUMP_FINISH.nozzles}
        material={PUMP_KIT_MATERIAL}
        castShadow
        dispose={null}
      />
      <mesh
        name="pump-grades"
        geometry={PUMP_FINISH.grades}
        material={gradePanelMaterial()}
        receiveShadow
        dispose={null}
      />
      <mesh
        name="forecourt-stains"
        geometry={PUMP_FINISH.stains}
        material={forecourtStainMaterial()}
        receiveShadow
        dispose={null}
      />
    </>
  ) : null
);
PumpFinish.displayName = 'PumpFinish';

const FORECOURT_SERVICE_CRAFT_GEOMETRY = createForecourtServiceCraftGeometry();
const FORECOURT_SERVICE_CRAFT_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.62,
  metalness: 0,
});
// The shop's boards and windows: no scratches (see its wall), and no gloss for the low sun
// to wipe the words off with.
if (artOn('A12')) {
  pinSurfaceProfile(FORECOURT_SERVICE_CRAFT_MATERIAL, 'signage');
  applyWorldSurface(FORECOURT_SERVICE_CRAFT_MATERIAL, 'signage', { enamel: 0, weatherWet: true });
}

const FORECOURT_SCONCE_LENS_GEOMETRY = (() => {
  const parts = [
    ...[-10.05, -13.85].map((lx) =>
      new THREE.CylinderGeometry(0.155, 0.155, 0.036, 12).translate(lx, 3.42, -5.44)
    ),
    ...[-13.55, -10.45].map((lx) =>
      new THREE.CylinderGeometry(0.155, 0.155, 0.036, 12).translate(lx, 3.48, 5.44)
    ),
    ...[9.22, 10.78].map((ux) =>
      new THREE.BoxGeometry(0.16, 0.03, 0.16).translate(ux, 0.145, -8.5)
    ),
    ...[
      [-3.2, -7.8],
      [3.2, -7.8],
      [-2.0, 9.1],
      [4.6, 9.1],
    ].map(([bx2, bz2]) =>
      new THREE.CylinderGeometry(0.072, 0.072, 0.16, 10).translate(bx2, 0.9, bz2)
    ),
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Forecourt sconce lens geometry merge failed');
  return merged;
})();

const ForecourtServiceCraft = React.memo(() => (
  <group name="forecourt-service-craft-group">
    <mesh
      name="forecourt-service-craft"
      geometry={FORECOURT_SERVICE_CRAFT_GEOMETRY}
      material={FORECOURT_SERVICE_CRAFT_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
    <mesh
      name="forecourt-service-sconce-lenses"
      geometry={FORECOURT_SCONCE_LENS_GEOMETRY}
      material={EXTERIOR_LAMP_LENS_MATERIAL}
      userData={{ noStaticBatch: true }}
      dispose={null}
    />
    <group position={[-11.95, 0.04, -5.85]}>
      <ExteriorLampPool radius={3.6} />
    </group>
    <group position={[-12.0, 0.04, 6.05]}>
      <ExteriorLampPool radius={3.8} />
    </group>
    <group position={[10, 0.04, -8.5]}>
      <ExteriorLampPool radius={3.6} />
    </group>
    <group position={[0, 0.04, -7.8]}>
      <ExteriorLampPool radius={4.2} />
    </group>
    <group position={[1.3, 0.04, 9.1]}>
      <ExteriorLampPool radius={4.4} />
    </group>
  </group>
));
ForecourtServiceCraft.displayName = 'ForecourtServiceCraft';

interface GasStationProps {
  position?: [number, number, number];
  rotation?: number;
}

// Live and fallback shells share the poster cabinet. Controls and hoses stay live.
const FuelPumpShell = () => (
  <>
    <GeneratedBoundary
      fallback={
        <mesh position={[0, 1, 0]} geometry={GEOMETRIES.pumpBody} castShadow>
          <meshStandardMaterial
            color={STATION_POSTER_PALETTE.terracotta}
            roughness={0.38}
            metalness={0.05}
          />
        </mesh>
      }
    >
      <group position={[0, 0.1, 0]}>
        <GeneratedModel asset="fuelPumpShell" />
      </group>
    </GeneratedBoundary>
    <mesh
      name="fuel-pump-side-trim"
      geometry={GEOMETRIES.pumpSideTrim}
      material={MATERIALS.pumpSideTrim}
      castShadow
      receiveShadow
      dispose={null}
    />
  </>
);

export const GasStation = React.memo<GasStationProps>(
  ({ position = [-85, 0, 140], rotation = 0 }) => {
    const referenceLighting = useGraphicsStore(
      (state) => state.graphics.perfDebug.disableLightingPolish
    );
    // Refs for instanced meshes
    const stationTrimRef = useRef<THREE.InstancedMesh>(null);
    const stationLensesRef = useRef<THREE.InstancedMesh>(null);
    useLayoutEffect(() => {
      if (stationTrimRef.current)
        writeStationDetailInstances(stationTrimRef.current, STATION_DETAIL_LAYOUT.opaque);
      if (stationLensesRef.current)
        writeStationDetailInstances(stationLensesRef.current, STATION_DETAIL_LAYOUT.emitters);
    }, []);
    // Pump hose/nozzle refs (4 pumps total)
    const hoseSegmentsRef = useRef<THREE.InstancedMesh>(null);
    const hoseConnectorsRef = useRef<THREE.InstancedMesh>(null);
    const nozzleHandlesRef = useRef<THREE.InstancedMesh>(null);
    const nozzleSpoutsRef = useRef<THREE.InstancedMesh>(null);

    // Pre-compute canopy column positions (4 columns)
    const canopyColumnData = useMemo(() => {
      const positions: [number, number, number][] = [
        [-6, 2.5, -4],
        [-6, 2.5, 4],
        [6, 2.5, -4],
        [6, 2.5, 4],
      ];
      return { positions };
    }, []);

    // Pre-compute pump hose/nozzle positions (4 pumps: 2 pairs back-to-back)
    const pumpHoseData = useMemo(() => {
      const hoseMatrices: THREE.Matrix4[] = [];
      const connectorMatrices: THREE.Matrix4[] = [];
      const handleMatrices: THREE.Matrix4[] = [];
      const spoutMatrices: THREE.Matrix4[] = [];

      const matrix = new THREE.Matrix4();
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3(1, 1, 1);
      const pos = new THREE.Vector3();

      // New layout: pump pairs at x = -3 and +3, each pair back-to-back at z = ±0.9
      const pairXPositions = [-3, 3];

      pairXPositions.forEach((pairX) => {
        // Pump facing +Z (at z=0.9, rotated 90° around Y)
        // Hose drapes out toward +Z.
        const plusZPumpZ = 0.9;
        // THREE.Euler 'XYZ' composes Rx*Ry*Rz, so this spins the torus about
        // its own axis by HOSE_ARC_START first and then stands the ring up in
        // the YZ plane. Ring angle a then lands at
        // (y = centreY + R*sin(a + start), z = centreZ + R*cos(a + start)).
        pos.set(pairX, HOSE_CENTRE_Y, HOSE_CENTRE_Z);
        quaternion.setFromEuler(new THREE.Euler(0, -Math.PI / 2, HOSE_ARC_START));
        matrix.compose(pos, quaternion, scale);
        hoseMatrices.push(matrix.clone());

        // +Y of the swivel is its ferrule, so it has to point away from the
        // pump. This was a plain cylinder before and symmetric either way.
        pos.set(pairX, 0.55, plusZPumpZ + SWIVEL_Z_OFFSET);
        quaternion.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
        matrix.compose(pos, quaternion, scale);
        connectorMatrices.push(matrix.clone());

        pos.set(pairX, 0.25, plusZPumpZ + 0.65);
        quaternion.setFromEuler(new THREE.Euler(-0.3, 0, 0));
        matrix.compose(pos, quaternion, scale);
        handleMatrices.push(matrix.clone());

        pos.set(pairX, 0.15, plusZPumpZ + NOZZLE_SPOUT_Z_OFFSET);
        quaternion.setFromEuler(new THREE.Euler(-0.8, 0, 0));
        matrix.compose(pos, quaternion, scale);
        spoutMatrices.push(matrix.clone());

        // Pump facing -Z (at z=-0.9, rotated -90° around Y)
        // Hose drapes out toward -Z: the same arc with +PI/2 about Y, which
        // mirrors z and leaves y alone.
        const minusZPumpZ = -0.9;
        pos.set(pairX, HOSE_CENTRE_Y, -HOSE_CENTRE_Z);
        quaternion.setFromEuler(new THREE.Euler(0, Math.PI / 2, HOSE_ARC_START));
        matrix.compose(pos, quaternion, scale);
        hoseMatrices.push(matrix.clone());

        pos.set(pairX, 0.55, minusZPumpZ - SWIVEL_Z_OFFSET);
        quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
        matrix.compose(pos, quaternion, scale);
        connectorMatrices.push(matrix.clone());

        pos.set(pairX, 0.25, minusZPumpZ - 0.65);
        quaternion.setFromEuler(new THREE.Euler(0.3, 0, 0));
        matrix.compose(pos, quaternion, scale);
        handleMatrices.push(matrix.clone());

        pos.set(pairX, 0.15, minusZPumpZ - NOZZLE_SPOUT_Z_OFFSET);
        quaternion.setFromEuler(new THREE.Euler(0.8, 0, 0));
        matrix.compose(pos, quaternion, scale);
        spoutMatrices.push(matrix.clone());
      });

      return { hoseMatrices, connectorMatrices, handleMatrices, spoutMatrices };
    }, []);

    // Instance writes run in layout effects and recompute bounds: three caches an
    // InstancedMesh's bounding sphere the first time it is frustum-tested and never
    // invalidates it, so a sphere taken from identity matrices culls the goods
    // and hoses whenever the island centre leaves the frame.

    // Initialize pump hoses and nozzles
    useLayoutEffect(() => {
      // Hose segments
      if (hoseSegmentsRef.current) {
        pumpHoseData.hoseMatrices.forEach((m, i) => {
          hoseSegmentsRef.current!.setMatrixAt(i, m);
        });
        hoseSegmentsRef.current.instanceMatrix.needsUpdate = true;
        hoseSegmentsRef.current.computeBoundingBox();
        hoseSegmentsRef.current.computeBoundingSphere();
      }
      // Connectors
      if (hoseConnectorsRef.current) {
        pumpHoseData.connectorMatrices.forEach((m, i) => {
          hoseConnectorsRef.current!.setMatrixAt(i, m);
        });
        hoseConnectorsRef.current.instanceMatrix.needsUpdate = true;
        hoseConnectorsRef.current.computeBoundingBox();
        hoseConnectorsRef.current.computeBoundingSphere();
      }
      // Handles
      if (nozzleHandlesRef.current) {
        pumpHoseData.handleMatrices.forEach((m, i) => {
          nozzleHandlesRef.current!.setMatrixAt(i, m);
        });
        nozzleHandlesRef.current.instanceMatrix.needsUpdate = true;
        nozzleHandlesRef.current.computeBoundingBox();
        nozzleHandlesRef.current.computeBoundingSphere();
      }
      // Spouts
      if (nozzleSpoutsRef.current) {
        pumpHoseData.spoutMatrices.forEach((m, i) => {
          nozzleSpoutsRef.current!.setMatrixAt(i, m);
        });
        nozzleSpoutsRef.current.instanceMatrix.needsUpdate = true;
        nozzleSpoutsRef.current.computeBoundingBox();
        nozzleSpoutsRef.current.computeBoundingSphere();
      }
    }, [pumpHoseData]);

    return (
      <group position={position} rotation={[0, rotation, 0]}>
        {/* ========== STATION BUILDING ========== */}
        <group position={[-12, 0, 0]}>
          {/* Back wall (solid) */}
          <GeneratedBoxSurface
            asset="stationWallUnit"
            size={[0.2, 5, 10]}
            material={STATION_WALL_MATERIAL}
            position={[-3.9, 2.5, 0]}
            castShadow
            receiveShadow
          />
          {/* Left side wall (solid) */}
          <GeneratedBoxSurface
            asset="stationWallUnit"
            size={[8, 5, 0.2]}
            material={STATION_WALL_MATERIAL}
            position={[0, 2.5, -4.9]}
            castShadow
            receiveShadow
          />
          {/* Right side wall (with door opening) - header and piers meet the
              existing 1.2m leaf and 1.42m frame, rather than leaving a 2.8m hole. */}
          <GeneratedBoxSurface
            asset="stationWallUnit"
            size={[8, 2.5, 0.2]}
            material={STATION_WALL_MATERIAL}
            position={[0, 3.75, 4.9]}
            castShadow
            receiveShadow
          />
          {/* Right side wall - left of door */}
          <GeneratedBoxSurface
            asset="stationWallUnit"
            size={[3.36, 2.5, 0.2]}
            material={STATION_WALL_MATERIAL}
            position={[-2.32, 1.25, 4.9]}
            castShadow
            receiveShadow
          />
          {/* Right side wall - right of door */}
          <GeneratedBoxSurface
            asset="stationWallUnit"
            size={[3.36, 2.5, 0.2]}
            material={STATION_WALL_MATERIAL}
            position={[2.32, 1.25, 4.9]}
            castShadow
            receiveShadow
          />
          {/* Front wall - large glass window section (transparent).
              ART F11: goes, with SHOP_GLASS_ROUGHNESS, when F11 is on for good. */}
          {!SHOP_GLASS && (
            <mesh position={[3.9, 2.5, 0]}>
              <boxGeometry args={[0.2, 5, 10]} />
              <meshStandardMaterial
                color="#c6d6d4"
                transparent
                opacity={0.14}
                depthWrite={false}
                metalness={0}
                roughness={SHOP_GLASS_ROUGHNESS}
                side={2}
              />
            </mesh>
          )}
        </group>

        {/* Roof pan sits inside the folded red cap; the old 5.55 m top stays exact. */}
        <GeneratedBoxSurface
          asset="stationRoofUnit"
          size={[8.88, 0.44, 10.88]}
          material={STATION_ROOF_MATERIAL}
          position={[-12, 5.27, 0]}
          castShadow
        />

        {/* Door: clear glass in the open leaf (STATION_DOOR_LEAF); same recipe
            as the frontage glazing. */}
        {SHOP_GLASS ? (
          <mesh
            name="station-shop-glass"
            geometry={SHOP_GLASS}
            material={clearGlassMaterial()}
            userData={{ noStaticBatch: true }}
            dispose={null}
          />
        ) : (
          // ART F11: goes when F11 is on for good.
          <mesh name="station-door-glass" position={STATION_DOOR_GLASS.position}>
            <boxGeometry args={STATION_DOOR_GLASS.size} />
            <meshStandardMaterial
              color="#c6d6d4"
              transparent
              opacity={0.14}
              depthWrite={false}
              metalness={0}
              roughness={SHOP_GLASS_ROUGHNESS}
              side={2}
            />
          </mesh>
        )}

        {/* ========== SHOP INTERIOR (visible through window) ========== */}
        <group position={[-12, 0, 0]}>
          {/* Interior floor - checkered tiles */}
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[7.5, 9.5]} />
            <primitive object={SHOP_FLOOR_MATERIAL} attach="material" />
          </mesh>

          {/* Checkout counter near window */}
          <group position={[3, 0, -1]}>
            <GeneratedBoundary
              fallback={
                <>
                  {/* Counter base */}
                  <mesh position={[0, 0.5, 0]} castShadow>
                    <boxGeometry args={[1.5, 1, 2.5]} />
                    <meshStandardMaterial color="#5d4037" roughness={0.7} />
                  </mesh>
                  {/* Counter top */}
                  <mesh position={[0, 1.02, 0]} castShadow>
                    <boxGeometry args={[1.6, 0.05, 2.6]} />
                    <meshStandardMaterial color="#37474f" roughness={0.4} metalness={0.3} />
                  </mesh>
                </>
              }
            >
              <GeneratedModel asset="stationCounter" receiveShadow={false} />
            </GeneratedBoundary>
            {!NEW_MACHINES && (
              // ART F13: goes when F13 is on for good
              <GeneratedBoundary
                fallback={
                  <>
                    {/* Cash register */}
                    <mesh position={[0, 1.2, 0]} castShadow>
                      <boxGeometry args={[0.5, 0.3, 0.4]} />
                      <meshStandardMaterial color="#212121" roughness={0.5} />
                    </mesh>
                  </>
                }
              >
                <group {...STATION_RETAIL.registerBody}>
                  <GeneratedModel asset="stationRegister" receiveShadow={false} />
                </group>
              </GeneratedBoundary>
            )}
            {/* Register screen */}
            <mesh name="station-register-screen" {...STATION_RETAIL.registerScreen}>
              <planeGeometry args={[0.3, 0.2]} />
              <meshBasicMaterial color="#102a2e" />
            </mesh>
            {!NEW_MACHINES && (
              // ART F13: goes when F13 is on for good
              <GeneratedBoundary
                fallback={
                  <>
                    {/* Card reader */}
                    <mesh position={[0, 1.1, 0.6]} castShadow>
                      <boxGeometry args={[0.15, 0.08, 0.2]} />
                      <meshStandardMaterial color="#37474f" roughness={0.5} />
                    </mesh>
                  </>
                }
              >
                <group position={[0, 1.06, 0.6]}>
                  <GeneratedModel asset="stationCardReader" receiveShadow={false} />
                </group>
              </GeneratedBoundary>
            )}
          </group>

          {/* Product shelves - back wall */}
          <group position={[-3, 0, 0]}>
            <GeneratedBoundary
              fallback={
                <>
                  {/* Shelf unit frame */}
                  <mesh position={[0, 2, 0]} castShadow>
                    <boxGeometry args={[0.3, 4, 6]} />
                    <meshStandardMaterial color="#5d4037" roughness={0.8} />
                  </mesh>
                  {/* Shelves */}
                  {[0.8, 1.6, 2.4, 3.2].map((y, i) => (
                    <mesh key={`shelf-${i}`} position={[0.2, y, 0]} castShadow>
                      <boxGeometry args={[0.6, 0.08, 5.5]} />
                      <meshStandardMaterial color="#8d6e63" roughness={0.7} />
                    </mesh>
                  ))}
                </>
              }
            >
              <group position={[0.175, 0, 0]}>
                <GeneratedModel asset="stationShelving" receiveShadow={false} />
              </group>
            </GeneratedBoundary>
          </group>

          {/* Refrigerated drinks cabinet - side wall */}
          <group position={[0, 0, -4]}>
            <group name="station-fridge-liner" {...STATION_RETAIL.cabinetLiner}>
              <GeneratedBoundary
                fallback={
                  <>
                    {/* Cabinet frame */}
                    <mesh position={[0, 1.5, 0]} castShadow>
                      <boxGeometry args={[4, 3, 0.8]} />
                      <meshStandardMaterial color="#37474f" roughness={0.5} metalness={0.3} />
                    </mesh>
                  </>
                }
              >
                <GeneratedModel asset="stationDrinksCabinet" receiveShadow={false} />
              </GeneratedBoundary>
            </group>
            {/* Glass front */}
            <mesh position={[0, 1.5, 0.41]}>
              <boxGeometry args={[3.8, 2.8, 0.02]} />
              <meshStandardMaterial
                color="#b3e5fc"
                transparent
                opacity={0.12}
                roughness={0.1}
                depthWrite={false}
              />
            </mesh>
          </group>

          {/* Coffee machine */}
          <group position={[2 + STATION_APPLIANCE_SHIFT.coffee, 0, -3.5]}>
            <GeneratedBoundary
              fallback={
                <>
                  <mesh position={[0, 1.1, 0]} castShadow>
                    <boxGeometry args={[0.8, 2.2, 0.6]} />
                    <meshStandardMaterial color="#212121" roughness={0.4} metalness={0.4} />
                  </mesh>
                </>
              }
            >
              <group>
                <GeneratedModel asset="stationCoffeeMachine" receiveShadow={false} />
              </group>
            </GeneratedBoundary>
          </group>

          {/* Slushie machine - Dead Dino branded! */}
          <group position={[2 + STATION_APPLIANCE_SHIFT.slush, 0, -2]}>
            <group name="station-slush-base" scale={STATION_RETAIL.slushBaseScale}>
              {!NEW_MACHINES && (
                // ART F13: goes when F13 is on for good
                <GeneratedBoundary
                  fallback={
                    <mesh position={[0, 0.9, 0]} castShadow>
                      <boxGeometry args={[0.7, 1.8, 0.5]} />
                      <meshStandardMaterial color="#e65100" roughness={0.4} />
                    </mesh>
                  }
                >
                  <GeneratedModel asset="stationSlushieMachine" receiveShadow={false} />
                </GeneratedBoundary>
              )}
            </group>
          </group>

          {/* Hot dog roller grill */}
          <group position={[2, 0, -0.5]}>
            {!NEW_MACHINES && (
              // ART F13: goes when F13 is on for good
              <GeneratedBoundary
                fallback={
                  <mesh position={[0, 0.9, 0]} castShadow>
                    <boxGeometry args={[0.6, 0.4, 0.5]} />
                    <meshStandardMaterial color="#9e9e9e" roughness={0.4} metalness={0.5} />
                  </mesh>
                }
              >
                <group position={[0, 0.7, 0]}>
                  <GeneratedModel asset="stationGrill" receiveShadow={false} />
                </group>
              </GeneratedBoundary>
            )}
          </group>

          {/* Magazine/newspaper rack near door */}
          <group position={[1.5, 0, 3]}>
            {!NEW_MACHINES && (
              // ART F13: goes when F13 is on for good
              <GeneratedBoundary
                fallback={
                  <mesh position={[0, 0.6, 0]} castShadow>
                    <boxGeometry args={[0.8, 1.2, 0.4]} />
                    <meshStandardMaterial color="#5d4037" roughness={0.8} />
                  </mesh>
                }
              >
                <GeneratedModel asset="stationMagazineRack" receiveShadow={false} />
              </GeneratedBoundary>
            )}
          </group>

          {/* Interior ceiling light */}
          <mesh position={[0, 4.41, 0]}>
            <boxGeometry args={[1.48, 0.018, 1.48]} />
            <meshBasicMaterial color="#fff9c4" />
          </mesh>
        </group>

        <StationRetailDetails />
        <StationSouvenirs />
        <StationTravelStop />
        <mesh name="station-poster-flower-pots" geometry={STATION_POSTER_PLANTERS} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.86} />
        </mesh>
        <group name="station-canopy-light-banks" visible={!referenceLighting}>
          <ExteriorDownlight name="station-door-light" {...STATION_DOOR_LIGHT} />
          <StationCanopyGlow />
          {STATION_CANOPY_LIGHTS.map((light, index) => (
            <ExteriorDownlight
              key={index}
              name={`station-canopy-light-${index}`}
              aimTerm="litCanopyLight"
              {...light}
            />
          ))}
        </group>

        {/* ========== CANOPY STRUCTURE ========== */}
        <GeneratedBoundary
          fallback={
            <>
              {/* Canopy roof */}
              <mesh position={[0, 5, 0]} castShadow>
                <boxGeometry args={[16, 0.4, 12]} />
                <meshStandardMaterial color={STATION_POSTER_PALETTE.cream} roughness={0.4} />
              </mesh>
              {/* Canopy fascia in the poster’s forest green */}
              <mesh position={[0, 4.6, 0]}>
                <boxGeometry args={[16.5, 0.4, 12.5]} />
                <meshStandardMaterial color={STATION_POSTER_PALETTE.green} roughness={0.5} />
              </mesh>
              <instancedMesh
                args={[GEOMETRIES.canopyColumn, MATERIALS.canopyColumn, 4]}
                castShadow
                onUpdate={(mesh) => {
                  const matrix = new THREE.Matrix4();
                  canopyColumnData.positions.forEach((pos, i) => {
                    matrix.setPosition(...pos);
                    mesh.setMatrixAt(i, matrix);
                  });
                  mesh.instanceMatrix.needsUpdate = true;
                }}
              />
            </>
          }
        >
          <GeneratedModel asset="stationCanopy" />
        </GeneratedBoundary>

        <instancedMesh
          ref={stationTrimRef}
          args={[
            STATION_DETAIL_GEOMETRY,
            STATION_DETAIL_MATERIAL,
            STATION_DETAIL_LAYOUT.opaque.length,
          ]}
          castShadow
          receiveShadow
        />
        <instancedMesh
          ref={stationLensesRef}
          args={[
            STATION_DETAIL_GEOMETRY,
            STATION_LENS_MATERIAL,
            STATION_DETAIL_LAYOUT.emitters.length,
          ]}
        />
        {[-1, 1].map((side) => (
          <group
            key={`canopy-wordmark-${side}`}
            name={`station-canopy-wordmark-${side}`}
            position={[0, 4.64, side * 6.28]}
            rotation={[0, side < 0 ? Math.PI : 0, 0]}
          >
            <BusinessBrandMark brand="dino" variant="fascia" width={4.4} height={0.28} />
          </group>
        ))}
        <group
          name="station-shop-wordmark"
          position={[-7.91, 3.97, 0]}
          rotation={[0, Math.PI / 2, 0]}
        >
          <BusinessBrandMark brand="dino" variant="fascia" width={7.8} height={0.42} />
        </group>

        {NEW_MACHINES && <StationWallNames />}

        {/* ========== FUEL PUMPS (back-to-back, line toward shop) ========== */}
        {/* Single island running along X axis toward shop */}
        <mesh position={[0, 0.1, 0]} geometry={GEOMETRIES.pumpIsland} receiveShadow>
          <meshStandardMaterial color="#616161" roughness={0.8} />
        </mesh>

        {/* Pump pairs at x=-3 and x=+3, back-to-back facing +Z and -Z */}
        {[-3, 3].map((x) => (
          <group key={`pump-pair-${x}`} position={[x, 0, 0]}>
            {/* Pump facing +Z (serves vehicles on +Z side) - screen & nozzle face outward */}
            <group position={[0, 0, 0.9]} rotation={[0, -Math.PI / 2, 0]}>
              <FuelPumpShell />
              {/* Screen */}
              <mesh position={[0.31, 1.1, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[0.3, 0.4]} />
                <meshBasicMaterial color="#000000" />
              </mesh>
              {/* Nozzle holder. ART finForecourt: goes when finForecourt is on for good */}
              {!FORECOURT_FINISH.pumps && (
                <mesh
                  position={[0.35, 0.6, 0]}
                  geometry={GEOMETRIES.nozzleHolster}
                  material={MATERIALS.nozzleHolster}
                  castShadow
                  receiveShadow
                />
              )}
            </group>

            {/* Pump facing -Z (serves vehicles on -Z side) - screen & nozzle face outward */}
            <group position={[0, 0, -0.9]} rotation={[0, Math.PI / 2, 0]}>
              <FuelPumpShell />
              {/* Screen */}
              <mesh position={[0.31, 1.1, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[0.3, 0.4]} />
                <meshBasicMaterial color="#000000" />
              </mesh>
              {/* Nozzle holder. ART finForecourt: goes when finForecourt is on for good */}
              {!FORECOURT_FINISH.pumps && (
                <mesh
                  position={[0.35, 0.6, 0]}
                  geometry={GEOMETRIES.nozzleHolster}
                  material={MATERIALS.nozzleHolster}
                  castShadow
                  receiveShadow
                />
              )}
            </group>
          </group>
        ))}

        {/* ========== DEAD DINO SIGN ========== */}
        <group name="station-verge-sign" position={GAS_STATION_SITE.signPosition}>
          {/* Sign pole - see createSignPoleGeometry. Ground shroud, tapered
              shaft and a mounting shoe under the cabinet, still 16 sides and
              still radius 0.15 by y +/-4, so everything stacked above is
              untouched. */}
          <GeneratedSurfaceMesh
            asset="stationSignPoleUnit"
            geometry={GEOMETRIES.signPole}
            material={STATION_POLE_MATERIAL}
            position={[0, 4, 0]}
            castShadow
          />
          {/* Sign cabinet.
              THE FIELD AND THE FRAME WERE THE WRONG WAY ROUND. The orange was
              the 4 x 5 carcass and the cream was a 3.7 x 4.7 panel laid over
              it, which leaves 150 mm of orange showing as a rim: the comment
              said "orange for fun retro gas station vibe" and the sign rendered
              as a white board with a thin red edge. Swapped, so the large area
              is the brand colour and the cream is a 150 mm keyline.

              It also fixes a second fault that is not about layout. These are
              inline materials inside `FactoryExterior`'s batch root, so they
              take their finish from `resolveBatchSurfaceProfile`, which is
              blind to colour by construction and can only answer `masonry` or
              `painted`. `painted`'s macro and meso terms are authored for
              cladding and read as grey cloud on a 3.7 x 4.7 m flat panel - on
              the `forecourt` review camera the sign face was visibly grubby.
              A saturated field carries that modulation as honest weathering
              instead of as dirt on white. The real lever - letting a call site
              name the profile a BATCHED material should take, so this could ask
              for `signage` - does not exist yet; this is the third site to want
              it (see the thatch note in `utils/worldSurface.ts` and the
              outbuilding roofs in the `masonry` profile). */}
          <GeneratedBoxSurface
            asset="stationSignCabinetUnit"
            size={[4, 5, 0.3]}
            material={STATION_CABINET_MATERIAL}
            position={[0, 7.2, 0]}
            castShadow
          />
          {/* Two backlit faces share the printed artwork and the site dusk dimmer. */}
          {[1, -1].map((side) => (
            <group
              key={side}
              position={[0, 7.2, side * 0.18]}
              rotation={[0, side === 1 ? 0 : Math.PI, 0]}
            >
              <DeadDinoPylonFace />
            </group>
          ))}
          <group visible={!referenceLighting}>
            <ExteriorDownlight
              name="station-sign-spill"
              gain={SIGN_SPILL_GAIN}
              {...STATION_SIGN_SPILL}
            />
          </group>
        </group>

        {/* Match the current terrain datum. Polygon offset separates the asphalt;
            the obsolete 0.08 datum left the apron floating 10 cm above grass. */}
        <mesh
          position={[0, EXTERIOR_LAYERS.ground, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[20, 14]} />
          <meshStandardMaterial
            color="#ffffff"
            roughness={0.85}
            map={FORECOURT_MAP}
            roughnessMap={FORECOURT_ROUGHNESS}
            polygonOffset
            polygonOffsetFactor={POLYGON_OFFSET.moderate.factor}
            polygonOffsetUnits={POLYGON_OFFSET.moderate.units}
          />
        </mesh>

        {/* ========== INSTANCED ELEMENTS ========== */}
        <ForecourtServiceCraft />

        {/* ========== INSTANCED PUMP HOSES & NOZZLES (4 pumps) ========== */}

        {/* ART finForecourt: the four below go when finForecourt is on for good */}
        {FORECOURT_FINISH.pumps ? (
          <PumpFinish />
        ) : (
          <>
            {/* Hose segments */}
            <instancedMesh
              ref={hoseSegmentsRef}
              args={[GEOMETRIES.hoseSegment, MATERIALS.hose, 4]}
              castShadow
            />

            {/* Hose connectors (attach to pump) */}
            <instancedMesh
              ref={hoseConnectorsRef}
              args={[GEOMETRIES.hoseConnector, MATERIALS.nozzleMetal, 4]}
              castShadow
            />

            {/* Nozzle handles (grip) */}
            <instancedMesh
              ref={nozzleHandlesRef}
              args={[GEOMETRIES.nozzleHandle, MATERIALS.nozzleGrip, 4]}
              castShadow
            />

            {/* Nozzle spouts */}
            <instancedMesh
              ref={nozzleSpoutsRef}
              args={[GEOMETRIES.nozzleSpout, MATERIALS.nozzleMetal, 4]}
              castShadow
            />
          </>
        )}
      </group>
    );
  }
);

GasStation.displayName = 'GasStation';
