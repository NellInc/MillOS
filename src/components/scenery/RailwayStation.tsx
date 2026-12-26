import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  PLATFORM_EDGE_OFFSET,
  RAILWAY_LEVELS,
  RAILWAY_STATION,
  RAILWAY_TRACK_X,
  STATION_GRADES,
} from '../../constants/railwayLayout';
import { PROCEDURAL_TEXTURES } from '../../utils/sharedMaterials';
import { applyWorldSurface } from '../../utils/worldSurface';
import {
  generatePavedPathColor,
  generatePavedPathNormal,
  generatePavedPathRoughness,
} from '../../textures/pavedPath';
import { getRailwayStationTileMap } from '../../textures/railwayStationTiles';
import {
  EXTERIOR_LAMP_LENS_MATERIAL,
  EXTERIOR_LAMP_LEVEL,
  ExteriorLampPool,
} from '../exterior/ExteriorLighting';
import { ParkBenchInstances, type BenchInstanceData } from '../exterior/ExteriorVegetation';
import { SceneText } from '../shared/SceneText';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { HeritagePoster } from './HeritageSignage';
import { metreTiled, RailwayGeometry, type V3 } from './railwayGeometry';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { HALL_RUNS } from '../../constants/stationHallLayout';
import { StationHall } from './StationHall';
import { buildStationShell } from './stationHallShell';
import { keepSteady } from './steadyRail';
import { StationClocks } from './StationClocks';
import { drawDialMarks, stationDials } from './stationClockCase';
import {
  boardedEaves,
  brickWalls,
  canopyBeamStart,
  castSpandrel,
  finishedCanopy,
  finishedEdge,
  finishedGable,
  finishedRuns,
  finishedShelterEnds,
  finishedWingSashes,
  gableStuds,
  plasterWalls,
  printFrame,
  weathered,
} from './stationFinish';
import { stationFinishMaterials } from './stationFinishMaterials';
import { buildStationEnds } from './stationEnds';
import { StationLawnMesh } from './StationLawnMesh';
import { frameJoints, oddBricks, wornBrick, wornFrame } from './stationWear';
import { FORECOURT_FINISH } from '../exterior/forecourtFinish';
import { mergeQuads, sheetQuad, stationSheetMaterial } from '../exterior/stationSheet';
import { PotPlants } from '../garden/potPlants';
import { hangingBasket, plantedBarrel, platformGarden, windowTrough } from './stationPlanting';
import { addLuggage, type AddPart } from './stationLuggage';

/**
 * Riverside station, after Berkeley Deane Wise's 1895 station at
 * Carrickfergus for the Belfast and Northern Counties Railway: a long
 * single-storey Arts and Crafts building on a raised red-brick plinth, cream
 * render in dark green timber framing, steep hipped clay-tile roofs, a
 * half-timbered cross gable carrying the nameboard, and tall corbelled
 * chimneys. Platform 1 runs under a cast-iron canopy with pierced spandrels
 * and a sawtooth valance; platform 2 has a freestanding gabled shelter.
 *
 * Built as seven merged batches (brick, render, roof tile, paving, paint,
 * glass, lamp lens) with metre UVs, so the whole station is seven draws plus
 * its lettering, clock hands, lamps and benches. No new lights: windows and lamp glass follow the shared
 * exterior lamp level.
 * Working if the plinth, framing and roofs read from the car park and the
 * platforms stand at coach-floor height beside both tracks.
 */

/**
 * The station's lettering: Translink Northern Ireland's 2003-2021 signs were
 * set in Monotype's Ocean Sans, which is commercial. This is Rosario (OFL,
 * licence beside the font), the closest free humanist sans, given Ocean
 * Sans's diamond tittle on i and j by `scripts/build-riverside-font.py`.
 * TrueType outlines, as `SceneText` requires.
 */
export const RAILWAY_LETTERING_FONT = `${import.meta.env.BASE_URL}fonts/RiversideRosario-Regular.ttf`;

/** ART finStation: the finished station. Old versions beside it go when it is on for good. */
const FIN = artOn('finStation');
const ENDS = artOn('endStation');
const FINISH = FIN ? stationFinishMaterials() : null;

const G = RAILWAY_LEVELS.ground;
const P = RAILWAY_LEVELS.platformTop;
const B = RAILWAY_STATION.building;
const P1 = RAILWAY_STATION.platform1;
const P2 = RAILWAY_STATION.platform2;
/** Top of the paving slab's brick body; the slab and copings finish to `P`. */
const DECK = P - 0.075;
const WING_END = 42;
const PLINTH_TOP = 2.45;
const HALL_EAVES = 5.6;
/** The brick wing sits well below the hall, as at Carrickfergus, so the two roofs read apart. */
const WING_EAVES = 4.3;
const PITCH = THREE.MathUtils.degToRad(47);
const OVERHANG = 0.45;
/** The cross gable on the street front. */
const GABLE = { ...RAILWAY_STATION.gable, eaves: HALL_EAVES } as const;
const GABLE_MID = (GABLE.minZ + GABLE.maxZ) / 2;
/** Platform 1 canopy: column line, extent and heights. */
const CANOPY = {
  columnX: 153.4,
  edgeX: 154.6,
  minZ: 33.8,
  maxZ: 67.7,
  columnTop: 4.75,
  wallY: 5.42,
  edgeY: 5.2,
} as const;
const CANOPY_COLUMNS_Z = [35, 39.5, 44, 48.5, 53, 57.5, 62, 66.5];
/** Platform 2 shelter. */
const SHELTER = {
  minX: 162.6,
  maxX: 165.8,
  minZ: 41.5,
  maxZ: 56.5,
  eaves: 4.35,
} as const;

const C = {
  brick: '#ffffff',
  wingBrick: '#f1e2da',
  // Carrickfergus's render is a warm cream, not a grey: the stucco map is
  // neutral, so the warmth has to come from the tint.
  render: '#ffe6b6',
  gableRender: '#fff0cb',
  batten: '#d8c9a3',
  green: '#1f4d36',
  greenLight: '#2c5f45',
  cream: '#e9dfc4',
  // The canopy soffit never sees the sun; lit only by sky and grass bounce,
  // the plain cream read olive, so it is painted a shade paler.
  soffit: '#fbf6ea',
  stone: '#c9c0ad',
  step: '#b6ae9f',
  tile: '#ffffff',
  tileWeathered: '#ece2dc',
  ridge: '#7d3f2c',
  pot: '#a5553a',
  // Patent glazing seen from above: grey glass between green bars.
  canopyRoof: '#8e9b9a',
  clockFace: '#f6f1e2',
  brass: '#c9a14a',
  clockMark: '#1b1d1e',
  coping: '#d8d2c3',
  safetyLine: '#e5c34a',
  tactile: '#cbb486',
  timber: '#7c6b55',
  timberDark: '#6a5a47',
  board: '#efe7d2',
  iron: '#24412f',
  wicker: '#5a432d',
  leaf: '#3f7a3a',
  hedge: '#2f6a32',
  soil: '#4a3628',
  flowers: ['#d9343a', '#f2c230', '#e86fa8', '#f4f1ea', '#c43f7c'],
  trolley: '#a8261e',
  door: '#244f39',
} as const;

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

// The brick recipe is 16 x 32 bricks per tile, so a 3.6 x 2.4 m tile gives a
// 225 x 75 mm brick-and-joint module.
const BRICK_MATERIAL =
  FINISH?.brick ??
  // ART finStation: goes when finStation is on for good
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: metreTiled(PROCEDURAL_TEXTURES.brickColor, 3.6, 2.4),
      normalMap: metreTiled(PROCEDURAL_TEXTURES.brickNormal, 3.6, 2.4),
      normalScale: new THREE.Vector2(0.76, 0.76),
      roughness: 0.72,
      metalness: 0,
    }),
    'masonry',
    { lichen: 0.1, weatherWet: true }
  );
const RENDER_MATERIAL =
  FINISH?.render ??
  // ART finStation: goes when finStation is on for good
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: metreTiled(PROCEDURAL_TEXTURES.stuccoColor, 3),
      normalMap: metreTiled(PROCEDURAL_TEXTURES.stuccoNormal, 3),
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.76,
      metalness: 0,
    }),
    'masonry',
    { lichen: 0.04, grime: 0.22, grimeHeight: 0.65 }
  );
// Plain clay tiles about 0.23 m across a course. The shared clay map is a
// bright terracotta with no blue in it, so no tint can brown it; Carrickfergus
// wears a deeper brown-red, baked off-thread at startup at 256 px (a quarter
// of the shared map's cost) with the same 13 x 10 tile grid, so the shared normal map still
// lines up course for course. Double-sided so the underside of an eave never
// opens a hole in the roof.
// ART finStation: goes when finStation is on for good
const STATION_TILE_MAP = FINISH ? null : getRailwayStationTileMap();
const ROOF_MATERIAL =
  FINISH?.roof ??
  // ART finStation: goes when finStation is on for good
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: metreTiled(STATION_TILE_MAP!, 3, 2.6),
      normalMap: metreTiled(PROCEDURAL_TEXTURES.clayTilesNormal, 3, 2.6),
      normalScale: new THREE.Vector2(0.84, 0.84),
      roughness: 0.56,
      metalness: 0,
      envMapIntensity: 1.32,
      side: THREE.DoubleSide,
    }),
    'masonry',
    { lichen: 0.12, weatherWet: true }
  );
const PAVING_MATERIAL =
  FINISH?.paving ??
  // ART finStation: goes when finStation is on for good
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      color: '#fff4e4',
      vertexColors: true,
      // Dressed Yorkstone running-bond platform flagstones (2 m tile) with bevelled normal & dielectric roughness.
      map: metreTiled(generatePavedPathColor(512), 2.0),
      normalMap: metreTiled(generatePavedPathNormal(512), 2.0),
      normalScale: new THREE.Vector2(0.64, 0.64),
      roughnessMap: metreTiled(generatePavedPathRoughness(512), 2.0),
      roughness: 0.72,
      metalness: 0,
    }),
    'paving',
    { lichen: 0, weatherWet: true, wetPools: 0.8 }
  );
const PAINT_MATERIAL =
  FINISH?.paint ??
  // ART finStation: goes when finStation is on for good
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.36,
      metalness: 0,
      envMapIntensity: 1.28,
    }),
    'painted',
    { weatherWet: true }
  );
if (artOn('A22')) keepSteady(PAINT_MATERIAL, 14);
// By day the glass is deep reflective architectural slate; at night it warms
// cleanly via emissive so golden-hour sun never washes panes into opaque tan.
const DAY_GLASS = new THREE.Color('#14242e');
const NIGHT_GLASS = new THREE.Color('#4c3e26');
/** Booking-hall glazing: dark reflective by day, lamplit at night from the shared level. */
export const RAILWAY_GLASS_MATERIAL = new THREE.MeshStandardMaterial({
  color: DAY_GLASS.clone(),
  emissive: '#ffb84d',
  emissiveIntensity: 0,
  roughness: 0.03,
  metalness: 0.62,
  envMapIntensity: 2.15,
});

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

interface StationBatches {
  brick: RailwayGeometry;
  render: RailwayGeometry;
  roof: RailwayGeometry;
  paving: RailwayGeometry;
  paint: RailwayGeometry;
  glass: RailwayGeometry;
  /** Lamp glass, on the shared exterior lens material. */
  lens: RailwayGeometry;
  /** Art F6: the panes with a room behind them. Absent, the building is solid. */
  panes?: RailwayGeometry;
  /** Art finForecourt: the station's plants, drawn as plants. Absent, they are balls. */
  garden?: PotPlants;
  /** ART finStation: joinery, castings, boards and stones as they are made. */
  fin?: boolean;
  /** ART endStation: flags as wide as a platform, grass and fences at both ends. */
  ends?: boolean;
}

/** A box between two points, of square section `width`. */
function beam(batch: RailwayGeometry, a: V3, b: V3, width: number, depth: number, colour: string) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const geometry = new THREE.BoxGeometry(width, direction.length(), depth);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
  );
  batch.add(geometry.translate(...start.add(end).multiplyScalar(0.5).toArray()), colour);
}

/** A box whose top falls linearly from `topStart` at minZ to `topEnd` at maxZ. */
function wedge(
  batch: RailwayGeometry,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  bottom: number,
  topStart: number,
  topEnd: number,
  colour: string
) {
  const geometry = new THREE.BoxGeometry(maxX - minX, 1, maxZ - minZ);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i) < 0 ? minZ : maxZ;
    const top = position.getZ(i) < 0 ? topStart : topEnd;
    position.setXYZ(
      i,
      position.getX(i) + (minX + maxX) / 2,
      position.getY(i) > 0 ? top : bottom,
      z
    );
  }
  geometry.computeVertexNormals();
  batch.add(geometry, colour);
}

/**
 * Hipped roof over an axis-aligned rectangle (overhang included), ridge along
 * Z. Each slope carries metre UVs along its eaves and up its fall line.
 */
