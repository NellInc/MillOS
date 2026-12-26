import { GeneratedBoundary } from '../models/GeneratedModel';
import { GeneratedGeometrySurface } from '../models/GeneratedGeometrySurface';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { applySeasonGrowth, applySeasonRoofs } from '../../shaders/seasonShade';
import { injectCloudShadow } from '../../shaders/skyClouds';
import { bakeTownLight, townShading } from './townLight';
import { createColorDataTexture } from '../../utils/textureGenerator';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getExteriorLampLevel } from '../exterior/ExteriorLighting';
import { sampleAtmosphere } from '../../simulation/atmosphere';
import { LIVE_SKY } from '../../simulation/liveSky';
import { sampleFoothillGroundHeight } from './foothillGround';
import { artOn } from '../../runtime/artSwitches';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import {
  ATM_HAZE_WARM,
  END_HILLS,
  HILL_BACKDROP_AIR_GLSL,
  addHillDressPatches,
  hillDressLayout,
  hillSownAt,
} from './hillCountry';
import { firShadePatches, HILL_SHADE_JOINED } from './hillShade';
import { buildPlantations } from './hillWoods';
import { buildHillGrove } from './hillGrove';
import { MOOR_RANGE } from './moorRange';
import {
  TOWN_CROWN,
  TOWN_LAMP,
  buildHillTown,
  createHillFoliageMaterial,
  createHillTownMaterial,
} from './hillTown';
import {
  buildHillStreet,
  laneRadius,
  frontBays,
  doorBay,
  doorCenter,
  buildHillTownTrim,
  createTownTree,
  makeOrchardSpray,
  makeHillSash,
} from './hillTown';
import { buildTerraces } from './hillTerraces';
import { applyTownEvening, setTownHour } from './townEvening';
import { composeWorldSurface } from '../../utils/worldSurface';
import {
  RIDGE_ALPINE_PROFILE,
  RIDGE_ANCHORED_AERIAL,
  RIDGE_ANCHORED_AERIAL_SPAN,
  getRidgeClearAir,
} from './OptimizedSkySystem';

export interface NearCityBuildingSpec {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly yaw: number;
  readonly tone: number;
  readonly roofStyle: number;
  readonly districtBand: number;
  /** 0 tower, 1 mid-rise slab, 2 terrace row. */
  readonly massing: number;
  /** Pitched roofs: 0 gable end to the site, 1 ridge along the facade. */
  readonly ridgeAxis: number;
  /** Foot of the walls: the highest ground under the footprint, so no hill is inside them. */
  readonly baseY: number;
  /** The lowest ground under the footprint, which the stone plinth reaches down to. */
  readonly footingY: number;
  /** 1 for the church tower, roofed with a spire (formed town only). */
  readonly spire: number;
}

/**
 * THE TOWN AS BUILT FORM (term `atmCityForm`, judge #1: "a flat card").
 *
 * Every lot was turned square-on to the mill (`yaw = atan2(-x, -z)`), so from
 * the site each building showed one wall, every wall one normal and one light:
 * at noon the sun stands south and all of them were in the same shade. Turned
 * off that line by up to a quarter turn, lots show two walls lit differently,
 * and which one is lit changes with the hour. A church tower with a spire
 * (lot 22, mid-town) and a mill stack break the roofline. Windows vary pane
 * by pane and lose contrast with distance; trees are clumps of crowns, not
 * spheres; the street rows stand in air by how far back the row is.
 */
export const NEAR_CITY_FORM = {
  /** Most a lot turns off facing the mill (rad): terraces, slabs, towers. */
  turn: [0.14, 0.32, 0.45],
  churchLot: 22,
  /** Church tower: footprint (m), wall height (m), spire rise (m) and fin thickness (m). */
  church: { side: 5.2, height: 18, spireRise: 9, finThickness: 0.75 },
  /** A mill chimney on the first flat-roofed lot of the back row: height (m), side (m). */
  millStack: [15, 1.3],
} as const;

const deterministicNoise = (index: number, channel: number): number => {
  const value = Math.sin(index * 91.731 + channel * 37.117 + 8.913) * 43758.5453;
  return value - Math.floor(value);
};

/** A compact, world-anchored hill town on the eastern foothills. */
export const buildNearCitySpecs = (
  count = 42,
  groundAt: (x: number, z: number) => number = sampleFoothillGroundHeight,
  formed = false
): NearCityBuildingSpec[] =>
  Array.from({ length: count }, (_, index) => {
    const districtBand = index % 3;
    const buildingsInBand = Math.ceil(count / 3);
    const positionInBand = Math.floor(index / 3);
    const progress = buildingsInBand <= 1 ? 0.5 : positionInBand / (buildingsInBand - 1);
    const left = -0.56,
      right = 0.16;
    const step = (right - left) / Math.max(1, buildingsInBand - 1);
    // Out on the eastern foothills, 350-384 m from the mill, well clear of the
    // river's east bank: the town reads as a hill town across the valley. Each
    // building stands on the hill surface under its lowest corner, so no
    // corner hangs in the air and the slope takes the uphill side.
    // Working if every footprint sample is at or above the base.
    const radius = 350 + districtBand * 14 + deterministicNoise(index, 0) * 6;
    // About one lot in seven rises well over its neighbours: at one in
    // fourteen and 6 m the town read through the glazing as one flat card
    // with a level roofline (packing, 2026-12-11).
    const landmark = deterministicNoise(index, 1) > 0.86;
    // A town is towers, mid-rise slabs and terraces. One tall gable-ended
    // tower repeated 27 of 42 times read as a single asset stamped along the
    // skyline (packing, final-med-12). The bands keep their order; only the
    // massing within each lot varies.
    // Working if the packing skyline mixes long eaves, gable ends and flat tops.
    const massingRoll = deterministicNoise(index, 18);
    const church = formed && index === NEAR_CITY_FORM.churchLot;
    const massing = church ? 0 : massingRoll < 0.34 ? 0 : massingRoll < 0.68 ? 1 : 2;
    const shape = deterministicNoise(index, 3);
    const rise = deterministicNoise(index, 2);
    const [width, depth, height] = church
      ? [NEAR_CITY_FORM.church.side, NEAR_CITY_FORM.church.side, NEAR_CITY_FORM.church.height]
      : massing === 0
        ? [5.5 + shape * 3, 5.5 + deterministicNoise(index, 4) * 3, 12 + rise * 9]
        : massing === 1
          ? [12 + shape * 4, 7 + deterministicNoise(index, 4) * 3, 8.5 + rise * 5]
          : [13 + shape * 5, 6 + deterministicNoise(index, 4) * 2, 6.5 + rise * 3];
    const roofStyle = church
      ? 0
      : massing === 2
        ? Math.floor(deterministicNoise(index, 7) * 2)
        : Math.floor(deterministicNoise(index, 7) * 3);
    // Keep the inward corners of every plinth in its own angular plot.
    // Unbounded jitter merged seven pairs of houses, burying 70 windows.
    // Keep the plot centre fixed when the church replaces a wider terrace.
    const reserved = index === NEAR_CITY_FORM.churchLot;
    const lotWidth = reserved ? Math.max(width, 18) : width;
    const lotDepth = reserved ? Math.max(depth, 9) : depth;
    const occupied = Math.atan2(lotWidth / 2 + 0.65, radius - lotDepth / 2 - 0.65);
    const spread = Math.max(0, Math.min(0.0225, step / 2 - occupied));
    const angle =
      THREE.MathUtils.lerp(left, right, progress) + (2 * deterministicNoise(index, 6) - 1) * spread;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const yaw =
      Math.atan2(-x, -z) +
      (formed ? (deterministicNoise(index, 40) * 2 - 1) * NEAR_CITY_FORM.turn[2 - massing] : 0);
    // Seated at its lowest corner, the uphill side sank 1.3-4.4 m and the hill
    // cut across the ground floors. The walls start above the highest ground
    // under the footprint and a stone plinth takes the slope, as a hill town is
    // built. Working if no ground rises inside a wall and no plinth hangs in air.
    const ground = nearCityGroundSamples({ x, z, width, depth, yaw }).map(([px, pz]) =>
      groundAt(px, pz)
    );
    const baseY = Math.max(...ground);
    const footingY = Math.min(...ground);
    return {
      x,
      z,
      width,
      depth,
      // The plinth takes the slope, so the walls keep their authored height.
      // Up to 9 m, never past 1.55 x its width: a lifted lot must not become
      // one more thin tower of the kind that once repeated across the skyline.
      height: church
        ? height
        : height +
          districtBand * 1.25 +
          (landmark ? Math.max(0, Math.min(9, width * 1.55 - height - districtBand * 1.25)) : 0),
      yaw,
      tone: deterministicNoise(index, 5),
      roofStyle,
      districtBand,
      massing,
      // Terraces and slabs carry their ridge along the street; towers mostly
      // turn a gable or hip to the site.
      ridgeAxis: deterministicNoise(index, 19) < (massing === 0 ? 0.3 : 0.85) ? 1 : 0,
      baseY,
      footingY,
      spire: church ? 1 : 0,
    };
  });

