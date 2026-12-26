import type { FaceShape, MouthPose } from './headForm';
import type { WorkerAppearance } from '../workerTypes';

/**
 * Whose face is whose (C6): the shape of the head, the way it rests, the cut of the
 * hair. Data only. Looks, never figures about a person (D-008, D-100): nothing in the
 * simulation reads a mood, and nobody's changes. Everybody is a grown-up.
 */

export type HairCut =
  | 'bare' // bald on top, a band round the back
  | 'crop'
  | 'parted'
  | 'quiff'
  | 'swept'
  | 'curls'
  | 'afro'
  | 'tousled'
  | 'pixie'
  | 'bob'
  | 'waves'
  | 'bun'
  | 'ponytail';

export type Mood =
  | 'calm'
  | 'cheerful'
  | 'amused'
  | 'stern'
  | 'tired'
  | 'worried'
  | 'proud'
  | 'thoughtful'
  | 'warm'
  | 'keen'
  | 'dour'
  | 'dreamy';

export interface MoodPose {
  mouth: Partial<MouthPose>;
  /** The lids: millimetres open above and below the middle of the eye, then as LidPose. */
  top: number;
  low: number;
  tilt: number;
  frown: number;
  /** Brows: millimetres higher all along, at the nose, and at the temple of the left only. */
  brow: number;
  inner: number;
  cock: number;
}

export const MOODS: Readonly<Record<Mood, MoodPose>> = {
  calm: {
    mouth: { lift: 1.3, smile: 0.1 },
    top: 4.6,
    low: 5,
    tilt: 1,
    frown: 0,
    brow: 0,
    inner: 0,
    cock: 0,
  },
  cheerful: {
    mouth: { smile: 0.95, lift: 1.2 },
    top: 4.6,
    low: 3.9,
    tilt: 0.8,
    frown: -0.3,
    brow: 1.6,
    inner: 0.4,
    cock: 0,
  },
  amused: {
    mouth: { smile: 0.42, skew: 2.6, press: 0.4 },
    top: 4.6,
    low: 4.3,
    tilt: 1.2,
    frown: 0.2,
    brow: 0.4,
    inner: -0.4,
    cock: 3.4,
  },
  stern: {
    mouth: { lift: -1.5, press: 0.7 },
    top: 4.1,
    low: 4.6,
    tilt: 1.8,
    frown: 1.2,
    brow: -1.8,
    inner: -2.6,
    cock: 0,
  },
  tired: {
    mouth: { lift: -1.2, press: 0.1 },
    top: 2.5,
    low: 5.1,
    tilt: -1.6,
    frown: -0.8,
    brow: 0.8,
    inner: 1.7,
    cock: 0,
  },
  worried: {
    mouth: { lift: -1.5, skew: 0.8, press: 0.35 },
    top: 5,
    low: 4.9,
    tilt: -1.3,
    frown: -1.3,
    brow: 1,
    inner: 3.6,
    cock: 0,
  },
  proud: {
    mouth: { lift: 0.4, smile: 0.24, press: 0.5 },
    top: 3.9,
    low: 4.9,
    tilt: 1.4,
    frown: 0.1,
    brow: 2.6,
    inner: 0.2,
    cock: 0,
  },
  thoughtful: {
    mouth: { lift: 0.1, skew: -1.8, press: 0.55 },
    top: 4.4,
    low: 4.7,
    tilt: 0.8,
    frown: 0.7,
    brow: -0.8,
    inner: -1.1,
    cock: -2.8,
  },
  warm: {
    mouth: { smile: 0.55, lift: 1 },
    top: 4.5,
    low: 4,
    tilt: -0.3,
    frown: -0.6,
    brow: 0.9,
    inner: 1.7,
    cock: 0,
  },
  keen: {
    mouth: { lift: 1.2, smile: 0.3 },
    top: 5.4,
    low: 5.1,
    tilt: 1.9,
    frown: 0.1,
    brow: 2.7,
    inner: 0.3,
    cock: 0,
  },
  dour: {
    mouth: { lift: -2.4, press: 0.4 },
    top: 3.7,
    low: 5,
    tilt: -0.2,
    frown: 0.5,
    brow: -1.7,
    inner: -0.4,
    cock: 0,
  },
  dreamy: {
    mouth: { lift: 1.2, smile: 0.2 },
    top: 3,
    low: 4.8,
    tilt: 0.7,
    frown: -0.3,
    brow: 2,
    inner: 1,
    cock: 0,
  },
};