function hippedRoof(
  roof: RailwayGeometry,
  paint: RailwayGeometry,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  eaves: number,
  pitch: number,
  hips: { north: boolean; south: boolean },
  tint: string = C.tile
) {
  const half = (maxX - minX) / 2;
  const cx = (minX + maxX) / 2;
  const ridgeY = eaves + half * Math.tan(pitch);
  const r0 = hips.north ? minZ + half : minZ;
  const r1 = hips.south ? maxZ - half : maxZ;
  roof.polygon(
    [
      [minX, eaves, minZ],
      [minX, eaves, maxZ],
      [cx, ridgeY, r1],
      [cx, ridgeY, r0],
    ],
    tint,
    [0, 0, 1]
  );
  roof.polygon(
    [
      [maxX, eaves, maxZ],
      [maxX, eaves, minZ],
      [cx, ridgeY, r0],
      [cx, ridgeY, r1],
    ],
    tint,
    [0, 0, -1]
  );
  if (hips.north)
    roof.polygon(
      [
        [maxX, eaves, minZ],
        [minX, eaves, minZ],
        [cx, ridgeY, r0],
      ],
      tint,
      [-1, 0, 0]
    );
  if (hips.south)
    roof.polygon(
      [
        [minX, eaves, maxZ],
        [maxX, eaves, maxZ],
        [cx, ridgeY, r1],
      ],
      tint,
      [1, 0, 0]
    );
  // Half-round ridge and hip tiles, and a painted fascia round the eaves.
  roof.cylinder(0.13, 0.13, r1 - r0 + 0.1, [cx, ridgeY + 0.02, (r0 + r1) / 2], C.ridge, 8, 'z');
  for (const [z, corner] of [
    [r0, minZ],
    [r1, maxZ],
  ] as const) {
    if ((z === r0 && !hips.north) || (z === r1 && !hips.south)) continue;
    for (const x of [minX, maxX])
      beam(roof, [x, eaves, corner], [cx, ridgeY, z], 0.2, 0.2, C.ridge);
  }
  paint.span(
    [minX - 0.03, eaves - 0.24, minZ - 0.03],
    [minX + 0.03, eaves + 0.02, maxZ + 0.03],
    C.green
  );
  paint.span(
    [maxX - 0.03, eaves - 0.24, minZ - 0.03],
    [maxX + 0.03, eaves + 0.02, maxZ + 0.03],
    C.green
  );
  if (hips.north)
    paint.span([minX, eaves - 0.24, minZ - 0.03], [maxX, eaves + 0.02, minZ + 0.03], C.green);
  if (hips.south)
    paint.span([minX, eaves - 0.24, maxZ - 0.03], [maxX, eaves + 0.02, maxZ + 0.03], C.green);
  return ridgeY;
}

/** A corbelled brick stack with a stone cap and two pots. */
function chimney(b: StationBatches, x: number, z: number, from: number, to: number) {
  b.brick.span([x - 0.45, from, z - 0.36], [x + 0.45, to, z + 0.36], C.brick);
  b.brick.span([x - 0.55, to - 0.55, z - 0.46], [x + 0.55, to - 0.4, z + 0.46], C.brick);
  b.brick.span([x - 0.6, to - 0.15, z - 0.5], [x + 0.6, to, z + 0.5], C.brick);
  b.paint.span([x - 0.62, to, z - 0.52], [x + 0.62, to + 0.08, z + 0.52], C.stone);
  for (const dx of [-0.22, 0.22])
    b.paint.cylinder(0.12, 0.15, 0.55, [x + dx, to + 0.35, z], C.pot, 10);
}

/**
 * One timber-framed render wall: green studs, a sill and wall plate, and
 * glazed panels with glazing bars. `face` is the wall plane, `out` the side it
 * faces (+1 or -1 along `axis`), `along` the run of panels. Returns the
 * along-wall span of each glazed panel, for window boxes.
 */
function framedWall(
  b: StationBatches,
  axis: 'x' | 'z',
  face: number,
  out: 1 | -1,
  from: number,
  to: number,
  bottom: number,
  top: number,
  glazed: (panel: number, count: number) => boolean
): [number, number][] {
  const lights: [number, number][] = [];
  const place = (
    alongMin: number,
    alongMax: number,
    yMin: number,
    yMax: number,
    proud: number,
    depth: number
  ) => {
    const n0 = face + out * (proud - depth);
    const n1 = face + out * proud;
    const lo = Math.min(n0, n1);
    const hi = Math.max(n0, n1);
    return axis === 'x'
      ? ([
          [lo, yMin, alongMin],
          [hi, yMax, alongMax],
        ] as const)
      : ([
          [alongMin, yMin, lo],
          [alongMax, yMax, hi],
        ] as const);
  };
  const count = Math.max(1, Math.round((to - from) / 0.95));
  const pitch = (to - from) / count;
  // Sill, mid rail under the transom lights, and wall plate.
  for (const [y0, y1] of [
    [bottom, bottom + 0.14],
    [top - 0.82, top - 0.7],
    [top - 0.16, top],
  ] as const) {
    const [min, max] = place(from, to, y0, y1, 0.06, 0.1);
    b.paint.span(min, max, C.green);
  }
  for (let i = 0; i <= count; i++) {
    const at = from + i * pitch;
    const [min, max] = place(at - 0.07, at + 0.07, bottom + 0.14, top - 0.16, 0.05, 0.09);
    b.paint.span(min, max, C.green);
  }
  for (let i = 0; i < count; i++) {
    if (!glazed(i, count)) continue;
    const a = from + i * pitch + 0.11;
    const z = from + (i + 1) * pitch - 0.11;
    lights.push([a, z]);
    // Main light and transom light, set just proud of the render.
    for (const [y0, y1, rows] of [
      [bottom + 0.3, top - 0.88, 3],
      [top - 0.64, top - 0.22, 1],
    ] as const) {
      const [gMin, gMax] = place(a, z, y0, y1, 0.025, 0.02);
      b.glass.span(gMin, gMax, '#ffffff');
      const mid = (a + z) / 2;
      const [vMin, vMax] = place(mid - 0.025, mid + 0.025, y0, y1, 0.045, 0.03);
      b.paint.span(vMin, vMax, C.green);
      for (let r = 1; r < rows; r++) {
        const y = y0 + ((y1 - y0) * r) / rows;
        const [hMin, hMax] = place(a, z, y - 0.022, y + 0.022, 0.045, 0.03);
        b.paint.span(hMin, hMax, C.green);
      }
    }
  }
  return lights;
}

/**
 * A painted window box on a wall facing -X (`axis` 'x', the street front) or
 * -Z (`axis` 'z', the wing's north end), its top just under the sill, planted
 * with a leafy cushion and a row of bedding flowers. `face` is the wall plane
 * and the box runs along the wall from `t0` to `t1`.
 */
function windowBox(
  b: StationBatches,
  face: number,
  t0: number,
  t1: number,
  seed: number,
  axis: 'x' | 'z' = 'x'
) {
  // ART finForecourt: what follows goes when finForecourt is on for good.
  if (b.garden) {
    const rim = { paint: C.green, rim: C.greenLight };
    windowTrough(b.paint, b.garden, { face, top: PLINTH_TOP + 0.1, t0, t1, seed, axis }, rim);
    return;
  }
  // (out from the wall, height, along the wall) to world.
  const at = (n: number, y: number, t: number): V3 =>
    axis === 'x' ? [face - n, y, t] : [t, y, face - n];
  const box = (n0: number, y0: number, a0: number, n1: number, y1: number, a1: number) => {
    const p = at(n0, y0, a0);
    const q = at(n1, y1, a1);
    return [
      [Math.min(p[0], q[0]), y0, Math.min(p[2], q[2])],
      [Math.max(p[0], q[0]), y1, Math.max(p[2], q[2])],
    ] as const;
  };
  const top = PLINTH_TOP + 0.13;
  b.paint.span(...box(0, top - 0.26, t0, 0.3, top, t1), C.green);
  b.paint.span(...box(0.27, top - 0.05, t0 - 0.02, 0.32, top, t1 + 0.02), C.greenLight);
  const length = t1 - t0;
  const stretch = (length / 0.3) * 0.95;
  b.paint.sphere(
    0.15,
    at(0.15, top + 0.04, (t0 + t1) / 2),
    C.leaf,
    axis === 'x' ? [1, 0.75, stretch] : [stretch, 0.75, 1]
  );
  const count = Math.max(2, Math.round(length / 0.14));
  for (let i = 0; i < count; i++) {
    const t = t0 + ((i + 0.5) * length) / count;
    const lean = ((i * 7 + seed * 3) % 5) / 5;
    b.paint.sphere(
      0.055,
      at(0.1 + lean * 0.12, top + 0.12 + lean * 0.05, t),
      C.flowers[(i + seed) % C.flowers.length],
      [1, 0.8, 1],
      0
    );
  }
}

/** A coopered half-barrel tub or wicker hanging basket of layered bedding plants. */
function planter(b: StationBatches, at: V3, radius: number, hanging: boolean, seed: number) {
  const [x, y, z] = at;
  // ART finForecourt: what follows goes when finForecourt is on for good.
  if (b.garden) {
    if (hanging) hangingBasket(b.paint, b.garden, [CANOPY.columnX, 3.35, z], -0.42, seed);
    else
      plantedBarrel(
        b.paint,
        b.garden,
        at,
        radius,
        (['bedding', 'ball', 'bedding', 'lavender'] as const)[seed % 4],
        seed
      );
    return;
  }
  if (hanging) {
    b.paint.sphere(radius, [x, y, z], C.wicker, [1, 0.62, 1], 1);
    b.paint.cylinder(radius * 1.02, radius * 1.02, 0.032, [x, y + radius * 0.22, z], C.iron, 12);
  } else {
    // 12-segment coopered oak half-barrel with rolled top rim, twin forged hoops and compost
    b.paint.cylinder(radius, radius * 0.84, radius * 1.18, [x, y + radius * 0.59, z], C.timber, 12);
    b.paint.cylinder(radius * 1.03, radius * 1.01, 0.045, [x, y + radius * 1.17, z], C.timber, 12);
    b.paint.cylinder(radius * 0.91, radius * 0.9, 0.04, [x, y + radius * 0.28, z], C.iron, 12);
    b.paint.cylinder(radius * 0.99, radius * 0.97, 0.04, [x, y + radius * 0.86, z], C.iron, 12);
    b.paint.cylinder(radius * 0.92, radius * 0.92, 0.03, [x, y + radius * 1.18, z], '#3b2e22', 10);
  }
  const top = hanging ? y + radius * 0.3 : y + radius * 1.18;
  // Layered multi-clump organic foliage dome in three botanical leaf tones
  const leafTones = [C.leaf, '#2d5730', '#48763c'];
  b.paint.smoothSphere(
    radius * 0.68,
    [x, top + radius * 0.14, z],
    leafTones[0],
    [1, 0.65, 1],
    6,
    4
  );
  for (let i = 0; i < 4; i++) {
    const a = seed * 0.9 + (i * Math.PI * 2) / 4;
    const dist = radius * 0.44;
    const lobeR = radius * (0.48 + ((i + seed) % 3) * 0.04);
    b.paint.smoothSphere(
      lobeR,
      [x + Math.cos(a) * dist, top + radius * (0.08 + (i % 2) * 0.06), z + Math.sin(a) * dist],
      leafTones[(i + seed) % leafTones.length],
      [1.12, 0.62, 1.12],
      6,
      3
    );
  }
  // Multi-floret bedding flower clusters perched right on top of the leafy foliage mound
  for (let i = 0; i < 4; i++) {
    const a = seed * 1.7 + i * 2.39996;
    const frac = 0.2 + (0.56 * ((i * 37 + seed * 11) % 10)) / 10;
    const r = radius * frac;
    const fx = x + Math.cos(a) * r;
    const fz = z + Math.sin(a) * r;
    const fy = top + radius * (0.56 - 0.22 * frac * frac);
    const col = C.flowers[(i + seed) % C.flowers.length];
    b.paint.smoothSphere(radius * 0.15, [fx, fy, fz], col, [1.15, 0.85, 1.15], 6, 3);
    b.paint.smoothSphere(
      radius * 0.115,
      [
        fx + Math.cos(a + 1.2) * radius * 0.095,
        fy - radius * 0.025,
        fz + Math.sin(a + 1.2) * radius * 0.095,
      ],
      col,
      [1.05, 0.85, 1.05],
      6,
      3
    );
  }
  if (hanging) {
    // Trailing stems and clustered blooms spilling below the wicker rim.
    for (let i = 0; i < 4; i++) {
      const a = seed + (i * Math.PI * 2) / 4;
      const sx = x + Math.cos(a) * radius * 0.92;
      const sz = z + Math.sin(a) * radius * 0.92;
      b.paint.smoothSphere(
        radius * 0.25,
        [sx, y - radius * 0.08, sz],
        leafTones[i % 2],
        [0.9, 1.25, 0.9],
        6,
        3
      );
      b.paint.smoothSphere(
        radius * 0.13,
        [
          sx * 1.0 + Math.cos(a) * radius * 0.05,
          y - radius * 0.24,
          sz * 1.0 + Math.sin(a) * radius * 0.05,
        ],
        C.flowers[(i + seed + 2) % C.flowers.length],
        [1, 1.15, 1],
        6,
        3
      );
    }
  }
}

/** Cast-iron spandrel: a pierced quarter panel between a column and its beam. */
function spandrelShape(span: number, rise: number, whole = false): THREE.Shape {
  if (whole) return castSpandrel(span, rise);
  // ART finStation: goes when finStation is on for good
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0, rise);
  shape.lineTo(span, rise);
  shape.quadraticCurveTo(span * 0.12, rise * 0.86, 0, 0);
  for (const [u, v, r] of [
    [0.24, 0.62, 0.11],
    [0.55, 0.8, 0.07],
    [0.1, 0.35, 0.05],
  ] as const) {
    const hole = new THREE.Path();
    hole.absarc(span * u, rise * v, r, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return shape;
}

/** A sawtooth valance board along +X of its shape, 0.55 m deep. */
function valanceShape(length: number): THREE.Shape {
  const shape = new THREE.Shape();
  const tooth = 0.19;
  const teeth = Math.max(1, Math.round(length / tooth));
  const step = length / teeth;
  shape.moveTo(0, 0);
  shape.lineTo(length, 0);
  shape.lineTo(length, -0.42);
  for (let i = teeth; i > 0; i--) {
    shape.lineTo((i - 0.5) * step, -0.56);
    shape.lineTo((i - 1) * step, -0.42);
  }
  shape.lineTo(0, 0);
  return shape;
}

/** Place a shape drawn in local XY so its X runs along world `along`, Y up, and it sits at `at`. */
function shapeMatrix(along: 'x' | 'z', sign: 1 | -1, at: V3): THREE.Matrix4 {
  const xAxis = along === 'x' ? new THREE.Vector3(sign, 0, 0) : new THREE.Vector3(0, 0, sign);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis);
  return new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis).setPosition(...at);
}