/** The four corners and centre of a building's footprint, in world x/z. */
export function nearCityFootprint(building: {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly yaw: number;
}): Array<[number, number]> {
  const cos = Math.cos(building.yaw),
    sin = Math.sin(building.yaw);
  return [
    [-0.5, -0.5],
    [-0.5, 0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [0, 0],
  ].map(([u, v]) => [
    building.x + u * building.width * cos + v * building.depth * sin,
    building.z - u * building.width * sin + v * building.depth * cos,
  ]);
}

/**
 * A 5 x 5 grid over a building's footprint, edges and corners included, in
 * world x/z. The corners alone missed ground rising between them.
 */
export function nearCityGroundSamples(building: {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly yaw: number;
}): Array<[number, number]> {
  const cos = Math.cos(building.yaw),
    sin = Math.sin(building.yaw);
  const samples: Array<[number, number]> = [];
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const u = i / 4 - 0.5;
      const v = j / 4 - 0.5;
      samples.push([
        building.x + u * building.width * cos + v * building.depth * sin,
        building.z - u * building.width * sin + v * building.depth * cos,
      ]);
    }
  return samples;
}

/** Closed shared gable volume. The eaves sit just inside the actual wall top.
 * Working if the roof rays seal both slopes and ends without an extra light or texture.
 */
export function createNearCityPitchedRoof(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5],
      3
    )
  );
  geometry.setIndex([0, 2, 1, 3, 4, 5, 0, 1, 3, 1, 4, 3, 0, 3, 2, 3, 5, 2, 1, 2, 4, 2, 5, 4]);
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  flat.computeVertexNormals();
  flat.computeBoundingBox();
  flat.computeBoundingSphere();
  return flat;
}
/** Rise scales with the span the rafters actually cross. */
export const nearCityRoofRise = (building: NearCityBuildingSpec): number =>
  building.spire
    ? NEAR_CITY_FORM.church.spireRise
    : THREE.MathUtils.clamp(
        (building.ridgeAxis === 1 ? building.depth : building.width) *
          (building.roofStyle === 0 ? 0.32 : 0.2),
        1.5,
        3.6
      );

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_PITCHED_ROOF = createNearCityPitchedRoof();
const CITY_BODY_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  emissive: '#000000',
  emissiveIntensity: 0,
  roughness: 0.86,
  metalness: 0.04,
  // setColorAt supplies instanceColor. UNIT_BOX has no vertex colour attribute;
  // enabling vertexColors additionally multiplies the authored palette by zero.
  vertexColors: false,
});
// Dressed stone under each building, taking the slope (buildNearCitySpecs).
// '#857d70' was 0.23 linear, four times the pasture and woodland around it, so
// every plinth drew a pale rule along the hill under its building (receiving,
// runtime-triage-20261106). Weathered, earth-stained stone sits in the slope.
const CITY_PLINTH_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#6c6858',
  roughness: 0.95,
  metalness: 0,
});
/** Plinth margin beyond the walls, and how far it runs into the ground. */
const PLINTH_MARGIN = 0.35;
const PLINTH_BURY = 1;
const CITY_ROOF_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#666d6c',
  roughness: 0.74,
  metalness: 0.08,
});
const CITY_PITCHED_ROOF_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  roughness: 0.78,
  metalness: 0.03,
});
// Weathered slate, muted terracotta, dark chestnut tile and deep blue-slate.
const CITY_PITCHED_ROOF_COLOURS = [
  new THREE.Color('#425260'),
  new THREE.Color('#704034'),
  new THREE.Color('#454952'),
  new THREE.Color('#383f46'),
] as const;
// A sash and both shutters in two triangles. The saved triangles pay
// for the solid gables, chimneys and lanterns along the roofline.
export const UNIT_SASH = new THREE.PlaneGeometry(1.48, 2.14);
const CITY_TRIM_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.83,
  metalness: 0.035,
});
const CITY_WINDOW_MATERIAL = new THREE.MeshStandardMaterial({
  ...makeHillSash(),
  emissive: '#ffb44c',
  emissiveIntensity: 0,
  roughness: 0.47,
  metalness: 0.03,
  envMapIntensity: 0.18,
});
const CITY_MECHANICAL_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#7a8483',
  roughness: 0.7,
  metalness: 0.18,
});
const CITY_STACK_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#58605f',
  roughness: 0.58,
  metalness: 0.28,
});
// Natural limestone, warm render, muted brick, ochre and stone tones that settle into dusk.
const CITY_BODY_COLOURS = [
  new THREE.Color('#944f40'),
  new THREE.Color('#784138'),
  new THREE.Color('#61777a'),
  new THREE.Color('#a45f4d'),
  new THREE.Color('#d4cbbb'),
  new THREE.Color('#683b34'),
  new THREE.Color('#87544c'),
  new THREE.Color('#e5dfd1'),
] as const;

// Street trees and garden groves among the lots and along the town's foot.
const CITY_TREE_MATERIAL = new THREE.MeshStandardMaterial({
  map: makeOrchardSpray(),
  alphaTest: 0.35,
  roughness: 1,
  metalness: 0,
  // Both crowns carry a colour attribute (the sphere's is white), so the
  // instance colour is never multiplied by an absent attribute's zero.
  vertexColors: true,
});
const CITY_TREE_COLOURS = [
  new THREE.Color('#588550'),
  new THREE.Color('#c7b339'),
  new THREE.Color('#386458'),
  new THREE.Color('#eba739'),
] as const;

/**
 * ATMOSPHERE FROM THE HILL THE TOWN STANDS ON.
 *
 * The town sat under the scene's FogExp2 (density 0.002 in clear air), about
 * 1 - exp(-(0.002 * 370)^2) = 0.42 of fog colour at 370 m. The foothill it is
 * built on is the anchored ridge shader, which ignores scene fog and takes
 * `RIDGE_ANCHORED_AERIAL` instead: 0.1 to 0.2 over 250-390 m, capped in clear
 * air at the far range's lower band (0.32 x 0.55 = 0.18). So every building
 * carried more than twice its own hillside's air and read as a pale paper strip
 * hovering over a darker, clearer hill (packing top centre, receiving top left,
 * runtime-triage-20261106). The town now takes the hill's own per-channel term
 * from the same shared uniforms, against the same colour (fog.color is lerped
 * to the ridge inscatter each frame), and its walls darken toward their foot so
 * they meet the slope instead of standing on a lit edge.
 * Working if, in one frame, a wall's haze matches the hill beside it.
 */
export const NEAR_CITY_AERIAL = {
  /** Albedo kept at the very foot of a wall or plinth (contact shade). */
  contactShade: 0.5,
  /** Metres above the instance's lowest face over which the shade recovers. */
  contactMetres: [0.6, 3.4],
} as const;
const ATM_COUNTRY = visualTerm('atmCountry');
const ATM_CITY_FORM = visualTerm('atmCityForm');
export const NEAR_CITY_ROW_AIR = { from: 352, to: 386, air: 0.22 } as const;
const NEAR_CITY_FORM_GLSL = {
  paneFade: '0.6',
  paneFadeFrom: '330.0',
  paneFadeTo: '460.0',
  rowAirFrom: NEAR_CITY_ROW_AIR.from.toFixed(1),
  rowAirTo: NEAR_CITY_ROW_AIR.to.toFixed(1),
  rowAir: NEAR_CITY_ROW_AIR.air.toFixed(2),
} as const;

export const NEAR_CITY_AERIAL_CACHE_KEY = 'millos-near-city-aerial-v9';
const townAtlas = { value: null as THREE.DataTexture | null };
const townStrength = visualTerm('hillTownLight');
const CITY_CLEAR_AIR = { value: 1 };
const CITY_RAIN = { value: 0 };
function cityWeather(weather: Parameters<typeof sampleAtmosphere>[2]) {
  CITY_CLEAR_AIR.value = nearCityClearAir(weather);
  CITY_RAIN.value = weather === 'storm' ? 1 : weather === 'rain' ? 0.78 : 0;
}
const nearCityClearAir = (weather: Parameters<typeof sampleAtmosphere>[2]): number =>
  getRidgeClearAir(sampleAtmosphere(0, 12, weather).cloudCoverage);