export interface FaceLook {
  mood: Mood;
  cut: HairCut;
  shape: Partial<FaceShape>;
  /** Heavy (1) or fine (-1) brows. */
  brows: number;
  ruddy: number;
  stubble: number;
  freckles?: boolean;
}

const PLAIN: FaceShape = {
  wide: 0,
  jaw: 0,
  chin: 0,
  chinOut: 0,
  bone: 0,
  flesh: 0,
  noseLong: 0,
  noseWide: 0,
  noseBridge: 0,
  noseTip: 0,
  ridge: 0,
  lips: 0,
  mouthWide: 0,
  age: 0,
};
export const shapeOf = (look: FaceLook): FaceShape => ({ ...PLAIN, ...look.shape });

const look = (
  mood: Mood,
  cut: HairCut,
  shape: Partial<FaceShape>,
  rest: Partial<Pick<FaceLook, 'brows' | 'ruddy' | 'stubble' | 'freckles'>> = {}
): FaceLook => ({ mood, cut, shape, brows: 0, ruddy: 0.2, stubble: 0, ...rest });

export const FACES: Readonly<Record<string, FaceLook>> = {
  // --- The hall ---------------------------------------------------------------
  'mill-operator-west': look(
    'warm',
    'swept',
    { wide: 0.6, flesh: 0.9, noseWide: 1, noseLong: 0.4, noseBridge: 0.5, ridge: 0.8, age: 1 },
    { brows: 1.3, ruddy: 1 }
  ),
  'mill-operator-east': look(
    'proud',
    'crop',
    {
      wide: 0.7,
      jaw: 1,
      chinOut: 0.8,
      bone: 0.6,
      noseWide: 1.3,
      noseTip: -0.2,
      ridge: 0.7,
      lips: 0.9,
      mouthWide: 0.7,
      age: 0.2,
    },
    { brows: 0.8, ruddy: 0 }
  ),
  'mill-engineer': look(
    'keen',
    'ponytail',
    {
      wide: -0.7,
      jaw: -0.6,
      chin: 0.3,
      bone: 0.9,
      flesh: -0.3,
      noseLong: 0.4,
      noseWide: -0.6,
      noseTip: 0.4,
      lips: 0.4,
      mouthWide: 0.4,
    },
    { brows: -0.4, ruddy: 0.7, freckles: true }
  ),
  'mill-quality': look(
    'thoughtful',
    'bob',
    { wide: 0.7, flesh: 1, chin: -0.5, noseWide: 0.5, noseTip: 0.5, lips: 0.2, age: 0.7 },
    { brows: 0.2, ruddy: 0.3 }
  ),
  'mill-packer': look(
    'cheerful',
    'curls',
    {
      wide: -1,
      jaw: -0.7,
      chin: 0.5,
      bone: 0.5,
      flesh: -0.9,
      noseLong: 1.1,
      noseBridge: 0.7,
      noseWide: -0.2,
      mouthWide: 1,
    },
    { brows: 0.3, ruddy: 0.9 }
  ),
  'mill-supervisor': look(
    'stern',
    'parted',
    {
      wide: 0.8,
      jaw: 0.8,
      flesh: 0.7,
      chin: 0,
      chinOut: 0.6,
      noseLong: 0.5,
      noseWide: 0.6,
      ridge: 1,
      lips: -0.6,
      age: 0.75,
    },
    { brows: 1.1, ruddy: 0.6, stubble: 0.2 }
  ),
  'mill-packing-quiet': look(
    'worried',
    'tousled',
    {
      wide: -0.5,
      jaw: -0.9,
      chin: -0.6,
      bone: 0.4,
      flesh: -0.1,
      noseLong: -0.4,
      noseWide: 0.2,
      ridge: -0.4,
      mouthWide: -0.7,
    },
    { brows: 0.1 }
  ),
  'mill-forklift-shipping': look(
    'amused',
    'quiff',
    {
      wide: 0.6,
      jaw: 0.8,
      flesh: 0.3,
      chinOut: 0.5,
      noseWide: 0.6,
      noseTip: 0.6,
      noseLong: -0.3,
      ridge: 0.3,
    },
    { brows: 0.6, ruddy: 0.9 }
  ),
  'mill-forklift-receiving': look(
    'calm',
    'crop',
    {
      wide: -0.7,
      jaw: -0.2,
      chin: 0.6,
      bone: 1,
      flesh: -0.7,
      noseLong: 0.9,
      noseBridge: 1,
      lips: 0.3,
      age: 0.35,
    },
    { brows: 0.7, ruddy: 0, stubble: 0.5 }
  ),
  'mill-quality-bench': look(
    'warm',
    'curls',
    {
      wide: 0.4,
      jaw: 0.6,
      bone: 0.4,
      noseLong: 0.5,
      noseBridge: 0.6,
      noseWide: 0.4,
      ridge: 0.5,
      age: 0.3,
    },
    { brows: 1.1 }
  ),
  // --- The rounds -------------------------------------------------------------
  'mill-west-round': look(
    'dreamy',
    'swept',
    {
      wide: -0.7,
      jaw: -0.7,
      chin: 0.8,
      bone: 0.8,
      flesh: -0.6,
      noseLong: 0.7,
      noseWide: -0.5,
      age: 0.3,
    },
    { brows: -0.1 }
  ),
  'mill-west-relief': look(
    'keen',
    'pixie',
    { wide: 0.3, jaw: -0.2, flesh: 0.5, noseLong: -0.6, noseTip: 0.9, lips: 0.5, mouthWide: 0.5 },
    { brows: 0, ruddy: 0.6 }
  ),
  'mill-east-round': look(
    'thoughtful',
    'afro',
    {
      wide: -0.4,
      jaw: 0.2,
      chin: 0.5,
      bone: 1,
      flesh: -0.5,
      noseWide: 1.1,
      lips: 1,
      mouthWide: 0.5,
    },
    { brows: 0.3, ruddy: 0 }
  ),
  'mill-east-relief': look(
    'cheerful',
    'bun',
    { wide: 0.2, flesh: 0.6, bone: 0.5, noseWide: 0.8, noseLong: -0.3, lips: 0.9, mouthWide: 0.6 },
    { brows: 0.3, ruddy: 0 }
  ),
  // --- The booth ---------------------------------------------------------------
  'gallery--1': look(
    'thoughtful',
    'parted',
    { wide: 0.8, flesh: 1, chin: -0.2, noseWide: 0.8, noseTip: 0.2, age: 0.6 },
    { brows: 0.6, ruddy: 0.6 }
  ),
  'gallery-1': look(
    'calm',
    'bun',
    {
      wide: -0.5,
      bone: 0.8,
      flesh: -0.3,
      chin: 0.2,
      noseLong: 0.4,
      noseBridge: 0.3,
      lips: 0.3,
      age: 0.5,
    },
    { brows: 0, freckles: true }
  ),
  // --- The valley ----------------------------------------------------------------
  'village-courier': look(
    'amused',
    'pixie',
    { wide: 0.1, jaw: 0.3, bone: 0.6, noseLong: 0.2, noseTip: 0.4, mouthWide: 0.8, age: 0.3 },
    { brows: 0.3, ruddy: 0.9, freckles: true }
  ),
  'village-baker': look(
    'warm',
    'bun',
    {
      wide: 0.5,
      flesh: 0.5,
      bone: 0.7,
      chin: 0.4,
      noseLong: 0.3,
      noseWide: 0.4,
      lips: 0.6,
      age: 0.6,
    },
    { brows: 0.4, ruddy: 0.9 }
  ),
  'daily-loaf': look(
    'cheerful',
    'bare',
    { wide: 0.9, jaw: 0.7, flesh: 1, noseWide: 1.1, noseTip: 0.2, ridge: 0.5, age: 0.6 },
    { brows: 0.9, ruddy: 1 }
  ),
  'village-shopkeeper': look(
    'amused',
    'swept',
    {
      wide: -0.9,
      jaw: -0.4,
      chin: 0.5,
      bone: 0.9,
      flesh: -0.5,
      noseLong: 1.3,
      noseBridge: 0.9,
      noseTip: -0.7,
      lips: -0.8,
      age: 0.9,
    },
    { brows: 0.5 }
  ),
  'village-gardener': look(
    'dreamy',
    'bare',
    {
      wide: -0.2,
      bone: 0.8,
      flesh: -0.6,
      noseLong: 0.8,
      noseWide: 1,
      noseBridge: 0.6,
      noseTip: -0.6,
      ridge: 0.8,
      age: 1,
    },
    { brows: 1.4, ruddy: 0.9 }
  ),
  'village-neighbour': look(
    'cheerful',
    'afro',
    { wide: -0.5, bone: 1, flesh: -0.1, chin: 0.2, noseWide: 0.9, lips: 1, mouthWide: 0.8 },
    { brows: 0.1, ruddy: 0 }
  ),
  'village-cyclist': look(
    'warm',
    'ponytail',
    {
      wide: -0.4,
      jaw: -0.1,
      chin: -0.4,
      bone: 0.7,
      flesh: -0.2,
      noseLong: 0.3,
      noseTip: 0.3,
      lips: -0.5,
      mouthWide: 0.7,
    },
    { brows: 0.2, ruddy: 0.8 }
  ),
  'bus-arriving': look(
    'keen',
    'quiff',
    {
      wide: 0.5,
      jaw: 0.9,
      chinOut: 0.6,
      bone: 0.5,
      noseLong: 0.3,
      noseWide: 0.6,
      ridge: 0.4,
      lips: 0.4,
    },
    { brows: 1 }
  ),
  'bus-departing': look(
    'dour',
    'bare',
    {
      wide: 1,
      jaw: 0.9,
      flesh: 1,
      chin: -0.2,
      noseWide: 1,
      noseLong: 0.3,
      ridge: 0.6,
      lips: -0.3,
      age: 0.8,
    },
    { brows: 0.7, ruddy: 0.8 }
  ),
  'village-hall-clerk': look(
    'warm',
    'waves',
    { wide: 0.6, flesh: 0.8, noseWide: 0.7, noseLong: -0.2, lips: 0.8, mouthWide: 0.3 },
    { brows: 0.2, ruddy: 0.1 }
  ),
  'village-hall-officer': look(
    'stern',
    'crop',
    {
      wide: -0.4,
      jaw: 0.5,
      chin: 0.6,
      bone: 0.6,
      flesh: -0.5,
      noseLong: 0.8,
      noseBridge: 0.6,
      ridge: 0.7,
      lips: -0.7,
      age: 0.6,
    },
    { brows: 0.5, stubble: 0.3 }
  ),
  'meadow-bread': look(
    'cheerful',
    'waves',
    {
      wide: 0.5,
      flesh: 0.9,
      chin: -0.7,
      noseLong: 0.2,
      noseWide: 0.5,
      noseTip: 0.4,
      lips: -0.3,
      age: 0.95,
    },
    { brows: -0.4, ruddy: 1 }
  ),
  'meadow-fruit': look(
    'proud',
    'crop',
    { wide: 0.1, jaw: 0.4, bone: 1, noseWide: 1, lips: 1, mouthWide: 0.4 },
    { brows: 0.2, ruddy: 0 }
  ),
  // --- The coach -------------------------------------------------------------------
  'route-42-driver': look(
    'calm',
    'parted',
    { wide: 0.7, jaw: 0.6, flesh: 0.7, noseWide: 0.6, age: 0.5 },
    { brows: 0.8, ruddy: 0.5 }
  ),
  'meadow-post': look('warm', 'bob', { wide: 0.5, flesh: 0.8, noseTip: 0.4, lips: 0.4, age: 0.3 }),
  'meadow-traveller': look(
    'thoughtful',
    'waves',
    { wide: -0.5, bone: 0.7, flesh: -0.2, noseLong: 0.3, lips: 0.4 },
    { brows: 0.1 }
  ),
  'millbrook-grain': look(
    'tired',
    'swept',
    { wide: 0.8, flesh: 0.8, noseWide: 1, noseLong: 0.4, ridge: 0.5, age: 0.9 },
    { brows: 1, ruddy: 0.9 }
  ),
  'south-grain': look(
    'amused',
    'tousled',
    { wide: 0.5, jaw: 0.8, noseLong: 0.4, noseBridge: 0.8, ridge: 0.5, mouthWide: 0.5 },
    { brows: 1 }
  ),
};