/** ART finStation: goes when it is on for good. The coping, the tactile strip and the line in one piece each. */
function buildPlainEdge(
  b: StationBatches,
  platform: { readonly minZ: number; readonly maxZ: number },
  copingOuter: number,
  copingInner: number,
  edgeSide: number
) {
  b.paint.span(
    [Math.min(copingOuter, copingInner), DECK, platform.minZ],
    [Math.max(copingOuter, copingInner), P + 0.02, platform.maxZ],
    C.coping
  );
  const tactileInner = copingInner - edgeSide * 0.65;
  b.paint.span(
    [Math.min(copingInner, tactileInner), P, platform.minZ + 0.3],
    [Math.max(copingInner, tactileInner), P + 0.008, platform.maxZ - 0.3],
    C.tactile
  );
  const line = tactileInner - edgeSide * 0.1;
  b.paint.span(
    [Math.min(line, tactileInner), P, platform.minZ + 0.3],
    [Math.max(line, tactileInner), P + 0.01, platform.maxZ - 0.3],
    C.safetyLine
  );
}

function buildPlatforms(b: StationBatches) {
  for (const [platform, edgeX, backX, edgeSide] of [
    [P1, P1.maxX, P1.minX, 1],
    [P2, P2.minX, P2.maxX, -1],
  ] as const) {
    // Brick body, paved slab, stone coping, the yellow line and tactile strip.
    b.brick.span([platform.minX, G, platform.minZ], [platform.maxX, DECK, platform.maxZ], C.brick);
    const copingInner = edgeX - edgeSide * 0.5;
    const slabMin = edgeSide > 0 ? platform.minX : copingInner;
    const slabMax = edgeSide > 0 ? copingInner : platform.maxX;
    // ART endStation: these slabs go when endStation is on for good.
    if (!b.ends)
      b.paving.span([slabMin, DECK, platform.minZ], [slabMax, P, platform.maxZ], '#ffffff');
    // The coping oversails the brick face by 3 cm, toward the track.
    const copingOuter = edgeX + edgeSide * 0.03;
    if (b.fin)
      finishedEdge(
        b,
        C,
        {
          minZ: platform.minZ,
          maxZ: platform.maxZ,
          outer: copingOuter,
          inner: copingInner,
          toTrack: edgeSide,
          deck: DECK,
          floor: P,
        },
        edgeSide + 2
      );
    // ART finStation: goes when finStation is on for good
    else buildPlainEdge(b, platform, copingOuter, copingInner, edgeSide);
    // Ramps down to the ground at both ends: a brick body like the platform's,
    // so the sides read as wall from the forecourt, under a paved top.
    for (const [z0, top0, z1, top1] of STATION_GRADES) {
      wedge(
        b.brick,
        platform.minX,
        platform.maxX,
        z0,
        z1,
        G - 0.04,
        top0 - 0.01,
        top1 - 0.01,
        C.brick
      );
      // ART endStation: these too.
      if (b.ends) continue;
      b.paving.polygon(
        [
          [platform.minX, top0, z0],
          [platform.minX, top1, z1],
          [platform.maxX, top1, z1],
          [platform.maxX, top0, z0],
        ],
        '#f2efe9',
        [1, 0, 0]
      );
    }
    // Post-and-rail fence along the back edge, where there is no building.
    const runs =
      edgeSide > 0
        ? [
            [platform.minZ, B.minZ],
            [B.maxZ, platform.maxZ],
          ]
        : [[platform.minZ, platform.maxZ]];
    const fenceX = backX + edgeSide * 0.12;
    for (const [z0, z1] of runs) {
      const posts = Math.max(1, Math.round((z1 - z0) / 2.4));
      for (let i = 0; i <= posts; i++) {
        const z = z0 + ((z1 - z0) * i) / posts;
        b.paint.span([fenceX - 0.05, P, z - 0.05], [fenceX + 0.05, P + 1.15, z + 0.05], C.green);
        b.paint.sphere(0.07, [fenceX, P + 1.2, z], C.green, [1, 1, 1], 0);
      }
      for (const y of [P + 0.35, P + 0.7, P + 1.05])
        b.paint.span([fenceX - 0.03, y - 0.035, z0], [fenceX + 0.03, y + 0.035, z1], C.green);
    }
  }
  if (b.ends) buildStationEnds(b, C);
  // Boarded barrow crossing at the foot of the north ramps, flush with the rail
  // heads and open at every flangeway. Solid to the ground, so the outer
  // boards never stand clear of the ballast shoulder.
  const crossingZ = RAILWAY_STATION.crossingZ;
  const rails = ([1, 2] as const).flatMap((track) => [
    RAILWAY_TRACK_X[track] - 0.836,
    RAILWAY_TRACK_X[track] + 0.836,
  ]);
  const stops = [P1.maxX, ...rails.flatMap((x) => [x - 0.09, x + 0.09]), P2.minX];
  const boardTop = RAILWAY_LEVELS.railTop - 0.015;
  // Eight timbers across the width, with open joints between them.
  const planks = 8;
  const plank = 2.4 / planks;
  for (let i = 0; i < stops.length; i += 2)
    for (let j = 0; j < planks; j++) {
      const z = crossingZ - 1.2 + j * plank;
      b.paint.span(
        [stops[i], G, z + 0.012],
        [stops[i + 1], boardTop, z + plank - 0.012],
        j % 3 === 1 ? C.timberDark : C.timber
      );
    }
}

