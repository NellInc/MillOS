/**
 * WHERE THE HILLS' FIELDS AND WOODS LIE, and the three maps `hillCountry.ts` draws
 * them from: field colour, the distances to a hedge and to a wood, and the woods'
 * own depth in metres, which shapes the ring geometry.
 *
 * Painting them takes the hills' whole 1024 texels a side through a Voronoi and some
 * twenty noise samples each: 0.3 s on a fast computer, 1.5 s on a slow one. The
 * startup worker does it (`startupTextureRecipes.ts`), so keep this file free of
 * React, stores, materials and DOM access.
 */
import * as THREE from 'three';
import {
  RIVER_FOOTBRIDGE_DECK,
  RIVER_FOOTBRIDGE_LANDINGS,
  SITE_LAYOUT,
} from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
} from '../../utils/textureGenerator';

export const HILL_COUNTRY = {
  /** Half-width of the baked square (m) and its texels per side. */
  extent: 480,
  size: 1024,
  /** Holdings: cell along the contour and down the slope (m), boundary warp (m). */
  field: [62, 40],
  fieldWarp: 11,
  /** Share of boundaries that carry a hedge; drawn half-width (m) in the shader. */
  // Every boundary is hedged (the shader thins them along their length): a
  // boundary left bare made the distance jump, drawn as texel stairs.
  hedgeShare: 1,
  hedgeMetres: 1,
  /**
   * Wood: noise threshold, share of whole wooded holdings, canopy swell (m).
   * A first form (0.6, 0.11, 8-13 m standing in one 3 m row) wooded whole
   * crests as dark blue-grey masses with sheer, stepped edges and cut flat
   * tops (c1-noon village, lake). Woods are copses and belts now, and their
   * geometry only swells the ground; the crowns are in the shading.
   */
  // 0.645 and 0.06 left the noon hills with almost no wood at all (c3-noon).
  woodThreshold: 0.615,
  woodHoldings: 0.11,
  canopy: [3, 5],
  /** Hedgerow trees: candidates, accepted share, crown radius range (m). */
  // Share 0: seen from above, a crown stamped into a flat field is a dark oval
  // decal, and three blind readers named them as the fields' worst defect
  // (c1, c2 noon village and farm). Woods and hedges carry the tree cover.
  hedgeTrees: [16000, 0, 2, 3.4],
  /** Ground undulation on the ring slopes: metres, wavelength (m). */
  relief: [4, 95],
  /**
   * Holdings by use, sRGB albedo, authored true (D-124): pasture olive,
   * a lusher pasture, hay meadow, ripening cereal, straw stubble and rough.
   * Cumulative shares. A summer valley is mostly grass: under the scene's
   * warm key a third of the holdings in tan read as rust (c1-noon).
   */
  // Hay and cereal muted toward olive and straw: in full sun '#727a46'
  // read as lime beside the village lawn (c3-noon).
  crops: [
    ['#5b6d3b', 0.46],
    ['#506838', 0.64],
    ['#717249', 0.78],
    ['#827d52', 0.88],
    ['#8b8667', 0.92],
    ['#62673f', 1],
  ],
  /** Rows (tramlines) on cereal and hay only: the crop indices that carry them. */
  rowCrops: [2, 3, 4],
} as const;

/**
 * ART E7: the mill's own country. Four holdings in ten stand in ripe wheat, the
 * gold of the farm's plots, and they come down to within a hedge of the lawn.
 * Same order as `crops`, so the rows still fall on hay, cereal and stubble.
 */
export const HILL_WHEAT = {
  /**
   * Under the firs of the long east shoulder (`buildUplandWood`) nothing is sown:
   * cell rows from this radius out, between these two angles.
   */
  shoulder: [395, -0.8, 0.36],
  crops: [
    ['#5b6d3b', 0.27],
    ['#506838', 0.37],
    ['#7a7447', 0.45],
    ['#ab8740', 0.84],
    ['#b29c6c', 0.91],
    ['#62673f', 1],
  ],
  /** Radius inside which every holding is grazed, metres. */
  grazed: 291,
  /** The crop of a sown holding, and a place in each that the opening view looks at. */
  ripe: 3,
  facing: [
    [-96, -438],
    [-44, -417],
    [319, -323],
    [345, -68],
  ],
} as const;

/**
 * finHills: ripe corn in a fifth of the holdings, pale straw and not orange, and the
 * field behind the station (345, -68) left to its own lot, which had stood there as a
 * strip of sand. `HILL_WHEAT.crops` and its fourth place go when finHills is on for good.
 */
