/**
 * The three crews of the change of shift (art entry C9): eighteen looks chosen by
 * hand. No names and nothing said of anybody; a crew is only who walks together.
 *
 * On the way they wear their own clothes, by the season of the valley's year: in
 * late summer a jacket and a cap, in winter a long coat, a knitted hat and a scarf.
 * The two who hand a mill over are at work, in the mill's own clothes.
 */
import { artOn } from '../../runtime/artSwitches';
import type { Season } from '../../simulation/valleySeason';
import type { FaceLook } from '../workers/face/faceLooks';
import { getWorkerAppearance, type WorkerAppearance } from '../workers/workerTypes';

type Look = Partial<WorkerAppearance>;
interface Member {
  readonly body: Look;
  readonly figure?: Pick<Look, 'build' | 'stoop' | 'beard'>;
  readonly face?: FaceLook;
  /** The coat's cloth, whether it is a long one all year, the cap or hat, the scarf, the bag. */
  readonly coat: string;
  readonly long?: true;
  readonly cap?: string;
  readonly knit: string;
  readonly bobble?: string;
  readonly scarf: string;
  /** Wears the scarf in every season but summer. */
  readonly bag?: NonNullable<WorkerAppearance['bag']>;
}

const satchel = (dye: string) => ({ cut: 'satchel', dye }) as const;
const rucksack = (dye: string) => ({ cut: 'rucksack', dye }) as const;