function buildBuilding(b: StationBatches) {
  const { panes } = b;
  // ---- Massing ------------------------------------------------------------
  if (panes) {
    buildStationShell(b, C, {
      ground: G,
      plinthTop: PLINTH_TOP,
      wingEaves: WING_EAVES,
      wingMinZ: B.minZ,
    });
  } else {
    // ART F6: goes when F6 is on for good
    // Brick wing at the north end, the full height of its walls.
    b.brick.span([B.minX - 0.1, G, B.minZ], [B.maxX + 0.1, WING_EAVES, WING_END], C.wingBrick);
    // Stone band and a painted cornice board round the wing.
    b.paint.span(
      [B.minX - 0.16, PLINTH_TOP, B.minZ - 0.06],
      [B.maxX + 0.16, PLINTH_TOP + 0.14, WING_END],
      C.stone
    );
    // Hall: raised plinth, then rendered walls to the eaves.
    b.brick.span([B.minX - 0.1, G, WING_END], [B.maxX + 0.1, PLINTH_TOP, B.maxZ + 0.1], C.brick);
    b.paint.span(
      [B.minX - 0.16, PLINTH_TOP, WING_END],
      [B.maxX + 0.16, PLINTH_TOP + 0.12, B.maxZ + 0.16],
      C.green
    );
    b.render.span([B.minX, PLINTH_TOP + 0.12, WING_END], [B.maxX, HALL_EAVES, B.maxZ], C.render);
    // Cross gable projecting a metre toward the street.
    b.brick.span([GABLE.front - 0.1, G, GABLE.minZ], [B.minX, PLINTH_TOP, GABLE.maxZ], C.brick);
    b.paint.span(
      [GABLE.front - 0.16, PLINTH_TOP, GABLE.minZ - 0.06],
      [B.minX, PLINTH_TOP + 0.12, GABLE.maxZ + 0.06],
      C.green
    );
    b.render.span(
      [GABLE.front, PLINTH_TOP + 0.12, GABLE.minZ],
      [B.minX, GABLE.eaves, GABLE.maxZ],
      C.render
    );
  }

  // ---- Timber framing and glazing ------------------------------------------
  const frameBottom = PLINTH_TOP + 0.12;
  // Art F6: the same frames, their panes clear, in runs that leave the doors free.
  const clear = panes && { ...b, glass: panes };
  const openRun = (side: (typeof HALL_RUNS)[number]['side']): [number, number][] => {
    if (b.fin) return finishedRuns(b, side, C);
    // ART finStation: goes when finStation is on for good
    return HALL_RUNS.filter((run) => clear && run.side === side).flatMap((run) =>
      framedWall(
        clear!,
        side === 'south' ? 'z' : 'x',
        { street: B.minX, bay: GABLE.front, platform: B.maxX, south: B.maxZ }[side],
        side === 'street' || side === 'bay' ? -1 : 1,
        run.from,
        run.to,
        frameBottom,
        run.top,
        (i) => !run.blind.includes(i)
      )
    );
  };
  // Street front either side of the gable, then the gable's own front. Each
  // run of adjacent glazed lights gets one window box under it.
  const streetLights = panes
    ? openRun('street')
    : [
        ...framedWall(
          b,
          'x',
          B.minX,
          -1,
          WING_END + 0.2,
          GABLE.minZ - 0.1,
          frameBottom,
          HALL_EAVES,
          (i) => i % 3 !== 0
        ),
        ...framedWall(
          b,
          'x',
          B.minX,
          -1,
          GABLE.maxZ + 0.1,
          RAILWAY_STATION.entranceZ - 0.85,
          frameBottom,
          HALL_EAVES,
          (i) => i % 2 === 0
        ),
        ...framedWall(
          b,
          'x',
          B.minX,
          -1,
          RAILWAY_STATION.entranceZ + 0.85,
          B.maxZ - 0.2,
          frameBottom,
          HALL_EAVES,
          () => true
        ),
      ];
  const gableLights = panes
    ? openRun('bay')
    : framedWall(
        b,
        'x',
        GABLE.front,
        -1,
        GABLE.minZ + 0.15,
        GABLE.maxZ - 0.15,
        frameBottom,
        GABLE.eaves - 0.75,
        (i, n) => i > 0 && i < n - 1
      );
  for (const [face, lights] of [
    [B.minX - 0.16, streetLights],
    [GABLE.front - 0.16, gableLights],
  ] as const) {
    const runs: [number, number][] = [];
    for (const [z0, z1] of lights) {
      const last = runs[runs.length - 1];
      if (last && z0 - last[1] < 0.35) last[1] = z1;
      else runs.push([z0, z1]);
    }
    runs.forEach(([z0, z1], i) => windowBox(b, face, z0 + 0.05, z1 - 0.05, i));
  }
  // Platform face, under the canopy, and the south end wall.
  if (panes) {
    openRun('platform');
    openRun('south');
  } else {
    // ART F6: goes when F6 is on for good
    framedWall(
      b,
      'x',
      B.maxX,
      1,
      WING_END + 0.2,
      B.maxZ - 0.2,
      frameBottom,
      HALL_EAVES,
      (i) => i % 4 !== 1
    );
    framedWall(
      b,
      'z',
      B.maxZ,
      1,
      B.minX + 0.2,
      B.maxX - 0.2,
      frameBottom,
      HALL_EAVES,
      (i, n) => i > 1 && i < n - 2
    );
  }

  // ---- Wing openings: sash windows in stone surrounds, and a door ----------
  for (const [x, out, z] of [
    [B.minX - 0.1, -1, 35],
    [B.minX - 0.1, -1, 39],
    [B.maxX + 0.1, 1, 34.5],
  ] as const) {
    const front = x + out * 0.02;
    // ART finStation: goes when finStation is on for good
    if (!b.fin)
      (panes ?? b.glass).span(
        [Math.min(x, front), 2.7, z - 0.55],
        [Math.max(x, front), 3.9, z + 0.55],
        '#ffffff'
      );
    b.paint.span(
      [Math.min(x, x + out * 0.08), 2.57, z - 0.7],
      [Math.max(x, x + out * 0.08), 2.7, z + 0.7],
      C.stone
    );
    b.paint.span(
      [Math.min(x, x + out * 0.06), 3.9, z - 0.68],
      [Math.max(x, x + out * 0.06), 4.08, z + 0.68],
      C.stone
    );
    // ART finStation: goes when finStation is on for good
    if (!b.fin) {
      b.paint.span(
        [Math.min(front, front + out * 0.03), 3.28, z - 0.55],
        [Math.max(front, front + out * 0.03), 3.33, z + 0.55],
        C.greenLight
      );
      b.paint.span(
        [Math.min(front, front + out * 0.03), 2.7, z - 0.025],
        [Math.max(front, front + out * 0.03), 3.9, z + 0.025],
        C.greenLight
      );
    }
    if (out < 0) windowBox(b, B.minX - 0.16, z - 0.6, z + 0.6, Math.round(z));
  }
  if (b.fin) finishedWingSashes(b, C);
  // Two more sashes on the wing's north end, which faces anyone walking up
  // platform 1 from the north and was blank brick.
  for (const [i, x] of [143.4, 146.6].entries()) {
    const wall = B.minZ;
    // ART finStation: goes when finStation is on for good
    if (!b.fin)
      (panes ?? b.glass).span([x - 0.55, 2.7, wall - 0.02], [x + 0.55, 3.9, wall], '#ffffff');
    b.paint.span([x - 0.7, 2.57, wall - 0.08], [x + 0.7, 2.7, wall], C.stone);
    b.paint.span([x - 0.68, 3.9, wall - 0.06], [x + 0.68, 4.08, wall], C.stone);
    // ART finStation: goes when finStation is on for good
    if (!b.fin) {
      b.paint.span([x - 0.025, 2.7, wall - 0.05], [x + 0.025, 3.9, wall - 0.02], C.greenLight);
      b.paint.span([x - 0.55, 3.28, wall - 0.05], [x + 0.55, 3.33, wall - 0.02], C.greenLight);
    }
    windowBox(b, wall - 0.06, x - 0.6, x + 0.6, i + 5, 'z');
  }
  // Wing platform door.
  b.paint.span([B.maxX + 0.1, P, 39.2], [B.maxX + 0.15, 3.7, 40.6], C.door);
  b.paint.span([B.maxX + 0.1, 3.7, 39.1], [B.maxX + 0.18, 3.9, 40.7], C.stone);

  // ---- Doors on the platform face -------------------------------------------
  // Art F6 opens a way through instead (`stationHallFittings.ts` hangs the doors).
  for (const z of panes ? [] : [47.5, 58.5]) {
    b.paint.span([B.maxX + 0.1, P, z - 0.9], [B.maxX + 0.16, 3.7, z + 0.9], C.door);
    b.paint.span([B.maxX + 0.16, P + 0.4, z - 0.03], [B.maxX + 0.18, 3.6, z + 0.03], C.greenLight);
    b.glass.span([B.maxX + 0.16, 2.6, z - 0.75], [B.maxX + 0.175, 3.5, z - 0.1], '#ffffff');
    b.glass.span([B.maxX + 0.16, 2.6, z + 0.1], [B.maxX + 0.175, 3.5, z + 0.75], '#ffffff');
  }

  // ---- Forecourt entrance ---------------------------------------------------
  const ez = RAILWAY_STATION.entranceZ;
  const { face, rises, going, landing, halfWidth, cheek } = RAILWAY_STATION.entranceSteps;
  // Stone treads up the plinth, the top one a landing at the door. Each is
  // solid to the ground and runs back to the wall; walking reads the same
  // numbers (`railwayStationWalkingHeight`).
  const rise = (P - G) / rises;
  for (let i = 0; i < rises; i++) {
    const outer = face - landing - (rises - 1 - i) * going;
    b.paving.span([outer, G, ez - halfWidth], [face, G + rise * (i + 1), ez + halfWidth], C.step);
  }
  const foot = face - landing - (rises - 1) * going;
  // Solid brick cheek walls whose top climbs with the flight, a stone coping
  // along it, and a capped pier at the foot.
  const cheekFoot = G + 0.62;
  const cheekTop = P + 0.75;
  for (const side of [-1, 1]) {
    // Open the full south side of the enlarged top landing to the ramp.
    const end = side > 0 ? face - landing : face;
    const profile = new THREE.Shape();
    profile.moveTo(foot, G);
    profile.lineTo(end, G);
    profile.lineTo(end, cheekTop);
    profile.lineTo(foot, cheekFoot);
    profile.lineTo(foot, G);
    const slope = Math.atan2(cheekTop - cheekFoot, end - foot);
    const lift = 0.05 / Math.cos(slope);
    const zMin = Math.min(ez + side * halfWidth, ez + side * (halfWidth + cheek));
    const zMid = zMin + cheek / 2;
    b.brick.extrude(profile, cheek, shapeMatrix('x', 1, [0, 0, zMin]), C.brick);
    beam(
      b.paving,
      [foot + 0.3, cheekFoot + lift + 0.3 * Math.tan(slope), zMid],
      [end, cheekTop + lift, zMid],
      0.1,
      cheek + 0.08,
      C.stone
    );
    b.brick.span(
      [foot - 0.04, G, zMin - 0.04],
      [foot + 0.34, G + 0.82, zMin + cheek + 0.04],
      C.brick
    );
    b.paving.span(
      [foot - 0.08, G + 0.82, zMin - 0.08],
      [foot + 0.38, G + 0.92, zMin + cheek + 0.08],
      C.stone
    );
  }
  // Door, fanlight and a painted hood.
  if (!panes) {
    // ART F6: goes when F6 is on for good
    b.paint.span([face - 0.04, P, ez - 0.7], [face, 3.75, ez + 0.7], C.door);
    // A pair of leaves: a meeting stile, a raised bottom panel and a glazed
    // upper light on each, and brass knobs at the meeting stile.
    b.paint.span([face - 0.06, P, ez - 0.035], [face - 0.04, 3.75, ez + 0.035], C.greenLight);
    for (const side of [-1, 1]) {
      const inner = ez + side * 0.12;
      const outer = ez + side * 0.58;
      const z0 = Math.min(inner, outer);
      const z1 = Math.max(inner, outer);
      b.paint.span([face - 0.055, P + 0.18, z0], [face - 0.04, P + 1.05, z1], C.greenLight);
      b.glass.span([face - 0.05, P + 1.3, z0], [face - 0.04, 3.55, z1], '#ffffff');
      b.paint.span([face - 0.06, P + 1.22, z0 - 0.02], [face - 0.04, P + 1.3, z1 + 0.02], C.door);
      b.paint.sphere(0.035, [face - 0.08, P + 1.0, ez + side * 0.09], C.brass, [1, 1, 1], 1);
    }
  }
  (panes ?? b.glass).span(
    [face - 0.05, 3.85, ez - 0.65],
    [face - 0.03, 4.35, ez + 0.65],
    '#ffffff'
  );
  b.paint.span([face - 0.08, 3.75, ez - 0.8], [face, 3.85, ez + 0.8], C.green);
  b.paint.span([face - 0.08, 4.35, ez - 0.8], [face, 4.45, ez + 0.8], C.green);
  b.paint.span([face - 0.75, 4.55, ez - 1.0], [face, 4.65, ez + 1.0], C.green);
  for (const side of [-1, 1])
    beam(
      b.paint,
      [face, 4.0, ez + side * 0.9],
      [face - 0.7, 4.55, ez + side * 0.9],
      0.07,
      0.07,
      C.green
    );

  // ---- Roofs ----------------------------------------------------------------
  hippedRoof(
    b.roof,
    b.paint,
    B.minX - OVERHANG,
    B.maxX + OVERHANG,
    B.minZ - OVERHANG,
    WING_END + 0.3,
    WING_EAVES,
    PITCH,
    { north: true, south: true },
    C.tileWeathered
  );
  const hallRidge = hippedRoof(
    b.roof,
    b.paint,
    B.minX - OVERHANG,
    B.maxX + OVERHANG,
    WING_END - 0.4,
    B.maxZ + OVERHANG,
    HALL_EAVES,
    PITCH,
    { north: true, south: true }
  );
  // Cross gable: a ridge along X dying into the hall roof.
  const gableHalf = (GABLE.maxZ - GABLE.minZ) / 2 + 0.4;
  const gablePitch = THREE.MathUtils.degToRad(45);
  const gableRidge = GABLE.eaves + gableHalf * Math.tan(gablePitch);
  const meetX = B.minX - OVERHANG + (gableRidge - HALL_EAVES) / Math.tan(PITCH);
  const front = GABLE.front - 0.4;
  const zN = GABLE_MID - gableHalf;
  const zS = GABLE_MID + gableHalf;
  b.roof.polygon(
    [
      [meetX, GABLE.eaves, zN],
      [front, GABLE.eaves, zN],
      [front, gableRidge, GABLE_MID],
      [meetX, gableRidge, GABLE_MID],
    ],
    C.tile,
    [1, 0, 0]
  );
  b.roof.polygon(
    [
      [front, GABLE.eaves, zS],
      [meetX, GABLE.eaves, zS],
      [meetX, gableRidge, GABLE_MID],
      [front, gableRidge, GABLE_MID],
    ],
    C.tile,
    [-1, 0, 0]
  );
  b.roof.cylinder(
    0.13,
    0.13,
    meetX - front + 0.1,
    [(meetX + front) / 2, gableRidge + 0.02, GABLE_MID],
    C.ridge,
    8,
    'x'
  );
  // Gable end: render triangle, half-timbering, bargeboards and a finial.
  const apex = GABLE.eaves + ((GABLE.maxZ - GABLE.minZ) / 2) * Math.tan(gablePitch);
  if (b.fin) {
    finishedGable(b, C, {
      ...GABLE,
      half: gableHalf,
      pitch: gablePitch,
      roofFront: front,
      crest: 0.78,
      rail: GABLE.eaves + 1.55,
      back: B.minX - OVERHANG,
    });
    const [west, east] = [B.minX - OVERHANG, B.maxX + OVERHANG];
    boardedEaves(b, C, [
      {
        axis: 'x',
        wall: B.minX - 0.1,
        edge: west,
        from: B.minZ - 0.4,
        to: WING_END,
        eaves: WING_EAVES,
      },
      {
        axis: 'x',
        wall: B.maxX + 0.1,
        edge: east,
        from: B.minZ - 0.4,
        to: WING_END,
        eaves: WING_EAVES,
      },
      {
        axis: 'z',
        wall: B.minZ,
        edge: B.minZ - OVERHANG,
        from: west,
        to: east,
        eaves: WING_EAVES,
      },
      {
        axis: 'x',
        wall: B.minX,
        edge: west,
        from: WING_END - 0.4,
        to: GABLE.minZ,
        eaves: HALL_EAVES,
      },
      {
        axis: 'x',
        wall: B.minX,
        edge: west,
        from: GABLE.maxZ,
        to: B.maxZ + 0.4,
        eaves: HALL_EAVES,
      },
      {
        axis: 'z',
        wall: B.maxZ,
        edge: B.maxZ + OVERHANG,
        from: west,
        to: east,
        eaves: HALL_EAVES,
      },
    ]);
  } else
    // ART finStation: goes when finStation is on for good
    b.render.polygon(
      [
        [GABLE.front, GABLE.eaves, GABLE.minZ],
        [GABLE.front, GABLE.eaves, GABLE.maxZ],
        [GABLE.front, apex, GABLE_MID],
      ],
      C.gableRender,
      [0, 0, 1]
    );
  b.paint.span(
    [GABLE.front - 0.07, GABLE.eaves - 0.05, GABLE.minZ],
    [GABLE.front + 0.02, GABLE.eaves + 0.14, GABLE.maxZ],
    C.green
  );
  for (let z = GABLE.minZ + 0.95; z < GABLE.maxZ - 0.5; z += 0.95) {
    const height = apex - GABLE.eaves - Math.abs(z - GABLE_MID) * Math.tan(gablePitch);
    // finishedGable sets its own studs. ART finStation: goes when finStation is on for good
    if (height < 0.4 || b.fin) continue;
    b.paint.span(
      [GABLE.front - 0.06, GABLE.eaves + 0.14, z - 0.07],
      [GABLE.front + 0.02, GABLE.eaves + height - 0.12, z + 0.07],
      C.green
    );
  }
  b.paint.span(
    [GABLE.front - 0.06, GABLE.eaves + 1.55, GABLE.minZ + (b.fin ? 1.45 : 1.6)],
    [GABLE.front + 0.02, GABLE.eaves + 1.68, GABLE.maxZ - (b.fin ? 1.45 : 1.6)],
    C.green
  );
  // The crest panel: a framed lattice of diagonal laths in the apex, each lath
  // clipped to the square so none runs past the frame.
  const crestY = GABLE.eaves + 2.45;
  const crest = 0.72;
  b.paint.span(
    [GABLE.front - 0.05, crestY - crest, GABLE_MID - crest],
    [GABLE.front - 0.01, crestY + crest, GABLE_MID + crest],
    C.cream
  );
  for (const sign of [-1, 1])
    for (let c = -1.2; c <= 1.21; c += 0.3) {
      // v = sign * u + c, kept inside |u| <= crest and |v| <= crest.
      const u0 = Math.max(-crest, sign > 0 ? -crest - c : c - crest);
      const u1 = Math.min(crest, sign > 0 ? crest - c : c + crest);
      if (u1 - u0 < 0.08) continue;
      beam(
        b.paint,
        [GABLE.front - 0.06, crestY + sign * u0 + c, GABLE_MID + u0],
        [GABLE.front - 0.06, crestY + sign * u1 + c, GABLE_MID + u1],
        0.035,
        0.03,
        C.green
      );
    }
  for (const [dz, dy, wz, wy] of [
    [0, crest, crest + 0.06, 0.06],
    [0, -crest, crest + 0.06, 0.06],
    [crest, 0, 0.06, crest + 0.06],
    [-crest, 0, 0.06, crest + 0.06],
  ] as const)
    b.paint.span(
      [GABLE.front - 0.075, crestY + dy - wy, GABLE_MID + dz - wz],
      [GABLE.front - 0.04, crestY + dy + wy, GABLE_MID + dz + wz],
      C.green
    );
  for (const side of [-1, 1])
    beam(
      b.paint,
      [front - 0.04, GABLE.eaves - 0.1, GABLE_MID + side * gableHalf],
      [front - 0.04, gableRidge + 0.05, GABLE_MID],
      // Across the wall, then along it: the old board lies flat under the tiles.
      b.fin ? 0.07 : 0.32,
      b.fin ? 0.3 : 0.07,
      C.green
    );
  b.paint.cylinder(0.04, 0.06, 1.1, [front - 0.04, gableRidge + 0.5, GABLE_MID], C.green, 8);
  b.paint.sphere(0.1, [front - 0.04, gableRidge + 1.08, GABLE_MID], C.green, [1, 1, 1], 0);
  // Nameboard bracketed across the gable front.
  b.paint.span(
    [GABLE.front - 0.12, 4.82, GABLE.minZ + 0.7],
    [GABLE.front - (b.fin ? 0 : 0.04), b.fin ? GABLE.eaves - 0.04 : 5.48, GABLE.maxZ - 0.7],
    C.green
  );
  b.paint.span(
    [GABLE.front - 0.14, 4.85, GABLE.minZ + 0.78],
    [GABLE.front - 0.12, 5.45, GABLE.maxZ - 0.78],
    C.greenLight
  );

  // ---- Chimneys --------------------------------------------------------------
  chimney(b, (B.minX + B.maxX) / 2, 36.5, 6.4, 10.1);
  chimney(b, (B.minX + B.maxX) / 2, 46.5, hallRidge - 0.6, hallRidge + 2.2);
  chimney(b, (B.minX + B.maxX) / 2, 64, hallRidge - 0.6, hallRidge + 2.0);
}