function applyNearCityAerial(
  material: THREE.MeshStandardMaterial,
  contact: boolean,
  kind = 0
): void {
  const contactStrength = { value: contact ? 1 : 0 };
  if (material === CITY_BODY_MATERIAL) kind = 1;
  if (material === CITY_PITCHED_ROOF_MATERIAL) kind = 2;
  if (material === CITY_TREE_MATERIAL) kind = 3;
  if (material === CITY_TRIM_MATERIAL || material === CITY_PLINTH_MATERIAL) kind = 4;
  const windowMode = { value: material === CITY_WINDOW_MATERIAL ? 1 : 0 };
  const [run0, run1] = RIDGE_ANCHORED_AERIAL.run;
  const [d0, d1] = RIDGE_ANCHORED_AERIAL.distances;
  material.onBeforeCompile = (shader) => {
    injectCloudShadow(shader);
    shader.uniforms.uTownKind = { value: kind };
    shader.uniforms.uTownStrength = townStrength;
    shader.uniforms.uTownLight = townAtlas;
    shader.uniforms.uCityAerial = RIDGE_ANCHORED_AERIAL_SPAN;
    shader.uniforms.uCityClearAir = CITY_CLEAR_AIR;
    shader.uniforms.uTownRain = CITY_RAIN;
    shader.uniforms.uCityContact = contactStrength;
    shader.uniforms.uCityWindowMode = windowMode;
    shader.uniforms.uAtmCountry = ATM_COUNTRY;
    shader.uniforms.uAtmHillAir = visualTerm('atmHillAir');
    shader.uniforms.uAtmHazeWarm = ATM_HAZE_WARM;
    shader.uniforms.uAtmCityForm = ATM_CITY_FORM;
    shader.vertexShader = `varying float vCityRadius;
 varying vec2 vBank;
      varying vec3 vTownPosition;
      varying float vTownHead;
      varying float vCityLift;\nvarying float vCityWinSeed;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vBank=uv;
      #ifdef USE_INSTANCING
        vTownPosition=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        vTownHead=(0.5-position.y)*length(instanceMatrix[1].xyz);
        // Metres above the instance's lowest face (unit box, y -0.5 to 0.5).
        vCityLift = (position.y + 0.5) * length(instanceMatrix[1].xyz);
        vCityWinSeed = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        // The lot's distance from the mill, which says which street row it is in.
        vCityRadius = length((modelMatrix * instanceMatrix[3]).xz);
      #else
        vTownPosition=(modelMatrix*vec4(position,1.)).xyz;
        vTownHead=1000.;
        vCityLift = 1000.0;
        vCityWinSeed = 0.5;
        vCityRadius = length((modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz);
      #endif`
    );
    shader.fragmentShader = `uniform vec3 uCityAerial;
      uniform float uAtmCountry;
      uniform float uAtmHillAir;
      uniform float uAtmHazeWarm;
      uniform float uAtmCityForm;
      varying float vCityRadius;
      varying vec3 vTownPosition;
      varying float vTownHead;
      uniform sampler2D uTownLight;
      varying vec2 vBank;
      uniform float uTownKind, uTownStrength, uTownRain;
      uniform float uCityClearAir;
      uniform float uCityContact;
      uniform float uCityWindowMode;
      varying float vCityLift;
      varying float vCityWinSeed;\n${shader.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(1.0, mix(${NEAR_CITY_AERIAL.contactShade.toFixed(2)}, 1.0,
          smoothstep(${NEAR_CITY_AERIAL.contactMetres[0].toFixed(2)}, ${NEAR_CITY_AERIAL.contactMetres[1].toFixed(2)}, vCityLift)),
          uCityContact);
        // Panes (atmCityForm): some dark, some catching the sky, and the
        // rhythm fading into the wall with distance. One dark blue-grey on
        // every pane printed as a regular grid of dots on a card.
        if (uCityWindowMode > 0.5) {
          vec3 cityPane = diffuseColor.rgb * mix(0.75, 2.6, fract(vCityWinSeed * 5.31));
          cityPane = mix(cityPane, vec3(0.2, 0.19, 0.17),
            ${NEAR_CITY_FORM_GLSL.paneFade} * smoothstep(${NEAR_CITY_FORM_GLSL.paneFadeFrom}, ${NEAR_CITY_FORM_GLSL.paneFadeTo}, length(vViewPosition)));
          diffuseColor.rgb = mix(diffuseColor.rgb, cityPane, uAtmCityForm);
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uCityWindowMode > 0.5) {
          float winLit = step(0.32, vCityWinSeed);
          float winTone = fract(vCityWinSeed * 17.31);
          float winLevel = mix(0.08, mix(0.52, 1.24, fract(vCityWinSeed * 9.73)), winLit);
          vec3 winTint = mix(vec3(1.18, 0.72, 0.40), vec3(1.14, 1.02, 0.80), winTone);
          // Room-specific curtain openings and pools of lamplight. Resolve
          // back to the mean radiance once the panes become subpixel.
          vec2 pane=vBank-vec2(.5);
          float aperture=.19+.27*fract(vCityWinSeed*31.49);
          float drape=smoothstep(aperture-.05,aperture+.02,abs(pane.x)+.12*pane.y);
          vec2 lamp=pane-vec2(.42*(winTone-.5),-.19);
          float wash=exp(-8.*dot(lamp,lamp));
          float resolved=1.-smoothstep(.12,.47,max(fwidth(pane.x),fwidth(pane.y)));
          totalEmissiveRadiance *= winTint * winLevel * mix(1.,(.94+.58*wash)*(1.-.56*drape),resolved*winLit*uTownStrength);
        }`
      )
      .replace('#include <opaque_fragment>', townShading + '\n#include <opaque_fragment>')
      .replace(
        '#include <fog_fragment>',
        `// Lit as farmed country (atmCountry, hillCountry.ts), the hill takes the
        // scene fog, and so does the town on it: one air for both.
        if (uAtmCountry > 0.5) {
        #include <fog_fragment>
        ${HILL_BACKDROP_AIR_GLSL}
        // Each street back stands in a little more air, so the three bands
        // layer instead of printing as one card. Keyed on the camera, the
        // three rows stood in one air from any camera far from the town;
        // keyed on the row (atmCityForm), they layer from every camera.
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor,
          mix(smoothstep(345.0, 405.0, length(vFogViewPosition)) * 0.14,
            smoothstep(${NEAR_CITY_FORM_GLSL.rowAirFrom}, ${NEAR_CITY_FORM_GLSL.rowAirTo}, vCityRadius) * ${NEAR_CITY_FORM_GLSL.rowAir},
            uAtmCityForm) * uAtmHillAir);
        } else {
        #ifdef USE_FOG
        // The anchored ridge's distance haze (OptimizedSkySystem ridge shader).
        // Radial view distance from atmosphericFog's varying, as the ridge's
        // vRidgeDistance is (three's vFogDepth is replaced there).
        float cityRun = clamp((length(vFogViewPosition) - ${d0.toFixed(1)}) / ${(d1 - d0).toFixed(1)},
          ${run0.toFixed(2)}, ${run1.toFixed(2)});
        float cityAerial = min(uCityAerial.z * mix(${RIDGE_ALPINE_PROFILE.lowBandAerial.toFixed(2)}, 1.0, 1.0 - uCityClearAir),
          max(0.0, mix(uCityAerial.x, uCityAerial.y, cityRun)));
        // The tree line has its own low layer of blue air. Let the lit tips
        // break through it; the thickness follows the viewing distance.
        float hollow=smoothstep(383.,454.,length(vTownPosition.xz))
          *(1.-smoothstep(30.,65.,vTownPosition.y))*smoothstep(64.,245.,length(vFogViewPosition));
        vec3 airTown=fogColor*vec3(.66,.84,1.12);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,airTown,.28*hollow*uTownStrength);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor,
          clamp(cityAerial * vec3(0.80, 1.00, 1.20), 0.0, 1.0));
        #endif
        }`
      );
  };
  material.customProgramCacheKey = () => NEAR_CITY_AERIAL_CACHE_KEY;
}
applyNearCityAerial(CITY_BODY_MATERIAL, true);
applyNearCityAerial(CITY_PLINTH_MATERIAL, true);
applyNearCityAerial(CITY_ROOF_MATERIAL, false);
applyNearCityAerial(CITY_PITCHED_ROOF_MATERIAL, false);
applySeasonRoofs(CITY_PITCHED_ROOF_MATERIAL);
applyNearCityAerial(CITY_WINDOW_MATERIAL, false);
applyNearCityAerial(CITY_MECHANICAL_MATERIAL, false);
applyNearCityAerial(CITY_STACK_MATERIAL, false);
applyNearCityAerial(CITY_TREE_MATERIAL, false);
applyNearCityAerial(CITY_TRIM_MATERIAL, false);