const CREWS: readonly (readonly Member[])[] = [
  [
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#e4b399',
        hairColor: '#4a3324',
        hairStyle: 'short',
        eyeColor: '#4b5f73',
        uniformColor: '#c9c1ab',
        pantsColor: '#39414c',
        heightScale: 1.04,
        bodyScale: 1.03,
        likeness: [9, 3, 4, 1.5],
      },
      figure: { build: 'broad', beard: 'short' },
      coat: '#2b3f5c',
      cap: '#6f6a5e',
      knit: '#8a3b2c',
      scarf: '#c8923a',
      bag: satchel('#7b4a2a'),
    },
    {
      body: {
        bodyType: 'feminine',
        skinTone: '#8a5a41',
        hairColor: '#1d1512',
        hairStyle: 'curly',
        eyeColor: '#2f2119',
        uniformColor: '#e6dcc6',
        pantsColor: '#33485a',
        heightScale: 1,
        bodyScale: 1,
      },
      coat: '#a63f2c',
      knit: '#d9a441',
      scarf: '#2d6a6a',
      bag: rucksack('#4d5a35'),
    },
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#c99e85',
        hairColor: '#b9b4a9',
        hairStyle: 'short',
        moustache: 'natural',
        eyeColor: '#3d3a33',
        uniformColor: '#8b9aa6',
        pantsColor: '#4a4236',
        heightScale: 0.99,
        bodyScale: 1.02,
        likeness: [7, 2, 6, 2.2],
      },
      figure: { build: 'stout', stoop: 0.05 },
      coat: '#5b4a35',
      long: true,
      cap: '#4a4d46',
      knit: '#3f5d49',
      scarf: '#8e3425',
      bag: satchel('#4a3a2b'),
    },
    {
      body: {
        bodyType: 'feminine',
        skinTone: '#f2cbb5',
        hairColor: '#8a4a20',
        hairStyle: 'ponytail',
        eyeColor: '#54724f',
        uniformColor: '#cfd6cf',
        pantsColor: '#4b4a5e',
        heightScale: 1.03,
        bodyScale: 0.98,
      },
      figure: { build: 'rangy' },
      coat: '#3f6b54',
      knit: '#f0e4c8',
      bobble: '#c0503a',
      scarf: '#d8643c',
      bag: satchel('#a56a34'),
    },
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#80523d',
        hairColor: '#15110f',
        hairStyle: 'short',
        eyeColor: '#241a15',
        uniformColor: '#d8c9a6',
        pantsColor: '#2f3947',
        heightScale: 1.05,
        bodyScale: 0.99,
        likeness: [4, 2, 5, 1.2],
      },
      figure: { build: 'rangy' },
      coat: '#c08a2e',
      knit: '#2f5d7c',
      scarf: '#5b2f4a',
      bag: rucksack('#2f4a66'),
    },
    {
      body: {
        bodyType: 'feminine',
        skinTone: '#d3a080',
        hairColor: '#3a2417',
        hairStyle: 'medium',
        eyeColor: '#4a3826',
        heightScale: 0.99,
        bodyScale: 1.01,
      },
      coat: '#2f5d7c',
      knit: '#a9483d',
      scarf: '#c8923a',
    },
  ],
  [
    {
      body: {
        bodyType: 'feminine',
        skinTone: '#bc876d',
        hairColor: '#2b1b14',
        hairStyle: 'medium',
        eyeColor: '#35231b',
        uniformColor: '#ddd3bd',
        pantsColor: '#3b4654',
        heightScale: 0.98,
        bodyScale: 1.02,
      },
      figure: { build: 'stout' },
      coat: '#6b4a78',
      knit: '#e3c98a',
      scarf: '#c8923a',
      bag: satchel('#5c3626'),
    },
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#f2cbb5',
        hairColor: '#a2632f',
        hairStyle: 'short',
        eyeColor: '#5a7a86',
        uniformColor: '#7f90a0',
        pantsColor: '#4c4337',
        heightScale: 1.06,
        bodyScale: 0.99,
        likeness: [6, 5, 2, 1.8],
      },
      figure: { build: 'rangy', beard: 'short' },
      coat: '#4c5f3a',
      cap: '#7a5f3e',
      knit: '#b85a2e',
      scarf: '#2f5d7c',
      bag: rucksack('#8a6a3c'),
    },
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#b77d60',
        hairColor: '#1c1512',
        hairStyle: 'short',
        moustache: 'neat',
        eyeColor: '#2c211b',
        uniformColor: '#c4b796',
        pantsColor: '#333c49',
        heightScale: 1,
        bodyScale: 1.04,
        likeness: [10, 3, 5, 1.4],
      },
      figure: { build: 'broad' },
      coat: '#33414f',
      long: true,
      cap: '#59503f',
      knit: '#4a5d6b',
      scarf: '#b8472f',
      bag: satchel('#6b4424'),
    },
    {
      body: {
        bodyType: 'feminine',
        skinTone: '#f5d0c5',
        hairColor: '#d5cfc2',
        hairStyle: 'short',
        eyeColor: '#5b7285',
        uniformColor: '#e8e0cd',
        pantsColor: '#55505f',
        heightScale: 0.97,
        bodyScale: 0.99,
      },
      coat: '#b8653a',
      cap: '#8a8272',
      knit: '#5d7a5a',
      scarf: '#2d6a6a',
      bag: satchel('#3d4a3a'),
    },
    {
      body: {
        bodyType: 'feminine',
        skinTone: '#80523d',
        hairColor: '#17110f',
        hairStyle: 'ponytail',
        eyeColor: '#241a15',
        uniformColor: '#d2a35a',
        pantsColor: '#2f3d52',
        heightScale: 1.04,
        bodyScale: 0.98,
      },
      figure: { build: 'rangy' },
      coat: '#2f7080',
      knit: '#d8643c',
      scarf: '#e6c98a',
      bag: rucksack('#8e3425'),
    },
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#8a5a41',
        hairColor: '#191310',
        hairStyle: 'short',
        eyeColor: '#2a1f18',
        heightScale: 1.03,
        bodyScale: 1.02,
        likeness: [8, 2, 4, 1.4],
      },
      figure: { build: 'broad', beard: 'short' },
      coat: '#5b4a35',
      knit: '#3f5d49',
      scarf: '#8e3425',
    },
  ],
  [
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#8a5a41',
        hairColor: '#201713',
        hairStyle: 'curly',
        eyeColor: '#2c1f17',
        uniformColor: '#b9c3b0',
        pantsColor: '#3d4048',
        heightScale: 1.01,
        bodyScale: 1.01,
        likeness: [5, 3, 6, 1.6],
      },
      coat: '#8c5a2e',
      knit: '#2d6a6a',
      scarf: '#e0b04a',
      bag: rucksack('#36506b'),
    },
    {
      body: {
        bodyType: 'feminine',
        skinTone: '#e4b399',
        hairColor: '#c59a5b',
        hairStyle: 'medium',
        eyeColor: '#506f83',
        uniformColor: '#d9d0b8',
        pantsColor: '#41435a',
        heightScale: 1.01,
        bodyScale: 1,
      },
      coat: '#35598a',
      knit: '#a63f2c',
      bobble: '#f0e4c8',
      scarf: '#f0dcae',
      bag: satchel('#8a5a34'),
    },
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#f0c9b4',
        hairColor: '#8f8a80',
        hairStyle: 'bald',
        moustache: 'swept',
        eyeColor: '#4e6273',
        uniformColor: '#a9b4b8',
        pantsColor: '#4a4034',
        heightScale: 0.98,
        bodyScale: 1.05,
        likeness: [11, 4, 5, 2],
      },
      figure: { build: 'stout', stoop: 0.04 },
      coat: '#3b4a3f',
      long: true,
      cap: '#5f4b36',
      knit: '#7b4a5a',
      scarf: '#c8923a',
      bag: satchel('#5a4630'),
    },
    {
      body: {
        bodyType: 'feminine',
        skinTone: '#bd8463',
        hairColor: '#241a16',
        hairStyle: 'curly',
        eyeColor: '#35231b',
        uniformColor: '#e9e2cf',
        pantsColor: '#2f3d52',
        heightScale: 1.02,
        bodyScale: 1.02,
      },
      coat: '#c0502f',
      knit: '#33414f',
      scarf: '#5d9a8a',
      bag: rucksack('#5b4a35'),
    },
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#d3a080',
        hairColor: '#5a3b22',
        hairStyle: 'short',
        eyeColor: '#4b5c43',
        uniformColor: '#c8bda4',
        pantsColor: '#364152',
        heightScale: 1.05,
        bodyScale: 1,
        likeness: [6, 2, 3, 1.5],
      },
      figure: { build: 'rangy', beard: 'short' },
      coat: '#4a5a72',
      cap: '#6b5a44',
      knit: '#c8923a',
      scarf: '#7b2f2a',
      bag: satchel('#6b4424'),
    },
    {
      body: {
        bodyType: 'masculine',
        skinTone: '#e4b399',
        hairColor: '#7a4a28',
        hairStyle: 'short',
        eyeColor: '#54707a',
        heightScale: 1,
        bodyScale: 1,
        likeness: [7, 3, 5, 1.7],
      },
      coat: '#4c5f3a',
      knit: '#b85a2e',
      scarf: '#2f5d7c',
    },
  ],
];

