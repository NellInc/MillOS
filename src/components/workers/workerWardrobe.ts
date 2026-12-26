/**
 * CLOTH AND COLOUR (art entry C7): trousers that are not all near black, and the
 * courier in a cap and jacket with a satchel in place of the hall's hard hat and
 * vest. Data only, laid over the cast's looks (workerCast.ts) at the end of
 * `getWorkerAppearance`. Looks, never a figure about a person.
 */
import * as THREE from 'three';
import type { WorkerAppearance } from './workerTypes';

/** Working cloth for legs: moleskin, drill, corduroy, washed denim, canvas. */
const TROUSERS: Readonly<Record<string, string>> = {
  'mill-operator-west': '#6e6557',
  'mill-operator-east': '#5b7391',
  'mill-engineer': '#8a7a5c',
  'mill-quality': '#6d7f92',
  'mill-packer': '#93805f',
  'mill-supervisor': '#6b7079',
  'mill-packing-quiet': '#77865f',
  'mill-forklift-shipping': '#84714f',
  'mill-forklift-receiving': '#5f7a8f',
  'mill-quality-bench': '#7a7f63',
  'mill-west-round': '#8b7a5a',
  'mill-west-relief': '#5d7796',
  'mill-east-round': '#7d8468',
  'mill-east-relief': '#8f7650',
  'gallery--1': '#7b7768',
  'gallery-1': '#5f7488',
  'village-courier': '#7c7a72',
  'village-baker': '#7f7363',
  'daily-loaf': '#75695c',
  'village-shopkeeper': '#7a7288',
  'village-gardener': '#8a7650',
  'village-neighbour': '#5f7c9c',
  'bus-arriving': '#87775c',
  'bus-departing': '#6d7682',
  'village-hall-clerk': '#6f6a7c',
  'village-hall-officer': '#676d79',
  'meadow-bread': '#7f7689',
  'meadow-fruit': '#6d8068',
};

const hsl = { h: 0, s: 0, l: 0 };
const cloth = new THREE.Color();
/** Anybody else's: the same dye after a few summers, light enough to have folds. */
export function washedCloth(dye: string): string {
  cloth.set(dye).getHSL(hsl, THREE.SRGBColorSpace);
  const l = hsl.l >= 0.4 ? hsl.l : 0.36 + hsl.l * 0.16;
  cloth.setHSL(hsl.h, Math.min(hsl.s, 0.3), l, THREE.SRGBColorSpace);
  return `#${cloth.getHexString()}`;
}

/** What gloves are made of here: thin blue ones over the laboratory's cuff, tan hide elsewhere. */
export const gloveCloth = (a: Pick<WorkerAppearance, 'hasLabCoat' | 'coatColor'>) =>
  a.hasLabCoat && !a.coatColor ? '#5f9fbd' : '#bf935a';
export const GLOVE_BINDING = '#3d4a4c';

const COURIER: Partial<WorkerAppearance> = {
  hasHardHat: false,
  hasVest: false,
  hasSafetyGlasses: false,
  hasHearingProtection: false,
  hasGloves: false,
  hasLabCoat: true,
  coatCut: 'jacket',
  coatColor: '#3f6c92',
  uniformColor: '#d9cdb0',
  hat: { cut: 'cap', dye: '#34566f' },
  bag: { cut: 'satchel', dye: '#a5673a' },
};

export function dressForWork(appearance: WorkerAppearance, role: string, id: string): void {
  if (role === 'Logistics') Object.assign(appearance, COURIER);
  // A blue shirt, so that the linen over it reads as an apron.
  if (role === 'Baker') appearance.uniformColor = '#8fa9bd';
  appearance.pantsColor = Object.hasOwn(TROUSERS, id)
    ? TROUSERS[id]
    : washedCloth(appearance.pantsColor);
}

/** What a shirt is made with: a collar wherever no scarf, vest, coat or bib lies over it. */
export const shirtCut = (a: WorkerAppearance) => ({
  vest: a.hasVest,
  collar:
    !a.coachRole &&
    !a.hasVest &&
    !a.apron &&
    (a.hasHardHat ||
      a.kerchief === null ||
      a.workAction === 'garden' ||
      a.workAction === 'stocktake'),
});