/** ART finStation: goes when it is on for good. One sheet, one soffit and a sawtooth board. */
function buildPlainCanopyTop(b: StationBatches) {
  const { edgeX, minZ, maxZ, wallY, edgeY } = CANOPY;
  // Roof sheet falling gently toward the track, and a boarded cream soffit.
  b.paint.polygon(
    [
      [B.maxX + 0.1, wallY, minZ],
      [B.maxX + 0.1, wallY, maxZ],
      [edgeX, edgeY, maxZ],
      [edgeX, edgeY, minZ],
    ],
    C.canopyRoof,
    [0, 0, 1]
  );
  // Patent glazing bars across the fall, and a lead flashing at the wall.
  for (let z = minZ + 0.45; z < maxZ; z += 0.9)
    beam(b.paint, [B.maxX + 0.1, wallY + 0.03, z], [edgeX, edgeY + 0.03, z], 0.05, 0.05, C.green);
  b.paint.span([B.maxX + 0.1, wallY, minZ], [B.maxX + 0.45, wallY + 0.07, maxZ], C.canopyRoof);
  b.paint.polygon(
    [
      [B.maxX + 0.1, wallY - 0.06, minZ + 0.016],
      [edgeX, edgeY - 0.06, minZ + 0.016],
      [edgeX, edgeY - 0.06, maxZ - 0.016],
      [B.maxX + 0.1, wallY - 0.06, maxZ - 0.016],
    ],
    C.soffit,
    [0, 0, 1]
  );
  // Sawtooth valance on the platform edge and both ends.
  const length = maxZ - minZ;
  b.paint.extrude(valanceShape(length), 0.03, shapeMatrix('z', 1, [edgeX, edgeY, minZ]), C.cream);
  b.paint.span(
    [edgeX - 0.02, edgeY - 0.12, minZ + 0.018],
    [edgeX + 0.05, edgeY + 0.04, maxZ - 0.018],
    C.green
  );
  // Solid 30 mm thick end boards following the roof's fall (outer face proud by 15 mm,
  // inner face inset by 15 mm) with bottom cap strips so zero coplanar faces z-fight.
  const wall = B.maxX + 0.1;
  for (const z of [minZ, maxZ]) {
    const outward = z === minZ ? -1 : 1;
    const zOuter = z + outward * 0.015;
    const zInner = z - outward * 0.015;
    const lowEdge = edgeY - 0.4;
    const lowWall = wallY - 0.4;
    const top = 0.04;
    const outerFace: V3[] =
      outward < 0
        ? [
            [edgeX, lowEdge, zOuter],
            [wall, lowWall, zOuter],
            [wall, wallY + top, zOuter],
            [edgeX, edgeY + top, zOuter],
          ]
        : [
            [wall, lowWall, zOuter],
            [edgeX, lowEdge, zOuter],
            [edgeX, edgeY + top, zOuter],
            [wall, wallY + top, zOuter],
          ];
    const innerFace: V3[] =
      outward < 0
        ? [
            [wall, lowWall, zInner],
            [edgeX, lowEdge, zInner],
            [edgeX, edgeY + top, zInner],
            [wall, wallY + top, zInner],
          ]
        : [
            [edgeX, lowEdge, zInner],
            [wall, lowWall, zInner],
            [wall, wallY + top, zInner],
            [edgeX, edgeY + top, zInner],
          ];
    b.paint.polygon(outerFace, C.cream, [-1, 0, 0]);
    b.paint.polygon(innerFace, C.cream, [1, 0, 0]);
    b.paint.polygon(
      [
        [wall, lowWall, zOuter],
        [edgeX, lowEdge, zOuter],
        [edgeX, lowEdge, zInner],
        [wall, lowWall, zInner],
      ],
      C.cream,
      [0, 0, 1]
    );
  }
}

function buildCanopy(b: StationBatches) {
  const { columnX, minZ, maxZ, columnTop } = CANOPY;
  for (const z of CANOPY_COLUMNS_Z) {
    b.paint.span([columnX - 0.17, P, z - 0.17], [columnX + 0.17, P + 0.42, z + 0.17], C.iron);
    b.paint.cylinder(
      0.085,
      0.1,
      columnTop - P - 0.55,
      [columnX, (P + 0.42 + columnTop - 0.13) / 2, z],
      C.iron,
      10
    );
    b.paint.cylinder(0.12, 0.09, 0.2, [columnX, columnTop - 0.05, z], C.iron, 10);
    b.paint.span(
      [columnX - 0.16, columnTop + 0.05, z - 0.16],
      [columnX + 0.16, columnTop + 0.13, z + 0.16],
      C.iron
    );
    // Pierced spandrels both ways along the platform.
    for (const sign of [-1, 1] as const)
      b.paint.extrude(
        spandrelShape(1.15, 0.72, b.fin),
        0.04,
        shapeMatrix('z', sign, [columnX + 0.02 * sign, columnTop + 0.13 - 0.72, z]),
        C.iron
      );
    // Cross beam back to the building.
    b.paint.span(
      [b.fin ? canopyBeamStart(z) : B.maxX + 0.1, columnTop + 0.13, z - 0.07],
      [columnX + 0.1, columnTop + 0.35, z + 0.07],
      C.iron
    );
  }
  // Inset beam ends 18 mm behind the cream end-fascia boards so green girders
  // never share a coplanar Z face with the outer end-boards.
  b.paint.span(
    [columnX - 0.12, columnTop + 0.13, minZ + 0.018],
    [columnX + 0.12, columnTop + 0.42, maxZ - 0.018],
    C.green
  );
  if (b.fin) finishedCanopy(b, C, CANOPY, CANOPY_COLUMNS_Z, P);
  // ART finStation: goes when finStation is on for good
  else buildPlainCanopyTop(b);
  // Platform number, hung from the beam facing the tracks.
  b.paint.cylinder(0.42, 0.42, 0.06, [columnX + 0.05, columnTop - 0.35, 50.75], C.green, 24, 'x');
  for (const dz of [-0.2, 0.2])
    beam(
      b.paint,
      [columnX + 0.05, columnTop + 0.13, 50.75 + dz],
      [columnX + 0.05, columnTop + 0.05, 50.75 + dz],
      0.02,
      0.02,
      C.iron
    );
}

/** The flour poster on platform 2's screen. */
const POSTER = {
  y: P + 2.05,
  z: (SHELTER.minZ + SHELTER.maxZ) / 2 + 1.1,
  width: 1.15,
  height: 1.6,
} as const;

function buildShelter(b: StationBatches) {
  const { minX, maxX, minZ, maxZ, eaves } = SHELTER;
  const columnsZ = [minZ + 0.5, (minZ * 2 + maxZ) / 3, (minZ + maxZ * 2) / 3, maxZ - 0.5];
  for (const x of [minX, maxX])
    for (const z of columnsZ) {
      b.paint.span([x - 0.14, P, z - 0.14], [x + 0.14, P + 0.35, z + 0.14], C.iron);
      b.paint.cylinder(
        0.075,
        0.09,
        eaves - P - 0.55,
        [x, (P + 0.35 + eaves - 0.2) / 2, z],
        C.iron,
        10
      );
      for (const sign of [-1, 1] as const)
        b.paint.extrude(
          spandrelShape(0.8, 0.5, b.fin),
          0.035,
          shapeMatrix('z', sign, [x + 0.018 * sign, eaves - 0.2 - 0.5, z]),
          C.iron
        );
    }
  for (const x of [minX, maxX])
    b.paint.span([x - 0.1, eaves - 0.2, minZ], [x + 0.1, eaves, maxZ], C.green);
  // Timber-boarded screen at the back, green below and cream above.
  const boardTop = eaves - (b.fin ? 0.12 : 0.25);
  b.paint.span([maxX - 0.04, P, minZ + 0.2], [maxX + 0.04, P + 1.1, maxZ - 0.2], C.green);
  b.paint.span([maxX - 0.035, P + 1.1, minZ + 0.2], [maxX + 0.035, boardTop, maxZ - 0.2], C.cream);
  // Cover battens over the board joints and a green rail, on both faces: the
  // back is seen from the meadow.
  for (const [inner, outer] of [
    [maxX - 0.06, maxX - 0.035],
    [maxX + 0.035, maxX + 0.06],
  ] as const) {
    for (let z = minZ + 0.45; z < maxZ - 0.3; z += 0.5)
      b.paint.span([inner, P + 1.1, z - 0.025], [outer, boardTop, z + 0.025], C.batten);
    const railIn = inner < maxX ? inner - 0.01 : inner;
    const railOut = inner < maxX ? outer : outer + 0.01;
    b.paint.span([railIn, P + 1.05, minZ + 0.2], [railOut, P + 1.15, maxZ - 0.2], C.green);
  }
  // Gabled roof with half-timbered ends: white panels in dark timber.
  const pitch = THREE.MathUtils.degToRad(40);
  const half = (maxX - minX) / 2 + 0.4;
  const cx = (minX + maxX) / 2;
  const ridge = eaves + half * Math.tan(pitch);
  const z0 = minZ - 0.35;
  const z1 = maxZ + 0.35;
  b.roof.polygon(
    [
      [cx - half, eaves, z0],
      [cx - half, eaves, z1],
      [cx, ridge, z1],
      [cx, ridge, z0],
    ],
    C.tile,
    [0, 0, 1]
  );
  b.roof.polygon(
    [
      [cx + half, eaves, z1],
      [cx + half, eaves, z0],
      [cx, ridge, z0],
      [cx, ridge, z1],
    ],
    C.tile,
    [0, 0, -1]
  );
  b.roof.cylinder(0.11, 0.11, z1 - z0 + 0.1, [cx, ridge + 0.02, (z0 + z1) / 2], C.ridge, 8, 'z');
  // Underneath, boarded sarking on green rafters, so the tiles' underside
  // never shows from the bench.
  const under = 0.06;
  if (b.fin) finishedShelterEnds(b, C, SHELTER);
  else {
    // ART finStation: goes when finStation is on for good
    b.paint.polygon(
      [
        [cx, ridge - under, z0],
        [cx, ridge - under, z1],
        [cx - half, eaves - under, z1],
        [cx - half, eaves - under, z0],
      ],
      C.timber,
      [0, 0, 1]
    );
    b.paint.polygon(
      [
        [cx + half, eaves - under, z0],
        [cx + half, eaves - under, z1],
        [cx, ridge - under, z1],
        [cx, ridge - under, z0],
      ],
      C.timber,
      [0, 0, 1]
    );
  }
  for (let z = z0 + 0.45; z < z1 - 0.2; z += 0.9)
    for (const side of [-1, 1])
      beam(
        b.paint,
        [cx + side * (half - 0.1), eaves - under - 0.05, z],
        [cx, ridge - under - 0.05, z],
        0.1,
        0.07,
        C.green
      );
  const apexY = eaves + ((maxX - minX) / 2 + 0.1) * Math.tan(pitch);
  for (const [z, sign] of [
    [minZ, -1],
    [maxZ, 1],
  ] as const) {
    const left = sign > 0 ? minX - 0.1 : maxX + 0.1;
    const right = sign > 0 ? maxX + 0.1 : minX - 0.1;
    // ART finStation: goes when finStation is on for good
    if (!b.fin) {
      b.render.polygon(
        [
          [left, eaves, z],
          [right, eaves, z],
          [cx, apexY, z],
        ],
        C.gableRender,
        [sign, 0, 0]
      );
      b.paint.span(
        [minX - 0.1, eaves - 0.08, Math.min(z, z + sign * 0.07)],
        [maxX + 0.1, eaves + 0.08, Math.max(z, z + sign * 0.07)],
        C.iron
      );
      for (const dx of [-1.05, -0.35, 0.35, 1.05]) {
        const h = apexY - eaves - Math.abs(dx) * Math.tan(pitch) - 0.1;
        if (h > 0.2)
          b.paint.span(
            [cx + dx - 0.05, eaves + 0.08, Math.min(z, z + sign * 0.06)],
            [cx + dx + 0.05, eaves + h, Math.max(z, z + sign * 0.06)],
            C.iron
          );
      }
    }
    for (const side of [-1, 1])
      beam(
        b.paint,
        [cx + side * half, eaves - 0.08, z + sign * 0.35],
        [cx, ridge + 0.04, z + sign * 0.35],
        0.26,
        0.06,
        C.green
      );
  }
  if (b.fin) printFrame(b, maxX - 0.056, POSTER.y, POSTER.z, POSTER.width, POSTER.height, C.green);
  // Platform number on the shelter's front beam.
  b.paint.cylinder(
    0.36,
    0.36,
    0.05,
    [minX - 0.15, eaves - 0.55, (minZ + maxZ) / 2],
    C.green,
    24,
    'x'
  );
}

/** The platform clock, hung from the canopy beam and readable along the platform. */
export const RAILWAY_CLOCK = { x: CANOPY.columnX, y: 4.2, z: 55.25, radius: 0.38 } as const;
/** Front and back dial planes, just proud of each face. */
const CLOCK_DIALS = [1, -1] as const;
/** The clock that hangs in platform 2's shelter. */
const SHELTER_CLOCK = { x: SHELTER.minX + 0.24, y: SHELTER.eaves - 0.56, z: 52.8 } as const;
/** ART A18: all six outdoor dials, lit from behind and on the plant's time. */
const CLOCK_DIALS_LIT = artOn('A18') ? stationDials(RAILWAY_CLOCK, SHELTER_CLOCK) : null;

/** Lantern rows under the canopy and in the shelter. */
const CANOPY_LANTERNS_Z = [35, 44, 53, 62] as const;
const SHELTER_LANTERNS_Z = [45.5, 52.5] as const;
/**
 * The pool of light each hanging lantern throws at night, on the shared
 * light-spill quad: [x, y, z, radius]. Without them the platform under the
 * canopy was the darkest ground in the station.
 */
const RAILWAY_LANTERN_POOLS: readonly (readonly [number, number, number, number])[] = [
  ...CANOPY_LANTERNS_Z.map((z) => [B.maxX + 2.1, P, z, 2.6] as const),
  ...SHELTER_LANTERNS_Z.map((z) => [(SHELTER.minX + SHELTER.maxX) / 2, P, z, 2] as const),
  [
    RAILWAY_STATION.entranceSteps.face -
      RAILWAY_STATION.entranceSteps.landing -
      (RAILWAY_STATION.entranceSteps.rises - 1) * RAILWAY_STATION.entranceSteps.going -
      0.9,
    G,
    RAILWAY_STATION.entranceZ,
    2.2,
  ],
];

