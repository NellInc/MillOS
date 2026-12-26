import React, { useMemo } from 'react';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { GeneratedBody } from '../models/GeneratedModel';
import { CastleLowSun } from './CastleLowSun';
import { CastleSteps } from './CastleSteps';
import {
  CASTLE_ROCK_OUTLINE,
  CASTLE_ROCK_SINK,
  CASTLE_COURT_HEIGHT,
} from '../../constants/castleAccess';
import { carryGarden, gardenOf, GardenPlot as PlotGeometry } from '../garden/gardenPlot';
import { SPECIES } from '../garden/plantMarks';
import { NearDetail } from '../infrastructure/NearDetail';
import { PlantedBeds } from '../garden/PlantedBeds';
import { applyWorldSurface } from '../../utils/worldSurface';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { EXTERIOR_LAMP_LENS_MATERIAL, ExteriorLampPool } from '../exterior/ExteriorLighting';
import { SceneText } from '../shared/SceneText';
import { artOn } from '../../runtime/artSwitches';
import { CASTLE_PENNANTS } from './clothFlag';
import { ClothFlags } from './ClothFlags';
import { CASTLE_CLOTH_MATERIAL, takeCloth } from './castleCloth';
import { addBelvedere } from './castleBelvedere';
import { addCourtyard, addPortcullis, arcadeLenses, COURT_POOLS } from './castleCourtyard';
import { CastleFountainWater, TelescopeView } from './CastleCourt';
export { CASTLE_ROCK_SINK } from '../../constants/castleAccess';

interface FairytaleCastleProps {
  position?: [number, number, number];
  scale?: number;
  rotation?: [number, number, number];
}

/**
 * The historical export name is retained for MillScene and terrain consumers.
 * Both delivery and loading/error fallback follow Neuschwanstein: an elongated
 * white palas, curved blue slate roofs, one dominant round tower and a lower court.
 * Detailed editable geometry: scripts/blender/build_neuschwanstein_castle.py.
 */
const PLASTER = '#f6f7f2';
const TILE = '#306496';
const STONE = '#e6eef2';
const ROOF_PROFILE = [
  [1, 0],
  [0.74, 0.15],
  [0.39, 0.5],
  [0, 1],
] as const;

// x, z, width, depth, eave, ridge. Same wing datums as the authored delivery.
const WINGS = [
  [-5, -4, 13, 26, 25, 34.8],
  [13, 0.7, 4.8, 22, 13, 17.3],
  [-9.5, 12.35, 10, 5.9, 11.4, 16],
  [12.65, -10.6, 4.4, 4.4, 27.15, 29.6],
] as const;

function hipRoof(width: number, depth: number, rise: number, gable = false): THREE.BufferGeometry {
  const alongX = width >= depth;
  const w = alongX ? width : depth;
  const d = alongX ? depth : width;
  const pyramid = w < 5.5;
  // Same flared eaves as the authored delivery, keeping its apex/eave datums.
  if (gable || pyramid) {
    const vertices: number[] = [];
    const roof: number[] = [];
    const ends: number[] = [];
    const add = (x: number, y: number, z: number) => {
      vertices.push(...(alongX ? [x, y, z] : [z, y, -x]));
    };
    if (gable) {
      const profile = [
        ...ROOF_PROFILE.map(([r, t]) => new THREE.Vector2((-d / 2) * r, rise * t)),
        ...ROOF_PROFILE.slice(0, -1)
          .reverse()
          .map(([r, t]) => new THREE.Vector2((d / 2) * r, rise * t)),
      ];
      for (const x of [-w / 2, w / 2]) for (const p of profile) add(x, p.y, p.x);
      const n = profile.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        roof.push(i, j, n + j, i, n + j, n + i);
      }
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(profile, []))
        ends.push(a, b, c, n + a, n + c, n + b);
    } else {
      for (const [r, t] of ROOF_PROFILE.slice(0, -1))
        for (const [x, z] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ])
          add((x * w * r) / 2, t * rise, (z * d * r) / 2);
      add(0, rise, 0);
      for (let level = 0; level < 2; level++)
        for (let i = 0; i < 4; i++) {
          const a = level * 4 + i,
            b = level * 4 + ((i + 1) % 4);
          roof.push(a, a + 4, b + 4, a, b + 4, b);
        }
      for (let i = 0; i < 4; i++) roof.push(8 + i, 12, 8 + ((i + 1) % 4));
      roof.push(0, 1, 2, 0, 2, 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex([...roof, ...ends]);
    geometry.addGroup(0, roof.length, 0);
    if (ends.length) geometry.addGroup(roof.length, ends.length, 1);
    geometry.computeVertexNormals();
    return geometry;
  }

  const inset = gable ? 0 : Math.min(d * 0.7, w * 0.25);
  const points = [
    [-w / 2, 0, -d / 2],
    [w / 2, 0, -d / 2],
    [w / 2, 0, d / 2],
    [-w / 2, 0, d / 2],
    ...(pyramid
      ? [[0, rise, 0]]
      : [
          [-w / 2 + inset, rise, 0],
          [w / 2 - inset, rise, 0],
        ]),
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      points.flatMap(([x, y, z]) => (alongX ? [x, y, z] : [z, y, -x])),
      3
    )
  );
  geometry.setIndex(
    pyramid
      ? [0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0, 0, 1, 2, 0, 2, 3]
      : [0, 4, 5, 0, 5, 1, 3, 2, 5, 3, 5, 4, 0, 3, 4, 1, 5, 2, 0, 1, 2, 0, 2, 3]
  );
  if (gable) {
    geometry.addGroup(0, 12, 0);
    geometry.addGroup(12, 6, 1);
    geometry.addGroup(18, 6, 0);
  } else {
    geometry.addGroup(0, geometry.getIndex()!.count, 0);
  }
  geometry.computeVertexNormals();
  return geometry;
}
const ROOFS = WINGS.map(([, , w, d, eave, ridge], i) =>
  hipRoof(w + 0.7, d + 0.7, ridge - eave, i < 3)
);
const GATE_ROOF = hipRoof(15.6, 4.2, 1.9);
const TOWERS = [
  [2.05, -14, 1.85, 3.2, 35.5, 41.9],
  [-11.5, 8, 1.03, 17, 29.3, 33.8],
  [1.5, 8, 0.88, 18, 28.9, 32.8],
  [-0.5, 14.1, 1.18, 3.2, 13.1, 17.2],
  [14.9, 14.1, 1.18, 3.2, 13.1, 17.2],
] as const;
const TOWER_ROOFS = TOWERS.map(
  ([, , r, , eave, peak]) =>
    new THREE.LatheGeometry(
      ROOF_PROFILE.map(
        ([radius, height]) => new THREE.Vector2((r + 0.29) * radius, (peak - eave) * height)
      ),
      20
    )
);

// The delivered palace already contains its gallery and terrace parapets.
// This single merged setting occupies only the sheltered palas-side court,
// leaving the gateway axis and the accessible stair assembly untouched.
export const CASTLE_COURT_SETTING = (() => {
  const b = new PlotGeometry(),
    floor = CASTLE_COURT_HEIGHT;
  for (const z of [-6.5, 6.5]) {
    // Moulded stone planter plinth, ashlar body, and projecting limestone cornice lip.
    b.box([1.22, 0.1, 1.72], [3.15, floor + 0.05, z], '#cfd7dc');
    b.box([1.15, 0.34, 1.65], [3.15, floor + 0.27, z], STONE);
    b.box([1.29, 0.095, 1.79], [3.15, floor + 0.48, z], PLASTER);
    b.box([0.96, 0.035, 1.45], [3.15, floor + 0.545, z], '#574538');
    // Multi-tiered clipped boxwood evergreen hedge with soft sunlit crown shoots.
    for (const dz of [-0.45, 0, 0.45]) {
      b.round([3.15, floor + 0.79, z + dz], [0.42, 0.31, 0.38], '#4c6750');
      b.round([3.2, floor + 1.04, z + dz], [0.27, 0.17, 0.28], '#78896b');
    }
  }
  // A stone-supported oak seat with cast-iron scroll armrests (uprights stay 5 mm proud of slats).
  for (const z of [-0.78, 0.78]) {
    b.box([0.58, 0.45, 0.28], [3.05, floor + 0.225, z], STONE);
    b.box([0.12, 0.55, 0.1], [2.83, floor + 0.74, z], '#394a49');
    b.box([0.38, 0.052, 0.068], [3.08, floor + 0.73, z], '#394a49');
    b.box([0.055, 0.22, 0.055], [3.24, floor + 0.61, z], '#394a49');
  }
  // The front slat stops 5 mm behind the iron uprights' face; flush, oak and
  // iron shared that plane in this one draw.
  for (const x of [2.85, 3.05, 3.25]) b.box([0.15, 0.1, 2.25], [x, floor + 0.49, 0], '#70533a');
  for (const y of [0.7, 0.9]) b.box([0.1, 0.14, 2.25], [2.83, floor + y, 0], '#70533a');
  // Flush drainage follows the palas frontage, behind the seating/planting.
  b.box([0.16, 0.018, 15.2], [2.05, floor + 0.01, 0], '#394a49');
  for (let i = 0; i < 34; i++)
    b.box([0.13, 0.012, 0.045], [2.05, floor + 0.024, -7.26 + i * 0.44], '#697780');
  return b.finish();
})();
/** Palas eaves and downpipes, in the delivered castle's local metres.
 * The turret returns end the gutter run; clips sit between the actual windows.
 * Working if straps touch slate, wall plates overlap plaster and outlets meet
 * the court drain/grate without entering the gateway or stair corridor.
 */
export const CASTLE_DRAIN_RUNS = [-1, 1].map((side) => ({
  side,
  wallX: -5 + side * 6.5,
  gutterX: -5 + side * 6.9,
  pipeX: -5 + side * 6.77,
  drainX: -5 + side * 7.05,
  z: -6.5,
  startZ: side > 0 ? -12.05 : -17.35,
  endZ: 6.65,
}));
export const CASTLE_DRAINAGE_GEOMETRY = (() => {
  const b = new PlotGeometry(),
    colour = '#6c7b80';
  const profile = new THREE.Shape();
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    const x = Math.cos(a) * 0.105,
      y = -Math.sin(a) * 0.105;
    if (i === 0) profile.moveTo(x, y);
    else profile.lineTo(x, y);
  }
  for (let i = 8; i >= 0; i--) {
    const a = (i / 8) * Math.PI;
    profile.lineTo(Math.cos(a) * 0.085, -Math.sin(a) * 0.085);
  }
  profile.closePath();
  const end = new THREE.Shape();
  end.moveTo(0.105, 0);
  for (let i = 1; i <= 8; i++)
    end.lineTo(Math.cos((i / 8) * Math.PI) * 0.105, -Math.sin((i / 8) * Math.PI) * 0.105);
  end.closePath();
  for (const run of CASTLE_DRAIN_RUNS) {
    const { side, wallX, gutterX, pipeX, drainX, z, startZ, endZ } = run;
    b.add(
      new THREE.ExtrudeGeometry(profile, {
        depth: endZ - startZ,
        steps: 1,
        bevelEnabled: false,
      }).translate(gutterX, 24.99, startZ),
      colour
    );
    for (const capZ of [startZ, endZ - 0.025])
      b.add(
        new THREE.ExtrudeGeometry(end, { depth: 0.025, steps: 1, bevelEnabled: false }).translate(
          gutterX,
          24.99,
          capZ
        ),
        colour
      );
    const straps = Math.ceil((endZ - startZ) / 4);
    for (let i = 0; i <= straps; i++)
      b.box(
        [0.05, 0.24, 0.08],
        [gutterX - side * 0.05, 24.99, startZ + 0.3 + (i / straps) * (endZ - startZ - 0.6)],
        colour
      );
    const cup = new THREE.LatheGeometry(
      [
        [0.075, 0],
        [0.075, 0.04],
        [0.13, 0.2],
        [0.115, 0.2],
        [0.06, 0.04],
        [0.06, 0],
        [0.075, 0],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      8
    );
    b.add(cup.translate(gutterX, 24.69, z), colour);
    const point = (x: number, y: number) => new THREE.Vector3(x, y, z);
    const top = new THREE.CubicBezierCurve3(
      point(gutterX, 24.72),
      point(gutterX, 24.3),
      point(pipeX, 24.3),
      point(pipeX, 24.0)
    );
    const straight = new THREE.LineCurve3(point(pipeX, 24.0), point(pipeX, 3.9));
    const bottom = new THREE.CubicBezierCurve3(
      point(pipeX, 3.9),
      point(pipeX, 3.5),
      point(drainX, 3.7),
      point(drainX, 3.26)
    );
    for (const [curve, segments] of [
      [top, 8],
      [straight, 1],
      [bottom, 8],
    ] as const)
      b.add(new THREE.TubeGeometry(curve, segments, 0.075, 8, false), colour);
    for (const y of [5.2, 10, 14.8, 19.6, 23.7]) {
      b.box([0.23, 0.13, 0.13], [wallX + side * 0.09, y, z], colour);
      b.add(
        new THREE.TorusGeometry(0.085, 0.012, 4, 12).rotateX(Math.PI / 2).translate(pipeX, y, z),
        colour
      );
    }
    if (side < 0) {
      // The sheltered side meets the existing long court channel; this outer
      // outlet receives a small grate on the same delivered paving datum.
      b.box([0.34, 0.018, 0.36], [drainX, 3.211, z], '#263330');
      for (let i = 0; i < 5; i++)
        b.box([0.028, 0.018, 0.34], [drainX - 0.12 + i * 0.06, 3.235, z], colour);
    }
  }
  return b.finish();
})();
export const CASTLE_DRAINAGE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.48,
    metalness: 0,
    envMapIntensity: 1.05,
  }),
  'painted',
  { weatherWet: true }
);

const COURT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
  'masonry',
  { lichen: 0.08, weatherWet: true }
);

// Low clipped borders soften the rock apron, outside both the gate and stair
// corridor. Their bottoms follow the shipping terrain triangles at every tier.
export const CASTLE_APPROACH_BEDS = [
  { x: -12, z: 21.6, width: 4.4, depth: 1.6 },
  { x: -5, z: 21.6, width: 4, depth: 1.6 },
  { x: 0.6, z: 21.6, width: 3.1, depth: 1.6 },
  { x: 13.2, z: 21.6, width: 3.2, depth: 1.6 },
] as const;

/** Closed three-petal blooms replace the old isolated tetrahedral spikes.
 * Working if planting reads as flowers, uses32triangles per cluster and keeps
 * the existing merged draw, grounded bed and original5200-triangle cap.
 */
export function addCastleApproachBloom(
  b: Pick<PlotGeometry, 'add'>,
  x: number,
  y: number,
  z: number,
  colour: string
) {
  const phase = x * 0.73 + z * 0.41;
  b.add(
    new THREE.TetrahedronGeometry(1).scale(0.018, 0.13, 0.018).translate(x, y - 0.11, z),
    '#718367'
  );
  for (let petal = 0; petal < 3; petal++) {
    const geometry = new THREE.OctahedronGeometry(1);
    geometry.setAttribute('normal', geometry.getAttribute('position').clone());
    geometry
      .scale(0.105, 0.045, 0.14)
      .translate(0, 0, 0.115)
      .rotateY(phase + (petal * Math.PI * 2) / 3)
      .rotateX(0.24)
      .translate(x, y, z);
    b.add(geometry, colour);
  }
  b.add(
    new THREE.TetrahedronGeometry(1).scale(0.055, 0.04, 0.055).translate(x, y + 0.035, z),
    '#e4c580'
  );
}

export function createCastleSetting(
  position: [number, number, number],
  rotation: [number, number, number],
  scale: number,
  segments: number
) {
  const transform = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(scale, scale, scale)
  );
  const inverse = transform.clone().invert();
  const sample = new THREE.Vector3();
  const ground = (x: number, z: number) => {
    sample.set(x, -CASTLE_ROCK_SINK, z).applyMatrix4(transform);
    sample.y = sampleSceneryGroundHeight(sample.x, sample.z, segments);
    return sample.applyMatrix4(inverse).y + CASTLE_ROCK_SINK;
  };
  const b = new PlotGeometry();
  const conform = (g: THREE.BufferGeometry, colour: string) => {
    const points = g.getAttribute('position');
    for (let i = 0; i < points.count; i++)
      points.setY(i, points.getY(i) + ground(points.getX(i), points.getZ(i)));
    g.computeVertexNormals();
    b.add(g, colour);
  };
  for (const { x, z, width, depth } of CASTLE_APPROACH_BEDS) {
    conform(
      new THREE.PlaneGeometry(width, depth, 8, 3).rotateX(-Math.PI / 2).translate(x, 0.025, z),
      '#594e40'
    );
    for (const side of [-1, 1]) {
      const count = Math.ceil(width / 0.55);
      for (let i = 0; i < count; i++)
        conform(
          new THREE.BoxGeometry(width / count - 0.014, 0.18, 0.14).translate(
            x - width / 2 + ((i + 0.5) * width) / count,
            0.085,
            z + (side * depth) / 2
          ),
          STONE
        );
      conform(
        new THREE.BoxGeometry(0.14, 0.18, depth - 0.14).translate(x + (side * width) / 2, 0.085, z),
        STONE
      );
    }
    const count = Math.ceil(width / 0.9);
    for (let i = 0; i < count; i++) {
      const px = x - width / 2 + ((i + 0.5) * width) / count;
      const pz = z + (i % 2 ? 0.11 : -0.11);
      const gy = ground(px, pz);
      // Organic twin-tiered faceted evergreen boxwood crowns (64 tris total vs 80-tri smooth sphere) + alpine lavender spire
      b.add(
        new THREE.IcosahedronGeometry(0.46, 0)
          .scale(1.16, 0.72 + (i % 3) * 0.05, 1.1)
          .rotateY(i * 0.73)
          .translate(px, gy + 0.31, pz),
        i % 2 ? '#587353' : '#45654d'
      );
      b.add(
        new THREE.DodecahedronGeometry(0.29, 0)
          .scale(1.15, 0.76, 1.08)
          .rotateY(i * 1.19 + 0.4)
          .translate(px + (i % 2 ? 0.14 : -0.14), gy + 0.47, pz + (i % 2 ? -0.06 : 0.06)),
        i % 2 ? '#45654d' : '#65815c'
      );
      if (b.planted) {
        // Lavender in threes, and low flowers along both kerbs.
        for (const [dx, tall] of [
          [-0.16, 0.42],
          [0.02, 0.5],
          [0.2, 0.4],
        ])
          b.spike([px + dx, gy + 0.68, pz + dx * 0.4], tall, i % 2 ? '#8c76b8' : '#a99bd0', [
            dx,
            1,
            0.1,
          ]);
        for (const side of [-1, 1]) {
          const kerbZ = z + side * 0.58,
            y = ground(px, kerbZ);
          b.leaves([px, y + 0.17, kerbZ], [0.3, 0.17, 0.2], '#5f7a4c', SPECIES.herb);
          for (const dx of [-0.17, 0.1])
            b.bloom(
              [px + dx, y + 0.34, kerbZ + side * 0.08],
              0.065,
              side < 0 ? '#b5a4dc' : '#f0e8c8',
              [dx, 1, side * 0.5]
            );
        }
        continue;
      }
      // ART E3: the rest of this loop goes when E3 is on for good.
      b.add(
        new THREE.ConeGeometry(0.052, 0.36, 4).translate(
          px + (i % 2 ? -0.16 : 0.16),
          gy + 0.62,
          pz + (i % 2 ? 0.08 : -0.08)
        ),
        i % 2 ? '#8c76b8' : '#b5accb'
      );
      // Small lavender and ivory clusters stay below the clipped crown.
      for (const side of [-1, 1]) {
        const flowerZ = z + side * 0.58;
        b.round([px, ground(px, flowerZ) + 0.19, flowerZ], [0.23, 0.17, 0.2], '#77826c');
        const flowerX = px + Math.sin(px * 1.7) * 0.055;
        addCastleApproachBloom(
          b,
          flowerX,
          ground(flowerX, flowerZ) + 0.38,
          flowerZ,
          side < 0 ? '#b5accb' : '#e1ddbd'
        );
      }
    }
  }
  const approach = b.finish();
  const merged = mergeGeometries([CASTLE_COURT_SETTING, approach]);
  approach.dispose();
  if (!merged) throw new Error('Castle setting must retain matching vertex-colour attributes');
  carryGarden(merged, approach);
  const court = gardenOf(CASTLE_COURT_SETTING);
  if (court) merged.userData.garden = Float32Array.of(...court, ...(gardenOf(merged) ?? []));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function CastleSetting({ position, rotation, scale }: Required<FairytaleCastleProps>) {
  const quality = useGraphicsStore((s) => s.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const geometry = useMemo(
    () => createCastleSetting(position, rotation, scale, segments),
    [position, rotation, scale, segments]
  );
  React.useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      name="castle-sheltered-court-setting"
      position={[0, -CASTLE_ROCK_SINK, 0]}
      geometry={geometry}
      material={COURT_MATERIAL}
      receiveShadow
      castShadow
      dispose={null}
    />
  );
}

const CASTLE_PLINTH_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.82, metalness: 0 }),
  'masonry',
  { lichen: 0.14, grime: 0.24, grimeHeight: 1.0, weatherWet: true }
);
const CASTLE_PLASTER_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: PLASTER,
    roughness: 0.86,
    metalness: 0,
    envMapIntensity: 0.72,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const CASTLE_GATE_PLASTER_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#dfe3de',
    roughness: 0.86,
    metalness: 0,
    envMapIntensity: 0.72,
  }),
  'masonry',
  { lichen: 0, weatherWet: true }
);
const CASTLE_TILE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: TILE,
    roughness: 0.52,
    metalness: 0,
    envMapIntensity: 1.28,
  }),
  'masonry',
  { lichen: 0.14, weatherWet: true }
);
const CASTLE_TILE_FLAT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: TILE,
    roughness: 0.52,
    metalness: 0,
    envMapIntensity: 1.28,
    flatShading: true,
  }),
  'masonry',
  { lichen: 0.14, weatherWet: true }
);
const CASTLE_ROOF_MATERIALS: THREE.Material[] = [
  CASTLE_TILE_FLAT_MATERIAL,
  CASTLE_PLASTER_MATERIAL,
];