const WARM: Readonly<Record<Season, 0 | 1 | 2>> = {
  summer: 0,
  spring: 0,
  autumn: 1,
  winter: 2,
};

/** Somebody of a crew, dressed for the way in or home, or at the mill. */
export function crewLook(
  crew: number,
  place: number,
  season: Season,
  atWork: boolean
): WorkerAppearance {
  const member = CREWS[crew][place];
  const { body, figure, coat, long, cap, knit, bobble, scarf, bag } = member;
  const id = `shift-${crew}-${place}`;
  const figured = artOn('C8') ? figure : undefined;
  if (atWork)
    return { ...getWorkerAppearance('Operator', '#4f7a8c', id), ...body, ...figured, tool: 'none' };
  const warm = WARM[season];
  // The short sleeves of summer still show it is not yet cold: half of them go bareheaded.
  const hat =
    warm === 2 || (warm === 1 && !cap)
      ? ({ cut: 'knit', dye: knit, bobble } as const)
      : cap
        ? ({ cut: 'cap', dye: cap } as const)
        : undefined;
  return {
    ...getWorkerAppearance('Resident', body.uniformColor ?? '#c9c1ab', id),
    ...body,
    ...figured,
    tool: 'none',
    hasLabCoat: true,
    coatColor: coat,
    coatCut: long || (warm === 2 && place % 2 === 1) ? undefined : 'jacket',
    // A scarf in the cold; in the mild half of the year only a neckerchief here and there.
    kerchief: warm > 0 || place % 2 === 0 ? scarf : null,
    hat,
    bag,
  };
}
