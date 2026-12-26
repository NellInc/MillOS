/**
 * Where the garden plants stand (art entry E3).
 *
 * The gardens were written as some fifteen hundred twelve-sided balls: green
 * ones for leaves, small bright ones for petals, five-sided cones for spikes.
 * Each ball already says where a plant is, how large and what colour. This
 * module reads that out of the finished parts and leaves the shape behind: the
 * marks go to `GardenPlants`, which draws leaves there.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';

/**
 * What one mark draws: a mound of leaves, a flower head or a spike of small flowers.
 * `near` is a head of a bunch, and `far` the one that stands for the bunch from afar.
 */
export const PLANT = { leaf: 0, bloom: 1, spike: 2, near: 3, far: 4 } as const;

/** Another way to plant what `takePlants` finds (`plantHabits.ts`). */
export interface Planting {
  /** Returns the leaves it planted as sprays up a cane. */
  mounds(
    marks: PlantMarks,
    leaves: readonly Found[],
    petals: readonly Found[],
    asShrub: (leaf: { at: V3; half: V3; colour: V3 }) => void
  ): ReadonlySet<unknown>;
  bunch(
    marks: PlantMarks,
    at: V3,
    colour: V3,
    species: number,
    given: number,
    stalked: boolean,
    /** The middle of the ball it stood on, if that is a spray up a cane now. */
    climbed?: V3
  ): boolean;
  /** A hollyhock, flowering from the height `first` to the top of its stalk. */
  spire(marks: PlantMarks, foot: V3, first: number, top: number, green: V3, petal: V3): void;
}

/**
 * One plant, in the frame of the geometry it came from.
 * kind, species · x y z · half sizes · linear colour · the way it faces.
 */
export const MARK_STRIDE = 14;

/** Cells of the garden sheet (`gardenSheet.ts`). */
export const SPECIES = {
  /** Small dense leaves: box, privet. */
  box: 0,
  /** Pointed leaves on a stem: rose, ivy, honeysuckle. */
  rose: 1,
  /** Round frilled leaves: geranium, nasturtium. */
  geranium: 2,
  /** Narrow leaves standing up: lavender, rosemary, pinks. */
  herb: 3,
  /** A full double flower: rose, marigold, dahlia. */
  double: 4,
  /** Rays round an eye: daisy, aster. */
  daisy: 5,
  /** A head of many small flowers: geranium, phlox. */
  truss: 6,
  /** Florets up a stem: lavender, delphinium. */
  spire: 7,
} as const;

type V3 = readonly [number, number, number];

const _colour = new THREE.Color();
const _hsv = { h: 0, s: 0, v: 0 };

/** Hue in degrees, saturation and value as a painter names them, from linear light. */
export function paintOf(r: number, g: number, b: number) {
  _colour.setRGB(r, g, b).convertLinearToSRGB();
  const most = Math.max(_colour.r, _colour.g, _colour.b),
    least = Math.min(_colour.r, _colour.g, _colour.b),
    span = most - least;
  let h = 0;
  if (span > 0) {
    if (most === _colour.r) h = ((_colour.g - _colour.b) / span + 6) % 6;
    else if (most === _colour.g) h = (_colour.b - _colour.r) / span + 2;
    else h = (_colour.r - _colour.g) / span + 4;
  }
  _hsv.h = h * 60;
  _hsv.s = most > 0 ? span / most : 0;
  _hsv.v = most;
  return _hsv;
}

/** Leaf greens only: not verdigris, not mossy stone, not a pale apple or a cabbage heart. */
export const isLeafGreen = ({ h, s, v }: typeof _hsv) =>
  h >= 70 && h <= 152 && s >= 0.255 && v >= 0.2 && v <= 0.6;
/** Greyer leaves and golden petals, which stone and brass come close to: plants only where they touch one. */
export const isDullLeaf = ({ h, s, v }: typeof _hsv) =>
  h >= 80 && h <= 160 && s >= 0.2 && v >= 0.35 && v <= 0.6;
const isGold = ({ h, s, v }: typeof _hsv) => h >= 40 && h <= 50 && s >= 0.66 && v >= 0.85;