const CASTLE_UNIT_CYLINDER_20 = new THREE.CylinderGeometry(1, 1, 1, 20);
const CASTLE_SHARED_GEOS = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(0.13, 0.1, 0.3, 6),
};

const PalaceFallback: React.FC = React.memo(() => (
  <group name="neuschwanstein-palace-fallback" position={[0, -CASTLE_ROCK_SINK, 0]}>
    <mesh
      position={[0, 1.6, 0]}
      material={CASTLE_PLINTH_MATERIAL}
      receiveShadow
      dispose={null}
      scale={[31.7, 3.2, 31.7]}
    >
      <primitive object={CASTLE_SHARED_GEOS.box} attach="geometry" dispose={null} />
    </mesh>
    {WINGS.map(([x, z, w, d, eave], i) => (
      <group key={i}>
        <mesh
          position={[x, (3.2 + eave) / 2, z]}
          material={CASTLE_PLASTER_MATERIAL}
          castShadow
          receiveShadow
          dispose={null}
          scale={[w, eave - 3.2, d]}
        >
          <primitive object={CASTLE_SHARED_GEOS.box} attach="geometry" dispose={null} />
        </mesh>
        <mesh
          position={[x, eave, z]}
          geometry={ROOFS[i]}
          material={CASTLE_ROOF_MATERIALS}
          castShadow
          receiveShadow
          dispose={null}
        />
      </group>
    ))}
    {TOWERS.map(([x, z, r, base, eave], i) => (
      <group key={`${x},${z}`}>
        <mesh
          position={[x, (base + eave) / 2, z]}
          material={CASTLE_PLASTER_MATERIAL}
          castShadow
          receiveShadow
          dispose={null}
          scale={[r, eave - base, r]}
        >
          <primitive object={CASTLE_UNIT_CYLINDER_20} attach="geometry" dispose={null} />
        </mesh>
        <mesh
          position={[x, eave, z]}
          geometry={TOWER_ROOFS[i]}
          material={CASTLE_TILE_MATERIAL}
          castShadow
          receiveShadow
          dispose={null}
        />
      </group>
    ))}
    {/* An open passage is retained even while the detailed delivery is unavailable. */}
    {[-1, 1].map((side) => (
      <mesh
        key={side}
        position={[7.2 + side * 4.675, 7.3, 13.65]}
        material={CASTLE_GATE_PLASTER_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
        scale={[5.65, 8.2, 3.6]}
      >
        <primitive object={CASTLE_SHARED_GEOS.box} attach="geometry" dispose={null} />
      </mesh>
    ))}
    <mesh
      position={[7.2, 9.75, 13.65]}
      material={CASTLE_GATE_PLASTER_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
      scale={[3.7, 3.3, 3.6]}
    >
      <primitive object={CASTLE_SHARED_GEOS.box} attach="geometry" dispose={null} />
    </mesh>
    <mesh
      position={[7.2, 11.4, 13.65]}
      geometry={GATE_ROOF}
      material={CASTLE_TILE_FLAT_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
  </group>
));
PalaceFallback.displayName = 'PalaceFallback';

/**
 * Limestone footing under the rock outline, running down into the hillside.
 * The castle sits on rolling foothills, so the ground under its rock is never
 * one height; wherever it dips below the base this shows stone rather than air.
 * Inset slightly so it never shows through the authored rock above grade.
 */
export const CASTLE_PLINTH_DEPTH = 8;
/**
 * The footing is battered, not a straight drop (2026-12-11). Extruded straight
 * down at 0.97 of the rock outline, it stood a 3% lip inside the rock above it,
 * and from the overview the castle read as standing on an overhanging pale
 * tray over the hillside. It now starts at the rock's own edge (0.99, so the
 * authored rock still covers it above grade) and flares out to `flare` of the
 * outline at its foot, weathering from limestone to earth as it goes into the
 * hill. Under D-004 the castle stays white and blue; this is its foundation.
 */
export const CASTLE_FOOTING = {
  top: 0.99,
  flare: 1.22,
  stone: '#b8b6ae',
  foot: '#6f6a5c',
} as const;
const PLINTH_GEOMETRY = (() => {
  const { top, flare } = CASTLE_FOOTING;
  const rows = [0, 0.35, 1];
  const n = CASTLE_ROCK_OUTLINE.length;
  const stone = new THREE.Color(CASTLE_FOOTING.stone);
  const foot = new THREE.Color(CASTLE_FOOTING.foot);
  const positions: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  for (const t of rows) {
    // The batter is concave: steep under the rock, easing out into the hill.
    const s = top + (flare - top) * t * t;
    const y = -CASTLE_ROCK_SINK - CASTLE_PLINTH_DEPTH * t;
    const c = stone.clone().lerp(foot, Math.min(1, t * 1.6));
    for (const [x, z] of CASTLE_ROCK_OUTLINE) {
      positions.push(x * s, y, z * s);
      colours.push(c.r, c.g, c.b);
    }
  }
  // The outline runs clockwise seen from above (+y), so (next - this) x down
  // faces out.
  for (let r = 0; r + 1 < rows.length; r++)
    for (let i = 0; i < n; i++) {
      const a = r * n + i;
      const b = r * n + ((i + 1) % n);
      index.push(a, b, b + n, a, b + n, a + n);
    }
  // The top: a flat cap at the rock's foot, under the authored rock.
  const centre = positions.length / 3;
  positions.push(0, -CASTLE_ROCK_SINK, 0);
  colours.push(stone.r, stone.g, stone.b);
  for (let i = 0; i < n; i++) index.push(centre, (i + 1) % n, i);
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  indexed.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  indexed.setIndex(index);
  // Unshared, so each face of the outline shades flat, as dressed stone does.
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
})();
const CASTLE_FOOTING_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.9 }),
  'masonry',
  { lichen: 0.2, grime: 0.3, grimeHeight: 1.0, weatherWet: true }
);

/**
 * Romanesque corbel mouldings beneath both overhanging round bartizan turrets
 * (`(-11.5, 17.0, 8.0)` and `(1.5, 18.0, 8.0)` in `castle.glb`), plus gatehouse
 * archway heritage craft (`z = 15.56`, arch center `x = 7.2`, crown `y = 8.25`):
 * carved Bavarian heraldic shield crest, raised wrought-iron portcullis grille
 * clear of the walking opening, and flanking wrought-iron wall lantern brackets.
 */
const WEST_PALAS_LANTERNS = [
  [-12.1, 12.92, -3.14],
  [-11.95, 17.55, 2.8],
  [-11.95, 12.88, 2.8],
  [-11.95, 14.4, 8.76],
] as const;

const EAST_WING_LANTERNS = [
  [15.4, 6.52, 7.2],
  [15.4, 6.52, 3.2],
  [15.4, 6.52, -0.8],
  [15.4, 6.52, -4.8],
] as const;

const NORTH_ELEVATION_LANTERNS = [
  [1.18, 8.65, -17.45],
  [-3.1, 8.65, -17.45],
  [-6.9, 8.65, -17.45],
  [-11.22, 8.65, -17.45],
  [11.15, 6.25, -12.8],
  [14.15, 6.25, -12.8],
] as const;

/** ART F5: read once, as the layout is. Its old shapes below go when F5 is on for good. */
const COURT = artOn('F5');
/** ART F12: hung banners end in a cut tail; the square tabs of the old ones go when F12 is on for good. */
const CUT_TAILS = artOn('F12');
/**
 * A hung banner's cloth in one piece with its swallow tail, and the gilt down its sides and along
 * the slant of the cut. `at` is the middle of its width on the wall, `plane` the cloth's middle and
 * `gilt` that of the trim; along x, or along z on a wall that faces x.
 */