const CUTS: Readonly<
  Record<WorkerAppearance['bodyType'], Record<WorkerAppearance['hairStyle'], readonly HairCut[]>>
> = {
  masculine: {
    bald: ['bare'],
    short: ['crop', 'parted', 'quiff'],
    medium: ['tousled', 'swept', 'parted'],
    curly: ['curls', 'afro', 'curls'],
    ponytail: ['ponytail'],
  },
  feminine: {
    bald: ['crop'],
    short: ['pixie', 'crop', 'pixie'],
    medium: ['bob', 'waves', 'bun'],
    curly: ['afro', 'waves', 'curls'],
    ponytail: ['ponytail', 'bun', 'ponytail'],
  },
};
const REST: readonly Mood[] = [
  'calm',
  'warm',
  'thoughtful',
  'cheerful',
  'tired',
  'keen',
  'proud',
  'amused',
  'dour',
  'worried',
  'dreamy',
];

/** A face for somebody nobody wrote one for, drawn from what they already look like. */
export function faceFor(a: WorkerAppearance): FaceLook {
  let hash = 2166136261;
  const key = `${a.skinTone}${a.hairColor}${a.eyeColor}${a.uniformColor}${a.pantsColor}${a.heightScale}${a.bodyScale}${a.hairStyle}`;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  const draw = () => {
    // One step of a xorshift: the same person always draws the same face.
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    hash >>>= 0;
    return hash / 4294967296;
  };
  const spread = (reach = 1) => (draw() + draw() - 1) * 1.3 * reach;
  // Grey hair goes with a face that has seen as much of the weather.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(a.hairColor.slice(i, i + 2), 16));
  const grey = Math.max(r, g, b) - Math.min(r, g, b) < 34 && r + g + b > 300;
  const man = a.bodyType === 'masculine';
  const heavy = a.build
    ? ({ stout: 0.8, portly: 0.9, round: 0.9, broad: 0.4, sturdy: 0.3 }[a.build as string] ?? -0.5)
    : 0;
  const cuts = CUTS[a.bodyType][a.hairStyle];
  return {
    mood: REST[Math.floor(draw() * REST.length)],
    cut: cuts[Math.floor(draw() * cuts.length)],
    shape: {
      wide: heavy * 0.6 + spread(0.7),
      jaw: spread(),
      chin: spread(0.9),
      chinOut: spread(0.7),
      bone: spread(),
      flesh: heavy + spread(0.6),
      noseLong: spread(),
      noseWide: spread(),
      noseBridge: Math.max(-0.4, spread(1.1)),
      noseTip: spread(0.8),
      ridge: man ? spread(0.8) : spread(0.4) - 0.2,
      lips: spread(),
      mouthWide: spread(0.8),
      age: grey ? 0.6 + 0.35 * draw() : 0.35 * draw() * draw(),
    },
    brows: man ? 0.5 + spread(0.6) : spread(0.4),
    ruddy: 0.2 + 0.6 * draw() * draw(),
    stubble: man && draw() > 0.6 ? 0.45 : 0,
  };
}