// Install the finish last. Assigning the aerial hook over the earlier
// masonry hook left the material marked as treated with no surface shader.
export const NEAR_CITY_MASONRY = [
  CITY_PLINTH_MATERIAL,
  CITY_ROOF_MATERIAL,
  CITY_PITCHED_ROOF_MATERIAL,
] as const;
for (const material of NEAR_CITY_MASONRY)
  composeWorldSurface(material, 'masonry', {
    cacheKey: `${NEAR_CITY_AERIAL_CACHE_KEY}-stone-v1`,
  });

// finHills: spruce, dark and of one age; the teal and the gold go when it is on for good.
const UPLAND_COLOURS = (
  MOOR_RANGE
    ? ['#2c4632', '#334f38', '#283f30', '#38533c']
    : ['#446b60', '#547d61', '#30656b', '#336254', '#998e41']
).map((tone) => new THREE.Color(tone));

// Three different needle fans grow through each other. They stay in world
// space rather than turning to face the camera. The coloured, opaque texels
// of a branch shade both sides; no blended layers or extra shadow draw.
function makeFirAtlas() {
  const width = 128,
    height = 256,
    stride = width * 3;
  const pixels = new Uint8Array(stride * height * 4);
  // Pad with needle colour, so a mip's transparent texels cannot ink its edges.
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 173;
    pixels[i + 1] = 184;
    pixels[i + 2] = 169;
  }
  for (let view = 0; view < 3; view++) {
    const stroke = (x: number, y: number, u: number, v: number, thick: number, light: number) => {
      const length = Math.max(1, Math.ceil(Math.hypot(u - x, v - y)));
      for (let step = 0; step <= length; step++) {
        const t = step / length,
          radius = thick * (1 - 0.78 * t) + 0.7;
        const cx = x + (u - x) * t,
          cy = y + (v - y) * t;
        const value = Math.min(252, light + t * 32);
        for (
          let row = Math.max(0, Math.floor(cy - radius));
          row <= Math.min(height - 1, cy + radius);
          row++
        ) {
          const span = Math.sqrt(Math.max(0, radius * radius - (row - cy) ** 2));
          for (
            let col = Math.max(0, Math.ceil(cx - span));
            col <= Math.min(width - 1, cx + span);
            col++
          ) {
            const k = 4 * (view * width + col + row * stride);
            pixels[k] = value;
            pixels[k + 1] = value;
            pixels[k + 2] = value * 0.96;
            pixels[k + 3] = 255;
          }
        }
      }
    };
    const sway = 5 * (view - 1);
    stroke(64, 1, 64 + sway, 253, 3.5, 113);
    for (let j = 0; j < 42; j++) {
      const index = view * 53 + j;
      const lift = (j + deterministicNoise(index, 1)) / 42;
      const side = j % 2 ? -1 : 1;
      const y = 60 + lift * 184;
      const x = 64 + (y / 251) * sway;
      // A narrow leader and scalloped shelves of foliage. Thin both twigs
      // and boughs as they approach the top, or the upper mip becomes a club.
      const crown = 1 - lift * lift * 0.46 - 0.48 * lift;
      const run = 52 * crown * (0.52 + 0.61 * deterministicNoise(index, 2));
      const fall = run * (0.29 + 0.54 * deterministicNoise(index, 3));
      const sun = 126 + 78 * lift + 52 * deterministicNoise(index, 4);
      stroke(x, y, x + run * side, y - fall, 1.0 + 2.6 * crown, sun - 26);
      for (let k = 0; k < 9; k++) {
        const t = (k + 0.25) / 9;
        const size = (0.21 + 1.16 * crown) * (1 - t * 0.39);
        const bx = x + side * t * run,
          by = y - t * fall;
        const kick = deterministicNoise(index, k + 5);
        stroke(
          bx,
          by,
          bx + side * (4 + 6 * kick) * size,
          by + (kick - 0.48) * 13 * size,
          2.24 * size,
          sun + kick * 28
        );
      }
    }
  }
  const atlas = createColorDataTexture(pixels, stride, height);
  atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
  atlas.anisotropy = 2;
  return atlas;
}
export const NEAR_CITY_CROWN_CLUMPS = [
  [0, 0.3, 0, 0.62],
  [0.42, -0.12, 0.16, 0.52],
  [-0.3, -0.06, 0.38, 0.5],
  [-0.12, -0.2, -0.44, 0.48],
] as const;
export function createNearCityCloudCrown(): THREE.BufferGeometry {
  const parts = NEAR_CITY_CROWN_CLUMPS.map(([x, y, z, r], index) => {
    const ico = new THREE.IcosahedronGeometry(1, 1);
    ico.deleteAttribute('uv');
    ico.deleteAttribute('normal');
    const clump = mergeVertices(ico, 1e-4);
    ico.dispose();
    const position = clump.getAttribute('position');
    const colour = new Float32Array(position.count * 3);
    for (let v = 0; v < position.count; v++) {
      // A lumpy skin: each vertex pushed in or out by up to 12%.
      const jitter = 1 + (deterministicNoise(index * 97 + v, 41) - 0.5) * 0.24;
      const px = position.getX(v) * r * jitter + x,
        py = position.getY(v) * r * jitter + y,
        pz = position.getZ(v) * r * jitter + z;
      position.setXYZ(v, px, py, pz);
      // Dark under the crown and toward its core, open sky on its top.
      const shade =
        (0.55 + 0.45 * THREE.MathUtils.smoothstep(py, -0.75, 0.7)) *
        (0.8 + 0.2 * Math.min(1, Math.hypot(px, pz) / 0.7));
      colour.set([shade, shade, shade], v * 3);
    }
    clump.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    clump.computeVertexNormals();
    return clump;
  });
  // The clumps stop short of the buried fifth the sphere filled: a trunk
  // carries them down into the ground, so no crown floats.
  const trunk = new THREE.BoxGeometry(0.14, 0.62, 0.14);
  trunk.translate(0, -0.74, 0);
  trunk.deleteAttribute('uv');
  trunk.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(
      new Float32Array(trunk.getAttribute('position').count * 3).fill(0.4),
      3
    )
  );
  parts.push(trunk);
  const crown = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  crown.computeBoundingSphere();
  return crown;
}
const CLOUD_TREE_CROWN = createNearCityCloudCrown();
const UPLAND_NEEDLES = new THREE.MeshStandardMaterial({
  map: makeFirAtlas(),
  alphaTest: 0.43,
  roughness: 1,
});
applyNearCityAerial(UPLAND_NEEDLES, false, 5);
applySeasonGrowth(UPLAND_NEEDLES, 'needle');

// Outward, tilted normals on each side keep skylight on the crown, even
// looking uphill. Twelve triangles per tree, shared across the whole valley.
export const UPLAND_FIR = (() => {
  const positions: number[] = [],
    indices: number[] = [],
    normals: number[] = [],
    uv: number[] = [];
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI) / 3,
      dx = Math.cos(angle),
      dz = Math.sin(angle);
    for (const sign of [-1, 1]) {
      const base = positions.length / 3;
      for (const side of [-1, 1]) {
        for (const y of [0, 1]) {
          positions.push(dx * side, y ? 1 : -0.14, dz * side);
          uv.push((i + (side > 0 ? 0.994 : 0.006)) / 3, y);
          const nx = side * dx - sign * dz * 1.2,
            nz = side * dz + sign * dx * 1.2,
            // Instance height exceeds width almost fourfold, and the normal
            // matrix divides by scale. Allow for that here to keep lit crowns.
            ny = 1.75 + 4.45 * y;
          const length = Math.hypot(nx, ny, nz);
          normals.push(nx / length, ny / length, nz / length);
        }
      }
      if (sign === 1) indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      else indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
})();