function swallowTail(
  b: PlotGeometry,
  {
    alongX,
    at,
    plane,
    gilt,
    top,
    notch,
    foot,
    half,
    blue,
    gold,
  }: {
    alongX: boolean;
    at: number;
    plane: number;
    gilt: number;
    top: number;
    notch: number;
    foot: number;
    half: number;
    blue: string;
    gold: string;
  }
) {
  const cut = (points: readonly (readonly [number, number])[], thick: number, where: number) => {
    const shape = new THREE.Shape(points.map(([u, y]) => new THREE.Vector2(u, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
    g.translate(0, 0, -thick / 2);
    return alongX ? g.translate(at, 0, where) : g.rotateY(Math.PI / 2).translate(where, 0, at);
  };
  b.add(
    cut(
      [
        [-half, top],
        [-half, foot],
        [0, notch],
        [half, foot],
        [half, top],
      ],
      0.042,
      plane
    ),
    blue
  );
  const [w, up] = [0.068, 0.075];
  for (const s of [-1, 1]) {
    // One strip down the side, one from its foot up to the notch.
    b.add(
      cut(
        [
          [s * (half + 0.004), top],
          [s * (half + 0.004), foot - 0.012],
          [s * (half - w), foot + ((notch - foot) * w) / half - 0.012],
          [s * (half - w), top],
        ],
        0.056,
        gilt
      ),
      gold
    );
    b.add(
      cut(
        [
          [s * (half - w), foot + ((notch - foot) * w) / half - 0.012],
          [0, notch - 0.012],
          [0, notch + up],
          [s * (half - w), foot + ((notch - foot) * w) / half + up],
        ],
        0.056,
        gilt
      ),
      gold
    );
  }
}
/** ART F12: the banners' and shields' own mesh; null while they are part of the stone's. */
let castleClothGeometry: THREE.BufferGeometry | null = null;
let castleCourtDetail: THREE.BufferGeometry | null = null;

const CASTLE_HERITAGE_CRAFT_GEOMETRY = (() => {
  const b = new PlotGeometry();
  const corbelLight = '#dde3e6';
  const corbelMid = '#c5cdd2';
  const corbelDark = '#aab4ba';
  const iron = '#262e32';
  const shieldBlue = '#1d4f8a';
  const shieldGold = '#d4a63a';

  // Stepped conical limestone corbel mouldings under both overhanging bartizan turrets
  for (const [tx, ty, tz, r] of [
    [-11.5, 17.0, 8.0, 1.03],
    [1.5, 18.0, 8.0, 0.88],
  ] as const) {
    const tiers: readonly [number, number, number, number, string][] = [
      [r + 0.06, r + 0.02, 0.24, -0.1, corbelLight],
      [r - 0.04, r - 0.14, 0.3, -0.37, corbelMid],
      [r - 0.22, r - 0.38, 0.34, -0.69, corbelDark],
      [r - 0.44, 0.12, 0.56, -1.14, corbelMid],
    ];
    for (const [rTop, rBot, h, dy, col] of tiers) {
      b.add(new THREE.CylinderGeometry(rTop, rBot, h, 20).translate(tx, ty + dy, tz), col);
    }
    b.add(
      new THREE.ConeGeometry(0.18, 0.28, 12).rotateX(Math.PI).translate(tx, ty - 1.54, tz),
      corbelDark
    );
  }

  // Gatehouse archway heraldic crest above keystone (x = 7.2, y = 8.75, z = 15.58)
  const gx = 7.2;
  const gz = 15.58;
  const leafDark = '#2d5732';
  const leafMid = '#437345';
  const geraniumRed = '#b83232';
  const geraniumIvory = '#ebe5d2';
  const oakDark = '#4e3620';
  const oak = '#785434';
  b.box([0.92, 1.02, 0.14], [gx, 8.82, gz], corbelMid); // moulded stone surround
  b.box([1.14, 0.14, 0.2], [gx, 9.4, gz + 0.04], corbelLight); // Gothic label hood-moulding
  b.box([0.74, 0.82, 0.06], [gx, 8.82, gz + 0.08], shieldBlue); // heraldic field
  b.box([0.76, 0.16, 0.08], [gx, 9.26, gz + 0.08], shieldGold); // golden crest crown band
  b.box([0.14, 0.62, 0.04], [gx, 8.8, gz + 0.11], shieldGold); // vertical heraldic cross
  b.box([0.52, 0.14, 0.04], [gx, 8.86, gz + 0.11], shieldGold); // horizontal heraldic cross

  // Twin Royal Bavarian Swallowtail Heraldic Banners flanking gatehouse archway (`x = 2.80` & `11.60`)
  for (const bx of [2.8, 11.6] as const) {
    // Wrought-iron cross-rod, wall brackets & spear finials
    b.box([1.46, 0.065, 0.065], [bx, 8.08, gz + 0.12], iron);
    for (const s of [-1, 1] as const) {
      b.box([0.07, 0.18, 0.18], [bx + s * 0.52, 8.08, gz + 0.04], iron);
      b.add(
        new THREE.ConeGeometry(0.06, 0.2, 6)
          .rotateZ((s * -Math.PI) / 2)
          .translate(bx + s * 0.82, 8.08, gz + 0.12),
        shieldGold
      );
    }
    // Cobalt banner field + gold trim stripes + swallowtail lower tabs + central gold lozenge
    b.box([1.12, 0.1, 0.055], [bx, 8.02, gz + 0.105], shieldGold);
    if (CUT_TAILS)
      swallowTail(b, {
        alongX: true,
        at: bx,
        plane: gz + 0.1,
        gilt: gz + 0.105,
        top: 8.04,
        notch: 5.98,
        foot: 5.42,
        half: 0.53,
        blue: shieldBlue,
        gold: shieldGold,
      });
    else {
      b.box([1.06, 2.08, 0.045], [bx, 7.0, gz + 0.1], shieldBlue);
      for (const sx of [-0.5, 0.5] as const) {
        b.box([0.07, 2.08, 0.055], [bx + sx, 7.0, gz + 0.105], shieldGold);
      }
      for (const sx of [-0.31, 0.31] as const) {
        b.box([0.44, 0.44, 0.045], [bx + sx, 5.74, gz + 0.1], shieldBlue);
        b.box([0.46, 0.075, 0.055], [bx + sx, 5.53, gz + 0.105], shieldGold);
      }
    }
    b.add(
      new THREE.BoxGeometry(0.46, 0.46, 0.06).rotateZ(Math.PI / 4).translate(bx, 7.04, gz + 0.115),
      shieldGold
    );
    b.add(
      new THREE.BoxGeometry(0.24, 0.24, 0.07).rotateZ(Math.PI / 4).translate(bx, 7.04, gz + 0.12),
      shieldBlue
    );
  }

  // Four petite wrought-iron alpine geranium window boxes beneath gatehouse upper lancets (`y = 8.40`)
  for (const wx of [1.6, 4.0, 10.4, 12.8] as const) {
    b.box([0.82, 0.22, 0.28], [wx, 8.38, gz + 0.08], oakDark);
    b.box([0.86, 0.05, 0.32], [wx, 8.5, gz + 0.08], iron);
    for (const s of [-0.3, 0.3] as const) {
      b.box([0.05, 0.2, 0.26], [wx + s, 8.22, gz + 0.04], iron);
    }
    for (const [dx, col] of [
      [-0.24, geraniumRed],
      [0.0, geraniumIvory],
      [0.24, geraniumRed],
    ] as const) {
      b.add(
        new THREE.DodecahedronGeometry(0.15, 0)
          .scale(1.15, 0.85, 0.9)
          .translate(wx + dx, 8.59, gz + 0.12),
        dx === 0 ? leafMid : leafDark
      );
      b.round([wx + dx, 8.69, gz + 0.18], [0.06, 0.06, 0.06], col);
    }
  }

  // Twin golden turret spire finials & cobalt-and-gold weathervane pennants atop gatehouse turrets
  for (const [tx, tz] of [
    [-0.5, 14.1],
    [14.9, 14.1],
  ] as const) {
    b.add(new THREE.CylinderGeometry(0.05, 0.08, 1.05, 8).translate(tx, 17.65, tz), shieldGold);
    b.add(new THREE.SphereGeometry(0.16, 10, 8).translate(tx, 17.32, tz), shieldGold);
    b.add(new THREE.SphereGeometry(0.11, 10, 8).translate(tx, 18.2, tz), shieldGold);
    // ART E6: the three go when E6 is on for good; the cloth is <ClothFlags spec={CASTLE_PENNANTS} />.
    if (artOn('E6')) continue;
    b.box([0.74, 0.28, 0.04], [tx + 0.38, 17.88, tz], shieldBlue);
    b.box([0.76, 0.06, 0.05], [tx + 0.38, 18.02, tz], shieldGold);
    b.box([0.76, 0.06, 0.05], [tx + 0.38, 17.74, tz], shieldGold);
  }

  // Left Wing (`WINGS[2]`, front face `z = 15.30`): stepped limestone eave cornice band,
  // 3 oak & wrought-iron alpine geranium window flowerboxes under twin arched windows (`x = -12.5, -9.5, -6.5`),
  // and twin forged wall coach lanterns (`x = -13.95, -5.05`, dusk lenses mounted in FairytaleCastle).
  const lzWall = 15.32;
  b.box([10.08, 0.18, 0.2], [-9.5, 11.12, lzWall], corbelLight);
  for (const wx of [-12.5, -9.5, -6.5] as const) {
    b.box([1.72, 0.28, 0.34], [wx, 7.22, lzWall + 0.14], oak);
    b.box([1.78, 0.06, 0.38], [wx, 7.37, lzWall + 0.14], iron);
    for (const s of [-0.65, 0, 0.65] as const) {
      b.box([0.06, 0.26, 0.3], [wx + s, 7.0, lzWall + 0.08], iron);
    }
    for (let i = 0; i < 5; i += 1) {
      const dx = -0.64 + i * 0.32;
      b.add(
        new THREE.DodecahedronGeometry(i % 2 === 0 ? 0.19 : 0.17, 0)
          .scale(1.18, 0.88, 0.92)
          .translate(wx + dx, 7.49, lzWall + 0.18),
        i % 2 === 0 ? leafDark : leafMid
      );
      b.round(
        [wx + dx, 7.62, lzWall + 0.24],
        [0.068, 0.068, 0.068],
        i % 2 === 0 ? geraniumRed : geraniumIvory
      );
    }
  }
  for (const lx of [-13.95, -5.05] as const) {
    b.box([0.14, 0.42, 0.05], [lx, 6.98, lzWall], iron);
    b.box([0.055, 0.055, 0.36], [lx, 7.12, lzWall + 0.18], iron);
    b.beam([lx, 6.82, lzWall + 0.02], [lx, 7.12, lzWall + 0.32], 0.036, iron);
    b.add(new THREE.ConeGeometry(0.22, 0.18, 6).translate(lx, 7.04, lzWall + 0.34), iron);
    b.add(new THREE.CylinderGeometry(0.12, 0.05, 0.1, 6).translate(lx, 6.58, lzWall + 0.34), iron);
  }

  // Raised wrought-iron portcullis header tucked cleanly inside the arch crown (y >= 7.25)
  // ART F5: this bar and its nine spikes, the outer ones clear of the arch, go when F5 is on for good.
  if (COURT) addPortcullis(b);
  else b.box([2.5, 0.1, 0.1], [gx, 7.62, gz - 0.18], iron);
  for (let i = COURT ? 5 : -4; i <= 4; i += 1) {
    const px = gx + i * 0.28;
    b.box([0.055, 0.62, 0.055], [px, 7.56, gz - 0.18], iron);
    b.add(
      new THREE.ConeGeometry(0.042, 0.18, 4).rotateX(Math.PI).translate(px, 7.18, gz - 0.18),
      iron
    );
  }

  // Twin flanking wrought-iron medieval wall coach lanterns on gatehouse front wall
  for (const lx of [4.65, 9.75]) {
    b.box([0.14, 0.42, 0.05], [lx, 6.98, gz], iron); // wall backplate
    b.box([0.055, 0.055, 0.36], [lx, 7.12, gz + 0.18], iron); // horizontal bracket arm
    b.beam([lx, 6.82, gz + 0.02], [lx, 7.12, gz + 0.32], 0.036, iron); // diagonal scroll strut
    b.add(new THREE.ConeGeometry(0.22, 0.18, 6).translate(lx, 7.04, gz + 0.34), iron); // hood
    b.add(new THREE.CylinderGeometry(0.12, 0.05, 0.1, 6).translate(lx, 6.58, gz + 0.34), iron); // finial
  }

  // Gatehouse Approach Court & Archway Heritage Craft (seated flush on CASTLE_COURT_HEIGHT = 3.20 m,
  // strictly clear of walking aisle x in [5.55, 8.85] and stair parapet lantern at [5.35, 4.6, 16.15]):
  const cy = CASTLE_COURT_HEIGHT;
  const lavender = '#846eb0';

  // 1. Twin Fluted Limestone Royal Heraldic Urn Planters centered beneath both Bavarian banners
  for (const ux of [2.8, 11.6] as const) {
    const uz = gz + 0.52;
    b.box([0.74, 0.18, 0.74], [ux, cy + 0.09, uz], corbelDark);
    b.add(new THREE.CylinderGeometry(0.22, 0.28, 0.32, 12).translate(ux, cy + 0.34, uz), corbelMid);
    b.add(
      new THREE.CylinderGeometry(0.38, 0.24, 0.38, 12).translate(ux, cy + 0.69, uz),
      corbelLight
    );
    b.add(new THREE.CylinderGeometry(0.42, 0.39, 0.09, 12).translate(ux, cy + 0.92, uz), corbelMid);
    for (const [ox, oy, oz, rad, col] of [
      [0, 1.18, 0, 0.32, leafDark],
      [-0.18, 1.08, 0.12, 0.22, leafMid],
      [0.18, 1.1, -0.1, 0.21, leafDark],
      [0.02, 1.38, 0.02, 0.2, leafMid],
    ] as const) {
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(1.08, 0.92, 1.08)
          .translate(ux + ox, cy + oy, uz + oz),
        col
      );
    }
    for (const [sx, sz] of [
      [-0.1, 0.08],
      [0.1, -0.06],
    ] as const) {
      b.add(
        new THREE.CylinderGeometry(0.018, 0.026, 0.28, 6).translate(ux + sx, cy + 1.44, uz + sz),
        leafMid
      );
      b.add(
        new THREE.DodecahedronGeometry(0.055, 0)
          .scale(0.85, 1.45, 0.85)
          .translate(ux + sx, cy + 1.6, uz + sz),
        lavender
      );
    }
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + 0.35;
      b.add(
        new THREE.DodecahedronGeometry(0.072, 0).translate(
          ux + Math.cos(a) * 0.26,
          cy + 1.04,
          uz + Math.sin(a) * 0.26
        ),
        i % 2 === 0 ? geraniumRed : shieldGold
      );
    }
  }

  // 2. Iron-Studded Dark-Oak Half-Open Castle Gate Leaves tucked cleanly inside archway reveals (`x = gx +- 1.56`)
  for (const side of [-1, 1] as const) {
    const lx = gx + side * 1.56;
    const lz = gz - 1.18;
    b.box([0.14, 3.18, 1.32], [lx, cy + 1.59, lz], oakDark);
    for (const py of [0.55, 1.55, 2.55] as const) {
      b.box([0.18, 0.1, 1.24], [lx, cy + py, lz], iron);
    }
    b.add(
      new THREE.TorusGeometry(0.11, 0.024, 6, 12)
        .rotateY(Math.PI / 2)
        .translate(lx - side * 0.1, cy + 1.42, lz + 0.34),
      shieldGold
    );
  }

  // 3. Forged Wrought-Iron Hanging Vaulted Archway Dusk Lantern suspended from arch ceiling (`[gx, 7.12, gz - 1.35]`)
  b.add(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 6).translate(gx, 7.66, gz - 1.35), iron);
  b.add(new THREE.ConeGeometry(0.24, 0.18, 6).translate(gx, 7.22, gz - 1.35), iron);
  b.add(new THREE.CylinderGeometry(0.13, 0.06, 0.1, 6).translate(gx, 6.76, gz - 1.35), iron);

  // 4. Twin Symmetrical Limestone-Trough Wrought-Iron Gothic Wall Trellises with woody climbing-rose stems,
  // lush overlapping multi-tone ivy foliage & crimson/ivory/gold roses flanking both gatehouse turrets
  // (`x = 0.72` left & `x = 13.68` right, `z = gz + 0.24`)
  for (const trx of [0.72, 13.68] as const) {
    const trz = gz + 0.24;
    const mirror = trx < gx ? 1 : -1;
    b.box([1.14, 0.42, 0.56], [trx, cy + 0.21, trz], corbelMid);
    b.box([1.22, 0.08, 0.62], [trx, cy + 0.44, trz], corbelLight);
    b.box([0.96, 0.06, 0.4], [trx, cy + 0.43, trz], oakDark);
    // Wrought-iron Gothic wall trellis frame mounted flush against gatehouse ashlar (`z = gz + 0.06`)
    for (const dx of [-0.42, 0, 0.42] as const) {
      b.box([0.036, 3.85, 0.036], [trx + dx, cy + 2.38, gz + 0.06], iron);
    }
    for (let r = 0; r < 6; r += 1) {
      b.box([0.92, 0.032, 0.032], [trx, cy + 0.88 + r * 0.62, gz + 0.06], iron);
    }
    // Winding woody climbing-rose stems ascending the trellis from basal soil
    for (const [x0, y0, x1, y1] of [
      [-0.24, 0.46, -0.06, 1.48],
      [-0.06, 1.48, -0.26, 2.62],
      [-0.26, 2.62, 0.02, 3.72],
      [0.24, 0.46, 0.1, 1.56],
      [0.1, 1.56, 0.28, 2.74],
      [0.28, 2.74, 0.08, 3.84],
    ] as const) {
      b.beam(
        [trx + x0 * mirror, cy + y0, gz + 0.11],
        [trx + x1 * mirror, cy + y1, gz + 0.11],
        0.036,
        oakDark
      );
    }
    // Dense basal boxwood/ivy foliage cushion filling the stone trough & lush overlapping climbing-rose sprays
    for (const [ox, oy, oz, rad, col, bloom] of [
      [-0.36, 0.6, 0.22, 0.27, leafDark, geraniumRed],
      [0.0, 0.65, 0.24, 0.3, leafMid, geraniumIvory],
      [0.36, 0.6, 0.22, 0.27, leafDark, geraniumRed],
      [-0.26, 1.02, 0.16, 0.25, leafMid, geraniumRed],
      [0.18, 1.12, 0.16, 0.26, leafDark, geraniumIvory],
      [-0.1, 1.48, 0.16, 0.27, leafDark, geraniumRed],
      [0.26, 1.72, 0.16, 0.24, leafMid, geraniumIvory],
      [-0.28, 1.98, 0.16, 0.26, leafMid, geraniumRed],
      [0.04, 2.28, 0.16, 0.26, leafDark, geraniumRed],
      [0.28, 2.62, 0.16, 0.24, leafMid, geraniumIvory],
      [-0.2, 2.86, 0.16, 0.25, leafDark, geraniumRed],
      [0.12, 3.22, 0.16, 0.24, leafMid, geraniumIvory],
      [-0.08, 3.56, 0.16, 0.23, leafDark, geraniumRed],
      [0.14, 3.84, 0.16, 0.21, leafMid, geraniumIvory],
    ] as const) {
      const fx = trx + ox * mirror;
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(1.24, 0.86, 0.78)
          .rotateY((oy + trx) * 0.7)
          .translate(fx, cy + oy, gz + oz),
        col
      );
      b.add(
        new THREE.DodecahedronGeometry(0.082, 0).translate(
          fx + 0.06 * mirror,
          cy + oy + 0.05,
          gz + oz + 0.12
        ),
        bloom
      );
      b.add(
        new THREE.DodecahedronGeometry(0.064, 0).translate(
          fx - 0.08 * mirror,
          cy + oy - 0.04,
          gz + oz + 0.11
        ),
        bloom === geraniumRed ? geraniumIvory : geraniumRed
      );
    }
  }

  // 5. Left Wing (`WINGS[2]`, `x in [-14.0, -5.0], z = 15.32`) Gothic Carved Limestone Pilaster Buttresses
  // & Royal Bavarian Heraldic Wall Escutcheons framing the lower ashlar facade cleanly below lanterns & sills
  for (const px of [-13.95, -11.0, -8.0, -5.05] as const) {
    // Stepped limestone pilaster plinth, chamfered shaft & sloped weather cap below lantern height (`y <= 6.25`)
    b.box([0.52, 0.54, 0.34], [px, cy + 0.27, lzWall + 0.15], corbelDark);
    b.box([0.4, 2.28, 0.24], [px, cy + 1.68, lzWall + 0.1], corbelMid);
    b.add(
      new THREE.BoxGeometry(0.46, 0.24, 0.32).rotateX(0.32).translate(px, cy + 2.92, lzWall + 0.12),
      corbelLight
    );
  }
  // Carved limestone horizontal stringcourse tying the left-wing bays together beneath the window flowerboxes
  b.box([10.16, 0.16, 0.22], [-9.5, cy + 3.04, lzWall + 0.09], corbelLight);
  // Three Royal Bavarian Cobalt-and-Gold Heraldic Wall Shields centered under the three arched window bays
  for (const sx of [-12.5, -9.5, -6.5] as const) {
    const sy = cy + 1.98;
    b.box([0.78, 0.92, 0.12], [sx, sy, lzWall + 0.06], corbelMid);
    b.box([0.92, 0.12, 0.18], [sx, sy + 0.5, lzWall + 0.09], corbelLight);
    b.box([0.62, 0.74, 0.06], [sx, sy, lzWall + 0.13], shieldBlue);
    b.box([0.64, 0.14, 0.08], [sx, sy + 0.32, lzWall + 0.135], shieldGold);
    if (sx === -9.5) {
      b.box([0.12, 0.52, 0.04], [sx, sy - 0.02, lzWall + 0.16], shieldGold);
      b.box([0.42, 0.12, 0.04], [sx, sy + 0.04, lzWall + 0.16], shieldGold);
    } else {
      b.add(
        new THREE.BoxGeometry(0.32, 0.32, 0.05)
          .rotateZ(Math.PI / 4)
          .translate(sx, sy - 0.02, lzWall + 0.16),
        shieldGold
      );
    }
  }

  // 6. Twin Gatehouse Pier Gothic Corbelled Wall Niches & Royal Shield Trophies below archway wall lanterns (`x = 4.65, 9.75`)
  for (const nx of [4.65, 9.75] as const) {
    const ny = cy + 1.88;
    b.box([0.68, 0.14, 0.24], [nx, ny - 0.48, gz + 0.1], corbelMid);
    b.box([0.52, 0.18, 0.18], [nx, ny - 0.62, gz + 0.07], corbelDark);
    b.box([0.54, 0.68, 0.08], [nx, ny, gz + 0.08], shieldBlue);
    b.box([0.58, 0.1, 0.1], [nx, ny + 0.3, gz + 0.09], shieldGold);
    b.add(
      new THREE.BoxGeometry(0.26, 0.26, 0.06)
        .rotateZ(Math.PI / 4)
        .translate(nx, ny - 0.02, gz + 0.13),
      shieldGold
    );
  }

  // 7. Front Terrace Parapet Moulded Coping Course, Engaged Pilaster Piers, Petite Limestone Urn Planters,
  // and Blind-Panel Bavarian Lozenge Relief (`x in [-15.5, -2.46]`, GLB parapet `z in [15.49, 15.91]`, `y in [3.195, 4.345]`)
  b.box([13.04, 0.06, 0.48], [-8.98, 4.38, 15.72], corbelMid);
  b.box([13.08, 0.1, 0.56], [-8.98, 4.46, 15.73], corbelLight);
  b.box([13.04, 0.24, 0.08], [-8.98, cy + 0.12, 15.95], corbelDark);
  for (const px of [-13.95, -11.0, -8.0, -5.05] as const) {
    // Engaged parapet piers seated forward of left-wing pilasters (`z = 15.56..16.05`)
    b.box([0.56, 0.28, 0.46], [px, cy + 0.14, 15.81], corbelDark);
    b.box([0.46, 0.98, 0.42], [px, cy + 0.77, 15.79], corbelMid);
    b.box([0.6, 0.14, 0.5], [px, 4.54, 15.8], corbelLight);
    // Petite carved limestone urn planter seated flush on each pier cap (`y = 4.60`)
    const uz = 15.8;
    b.add(new THREE.CylinderGeometry(0.11, 0.15, 0.16, 6).translate(px, 4.68, uz), corbelMid);
    b.add(new THREE.CylinderGeometry(0.21, 0.13, 0.22, 6).translate(px, 4.87, uz), corbelLight);
    b.add(new THREE.CylinderGeometry(0.22, 0.2, 0.05, 6).translate(px, 5.005, uz), corbelMid);
    b.add(
      new THREE.IcosahedronGeometry(0.18, 0)
        .scale(1.12, 0.84, 1.12)
        .rotateY(px * 0.5)
        .translate(px, 5.14, uz),
      leafDark
    );
    b.add(
      new THREE.IcosahedronGeometry(0.125, 0)
        .scale(1.08, 0.9, 1.08)
        .rotateY(px * 0.9)
        .translate(px + 0.03, 5.27, uz - 0.02),
      leafMid
    );
    b.add(new THREE.ConeGeometry(0.038, 0.22, 4).translate(px - 0.05, 5.42, uz + 0.03), lavender);
    b.add(
      new THREE.ConeGeometry(0.044, 0.09, 4).translate(px - 0.12, 5.13, uz + 0.12),
      geraniumRed
    );
    b.add(
      new THREE.ConeGeometry(0.044, 0.09, 4).translate(px + 0.12, 5.14, uz + 0.11),
      geraniumIvory
    );
  }
  for (const bx of [-12.5, -9.5, -6.5, -3.62] as const) {
    // Blind-panel relief frames & royal Bavarian lozenge medallions on parapet south face (`z = 15.94..16.01`)
    b.box([2.04, 0.06, 0.055], [bx, 4.18, 15.94], corbelLight);
    b.box([2.04, 0.06, 0.055], [bx, 3.58, 15.94], corbelLight);
    for (const side of [-1, 1] as const) {
      b.box([0.06, 0.54, 0.045], [bx + side * 0.99, 3.88, 15.935], corbelMid);
    }
    b.box([0.46, 0.42, 0.05], [bx, 3.88, 15.94], corbelLight);
    b.box([0.36, 0.32, 0.03], [bx, 3.88, 15.975], shieldBlue);
    b.add(
      new THREE.BoxGeometry(0.18, 0.18, 0.03).rotateZ(Math.PI / 4).translate(bx, 3.88, 15.995),
      shieldGold
    );
  }

  // 8. East Parapet Termination Newel Pier & Forged Wrought-Iron Gothic Post Lantern (`x = -2.18, z = 15.66`)
  const npx = -2.18;
  const npz = 15.66;
  b.box([0.7, 0.32, 0.68], [npx, cy + 0.16, npz], corbelDark);
  b.box([0.58, 1.06, 0.58], [npx, cy + 0.85, npz], corbelMid);
  b.box([0.66, 0.08, 0.66], [npx, 4.62, npz], corbelDark);
  b.box([0.74, 0.12, 0.74], [npx, 4.72, npz], corbelLight);
  // South-facing heraldic escutcheon on the termination newel pier
  b.box([0.42, 0.48, 0.04], [npx, 4.06, npz + 0.31], corbelLight);
  b.box([0.32, 0.38, 0.03], [npx, 4.06, npz + 0.335], shieldBlue);
  b.box([0.34, 0.07, 0.035], [npx, 4.22, npz + 0.34], shieldGold);
  b.add(
    new THREE.BoxGeometry(0.16, 0.16, 0.03).rotateZ(Math.PI / 4).translate(npx, 4.02, npz + 0.355),
    shieldGold
  );
  // Forged wrought-iron post lantern seated flush on newel cap (`y = 4.78`)
  b.box([0.28, 0.07, 0.28], [npx, 4.815, npz], iron);
  b.add(new THREE.CylinderGeometry(0.055, 0.075, 0.44, 6).translate(npx, 5.07, npz), iron);
  b.add(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 6).translate(npx, 5.04, npz), iron);
  b.box([0.38, 0.055, 0.38], [npx, 5.315, npz], iron);
  for (const sx of [-0.15, 0.15] as const) {
    for (const sz of [-0.15, 0.15] as const) {
      b.box([0.036, 0.4, 0.036], [npx + sx, 5.54, npz + sz], iron);
    }
  }
  b.box([0.44, 0.055, 0.44], [npx, 5.765, npz], iron);
  b.add(new THREE.ConeGeometry(0.32, 0.24, 4).rotateY(Math.PI / 4).translate(npx, 5.91, npz), iron);
  b.add(new THREE.IcosahedronGeometry(0.055, 0).translate(npx, 6.06, npz), shieldGold);

  // 9. Twin Gatehouse Round Portal Turrets Architectural Dressing (`tx = -0.5, 14.9`, `tz = 14.1`, `r = 1.18`):
  // stepped limestone base plinths, mid/upper belt stringcourses, window geranium boxes & royal escutcheons
  for (const tx of [-0.5, 14.9] as const) {
    const tz = 14.1;
    b.add(
      new THREE.CylinderGeometry(1.28, 1.32, 0.32, 12).translate(tx, cy + 0.16, tz),
      corbelDark
    );
    b.add(new THREE.CylinderGeometry(1.22, 1.28, 0.24, 12).translate(tx, cy + 0.44, tz), corbelMid);
    b.add(
      new THREE.CylinderGeometry(1.24, 1.24, 0.07, 12).translate(tx, cy + 0.595, tz),
      corbelLight
    );
    b.add(new THREE.CylinderGeometry(1.26, 1.26, 0.16, 12).translate(tx, 6.24, tz), corbelLight);
    b.add(new THREE.CylinderGeometry(1.22, 1.24, 0.09, 12).translate(tx, 6.115, tz), corbelMid);
    b.add(new THREE.CylinderGeometry(1.25, 1.25, 0.14, 12).translate(tx, 9.66, tz), corbelLight);
    // Petite oak-and-iron alpine geranium window box beneath south-facing turret lancet (`y = 9.8..11.0`)
    b.box([0.64, 0.18, 0.22], [tx, 9.64, 15.39], oakDark);
    b.box([0.68, 0.045, 0.25], [tx, 9.75, 15.39], iron);
    for (const s of [-0.22, 0.22] as const) {
      b.box([0.045, 0.16, 0.2], [tx + s, 9.48, 15.35], iron);
    }
    for (const [dx, col] of [
      [-0.2, geraniumRed],
      [0.0, geraniumIvory],
      [0.2, geraniumRed],
    ] as const) {
      b.add(
        new THREE.IcosahedronGeometry(0.11, 0)
          .scale(1.12, 0.85, 0.9)
          .translate(tx + dx, 9.83, 15.42),
        dx === 0 ? leafMid : leafDark
      );
      b.add(new THREE.ConeGeometry(0.042, 0.08, 4).translate(tx + dx, 9.93, 15.46), col);
    }
    // Carved limestone-framed Bavarian royal turret escutcheon (`y = 7.52`, south face)
    b.box([0.56, 0.68, 0.1], [tx, 7.52, 15.3], corbelMid);
    b.box([0.66, 0.09, 0.14], [tx, 7.9, 15.32], corbelLight);
    b.box([0.42, 0.52, 0.05], [tx, 7.52, 15.36], shieldBlue);
    b.box([0.44, 0.1, 0.06], [tx, 7.74, 15.37], shieldGold);
    b.add(
      new THREE.BoxGeometry(0.22, 0.22, 0.04).rotateZ(Math.PI / 4).translate(tx, 7.48, 15.39),
      shieldGold
    );
  }

  // 10. Romanesque Limestone Corbel-Table Frieze beneath Gatehouse (`y = 10.71`) & Left-Wing (`y = 11.03`) Eaves
  for (let i = 0; i < 19; i += 1) {
    const cx = 1.0 + (i * 12.4) / 18;
    b.box([0.15, 0.22, 0.14], [cx, 10.6, 15.52], corbelMid);
    b.box([0.11, 0.1, 0.1], [cx, 10.44, 15.5], corbelDark);
  }
  for (let i = 0; i < 13; i += 1) {
    const cx = -14.0 + (i * 9.0) / 12;
    b.box([0.15, 0.2, 0.14], [cx, 10.93, 15.36], corbelMid);
    b.box([0.11, 0.09, 0.1], [cx, 10.785, 15.34], corbelDark);
  }

  // 11. Twin Carved Oak & Wrought-Iron Courtyard Wall Benches flanking the Archway (`x = 4.08, 10.32`,
  // seated flush on `y = 3.20` terrace paving inside `z <= 15.925` and below `y = 4.01` stringcourse)
  // ART F5: the left one is a seat for two, so that it stands clear of the ramp's landing.
  for (const [bx, end] of [COURT ? [4.4, 0.33] : [4.08, 0.54], [10.32, 0.54]]) {
    const bz = 15.7;
    for (const side of [-end, end]) {
      b.box([0.055, 0.48, 0.055], [bx + side, cy + 0.24, bz - 0.14], iron);
      b.box([0.055, 0.48, 0.055], [bx + side, cy + 0.24, bz + 0.14], iron);
      b.box([0.05, 0.045, 0.3], [bx + side, cy + 0.16, bz], iron);
      b.box([0.05, 0.045, 0.34], [bx + side, cy + 0.66, bz - 0.01], iron);
      b.box([0.05, 0.32, 0.05], [bx + side, cy + 0.62, bz - 0.16], iron);
      b.box([0.045, 0.2, 0.045], [bx + side, cy + 0.56, bz + 0.14], iron);
    }
    b.box([end * 2 + 0.2, 0.055, 0.14], [bx, cy + 0.495, bz - 0.085], oak);
    b.box([end * 2 + 0.2, 0.055, 0.14], [bx, cy + 0.495, bz + 0.085], oak);
    b.box([end * 2 + 0.2, 0.16, 0.045], [bx, cy + 0.7, bz - 0.12], oakDark);
  }

  // 12. Gatehouse Archway Stepped Jamb Base Plinths, Springline Impost Capitals & Projecting Keystone Console
  // (flush with inner arch reveals `x = 5.35` and `x = 9.05`, keeping the full walking opening unobstructed)
  for (const jx of [5.12, 9.28] as const) {
    b.box([0.46, 0.3, 0.22], [jx, cy + 0.15, 15.54], corbelDark);
    b.box([0.42, 0.12, 0.19], [jx, cy + 0.36, 15.53], corbelMid);
    b.box([0.46, 0.1, 0.2], [jx, 5.84, 15.54], corbelMid);
    b.box([0.52, 0.14, 0.25], [jx, 5.96, 15.56], corbelLight);
  }
  b.box([0.44, 0.46, 0.18], [gx, 8.08, 15.58], corbelLight);
  b.box([0.54, 0.09, 0.22], [gx, 8.3, 15.6], corbelMid);

  // 13. Upper Palas East Facade & South End Wall Bavarian Oak & Wrought-Iron Alpine Geranium Window Flowerboxes
  // mounted on stepped carved limestone sill corbels, filled with humus soil, faceted greenery & blooms
  const humus = '#473526';
  const leafBright = '#5e7d54';
  const parchment = '#ebe2cb';

  const addEastWindowBox = (wx: number, sillY: number, wz: number, width: number) => {
    // Moulded limestone sill ledge (1 cm below GLB reveal bottom to prevent z-fighting)
    b.box([0.38, 0.09, width + 0.14], [wx + 0.17, sillY - 0.055, wz], corbelLight);
    // Stepped carved limestone sill corbels
    const corbelOffsets =
      width >= 2.3
        ? [-0.96, -0.32, 0.32, 0.96]
        : width >= 1.7
          ? [-0.66, 0, 0.66]
          : width >= 1.3
            ? [-0.56, 0, 0.56]
            : [-0.32, 0.32];
    for (const dz of corbelOffsets) {
      b.box([0.3, 0.15, 0.15], [wx + 0.135, sillY - 0.17, wz + dz], corbelMid);
      b.box([0.18, 0.17, 0.115], [wx + 0.08, sillY - 0.32, wz + dz], corbelDark);
    }
    // Moulded oak trough seated 5 mm into limestone sill, proud dark-oak base trim, iron rim & clasp straps
    b.box([0.29, 0.27, width], [wx + 0.185, sillY + 0.12, wz], oak);
    b.box([0.314, 0.064, width + 0.04], [wx + 0.189, sillY + 0.012, wz], oakDark);
    b.box([0.33, 0.046, width + 0.065], [wx + 0.19, sillY + 0.268, wz], iron);
    for (const dz of corbelOffsets) {
      b.box([0.028, 0.21, 0.048], [wx + 0.34, sillY + 0.145, wz + dz], iron);
    }
    // Dark humus soil bed proud inside the wrought-iron rim
    b.box([0.24, 0.056, width - 0.08], [wx + 0.19, sillY + 0.285, wz], humus);
    // Multi-cluster faceted alpine foliage cushions, spilling front sprigs & crimson/ivory geranium blooms
    const clusters = width >= 2.3 ? 8 : width >= 1.3 ? 6 : 3;
    const span = width - 0.32;
    for (let i = 0; i < clusters; i += 1) {
      const t = i / (clusters - 1) - 0.5;
      const dz = t * span;
      const rad = i % 2 === 0 ? 0.165 : 0.145;
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(0.92, 0.84, 1.16)
          .rotateY(i * 0.65 + wz * 0.3)
          .translate(wx + 0.22 + (i % 2 ? 0.025 : -0.015), sillY + 0.375, wz + dz),
        i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : leafBright
      );
      b.add(
        new THREE.DodecahedronGeometry(0.062, 0).translate(
          wx + 0.29 + (i % 2 ? 0.02 : -0.01),
          sillY + 0.475,
          wz + dz + (i % 2 ? 0.03 : -0.03)
        ),
        i % 2 === 0 ? geraniumRed : geraniumIvory
      );
      b.add(
        new THREE.DodecahedronGeometry(0.048, 0).translate(
          wx + 0.34,
          sillY + 0.39,
          wz + dz + (i % 2 ? -0.05 : 0.05)
        ),
        i % 2 === 0 ? geraniumIvory : geraniumRed
      );
    }
    // Front spilling ivy tufts over the wrought-iron rim
    const spillOffsets =
      width >= 2.3
        ? [-0.88, -0.3, 0.3, 0.88]
        : width >= 1.7
          ? [-0.52, 0, 0.52]
          : width >= 1.3
            ? [-0.44, 0, 0.44]
            : [-0.22, 0.22];
    for (const dz of spillOffsets) {
      b.add(
        new THREE.DodecahedronGeometry(0.105, 0)
          .scale(0.84, 0.82, 1.12)
          .rotateY(dz * 1.3)
          .translate(wx + 0.345, sillY + 0.31, wz + dz),
        leafMid
      );
    }
  };

  // Three upper Palas East twin Gothic window pairs (`y = 12.7` floor, bays `z = 5.2, 0.4`, risalit `z = -4.4`)
  addEastWindowBox(1.5, 11.75, 5.2, 1.84);
  addEastWindowBox(1.5, 11.75, 0.4, 1.84);
  addEastWindowBox(1.85, 11.7, -4.4, 1.84);
  // Three lower Palas East Gothic lancet windows (`y = 8.0` floor) + carved limestone hood-mouldings
  addEastWindowBox(1.5, 7.15, 5.2, 0.96);
  addEastWindowBox(1.5, 7.15, 0.4, 0.96);
  addEastWindowBox(1.85, 6.8, -4.4, 1.16);
  for (const [wx, hy, wz, hw] of [
    [1.5, 8.98, 5.2, 0.96],
    [1.5, 8.98, 0.4, 0.96],
    [1.85, 9.34, -4.4, 1.16],
  ] as const) {
    b.box([0.18, 0.095, hw + 0.14], [wx + 0.07, hy, wz], corbelLight);
    b.box([0.14, 0.055, hw + 0.06], [wx + 0.055, hy - 0.07, wz], corbelMid);
    for (const s of [-1, 1] as const) {
      b.box([0.13, 0.14, 0.09], [wx + 0.05, hy - 0.135, wz + s * (hw / 2 + 0.04)], corbelDark);
    }
  }

  // Palas South End Wall lower twin Gothic window boxes (`z = 9.0`, visible through the stairs-view gap)
  for (const sx of [-5.0, -1.2] as const) {
    const sz = 9.0;
    const sillY = 7.05;
    const width = 1.84;
    b.box([width + 0.14, 0.09, 0.38], [sx, sillY - 0.055, sz + 0.17], corbelLight);
    for (const dx of [-0.66, 0, 0.66] as const) {
      b.box([0.15, 0.15, 0.3], [sx + dx, sillY - 0.17, sz + 0.135], corbelMid);
      b.box([0.115, 0.17, 0.18], [sx + dx, sillY - 0.32, sz + 0.08], corbelDark);
    }
    b.box([width, 0.27, 0.29], [sx, sillY + 0.12, sz + 0.185], oak);
    b.box([width + 0.04, 0.064, 0.314], [sx, sillY + 0.012, sz + 0.189], oakDark);
    b.box([width + 0.065, 0.046, 0.33], [sx, sillY + 0.268, sz + 0.19], iron);
    for (const dx of [-0.66, 0, 0.66] as const) {
      b.box([0.048, 0.21, 0.028], [sx + dx, sillY + 0.145, sz + 0.34], iron);
    }
    b.box([width - 0.08, 0.056, 0.24], [sx, sillY + 0.285, sz + 0.19], humus);
    for (let i = 0; i < 6; i += 1) {
      const dx = (i / 5 - 0.5) * 1.52;
      b.add(
        new THREE.DodecahedronGeometry(i % 2 === 0 ? 0.165 : 0.145, 0)
          .scale(1.16, 0.84, 0.92)
          .rotateY(i * 0.65)
          .translate(sx + dx, sillY + 0.375, sz + 0.22),
        i % 2 === 0 ? leafDark : leafMid
      );
      b.add(
        new THREE.DodecahedronGeometry(0.06, 0).translate(sx + dx, sillY + 0.475, sz + 0.29),
        i % 2 === 0 ? geraniumRed : geraniumIvory
      );
    }
  }

  // 14. Upper Palas East Facade Royal Bavarian Cobalt-Blue & Gold Swallowtail Banners on Broad Ashlar Bays
  // (`z = 7.02` left of left window & `z = -1.64` between center window and risalit, wall face `x = 1.50`)
  for (const bz of [7.02, -1.64] as const) {
    const wx = 1.5;
    b.box([0.064, 0.064, 1.38], [wx + 0.12, 13.86, bz], iron);
    for (const s of [-1, 1] as const) {
      b.box([0.18, 0.16, 0.07], [wx + 0.04, 13.86, bz + s * 0.48], iron);
      b.add(
        new THREE.ConeGeometry(0.055, 0.19, 6)
          .rotateX((s * Math.PI) / 2)
          .translate(wx + 0.12, 13.86, bz + s * 0.78),
        shieldGold
      );
    }
    b.box([0.06, 0.095, 1.04], [wx + 0.105, 13.79, bz], shieldGold);
    if (CUT_TAILS)
      swallowTail(b, {
        alongX: false,
        at: bz,
        plane: wx + 0.1,
        gilt: wx + 0.105,
        top: 13.81,
        notch: 11.89,
        foot: 11.36,
        half: 0.49,
        blue: shieldBlue,
        gold: shieldGold,
      });
    else {
      b.box([0.04, 1.94, 0.98], [wx + 0.1, 12.84, bz], shieldBlue);
      for (const sz of [-0.465, 0.465] as const) {
        b.box([0.056, 1.84, 0.068], [wx + 0.105, 12.82, bz + sz], shieldGold);
      }
      for (const sz of [-0.28, 0.28] as const) {
        b.box([0.04, 0.42, 0.4], [wx + 0.1, 11.67, bz + sz], shieldBlue);
        b.box([0.058, 0.072, 0.43], [wx + 0.105, 11.45, bz + sz], shieldGold);
      }
    }
    b.add(
      new THREE.BoxGeometry(0.056, 0.44, 0.44).rotateX(Math.PI / 4).translate(wx + 0.12, 12.86, bz),
      shieldGold
    );
    b.add(
      new THREE.BoxGeometry(0.066, 0.22, 0.22)
        .rotateX(Math.PI / 4)
        .translate(wx + 0.127, 12.86, bz),
      shieldBlue
    );
  }

  // Carved Bavarian Royal Heraldic Escutcheon on the broad dressed-ashlar center pier (`x = 1.85, z = 2.80`)
  b.box([0.11, 0.78, 0.64], [1.895, 11.72, 2.8], corbelMid);
  b.box([0.16, 0.11, 0.76], [1.925, 12.15, 2.8], corbelLight);
  b.box([0.055, 0.62, 0.5], [1.965, 11.72, 2.8], shieldBlue);
  b.box([0.065, 0.12, 0.52], [1.972, 11.98, 2.8], shieldGold);
  b.add(
    new THREE.BoxGeometry(0.05, 0.28, 0.28).rotateX(Math.PI / 4).translate(1.992, 11.68, 2.8),
    shieldGold
  );

  // 15. Forged Wrought-Iron Castle Wall Coach Lanterns on Upper & Lower Palas East Ashlar Piers
  // (paired with merged warm dusk lenses in `CASTLE_HERITAGE_LENS_GEOMETRY`)
  for (const [wx, ly, lz] of [
    [1.85, 12.92, 2.8],
    [1.85, 8.65, 2.8],
    [1.85, 12.92, -3.16],
    [1.85, 12.92, -5.62],
  ] as const) {
    b.box([0.055, 0.46, 0.14], [wx + 0.015, ly + 0.16, lz], iron);
    b.add(new THREE.ConeGeometry(0.048, 0.14, 4).translate(wx + 0.025, ly + 0.46, lz), iron);
    b.add(
      new THREE.ConeGeometry(0.048, 0.14, 4).rotateX(Math.PI).translate(wx + 0.025, ly - 0.14, lz),
      iron
    );
    b.add(new THREE.DodecahedronGeometry(0.032, 0).translate(wx + 0.048, ly + 0.3, lz), shieldGold);
    b.add(
      new THREE.DodecahedronGeometry(0.032, 0).translate(wx + 0.048, ly + 0.02, lz),
      shieldGold
    );
    b.box([0.36, 0.052, 0.052], [wx + 0.18, ly + 0.3, lz], iron);
    b.beam([wx + 0.02, ly + 0.45, lz], [wx + 0.21, ly + 0.41, lz], 0.03, iron);
    b.beam([wx + 0.21, ly + 0.41, lz], [wx + 0.35, ly + 0.31, lz], 0.028, iron);
    b.beam([wx + 0.02, ly - 0.04, lz], [wx + 0.19, ly + 0.13, lz], 0.032, iron);
    b.beam([wx + 0.19, ly + 0.13, lz], [wx + 0.32, ly + 0.29, lz], 0.03, iron);
    b.add(new THREE.ConeGeometry(0.22, 0.18, 6).translate(wx + 0.35, ly + 0.23, lz), iron);
    b.add(new THREE.DodecahedronGeometry(0.042, 0).translate(wx + 0.35, ly + 0.35, lz), shieldGold);
    for (const sx of [-0.125, 0.125] as const) {
      for (const sz of [-0.125, 0.125] as const) {
        b.box([0.018, 0.3, 0.018], [wx + 0.35 + sx, ly + 0.02, lz + sz], iron);
      }
    }
    b.add(
      new THREE.CylinderGeometry(0.11, 0.045, 0.11, 6).translate(wx + 0.35, ly - 0.18, lz),
      iron
    );
  }

  // 16. Three Stepped Carved-Limestone Gothic Corbel Brackets supporting the Projecting Court-Side Oriel
  // (`z in [-0.6, 1.4]`, sloped soffit `(1.4, 14.6) -> (2.3, 15.9)`, clearing the center twin window arch `y <= 13.65`)
  for (const cz of [-0.34, 0.4, 1.14] as const) {
    b.box([0.76, 0.42, 0.26], [1.82, 15.63, cz], corbelLight);
    b.box([0.57, 0.42, 0.23], [1.735, 15.23, cz], corbelMid);
    b.box([0.38, 0.42, 0.2], [1.65, 14.83, cz], corbelDark);
    b.box([0.21, 0.42, 0.17], [1.575, 14.43, cz], corbelMid);
    b.box([0.12, 0.3, 0.13], [1.54, 14.09, cz], corbelDark);
    b.add(
      new THREE.ConeGeometry(0.068, 0.15, 4)
        .rotateX(Math.PI)
        .rotateY(Math.PI / 4)
        .translate(1.55, 13.87, cz),
      corbelLight
    );
  }

  // 17. Lower Approach Terrace Craft (visible in `r106-castle-stairs.png`):
  // 17A. Forged wrought-iron decorative scroll brackets & glazing cage ribs framing Left Wing coach lanterns
  for (const lx of [-13.95, -5.05] as const) {
    b.beam([lx, 7.36, lzWall + 0.02], [lx, 7.26, lzWall + 0.22], 0.03, iron);
    b.beam([lx, 7.26, lzWall + 0.22], [lx, 7.13, lzWall + 0.34], 0.028, iron);
    b.beam([lx, 6.56, lzWall + 0.02], [lx, 6.72, lzWall + 0.16], 0.03, iron);
    b.beam([lx, 6.72, lzWall + 0.16], [lx, 6.96, lzWall + 0.24], 0.028, iron);
    b.add(new THREE.ConeGeometry(0.052, 0.16, 4).translate(lx, 7.27, lzWall + 0.02), iron);
    b.add(
      new THREE.ConeGeometry(0.052, 0.16, 4).rotateX(Math.PI).translate(lx, 6.66, lzWall + 0.02),
      iron
    );
    b.add(new THREE.DodecahedronGeometry(0.036, 0).translate(lx, 7.15, lzWall + 0.04), shieldGold);
    b.add(new THREE.DodecahedronGeometry(0.036, 0).translate(lx, 6.81, lzWall + 0.04), shieldGold);
    b.add(new THREE.DodecahedronGeometry(0.044, 0).translate(lx, 7.16, lzWall + 0.34), shieldGold);
    for (const sx of [-0.135, 0.135] as const) {
      for (const sz of [-0.135, 0.135] as const) {
        b.box([0.018, 0.3, 0.018], [lx + sx, 6.8, lzWall + 0.34 + sz], iron);
      }
    }
  }

  // 17B. Twin Forged Wrought-Iron & Bavarian Oak Royal Heraldic Notice Lecterns on the Courtyard Approach Terrace
  // (`x = 1.86` between left trellis & left urn, mirrored at `x = 12.54`; seated strictly inside `z <= 15.925`)
  const tilt = -0.24;
  const nyTilt = Math.sin(-tilt);
  const nzTilt = Math.cos(-tilt);
  for (const lx of [1.86, 12.54] as const) {
    const lz = 15.76;
    b.box([0.66, 0.12, 0.32], [lx, cy + 0.06, lz], corbelDark);
    b.box([0.56, 0.08, 0.26], [lx, cy + 0.16, lz], corbelLight);
    for (const s of [-1, 1] as const) {
      const px = lx + s * 0.2;
      b.box([0.08, 0.05, 0.08], [px, cy + 0.225, lz], iron);
      b.box([0.048, 1.18, 0.048], [px, cy + 0.8, lz], iron);
      b.beam([lx + s * 0.25, cy + 0.21, lz], [px, cy + 0.44, lz], 0.03, iron);
      b.add(new THREE.DodecahedronGeometry(0.042, 0).translate(px, cy + 1.405, lz), iron);
      b.add(new THREE.ConeGeometry(0.042, 0.15, 6).translate(px, cy + 1.5, lz), shieldGold);
    }
    b.box([0.36, 0.04, 0.04], [lx, cy + 0.46, lz], iron);
    // Tilted Bavarian oak notice board + proud parchment decree + royal blue/gold heraldic emblem
    const by = cy + 1.08;
    const bz = lz + 0.02;
    const boardPoint = (u: number, w: number): [number, number, number] => [
      lx,
      by + u * nzTilt + w * nyTilt,
      bz - u * nyTilt + w * nzTilt,
    ];
    b.add(new THREE.BoxGeometry(0.56, 0.48, 0.05).rotateX(tilt).translate(lx, by, bz), oakDark);
    b.add(
      new THREE.BoxGeometry(0.46, 0.38, 0.024).rotateX(tilt).translate(...boardPoint(0, 0.03)),
      parchment
    );
    b.add(
      new THREE.BoxGeometry(0.42, 0.09, 0.018).rotateX(tilt).translate(...boardPoint(0.12, 0.048)),
      shieldBlue
    );
    b.add(
      new THREE.BoxGeometry(0.15, 0.15, 0.02)
        .rotateZ(Math.PI / 4)
        .rotateX(tilt)
        .translate(...boardPoint(-0.03, 0.048)),
      shieldGold
    );
    // Forged wrought-iron pitched weather canopy crowning the lectern
    b.add(
      new THREE.BoxGeometry(0.66, 0.035, 0.24).rotateX(0.32).translate(lx, cy + 1.4, lz + 0.04),
      iron
    );
    b.box([0.68, 0.04, 0.06], [lx, cy + 1.445, lz - 0.04], iron);
  }

  // 17C. Climbing-Rose Trellis Base Planter Heraldic Relief & Lush Trailing Faceted Ivy with Crimson/Cream Rose Buds
  for (const trx of [0.72, 13.68] as const) {
    const frontZ = gz + 0.528;
    b.box([0.94, 0.04, 0.032], [trx, cy + 0.33, frontZ], corbelLight);
    b.box([0.94, 0.04, 0.032], [trx, cy + 0.09, frontZ], corbelLight);
    b.box([0.3, 0.22, 0.032], [trx, cy + 0.21, frontZ], corbelLight);
    b.box([0.22, 0.16, 0.022], [trx, cy + 0.21, frontZ + 0.018], shieldBlue);
    b.add(
      new THREE.BoxGeometry(0.11, 0.11, 0.022)
        .rotateZ(Math.PI / 4)
        .translate(trx, cy + 0.21, frontZ + 0.032),
      shieldGold
    );
    // Spilling faceted ivy tendrils draping over the front & side stone trough lips
    for (const [dx, dy, dz, rad, col, bud] of [
      [-0.5, 0.48, 0.56, 0.125, leafDark, geraniumRed],
      [-0.53, 0.36, 0.59, 0.105, leafMid, geraniumIvory],
      [-0.48, 0.25, 0.58, 0.088, leafBright, geraniumRed],
      [-0.24, 0.47, 0.57, 0.115, leafMid, geraniumIvory],
      [-0.2, 0.37, 0.59, 0.092, leafDark, null],
      [0.0, 0.49, 0.58, 0.12, leafBright, geraniumRed],
      [0.24, 0.47, 0.57, 0.115, leafDark, geraniumIvory],
      [0.2, 0.37, 0.59, 0.092, leafMid, null],
      [0.5, 0.48, 0.56, 0.125, leafMid, geraniumRed],
      [0.53, 0.36, 0.59, 0.105, leafDark, geraniumIvory],
      [0.48, 0.25, 0.58, 0.088, leafBright, geraniumRed],
    ] as const) {
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(1.18, 0.84, 0.86)
          .rotateY((dx + dy) * 1.9 + trx)
          .translate(trx + dx, cy + dy, gz + dz),
        col
      );
      if (bud) {
        b.add(
          new THREE.DodecahedronGeometry(0.052, 0).translate(
            trx + dx * 0.96,
            cy + dy + 0.02,
            gz + dz + 0.075
          ),
          bud
        );
      }
    }
  }

  // 18. Monumental West Palas Facade Heritage Craft (`-X`-facing Palas walls, balcony, bartizan bay & roof ridge):
  // 18A. Oak & wrought-iron alpine geranium window flowerboxes on carved limestone corbels
  // beneath West Palas 2nd-floor (`y = 12.7`), 3rd-floor (`y = 17.4`, including risalit triple window),
  // and 4th-floor (`y = 22.1`, flanking the projecting balcony) Gothic windows.
  const addWestWindowBox = (wx: number, sillY: number, wz: number, width: number) => {
    b.box([0.38, 0.09, width + 0.14], [wx - 0.17, sillY - 0.055, wz], corbelLight);
    const corbelOffsets =
      width >= 2.3 ? [-0.96, -0.32, 0.32, 0.96] : width >= 1.3 ? [-0.66, 0, 0.66] : [-0.32, 0.32];
    for (const dz of corbelOffsets) {
      b.box([0.3, 0.15, 0.15], [wx - 0.135, sillY - 0.17, wz + dz], corbelMid);
      b.box([0.18, 0.17, 0.115], [wx - 0.08, sillY - 0.32, wz + dz], corbelDark);
    }
    b.box([0.29, 0.27, width], [wx - 0.185, sillY + 0.12, wz], oak);
    b.box([0.314, 0.064, width + 0.04], [wx - 0.189, sillY + 0.012, wz], oakDark);
    b.box([0.33, 0.046, width + 0.065], [wx - 0.19, sillY + 0.268, wz], iron);
    for (const dz of corbelOffsets) {
      b.box([0.028, 0.21, 0.048], [wx - 0.34, sillY + 0.145, wz + dz], iron);
    }
    b.box([0.24, 0.056, width - 0.08], [wx - 0.19, sillY + 0.285, wz], humus);
    const clusters = width >= 2.3 ? 8 : width >= 1.3 ? 6 : 3;
    const span = width - 0.32;
    for (let i = 0; i < clusters; i += 1) {
      const t = i / (clusters - 1) - 0.5;
      const dz = t * span;
      const rad = i % 2 === 0 ? 0.165 : 0.145;
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(0.92, 0.84, 1.16)
          .rotateY(i * 0.65 + wz * 0.3)
          .translate(wx - 0.22 - (i % 2 ? 0.025 : -0.015), sillY + 0.375, wz + dz),
        i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : leafBright
      );
      b.add(
        new THREE.DodecahedronGeometry(0.062, 0).translate(
          wx - 0.29 - (i % 2 ? 0.02 : -0.01),
          sillY + 0.475,
          wz + dz + (i % 2 ? 0.03 : -0.03)
        ),
        i % 2 === 0 ? geraniumRed : geraniumIvory
      );
      b.add(
        new THREE.DodecahedronGeometry(0.048, 0).translate(
          wx - 0.34,
          sillY + 0.39,
          wz + dz + (i % 2 ? -0.05 : 0.05)
        ),
        i % 2 === 0 ? geraniumIvory : geraniumRed
      );
    }
    const spillOffsets =
      width >= 2.3 ? [-0.88, -0.3, 0.3, 0.88] : width >= 1.3 ? [-0.52, 0, 0.52] : [-0.22, 0.22];
    for (const dz of spillOffsets) {
      b.add(
        new THREE.DodecahedronGeometry(0.105, 0)
          .scale(0.84, 0.82, 1.12)
          .rotateY(dz * 1.3)
          .translate(wx - 0.345, sillY + 0.31, wz + dz),
        leafMid
      );
    }
  };

  for (const wz of [-14.0, -9.2, 0.4, 5.2] as const) {
    addWestWindowBox(-11.5, 11.75, wz, 1.84);
    addWestWindowBox(-11.5, 16.35, wz, 1.84);
    addWestWindowBox(-11.5, 20.85, wz, 1.84);
  }
  addWestWindowBox(-12.1, 11.7, -4.4, 1.84);
  addWestWindowBox(-12.1, 16.35, -4.4, 2.58);

  // 18B. Upper-Left Projecting West Risalit Stone Balcony (`z = -4.4`, front parapet `x = -12.74, y = 21.20`):
  // forged wrought-iron & gilded Gothic balcony railing with fleur-de-lis spear tips + centered geranium trough
  b.box([0.06, 0.055, 3.28], [-12.74, 21.215, -4.4], iron);
  b.box([0.044, 0.036, 3.24], [-12.74, 21.62, -4.4], iron);
  b.box([0.068, 0.052, 3.3], [-12.74, 21.74, -4.4], iron);
  for (const nz of [-6.01, -2.79] as const) {
    b.box([0.088, 0.68, 0.088], [-12.74, 21.52, nz], iron);
    b.add(new THREE.IcosahedronGeometry(0.068, 0).translate(-12.74, 21.91, nz), shieldGold);
    b.add(new THREE.ConeGeometry(0.042, 0.14, 6).translate(-12.74, 22.02, nz), shieldGold);
    // Side return railings seated on side parapet caps (`y = 21.16`, `x in [-12.74, -12.14]`)
    b.box([0.58, 0.055, 0.056], [-12.43, 21.175, nz], iron);
    b.box([0.6, 0.048, 0.062], [-12.43, 21.74, nz], iron);
    for (const sx of [-12.5, -12.28] as const) {
      b.box([0.032, 0.58, 0.032], [sx, 21.48, nz], iron);
      b.add(
        new THREE.ConeGeometry(0.034, 0.14, 4).rotateY(Math.PI / 4).translate(sx, 21.825, nz),
        shieldGold
      );
    }
  }
  for (let i = 0; i < 13; i += 1) {
    const bz = -5.78 + (i / 12) * 2.76;
    b.box([0.032, 0.56, 0.032], [-12.74, 21.5, bz], iron);
    b.add(
      new THREE.ConeGeometry(0.036, 0.15, 4).rotateY(Math.PI / 4).translate(-12.74, 21.83, bz),
      shieldGold
    );
    if (i % 2 === 1) {
      b.add(
        new THREE.BoxGeometry(0.046, 0.095, 0.095)
          .rotateX(Math.PI / 4)
          .translate(-12.74, 21.46, bz),
        shieldGold
      );
    }
  }
  // Centered oak & wrought-iron alpine geranium trough hung cleanly on the outer front face of the balcony parapet
  for (const hz of [-5.06, -4.4, -3.74] as const) {
    b.box([0.22, 0.032, 0.044], [-12.77, 21.22, hz], iron);
    b.box([0.024, 0.36, 0.044], [-12.832, 21.05, hz], iron);
    b.box([0.34, 0.036, 0.044], [-13.0, 20.885, hz], iron);
    b.box([0.028, 0.24, 0.048], [-13.155, 21.045, hz], iron);
  }
  b.box([0.29, 0.26, 1.92], [-13.0, 21.04, -4.4], oak);
  b.box([0.31, 0.06, 1.96], [-13.006, 20.945, -4.4], oakDark);
  b.box([0.33, 0.044, 1.98], [-13.005, 21.185, -4.4], iron);
  b.box([0.24, 0.052, 1.84], [-13.0, 21.2, -4.4], humus);
  for (let i = 0; i < 7; i += 1) {
    const dz = (i / 6 - 0.5) * 1.62;
    b.add(
      new THREE.DodecahedronGeometry(i % 2 === 0 ? 0.165 : 0.145, 0)
        .scale(0.92, 0.84, 1.15)
        .rotateY(i * 0.72)
        .translate(-13.03 - (i % 2 ? 0.02 : -0.015), 21.3, -4.4 + dz),
      i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : leafBright
    );
    b.add(
      new THREE.DodecahedronGeometry(0.062, 0).translate(
        -13.1 - (i % 2 ? 0.02 : -0.01),
        21.4,
        -4.4 + dz + (i % 2 ? 0.03 : -0.03)
      ),
      i % 2 === 0 ? geraniumRed : geraniumIvory
    );
    b.add(
      new THREE.DodecahedronGeometry(0.048, 0).translate(
        -13.15,
        21.315,
        -4.4 + dz + (i % 2 ? -0.045 : 0.045)
      ),
      i % 2 === 0 ? geraniumIvory : geraniumRed
    );
  }
  for (const dz of [-0.58, 0, 0.58] as const) {
    b.add(
      new THREE.DodecahedronGeometry(0.105, 0)
        .scale(0.84, 0.82, 1.12)
        .rotateY(dz * 1.4)
        .translate(-13.16, 21.225, -4.4 + dz),
      leafMid
    );
  }

  // 18C. Two Tall Royal Bavarian Cobalt-Blue & Gold Swallowtail Banners flanking the West Risalit
  // on broad Floor 3 ashlar wall bays (`z = -1.64` center-left bay & `z = -7.62` north bay, wall `x = -11.50`)
  for (const [bz, rodLen, clothW] of [
    [-1.64, 1.38, 0.98],
    [-7.62, 1.06, 0.82],
  ] as const) {
    const wx = -11.5;
    const rodY = 19.22;
    const halfCloth = clothW / 2;
    const tabW = clothW * 0.41;
    const tabOff = clothW * 0.285;
    b.box([0.064, 0.064, rodLen], [wx - 0.12, rodY, bz], iron);
    for (const s of [-1, 1] as const) {
      b.box([0.18, 0.16, 0.07], [wx - 0.04, rodY, bz + s * (rodLen * 0.35)], iron);
      b.add(
        new THREE.ConeGeometry(0.055, 0.19, 6)
          .rotateX((s * Math.PI) / 2)
          .translate(wx - 0.12, rodY, bz + s * (rodLen / 2 + 0.09)),
        shieldGold
      );
    }
    b.box([0.06, 0.095, clothW + 0.06], [wx - 0.105, rodY - 0.07, bz], shieldGold);
    if (CUT_TAILS)
      swallowTail(b, {
        alongX: false,
        at: bz,
        plane: wx - 0.1,
        gilt: wx - 0.105,
        top: rodY - 0.05,
        notch: rodY - 1.97,
        foot: rodY - 2.48,
        half: halfCloth,
        blue: shieldBlue,
        gold: shieldGold,
      });
    else {
      b.box([0.04, 1.94, clothW], [wx - 0.1, rodY - 1.02, bz], shieldBlue);
      for (const s of [-1, 1] as const) {
        b.box(
          [0.056, 1.8, 0.064],
          [wx - 0.105, rodY - 1.04, bz + s * (halfCloth - 0.025)],
          shieldGold
        );
        b.box([0.04, 0.42, tabW], [wx - 0.1, rodY - 2.19, bz + s * tabOff], shieldBlue);
        b.box([0.058, 0.072, tabW + 0.03], [wx - 0.105, rodY - 2.41, bz + s * tabOff], shieldGold);
      }
    }
    const loz = clothW >= 0.9 ? 0.42 : 0.36;
    b.add(
      new THREE.BoxGeometry(0.056, loz, loz)
        .rotateX(Math.PI / 4)
        .translate(wx - 0.12, rodY - 1.0, bz),
      shieldGold
    );
    b.add(
      new THREE.BoxGeometry(0.066, loz * 0.5, loz * 0.5)
        .rotateX(Math.PI / 4)
        .translate(wx - 0.127, rodY - 1.0, bz),
      shieldBlue
    );
  }

  // 18D. Carved Limestone-Framed Bavarian Heraldic Crest Medallion mounted below the Corner Bartizan Corbel
  // (`x = -11.50, z = 7.22, y = 13.85`, cleanly between the `z = 5.2` window and the `z = 8.1` corner pier)
  {
    const wx = -11.5;
    const mz = 7.22;
    const my = 13.85;
    b.box([0.24, 0.12, 0.84], [wx - 0.11, my - 0.56, mz], corbelLight);
    b.box([0.16, 0.18, 0.56], [wx - 0.075, my - 0.7, mz], corbelDark);
    b.box([0.14, 1.02, 0.88], [wx - 0.065, my, mz], corbelMid);
    b.box([0.2, 0.13, 1.06], [wx - 0.1, my + 0.56, mz], corbelLight);
    b.box([0.06, 0.82, 0.7], [wx - 0.16, my, mz], shieldBlue);
    b.box([0.075, 0.15, 0.72], [wx - 0.168, my + 0.35, mz], shieldGold);
    b.add(
      new THREE.BoxGeometry(0.052, 0.38, 0.38)
        .rotateX(Math.PI / 4)
        .translate(wx - 0.195, my - 0.06, mz),
      shieldGold
    );
    b.add(
      new THREE.BoxGeometry(0.056, 0.18, 0.18)
        .rotateX(Math.PI / 4)
        .translate(wx - 0.205, my - 0.06, mz),
      shieldBlue
    );
  }

  // 18E. Four Forged Wrought-Iron Wall Coach Lanterns flanking West Palas Piers & Bartizan Bay
  // (paired with merged warm dusk lenses in `CASTLE_HERITAGE_LENS_GEOMETRY`)
  for (const [wx, ly, lz] of WEST_PALAS_LANTERNS) {
    b.box([0.055, 0.46, 0.14], [wx - 0.015, ly + 0.16, lz], iron);
    b.add(new THREE.ConeGeometry(0.048, 0.14, 4).translate(wx - 0.025, ly + 0.46, lz), iron);
    b.add(
      new THREE.ConeGeometry(0.048, 0.14, 4).rotateX(Math.PI).translate(wx - 0.025, ly - 0.14, lz),
      iron
    );
    b.add(new THREE.DodecahedronGeometry(0.032, 0).translate(wx - 0.048, ly + 0.3, lz), shieldGold);
    b.add(
      new THREE.DodecahedronGeometry(0.032, 0).translate(wx - 0.048, ly + 0.02, lz),
      shieldGold
    );
    b.box([0.36, 0.052, 0.052], [wx - 0.18, ly + 0.3, lz], iron);
    b.beam([wx - 0.02, ly + 0.45, lz], [wx - 0.21, ly + 0.41, lz], 0.03, iron);
    b.beam([wx - 0.21, ly + 0.41, lz], [wx - 0.35, ly + 0.31, lz], 0.028, iron);
    b.beam([wx - 0.02, ly - 0.04, lz], [wx - 0.19, ly + 0.13, lz], 0.032, iron);
    b.beam([wx - 0.19, ly + 0.13, lz], [wx - 0.32, ly + 0.29, lz], 0.03, iron);
    b.add(new THREE.ConeGeometry(0.22, 0.18, 6).translate(wx - 0.35, ly + 0.23, lz), iron);
    b.add(new THREE.DodecahedronGeometry(0.042, 0).translate(wx - 0.35, ly + 0.35, lz), shieldGold);
    for (const sx of [-0.125, 0.125] as const) {
      for (const sz of [-0.125, 0.125] as const) {
        b.box([0.018, 0.3, 0.018], [wx - 0.35 + sx, ly + 0.02, lz + sz], iron);
      }
    }
    b.add(
      new THREE.CylinderGeometry(0.11, 0.045, 0.11, 6).translate(wx - 0.35, ly - 0.18, lz),
      iron
    );
  }

  // 19. Main Gatehouse Skyline, Foreground Left-Wing Roof Ridge Cresting, Upper Palas South Windows
  // & Grand Stairway Top Archway Newel Finials:
  // 19A. Bavarian wrought-iron & gilded roof ridge cresting + twin golden end spire finials
  const addRoofRidgeCresting = (xStart: number, xEnd: number, ridgeTopY: number, z: number) => {
    const span = xEnd - xStart;
    const midX = (xStart + xEnd) / 2;
    b.box([span, 0.075, 0.14], [midX, ridgeTopY + 0.02, z], iron);
    b.box([span - 0.16, 0.032, 0.042], [midX, ridgeTopY + 0.16, z], iron);
    b.box([span - 0.16, 0.042, 0.046], [midX, ridgeTopY + 0.34, z], iron);
    const pickets = Math.max(8, Math.round(span / 0.44));
    for (let i = 1; i < pickets; i += 1) {
      const px = xStart + (i / pickets) * span;
      b.box([0.032, 0.34, 0.032], [px, ridgeTopY + 0.22, z], iron);
      b.add(
        new THREE.ConeGeometry(0.036, 0.17, 4)
          .rotateY(Math.PI / 4)
          .translate(px, ridgeTopY + 0.465, z),
        shieldGold
      );
      if (i % 2 === 0) {
        b.add(
          new THREE.BoxGeometry(0.088, 0.088, 0.046)
            .rotateZ(Math.PI / 4)
            .translate(px, ridgeTopY + 0.25, z),
          shieldGold
        );
      }
    }
    for (const fx of [xStart, xEnd] as const) {
      b.add(
        new THREE.CylinderGeometry(0.085, 0.115, 0.14, 8).translate(fx, ridgeTopY + 0.07, z),
        iron
      );
      b.add(
        new THREE.CylinderGeometry(0.095, 0.095, 0.045, 8).translate(fx, ridgeTopY + 0.155, z),
        shieldGold
      );
      b.add(
        new THREE.IcosahedronGeometry(0.115, 0).translate(fx, ridgeTopY + 0.275, z),
        shieldGold
      );
      b.add(
        new THREE.CylinderGeometry(0.024, 0.044, 0.72, 8).translate(fx, ridgeTopY + 0.68, z),
        shieldGold
      );
      b.add(new THREE.IcosahedronGeometry(0.074, 0).translate(fx, ridgeTopY + 0.8, z), shieldGold);
      b.add(new THREE.ConeGeometry(0.045, 0.22, 6).translate(fx, ridgeTopY + 1.13, z), shieldGold);
      for (const s of [-1, 1] as const) {
        b.beam([fx, ridgeTopY + 0.12, z], [fx + s * 0.16, ridgeTopY + 0.36, z], 0.024, iron);
      }
    }
  };

  // Main Gatehouse blue-slate hip roof ridge (`x in [2.38, 12.02]`, `y = 13.415`, `z = 13.65`)
  addRoofRidgeCresting(2.38, 12.02, 13.415, 13.65);
  // Foreground Left Wing (`WINGS[2]`) blue-slate gable roof ridge (`x in [-14.74, -4.26]`, `y = 16.115`, `z = 12.35`)
  addRoofRidgeCresting(-14.74, -4.26, 16.115, 12.35);

  // 19B. Upper Palas South End Wall Alpine Geranium Window Flowerboxes (`z = 9.0`, Floor 3 `y = 17.4`
  // peeking cleanly behind the gatehouse roof, plus Floor 4 `y = 22.1` visible along the sunlit south corner)
  for (const sillY of [16.45, 21.15] as const) {
    for (const sx of [-8.8, -5.0, -1.2] as const) {
      const sz = 9.0;
      const width = 1.84;
      b.box([width + 0.14, 0.09, 0.38], [sx, sillY - 0.055, sz + 0.17], corbelLight);
      for (const dx of [-0.66, 0, 0.66] as const) {
        b.box([0.15, 0.15, 0.3], [sx + dx, sillY - 0.17, sz + 0.135], corbelMid);
        b.box([0.115, 0.17, 0.18], [sx + dx, sillY - 0.32, sz + 0.08], corbelDark);
      }
      b.box([width, 0.27, 0.29], [sx, sillY + 0.12, sz + 0.185], oak);
      b.box([width + 0.04, 0.064, 0.314], [sx, sillY + 0.012, sz + 0.189], oakDark);
      b.box([width + 0.065, 0.046, 0.33], [sx, sillY + 0.268, sz + 0.19], iron);
      for (const dx of [-0.66, 0, 0.66] as const) {
        b.box([0.048, 0.21, 0.028], [sx + dx, sillY + 0.145, sz + 0.34], iron);
      }
      b.box([width - 0.08, 0.056, 0.24], [sx, sillY + 0.285, sz + 0.19], humus);
      for (let i = 0; i < 6; i += 1) {
        const dx = (i / 5 - 0.5) * 1.52;
        b.add(
          new THREE.DodecahedronGeometry(i % 2 === 0 ? 0.165 : 0.145, 0)
            .scale(1.16, 0.84, 0.92)
            .rotateY(i * 0.65 + sx * 0.3)
            .translate(sx + dx, sillY + 0.375, sz + 0.22 + (i % 2 ? 0.02 : -0.015)),
          i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : leafBright
        );
        b.add(
          new THREE.DodecahedronGeometry(0.062, 0).translate(
            sx + dx + (i % 2 ? 0.025 : -0.025),
            sillY + 0.475,
            sz + 0.29
          ),
          i % 2 === 0 ? geraniumRed : geraniumIvory
        );
        b.add(
          new THREE.DodecahedronGeometry(0.048, 0).translate(
            sx + dx + (i % 2 ? -0.045 : 0.045),
            sillY + 0.39,
            sz + 0.34
          ),
          i % 2 === 0 ? geraniumIvory : geraniumRed
        );
      }
      for (const dx of [-0.52, 0, 0.52] as const) {
        b.add(
          new THREE.DodecahedronGeometry(0.105, 0)
            .scale(1.12, 0.82, 0.84)
            .rotateY(dx * 1.3)
            .translate(sx + dx, sillY + 0.31, sz + 0.345),
          leafMid
        );
      }
    }
  }

  // 19C. Twin Grand Stairway Top Archway Carved Limestone Newel Pedestals, Bavarian Heraldic Shields
  // & Ball-and-Crown Finials (`x = 5.43` left & `x = 8.97` right, `z = 16.54`, seated on cheek top `y = 3.88`,
  // strictly clear of the left stair lantern `[5.35, 4.6, 16.15]` and open wooden gate leaves)
  for (const nx of [5.43, 8.97] as const) {
    const nz = 16.54;
    const topY = 3.88;
    // ART F5: the ways to the terrace and to the ramp go through here.
    if (COURT) continue;
    b.box([0.27, 0.2, 0.24], [nx, topY - 0.04, nz], corbelDark);
    b.box([0.25, 0.06, 0.22], [nx, topY + 0.085, nz], corbelMid);
    b.box([0.22, 0.24, 0.2], [nx, topY + 0.21, nz], corbelLight);
    b.box([0.26, 0.045, 0.24], [nx, topY + 0.34, nz], corbelMid);
    b.box([0.29, 0.05, 0.26], [nx, topY + 0.38, nz], corbelLight);
    // Miniature south-facing Bavarian royal shield medallion on newel shaft
    b.box([0.14, 0.17, 0.024], [nx, topY + 0.21, nz + 0.108], shieldBlue);
    b.box([0.148, 0.034, 0.02], [nx, topY + 0.285, nz + 0.114], shieldGold);
    b.add(
      new THREE.BoxGeometry(0.068, 0.068, 0.024)
        .rotateZ(Math.PI / 4)
        .translate(nx, topY + 0.195, nz + 0.116),
      shieldGold
    );
    // Stepped octagonal neck, carved limestone finial orb & gilded Bavarian royal crown tip
    b.add(
      new THREE.CylinderGeometry(0.056, 0.088, 0.075, 8).translate(nx, topY + 0.43, nz),
      corbelMid
    );
    b.add(new THREE.IcosahedronGeometry(0.098, 0).translate(nx, topY + 0.535, nz), corbelLight);
    b.add(
      new THREE.CylinderGeometry(0.068, 0.052, 0.055, 8).translate(nx, topY + 0.645, nz),
      shieldGold
    );
    b.add(new THREE.ConeGeometry(0.042, 0.14, 6).translate(nx, topY + 0.725, nz), shieldGold);
  }

  // 20. East Wing & Upper East Palas Elevation Heritage Craft (wall `x = 15.40`, roof ridge `x = 13.00`,
  // and Upper East Palas Floor-4 elevation `x = 1.50` / risalit `x = 1.85`):
  // 20A. 10 Oak-and-Iron Alpine Geranium Window Boxes on Carved Limestone Corbels beneath all 10 East Wing
  // twin Gothic windows (lower tier `sillY = 5.25` & upper tier `sillY = 9.55`, bays `z = -6.8..9.2`),
  // plus 4 Upper East Palas Floor-4 window boxes (`y = 20.85` twin bays & `y = 20.80` triple risalit).
  for (const wz of [-6.8, -2.8, 1.2, 5.2, 9.2] as const) {
    addEastWindowBox(15.4, 5.25, wz, 1.58);
    addEastWindowBox(15.4, 9.55, wz, 1.58);
  }
  for (const wz of [5.2, 0.4, -9.2] as const) {
    addEastWindowBox(1.5, 20.85, wz, 1.84);
  }
  addEastWindowBox(1.85, 20.8, -4.4, 2.62);

  // 20B. Gilded Wrought-Iron Bavarian Roof Ridge Cresting & Twin Golden End Spire Finials crowning the
  // East Wing blue-slate gable roof ridge (`x = 13.00`, `ridgeTopY = 17.415`, `z in [-8.12, 11.98]`,
  // clearing the square watchtower south wall at `z = -8.40` and seating cleanly on the south ridge cap `12.12`)
  const addRoofRidgeCrestingZ = (zStart: number, zEnd: number, ridgeTopY: number, x: number) => {
    const span = zEnd - zStart;
    const midZ = (zStart + zEnd) / 2;
    b.box([0.14, 0.075, span], [x, ridgeTopY + 0.02, midZ], iron);
    b.box([0.042, 0.032, span - 0.16], [x, ridgeTopY + 0.16, midZ], iron);
    b.box([0.046, 0.042, span - 0.16], [x, ridgeTopY + 0.34, midZ], iron);
    const pickets = Math.max(8, Math.round(span / 0.44));
    for (let i = 1; i < pickets; i += 1) {
      const pz = zStart + (i / pickets) * span;
      b.box([0.032, 0.34, 0.032], [x, ridgeTopY + 0.22, pz], iron);
      b.add(
        new THREE.ConeGeometry(0.036, 0.17, 4)
          .rotateY(Math.PI / 4)
          .translate(x, ridgeTopY + 0.465, pz),
        shieldGold
      );
      if (i % 2 === 0) {
        b.add(
          new THREE.BoxGeometry(0.046, 0.088, 0.088)
            .rotateX(Math.PI / 4)
            .translate(x, ridgeTopY + 0.25, pz),
          shieldGold
        );
      }
    }
    for (const fz of [zStart, zEnd] as const) {
      b.add(
        new THREE.CylinderGeometry(0.085, 0.115, 0.14, 8).translate(x, ridgeTopY + 0.07, fz),
        iron
      );
      b.add(
        new THREE.CylinderGeometry(0.095, 0.095, 0.045, 8).translate(x, ridgeTopY + 0.155, fz),
        shieldGold
      );
      b.add(
        new THREE.IcosahedronGeometry(0.115, 0).translate(x, ridgeTopY + 0.275, fz),
        shieldGold
      );
      b.add(
        new THREE.CylinderGeometry(0.024, 0.044, 0.72, 8).translate(x, ridgeTopY + 0.68, fz),
        shieldGold
      );
      b.add(new THREE.IcosahedronGeometry(0.074, 0).translate(x, ridgeTopY + 0.8, fz), shieldGold);
      b.add(new THREE.ConeGeometry(0.045, 0.22, 6).translate(x, ridgeTopY + 1.13, fz), shieldGold);
      for (const s of [-1, 1] as const) {
        b.beam([x, ridgeTopY + 0.12, fz], [x, ridgeTopY + 0.36, fz + s * 0.16], 0.024, iron);
      }
    }
  };
  addRoofRidgeCrestingZ(-8.12, 11.98, 17.415, 13.0);

  // 20C. Four Symmetrical Royal Bavarian Cobalt-and-Gold Swallowtail Heraldic Banners hung from dark-iron
  // spear crossbars on the East Wing upper ashlar piers (`z = 7.2, 3.2, -0.8, -4.8`, wall `x = 15.40`,
  // cloth seated 90 mm proud of stone with >= 4 mm stagger between all adjacent cobalt/gold/iron planes)
  for (const bz of [7.2, 3.2, -0.8, -4.8] as const) {
    const wx = 15.4;
    const rodY = 11.78;
    const rodLen = 1.24;
    const clothW = 0.86;
    const halfCloth = clothW / 2;
    const tabW = 0.35;
    const tabOff = 0.255;
    b.box([0.06, 0.06, rodLen], [wx + 0.135, rodY, bz], iron);
    for (const s of [-1, 1] as const) {
      b.box([0.17, 0.1, 0.066], [wx + 0.055, rodY + 0.01, bz + s * 0.43], iron);
      b.add(
        new THREE.ConeGeometry(0.052, 0.18, 6)
          .rotateX((s * Math.PI) / 2)
          .translate(wx + 0.135, rodY, bz + s * (rodLen / 2 + 0.085)),
        shieldGold
      );
    }
    b.box([0.06, 0.09, clothW + 0.06], [wx + 0.116, rodY - 0.075, bz], shieldGold);
    if (CUT_TAILS)
      swallowTail(b, {
        alongX: false,
        at: bz,
        plane: wx + 0.11,
        gilt: wx + 0.115,
        top: rodY - 0.05,
        notch: rodY - 1.75,
        foot: rodY - 2.22,
        half: halfCloth,
        blue: shieldBlue,
        gold: shieldGold,
      });
    else {
      b.box([0.04, 1.72, clothW], [wx + 0.11, rodY - 0.91, bz], shieldBlue);
      for (const s of [-1, 1] as const) {
        b.box(
          [0.058, 1.6, 0.062],
          [wx + 0.115, rodY - 0.92, bz + s * (halfCloth - 0.02)],
          shieldGold
        );
        b.box([0.04, 0.38, tabW], [wx + 0.11, rodY - 1.95, bz + s * tabOff], shieldBlue);
        b.box([0.058, 0.072, tabW + 0.032], [wx + 0.115, rodY - 2.15, bz + s * tabOff], shieldGold);
      }
    }
    b.add(
      new THREE.BoxGeometry(0.056, 0.38, 0.38)
        .rotateX(Math.PI / 4)
        .translate(wx + 0.132, rodY - 0.92, bz),
      shieldGold
    );
    b.add(
      new THREE.BoxGeometry(0.056, 0.19, 0.19)
        .rotateX(Math.PI / 4)
        .translate(wx + 0.144, rodY - 0.92, bz),
      shieldBlue
    );
  }

  // 20D. Four Forged Dark-Iron Dusk Wall Coach Lanterns mounted on scrolled brackets along the East Wing
  // lower ashlar piers (paired with warm globes merged into `CASTLE_HERITAGE_LENS_GEOMETRY`)
  for (const [wx, ly, lz] of EAST_WING_LANTERNS) {
    b.box([0.055, 0.46, 0.14], [wx + 0.015, ly + 0.16, lz], iron);
    b.add(new THREE.ConeGeometry(0.048, 0.14, 4).translate(wx + 0.025, ly + 0.46, lz), iron);
    b.add(
      new THREE.ConeGeometry(0.048, 0.14, 4).rotateX(Math.PI).translate(wx + 0.025, ly - 0.14, lz),
      iron
    );
    b.add(new THREE.DodecahedronGeometry(0.032, 0).translate(wx + 0.052, ly + 0.3, lz), shieldGold);
    b.add(
      new THREE.DodecahedronGeometry(0.032, 0).translate(wx + 0.052, ly + 0.02, lz),
      shieldGold
    );
    b.box([0.36, 0.052, 0.052], [wx + 0.18, ly + 0.3, lz], iron);
    b.beam([wx + 0.02, ly + 0.45, lz], [wx + 0.21, ly + 0.41, lz], 0.03, iron);
    b.beam([wx + 0.21, ly + 0.41, lz], [wx + 0.35, ly + 0.31, lz], 0.028, iron);
    b.beam([wx + 0.02, ly - 0.04, lz], [wx + 0.19, ly + 0.13, lz], 0.032, iron);
    b.beam([wx + 0.19, ly + 0.13, lz], [wx + 0.32, ly + 0.29, lz], 0.03, iron);
    b.add(new THREE.ConeGeometry(0.22, 0.18, 6).translate(wx + 0.35, ly + 0.23, lz), iron);
    b.add(new THREE.DodecahedronGeometry(0.042, 0).translate(wx + 0.35, ly + 0.35, lz), shieldGold);
    for (const sx of [-0.125, 0.125] as const) {
      for (const sz of [-0.125, 0.125] as const) {
        b.box([0.018, 0.3, 0.018], [wx + 0.35 + sx, ly + 0.02, lz + sz], iron);
      }
    }
    b.add(
      new THREE.CylinderGeometry(0.11, 0.045, 0.11, 6).translate(wx + 0.35, ly - 0.18, lz),
      iron
    );
  }

  // 21. Inner Castle Courtyard Palas-Side Facade & Ground Plinth Heritage Craft:
  // 21A. Three Arched Wrought-Iron Climbing-Rose Courtyard Espaliers seated against the battered ashlar
  // plinth panels beneath the three Palas lancet windows (`z = 5.20, 0.40, -4.40`), strictly clear of the
  // courtyard drainage channel (`x in [1.97, 2.13]`), wooden bench (`x >= 2.76`), and downpipe (`z = -6.50`).
  const roseBlush = '#d46a74';
  const rosemarySage = '#5c7860';
  const lavenderLight = '#a28cd0';
  const bayPlinthX = (y: number) => 1.8 - (0.3 * (y - cy)) / 2.75;
  const risalitPlinthX = (y: number) => 1.92 - (0.07 * (y - cy)) / 2.75;

  const addCourtyardRoseEspalier = (
    ez: number,
    width: number,
    corbelled: boolean,
    wallXAt: (y: number) => number
  ) => {
    const halfW = width / 2;
    const baseY = corbelled ? cy + 0.44 : cy;
    const troughTopY = baseY + 0.4525;
    if (corbelled) {
      // Stepped carved limestone wall corbels clearing the courtyard drain channel (`y >= 3.36`)
      for (const dz of [-halfW + 0.24, 0, halfW - 0.24] as const) {
        b.box([0.24, 0.14, 0.14], [1.98, baseY - 0.06, ez + dz], corbelMid);
        b.box([0.16, 0.15, 0.11], [1.94, baseY - 0.19, ez + dz], corbelDark);
      }
      b.box([0.28, 0.08, width + 0.06], [1.98, baseY + 0.04, ez], corbelDark);
      b.box([0.25, 0.316, width], [1.975, baseY + 0.228, ez], corbelMid);
      b.box([0.3, 0.075, width + 0.1], [1.985, baseY + 0.415, ez], corbelLight);
      b.box([0.21, 0.055, width - 0.14], [1.985, baseY + 0.445, ez], humus);
    } else {
      // Ground-seated carved limestone wall-trough flush on courtyard paving (`xMax = 1.965 < 1.97` drain)
      b.box([0.3, 0.08, width + 0.08], [1.81, cy + 0.04, ez], corbelDark);
      b.box([0.27, 0.316, width], [1.805, cy + 0.228, ez], corbelMid);
      b.box([0.31, 0.075, width + 0.1], [1.81, cy + 0.415, ez], corbelLight);
      b.box([0.21, 0.055, width - 0.14], [1.815, cy + 0.445, ez], humus);
    }

    // Arched wrought-iron Gothic trellis following the exact plinth batter `6.5 cm` proud of the stone
    const tx = (y: number) => wallXAt(y) + 0.065;
    const frameHalf = halfW - 0.14;
    const springY = 4.92;
    const archRise = 0.92;
    const yStart = troughTopY - 0.02;
    const archYAt = (dz: number) => {
      const u = Math.min(0.995, Math.abs(dz) / frameHalf);
      return springY + archRise * Math.sqrt(Math.max(0, 1 - u * u));
    };
    // Outer jambs + 8-segment Gothic arch crown
    for (const s of [-1, 1] as const) {
      b.beam(
        [tx(yStart), yStart, ez + s * frameHalf],
        [tx(springY), springY, ez + s * frameHalf],
        0.032,
        iron
      );
    }
    const archSteps = 8;
    for (let i = 0; i < archSteps; i += 1) {
      const a0 = (i / archSteps) * Math.PI;
      const a1 = ((i + 1) / archSteps) * Math.PI;
      const z0 = ez + Math.cos(a0) * frameHalf;
      const y0 = springY + Math.sin(a0) * archRise;
      const z1 = ez + Math.cos(a1) * frameHalf;
      const y1 = springY + Math.sin(a1) * archRise;
      b.beam([tx(y0), y0, z0], [tx(y1), y1, z1], 0.032, iron);
    }
    // Concentric inner wrought-iron arch + crown gilded finial
    const innerR = frameHalf * 0.64;
    const innerRise = archRise * 0.64;
    for (let i = 0; i < 6; i += 1) {
      const a0 = (i / 6) * Math.PI;
      const a1 = ((i + 1) / 6) * Math.PI;
      const z0 = ez + Math.cos(a0) * innerR;
      const y0 = springY + Math.sin(a0) * innerRise;
      const z1 = ez + Math.cos(a1) * innerR;
      const y1 = springY + Math.sin(a1) * innerRise;
      b.beam([tx(y0), y0, z0], [tx(y1), y1, z1], 0.022, iron);
    }
    b.add(
      new THREE.ConeGeometry(0.034, 0.11, 4)
        .rotateY(Math.PI / 4)
        .translate(tx(springY + archRise), springY + archRise + 0.055, ez),
      shieldGold
    );
    // Vertical iron mullions rising cleanly to the outer arch + horizontal crossbars + wall stand-off pins
    const mullionFracs = width >= 1.9 ? [-0.5, 0, 0.5] : [-0.42, 0, 0.42];
    for (const frac of mullionFracs) {
      const dz = frac * frameHalf;
      const topY = archYAt(dz) - 0.02;
      b.beam([tx(yStart), yStart, ez + dz], [tx(topY), topY, ez + dz], 0.022, iron);
    }
    for (const barY of [4.18, 4.56, 4.92, 5.34] as const) {
      const spanHalf =
        barY <= springY
          ? frameHalf
          : frameHalf * Math.sqrt(Math.max(0.04, 1 - ((barY - springY) / archRise) ** 2));
      b.beam([tx(barY), barY, ez - spanHalf], [tx(barY), barY, ez + spanHalf], 0.022, iron);
      for (const s of [-1, 1] as const) {
        const pinZ = ez + s * (spanHalf * 0.85);
        b.beam([wallXAt(barY) - 0.04, barY, pinZ], [tx(barY), barY, pinZ], 0.02, iron);
      }
    }

    // Winding dark woody climbing-rose stems ascending from trough soil along both flanks into the arch
    const stemRuns: readonly [number, number, number, number][] = [
      [-0.68, troughTopY, -0.84, 4.46],
      [-0.84, 4.46, -0.78, 5.12],
      [-0.78, 5.12, -0.32, 5.66],
      [-0.32, 5.66, 0.14, 5.76],
      [0.68, troughTopY, 0.84, 4.52],
      [0.84, 4.52, 0.74, 5.16],
      [0.74, 5.16, 0.28, 5.68],
      [-0.18, troughTopY, 0.06, 4.42],
      [0.06, 4.42, -0.22, 5.06],
    ];
    for (const [f0, y0, f1, y1] of stemRuns) {
      b.beam(
        [tx(y0) + 0.024, y0, ez + f0 * frameHalf],
        [tx(y1) + 0.024, y1, ez + f1 * frameHalf],
        0.026,
        oakDark
      );
    }

    // Basal evergreen/rose foliage cushions filling the limestone trough
    const baseCount = width >= 1.9 ? 7 : 5;
    for (let i = 0; i < baseCount; i += 1) {
      const dz = (i / (baseCount - 1) - 0.5) * (width - 0.34);
      const bx = corbelled ? 2.02 : 1.87;
      b.add(
        new THREE.DodecahedronGeometry(i % 2 === 0 ? 0.175 : 0.155, 0)
          .scale(0.84, 0.82, 1.18)
          .rotateY(i * 0.75 + ez)
          .translate(bx + (i % 2 ? 0.02 : -0.01), troughTopY + 0.1, ez + dz),
        i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : leafBright
      );
      b.add(
        new THREE.DodecahedronGeometry(0.056, 0).translate(
          bx + 0.12,
          troughTopY + 0.16,
          ez + dz + (i % 2 ? 0.04 : -0.04)
        ),
        i % 2 === 0 ? geraniumRed : geraniumIvory
      );
    }

    // Climbing faceted emerald foliage sprays & Bavarian crimson/white/blush rose blossoms along the arch
    const climbingClusters: readonly [number, number, number, string, string][] = [
      [-0.86, 4.18, 0.19, leafDark, geraniumRed],
      [-0.92, 4.54, 0.18, leafMid, geraniumIvory],
      [-0.86, 4.92, 0.2, leafDark, geraniumRed],
      [-0.72, 5.3, 0.185, leafBright, roseBlush],
      [-0.44, 5.58, 0.19, leafMid, geraniumRed],
      [-0.08, 5.74, 0.205, leafDark, geraniumIvory],
      [0.26, 5.66, 0.185, leafBright, geraniumRed],
      [0.58, 5.44, 0.19, leafMid, geraniumIvory],
      [0.82, 5.06, 0.195, leafDark, roseBlush],
      [0.9, 4.68, 0.18, leafMid, geraniumRed],
      [0.84, 4.28, 0.185, leafDark, geraniumIvory],
      [-0.24, 4.44, 0.17, leafMid, roseBlush],
      [0.2, 4.62, 0.165, leafBright, geraniumIvory],
      [-0.08, 5.04, 0.175, leafDark, geraniumRed],
      [0.32, 5.14, 0.165, leafMid, geraniumRed],
    ];
    for (let i = 0; i < climbingClusters.length; i += 1) {
      const [zFrac, cyPos, rad, fCol, rCol] = climbingClusters[i];
      if (cyPos < troughTopY + 0.18) continue;
      const czPos = ez + zFrac * frameHalf;
      const cxPos = tx(cyPos) + 0.055;
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(0.68, 0.88, 1.18)
          .rotateY(i * 0.82 + ez * 0.4)
          .translate(cxPos, cyPos, czPos),
        fCol
      );
      b.add(
        new THREE.DodecahedronGeometry(0.066, 0).translate(
          cxPos + 0.095,
          cyPos + 0.035,
          czPos + (i % 2 ? 0.045 : -0.045)
        ),
        rCol
      );
      if (i % 2 === 0) {
        b.add(
          new THREE.DodecahedronGeometry(0.052, 0).translate(
            cxPos + 0.088,
            cyPos - 0.055,
            czPos + (i % 4 === 0 ? -0.075 : 0.075)
          ),
          rCol === geraniumRed ? geraniumIvory : geraniumRed
        );
      }
    }
  };

  addCourtyardRoseEspalier(5.2, 2.2, false, bayPlinthX);
  addCourtyardRoseEspalier(0.4, 2.2, false, bayPlinthX);
  addCourtyardRoseEspalier(-4.4, 1.48, true, risalitPlinthX);

  // 21B. Four Carved Bavarian Cobalt-and-Gold Wall Escutcheon Medallions mounted on the Palas-side stone
  // buttress piers at courtyard eye level (`y = 5.05`, >= 90 mm proud of battered stone piers `x ~ 1.873`)
  for (const [mz, mw, mh] of [
    [2.8, 0.72, 0.88],
    [8.55, 0.72, 0.88],
    [-3.24, 0.54, 0.74],
    [-5.56, 0.54, 0.74],
  ] as const) {
    const my = 5.05;
    const loz = mw >= 0.7 ? 0.3 : 0.23;
    b.box([0.14, mh, mw], [1.91, my, mz], corbelMid);
    b.box([0.15, 0.14, mw * 0.72], [1.925, my - mh / 2 - 0.06, mz], corbelDark);
    b.box([0.21, 0.11, mw + 0.14], [1.935, my + mh / 2 + 0.045, mz], corbelLight);
    b.box([0.056, mh - 0.16, mw - 0.14], [1.995, my, mz], shieldBlue);
    b.box([0.064, 0.12, mw - 0.11], [2.008, my + mh / 2 - 0.14, mz], shieldGold);
    b.add(
      new THREE.BoxGeometry(0.056, loz, loz).rotateX(Math.PI / 4).translate(2.025, my - 0.05, mz),
      shieldGold
    );
    b.add(
      new THREE.BoxGeometry(0.056, loz * 0.48, loz * 0.48)
        .rotateX(Math.PI / 4)
        .translate(2.037, my - 0.05, mz),
      shieldBlue
    );
  }

  // 21C. Two Fluted Carved-Limestone Courtyard Pedestal Urns overflowing with faceted rosemary,
  // 5-sided lavender ConeGeometry spikes, and alpine roses flanking the inner courtyard walkway
  // (`[4.25, 3.20, -3.25]` and `[4.95, 3.20, -9.50]`, strictly west of the `x in [5.35, 9.05]` walking lane
  // and strictly clear of `CASTLE_WALLS` and `CASTLE_COURT_SETTING`)
  // ART F5: the fountain and the clipped trees stand there now.
  for (const [ux, uz] of COURT
    ? []
    : ([
        [4.25, -3.25],
        [4.95, -9.5],
      ] as const)) {
    // Stepped carved limestone pedestal plinth, fluted shaft & projecting abacus cap
    b.box([0.76, 0.12, 0.76], [ux, cy + 0.06, uz], corbelDark);
    b.box([0.64, 0.08, 0.64], [ux, cy + 0.15, uz], corbelMid);
    b.add(
      new THREE.CylinderGeometry(0.24, 0.26, 0.41, 12).translate(ux, cy + 0.38, uz),
      corbelLight
    );
    for (let f = 0; f < 8; f += 1) {
      const a = (f * Math.PI) / 4;
      b.box(
        [0.044, 0.34, 0.044],
        [ux + Math.cos(a) * 0.245, cy + 0.38, uz + Math.sin(a) * 0.245],
        corbelMid
      );
    }
    b.box([0.56, 0.055, 0.56], [ux, cy + 0.585, uz], corbelDark);
    b.box([0.66, 0.085, 0.66], [ux, cy + 0.645, uz], corbelLight);
    // Turned urn foot, fluted chalice body, moulded rim & proud humus mound
    b.add(
      new THREE.CylinderGeometry(0.16, 0.25, 0.16, 12).translate(ux, cy + 0.755, uz),
      corbelMid
    );
    b.add(
      new THREE.CylinderGeometry(0.39, 0.19, 0.38, 12).translate(ux, cy + 1.01, uz),
      corbelLight
    );
    for (let f = 0; f < 8; f += 1) {
      const a = (f * Math.PI) / 4 + Math.PI / 8;
      b.add(
        new THREE.CylinderGeometry(0.032, 0.022, 0.28, 6).translate(
          ux + Math.cos(a) * 0.295,
          cy + 1.01,
          uz + Math.sin(a) * 0.295
        ),
        corbelMid
      );
    }
    b.add(
      new THREE.CylinderGeometry(0.41, 0.38, 0.05, 12).translate(ux, cy + 1.195, uz),
      corbelDark
    );
    b.add(
      new THREE.CylinderGeometry(0.44, 0.405, 0.08, 12).translate(ux, cy + 1.245, uz),
      corbelLight
    );
    b.add(new THREE.CylinderGeometry(0.35, 0.33, 0.06, 10).translate(ux, cy + 1.295, uz), humus);
    // Overflowing faceted rosemary & alpine evergreen foliage clusters (zero smooth spheres)
    for (const [ox, oy, oz, rad, col] of [
      [0, 1.44, 0, 0.3, rosemarySage],
      [-0.22, 1.38, 0.14, 0.21, leafDark],
      [0.22, 1.39, -0.12, 0.21, leafMid],
      [-0.16, 1.4, -0.2, 0.2, rosemarySage],
      [0.18, 1.38, 0.2, 0.2, leafDark],
      [0.02, 1.56, -0.02, 0.21, leafBright],
      [-0.35, 1.28, 0.06, 0.135, leafMid],
      [0.35, 1.27, -0.05, 0.135, rosemarySage],
      [0.05, 1.27, 0.35, 0.135, leafDark],
      [-0.06, 1.28, -0.35, 0.135, leafMid],
    ] as const) {
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(1.12, 0.84, 1.12)
          .rotateY((ox + oz) * 3.1 + uz)
          .translate(ux + ox, cy + oy, uz + oz),
        col
      );
    }
    // Seven tapered 5-sided alpine lavender ConeGeometry spikes rising on slender green stems
    for (let s = 0; s < 7; s += 1) {
      const a = (s * Math.PI * 2) / 7 + 0.4;
      const dist = s === 0 ? 0.02 : 0.15 + (s % 2) * 0.06;
      const sx = ux + Math.cos(a) * dist;
      const sz = uz + Math.sin(a) * dist;
      const tipY = cy + (s === 0 ? 1.88 : 1.74 + (s % 3) * 0.045);
      b.add(
        new THREE.CylinderGeometry(0.012, 0.016, 0.22, 5).translate(sx, tipY - 0.2, sz),
        leafMid
      );
      b.add(
        new THREE.ConeGeometry(0.036, 0.27, 5).translate(sx, tipY, sz),
        s % 2 === 0 ? lavender : lavenderLight
      );
    }
    // Six faceted crimson, ivory & blush alpine rose clusters nestled around the foliage crown
    for (let r = 0; r < 6; r += 1) {
      const a = (r * Math.PI) / 3 + 0.25;
      const radOut = r % 2 === 0 ? 0.28 : 0.22;
      b.add(
        new THREE.DodecahedronGeometry(0.064, 0).translate(
          ux + Math.cos(a) * radOut,
          cy + (r % 2 === 0 ? 1.38 : 1.49),
          uz + Math.sin(a) * radOut
        ),
        r % 3 === 0 ? geraniumRed : r % 3 === 1 ? geraniumIvory : roseBlush
      );
    }
  }

  // 22. North Palas (`z = -17.00`), North Bergfried Watchtower (`z = -12.80`), and North Courtyard Terrace
  // Heritage Craft (`y = 3.20`, clearly visible in `r113-castle-north-elevation.png`):
  // 22A. 12 North Palas Alpine Geranium Window Boxes on Carved Limestone Corbels (all 4 tiers x 3 columns)
  // + 4 North Bergfried Watchtower Slim Alpine Geranium Window Boxes (lower 3 shaft lancets + top watchroom lancet).
  const addNorthWindowBox = (
    wx: number,
    sillY: number,
    wz: number,
    width: number,
    onLedge = false
  ) => {
    const corbelOffsets = width >= 1.15 ? [-0.4, 0.4] : [-0.31, 0.31];
    if (onLedge) {
      // Top watchroom sill resting on short carved plinth feet seated cleanly on the overhanging machicolation deck (`y = 25.05`)
      b.box([width + 0.14, 0.09, 0.35], [wx, sillY - 0.055, wz - 0.155], corbelLight);
      for (const dx of corbelOffsets) {
        b.box([0.15, 0.15, 0.28], [wx + dx, sillY - 0.17, wz - 0.13], corbelMid);
        b.box([0.17, 0.1, 0.3], [wx + dx, sillY - 0.285, wz - 0.145], corbelDark);
      }
      b.box([width, 0.26, 0.25], [wx, sillY + 0.115, wz - 0.18], oak);
      b.box([width + 0.04, 0.06, 0.274], [wx, sillY + 0.01, wz - 0.184], oakDark);
      b.box([width + 0.065, 0.044, 0.29], [wx, sillY + 0.256, wz - 0.185], iron);
      for (const dx of corbelOffsets) {
        b.box([0.046, 0.2, 0.026], [wx + dx, sillY + 0.14, wz - 0.315], iron);
      }
      b.box([width - 0.08, 0.056, 0.2], [wx, sillY + 0.278, wz - 0.185], humus);
    } else {
      // Moulded limestone sill ledge (1 cm below GLB outer reveal bottom to prevent z-fighting)
      b.box([width + 0.14, 0.09, 0.4], [wx, sillY - 0.055, wz - 0.18], corbelLight);
      for (const dx of corbelOffsets) {
        b.box([0.15, 0.15, 0.32], [wx + dx, sillY - 0.17, wz - 0.145], corbelMid);
        b.box([0.115, 0.17, 0.2], [wx + dx, sillY - 0.32, wz - 0.09], corbelDark);
      }
      // Oak trough seated 5 mm into sill, dark-oak base trim, forged-iron top rim & front clasp straps
      b.box([width, 0.27, 0.29], [wx, sillY + 0.12, wz - 0.205], oak);
      b.box([width + 0.04, 0.064, 0.314], [wx, sillY + 0.012, wz - 0.209], oakDark);
      b.box([width + 0.065, 0.046, 0.33], [wx, sillY + 0.268, wz - 0.21], iron);
      for (const dx of corbelOffsets) {
        b.box([0.048, 0.21, 0.028], [wx + dx, sillY + 0.145, wz - 0.36], iron);
      }
      // Proud dark humus soil bed
      b.box([width - 0.08, 0.056, 0.24], [wx, sillY + 0.289, wz - 0.21], humus);
    }
    const zFoliage = onLedge ? wz - 0.205 : wz - 0.24;
    const zBloom = onLedge ? wz - 0.265 : wz - 0.31;
    const zSpill = onLedge ? wz - 0.305 : wz - 0.36;
    const clusters = width >= 1.15 ? 5 : 4;
    const span = width - 0.3;
    for (let i = 0; i < clusters; i += 1) {
      const t = i / (clusters - 1) - 0.5;
      const dx = t * span;
      const rad = i % 2 === 0 ? 0.16 : 0.14;
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(1.14, 0.84, 0.92)
          .rotateY(i * 0.71 + sillY * 0.25)
          .translate(wx + dx, sillY + 0.37, zFoliage - (i % 2 ? 0.02 : -0.015)),
        i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : leafBright
      );
      b.add(
        new THREE.DodecahedronGeometry(0.062, 0).translate(
          wx + dx + (i % 2 ? 0.025 : -0.025),
          sillY + 0.47,
          zBloom
        ),
        i % 2 === 0 ? geraniumRed : geraniumIvory
      );
      b.add(
        new THREE.DodecahedronGeometry(0.048, 0).translate(
          wx + dx + (i % 2 ? -0.045 : 0.045),
          sillY + 0.385,
          zSpill
        ),
        i % 2 === 0 ? geraniumIvory : geraniumRed
      );
      if (i === 1 || i === clusters - 2) {
        b.add(
          new THREE.ConeGeometry(0.028, 0.18, 5).translate(wx + dx * 0.9, sillY + 0.52, zFoliage),
          i === 1 ? lavender : lavenderLight
        );
      }
    }
    const spillOffsets = width >= 1.15 ? [-0.38, 0, 0.38] : [-0.26, 0.26];
    for (const dx of spillOffsets) {
      b.add(
        new THREE.DodecahedronGeometry(0.1, 0)
          .scale(1.12, 0.82, 0.84)
          .rotateY(dx * 1.4 + sillY)
          .translate(wx + dx, sillY + 0.305, zSpill),
        leafMid
      );
    }
  };

  // All 12 North Palas lancet windows (4 tiers x 3 columns, wall `z = -17.00`)
  for (const sillY of [7.05, 11.75, 16.45, 21.15] as const) {
    for (const wx of [-8.8, -5.0, -1.2] as const) {
      addNorthWindowBox(wx, sillY, -17.0, 1.24);
    }
  }
  // 4 North Bergfried Watchtower lancet windows (3 lower shaft windows on `z = -12.80` + top watchroom on `z = -13.00`)
  for (const sillY of [8.275, 14.275, 19.775] as const) {
    addNorthWindowBox(12.65, sillY, -12.8, 1.04);
  }
  addNorthWindowBox(12.65, 25.375, -13.0, 1.04, true);

  // 22B. Three Carved Bavarian Cobalt-and-Gold Heraldic Shield Medallions mounted across the overhanging
  // North Bergfried Watchtower machicolation frieze (`z = -13.35`, `y in [23.55, 25.05]`, aligned over corbels 1, 3, 5)
  for (const sx of [10.95, 12.65, 14.35] as const) {
    const my = 24.28;
    const mz = -13.35;
    b.box([0.82, 0.96, 0.12], [sx, my, mz - 0.04], corbelMid);
    b.box([0.96, 0.11, 0.18], [sx, my + 0.52, mz - 0.06], corbelLight);
    b.box([0.66, 0.1, 0.16], [sx, my - 0.52, mz - 0.05], corbelDark);
    b.box([0.64, 0.78, 0.06], [sx, my, mz - 0.125], shieldBlue);
    b.box([0.66, 0.14, 0.068], [sx, my + 0.335, mz - 0.135], shieldGold);
    if (sx === 12.65) {
      b.box([0.12, 0.5, 0.046], [sx, my - 0.04, mz - 0.17], shieldGold);
      b.box([0.42, 0.12, 0.046], [sx, my + 0.01, mz - 0.17], shieldGold);
    } else {
      b.add(
        new THREE.BoxGeometry(0.32, 0.32, 0.046)
          .rotateZ(Math.PI / 4)
          .translate(sx, my - 0.04, mz - 0.17),
        shieldGold
      );
      b.add(
        new THREE.BoxGeometry(0.16, 0.16, 0.046)
          .rotateZ(Math.PI / 4)
          .translate(sx, my - 0.04, mz - 0.182),
        shieldBlue
      );
    }
  }

  // 22C. Four Symmetrical Tall Royal Bavarian Cobalt-and-Gold Swallowtail Banners hung from dark-iron
  // spear crossbars across all four upper North Palas ashlar buttress pilasters (`z = -17.45`, cloth >= 90 mm
  // proud of stone with >= 4 mm staggers between all cobalt/gold/iron planes)
  for (const bx of [1.18, -3.1, -6.9, -11.22] as const) {
    const wz = -17.45;
    const rodY = 20.1;
    const rodLen = 1.04;
    const clothW = 0.78;
    const halfCloth = clothW / 2;
    const tabW = 0.32;
    const tabOff = 0.23;
    b.box([rodLen, 0.06, 0.06], [bx, rodY, wz - 0.135], iron);
    for (const s of [-1, 1] as const) {
      b.box([0.066, 0.12, 0.17], [bx + s * 0.36, rodY + 0.01, wz - 0.055], iron);
      b.add(
        new THREE.ConeGeometry(0.052, 0.18, 6)
          .rotateZ((s * -Math.PI) / 2)
          .translate(bx + s * (rodLen / 2 + 0.085), rodY, wz - 0.135),
        shieldGold
      );
    }
    b.box([clothW + 0.06, 0.09, 0.06], [bx, rodY - 0.075, wz - 0.116], shieldGold);
    if (CUT_TAILS)
      swallowTail(b, {
        alongX: true,
        at: bx,
        plane: wz - 0.11,
        gilt: wz - 0.115,
        top: rodY - 0.05,
        notch: rodY - 1.91,
        foot: rodY - 2.42,
        half: halfCloth,
        blue: shieldBlue,
        gold: shieldGold,
      });
    else {
      b.box([clothW, 1.88, 0.04], [bx, rodY - 0.99, wz - 0.11], shieldBlue);
      for (const s of [-1, 1] as const) {
        b.box(
          [0.06, 1.76, 0.058],
          [bx + s * (halfCloth - 0.02), rodY - 1.0, wz - 0.115],
          shieldGold
        );
        b.box([tabW, 0.42, 0.04], [bx + s * tabOff, rodY - 2.13, wz - 0.11], shieldBlue);
        b.box([tabW + 0.032, 0.072, 0.058], [bx + s * tabOff, rodY - 2.35, wz - 0.115], shieldGold);
      }
    }
    b.add(
      new THREE.BoxGeometry(0.36, 0.36, 0.056)
        .rotateZ(Math.PI / 4)
        .translate(bx, rodY - 1.0, wz - 0.132),
      shieldGold
    );
    b.add(
      new THREE.BoxGeometry(0.18, 0.18, 0.056)
        .rotateZ(Math.PI / 4)
        .translate(bx, rodY - 1.0, wz - 0.144),
      shieldBlue
    );
  }

  // 22D. Six Forged Dark-Iron Dusk Wall Coach Lanterns mounted on scrolled brackets along the four North Palas
  // lower/mid buttress piers (`z = -17.45`) and flanking the north Bergfried watchtower base (`z = -12.80`),
  // paired with merged warm dusk globes in `CASTLE_HERITAGE_LENS_GEOMETRY`
  for (const [lx, ly, wz] of NORTH_ELEVATION_LANTERNS) {
    b.box([0.14, 0.46, 0.055], [lx, ly + 0.16, wz - 0.015], iron);
    b.add(new THREE.ConeGeometry(0.048, 0.14, 4).translate(lx, ly + 0.46, wz - 0.025), iron);
    b.add(
      new THREE.ConeGeometry(0.048, 0.14, 4).rotateX(Math.PI).translate(lx, ly - 0.14, wz - 0.025),
      iron
    );
    b.add(new THREE.DodecahedronGeometry(0.032, 0).translate(lx, ly + 0.3, wz - 0.052), shieldGold);
    b.add(
      new THREE.DodecahedronGeometry(0.032, 0).translate(lx, ly + 0.02, wz - 0.052),
      shieldGold
    );
    b.box([0.052, 0.052, 0.36], [lx, ly + 0.3, wz - 0.18], iron);
    b.beam([lx, ly + 0.45, wz - 0.02], [lx, ly + 0.41, wz - 0.21], 0.03, iron);
    b.beam([lx, ly + 0.41, wz - 0.21], [lx, ly + 0.31, wz - 0.35], 0.028, iron);
    b.beam([lx, ly - 0.04, wz - 0.02], [lx, ly + 0.13, wz - 0.19], 0.032, iron);
    b.beam([lx, ly + 0.13, wz - 0.19], [lx, ly + 0.29, wz - 0.32], 0.03, iron);
    b.add(new THREE.ConeGeometry(0.22, 0.18, 6).translate(lx, ly + 0.23, wz - 0.35), iron);
    b.add(new THREE.DodecahedronGeometry(0.042, 0).translate(lx, ly + 0.35, wz - 0.35), shieldGold);
    for (const sx of [-0.125, 0.125] as const) {
      for (const sz of [-0.125, 0.125] as const) {
        b.box([0.018, 0.3, 0.018], [lx + sx, ly + 0.02, wz - 0.35 + sz], iron);
      }
    }
    b.add(
      new THREE.CylinderGeometry(0.11, 0.045, 0.11, 6).translate(lx, ly - 0.18, wz - 0.35),
      iron
    );
  }

  // 22E. North Courtyard Terrace Craft (between the Bergfried Watchtower and North Palas, seated flush on
  // `y = CASTLE_COURT_HEIGHT = 3.20` terrace paving and strictly clear of all `CASTLE_WALLS`):
  // 22E.1. Two Carved Limestone Pedestal Alpine Urns flanking the north terrace promenade (`[4.95, 3.20, -14.95]` & `[9.65, 3.20, -14.95]`)
  for (const [ux, uz] of [
    [4.95, -14.95],
    [9.65, -14.95],
  ] as const) {
    // ART F5: the hedge behind the arcade's door stands there.
    if (COURT && ux < 5) continue;
    b.box([0.76, 0.12, 0.76], [ux, cy + 0.06, uz], corbelDark);
    b.box([0.64, 0.08, 0.64], [ux, cy + 0.15, uz], corbelMid);
    b.add(
      new THREE.CylinderGeometry(0.24, 0.26, 0.41, 12).translate(ux, cy + 0.38, uz),
      corbelLight
    );
    for (let f = 0; f < 8; f += 1) {
      const a = (f * Math.PI) / 4;
      b.box(
        [0.044, 0.34, 0.044],
        [ux + Math.cos(a) * 0.245, cy + 0.38, uz + Math.sin(a) * 0.245],
        corbelMid
      );
    }
    b.box([0.56, 0.055, 0.56], [ux, cy + 0.585, uz], corbelDark);
    b.box([0.66, 0.085, 0.66], [ux, cy + 0.645, uz], corbelLight);
    b.add(
      new THREE.CylinderGeometry(0.16, 0.25, 0.16, 12).translate(ux, cy + 0.755, uz),
      corbelMid
    );
    b.add(
      new THREE.CylinderGeometry(0.39, 0.19, 0.38, 12).translate(ux, cy + 1.01, uz),
      corbelLight
    );
    for (let f = 0; f < 8; f += 1) {
      const a = (f * Math.PI) / 4 + Math.PI / 8;
      b.add(
        new THREE.CylinderGeometry(0.032, 0.022, 0.28, 6).translate(
          ux + Math.cos(a) * 0.295,
          cy + 1.01,
          uz + Math.sin(a) * 0.295
        ),
        corbelMid
      );
    }
    b.add(
      new THREE.CylinderGeometry(0.41, 0.38, 0.05, 12).translate(ux, cy + 1.195, uz),
      corbelDark
    );
    b.add(
      new THREE.CylinderGeometry(0.44, 0.405, 0.08, 12).translate(ux, cy + 1.245, uz),
      corbelLight
    );
    b.add(new THREE.CylinderGeometry(0.35, 0.33, 0.06, 10).translate(ux, cy + 1.295, uz), humus);
    for (const [ox, oy, oz, rad, col] of [
      [0, 1.44, 0, 0.3, rosemarySage],
      [-0.22, 1.38, 0.14, 0.21, leafDark],
      [0.22, 1.39, -0.12, 0.21, leafMid],
      [-0.16, 1.4, -0.2, 0.2, rosemarySage],
      [0.18, 1.38, 0.2, 0.2, leafDark],
      [0.02, 1.56, -0.02, 0.21, leafBright],
      [-0.35, 1.28, 0.06, 0.135, leafMid],
      [0.35, 1.27, -0.05, 0.135, rosemarySage],
      [0.05, 1.27, 0.35, 0.135, leafDark],
      [-0.06, 1.28, -0.35, 0.135, leafMid],
    ] as const) {
      b.add(
        new THREE.DodecahedronGeometry(rad, 0)
          .scale(1.12, 0.84, 1.12)
          .rotateY((ox + oz) * 3.1 + ux)
          .translate(ux + ox, cy + oy, uz + oz),
        col
      );
    }
    for (let s = 0; s < 7; s += 1) {
      const a = (s * Math.PI * 2) / 7 + 0.4;
      const dist = s === 0 ? 0.02 : 0.15 + (s % 2) * 0.06;
      const sx = ux + Math.cos(a) * dist;
      const sz = uz + Math.sin(a) * dist;
      const tipY = cy + (s === 0 ? 1.88 : 1.74 + (s % 3) * 0.045);
      b.add(
        new THREE.CylinderGeometry(0.012, 0.016, 0.22, 5).translate(sx, tipY - 0.2, sz),
        leafMid
      );
      b.add(
        new THREE.ConeGeometry(0.036, 0.27, 5).translate(sx, tipY, sz),
        s % 2 === 0 ? lavender : lavenderLight
      );
    }
    for (let r = 0; r < 6; r += 1) {
      const a = (r * Math.PI) / 3 + 0.25;
      const radOut = r % 2 === 0 ? 0.28 : 0.22;
      b.add(
        new THREE.DodecahedronGeometry(0.064, 0).translate(
          ux + Math.cos(a) * radOut,
          cy + (r % 2 === 0 ? 1.38 : 1.49),
          uz + Math.sin(a) * radOut
        ),
        r % 3 === 0 ? geraniumRed : r % 3 === 1 ? geraniumIvory : roseBlush
      );
    }
  }

  // 22E.2. Slatted Oak & Forged-Iron Royal Viewpoint Bench (`[7.30, 3.20, -13.10]`, facing north `-Z` across the valley)
  {
    // ART F5: moved out of the arcade's way through.
    const bx = COURT ? 8.6 : 7.3;
    const bz = -13.1;
    const rake = Math.atan2(0.095, 0.52);
    for (const dx of [-0.96, 0, 0.96] as const) {
      // Carved limestone foot plinths seated flush on `y = 3.20` paving
      b.box([0.16, 0.055, 0.56], [bx + dx, cy + 0.0275, bz], corbelDark);
      b.box([0.125, 0.05, 0.5], [bx + dx, cy + 0.075, bz], corbelMid);
      // Forged-iron frame standards & raked backrest stanchions
      b.box([0.052, 0.39, 0.052], [bx + dx, cy + 0.29, bz - 0.2], iron);
      b.box([0.052, 0.39, 0.052], [bx + dx, cy + 0.29, bz + 0.2], iron);
      b.box([0.048, 0.048, 0.44], [bx + dx, cy + 0.46, bz], iron);
      b.box([0.04, 0.04, 0.38], [bx + dx, cy + 0.2, bz], iron);
      b.beam([bx + dx, cy + 0.46, bz + 0.2], [bx + dx, cy + 0.98, bz + 0.295], 0.046, iron);
      if (dx !== 0) {
        b.box([0.048, 0.24, 0.048], [bx + dx, cy + 0.6, bz - 0.2], iron);
        b.box([0.058, 0.044, 0.46], [bx + dx, cy + 0.72, bz + 0.02], iron);
        b.beam([bx + dx, cy + 0.56, bz - 0.19], [bx + dx, cy + 0.7, bz - 0.02], 0.028, iron);
        b.add(
          new THREE.DodecahedronGeometry(0.036, 0).translate(bx + dx, cy + 0.72, bz - 0.22),
          shieldGold
        );
        b.add(
          new THREE.DodecahedronGeometry(0.04, 0).translate(bx + dx, cy + 1.01, bz + 0.3),
          shieldGold
        );
      }
    }
    b.box([1.88, 0.038, 0.038], [bx, cy + 0.2, bz], iron);
    // Four warm Bavarian slatted oak seat planks stopping 6 mm inside the outer iron standards
    for (const dz of [-0.155, -0.052, 0.052, 0.155] as const) {
      b.box([1.856, 0.048, 0.084], [bx, cy + 0.502, bz + dz], oak);
    }
    // Three raked oak backrest boards + dark-oak top crest rail & centered Bavarian heraldic medallion
    for (const [sy, szOff, col] of [
      [0.63, 0.195, oak],
      [0.76, 0.219, oak],
      [0.9, 0.244, oakDark],
    ] as const) {
      b.add(
        new THREE.BoxGeometry(1.856, 0.105, 0.04).rotateX(rake).translate(bx, cy + sy, bz + szOff),
        col
      );
    }
    b.add(
      new THREE.BoxGeometry(0.32, 0.2, 0.028).rotateX(rake).translate(bx, cy + 0.9, bz + 0.224),
      shieldGold
    );
    b.add(
      new THREE.BoxGeometry(0.24, 0.14, 0.024).rotateX(rake).translate(bx, cy + 0.9, bz + 0.214),
      shieldBlue
    );
    b.add(
      new THREE.BoxGeometry(0.09, 0.09, 0.024)
        .rotateZ(Math.PI / 4)
        .rotateX(rake)
        .translate(bx, cy + 0.9, bz + 0.204),
      shieldGold
    );
  }

  // 22E.3. Two Low Dry-Stone Alpine Geranium & Lavender Parapet Troughs hugging the north terrace edge
  // (`[7.30, 3.20, -15.46]` between the urns & `[12.65, 3.20, -15.46]` across the sunlit Watchtower forecourt)
  const dryTones = ['#d8dfe3', '#c6cfd4', '#b8c3c9'] as const;
  const copingStone = '#e2e8ec';
  for (let tIdx = 0; tIdx < 2; tIdx += 1) {
    const cx = tIdx === 0 ? 7.3 : 12.65;
    const cz = -15.46;
    const width = tIdx === 0 ? 2.7 : 2.6;
    const depth = 0.66;
    // Grounded plinth & recessed dark mortar core
    b.box([width + 0.06, 0.08, depth + 0.06], [cx, cy + 0.04, cz], corbelDark);
    b.box([width - 0.12, 0.29, depth - 0.12], [cx, cy + 0.22, cz], corbelDark);
    // Two staggered dry-stone block courses along north/south faces + inset end courses
    const cols = 6;
    const blockW = width / cols;
    for (const side of [-1, 1] as const) {
      const bzFace = cz + side * (depth / 2 - 0.07);
      for (let i = 0; i < cols; i += 1) {
        const bxStone = cx - width / 2 + (i + 0.5) * blockW;
        b.box(
          [blockW - 0.02, 0.135, 0.14],
          [bxStone, cy + 0.1525, bzFace],
          dryTones[(i + tIdx + (side > 0 ? 1 : 0)) % dryTones.length]
        );
        b.box(
          [blockW - 0.02, 0.138, 0.14],
          [bxStone, cy + 0.297, bzFace],
          dryTones[(i + tIdx + (side > 0 ? 2 : 1)) % dryTones.length]
        );
      }
      const exStone = cx + side * (width / 2 - 0.08);
      b.box(
        [0.12, 0.135, depth - 0.3],
        [exStone, cy + 0.1525, cz],
        dryTones[(tIdx + (side > 0 ? 1 : 0)) % dryTones.length]
      );
      b.box(
        [0.12, 0.138, depth - 0.3],
        [exStone, cy + 0.297, cz],
        dryTones[(tIdx + (side > 0 ? 2 : 1)) % dryTones.length]
      );
      // Overhanging coping stone strips
      b.box([width + 0.08, 0.056, 0.175], [cx, cy + 0.402, bzFace], copingStone);
      b.box(
        [0.175, 0.056, depth - 0.315],
        [cx + side * (width / 2 - 0.07), cy + 0.402, cz],
        copingStone
      );
    }
    // Proud dark humus soil bed
    b.box([width - 0.3, 0.09, depth - 0.3], [cx, cy + 0.39, cz], humus);
    // Low-profile faceted evergreen/rosemary cushions, 5-sided lavender spikes & crimson/ivory geraniums
    const tuftCount = 7;
    for (let i = 0; i < tuftCount; i += 1) {
      const px = cx - width / 2 + 0.32 + (i / (tuftCount - 1)) * (width - 0.64);
      const pz = cz + (i % 2 === 0 ? -0.07 : 0.07);
      b.add(
        new THREE.DodecahedronGeometry(i % 2 === 0 ? 0.2 : 0.175, 0)
          .scale(1.18, 0.78, 1.04)
          .rotateY(i * 0.85 + tIdx)
          .translate(px, cy + 0.51, pz),
        i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : rosemarySage
      );
      b.add(
        new THREE.DodecahedronGeometry(0.12, 0)
          .scale(1.12, 0.8, 1.06)
          .rotateY(i * 1.25)
          .translate(px + (i % 2 ? -0.06 : 0.06), cy + 0.6, pz + (i % 2 ? 0.04 : -0.04)),
        i % 2 === 0 ? leafBright : leafMid
      );
      // 5-sided alpine lavender spikes
      for (const s of [-1, 1] as const) {
        if (i % 2 === 1 && s > 0) continue;
        const sx = px + s * 0.1;
        const sz = pz + (s > 0 ? 0.07 : -0.07);
        b.add(
          new THREE.CylinderGeometry(0.012, 0.016, 0.16, 5).translate(sx, cy + 0.58, sz),
          leafMid
        );
        b.add(
          new THREE.ConeGeometry(0.036, 0.24, 5).translate(sx, cy + 0.73, sz),
          (i + (s > 0 ? 1 : 0)) % 2 === 0 ? lavender : lavenderLight
        );
      }
      // Crisp crimson & ivory alpine geranium blossoms along the north-facing edge & crown
      b.add(
        new THREE.DodecahedronGeometry(0.06, 0).translate(
          px + (i % 2 ? 0.07 : -0.07),
          cy + 0.54,
          cz - 0.19
        ),
        (i + tIdx) % 2 === 0 ? geraniumRed : geraniumIvory
      );
      b.add(
        new THREE.DodecahedronGeometry(0.052, 0).translate(
          px - (i % 2 ? 0.06 : -0.06),
          cy + 0.62,
          pz - 0.11
        ),
        (i + tIdx) % 2 === 0 ? geraniumIvory : roseBlush
      );
    }
  }

  if (COURT) {
    addBelvedere(b);
    const fine = new PlotGeometry();
    addCourtyard(b, fine);
    castleCourtDetail = fine.finish();
  }
  if (artOn('F12')) castleClothGeometry = takeCloth(b, shieldBlue, shieldGold);
  const finished = b.finish();
  finished.name = 'castle-heritage-craft';
  return finished;
})();