/**
 * Petal colours. Brass, bronze and bread sit between marigold and bark, duller
 * than any flower the gardens use, and stay what they are.
 */
export const isPetal = ({ h, s, v }: typeof _hsv) => {
  if (s < 0.22) return v >= 0.87;
  if (h >= 28 && h <= 48 && (s < 0.768 || v < 0.845)) return false;
  if (h >= 14 && h < 28 && v < 0.8) return false;
  return (h >= 200 || h <= 52) && v >= 0.55;
};

/** The size of the balls that were petals, and of the hearts of flowers that had petals round them. */
const PETAL_MOST = 0.1,
  EYE_MOST = 0.034;
/** A flower belongs to leaves no further off than this. */
const BESIDE = 0.36;

type Shaped = THREE.BufferGeometry & {
  parameters?: { radius?: number; detail?: number; height?: number; radialSegments?: number };
};
const isBall = (g: THREE.BufferGeometry) =>
  g.type === 'DodecahedronGeometry' || g.type === 'IcosahedronGeometry';

export interface Found {
  part: THREE.BufferGeometry;
  at: V3;
  half: V3;
  colour: V3;
  /** Tip of a cone. */
  tip?: V3;
}

function read(part: THREE.BufferGeometry): Found {
  part.computeBoundingBox();
  const { min, max } = part.boundingBox!;
  const c = part.getAttribute('color');
  return {
    part,
    at: [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2],
    half: [(max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2],
    colour: [c.getX(0), c.getY(0), c.getZ(0)],
  };
}

const spread = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** The same number for the same place, 0 to 1. */
export const placeChance = (x: number, z: number, k = 0) => {
  const n = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return n - Math.floor(n);
};

/** Which leaf grows here: one kind to a bed, small dense leaves on anything large. */
export function leafSpecies(at: V3, half: V3, climbs: boolean): number {
  const size = Math.max(...half);
  if (climbs) return SPECIES.rose;
  if (size > 0.3) return SPECIES.box;
  const bed = placeChance(Math.round(at[0] / 1.7), Math.round(at[2] / 1.7));
  return bed < 0.4 ? SPECIES.geranium : bed < 0.72 ? SPECIES.rose : SPECIES.herb;
}
const isPale = (colour: V3) => paintOf(...colour).s < 0.22;
export function bloomSpecies(r: number, g: number, b: number): number {
  const { h, s } = paintOf(r, g, b);
  if (s < 0.22) return SPECIES.daisy;
  if (h > 200 && h < 330) return SPECIES.daisy;
  if (h >= 14 && h <= 52) return SPECIES.double;
  return s > 0.62 ? SPECIES.truss : SPECIES.double;
}

/** Marks as they are gathered, before they are packed. */
export class PlantMarks {
  readonly values: number[] = [];
  get count() {
    return this.values.length / MARK_STRIDE;
  }
  add(kind: number, species: number, at: V3, half: V3, colour: V3, axis: V3 = [0, 1, 0]) {
    this.values.push(kind, species, ...at, ...half, ...colour, ...axis);
  }
  /** Whether one of the last few flowers stands nearer to `at` than `gap`. */
  crowded(at: V3, gap: number, kind: number = PLANT.bloom) {
    const { values } = this;
    const first = Math.max(0, values.length - 40 * MARK_STRIDE);
    for (let m = values.length - MARK_STRIDE; m >= first; m -= MARK_STRIDE)
      if (
        values[m] === kind &&
        Math.hypot(values[m + 2] - at[0], values[m + 3] - at[1], values[m + 4] - at[2]) < gap
      )
        return true;
    return false;
  }
  pack() {
    return new Float32Array(this.values);
  }
}

/**
 * Where a climber had one ball it hangs a long spray and a small one straying
 * off it, so that a row of balls does not come back as a row of bushes.
 */
export function climbingLeaves(marks: PlantMarks, at: V3, half: V3, colour: V3, species: number) {
  const [x, y, z] = at,
    [a, b, c] = half;
  marks.add(PLANT.leaf, species, at, [a * 0.95, b * 1.75, c * 0.95], colour);
  const u = placeChance(x + y, z, 1) - 0.5,
    v = placeChance(x - y, z, 2) - 0.5,
    r = 0.6 + 0.2 * placeChance(z, x + y, 3);
  marks.add(
    PLANT.leaf,
    species,
    [x + u * a * 2.6, y + (v < 0 ? -0.9 : 0.9) * b, z + u * c * 1.2],
    [a * r, b * r * 1.4, c * r],
    [colour[0] * 1.18, colour[1] * 1.14, colour[2] * 0.95]
  );
}

/** Half width of a flower head: no less than a visitor can tell from a leaf, no more than a saucer. */
const BLOOM_LEAST = 0.045,
  BLOOM_MOST = 0.076;

/**
 * Flowers on the outside of a mound of leaves round `middle`: the first where
 * `at` is, looking out of the mound and up to the light, and `more` smaller ones
 * round it, since leaves cover more than a ball did.
 */
export function flowersOn(
  marks: PlantMarks,
  middle: V3,
  mound: V3,
  at: V3,
  size: number,
  colour: V3,
  species: number,
  more: number
) {
  const out = [at[0] - middle[0], at[1] - middle[1], at[2] - middle[2]];
  const l = Math.hypot(out[0], out[1], out[2]) || 1;
  const chance = (k: number) => placeChance(at[0] + at[1] * 1.7, at[2], k);
  const head = Math.min(BLOOM_MOST, Math.max(BLOOM_LEAST, size));
  // Right on top there is no round to swing them: they go out over the shoulder instead.
  const top = out[1] / l > 0.8;
  for (let i = 0; i <= more; i++) {
    // Each further flower is swung round the upright and set a little higher or lower.
    const swing = i ? (i % 2 ? 1 : -1) * (0.75 + 0.7 * chance(i)) * Math.ceil(i / 2) : 0;
    const [c, s] = [Math.cos(swing), Math.sin(swing)];
    const rise = i ? (chance(i + 7) - 0.35) * 0.9 : 0;
    const n = [(out[0] * c - out[2] * s) / l, out[1] / l + rise, (out[0] * s + out[2] * c) / l];
    if (top) {
      const a = (chance(9) + i * 0.382) * Math.PI * 2,
        lean = i ? 1.15 + 0.5 * chance(i) : 0.35;
      n[0] = Math.cos(a) * lean;
      n[1] = 1;
      n[2] = Math.sin(a) * lean;
    }
    const m = Math.hypot(n[0], n[1], n[2]) || 1;
    for (let k = 0; k < 3; k++) n[k] /= m;
    // Out to where the leaves end.
    const skin = 1.2 / Math.hypot(n[0] / mound[0], n[1] / mound[1], n[2] / mound[2]);
    const r = i ? skin : Math.max(l, skin);
    const tone = i ? 0.88 + 0.24 * chance(i + 3) : 1;
    const half = i ? head * (0.68 + 0.22 * chance(i + 5)) : head;
    const place: V3 = [middle[0] + n[0] * r, middle[1] + n[1] * r, middle[2] + n[2] * r];
    if (i && marks.crowded(place, half * 1.7)) continue;
    marks.add(
      PLANT.bloom,
      species,
      place,
      [half, half, half],
      [colour[0] * tone, colour[1] * tone, colour[2] * tone],
      [n[0], n[1] + 0.35, n[2]]
    );
  }
}

/** The boxes round every stalk in a plot: upright things no thicker than a finger. */
const stalkTops = (parts: readonly THREE.BufferGeometry[]) =>
  parts.flatMap((part) => {
    if (part.type !== 'CylinderGeometry' && part.type !== 'BoxGeometry') return [];
    const { width, radiusTop, height } = (part as StalkShaped).parameters ?? {};
    if ((width ?? (radiusTop ?? 1) * 2) > 0.07 || !height || height < 0.08) return [];
    part.computeBoundingBox();
    return [part.boundingBox!];
  });
type StalkShaped = THREE.BufferGeometry & {
  parameters?: { width?: number; radiusTop?: number; height?: number };
};

/** Green stalks tall enough for flowers to stand all the way up them, each with its colour. */
const tallStalks = (parts: readonly THREE.BufferGeometry[]) =>
  parts.flatMap((part) => {
    const { radiusTop = 1, height = 0 } = (part as StalkShaped).parameters ?? {};
    if (part.type !== 'CylinderGeometry' || radiusTop > 0.024 || height < 0.45) return [];
    const stalk = read(part);
    const { h, s } = paintOf(...stalk.colour);
    const upright = Math.max(stalk.half[0], stalk.half[2]) < 0.05;
    return upright && h > 60 && h < 170 && s > 0.15 ? [stalk] : [];
  });

const SPIKES_SEATED = artOn('endSquare');

/** Where a spike has its foot three centimetres in the leaves of the mound beside it. */
function seatSpike({ values }: PlantMarks, [x, y, z]: V3, tall: number): V3 {
  let best = -1,
    least = 1.8;
  for (let m = 0; m < values.length; m += MARK_STRIDE) {
    if (values[m] !== PLANT.leaf) continue;
    const far = Math.hypot(
      (values[m + 2] - x) / values[m + 5],
      (values[m + 3] - y) / 0.5,
      (values[m + 4] - z) / values[m + 7]
    );
    if (far < least) [least, best] = [far, m];
  }
  if (best < 0) return [x, y, z];
  const [mx, my, mz, a, b, c] = values.slice(best + 2, best + 8);
  const [u, w] = [(x - mx) / a, (z - mz) / c];
  // One beside its mound moves over it.
  const pull = Math.min(1, 0.75 / (Math.hypot(u, w) || 1));
  const [du, dw] = [u * pull, w * pull];
  const leaves = my + b * Math.sqrt(1 - du * du - dw * dw);
  // The card reaches 0.56 of the mark's half height each way (`flowerHead`).
  return [mx + du * a, Math.min(y, leaves - 0.03 + tall * 1.1 * 0.56), mz + dw * c];
}

/**
 * Takes the plants out of `parts` and into `marks`; what is left is the pots,
 * soil, stone and brass. A ball that is petal-coloured but has no leaves by it
 * (an apple, a lamp's finial) stays a ball.
 */
export function takePlants(
  parts: readonly THREE.BufferGeometry[],
  marks: PlantMarks,
  planting?: Planting
): THREE.BufferGeometry[] {
  const leaves: Found[] = [],
    petals: Found[] = [],
    spikes: Found[] = [],
    dull: Found[] = [],
    gold: Found[] = [],
    /** Small balls of any other colour: a flower only where they stand on a stalk. */
    odd: Found[] = [];
  for (const part of parts) {
    const shape = (part as Shaped).parameters;
    if (!shape) continue;
    const ball = isBall(part);
    const cone =
      part.type === 'ConeGeometry' && (shape.radialSegments ?? 9) <= 6 && (shape.radius ?? 1) < 0.1;
    if (!ball && !cone) continue;
    const c = part.getAttribute('color');
    const paint = paintOf(c.getX(0), c.getY(0), c.getZ(0));
    if (ball && isLeafGreen(paint)) leaves.push(read(part));
    else if (ball && isDullLeaf(paint)) dull.push(read(part));
    else if (ball && isGold(paint) && !isPetal(paint)) gold.push(read(part));
    else if (isPetal(paint)) {
      const found = read(part);
      if (cone) {
        const p = part.getAttribute('position');
        found.tip = [p.getX(0), p.getY(0), p.getZ(0)];
        spikes.push(found);
      } else if (Math.max(...found.half) <= PETAL_MOST) petals.push(found);
    } else if (planting && ball && (shape.radius ?? 1) <= PETAL_MOST) odd.push(read(part));
  }
  if (!leaves.length) return [...parts];
  const touches = (found: Found, by: number) =>
    leaves.some((leaf) => spread(found.at, leaf.at) < Math.max(...leaf.half) + by);
  leaves.push(...dull.filter((found) => touches(found, Math.max(...found.half) + 0.05)));
  petals.push(
    ...gold.filter(
      (found) =>
        Math.max(...found.half) <= PETAL_MOST * 1.3 &&
        (touches(found, 0.04) || petals.some((petal) => spread(petal.at, found.at) < 0.08))
    )
  );
  const taken = new Set<THREE.BufferGeometry>(),
    climbers = new Set<Found>();

  for (const leaf of leaves) {
    // A plant on a trellis or a post has more of itself straight above or below.
    const climbs =
      leaf.at[1] > 0.7 ||
      leaves.some(
        (o) =>
          o !== leaf &&
          Math.abs(o.at[1] - leaf.at[1]) > 0.3 &&
          Math.hypot(o.at[0] - leaf.at[0], o.at[2] - leaf.at[2]) < 0.3
      );
    const { at, half, colour } = leaf;
    const species = leafSpecies(at, half, climbs);
    if (climbs) climbers.add(leaf);
    if (planting) {
      // `mounds`, below, plants them pot by pot.
    } else if (climbs) {
      // ART finShops: goes when finShops is on for good (and `climbingLeaves` for all but shrubs).
      climbingLeaves(marks, at, half, colour, species);
    } else marks.add(PLANT.leaf, species, at, half, colour);
    taken.add(leaf.part);
  }
  const canes = planting?.mounds(marks, leaves, petals, ({ at, half, colour }) =>
    at[1] > 0.7
      ? climbingLeaves(marks, at, half, colour, leafSpecies(at, half, true))
      : marks.add(PLANT.leaf, leafSpecies(at, half, false), at, half, colour)
  );
  const nearestLeaf = (found: Found) => {
    let best = BESIDE,
      from: Found | null = null;
    for (const leaf of leaves) {
      const d = spread(found.at, leaf.at) - Math.max(...leaf.half);
      if (d < best) {
        best = d;
        from = leaf;
      }
    }
    return from;
  };
  /** A pink or violet bell high on a stalk has its leaves at the stalk's foot. */
  const footLeaf = (found: Found) => {
    const { h, s } = paintOf(...found.colour);
    if (h < 240 || h > 355 || s < 0.3) return null;
    return (
      leaves.find(
        ({ at: [x, y, z] }) =>
          Math.hypot(found.at[0] - x, found.at[2] - z) < 0.45 &&
          found.at[1] > y &&
          found.at[1] < y + 2
      ) ?? null
    );
  };
  /** Bells all round a stalk, hanging a little, where one ball or cone stood beside it. */
  const bells = (foot: Found, [x, y, z]: V3, half: V3, colour: V3) => {
    const size = Math.min(0.06, Math.max(...half) * 1.15);
    const from = Math.atan2(z - foot.at[2], x - foot.at[0]);
    for (let i = 0; i < 3; i++) {
      const a = from + i * 2.1,
        out: V3 = [Math.cos(a), -0.12, Math.sin(a)];
      const reach = i ? size * 0.9 : 0;
      const own = size * (i ? 0.85 : 1);
      marks.add(
        PLANT.bloom,
        SPECIES.double,
        [
          x + (out[0] - Math.cos(from)) * reach,
          y + (i === 1 ? -0.045 : i ? 0.045 : 0),
          z + (out[2] - Math.sin(from)) * reach,
        ],
        [own, own, own],
        colour,
        out
      );
    }
  };
  /** What flowers all the way up a stalk is a hollyhock, whatever colours it was given. */
  const spires = (planting ? tallStalks(parts) : []).flatMap((stalk) => {
    const [x, y, z] = stalk.at;
    const on = [...petals, ...odd].filter(
      ({ part, at }) =>
        !taken.has(part) &&
        Math.hypot(at[0] - x, at[2] - z) < 0.09 &&
        Math.abs(at[1] - y) < stalk.half[1] + 0.09
    );
    if (on.length < 3) return [];
    for (const { part } of on) taken.add(part);
    return [{ stalk, on: on.sort((a, b) => a.at[1] - b.at[1]) }];
  });
  if (spires.length) petals.splice(0, petals.length, ...petals.filter((f) => !taken.has(f.part)));
  /** Whether a thin upright ends at this flower: it stays up there, or the stalk is bare. */
  const tops = planting ? stalkTops(parts) : [];
  const onStalk = ({ at }: Found) =>
    tops.some(
      ({ min, max }) =>
        Math.hypot((min.x + max.x) / 2 - at[0], (min.z + max.z) / 2 - at[2]) <
          0.05 + (max.x - min.x + max.z - min.z) / 4 &&
        max.y > at[1] - 0.09 &&
        min.y < at[1] - 0.04
    );
  const grewOn = petals.map(nearestLeaf);
  /** How many flowers each mound was given: one with plenty gets no more. */
  const given = new Map<Found, number>();
  petals.forEach(({ half }, i) => {
    const leaf = grewOn[i];
    if (leaf && Math.max(...half) >= EYE_MOST) given.set(leaf, (given.get(leaf) ?? 0) + 1);
  });
  for (const [i, petal] of petals.entries()) {
    const leaf = grewOn[i];
    const foot = leaf ? null : footLeaf(petal);
    const { at, half, colour } = petal;
    if (!leaf && planting && onStalk(petal)) {
      planting.bunch(marks, at, colour, bloomSpecies(...colour), 1, true);
      taken.add(petal.part);
      continue;
    }
    if (!leaf && !foot) continue;
    taken.add(petal.part);
    if (Math.max(...half) < EYE_MOST) continue; // the picture has its own eye
    if (foot) {
      bells(foot, at, half, colour);
      continue;
    }
    const { at: middle, half: mound } = leaf!;
    const climbs = climbers.has(leaf!);
    const painted = bloomSpecies(...colour);
    // What climbs with white flowers is a rose, not a daisy.
    const species =
      climbs && (painted !== SPECIES.daisy || isPale(colour)) ? SPECIES.double : painted;
    const size = Math.max(...half) * 1.25;
    if (
      planting?.bunch(
        marks,
        at,
        colour,
        species,
        given.get(leaf!) ?? 1,
        onStalk(petal),
        canes?.has(leaf!) ? middle : undefined
      )
    )
      continue;
    // ART finShops: goes when finShops is on for good.
    flowersOn(
      marks,
      middle,
      climbs ? [mound[0], mound[1] * 1.5, mound[2]] : mound,
      at,
      size,
      colour,
      species,
      Math.max(...mound) > 0.09
        ? Math.max(0, Math.round((climbs ? 4 : 3.4) / given.get(leaf!)!) - 1)
        : 0
    );
  }
  for (const spike of spikes) {
    if (!nearestLeaf(spike)) {
      const foot = footLeaf(spike);
      if (!foot) continue;
      taken.add(spike.part);
      bells(foot, spike.at, spike.half, spike.colour);
      continue;
    }
    taken.add(spike.part);
    const { at: stood, tip = [0, 1, 0] } = spike;
    const tall = tip[1] - stood[1];
    // ART endSquare: goes when it is on for good. A lower mound took the spike's leaves from under it.
    const at = SPIKES_SEATED && tall > 0.05 ? seatSpike(marks, stood, tall) : stood;
    const up: V3 = [tip[0] - stood[0], tip[1] - stood[1], tip[2] - stood[2]];
    const height = Math.hypot(...up);
    if (height < 0.05)
      marks.add(PLANT.bloom, bloomSpecies(...spike.colour), at, spike.half, spike.colour, up);
    else
      marks.add(
        PLANT.spike,
        SPECIES.spire,
        at,
        [height * 0.42, height * 1.1, height * 0.42],
        spike.colour,
        up
      );
  }
  for (const { stalk, on } of spires) {
    const [x, y, z] = stalk.at;
    const [foot, top] = [y - stalk.half[1], y + stalk.half[1]];
    planting?.spire(marks, [x, foot, z], on[0].at[1], top, stalk.colour, on[0].colour);
    // As thick as a finger at the foot, not as a broomstick.
    const thin = 0.0075 / Math.max(stalk.half[0], stalk.half[2]);
    stalk.part.translate(-x, 0, -z).scale(thin, 1, thin).translate(x, 0, z);
  }
  return parts.filter((part) => {
    if (!taken.has(part)) return true;
    part.dispose();
    return false;
  });
}