export function buildUplandWood(buildings: readonly NearCityBuildingSpec[]) {
  const wood: NearCityTreeSpec[] = [];
  const castle = SITE_LAYOUT.landmarks.castle;
  const lots = buildings.map(({ x, z, width, depth }) => ({
    x,
    z,
    clearanceSq: (Math.hypot(width, depth) / 2 + 9) ** 2,
  }));
  const clearance = (Math.hypot(...castle.footprint) * castle.scale) / 2 + 9;
  for (let island = 0; island < 106; island++) {
    const angle = ((island + deterministicNoise(island, 63)) * 2 * Math.PI) / 106;
    const across = Math.cos(angle),
      along = Math.sin(angle);
    // Breaks in the treeline leave open pasture and the town's plots.
    const run = SITE_LAYOUT.world.radius + 44 + deterministicNoise(island, 65) * 148;
    const count = 8 + Math.floor(10 * deterministicNoise(island, 67));
    for (let i = 0; i < count; i++) {
      const key = island * 19 + i;
      const a = 2.4 * i + angle;
      const r = (i / count) ** 0.66;
      const radius = run + Math.sin(a) * r * 14;
      const offset = Math.cos(a) * r * 24;
      const x = across * radius - along * offset,
        z = along * radius + across * offset;
      if (
        ((angle > 2 * Math.PI - 0.65 || angle < 0.26) && radius > 299 && radius < 345) ||
        lots.some((lot) => (x - lot.x) ** 2 + (z - lot.z) ** 2 < lot.clearanceSq) ||
        Math.hypot(x - castle.position[0], z - castle.position[2]) < clearance
      )
        continue;
      // ART E7: no fir stands out in the wheat; those in its hedge stay.
      if (hillSownAt(x, z, 2.5)) continue;
      const y = sampleFoothillGroundHeight(x, z);
      if (y < 1.3) continue;
      const height = (12.42 - 5.7 * r) * (0.67 + 0.64 * deterministicNoise(key, 68));
      wood.push({
        x,
        y,
        z,
        radius: height * (0.235 + 0.118 * deterministicNoise(key, 64)),
        height,
        tone: deterministicNoise(key, 66),
      });
    }
  }
  // The long east shoulder behind the roofline. Broken contour bands
  // leave gullies between the stands. Keep the existing fir instance draw.
  for (let i = 0; i < 940; i++) {
    const a = -0.68 + 0.94 * deterministicNoise(i, 71);
    const row = i % 8;
    const r = 407 + 9 * row + 6 * Math.sin(32 * a) + 8 * deterministicNoise(i, 72);
    const x = r * Math.cos(a),
      z = r * Math.sin(a);
    if (
      Math.hypot(x - castle.position[0], z - castle.position[2]) < clearance ||
      (row < 6 && Math.cos(a * 44 + row * 0.33) > 0.72)
    )
      continue;
    if (hillSownAt(x, z, 2.5)) continue;
    const y = sampleFoothillGroundHeight(x, z);
    if (y < 4) continue;
    const height = 7 + 11 * deterministicNoise(i, 73);
    wood.push({ x, y, z, height, radius: height * 0.34, tone: deterministicNoise(i, 74) });
  }
  return wood;
}

const UNIT_TREE_CROWN = createTownTree();

export interface NearCityTreeSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number;
  readonly tone: number;
}

/**
 * Trees at the town's foot and in the gaps between lots. A row of walls meeting
 * a bare slope is what made the town read as a cut-out: the groves hide the
 * plinth line from the site, step the skyline between roofs, and put the hill's
 * own green in among the buildings. Each crown is seated on the lowest ground
 * under it, so none floats. Working if the town's foot is broken by trees.
 */
export function buildNearCityTrees(
  buildings: readonly NearCityBuildingSpec[],
  groundAt: (x: number, z: number) => number = sampleFoothillGroundHeight
): NearCityTreeSpec[] {
  const trees: NearCityTreeSpec[] = [];
  const plots = buildings.map((b) => ({ ...b, sin: Math.sin(b.yaw), cos: Math.cos(b.yaw) }));
  // Check the full crown, including the plots across and behind its own.
  const place = (px: number, pz: number, radius: number, height: number, tone: number) => {
    let x = px,
      z = pz;
    for (let i = 0; ; i++) {
      if (
        Math.hypot(x, z) > laneRadius(Math.atan2(z, x)) + 2 + radius &&
        !plots.some((b) => {
          const dx = x - b.x,
            dz = z - b.z;
          const u = Math.max(0, Math.abs(b.cos * dx - b.sin * dz) - b.width / 2 - PLINTH_MARGIN);
          const v = Math.max(0, Math.abs(b.sin * dx + b.cos * dz) - b.depth / 2 - PLINTH_MARGIN);
          const entrance =
            b.sin * dx + b.cos * dz > 0 &&
            Math.abs(b.cos * dx - b.sin * dz - doorCenter(b.width)) < 1.3 &&
            Math.hypot(dx, dz) < 20;
          return entrance || u * u + v * v < radius * radius;
        }) &&
        !trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (0.55 * (t.radius + radius)) ** 2)
      )
        break;
      if (i === 16) return;
      const offset = radius * (i < 8 ? 0.8 : 1.7);
      const angle = tone * 2 * Math.PI + (i * Math.PI) / 4;
      x = px + Math.cos(angle) * offset;
      z = pz + Math.sin(angle) * offset;
    }
    const ground = Math.min(
      groundAt(x, z),
      groundAt(x + radius * 0.7, z),
      groundAt(x - radius * 0.7, z),
      groundAt(x, z + radius * 0.7),
      groundAt(x, z - radius * 0.7)
    );
    // The trunk's foot is buried below the lowest sample on the hill.
    trees.push({ x, y: ground + height * 0.8, z, radius, height, tone });
  };
  buildings.forEach((building, index) => {
    const radial = Math.hypot(building.x, building.z);
    const inwardX = -building.x / radial,
      inwardZ = -building.z / radial;
    const tangentX = -inwardZ,
      tangentZ = inwardX;
    // In front of the street: the front band always, the others where a gap opens.
    if (building.districtBand === 0 || deterministicNoise(index, 21) < 0.35) {
      const reach = building.depth / 2 + 3 + deterministicNoise(index, 22) * 3;
      const across = (deterministicNoise(index, 23) - 0.5) * building.width * 0.9;
      const radius = 2.4 + deterministicNoise(index, 24) * 1.6;
      place(
        building.x + inwardX * reach + tangentX * across,
        building.z + inwardZ * reach + tangentZ * across,
        radius,
        radius * (1.15 + deterministicNoise(index, 25) * 0.45),
        deterministicNoise(index, 26)
      );
    }
    // Between lots: a taller tree beside the building, rising over the eaves.
    if (deterministicNoise(index, 27) < 0.55) {
      const side = deterministicNoise(index, 28) < 0.5 ? -1 : 1;
      const offset = building.width / 2 + 2.2 + deterministicNoise(index, 29) * 1.5;
      const radius = 2.8 + deterministicNoise(index, 30) * 1.6;
      place(
        building.x + tangentX * offset * side + inwardX * building.depth * 0.25,
        building.z + tangentZ * offset * side + inwardZ * building.depth * 0.25,
        radius,
        radius * (1.6 + deterministicNoise(index, 31) * 0.6),
        deterministicNoise(index, 32)
      );
    }
  });
  // Orchard below the terrace. The road side remains clear of trunks.
  for (let i = 0; i < 86; i++) {
    const a = -0.58 + (0.78 * (i + deterministicNoise(i, 75))) / 86;
    const r = laneRadius(a) - 9 - (i % 3) * 8 + 2 * deterministicNoise(i, 76);
    const h = 2.1 + 1.15 * deterministicNoise(i, 77);
    trees.push({
      x: r * Math.cos(a),
      z: r * Math.sin(a),
      y: groundAt(r * Math.cos(a), r * Math.sin(a)) + 0.8 * h,
      radius: h * 0.83,
      height: h,
      tone: deterministicNoise(i, 78),
    });
  }
  return trees;
}

export const nearCityBodyColour = (building: NearCityBuildingSpec): THREE.Color =>
  CITY_BODY_COLOURS[
    Math.floor(building.tone * CITY_BODY_COLOURS.length) % CITY_BODY_COLOURS.length
  ];

export const nearCityRoofColour = (building: NearCityBuildingSpec): THREE.Color =>
  CITY_PITCHED_ROOF_COLOURS[
    Math.floor(((building.tone * 7.31 + building.roofStyle * 0.37) % 1) * 4) % 4
  ];

export interface WindowSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly yaw: number;
}

interface RooftopSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly yaw: number;
}

/** Visible rooms on the town-facing facade and the exposed pitched-roof sides.
 * All panes share the existing instance draw and clock-dimmed window material.
 */