const HILL_CORN = {
  on: artOn('finHills'),
  crops: [
    ['#5b6d3b', 0.36],
    ['#506838', 0.54],
    ['#77754a', 0.66],
    ['#b8a46e', 0.85],
    ['#b3a47d', 0.9],
    ['#62673f', 1],
  ],
  facing: HILL_WHEAT.facing.slice(0, 3),
  /** As `HILL_WHEAT.shoulder`, and down to the orchards under the town: grass there too. */
  grass: [295, -0.66, 0.36],
} as const;

/** The holdings' own character (term `atmFieldCrop`), baked. */
export const HILL_FIELD_CHARACTER = {
  /** Tone drift (share of albedo, peak to peak) at 140 m and 330 m: patches that span holdings. */
  macro: [0.2, 0.14],
  /** Straw-warm to blue-green-cool drift at 210 m, share either way. */
  hueDrift: 0.07,
  /** Headland lift where the work turns; broken at 23 m. The old one was 0.07 all round. */
  headland: 0.04,
  /** Share of holdings off the grazed foot that are ploughed or fallow. */
  turned: 0.07,
  /**
   * Ploughed earth and weedy fallow, sRGB; earth, never mauve or slate (D-127).
   * '#6b5844' (green under red by 18%) read as a mauve band through the farm
   * camera's air (vs9-noon farm, x 0-0.08, y 0.225); green stays near red.
   */
  plough: '#6c6441',
  fallow: '#706b49',
} as const;

/** Hedge form (term `atmHedgeForm`), baked into the boundary distance. */
export const HILL_HEDGE_FORM = {
  /**
   * Half-width range (m), varied along a hedge at a 45 m period. From 0.5 m
   * the narrow runs filtered away past 1 m a pixel and the village camera's
   * left slope lost most of its boundaries (vs9-noon village).
   */
  halfWidth: [0.85, 1.45],
  /**
   * Noise thresholds (shader): runs left open at a 38 m period and gates at
   * 7 m. Both close as the footprint grows (gates by 1.2 m a pixel, runs by
   * 2.4 m), so a far hedge stays whole rather than flickering.
   */
  gap: 0.2,
  gate: 0.12,
} as const;

export const N = HILL_COUNTRY.size;
export const EXTENT = HILL_COUNTRY.extent;
export const TEXEL = (EXTENT * 2) / N;
/** Contour coordinate radius: holdings are laid out in (angle * R0, radius). */
const R0 = 360;
const CELLS_U = Math.round((Math.PI * 2 * R0) / HILL_COUNTRY.field[0]);
const CELL_U = (Math.PI * 2 * R0) / CELLS_U;
const CELL_V = HILL_COUNTRY.field[1];