function buildClockAndLanterns(b: StationBatches) {
  const { x, y, z, radius } = RAILWAY_CLOCK;
  b.paint.cylinder(radius, radius, 0.18, [x, y, z], C.green, 28, 'z');
  for (const side of CLOCK_DIALS) {
    b.paint.cylinder(
      radius - 0.02,
      radius - 0.02,
      0.012,
      [x, y, z + side * 0.095],
      C.brass,
      28,
      'z'
    );
    // ART A18: the painted face and its marks go when A18 is on for good.
    if (CLOCK_DIALS_LIT) continue;
    b.paint.cylinder(
      radius - 0.07,
      radius - 0.07,
      0.012,
      [x, y, z + side * 0.1],
      C.clockFace,
      28,
      'z'
    );
    for (let hour = 0; hour < 12; hour++) {
      const angle = (hour / 12) * Math.PI * 2;
      const mark = new THREE.BoxGeometry(0.022, hour % 3 === 0 ? 0.07 : 0.045, 0.004)
        .translate(0, radius - 0.14, 0)
        .rotateZ(-angle)
        .translate(x, y, z + side * 0.107);
      b.paint.add(mark, C.clockMark);
    }
  }
  if (CLOCK_DIALS_LIT)
    drawDialMarks((mark, colour) => b.paint.add(mark, colour), CLOCK_DIALS_LIT, 'platform-1');
  for (const dx of [-0.12, 0.12])
    beam(
      b.paint,
      [x + dx, CANOPY.columnTop + 0.13, z],
      [x + dx, y + radius - 0.02, z],
      0.025,
      0.025,
      C.iron
    );

  // Hanging Victorian hexagonal lanterns: under the canopy's cross beams, in the
  // shelter, and on a bracket by the booking hall door. Frames are paint; glass is lens.
  const lantern = (lx: number, top: number, lz: number, drop: number) => {
    const lensY = top - drop - 0.28;
    // Ceiling canopy rose & down-rod
    b.paint.cylinder(0.065, 0.045, 0.04, [lx, top - 0.02, lz], C.iron, 8);
    beam(b.paint, [lx, top, lz], [lx, lensY + 0.34, lz], 0.024, 0.024, C.iron);
    // Stepped hexagonal Victorian crown, vented chimney cowl & finial ball
    b.paint.cylinder(0.024, 0.145, 0.12, [lx, lensY + 0.32, lz], C.iron, 6);
    b.paint.cylinder(0.185, 0.165, 0.055, [lx, lensY + 0.21, lz], C.iron, 6);
    b.paint.cylinder(0.045, 0.045, 0.045, [lx, lensY + 0.39, lz], C.iron, 6);
    // Lower hexagonal frame & decorative bottom drop finial
    b.paint.cylinder(0.13, 0.095, 0.05, [lx, lensY - 0.2, lz], C.iron, 6);
    b.paint.cylinder(0.038, 0.014, 0.06, [lx, lensY - 0.255, lz], C.iron, 6);
    // Six corner glazing bars framing the tapered hexagonal glass diffuser
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      beam(
        b.paint,
        [lx + ca * 0.152, lensY + 0.185, lz + sa * 0.152],
        [lx + ca * 0.115, lensY - 0.18, lz + sa * 0.115],
        0.015,
        0.015,
        C.iron
      );
    }
    b.lens.cylinder(0.132, 0.098, 0.36, [lx, lensY, lz], '#ffffff', 6);
  };
  for (const lz of CANOPY_LANTERNS_Z) lantern(B.maxX + 2.1, CANOPY.columnTop + 0.13, lz, 0.15);
  for (const lz of SHELTER_LANTERNS_Z)
    lantern((SHELTER.minX + SHELTER.maxX) / 2, SHELTER.eaves + 0.25, lz, 0.25);
  const ez = RAILWAY_STATION.entranceZ + 1.05;
  beam(b.paint, [B.minX - 0.1, 3.75, ez], [B.minX - 0.45, 3.75, ez], 0.04, 0.04, C.iron);
  lantern(B.minX - 0.45, 3.75, ez, 0.05);
}

function buildFurniture(b: StationBatches) {
  // Running-in boards: cream faces in green frames, on two posts each.
  for (const board of RAILWAY_NAMEBOARDS) {
    const [x, , z] = board.position;
    const out = board.facing;
    for (const dz of [-1.55, 1.55])
      b.paint.span([x - 0.06, P, z + dz - 0.06], [x + 0.06, P + 2.55, z + dz + 0.06], C.green);
    b.paint.span([x - 0.05, P + 1.8, z - 1.82], [x + 0.05, P + 2.62, z + 1.82], C.green);
    b.paint.span(
      [Math.min(x, x + out * 0.07), P + 1.87, z - 1.72],
      [Math.max(x, x + out * 0.07), P + 2.55, z + 1.72],
      C.board
    );
  }
  // Tubs of bedding plants along the platforms and either side of the steps.
  const tubs: V3[] = [
    [P1.minX + 1.2, P, 20],
    [P1.minX + 1.2, P, 27],
    [P1.minX + 1.2, P, 73],
    [P1.minX + 1.2, P, 80],
    [P2.maxX - 0.8, P, 36],
    [P2.maxX - 0.8, P, 62],
    [B.minX - 4.95, G, RAILWAY_STATION.entranceZ - 1.9],
    [B.minX - 4.95, G, RAILWAY_STATION.entranceZ + 1.9],
  ];
  tubs.forEach((at, i) => planter(b, at, 0.38, false, i + 3));
  // Station gardens on platform 1's open ends: a brick kerb round dark soil,
  // a clipped edging each side, three round shrubs down the middle and
  // bedding flowers in bands between them.
  const kerb = RAILWAY_STATION.gardenHeight;
  RAILWAY_STATION.gardens.forEach((g, gi) => {
    b.brick.span([g.minX, P, g.minZ], [g.maxX, P + kerb, g.maxZ], C.brick);
    b.paint.span(
      [g.minX - 0.04, P + kerb, g.minZ - 0.04],
      [g.maxX + 0.04, P + kerb + 0.05, g.maxZ + 0.04],
      C.coping
    );
    b.paint.span(
      [g.minX + 0.14, P + kerb + 0.05, g.minZ + 0.14],
      [g.maxX - 0.14, P + kerb + 0.07, g.maxZ - 0.14],
      C.soil
    );
    const top = P + kerb + 0.07;
    const cz = (g.minZ + g.maxZ) / 2;
    const midX = (g.minX + g.maxX) / 2;
    // ART finForecourt: what follows goes when finForecourt is on for good.
    if (b.garden) {
      platformGarden(b.paint, b.garden, g, top, gi);
      return;
    }
    const hedgeTones = [C.hedge, '#264d2b', '#3d6938'];
    // Trimmed smooth multi-clump English boxwood edging along both brick kerbs
    for (const x of [g.minX + 0.34, g.maxX - 0.34]) {
      b.paint.span(
        [x - 0.15, top, g.minZ + 0.24],
        [x + 0.15, top + 0.22, g.maxZ - 0.24],
        hedgeTones[0]
      );
      let ci = 0;
      for (let z = g.minZ + 0.72; z < g.maxZ - 0.6; z += 1.45) {
        b.paint.smoothSphere(
          0.22,
          [x + ((ci % 2) - 0.5) * 0.025, top + 0.17 + (ci % 2) * 0.025, z],
          hedgeTones[(ci + gi) % hedgeTones.length],
          [1.08, 0.7, 2.15],
          6,
          3
        );
        ci++;
      }
    }
    // Three smooth layered multi-lobe botanical specimen shrubs down the centreline
    for (const [si, dz] of [-3.3, 0, 3.3].entries()) {
      const sz = cz + dz;
      b.paint.smoothSphere(0.34, [midX, top + 0.31, sz], hedgeTones[0], [1.08, 0.92, 1.08], 7, 4);
      for (let lobe = 0; lobe < 4; lobe++) {
        const a = si * 1.1 + (lobe * Math.PI) / 2 + 0.35;
        b.paint.smoothSphere(
          0.24,
          [midX + Math.cos(a) * 0.23, top + 0.22 + (lobe % 2) * 0.07, sz + Math.sin(a) * 0.23],
          hedgeTones[(lobe + si + 1) % hedgeTones.length],
          [1.1, 0.82, 1.1],
          6,
          3
        );
      }
    }
    // Lush heritage bedding drifts: overlapping smooth leafy mounds topped by clustered blooms
    let fi = 0;
    for (let z = g.minZ + 0.72; z < g.maxZ - 0.55; z += 1.08) {
      if ([-3.3, 0, 3.3].some((dz) => Math.abs(z - (cz + dz)) < 0.85)) continue;
      const band = Math.floor((z - g.minZ) / 1.7) + gi;
      const col = C.flowers[band % C.flowers.length];
      const cols =
        fi % 2 === 0 ? [g.minX + 0.86, midX, g.maxX - 0.86] : [g.minX + 1.12, g.maxX - 1.12];
      for (const [xi, x] of cols.entries()) {
        const jx = (((fi * 7 + xi * 13) % 5) - 2) * 0.04;
        const jz = (((fi * 11 + xi * 5) % 5) - 2) * 0.05;
        const bx = x + jx;
        const bz = z + jz;
        b.paint.smoothSphere(
          0.25,
          [bx, top + 0.09, bz],
          hedgeTones[(fi + xi) % 3],
          [1.45, 0.48, 1.55],
          6,
          3
        );
        b.paint.smoothSphere(
          0.095,
          [bx - 0.06, top + 0.195, bz + 0.04],
          col,
          [1.15, 0.8, 1.15],
          6,
          3
        );
        b.paint.smoothSphere(
          0.08,
          [bx + 0.065, top + 0.18, bz - 0.045],
          col,
          [1.1, 0.78, 1.1],
          6,
          3
        );
      }
      fi++;
    }
  });
  // Baskets on the canopy columns.
  for (const [i, z] of [39.5, 48.5, 57.5, 66.5].entries()) {
    if (!b.garden)
      beam(
        b.paint,
        [CANOPY.columnX, 3.35, z],
        [CANOPY.columnX - 0.42, 3.35, z],
        0.035,
        0.035,
        C.iron
      );
    planter(b, [CANOPY.columnX - 0.42, 2.95, z], 0.24, true, i + 9);
  }
  // A red porters' barrow by the booking hall door loaded with vintage luggage & mail sack.
  const tx = B.maxX + 1.2;
  // Art F6: the way out of the booking hall comes through where it stood.
  const tz = b.panes ? 60.15 : 61.6;
  // A four-wheeled platform trolley: slatted timber bed on a red frame, cast-iron
  // hubbed wheels, end & side rails, T-handle, strapped leather trunks and MillOS mailbag.
  const bed = P + 0.36;
  for (const dx of [-0.4, 0.4])
    b.paint.span(
      [tx + dx - 0.04, bed - 0.08, tz - 0.8],
      [tx + dx + 0.04, bed, tz + 0.8],
      C.trolley
    );
  for (let i = 0; i < 5; i++) {
    const x = tx - 0.42 + i * 0.21;
    b.paint.span([x - 0.08, bed, tz - 0.82], [x + 0.08, bed + 0.035, tz + 0.82], C.timber);
  }
  for (const dz of [-0.55, 0.55]) {
    b.paint.cylinder(0.022, 0.022, 0.8, [tx, P + 0.14, tz + dz], C.iron, 8, 'x');
    for (const dx of [-0.36, 0.36]) {
      b.paint.cylinder(0.14, 0.14, 0.05, [tx + dx, P + 0.14, tz + dz], C.iron, 16, 'x');
      b.paint.cylinder(0.055, 0.055, 0.068, [tx + dx, P + 0.14, tz + dz], C.trolley, 10, 'x');
    }
  }
  for (const dx of [-0.38, 0.38])
    b.paint.span(
      [tx + dx - 0.025, bed, tz + 0.76],
      [tx + dx + 0.025, bed + 0.44, tz + 0.81],
      C.trolley
    );
  b.paint.span([tx - 0.4, bed + 0.39, tz + 0.76], [tx + 0.4, bed + 0.44, tz + 0.81], C.trolley);
  b.paint.span([tx - 0.38, bed + 0.19, tz + 0.77], [tx + 0.38, bed + 0.23, tz + 0.8], C.trolley);
  beam(b.paint, [tx, bed - 0.02, tz - 0.8], [tx, P + 0.95, tz - 1.35], 0.045, 0.045, C.iron);
  b.paint.cylinder(0.028, 0.028, 0.5, [tx, P + 0.95, tz - 1.35], C.iron, 10, 'x');
  // Vintage strapped leather luggage trunks & tied canvas mail sack on the oak deck
  const deckTop = bed + 0.035;
  // Large steamer trunk
  // ART finForecourt: the trunks and the sack go when finForecourt is on for good.
  const kept = b.paint.size;
  b.paint.span([tx - 0.32, deckTop, tz + 0.06], [tx + 0.32, deckTop + 0.34, tz + 0.62], '#6d4428');
  for (const lz of [tz + 0.18, tz + 0.5]) {
    b.paint.span(
      [tx - 0.33, deckTop, lz - 0.024],
      [tx + 0.33, deckTop + 0.35, lz + 0.024],
      '#3c2516'
    );
  }
  b.paint.span(
    [tx - 0.325, deckTop + 0.31, tz + 0.055],
    [tx + 0.325, deckTop + 0.345, tz + 0.085],
    C.brass
  );
  b.paint.span(
    [tx - 0.325, deckTop + 0.31, tz + 0.595],
    [tx + 0.325, deckTop + 0.345, tz + 0.625],
    C.brass
  );
  // Smaller vintage suitcase stacked atop the steamer trunk
  b.paint.span(
    [tx - 0.22, deckTop + 0.345, tz + 0.14],
    [tx + 0.22, deckTop + 0.54, tz + 0.5],
    '#8a5d3b'
  );
  b.paint.span(
    [tx - 0.07, deckTop + 0.54, tz + 0.29],
    [tx + 0.07, deckTop + 0.585, tz + 0.35],
    '#3c2516'
  );
  // Plump tied linen canvas postal/mill sack toward the front end
  b.paint.smoothSphere(
    0.24,
    [tx - 0.04, deckTop + 0.18, tz - 0.34],
    C.board,
    [1.15, 0.78, 1.35],
    10,
    7
  );
  b.paint.cylinder(0.06, 0.08, 0.06, [tx - 0.04, deckTop + 0.35, tz - 0.34], '#7a5c3a', 8);
  if (FORECOURT_FINISH.boards) {
    b.paint.takeBack(kept);
    addLuggage((part, colour) => b.paint.add(part, colour), 'mail', [tx, deckTop, tz]);
  }
}

/** Running-in boards: world position (y on the platform) and the side their face looks to. */
export const RAILWAY_NAMEBOARDS: readonly { position: V3; facing: 1 | -1 }[] = [
  { position: [P1.minX + 2.4, P, 17], facing: 1 },
  { position: [P1.minX + 2.4, P, 83], facing: 1 },
  { position: [P2.maxX - 0.7, P, 21], facing: -1 },
  { position: [P2.maxX - 0.7, P, 79], facing: -1 },
];