export function buildNearCityWindows(
  buildings: readonly NearCityBuildingSpec[],
  groundAt: (x: number, z: number) => number = sampleFoothillGroundHeight
): WindowSpec[] {
  const result: WindowSpec[] = [];
  // Floors count up from the lowest corner, so on a wall running up the slope
  // the lower panes near the uphill end were inside the hill: three wholly
  // buried and six cut through by the turf. A pane is placed only where its
  // sill clears the ground just outside the wall.
  // Working if every pane on the hill town shows its whole frame above grade.
  const SILL_CLEARANCE = 0.25;
  buildings.forEach((building, buildingIndex) => {
    // Every pane top stays 0.8 m under the eaves, which terraces now reach.
    const floors = Math.max(1, Math.floor((building.height - 3.56) / 3.5) + 1);
    const addFace = (yaw: number, span: number, reach: number, face: number) => {
      const normalX = Math.sin(yaw),
        normalZ = Math.cos(yaw);
      const columns = building.spire
        ? 1
        : face === 0
          ? frontBays(span)
          : Math.max(2, Math.floor((span - 1) / 2.5));
      const firstOnFace = result.length;
      for (let floor = building.spire ? floors - 1 : 0; floor < floors; floor++) {
        for (let column = 0; column < columns; column++) {
          if (!floor && !face && column === doorBay(columns)) continue;
          const across = (column + 0.5) / columns - 0.5;
          const pane = {
            x: building.x + normalX * (reach / 2 + 0.05) - normalZ * across * span * 0.76,
            y: building.baseY + 1.89 + floor * 3.5,
            z: building.z + normalZ * (reach / 2 + 0.05) + normalX * across * span * 0.76,
            width: Math.min(1.3, (span / columns) * 0.38),
            height: 0.9,
            yaw,
          };
          const outside = groundAt(pane.x + normalX * 0.6, pane.z + normalZ * 0.6);
          if (pane.y - (pane.height * UNIT_SASH.parameters.height) / 2 < outside + SILL_CLEARANCE)
            continue;
          // A single-storey terrace end has two panes; never blank a whole face.
          const lastPane = floor === floors - 1 && column === columns - 1;
          if (
            deterministicNoise(buildingIndex * 31 + floor * 5 + column, 8 + face) < 0.18 &&
            !(lastPane && result.length === firstOnFace)
          )
            continue;
          result.push(pane);
        }
      }
    };
    addFace(building.yaw, building.width, building.depth, 0);
    if (building.roofStyle !== 2) {
      addFace(building.yaw - Math.PI / 2, building.depth, building.width, 1);
      addFace(building.yaw + Math.PI / 2, building.depth, building.width, 2);
    }
  });
  return result;
}

/** Brick stacks rising through the ridge of about three in five pitched roofs. */
export function nearCityChimneys(buildings: readonly NearCityBuildingSpec[]): RooftopSpec[] {
  const result: RooftopSpec[] = [];
  buildings.forEach((building, index) => {
    if (building.roofStyle === 2 || building.spire || deterministicNoise(index, 33) > 0.6) return;
    const along = building.ridgeAxis === 1;
    const ridgeYaw = building.yaw + (along ? Math.PI / 2 : 0);
    const ridgeLength = along ? building.width : building.depth;
    const offset = (deterministicNoise(index, 34) - 0.5) * ridgeLength * 0.6;
    const roofBase = building.baseY + building.height - 0.85;
    const rise = nearCityRoofRise(building);
    // From inside the roof volume to 1-1.8 m over the ridge.
    const bottom = roofBase + rise * 0.55;
    const top = roofBase + rise + 1 + deterministicNoise(index, 35) * 0.8;
    const size = 0.7 + deterministicNoise(index, 36) * 0.3;
    result.push({
      x: building.x + Math.sin(ridgeYaw) * offset,
      y: (bottom + top) / 2,
      z: building.z + Math.cos(ridgeYaw) * offset,
      width: size,
      height: top - bottom,
      depth: size * 0.8,
      yaw: building.yaw,
    });
  });
  return result;
}

interface RoofSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly width: number;
  readonly rise: number;
  readonly length: number;
  readonly colour: THREE.Color;
}

const SPIRE_SLATE = new THREE.Color('#4a535a');

/** Every instance the town draws, for the plain (`formed` false) or formed town. */
export function buildNearCityLayout(
  formed: boolean,
  groundAt: (x: number, z: number) => number = sampleFoothillGroundHeight
) {
  const buildings = buildNearCitySpecs(42, groundAt, formed);
  const flat = buildings.filter((b) => b.roofStyle === 2);
  const roofs: RoofSpec[] = [];
  for (const building of buildings) {
    if (building.roofStyle === 2) continue;
    const y = building.baseY + building.height - 0.85;
    if (building.spire) {
      // Two crossed gable fins: a triangle against the sky from any bearing.
      const { side, finThickness } = NEAR_CITY_FORM.church;
      for (const turn of [0, Math.PI / 2])
        roofs.push({
          x: building.x,
          y,
          z: building.z,
          yaw: building.yaw + turn,
          width: side + 0.3,
          rise: nearCityRoofRise(building),
          length: finThickness,
          colour: SPIRE_SLATE,
        });
      continue;
    }
    // The unit roof's ridge runs along local Z. A quarter turn lays it along
    // the facade, with the overhangs swapped to match.
    const along = building.ridgeAxis === 1;
    roofs.push({
      x: building.x,
      y,
      z: building.z,
      yaw: building.yaw + (along ? Math.PI / 2 : 0),
      width: (along ? building.depth : building.width) + 0.32,
      rise: nearCityRoofRise(building),
      length: (along ? building.width : building.depth) + 0.3,
      colour: nearCityRoofColour(building),
    });
  }
  const equipment: RooftopSpec[] = flat.map((building, index) => ({
    x: building.x,
    y: building.baseY + building.height + 0.34,
    z: building.z,
    width: building.width * (0.22 + deterministicNoise(index, 11) * 0.16),
    height: 0.65 + deterministicNoise(index, 12) * 0.55,
    depth: building.depth * (0.2 + deterministicNoise(index, 13) * 0.14),
    yaw: building.yaw,
  }));
  // The first flat-roofed lot of the back row is a mill, with its stack.
  const mill = formed ? flat.find((b) => b.districtBand === 2) : undefined;
  const stacks: RooftopSpec[] = [
    ...flat.map((building, index) => {
      const radialLength = Math.hypot(building.x, building.z);
      const inwardX = -building.x / radialLength;
      const inwardZ = -building.z / radialLength;
      const tangentX = -inwardZ;
      const tangentZ = inwardX;
      const offset = building.width * (deterministicNoise(index, 14) - 0.5) * 0.45;
      const isMill = building === mill;
      const height = isMill
        ? NEAR_CITY_FORM.millStack[0]
        : 1.8 + deterministicNoise(index, 15) * 2.1;
      const side = isMill
        ? NEAR_CITY_FORM.millStack[1]
        : 0.22 + deterministicNoise(index, 16) * 0.18;
      return {
        x: building.x + tangentX * offset,
        y: building.baseY + building.height + height / 2,
        z: building.z + tangentZ * offset,
        width: side,
        height,
        depth: isMill ? side : 0.22 + deterministicNoise(index, 17) * 0.18,
        yaw: building.yaw,
      };
    }),
    // Chimney stacks through the pitched roofs, so the roofline steps and
    // breaks instead of running as one clean run of ridges.
    ...nearCityChimneys(buildings),
  ];
  return {
    buildings,
    flat,
    roofs,
    windows: buildNearCityWindows(buildings, groundAt),
    equipment,
    stacks,
    trees: buildNearCityTrees(buildings, groundAt),
  };
}
type NearCityLayout = ReturnType<typeof buildNearCityLayout>;

/**
 * The town as the village is built (`atmCityTown`, hillTown.ts) on the formed
 * lots, with the near hill's farmsteads, gates and trees (`atmHillDress`),
 * and their footprints, crowns and gardens painted into the hill's dress.
 */
export function buildNearCityTown(
  formed: NearCityLayout,
  groundAt: (x: number, z: number) => number = sampleFoothillGroundHeight
) {
  const town = buildHillTown(
    formed.buildings,
    formed.trees,
    hillDressLayout(),
    groundAt,
    NEAR_CITY_FORM.churchLot,
    artOn('endTown') ? (town) => buildTerraces(town, groundAt) : undefined
  );
  addHillDressPatches(town.patches);
  return town;
}
const HILL_TOWN_MATERIAL = createHillTownMaterial();
applySeasonRoofs(HILL_TOWN_MATERIAL);
applyTownEvening(HILL_TOWN_MATERIAL);
const HILL_FOLIAGE_MATERIAL = createHillFoliageMaterial();
const TOWN_TREE_TINTS = [
  new THREE.Color('#f2f6e8'),
  new THREE.Color('#e2ecd2'),
  new THREE.Color('#fbf3dc'),
  new THREE.Color('#d6e2cc'),
] as const;