export const hash = (x: number, y: number, s = 0): number => {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul((y | 0) + s * 7919, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const noise = (x: number, y: number, s = 0): number => {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  let fx = x - ix,
    fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s),
    b = hash(ix + 1, iy, s),
    c = hash(ix, iy + 1, s),
    d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};
export const fbm = (x: number, y: number, s: number): number =>
  noise(x, y, s) * 0.52 +
  noise(x * 2.03 + 5.1, y * 2.03 + 1.7, s) * 0.3 +
  noise(x * 4.1 + 2.3, y * 4.1 + 8.9, s) * 0.18;
export const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const castle = SITE_LAYOUT.landmarks.castle.position;
export const trailStart = [
  RIVER_FOOTBRIDGE_DECK.centre[0],
  Math.min(...RIVER_FOOTBRIDGE_LANDINGS.map((p) => p.minZ)) - 12,
] as const;

/**
 * 1 where the hill must keep the ground other things are set on: the castle
 * and its court (`castleSeat.test.ts`), the walking trail up to it
 * (`CastleAccessTrail`) and the hill town's lots (`NearHorizonCity`, angle
 * -0.56 to 0.16 rad, 350-384 m). No wood, canopy or undulation there.
 */
export function hillKeepOut(x: number, z: number, soft = false): number {
  // Soft (woods only): the same zones with their edges drawn out. At the hard
  // edges a wood stopped dead, its canopy and dark crown a wall seen end-on
  // from the site (c6-night overview, a ghost hill with a cliff at 1180).
  const c = 1 - smooth(Math.hypot(x - castle[0], z - castle[2]), 70, soft ? 160 : 105);
  const dx = castle[0] - trailStart[0],
    dz = castle[2] - trailStart[1];
  const t = Math.min(
    1,
    Math.max(0, ((x - trailStart[0]) * dx + (z - trailStart[1]) * dz) / (dx * dx + dz * dz))
  );
  const trail =
    1 -
    smooth(Math.hypot(x - trailStart[0] - t * dx, z - trailStart[1] - t * dz), 14, soft ? 60 : 26);
  const angle = Math.atan2(z, x);
  const r = Math.hypot(x, z);
  const town =
    (1 - smooth(Math.abs(angle + 0.2) - 0.36, 0.02, soft ? 0.2 : 0.09)) *
    (1 - smooth(Math.abs(r - 367) - 22, 2, soft ? 40 : 16));
  return Math.max(c, trail, town);
}

interface Holding {
  id: number;
  /** Signed metres to the nearest boundary with the second holding. */
  edge: number;
  second: number;
}
const holding: Holding = { id: 0, edge: 0, second: 0 };
/** The holding under (x, z) and its distance to the boundary (polar Voronoi, warped). */
export function holdingAt(x: number, z: number): Holding {
  const r = Math.hypot(x, z);
  const wx = (noise(x * 0.011, z * 0.011, 1) - 0.5) * 2 * HILL_COUNTRY.fieldWarp;
  const wz = (noise(x * 0.011 + 7.3, z * 0.011 + 2.9, 1) - 0.5) * 2 * HILL_COUNTRY.fieldWarp;
  const u = Math.atan2(z + wz, x + wx) * R0;
  const v = r + wz * 0.6;
  const scale = r / R0;
  const cu = Math.floor(u / CELL_U),
    cv = Math.floor(v / CELL_V);
  let d1 = 1e20,
    d2 = 1e20,
    a0 = 0,
    a1 = 0,
    b0 = 0,
    b1 = 0,
    id1 = 0,
    id2 = 0;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const iu = cu + i,
        iv = cv + j;
      const wrapped = ((iu % CELLS_U) + CELLS_U) % CELLS_U;
      const su = (iu + 0.15 + 0.7 * hash(wrapped, iv, 2)) * CELL_U;
      const sv = (iv + 0.15 + 0.7 * hash(wrapped, iv, 3)) * CELL_V;
      const du = (su - u) * scale,
        dv = sv - v;
      const d = du * du + dv * dv;
      const id = wrapped * 4096 + (iv & 4095);
      if (d < d1) {
        d2 = d1;
        b0 = a0;
        b1 = a1;
        id2 = id1;
        d1 = d;
        a0 = du;
        a1 = dv;
        id1 = id;
      } else if (d < d2) {
        d2 = d;
        b0 = du;
        b1 = dv;
        id2 = id;
      }
    }
  holding.id = id1;
  holding.second = id2;
  holding.edge = (d2 - d1) / (2 * Math.max(1e-6, Math.hypot(b0 - a0, b1 - a1)));
  return holding;
}

export const pairHedged = (a: number, b: number) =>
  hash(Math.min(a, b), Math.max(a, b), 5) < HILL_COUNTRY.hedgeShare;
const holdingWooded = (id: number) => hash(id, 11, 6) < HILL_COUNTRY.woodHoldings;

/** Signed metres into a wood at (x, z), hedgerow trees left out (geometry scale). */
function woodDepth(x: number, z: number, h: Holding): number {
  const r = Math.hypot(x, z);
  // Woods keep to the crests and the steeper upper slopes of both rings.
  const crest =
    0.05 * Math.exp(-(((r - 380) / 28) ** 2)) + 0.06 * Math.exp(-(((r - 468) / 34) ** 2));
  // A wood's edge wanders 15-30 m either way: the noise stands' through a
  // warp of their own field (their edge is steep, so a depth offset barely
  // moved it), the holdings' as a depth offset at 35 m and 15 m. Straight,
  // a stand's side (the 150 m noise lattice runs near the z axis there) stood
  // as a vertical cut seen end-on from the site (c6-golden overview x 60-80).
  const wander = (noise(x / 35, z / 35, 16) - 0.5) * 40 + (noise(x / 15, z / 15, 17) - 0.5) * 20;
  const warpX = (noise(x / 40, z / 40, 18) - 0.5) * 70,
    warpZ = (noise(x / 40 + 5.1, z / 40 + 2.7, 18) - 0.5) * 70;
  // A 31 m octave here cut round glades into every stand (c1-noon); the
  // shader breaks the edge instead.
  const field = fbm((x + warpX) / 150, (z + warpZ) / 150, 4) + crest;
  const noiseDepth = (field - HILL_COUNTRY.woodThreshold) / 0.0055;
  const own = holdingWooded(h.id);
  // Only on a wood's own boundary: a field-to-field line never grows one.
  const holdingDepth = (own ? h.edge : -h.edge) + (own !== holdingWooded(h.second) ? wander : 0);
  // No wood on the near foot: the join to the lawn is meadow.
  const foot = (1 - smooth(r, 292, 322)) * 150;
  return Math.max(noiseDepth, holdingDepth) - hillKeepOut(x, z, true) * 60 - foot;
}

