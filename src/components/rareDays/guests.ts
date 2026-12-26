/**
 * WHO COMES TO A RARE DAY (art E18): neighbours, dressed by hand and by turn. No names,
 * nothing said of them, and none of them is in the mill's roster.
 */
import { artOn } from '../../runtime/artSwitches';
import { getWorkerAppearance, type WorkerAppearance } from '../workers/workerTypes';
import type { FlourTestState } from '../workers/flourTest';

export interface Guest {
  readonly id: string;
  readonly look: WorkerAppearance;
  /** Village metres, by the soles of the boots or the middle of the seat, and the way they face. */
  readonly at: readonly [x: number, z: number];
  readonly y?: number;
  readonly yaw: number;
  readonly seated?: boolean;
  /** Metres they are carried about `at`, on a roundabout. */
  readonly around?: number;
  /** The hours between which they are there. */
  readonly hours: readonly [from: number, until: number];
  readonly hands: (out: FlourTestState, seconds: number) => void;
}

/** Body, skin, hair, its cut, eyes, shirt, trousers, kerchief, height, breadth, then the rest. */
type Row = readonly [
  'm' | 'f',
  string,
  string,
  WorkerAppearance['hairStyle'],
  string,
  string,
  string,
  string | null,
  number,
  number,
  Partial<WorkerAppearance>?,
];
const CAP = (dye: string) => ({ hat: { cut: 'cap', dye } }) as const;
const LOOKS: readonly Row[] = [
  [
    'f',
    '#efc7b2',
    '#d8d2c6',
    'curly',
    '#4d6076',
    '#5b6f9c',
    '#4a4652',
    '#d9cdb6',
    0.95,
    1.0,
    { build: 'stout' },
  ],
  [
    'm',
    '#d8a182',
    '#8c8479',
    'short',
    '#4a5b3e',
    '#b98a44',
    '#3c3a35',
    null,
    1.0,
    1.05,
    { ...CAP('#6b6152'), moustache: 'swept', build: 'broad' },
  ],
  ['f', '#6f4632', '#14110f', 'curly', '#2a1e18', '#c9543f', '#33405a', null, 0.99, 0.98],
  [
    'm',
    '#8a5a41',
    '#1a1512',
    'short',
    '#2c211b',
    '#e2dac6',
    '#41464c',
    '#8e3425',
    1.03,
    1.0,
    { moustache: 'clean' },
  ],
  ['f', '#f1cfbd', '#8f3d1c', 'ponytail', '#4e6b52', '#3f7f6a', '#4d4438', null, 0.98, 0.97],
  [
    'm',
    '#e9bda3',
    '#5a3a22',
    'curly',
    '#4b6277',
    '#7a3f55',
    '#35373d',
    null,
    1.04,
    0.98,
    { build: 'rangy' },
  ],
  ['f', '#bd8463', '#241a16', 'medium', '#35231b', '#d9a441', '#3d3f58', null, 0.97, 1.0],
  [
    'm',
    '#efc9b0',
    '#d9d4c8',
    'bald',
    '#5a7360',
    '#54705c',
    '#4a4034',
    null,
    0.99,
    1.04,
    { build: 'stout', beard: 'short' },
  ],
  ['f', '#e2b094', '#b9b3a8', 'medium', '#4f6b80', '#8c5a86', '#3f4148', '#e0c07a', 0.96, 1.02],
  [
    'm',
    '#a87150',
    '#17120f',
    'short',
    '#2f241d',
    '#3f6f9c',
    '#3a3a3f',
    null,
    1.02,
    1.03,
    { moustache: 'neat' },
  ],
  ['f', '#e4b399', '#c59a5b', 'ponytail', '#506f83', '#efe0c4', '#6d4a3a', '#b03a30', 0.99, 0.96],
  [
    'm',
    '#c78f6d',
    '#2a211b',
    'medium',
    '#4a3a2b',
    '#a9682f',
    '#33404a',
    null,
    1.01,
    1.0,
    { beard: 'short' },
  ],
  ['f', '#845640', '#15110f', 'curly', '#2c1f19', '#e6cf9a', '#5c3440', null, 1.0, 0.99],
  [
    'm',
    '#e6b79c',
    '#a7643a',
    'short',
    '#50707e',
    '#d3d6cf',
    '#4b4a3c',
    '#2f5d7c',
    1.0,
    0.98,
    CAP('#4a4f45'),
  ],
];

/** A neighbour's looks; `figure` parts need C8's tailoring, hats and bags need nothing. */
export function neighbour(i: number, id: string, more: Partial<WorkerAppearance> = {}) {
  const row = LOOKS[i % LOOKS.length];
  const [body, skinTone, hairColor, hairStyle, eyeColor, uniformColor, pantsColor, kerchief] = row;
  const { build, stoop, beard, ...rest } = { ...row[10], ...more };
  return {
    ...getWorkerAppearance('Resident', uniformColor, id),
    bodyType: body === 'm' ? 'masculine' : 'feminine',
    skinTone,
    hairColor,
    hairStyle,
    eyeColor,
    uniformColor,
    pantsColor,
    kerchief,
    heightScale: row[8],
    bodyScale: row[9],
    tool: 'none',
    ...rest,
    ...(artOn('C8') ? { build, stoop, beard } : undefined),
  } as WorkerAppearance;
}