const CASTLE_HERITAGE_LENS_GEOMETRY = (() => {
  const parts: THREE.BufferGeometry[] = [];
  for (const [wx, ly, lz] of [
    [1.85, 12.92, 2.8],
    [1.85, 8.65, 2.8],
    [1.85, 12.92, -3.16],
    [1.85, 12.92, -5.62],
  ] as const) {
    const lens = new THREE.CylinderGeometry(0.115, 0.09, 0.28, 6).translate(
      wx + 0.35,
      ly + 0.02,
      lz
    );
    parts.push(lens.index ? lens.toNonIndexed() : lens);
  }
  for (const [wx, ly, lz] of WEST_PALAS_LANTERNS) {
    const lens = new THREE.CylinderGeometry(0.115, 0.09, 0.28, 6).translate(
      wx - 0.35,
      ly + 0.02,
      lz
    );
    parts.push(lens.index ? lens.toNonIndexed() : lens);
  }
  for (const [wx, ly, lz] of EAST_WING_LANTERNS) {
    const lens = new THREE.CylinderGeometry(0.115, 0.09, 0.28, 6).translate(
      wx + 0.35,
      ly + 0.02,
      lz
    );
    parts.push(lens.index ? lens.toNonIndexed() : lens);
  }
  for (const [lx, ly, wz] of NORTH_ELEVATION_LANTERNS) {
    const lens = new THREE.CylinderGeometry(0.115, 0.09, 0.28, 6).translate(
      lx,
      ly + 0.02,
      wz - 0.35
    );
    parts.push(lens.index ? lens.toNonIndexed() : lens);
  }
  if (COURT) for (const lens of arcadeLenses()) parts.push(lens.index ? lens.toNonIndexed() : lens);
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Castle heritage lens geometry must merge cleanly');
  merged.name = 'castle-heritage-lenses';
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
})();