/**
 * A morphological opening (min then max over a 21-texel square, about 39 m):
 * any stand narrower than that goes, the rest keep their outline. The warped
 * wood field left 20-30 m fragments that read as hard dark ovals on the pale
 * fields (c7-noon silos at 2400, 410; c7 overview right-centre fields).
 */
const STAND_MIN_TEXELS = 10;
function openStands(values: Float32Array): void {
  const R = STAND_MIN_TEXELS;
  const scratch = new Float32Array(values.length);
  // One separable pass along rows (step 1) or columns (step N); max when grow.
  const pass = (from: Float32Array, to: Float32Array, step: number, grow: boolean) => {
    for (let line = 0; line < N; line++)
      for (let along = 0; along < N; along++) {
        const k = step === 1 ? line * N + along : along * N + line;
        const lo = Math.max(0, along - R) - along,
          hi = Math.min(N - 1, along + R) - along;
        let v = from[k];
        for (let o = lo; o <= hi; o++) {
          const w = from[k + o * step];
          if (grow ? w > v : w < v) v = w;
        }
        to[k] = v;
      }
  };
  pass(values, scratch, 1, false);
  pass(scratch, values, N, false);
  pass(values, scratch, 1, true);
  pass(scratch, values, N, true);
}

/**
 * Two passes of a five-texel box blur, in place. A wooded holding's distance
 * jumps where the nearest boundary changes partner, and bilinear filtering
 * drew each jump as texel stairs along the wood's edge (c8-noon lake).
 */
function soften(values: Float32Array): void {
  const scratch = new Float32Array(values.length);
  const at = (i: number) => Math.min(N - 1, Math.max(0, i));
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let sum = 0;
        for (let o = -2; o <= 2; o++) sum += values[j * N + at(i + o)];
        scratch[j * N + i] = sum / 5;
      }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let sum = 0;
        for (let o = -2; o <= 2; o++) sum += scratch[at(j + o) * N + i];
        values[j * N + i] = sum / 5;
      }
  }
}

export const wheat = artOn('E7');
// ART E7: `HILL_COUNTRY.crops` and 300 go when E7 is on for good.
const corn = wheat && HILL_CORN.on;
const sown = corn ? HILL_CORN.crops : wheat ? HILL_WHEAT.crops : HILL_COUNTRY.crops;
const grazed = wheat ? HILL_WHEAT.grazed : 300;
const facing = new Set(
  (corn ? HILL_CORN.facing : wheat ? HILL_WHEAT.facing : []).map(([x, z]) => holdingAt(x, z).id)
);
/** Whether a holding lies under the shoulder's firs, by the middle of its cell. */
const underFirs = (id: number) => {
  const [from, low, high] = corn ? HILL_CORN.grass : HILL_WHEAT.shoulder;
  const turn = ((Math.floor(id / 4096) + 0.5) * CELL_U) / R0;
  const angle = turn > Math.PI ? turn - Math.PI * 2 : turn;
  return ((id & 4095) + 0.5) * CELL_V > from && angle > low && angle < high;
};
/** What a holding grows at radius r: a place in `crops`, and whether it is ploughed or fallow. */
export function holdingUse(of: number, r: number) {
  const use = hash(of, 1, 8);
  const faces = facing.has(of);
  let crop: number = faces ? HILL_WHEAT.ripe : sown.findIndex(([, share]) => use < share);
  // The foot is grazed: it meets the site's meadow (GRASS_PALETTE.meadow).
  if (r < grazed && crop > 1) crop = 0;
  if (wheat && !faces && crop > 1 && underFirs(of)) crop = 0;
  // Ploughed (the first part of the share) or fallow. Off the foot and out
  // of the woods; the same holdings in both arms, so the furrow flag in
  // field.a never disagrees with the albedo it is drawn on.
  const { turned: share } = HILL_FIELD_CHARACTER;
  const roll = hash(of, 4, 8);
  const turned = !faces && r >= 305 && !holdingWooded(of) && roll < share;
  return { crop, turned, ploughed: turned && roll < share * 0.55 };
}
export const hasRows = (crop: number) =>
  (HILL_COUNTRY.rowCrops as readonly number[]).includes(crop);