/** Victorian lamp standards on both platforms and the forecourt: [x, y, z, pool radius]. */
export const RAILWAY_LAMPS: readonly (readonly [number, number, number, number])[] = [
  [P1.maxX - 3.2, P, 16, 2.9],
  [P1.maxX - 3.2, P, 27, 2.9],
  [P1.maxX - 3.2, P, 73, 2.9],
  [P1.maxX - 3.2, P, 84, 2.9],
  [P2.minX + 2.6, P, 17, 1.8],
  [P2.minX + 2.6, P, 31, 1.8],
  [P2.minX + 2.6, P, 67, 1.8],
  [P2.minX + 2.6, P, 81, 1.8],
  [RAILWAY_STATION.forecourt.minX + 1.1, G, 45, 4.5],
  [RAILWAY_STATION.forecourt.minX + 1.1, G, 67, 4.5],
];

/** Benches under the canopy, beyond the building and in the shelter. */
export const RAILWAY_BENCHES: BenchInstanceData[] = [
  { position: [B.maxX + 0.75, P, 44], rotation: Math.PI / 2 },
  { position: [B.maxX + 0.75, P, 53], rotation: Math.PI / 2 },
  { position: [B.maxX + 0.75, P, 65], rotation: Math.PI / 2 },
  { position: [P1.minX + 1.1, P, 23.5], rotation: Math.PI / 2 },
  { position: [P1.minX + 1.1, P, 76.5], rotation: Math.PI / 2 },
  { position: [SHELTER.maxX - 0.6, P, 46], rotation: -Math.PI / 2 },
  { position: [SHELTER.maxX - 0.6, P, 52], rotation: -Math.PI / 2 },
];

/** The station's batches; `open` gives the building rooms and adds their panes. */
export function buildRailwayStationGeometry(open = false, finished = open && FIN) {
  const batches: StationBatches = {
    brick: new RailwayGeometry(),
    render: new RailwayGeometry(),
    roof: new RailwayGeometry(),
    paving: new RailwayGeometry(),
    paint: new RailwayGeometry(),
    glass: new RailwayGeometry(),
    lens: new RailwayGeometry(),
    ...(open && { panes: new RailwayGeometry() }),
    ...(FORECOURT_FINISH.planting && { garden: new PotPlants() }),
    fin: finished,
    ends: finished && ENDS,
  };
  buildPlatforms(batches);
  buildBuilding(batches);
  buildCanopy(batches);
  buildShelter(batches);
  buildClockAndLanterns(batches);
  buildFurniture(batches);
  if (batches.ends) {
    frameJoints(batches.paint, C.green);
    oddBricks(batches.brick, G + 0.3, PLINTH_TOP - 0.02, P + 0.16);
  }
  const drawn = batches.paint.finish('railway-station-paint');
  const paint = batches.ends ? weathered(drawn, wornFrame()) : drawn;
  if (batches.garden) paint.userData.garden = batches.garden.pack();
  const brick = batches.brick.finish('railway-station-brick');
  const render = batches.render.finish('railway-station-render');
  return {
    brick: finished
      ? weathered(
          brick,
          batches.ends
            ? wornBrick(brickWalls(G, PLINTH_TOP, WING_EAVES), PLINTH_TOP)
            : brickWalls(G, PLINTH_TOP, WING_EAVES)
        )
      : brick,
    render: finished
      ? weathered(
          render,
          plasterWalls({
            front: GABLE.front,
            eaves: GABLE.eaves,
            studs: gableStuds(GABLE),
            rail: GABLE.eaves + 1.55,
          })
        )
      : render,
    roof: batches.roof.finish('railway-station-roof'),
    paving: batches.paving.finish('railway-station-paving'),
    paint,
    // Every pane is a clear one once the building has rooms behind them.
    ...(!batches.glass.empty && { glass: batches.glass.finish('railway-station-glass') }),
    lens: batches.lens.finish('railway-station-lens'),
    ...(batches.panes && { panes: batches.panes.finish('railway-station-panes') }),
  };
}

// Clock hands: two per dial, pivoting at their foot, sized by scale.
const CLOCK_HAND_GEOMETRY = new THREE.BoxGeometry(0.024, 1, 0.006).translate(0, 0.42, 0);
const CLOCK_HAND_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#16191a',
  roughness: 0.34,
  metalness: 0.25,
  envMapIntensity: 1.05,
});
const CLOCK_HANDS = CLOCK_DIALS.flatMap((side) => [
  { side, length: 0.17, minute: false },
  { side, length: 0.25, minute: true },
]);
const _handMatrix = new THREE.Matrix4();
const _handPosition = new THREE.Vector3();
const _handRotation = new THREE.Quaternion();
const _handScale = new THREE.Vector3();
const _handAxis = new THREE.Vector3(0, 0, 1);

const LETTERING = '#1f4d36';
/** ART finStation: paint lies in the shade of the board it is painted on. */
const SHADED = { receiveShadow: FIN } as const;

/** Between the two north benches, on a panel with no window in it. */
const OPEN_NOTICE_Z = 51.77;

function createRailwayPlatformCraftGeometry(open = false): THREE.BufferGeometry {
  const b = new RailwayGeometry();
  const iron = '#222b2e';
  const heritageGreen = '#1f4b3a';
  const brass = '#c29f46';
  const trunkWood = '#5c341f';
  const oakWood = '#7d5633';
  const leatherTan = '#9e6a3c';
  const mailCanvas = '#dcd2ba';
  const mailCord = '#7c4d2e';
  const noticeCream = '#efe5cf';
  const galvChurn = '#9aa4ac';
  const helpBlue = '#1f5a8c';
  const boxwood = '#2f5430';
  const boxwoodLight = '#456d3d';
  const geraniumRed = '#b8322c';
  const marigold = '#d69728';
  const lavender = '#6e5c94';
  const soilDark = '#3a2d22';

  // Four cast-iron & heritage-green slatted platform litter bins paired beside Platform 1 & 2 benches.
  for (const [bx, bz] of [
    [B.maxX + 0.55, open ? 66.75 : 63.1],
    [B.maxX + 0.55, 42.1],
    [SHELTER.maxX - 0.55, 44.1],
    [SHELTER.maxX - 0.55, 54.4],
  ] as const) {
    b.cylinder(0.24, 0.26, 0.06, [bx, P + 0.03, bz], iron, 10);
    b.cylinder(0.21, 0.19, 0.64, [bx, P + 0.38, bz], heritageGreen, 10);
    b.cylinder(0.23, 0.23, 0.045, [bx, P + 0.72, bz], iron, 10);
    b.cylinder(0.18, 0.24, 0.14, [bx, P + 0.89, bz], iron, 10);
    b.cylinder(0.035, 0.045, 0.045, [bx, P + 0.98, bz], brass, 8);
  }

  // Vintage station luggage stack (brass-cornered steamer trunk, leather valise & tied mail sacks) on Platform 1.
  // ART finForecourt: the old loads and barrels go when finForecourt is on for good.
  const load: AddPart = (part, colour) => b.add(part, colour);
  let kept = b.size;
  const lx = B.maxX + 0.44;
  const lz = 58.6;
  b.box([0.52, 0.42, 0.78], [lx, P + 0.21, lz], trunkWood);
  // Brass banding straps & corner clasps on the steamer trunk.
  for (const dz of [-0.26, 0.26]) {
    b.box([0.545, 0.435, 0.045], [lx, P + 0.21, lz + dz], brass);
  }
  b.box([0.55, 0.04, 0.8], [lx, P + 0.415, lz], iron);
  // Tan leather suitcase resting squarely atop the steamer trunk.
  b.box([0.38, 0.2, 0.58], [lx, P + 0.535, lz - 0.04], leatherTan);
  b.box([0.06, 0.05, 0.16], [lx + 0.205, P + 0.54, lz - 0.04], trunkWood);
  // Pair of tied cream-canvas Royal Mail sacks leaning beside the trunk.
  b.cylinder(0.18, 0.22, 0.52, [lx + 0.02, P + 0.26, lz + 0.6], mailCanvas, 10);
  b.cylinder(0.11, 0.14, 0.06, [lx + 0.02, P + 0.54, lz + 0.6], mailCord, 10);
  b.cylinder(0.15, 0.19, 0.44, [lx + 0.34, P + 0.22, lz + 0.44], mailCanvas, 10);
  b.cylinder(0.09, 0.12, 0.05, [lx + 0.34, P + 0.46, lz + 0.44], mailCord, 10);
  if (FORECOURT_FINISH.boards) {
    b.takeBack(kept);
    addLuggage(load, 'traveller', [B.maxX + 0.36, P, lz]);
  }

  // Brass-framed heritage departures notice board bolted onto Platform 1 brick wall.
  // Art F6: it hung where the way out of the hall now is.
  const noticeZ = open ? OPEN_NOTICE_Z : 61.5;
  const noticeWidth = open ? 0.68 : 1;
  b.box([0.08, 0.92, 1.36 * noticeWidth], [B.maxX + 0.04, P + 1.56, noticeZ], heritageGreen);
  b.box([0.04, 0.76, 1.18 * noticeWidth], [B.maxX + 0.085, P + 1.56, noticeZ], noticeCream);
  b.box([0.14, 0.055, 1.44 * noticeWidth], [B.maxX + 0.06, P + 2.045, noticeZ], iron);

  // --- Platform 2 Heritage Shelter & Concourse Craft ---

  // 1. Glazed brass-framed Timetable & Route-Map Cabinet mounted on Platform 2 shelter back screen
  // (centered at z = 48.0, cleanly between north bench [45.1..46.9] and flour poster [49.5..50.7]).
  const tx = SHELTER.maxX - 0.1;
  const tz = 47.95;
  b.box([0.1, 1.06, 1.32], [tx, P + 1.62, tz], heritageGreen);
  b.box([0.14, 0.06, 1.42], [tx - 0.02, P + 2.18, tz], iron);
  b.box([0.03, 0.92, 1.18], [tx - 0.055, P + 1.62, tz], brass);
  b.box([0.03, 0.84, 1.1], [tx - 0.068, P + 1.62, tz], noticeCream);
  // Timetable header bar & printed columns
  kept = b.size;
  b.box([0.018, 0.12, 1.0], [tx - 0.082, P + 1.94, tz], heritageGreen);
  for (const dz of [-0.32, 0, 0.32] as const) {
    b.box([0.015, 0.56, 0.24], [tx - 0.082, P + 1.54, tz + dz], '#d8ceba');
  }
  if (FORECOURT_FINISH.boards) b.takeBack(kept);

  // 2. Heritage hanging enamel directional board (z = 45.2) & brass-rimmed shelter clock (z = 52.8)
  // suspended under Platform 2's front eaves beam, balancing the central "2" roundel at z = 49.0.
  const beamX = SHELTER.minX + 0.24;
  const boardZ = 45.2;
  for (const dz of [-0.62, 0.62] as const) {
    b.cylinder(0.018, 0.018, 0.46, [beamX, SHELTER.eaves - 0.22, boardZ + dz], iron, 6);
  }
  b.box([0.07, 0.38, 1.56], [beamX, SHELTER.eaves - 0.56, boardZ], heritageGreen);
  b.box([0.086, 0.28, 1.44], [beamX, SHELTER.eaves - 0.56, boardZ], noticeCream);
  kept = b.size;
  b.box([0.094, 0.07, 1.12], [beamX, SHELTER.eaves - 0.51, boardZ], heritageGreen);
  b.box([0.094, 0.045, 0.78], [beamX, SHELTER.eaves - 0.62, boardZ], iron);
  if (FORECOURT_FINISH.boards) b.takeBack(kept);

  // Double-sided brass platform shelter clock at z = 52.8.
  const clkZ = 52.8;
  b.cylinder(0.022, 0.022, 0.36, [beamX, SHELTER.eaves - 0.18, clkZ], iron, 8);
  b.cylinder(0.32, 0.32, 0.14, [beamX, SHELTER.eaves - 0.56, clkZ], heritageGreen, 20, 'x');
  for (const side of [-1, 1] as const) {
    b.cylinder(
      0.29,
      0.29,
      0.015,
      [beamX + side * 0.075, SHELTER.eaves - 0.56, clkZ],
      brass,
      20,
      'x'
    );
    // ART A18: the painted face and its stopped hands go when A18 is on for good.
    if (CLOCK_DIALS_LIT) continue;
    b.cylinder(
      0.24,
      0.24,
      0.015,
      [beamX + side * 0.082, SHELTER.eaves - 0.56, clkZ],
      noticeCream,
      20,
      'x'
    );
    // Clock hands fixed at 10:10 silhouette
    b.box([0.012, 0.15, 0.022], [beamX + side * 0.092, SHELTER.eaves - 0.5, clkZ - 0.04], iron);
    b.box([0.012, 0.022, 0.18], [beamX + side * 0.092, SHELTER.eaves - 0.54, clkZ + 0.05], iron);
  }
  if (CLOCK_DIALS_LIT)
    drawDialMarks((mark, colour) => b.add(mark, colour), CLOCK_DIALS_LIT, 'platform-2');

  // 3. Vintage 4-wheeled railway parcel & milk-churn trolley beside Platform 2's south shelter cheek.
  const px = SHELTER.maxX - 0.92;
  const pz = 58.1;
  // Slatted oak deck & iron chassis frame
  b.box([0.84, 0.07, 1.56], [px, P + 0.34, pz], oakWood);
  b.box([0.88, 0.05, 1.62], [px, P + 0.29, pz], heritageGreen);
  // Four cast-iron trolley wheels grounded cleanly at P
  for (const dx of [-0.36, 0.36] as const) {
    for (const dz of [-0.56, 0.56] as const) {
      b.cylinder(0.16, 0.16, 0.06, [px + dx, P + 0.16, pz + dz], iron, 12, 'x');
      b.cylinder(0.045, 0.045, 0.08, [px + dx, P + 0.16, pz + dz], brass, 8, 'x');
    }
  }
  // Upright slatted end gate & iron pull handle at +Z
  for (const dx of [-0.36, 0.36] as const) {
    b.box([0.055, 0.72, 0.055], [px + dx, P + 0.72, pz + 0.74], heritageGreen);
  }
  for (const dy of [0.56, 0.78, 1.0] as const) {
    b.box([0.78, 0.07, 0.04], [px, P + dy, pz + 0.74], oakWood);
  }
  // Steamer trunk, strapped leather valise & twin galvanized dairy milk churns on the trolley deck
  kept = b.size;
  b.box([0.56, 0.38, 0.74], [px, P + 0.565, pz + 0.26], trunkWood);
  for (const dz of [0.04, 0.48] as const) {
    b.box([0.585, 0.395, 0.04], [px, P + 0.565, pz + dz], brass);
  }
  b.box([0.38, 0.2, 0.52], [px - 0.03, P + 0.855, pz + 0.26], leatherTan);
  for (const [cx, cz] of [
    [px - 0.18, pz - 0.44],
    [px + 0.2, pz - 0.4],
  ] as const) {
    b.cylinder(0.145, 0.16, 0.46, [cx, P + 0.605, cz], galvChurn, 12);
    b.cylinder(0.095, 0.145, 0.14, [cx, P + 0.905, cz], galvChurn, 12);
    b.cylinder(0.115, 0.105, 0.07, [cx, P + 1.005, cz], iron, 12);
  }
  if (FORECOURT_FINISH.boards) {
    b.takeBack(kept);
    addLuggage(load, 'dairy', [px, P + 0.375, pz]);
  }

  // 4. Heritage Passenger Assistance / Emergency Help Point Pillar north of Platform 2 shelter.
  const hx = SHELTER.maxX - 0.58;
  const hz = 39.6;
  b.box([0.38, 0.1, 0.38], [hx, P + 0.05, hz], iron);
  b.box([0.24, 1.44, 0.28], [hx, P + 0.82, hz], heritageGreen);
  b.box([0.28, 0.08, 0.34], [hx, P + 1.56, hz], iron);
  b.box([0.04, 0.26, 0.22], [hx - 0.125, P + 1.32, hz], helpBlue);
  b.box([0.04, 0.34, 0.2], [hx - 0.125, P + 0.98, hz], brass);
  b.box([0.025, 0.24, 0.14], [hx - 0.14, P + 0.98, hz], iron);

  // 5. Four iron-hooped oak floral half-barrel planters framing Platform 2's shelter & concourse.
  const p2Barrels: readonly [number, number, string][] = [
    [SHELTER.maxX - 0.62, 40.8, geraniumRed],
    [SHELTER.maxX - 0.62, 56.85, marigold],
    [P2.maxX - 0.72, 33.4, lavender],
    [P2.maxX - 0.72, 64.6, geraniumRed],
  ];
  const plants = FORECOURT_FINISH.planting ? new PotPlants() : null;
  for (const [i, [fx, fz, bloomHex]] of p2Barrels.entries()) {
    if (plants) {
      const kind = (['ball', 'bedding', 'lavender', 'bedding'] as const)[i];
      plantedBarrel(b, plants, [fx, P, fz], 0.36, kind, i + 20);
      continue;
    }
    b.cylinder(0.36, 0.31, 0.48, [fx, P + 0.24, fz], oakWood, 12);
    b.cylinder(0.365, 0.355, 0.045, [fx, P + 0.39, fz], iron, 12);
    b.cylinder(0.33, 0.32, 0.045, [fx, P + 0.12, fz], iron, 12);
    b.cylinder(0.32, 0.32, 0.04, [fx, P + 0.47, fz], soilDark, 12);
    // Layered evergreen mound + bright cottage-flower clusters
    b.add(
      new THREE.SphereGeometry(0.3, 8, 6).scale(1.1, 0.78, 1.1).translate(fx, P + 0.6, fz),
      boxwood
    );
    b.add(
      new THREE.SphereGeometry(0.22, 7, 5)
        .scale(1.05, 0.85, 1.05)
        .translate(fx - 0.06, P + 0.72, fz + 0.05),
      boxwoodLight
    );
    for (const [dx, dy, dz] of [
      [-0.14, 0.78, -0.09],
      [0.12, 0.81, -0.08],
      [-0.08, 0.83, 0.13],
      [0.14, 0.76, 0.11],
      [0.0, 0.88, 0.0],
    ] as const) {
      b.add(new THREE.SphereGeometry(0.075, 6, 5).translate(fx + dx, P + dy, fz + dz), bloomHex);
    }
  }

  const craft = b.finish('railway-platform-craft');
  if (plants) craft.userData.garden = plants.pack();
  return craft;
}