const CASTLE_HERITAGE_CRAFT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.66,
    metalness: 0,
    envMapIntensity: 1.05,
  }),
  'masonry',
  { lichen: 0.08, weatherWet: true }
);

// Two low dry-stone alpine perennial & lavender border beds hugging the foreground green turf edge
// along the base of the white limestone parapet wall (conformed vertex-by-vertex to the foothill slope
// with deeply buried retaining courses so zero corners float; sibling to `createCastleSetting`).
const CASTLE_PARAPET_TURF_BEDS = [
  { x: -6.42, z: 16.66, width: 1.92, depth: 1.02 },
  { x: -3.66, z: 16.66, width: 1.92, depth: 1.02 },
] as const;

function createCastleHeritageBorders(
  position: [number, number, number],
  rotation: [number, number, number],
  scale: number,
  segments: number
): THREE.BufferGeometry {
  const transform = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(scale, scale, scale)
  );
  const inverse = transform.clone().invert();
  const sample = new THREE.Vector3();
  const ground = (x: number, z: number) => {
    sample.set(x, -CASTLE_ROCK_SINK, z).applyMatrix4(transform);
    sample.y = sampleSceneryGroundHeight(sample.x, sample.z, segments);
    return sample.applyMatrix4(inverse).y + CASTLE_ROCK_SINK;
  };
  const b = new PlotGeometry();
  const conform = (g: THREE.BufferGeometry, colour: string) => {
    const points = g.getAttribute('position');
    for (let i = 0; i < points.count; i += 1) {
      points.setY(i, points.getY(i) + ground(points.getX(i), points.getZ(i)));
    }
    g.computeVertexNormals();
    b.add(g, colour);
  };

  const stoneTones = ['#d8dfe3', '#c6cfd4', '#b8c3c9'] as const;
  const copingStone = '#e2e8ec';
  const humus = '#473526';
  const leafDark = '#2d5732';
  const leafMid = '#437345';
  const leafBright = '#5e7d54';
  const lavenderDark = '#7d67ab';
  const lavenderLight = '#a48fd1';
  const bloomRed = '#b83232';
  const bloomIvory = '#ebe5d2';

  for (let bedIdx = 0; bedIdx < CASTLE_PARAPET_TURF_BEDS.length; bedIdx += 1) {
    const { x, z, width, depth } = CASTLE_PARAPET_TURF_BEDS[bedIdx];
    // Raised dark humus soil bed with buried skirt (-0.18..+0.19 above local turf, clear of stone walls)
    conform(
      new THREE.BoxGeometry(width - 0.32, 0.37, depth - 0.32, 6, 1, 3).translate(x, 0.005, z),
      humus
    );
    // Low dry-stone retaining border courses sunk 0.33 m into the terrain slope so zero corners float
    const cols = 5;
    const blockW = width / cols;
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < cols; i += 1) {
        const bx = x - width / 2 + (i + 0.5) * blockW;
        const bz = z + side * (depth / 2 - 0.075);
        const hVar = (i + bedIdx) % 2 === 0 ? 0.56 : 0.57;
        conform(
          new THREE.BoxGeometry(blockW - 0.02, hVar, 0.14).translate(bx, hVar / 2 - 0.33, bz),
          stoneTones[(i + bedIdx + (side > 0 ? 1 : 0)) % stoneTones.length]
        );
        // Slightly overhanging dry-stone coping cap
        conform(
          new THREE.BoxGeometry(blockW - 0.026, 0.055, 0.175).translate(bx, 0.245, bz),
          copingStone
        );
      }
      // East/west dry-stone end walls fitted strictly between the north/south walls with clean mortar joints
      const ex = x + side * (width / 2 - 0.075);
      for (let j = 0; j < 2; j += 1) {
        const ez = z + (j === 0 ? -0.175 : 0.175);
        conform(
          new THREE.BoxGeometry(0.14, 0.565, 0.32).translate(ex, -0.0475, ez),
          stoneTones[(j + bedIdx) % stoneTones.length]
        );
        conform(new THREE.BoxGeometry(0.175, 0.055, 0.32).translate(ex, 0.245, ez), copingStone);
      }
    }
    // Low-profile faceted evergreen alpine cushions, lavender spikes & crimson/ivory alpine blossoms
    // (kept below parapet medallion height so the Bavarian lozenge reliefs remain completely unobstructed)
    for (let i = 0; i < 5; i += 1) {
      const px = x - width / 2 + 0.28 + (i / 4) * (width - 0.56);
      const pz = z + (i % 2 === 0 ? -0.1 : 0.12);
      const gy = ground(px, pz);
      b.add(
        new THREE.DodecahedronGeometry(i % 2 === 0 ? 0.21 : 0.185, 0)
          .scale(1.18, 0.74, 1.08)
          .rotateY(i * 0.85 + bedIdx)
          .translate(px, gy + 0.29, pz),
        i % 3 === 0 ? leafDark : i % 3 === 1 ? leafMid : leafBright
      );
      // Secondary sunlit crown shoot
      b.add(
        new THREE.DodecahedronGeometry(0.125, 0)
          .scale(1.12, 0.76, 1.06)
          .rotateY(i * 1.3)
          .translate(px + (i % 2 ? -0.07 : 0.07), gy + 0.37, pz + (i % 2 ? 0.05 : -0.05)),
        i % 2 === 0 ? leafBright : leafMid
      );
      // Slender purple alpine lavender spires on green stems
      for (const s of [-1, 1] as const) {
        if (i % 2 === 1 && s > 0) continue;
        const sx = px + s * 0.11;
        const sz = pz + (s > 0 ? -0.08 : 0.09);
        const sgy = ground(sx, sz);
        b.add(
          new THREE.CylinderGeometry(0.012, 0.016, 0.15, 5).translate(sx, sgy + 0.36, sz),
          leafMid
        );
        b.add(
          new THREE.ConeGeometry(0.036, 0.25, 5).translate(sx, sgy + 0.51, sz),
          (i + (s > 0 ? 1 : 0)) % 2 === 0 ? lavenderDark : lavenderLight
        );
      }
      // Crisp crimson & ivory alpine blossoms tucked along the foreground edge
      const fx = px + (i % 2 ? 0.08 : -0.08);
      const fz = z + 0.26;
      const fgy = ground(fx, fz);
      b.add(
        new THREE.DodecahedronGeometry(0.058, 0).translate(fx, fgy + 0.31, fz),
        (i + bedIdx) % 2 === 0 ? bloomRed : bloomIvory
      );
      b.add(
        new THREE.DodecahedronGeometry(0.048, 0).translate(
          px - (i % 2 ? 0.06 : -0.06),
          gy + 0.39,
          pz + 0.14
        ),
        (i + bedIdx) % 2 === 0 ? bloomIvory : bloomRed
      );
    }
  }

  const finished = b.finish();
  finished.name = 'castle-heritage-turf-borders';
  return finished;
}