function paint(cropArm: number, hedgeArm: number) {
  const albedo = new Uint8Array(N * N * 4);
  const field = new Uint8Array(N * N * 4);
  const depth = new Float32Array(N * N).fill(-30);
  const character = HILL_FIELD_CHARACTER;
  const hedgeForm = HILL_HEDGE_FORM;
  // The bytes are sRGB (createColorDataTexture). THREE.Color parses a hex
  // into LINEAR working space, so written as-is every field was decoded about
  // ten times too dark (c1, c2: near-black fields under pale hedges).
  const crops = sown.map(([hex]) => new THREE.Color(hex).convertLinearToSRGB());
  const turnedTones = [character.plough, character.fallow].map((hex) =>
    new THREE.Color(hex).convertLinearToSRGB()
  );
  const tone = new THREE.Color();
  const neighbourTone = new THREE.Color();
  /** A holding's crop and tone at radius r (the foot is grazed, some are turned). */
  const holdingTone = (of: number, r: number, out: THREE.Color) => {
    const use = holdingUse(of, r);
    out.copy(cropArm && use.turned ? turnedTones[use.ploughed ? 0 : 1] : crops[use.crop]);
    return use;
  };
  const wood = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = -EXTENT + (i + 0.5) * TEXEL,
        z = -EXTENT + (j + 0.5) * TEXEL;
      const r = Math.hypot(x, z);
      const k = j * N + i;
      if (r < 250) {
        albedo.set([86, 105, 57, 128], k * 4);
        field.set([255, 0, 0, 255], k * 4);
        continue;
      }
      const h = holdingAt(x, z);
      const { id, second, edge } = h;
      const { crop, turned, ploughed } = holdingTone(id, r, tone);
      // Each side of a boundary takes half of the other's tone at the line,
      // gone a texel in: bilinear sampling reproduces that ramp as a straight
      // edge, where a hard step drew every diagonal boundary as texel stairs
      // (c6-noon village, a saw-toothed field edge at 850-1150, 400-530).
      const across = 0.5 * Math.max(0, 1 - edge / TEXEL);
      if (across > 0) {
        holdingTone(second, r, neighbourTone);
        tone.lerp(neighbourTone, across);
      }
      // Per-holding tone, damp and dry across it at 28 m and 75 m, and a
      // paler headland where the work turns along every boundary: one flat
      // fill per field read as a painted patchwork (c3-noon).
      let lift =
        1 +
        (hash(id, 2, 8) + (hash(second, 2, 8) - hash(id, 2, 8)) * across - 0.5) * 0.12 +
        (noise(x / 28, z / 28, 9) - 0.5) * 0.2 +
        (noise(x / 75, z / 75, 15) - 0.5) * 0.16 +
        0.07 * (1 - smooth(edge, 2, 7));
      let red = 1,
        green = 1,
        blue = 1;
      if (cropArm) {
        // Still one fill per field at 300-500 m (judge #3): patches that run
        // across holdings, a warm-to-cool drift, and a headland that breaks
        // instead of ringing every field with a pale rule.
        lift +=
          (character.headland * noise(x / 23, z / 23, 24) - 0.07) * (1 - smooth(edge, 2, 7)) +
          (noise(x / 140, z / 140, 21) - 0.5) * character.macro[0] +
          (noise(x / 330, z / 330, 22) - 0.5) * character.macro[1];
        const drift = (noise(x / 210, z / 210, 23) - 0.5) * 2 * character.hueDrift;
        red = 1 + drift * 0.6;
        green = 1 + drift * 0.25;
        blue = 1 - drift;
      }
      albedo[k * 4] = Math.min(255, tone.r * 255 * lift * red);
      albedo[k * 4 + 1] = Math.min(255, tone.g * 255 * lift * green);
      albedo[k * 4 + 2] = Math.min(255, tone.b * 255 * lift * blue);
      // Wood species: conifer stands to broadleaf, on a 60 m field.
      albedo[k * 4 + 3] = noise(x / 60, z / 60, 10) * 255;
      const hedged = pairHedged(id, second);
      let hedgeEdge = edge;
      if (hedgeArm) {
        // A hedge widens and thins along its length: every boundary one 2 m
        // dark line drew the holdings as a crack network (judge #3). The
        // shader draws a hedge where this distance is under 1 m, so offsetting
        // it sets the width. Its gaps and gates are the shader's: baked here
        // as an 8 m spike, the mips averaged the spikes along each hedge and
        // whole distant boundaries went (vs9-noon2 village, left slope).
        const [narrow, wide] = hedgeForm.halfWidth;
        const half = narrow + (wide - narrow) * noise(x / 45, z / 45, 31);
        hedgeEdge = edge - (half - HILL_COUNTRY.hedgeMetres);
      }
      field[k * 4] = hedged ? Math.min(255, Math.max(0, (hedgeEdge / 8) * 255)) : 255;
      const d = woodDepth(x, z, h);
      depth[k] = d;
      field[k * 4 + 2] = hasRows(crop) ? 26 + hash(id, 3, 8) * 229 : 0;
      // Turned holdings (read only under atmFieldCrop): 255 ploughed, 128 fallow.
      field[k * 4 + 3] = ploughed ? 255 : turned ? 128 : 0;
    }
  openStands(depth);
  soften(depth);
  wood.set(depth);
  // Hedgerow and field trees: crowns splatted into the wood distance only, so
  // they shade as canopy but leave the ring geometry alone.
  const [count, share, rMin, rMax] = HILL_COUNTRY.hedgeTrees;
  for (let n = 0; n < count; n++) {
    const angle = hash(n, 0, 12) * Math.PI * 2;
    const radius = Math.sqrt(0.27 + hash(n, 1, 12) * 0.73) * EXTENT;
    const x = Math.cos(angle) * radius,
      z = Math.sin(angle) * radius;
    if (radius < 300 || hash(n, 2, 12) > share || hillKeepOut(x, z) > 0.2) continue;
    const h = holdingAt(x, z);
    const onHedge = h.edge < 1.4 && pairHedged(h.id, h.second);
    // Field trees stand alone in a few holdings; at 4% of the candidates
    // they spotted every field with dark dots (c7-noon village).
    if (!onHedge && hash(n, 3, 12) > 0.008) continue;
    const crown = rMin + (rMax - rMin) * hash(n, 4, 12);
    const ci = (x + EXTENT) / TEXEL - 0.5,
      cj = (z + EXTENT) / TEXEL - 0.5;
    const reach = Math.ceil(crown / TEXEL) + 2;
    for (let j = Math.max(0, Math.floor(cj) - reach); j <= Math.min(N - 1, cj + reach); j++)
      for (let i = Math.max(0, Math.floor(ci) - reach); i <= Math.min(N - 1, ci + reach); i++) {
        const k = j * N + i;
        wood[k] = Math.max(wood[k], crown - Math.hypot(i - ci, j - cj) * TEXEL);
      }
  }
  for (let k = 0; k < N * N; k++)
    field[k * 4 + 1] = Math.min(255, Math.max(0, 128 + wood[k] * 10.6));
  return { albedo, field, depth };
}

const clamped = (texture: THREE.DataTexture) => {
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  return texture;
};

/**
 * The three maps for a pair of arms (`atmFieldCrop`, `atmHedgeForm`; 1 is the game as
 * it is). `depth` is never drawn: its bytes are the woods' depth, a float a texel.
 * ART E7: the `wheat` in the names goes when E7 is on for good. The worker only knows
 * the entries that are on for everybody, so its maps must not pass for another's.
 */
export function hillCountryMaps(cropArm = 1, hedgeArm = 1) {
  let painted: ReturnType<typeof paint> | null = null;
  const once = () => (painted ??= paint(cropArm, hedgeArm));
  // finHills: its fields are other fields, so they carry their own name too.
  const name = `hill-country-${wheat ? 'wheat-' : ''}${corn ? 'straw-' : ''}`;
  return {
    albedo: getTexture(`${name}albedo-${cropArm}`, () =>
      clamped(createColorDataTexture(once().albedo, N, N))
    ),
    field: getTexture(`${name}field-${hedgeArm}`, () =>
      clamped(createLinearDataTexture(once().field, N, N))
    ),
    depth: getTexture(`${name}depth`, () =>
      createLinearDataTexture(new Uint8Array(once().depth.buffer), N, N)
    ),
  };
}