/** Platform 2's timetable, and both faces of the board hung over its waiting room. */
const PLATFORM_BOARDS = FORECOURT_FINISH.boards
  ? mergeQuads(
      [
        sheetQuad('timetable', [SHELTER.maxX - 0.186, P + 1.62, 47.95], -Math.PI / 2),
        ...[-1, 1].map((side) =>
          sheetQuad(
            'platform',
            [SHELTER.minX + 0.24 + side * 0.047, SHELTER.eaves - 0.56, 45.2],
            (side * Math.PI) / 2
          )
        ),
      ],
      'railway-platform-boards'
    )
  : null;

const RAILWAY_PLATFORM_CRAFT_GEOMETRY = createRailwayPlatformCraftGeometry(artOn('F6'));
const RAILWAY_PLATFORM_CRAFT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'railway-platform-craft',
    vertexColors: true,
    roughness: 0.5,
    metalness: 0,
    envMapIntensity: 1.05,
  }),
  'painted',
  { weatherWet: true, ...(FIN && { streak: 0 }) }
);

export const RailwayStation: React.FC = React.memo(() => {
  const open = useArtSwitch('F6');
  const geometry = useMemo(() => buildRailwayStationGeometry(open), [open]);
  useLayoutEffect(
    () => () => Object.values(geometry).forEach((part) => part?.dispose()),
    [geometry]
  );
  const handsRef = useRef<THREE.InstancedMesh>(null);
  const lastLampLevelRef = useRef(Number.NaN);
  const lastClockHourRef = useRef(Number.NaN);
  useFrame(() => {
    const hour = useGameSimulationStore.getState().gameTime;
    const safe = Number.isFinite(hour) ? hour : 12;
    const level = EXTERIOR_LAMP_LEVEL.value;
    // Gentle late-afternoon golden-hour booking-hall glow (zero at noon).
    const goldenHour =
      THREE.MathUtils.smoothstep(safe, 16.0, 16.75) *
      (1 - THREE.MathUtils.smoothstep(safe, 17.75, 18.75));
    const glassLevel = level;
    const targetEmissive = Math.max(level * 1.25, goldenHour * 0.12);
    // Also compare the live value: leaving blueprint mode writes back the
    // intensity captured when it was entered (WireframeOverlay.restoreScene).
    if (
      glassLevel !== lastLampLevelRef.current ||
      RAILWAY_GLASS_MATERIAL.emissiveIntensity !== targetEmissive
    ) {
      lastLampLevelRef.current = glassLevel;
      RAILWAY_GLASS_MATERIAL.color.copy(DAY_GLASS).lerp(NIGHT_GLASS, glassLevel);
      RAILWAY_GLASS_MATERIAL.emissiveIntensity = targetEmissive;
    }
    // The platform clock keeps the plant's own time.
    const hands = handsRef.current;
    if (!hands) return;
    if (safe === lastClockHourRef.current) return;
    lastClockHourRef.current = safe;
    const minuteTurn = ((safe * 60) % 60) / 60;
    const hourTurn = (safe % 12) / 12;
    for (let i = 0; i < CLOCK_HANDS.length; i++) {
      const hand = CLOCK_HANDS[i];
      const turn = (hand.minute ? minuteTurn : hourTurn) * Math.PI * 2;
      // Clockwise as seen from whichever side the dial faces.
      _handRotation.setFromAxisAngle(_handAxis, -hand.side * turn);
      _handPosition.set(
        RAILWAY_CLOCK.x,
        RAILWAY_CLOCK.y,
        RAILWAY_CLOCK.z + hand.side * (0.11 + (hand.minute ? 0.006 : 0))
      );
      _handScale.set(1, hand.length, 1);
      hands.setMatrixAt(i, _handMatrix.compose(_handPosition, _handRotation, _handScale));
    }
    hands.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="railway-station">
      <mesh
        name="railway-station-brick"
        geometry={geometry.brick}
        material={BRICK_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh
        name="railway-station-render"
        geometry={geometry.render}
        material={RENDER_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh
        name="railway-station-roof"
        geometry={geometry.roof}
        material={ROOF_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh
        name="railway-station-paving"
        geometry={geometry.paving}
        material={PAVING_MATERIAL}
        receiveShadow
      />
      {ENDS && open && FIN && <StationLawnMesh />}
      <mesh
        name="railway-station-paint"
        geometry={geometry.paint}
        material={PAINT_MATERIAL}
        castShadow
        receiveShadow
      />
      {geometry.glass && (
        <mesh
          name="railway-station-glass"
          geometry={geometry.glass}
          material={RAILWAY_GLASS_MATERIAL}
        />
      )}

      {geometry.panes && <StationHall panes={geometry.panes} />}

      {/* Lantern glass under the canopy, in the shelter and by the door. No new light. */}
      <mesh
        name="railway-station-lens"
        geometry={geometry.lens}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
      />
      {CLOCK_DIALS_LIT ? (
        <StationClocks dials={CLOCK_DIALS_LIT} />
      ) : (
        // ART A18: platform 1's own hands go when A18 is on for good.
        <instancedMesh
          name="railway-clock-hands"
          ref={handsRef}
          args={[CLOCK_HAND_GEOMETRY, CLOCK_HAND_MATERIAL, CLOCK_HANDS.length]}
          frustumCulled={false}
        />
      )}
      {/* A railway flour poster on the shelter screen, facing the trains. It
          sits 1.1 m along from the centre, so the hanging "2" disc in front
          of the shelter never covers it. */}
      <group
        position={[SHELTER.maxX - 0.075, P + 2.05, (SHELTER.minZ + SHELTER.maxZ) / 2 + 1.1]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <HeritagePoster brand="flour" width={1.15} height={1.6} pasted={FIN} />
      </group>

      {/* Painted lettering, lit with the boards it is painted on. */}
      <SceneText
        name="railway-gable-lettering"
        position={[GABLE.front - 0.145, 5.15, GABLE_MID]}
        rotation={[0, -Math.PI / 2, 0]}
        fontSize={0.48}
        color="#faf3de"
        anchorX="center"
        anchorY="middle"
        surface="painted"
        {...SHADED}
        font={RAILWAY_LETTERING_FONT}
      >
        {`${RAILWAY_STATION.name} Station`}
      </SceneText>
      {RAILWAY_NAMEBOARDS.map(({ position: [x, y, z], facing }) => (
        <React.Fragment key={`railway-nameboard-${x}-${z}`}>
          <SceneText
            name="railway-nameboard-lettering"
            position={[x + facing * 0.075, y + 2.21, z]}
            rotation={[0, (facing * Math.PI) / 2, 0]}
            fontSize={0.48}
            color={LETTERING}
            anchorX="center"
            anchorY="middle"
            surface="painted"
            {...SHADED}
            font={RAILWAY_LETTERING_FONT}
          >
            {/* Mixed case, as Translink's Ocean Sans nameboards were: the
                diamond tittle and the humanist lowercase are what make the
                face recognisable; in capitals it read as a generic sans. */}
            {RAILWAY_STATION.name}
          </SceneText>
          {facing === -1 && (
            <SceneText
              name="railway-nameboard-lettering-east"
              position={[x - facing * 0.075, y + 2.21, z]}
              rotation={[0, (-facing * Math.PI) / 2, 0]}
              fontSize={0.48}
              color="#faf3de"
              anchorX="center"
              anchorY="middle"
              surface="painted"
              {...SHADED}
              font={RAILWAY_LETTERING_FONT}
            >
              {RAILWAY_STATION.name}
            </SceneText>
          )}
        </React.Fragment>
      ))}
      <SceneText
        position={[CANOPY.columnX + 0.085, CANOPY.columnTop - 0.35, 50.75]}
        rotation={[0, Math.PI / 2, 0]}
        fontSize={0.5}
        color="#efe2bd"
        anchorX="center"
        anchorY="middle"
        surface="painted"
        {...SHADED}
        font={RAILWAY_LETTERING_FONT}
      >
        1
      </SceneText>
      <SceneText
        position={[SHELTER.minX - 0.18, SHELTER.eaves - 0.55, (SHELTER.minZ + SHELTER.maxZ) / 2]}
        rotation={[0, -Math.PI / 2, 0]}
        fontSize={0.44}
        color="#efe2bd"
        anchorX="center"
        anchorY="middle"
        surface="painted"
        {...SHADED}
        font={RAILWAY_LETTERING_FONT}
      >
        2
      </SceneText>

      {RAILWAY_LANTERN_POOLS.map(([x, y, z, radius]) => (
        <group key={`railway-lantern-pool-${x}-${z}`} position={[x, y, z]}>
          <ExteriorLampPool radius={radius} />
        </group>
      ))}

      <ParkBenchInstances benches={RAILWAY_BENCHES} />
      {/* Wave V heritage platform furniture: cast-iron litter bins, luggage trunk/mail sacks & timetable case */}
      <mesh
        name="railway-platform-craft"
        geometry={RAILWAY_PLATFORM_CRAFT_GEOMETRY}
        material={RAILWAY_PLATFORM_CRAFT_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      {PLATFORM_BOARDS && (
        <mesh
          name="railway-platform-boards"
          geometry={PLATFORM_BOARDS}
          material={stationSheetMaterial()}
          receiveShadow
          dispose={null}
        />
      )}
      <SceneText
        position={[B.maxX + 0.112, P + 1.56, open ? OPEN_NOTICE_Z : 61.5]}
        rotation={[0, Math.PI / 2, 0]}
        fontSize={open ? 0.066 : 0.095}
        color="#1d2b24"
        anchorX="center"
        anchorY="middle"
        surface="painted"
        {...SHADED}
        font={RAILWAY_LETTERING_FONT}
      >
        {'RIVERSIDE DEPARTURES\n08:15  MILLFORD\n09:00  VALLEY JCT\n10:30  HIGHCREST'}
      </SceneText>
    </group>
  );
});
RailwayStation.displayName = 'RailwayStation';

/** Platform-edge offset re-exported for the colliders and tests that measure it. */
export { PLATFORM_EDGE_OFFSET };
