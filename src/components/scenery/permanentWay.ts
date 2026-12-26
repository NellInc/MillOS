import * as THREE from 'three';
import {
  createAlignmentSample,
  RAILWAY_FORMATION,
  RAILWAY_LEVELS,
  railwaySweepStations,
  sampleOffset,
  trackOffset,
} from '../../constants/railwayLayout';
import {
  BALLAST_SHEET,
  crushedBallastMap,
  crushedBallastNormal,
} from '../../textures/crushedBallast';
import { applyWorldSurface } from '../../utils/worldSurface';
import { metreTiled, RailwayGeometry } from './railwayGeometry';
import { Faces } from './stationFinish';

/**
 * THE TRACK AS A GANGER LEAVES IT (endStation). The stone fills the cribs to three
 * centimetres under the sleepers' tops, is heaped at their ends, and is stained
 * brown and black where the wheels run. Each rail sits in iron chairs, a sleeper
 * to a pair: those and the loose stone are drawn only round somebody near.
 */
const TOP = RAILWAY_LEVELS.sleeperTop - 0.03;
const SIDE = RAILWAY_FORMATION.shoulder;

/** Lateral metres from the line's centre, world height, and the stain there: 0 clean, 1 under the wheels. */
const BED: readonly (readonly [number, number, number])[] = (() => {
  const half = trackOffset(2);
  const one: [number, number, number][] = [
    [0.08, TOP - 0.022, 0.25],
    [half - 1.36, TOP + 0.01, 0.14],
    [half - 0.84, TOP - 0.012, 0.95],
    [half, TOP, 0.72],
    [half + 0.84, TOP - 0.012, 0.95],
    [half + 1.36, TOP + 0.012, 0.12],
    [SIDE, TOP - 0.03, 0],
    [RAILWAY_FORMATION.toe, RAILWAY_LEVELS.ground - 0.06, 0.1],
  ];
  const other = one.map(([u, y, s]) => [-u, y, s] as const).reverse();
  return [...other, ...one];
})();

const CLEAN = new THREE.Color(1.02, 1, 0.97);
/** Brake dust, rust and oil on stone, as a tint. */
const STAINED = new THREE.Color(0.62, 0.5, 0.39);

export function createBallastBed(): THREE.BufferGeometry {
  const sample = createAlignmentSample();
  const stations = railwaySweepStations(1.5);
  const [p, t, c, index]: number[][] = [[], [], [], []];
  const tint = new THREE.Color();
  // Metres across the bed's own surface, for the picture.
  const along: number[] = [0];
  for (let i = 1; i < BED.length; i++)
    along.push(along[i - 1] + Math.hypot(BED[i][0] - BED[i - 1][0], BED[i][1] - BED[i - 1][1]));
  for (const s of stations)
    BED.forEach(([u, y, stain], i) => {
      sampleOffset(s, u, sample);
      p.push(sample.x, y, sample.z);
      t.push(along[i], s);
      tint.copy(CLEAN).lerp(STAINED, stain);
      c.push(tint.r, tint.g, tint.b);
    });
  const wide = BED.length;
  for (let row = 0; row < stations.length - 1; row++)
    for (let i = 0; i < wide - 1; i++) {
      const a = row * wide + i;
      index.push(a, a + wide, a + 1, a + 1, a + wide, a + wide + 1);
    }
  const g = new THREE.BufferGeometry();
  g.name = 'railway-ballast-bed';
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export const crushedBallastMaterial = () =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'railway-crushed-ballast',
      vertexColors: true,
      map: metreTiled(crushedBallastMap(), BALLAST_SHEET),
      normalMap: metreTiled(crushedBallastNormal(), BALLAST_SHEET),
      normalScale: new THREE.Vector2(1, 1),
      roughness: 0.93,
      metalness: 0,
    }),
    'paving',
    { lichen: 0, macro: 0.14, weatherWet: true }
  );

const chance = (a: number, b = 0) => {
  const v = Math.sin(a * 83.3 + b * 197.1) * 31873.77;
  return v - Math.floor(v);
};

/** Two chairs and what holds them, for one sleeper: its own frame, rails at `rail` either side. */
export function createSleeperChairs(rail: number): THREE.BufferGeometry {
  const f = new Faces();
  const y = RAILWAY_LEVELS.sleeperTop;
  const iron = new THREE.Color('#5b4032');
  const worn = new THREE.Color('#70503c');
  const key = new THREE.Color('#8d6d47');
  const bolt = new THREE.Color('#3f3029');
  for (const side of [-1, 1] as const) {
    const x = side * rail;
    const sides = '+x -x +y +z -z';
    f.box([x - 0.19, y, -0.092], [x + 0.19, y + 0.026, 0.092], iron, sides);
    for (const jaw of [-1, 1] as const) {
      // The jaws lean on the rail, a web behind each.
      const near = x + jaw * 0.05;
      const far = x + jaw * 0.115;
      const [a, b] = [Math.min(near, far), Math.max(near, far)];
      f.box([a, y + 0.026, -0.05], [b, y + 0.072, 0.05], iron, sides);
      const [q, r] = [x + jaw * 0.032, x + jaw * 0.072];
      if (jaw === side)
        // The oak key, driven between jaw and rail from the outside.
        f.box([Math.min(q, r), y + 0.066, -0.098], [Math.max(q, r), y + 0.112, 0.082], key, sides);
      else
        f.box([Math.min(q, r), y + 0.072, -0.034], [Math.max(q, r), y + 0.108, 0.034], worn, sides);
      for (const z of [-0.06, 0.06])
        f.box(
          [x + jaw * 0.155 - 0.016, y + 0.026, z - 0.016],
          [x + jaw * 0.155 + 0.016, y + 0.05, z + 0.016],
          bolt,
          sides
        );
    }
  }
  const parts = new RailwayGeometry();
  f.into(parts);
  return parts.finish('railway-chairs');
}

/** Loose stone in and beside one crib: lumps that stand up out of the picture. */
export function createLooseStone(): THREE.BufferGeometry {
  const parts = new RailwayGeometry();
  const tones = ['#7c7165', '#6b6257', '#8b8072', '#6f5f50', '#5f5a54', '#a2988a'];
  const pitch = 0.7;
  for (let i = 0; i < 26; i++) {
    const u = (chance(i, 1) - 0.5) * 3.3;
    const z = pitch / 2 + (chance(i, 2) - 0.5) * (Math.abs(u) > 1.34 ? 0.68 : 0.36);
    if (Math.abs(Math.abs(u) - 0.836) < 0.11) continue;
    const r = 0.021 + 0.017 * chance(i, 3);
    const lump = new THREE.OctahedronGeometry(r, 0);
    const at = lump.getAttribute('position');
    lump
      .scale(1.25, 0.72 + 0.35 * chance(i, 4), 0.95)
      .rotateX(chance(i, 5) * 0.9)
      .rotateY(chance(i, 6) * 6.28)
      .rotateZ((chance(i, 7) - 0.5) * 0.9)
      .translate(u, TOP + r * 0.5, z);
    at.needsUpdate = true;
    lump.computeVertexNormals();
    parts.add(lump, tones[i % tones.length]);
  }
  return parts.finish('railway-loose-stone');
}

export const nearTrackMaterial = () =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'railway-near-parts',
      vertexColors: true,
      roughness: 0.84,
      metalness: 0,
    }),
    'masonry',
    { lichen: 0, streak: 0, grime: 0, damp: 0, weatherWet: true }
  );