export const NearHorizonCity: React.FC = () => {
  // Both towns are laid out once; `atmCityForm` picks the one the instances
  // draw (0 restores the plain town on the same page). Each mesh holds the
  // larger of the two counts and draws `count` of it.
  const layouts = useMemo(() => [buildNearCityLayout(false), buildNearCityLayout(true)], []);
  const town = useMemo(() => buildNearCityTown(layouts[1]), [layouts]);
  const oldTownRef = useRef<THREE.Group>(null);
  const townMeshRef = useRef<THREE.Mesh>(null);
  const townTreesRef = useRef<THREE.InstancedMesh>(null);
  // endHills: the trees, bushes and hedges in one mesh, in the instanced crowns' place.
  const grove = useMemo(
    () =>
      END_HILLS
        ? buildHillGrove(
            town.trees,
            [...(hillDressLayout().hedges?.runs ?? []), ...(town.hedges ?? [])],
            sampleFoothillGroundHeight
          )
        : null,
    [town]
  );
  const groveRef = useRef<THREE.Mesh>(null);
  const capacity = useMemo(() => {
    const most = (pick: (layout: NearCityLayout) => readonly unknown[]) =>
      Math.max(...layouts.map((layout) => pick(layout).length));
    return {
      buildings: most((l) => l.buildings),
      flat: most((l) => l.flat),
      roofs: most((l) => l.roofs),
      windows: most((l) => l.windows),
      equipment: most((l) => l.equipment),
      stacks: most((l) => l.stacks),
      trees: most((l) => l.trees),
    };
  }, [layouts]);
  const bodiesRef = useRef<THREE.InstancedMesh>(null);
  const plinthsRef = useRef<THREE.InstancedMesh>(null);
  const roofsRef = useRef<THREE.InstancedMesh>(null);
  const pitchedRoofsRef = useRef<THREE.InstancedMesh>(null);
  const windowsRef = useRef<THREE.InstancedMesh>(null);
  const equipmentRef = useRef<THREE.InstancedMesh>(null);
  const stacksRef = useRef<THREE.InstancedMesh>(null);
  const treesRef = useRef<THREE.InstancedMesh>(null);
  // finHills: two planted blocks. `buildUplandWood` goes when it is on for good.
  const wood = useMemo(
    () =>
      MOOR_RANGE
        ? buildPlantations(sampleFoothillGroundHeight)
        : buildUplandWood(layouts[1].buildings),
    [layouts]
  );
  useLayoutEffect(() => {
    if (HILL_SHADE_JOINED) addHillDressPatches(firShadePatches(wood));
  }, [wood]);
  const woodRef = useRef<THREE.InstancedMesh>(null);
  const initialLightLevel = getExteriorLampLevel(useGameSimulationStore.getState().gameTime);
  const lightTargetRef = useRef(initialLightLevel);
  const lightLevelRef = useRef(initialLightLevel);

  useLayoutEffect(() => {
    const bodies = bodiesRef.current;
    const roofs = roofsRef.current;
    const pitchedRoofs = pitchedRoofsRef.current;
    const windowMesh = windowsRef.current;
    const equipmentMesh = equipmentRef.current;
    const stackMesh = stacksRef.current;
    const plinths = plinthsRef.current;
    const treeMesh = treesRef.current;
    const woodMesh = woodRef.current;
    if (
      !bodies ||
      !plinths ||
      !treeMesh ||
      !woodMesh ||
      !roofs ||
      !pitchedRoofs ||
      !windowMesh ||
      !equipmentMesh ||
      !stackMesh
    )
      return;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const euler = new THREE.Euler();

    const place = (
      mesh: THREE.InstancedMesh,
      index: number,
      at: { readonly x: number; readonly y: number; readonly z: number },
      yaw: number,
      sx: number,
      sy: number,
      sz: number
    ) => {
      position.set(at.x, at.y, at.z);
      rotation.setFromEuler(euler.set(0, yaw, 0));
      scale.set(sx, sy, sz);
      mesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
    };
    const draw = (layout: NearCityLayout) => {
      layout.buildings.forEach((building, index) => {
        const { x, z, yaw, width, height, depth } = building;
        place(
          bodies,
          index,
          { x, y: building.baseY + height / 2 - 0.8, z },
          yaw,
          width,
          height,
          depth
        );
        bodies.setColorAt(index, nearCityBodyColour(building));
        // The plinth runs from below the lowest ground to just above the highest.
        const plinthBottom = building.footingY - PLINTH_BURY;
        const plinthTop = building.baseY + 0.15;
        place(
          plinths,
          index,
          { x, y: (plinthBottom + plinthTop) / 2, z },
          yaw,
          width + PLINTH_MARGIN * 2,
          plinthTop - plinthBottom,
          depth + PLINTH_MARGIN * 2
        );
      });
      layout.flat.forEach((building, index) =>
        place(
          roofs,
          index,
          { x: building.x, y: building.baseY + building.height - 0.35, z: building.z },
          building.yaw,
          building.width * 0.66,
          0.7,
          building.depth * 0.66
        )
      );
      layout.roofs.forEach((roof, index) => {
        place(pitchedRoofs, index, roof, roof.yaw, roof.width, roof.rise, roof.length);
        pitchedRoofs.setColorAt(index, roof.colour);
      });
      layout.windows.forEach((pane, index) =>
        place(windowMesh, index, pane, pane.yaw, pane.width, pane.height, 0.09)
      );
      layout.equipment.forEach((item, index) =>
        place(equipmentMesh, index, item, item.yaw, item.width, item.height, item.depth)
      );
      layout.stacks.forEach((stack, index) =>
        place(stackMesh, index, stack, stack.yaw, stack.width, stack.height, stack.depth)
      );
      layout.trees.forEach((tree, index) => {
        place(
          treeMesh,
          index,
          tree,
          tree.tone * Math.PI * 2,
          tree.radius,
          tree.height,
          tree.radius
        );
        treeMesh.setColorAt(
          index,
          CITY_TREE_COLOURS[
            Math.floor(tree.tone * CITY_TREE_COLOURS.length) % CITY_TREE_COLOURS.length
          ]
        );
      });
      const counts: Array<[THREE.InstancedMesh, number]> = [
        [bodies, layout.buildings.length],
        [plinths, layout.buildings.length],
        [roofs, layout.flat.length],
        [pitchedRoofs, layout.roofs.length],
        [windowMesh, layout.windows.length],
        [equipmentMesh, layout.equipment.length],
        [stackMesh, layout.stacks.length],
        [treeMesh, layout.trees.length],
      ];
      for (const [mesh, count] of counts) {
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    };
    const uploadTrees = (
      mesh: THREE.InstancedMesh,
      stand: readonly NearCityTreeSpec[],
      colours: readonly THREE.Color[]
    ) => {
      stand.forEach((tree, index) => {
        position.set(tree.x, tree.y, tree.z);
        rotation.setFromEuler(euler.set(0, tree.tone * Math.PI * 2, 0));
        scale.set(tree.radius, tree.height, tree.radius);
        mesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
        mesh.setColorAt(index, colours[Math.floor(tree.tone * colours.length) % colours.length]);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    uploadTrees(woodMesh, wood, UPLAND_COLOURS);
    const group = oldTownRef.current;
    if (!group) return;
    let clear: (() => void) | undefined;
    const update = () => {
      clear?.();
      clear = undefined;
      if (visualTerm('atmCityTown').value > 0.5) return;
      const value = ATM_CITY_FORM.value;
      const formed = value > 0.5;
      const layout = layouts[formed ? 1 : 0];
      draw(layout);
      const { buildings, windows, trees } = layout;
      const texture = bakeTownLight(buildings, trees);
      townAtlas.value = texture;
      const street = buildHillStreet(buildings, windows, sampleFoothillGroundHeight);
      const trim = buildHillTownTrim(
        buildings.map((b) => ({ ...b, rise: nearCityRoofRise(b) })),
        nearCityChimneys(buildings)
      );
      const terrace = new THREE.Mesh(street, CITY_TRIM_MATERIAL);
      const gables = new THREE.Mesh(trim, CITY_TRIM_MATERIAL);
      terrace.name = 'hill-town-terrace';
      gables.name = 'hill-town-gables';
      terrace.renderOrder = gables.renderOrder = RENDER_ORDER.cityNear + 1;
      group.add(terrace, gables);
      clear = () => {
        group.remove(terrace, gables);
        if (townAtlas.value === texture) townAtlas.value = null;
        texture.dispose();
        street.dispose();
        trim.dispose();
      };
      treeMesh.geometry = formed ? CLOUD_TREE_CROWN : UNIT_TREE_CROWN;
    };
    const off = [onVisualTerm('atmCityForm', update), onVisualTerm('atmCityTown', update)];
    return () => {
      off.forEach((unsubscribe) => unsubscribe());
      clear?.();
    };
  }, [layouts, wood]);

  // The built town replaces the instanced one (`atmCityTown`); the near
  // hill's own buildings and trees follow `atmHillDress`. Trees switched off
  // are scaled to nothing, so one instanced draw serves both terms.
  useLayoutEffect(() => {
    const treeMesh = townTreesRef.current;
    const townMesh = townMeshRef.current;
    const oldTown = oldTownRef.current;
    const groveMesh = groveRef.current;
    if (!(treeMesh || groveMesh) || !townMesh || !oldTown) return;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const apply = () => {
      const showTown = visualTerm('atmCityTown').value > 0.5;
      const showDress = visualTerm('atmHillDress').value > 0.5;
      oldTown.visible = !showTown;
      townMesh.visible = showTown || showDress;
      if (groveMesh) groveMesh.visible = showTown || showDress;
      if (!treeMesh) return;
      town.trees.forEach((tree, index) => {
        const shown = tree.dress ? showDress : showTown;
        position.set(tree.x, tree.y - 0.25, tree.z);
        rotation.setFromAxisAngle(up, tree.tone * Math.PI * 2);
        const s = shown ? tree.scale : 0;
        const wide = s * (tree.wide ?? 1);
        scale.set(wide, s * (tree.tall ?? 0.92 + 0.16 * tree.tone), wide);
        treeMesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
        treeMesh.setColorAt(index, TOWN_TREE_TINTS[Math.floor(tree.tone * 4) % 4]);
      });
      treeMesh.instanceMatrix.needsUpdate = true;
      if (treeMesh.instanceColor) treeMesh.instanceColor.needsUpdate = true;
      treeMesh.computeBoundingSphere();
      treeMesh.visible = showTown || showDress;
    };
    const off = [onVisualTerm('atmCityTown', apply), onVisualTerm('atmHillDress', apply)];
    return () => off.forEach((unsubscribe) => unsubscribe());
  }, [town]);

  useEffect(() => {
    cityWeather(useGameSimulationStore.getState().weather);
    return useGameSimulationStore.subscribe((state) => {
      lightTargetRef.current = getExteriorLampLevel(state.gameTime);
      setTownHour(state.gameTime); // E12: how many windows are lit at this hour.
      // The clock writes this store all day: while the sky lives, the frame loop has the say.
      if (!LIVE_SKY.on) cityWeather(state.weather);
    });
  }, []);

  const lastEmissiveRef = useRef(Number.NaN);

  useFrame((_, delta) => {
    // E10: the town greys and wets with the sky, not at the word for it.
    if (LIVE_SKY.on) {
      CITY_CLEAR_AIR.value = getRidgeClearAir(LIVE_SKY.cloudCoverage);
      CITY_RAIN.value = Math.min(1, LIVE_SKY.precipitation * 1.2);
    }
    const target = lightTargetRef.current;
    if (Math.abs(lightLevelRef.current - target) < 1e-4) {
      lightLevelRef.current = target;
    } else {
      lightLevelRef.current = THREE.MathUtils.damp(
        lightLevelRef.current,
        target,
        3.2,
        Math.min(Math.max(delta, 0), 0.1)
      );
    }
    const nextEmissive = lightLevelRef.current * 1.45;
    if (nextEmissive !== lastEmissiveRef.current) {
      lastEmissiveRef.current = nextEmissive;
      CITY_WINDOW_MATERIAL.emissiveIntensity = nextEmissive;
      TOWN_LAMP.value = nextEmissive;
    }
  });

  return (
    <group name="near-horizon-city" dispose={null}>
      <mesh
        ref={townMeshRef}
        name="near-city-town"
        geometry={town.geometry}
        material={HILL_TOWN_MATERIAL}
        renderOrder={RENDER_ORDER.cityNear}
      />
      {grove ? (
        <mesh
          ref={groveRef}
          name="near-city-town-trees"
          geometry={grove}
          material={HILL_FOLIAGE_MATERIAL}
          renderOrder={RENDER_ORDER.cityNear}
        />
      ) : (
        // ART endHills: goes when endHills is on for good, with `TOWN_CROWN`.
        <instancedMesh
          ref={townTreesRef}
          name="near-city-town-trees"
          args={[TOWN_CROWN, HILL_FOLIAGE_MATERIAL, town.trees.length]}
          renderOrder={RENDER_ORDER.cityNear}
        />
      )}
      <instancedMesh
        ref={woodRef}
        name="upland-firs"
        args={[UPLAND_FIR, UPLAND_NEEDLES, wood.length]}
        renderOrder={RENDER_ORDER.cityNear}
      />
      <group ref={oldTownRef} name="near-city-instanced">
        <instancedMesh
          ref={plinthsRef}
          name="near-city-plinths"
          args={[UNIT_BOX, CITY_PLINTH_MATERIAL, capacity.buildings]}
          renderOrder={RENDER_ORDER.cityNear}
        />
        <instancedMesh
          ref={bodiesRef}
          name="near-city-buildings"
          args={[UNIT_BOX, CITY_BODY_MATERIAL, capacity.buildings]}
          renderOrder={RENDER_ORDER.cityNear}
        >
          <GeneratedBoundary fallback={null}>
            <GeneratedGeometrySurface
              fitEnvelope
              asset="cityMasonryUnit"
              original={UNIT_BOX}
              meshRef={bodiesRef}
            />
          </GeneratedBoundary>
        </instancedMesh>
        <instancedMesh
          ref={roofsRef}
          name="near-city-roofs"
          args={[UNIT_BOX, CITY_ROOF_MATERIAL, capacity.flat]}
          renderOrder={RENDER_ORDER.cityNear + 1}
        >
          <GeneratedBoundary fallback={null}>
            <GeneratedGeometrySurface
              fitEnvelope
              asset="factorySteelUnit"
              original={UNIT_BOX}
              meshRef={roofsRef}
            />
          </GeneratedBoundary>
        </instancedMesh>
        <instancedMesh
          ref={pitchedRoofsRef}
          name="near-city-pitched-roofs"
          args={[UNIT_PITCHED_ROOF, CITY_PITCHED_ROOF_MATERIAL, capacity.roofs]}
          renderOrder={RENDER_ORDER.cityNear + 1}
        />
        <instancedMesh
          ref={windowsRef}
          name="near-city-windows"
          args={[UNIT_SASH, CITY_WINDOW_MATERIAL, capacity.windows]}
          renderOrder={RENDER_ORDER.cityNear + 2}
        />
        <instancedMesh
          ref={equipmentRef}
          name="near-city-rooftop-equipment"
          args={[UNIT_BOX, CITY_MECHANICAL_MATERIAL, capacity.equipment]}
          renderOrder={RENDER_ORDER.cityNear + 1}
        >
          <GeneratedBoundary fallback={null}>
            <GeneratedGeometrySurface
              fitEnvelope
              asset="factorySteelUnit"
              original={UNIT_BOX}
              meshRef={equipmentRef}
            />
          </GeneratedBoundary>
        </instancedMesh>
        <instancedMesh
          ref={treesRef}
          name="near-city-trees"
          args={[UNIT_TREE_CROWN, CITY_TREE_MATERIAL, capacity.trees]}
          renderOrder={RENDER_ORDER.cityNear}
        />
        <instancedMesh
          ref={stacksRef}
          name="near-city-stacks"
          args={[UNIT_BOX, CITY_STACK_MATERIAL, capacity.stacks]}
          renderOrder={RENDER_ORDER.cityNear + 1}
        >
          <GeneratedBoundary fallback={null}>
            <GeneratedGeometrySurface
              fitEnvelope
              asset="factorySteelUnit"
              original={UNIT_BOX}
              meshRef={stacksRef}
            />
          </GeneratedBoundary>
        </instancedMesh>
      </group>
    </group>
  );
};