function CastleHeritageBorders({ position, rotation, scale }: Required<FairytaleCastleProps>) {
  const quality = useGraphicsStore((s) => s.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const geometry = useMemo(
    () => createCastleHeritageBorders(position, rotation, scale, segments),
    [position, rotation, scale, segments]
  );
  React.useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      name="castle-heritage-turf-borders"
      geometry={geometry}
      material={CASTLE_HERITAGE_CRAFT_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
  );
}

export const FairytaleCastle: React.FC<FairytaleCastleProps> = React.memo(
  ({ position = [0, 0, 0], scale = 1, rotation = [0, 0, 0] }: FairytaleCastleProps) => (
    <group name="heritage-castle" position={position} scale={scale} rotation={rotation}>
      <mesh
        name="castle-plinth"
        geometry={PLINTH_GEOMETRY}
        material={CASTLE_FOOTING_MATERIAL}
        receiveShadow
        dispose={null}
      />
      <GeneratedBody asset="castle" sink={CASTLE_ROCK_SINK} fallback={<PalaceFallback />} />
      {artOn('endView') && <CastleLowSun />}
      <CastleSetting position={position} rotation={rotation} scale={scale} />
      <mesh
        name="castle-rainwater-hardware"
        position={[0, -CASTLE_ROCK_SINK, 0]}
        geometry={CASTLE_DRAINAGE_GEOMETRY}
        material={CASTLE_DRAINAGE_MATERIAL}
        receiveShadow
        dispose={null}
      />
      <group name="castle-heritage-craft-group" position={[0, -CASTLE_ROCK_SINK, 0]}>
        <mesh
          name="castle-heritage-craft"
          geometry={CASTLE_HERITAGE_CRAFT_GEOMETRY}
          material={CASTLE_HERITAGE_CRAFT_MATERIAL}
          castShadow
          receiveShadow
          dispose={null}
        />
        {castleClothGeometry && (
          <mesh
            name="castle-banners-and-shields"
            geometry={castleClothGeometry}
            material={CASTLE_CLOTH_MATERIAL}
            castShadow
            receiveShadow
            dispose={null}
          />
        )}
        {castleCourtDetail && (
          <NearDetail
            name="castle-court-detail"
            geometry={castleCourtDetail}
            material={CASTLE_HERITAGE_CRAFT_MATERIAL}
            within={70}
          />
        )}
        {COURT && <CastleFountainWater />}
        <CastleHeritageBorders position={position} rotation={rotation} scale={scale} />
        {artOn('E6') && <ClothFlags spec={CASTLE_PENNANTS} />}
        <mesh
          name="castle-heritage-lenses"
          geometry={CASTLE_HERITAGE_LENS_GEOMETRY}
          material={EXTERIOR_LAMP_LENS_MATERIAL}
          userData={{ noStaticBatch: true }}
          dispose={null}
        />
        {[
          [4.65, 6.79, 15.92],
          [9.75, 6.79, 15.92],
          [-13.95, 6.79, 15.66],
          [-5.05, 6.79, 15.66],
          [7.2, 6.97, 14.23],
        ].map(([lx, ly, lz]) => (
          <mesh
            key={`gate-lantern-${lx}-${lz}`}
            position={[lx, ly, lz]}
            material={EXTERIOR_LAMP_LENS_MATERIAL}
            userData={{ noStaticBatch: true }}
            geometry={CASTLE_SHARED_GEOS.cylinder}
            dispose={null}
          />
        ))}
        <mesh
          name="castle-parapet-newel-lantern-lens"
          position={[-2.18, 5.54, 15.66]}
          material={EXTERIOR_LAMP_LENS_MATERIAL}
          userData={{ noStaticBatch: true }}
          scale={[0.25, 0.35, 0.25]}
          geometry={CASTLE_SHARED_GEOS.box}
          dispose={null}
        />
        <group position={[-2.45, CASTLE_COURT_HEIGHT, 14.55]}>
          <ExteriorLampPool radius={1.45} />
        </group>
        <group position={[7.2, CASTLE_COURT_HEIGHT, 14.23]}>
          <ExteriorLampPool radius={1.6} />
        </group>
        <group position={[3.6, CASTLE_COURT_HEIGHT + 0.03, 2.8]}>
          <ExteriorLampPool radius={1.5} />
        </group>
        <group position={[11.15, CASTLE_COURT_HEIGHT + 0.03, -13.15]}>
          <ExteriorLampPool radius={1.45} />
        </group>
        <group position={[14.15, CASTLE_COURT_HEIGHT + 0.03, -13.15]}>
          <ExteriorLampPool radius={1.45} />
        </group>
        {COURT &&
          COURT_POOLS.map(([x, z, radius]) => (
            <group key={`court-pool-${z}`} position={[x, CASTLE_COURT_HEIGHT + 0.03, z]}>
              <ExteriorLampPool radius={radius} />
            </group>
          ))}
        {(
          [
            [1.86, 'ROYAL COURTYARD'],
            [12.54, 'CASTLE KEEP'],
          ] as const
        ).map(([lx, title]) => (
          <group
            key={`castle-lectern-title-${lx}`}
            position={[lx, CASTLE_COURT_HEIGHT + 1.08, 15.78]}
            rotation={[-0.24, 0, 0]}
          >
            <SceneText
              position={[0, 0.12, 0.064]}
              fontSize={0.036}
              color="#f6efe0"
              anchorX="center"
              anchorY="middle"
              fontWeight="bold"
              surface="painted"
            >
              {title}
            </SceneText>
          </group>
        ))}
      </group>
      <CastleSteps />
      <PlantedBeds />
      {COURT && <TelescopeView />}
    </group>
  )
);
FairytaleCastle.displayName = 'FairytaleCastle';
