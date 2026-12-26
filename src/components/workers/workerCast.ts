/**
 * The cast (C8): a look chosen by hand for everybody who lives in the valley or
 * works at the mill, by their id. Data only: nothing of three or the scene.
 *
 * Looks, never figures about a person (D-008, D-100), and everybody keeps the
 * work, kit, aids and agreements they had (D-058). People at a wheel, a desk or
 * on wheels keep their stature, because their seat was fitted to it. For the rest,
 * height and width stay within a few hundredths of each other: the figure
 * (workerBuild.ts) makes somebody wide or narrow, and a limb that swings through
 * uneven scales would change its length.
 */
import { artOn } from '../../runtime/artSwitches';
import type { WorkerAppearance } from './workerTypes';

export type CastLook = Partial<
  Pick<
    WorkerAppearance,
    | 'bodyType'
    | 'build'
    | 'stoop'
    | 'beard'
    | 'moustache'
    | 'coatColor'
    | 'hasLabCoat'
    | 'hasVest'
    | 'hasGloves'
    | 'uniformColor'
    | 'pantsColor'
    | 'skinTone'
    | 'hairColor'
    | 'hairStyle'
    | 'eyeColor'
    | 'heightScale'
    | 'bodyScale'
    | 'likeness'
    | 'apron'
    | 'flour'
  >
>;

/** B4: the packing crew's canvas aprons, blue so that the flour shows. */
const packingApron = (cloth: string, flour: number): CastLook =>
  artOn('B4') ? { apron: cloth, flour } : {};

export const CAST: Readonly<Record<string, CastLook>> = {
  // --- The hall ---------------------------------------------------------------
  // The old miller: forty years at the rolls, white beard, brown warehouse coat.
  'mill-operator-west': {
    build: 'stout',
    stoop: 0.17,
    beard: 'full',
    moustache: 'natural',
    hasLabCoat: true,
    coatColor: '#8a6a45',
    pantsColor: '#3b3a3c',
    skinTone: '#e3ad93',
    hairColor: '#e9e5da',
    hairStyle: 'short',
    eyeColor: '#3f576a',
    heightScale: 0.97,
    bodyScale: 1.03,
    likeness: [11, 2, 8, 2.4],
  },
  // Carried sacks before the belts came, and still stands like it.
  'mill-operator-east': {
    build: 'broad',
    stoop: -0.03,
    beard: 'short',
    moustache: 'natural',
    skinTone: '#80523d',
    hairColor: '#17130f',
    hairStyle: 'short',
    eyeColor: '#2c211b',
    uniformColor: '#3d5f63',
    pantsColor: '#2f3a4c',
    heightScale: 1.06,
    bodyScale: 1.07,
    likeness: [10, 5, 3, 1.4],
  },
  // Long and quick, red hair tied high.
  'mill-engineer': {
    build: 'rangy',
    stoop: -0.03,
    skinTone: '#f0cdb9',
    hairColor: '#8f3d1c',
    hairStyle: 'ponytail',
    eyeColor: '#4e6b52',
    heightScale: 1.08,
    bodyScale: 1.01,
    likeness: [-8, 3, 6, 1.5],
  },
  'mill-quality': {
    build: 'round',
    stoop: 0.05,
    skinTone: '#c48f74',
    hairColor: '#8d8780',
    hairStyle: 'medium',
    eyeColor: '#4a3626',
    pantsColor: '#4b4f5a',
    heightScale: 0.96,
    bodyScale: 0.97,
    likeness: [9, -3, 8, -1.2],
  },
  // The tallest in the hall, all elbows.
  'mill-packer': {
    build: 'lean',
    stoop: 0.09,
    moustache: 'natural',
    skinTone: '#f0c4b0',
    hairColor: '#a9582a',
    hairStyle: 'curly',
    eyeColor: '#577083',
    uniformColor: '#7a5a3c',
    pantsColor: '#4c4a44',
    heightScale: 1.1,
    bodyScale: 1.03,
    likeness: [-7, 6, -6, 1.4],
    ...packingApron('#48699b', 1),
  },
  // Grey, large and upright, thumbs never far from the belt.
  'mill-supervisor': {
    build: 'portly',
    stoop: -0.05,
    moustache: 'swept',
    skinTone: '#d79c80',
    hairColor: '#a39e97',
    hairStyle: 'short',
    eyeColor: '#3d3026',
    uniformColor: '#3f5878',
    pantsColor: '#2c2f38',
    heightScale: 1.05,
    bodyScale: 1.05,
    likeness: [10, -2, 7, 1.8],
  },
  // Small and neat; keeps to the quiet end of the packing line.
  'mill-packing-quiet': {
    build: 'slight',
    stoop: 0.03,
    moustache: 'neat',
    skinTone: '#e8c0a0',
    hairColor: '#1c1613',
    hairStyle: 'medium',
    eyeColor: '#33251b',
    uniformColor: '#4f6b57',
    pantsColor: '#3e4658',
    heightScale: 0.92,
    bodyScale: 0.93,
    likeness: [-6, -3, 5, -1],
    ...packingApron('#48699b', 0.8),
  },
  // The two at the wheel: their cabs were fitted to their stature.
  'mill-forklift-shipping': {
    build: 'broad',
    beard: 'short',
    moustache: 'natural',
    skinTone: '#e6b195',
    hairColor: '#8a4a22',
    hairStyle: 'short',
    eyeColor: '#4c6a7d',
    likeness: [9, 6, 2, 1.2],
  },
  'mill-forklift-receiving': {
    build: 'lean',
    moustache: 'neat',
    skinTone: '#a86f50',
    hairColor: '#1b1512',
    hairStyle: 'short',
    eyeColor: '#2e2118',
    likeness: [-7, 4, -4, 1.6],
  },
  // On wheels at the bench: strong arms, a dark beard.
  'mill-quality-bench': {
    build: 'broad',
    beard: 'short',
    moustache: 'natural',
    skinTone: '#b77d60',
    hairColor: '#241a15',
    hairStyle: 'curly',
    eyeColor: '#33241a',
    pantsColor: '#3c4250',
    likeness: [6, 3, 4, 1.5],
  },
  // --- The rounds -------------------------------------------------------------
  'mill-west-round': {
    build: 'slight',
    stoop: 0.08,
    beard: 'chin',
    moustache: 'neat',
    skinTone: '#dcae90',
    hairColor: '#5b3a22',
    hairStyle: 'medium',
    eyeColor: '#4d5b3c',
    heightScale: 0.98,
    bodyScale: 0.97,
    likeness: [-8, 5, 4, 1],
  },
  'mill-west-relief': {
    build: 'sturdy',
    stoop: 0,
    skinTone: '#ecc3ac',
    hairColor: '#2b1f19',
    hairStyle: 'short',
    eyeColor: '#566f83',
    heightScale: 0.98,
    bodyScale: 1.02,
    likeness: [8, 2, 2, 0.8],
  },
  'mill-east-round': {
    build: 'rangy',
    stoop: 0.03,
    moustache: 'clean',
    skinTone: '#6f4533',
    hairColor: '#14100e',
    hairStyle: 'curly',
    eyeColor: '#271c16',
    heightScale: 1.06,
    bodyScale: 1,
    likeness: [-4, 6, 6, 1.6],
  },
  'mill-east-relief': {
    build: 'sturdy',
    skinTone: '#8d5b44',
    hairColor: '#1d1512',
    hairStyle: 'ponytail',
    eyeColor: '#2f2019',
    likeness: [2, -3, 8, 0.4],
  },
  // --- The booth over the hall: seated at their desks ---------------------------
  'gallery--1': {
    build: 'round',
    beard: 'short',
    moustache: 'natural',
    likeness: [10, 1, 7, 1.6],
  },
  'gallery-1': { build: 'slight', likeness: [-6, 2, 5, 0.6] },
  // --- The valley --------------------------------------------------------------
  // Out with the handcart in all weathers.
  'village-courier': {
    build: 'sturdy',
    stoop: 0.03,
    skinTone: '#dba98d',
    hairColor: '#6e2f1a',
    hairStyle: 'short',
    eyeColor: '#50663f',
    heightScale: 0.97,
    bodyScale: 1.02,
    likeness: [7, 4, 5, 1],
  },
  'village-baker': {
    build: 'round',
    stoop: 0.04,
    skinTone: '#e2ad94',
    hairColor: '#c2924f',
    hairStyle: 'ponytail',
    eyeColor: '#57672e',
    heightScale: 0.96,
    bodyScale: 1.02,
    likeness: [9, -4, 8, -1.6],
  },
  // The other baker, behind the counter of the Daily Loaf.
  'daily-loaf': {
    bodyType: 'masculine',
    build: 'portly',
    stoop: 0.03,
    beard: 'short',
    moustache: 'swept',
    skinTone: '#e0a98d',
    hairColor: '#5c4636',
    hairStyle: 'bald',
    eyeColor: '#4b5f72',
    heightScale: 0.99,
    bodyScale: 1.03,
    likeness: [10, -1, 7, 2],
  },
  'village-shopkeeper': {
    build: 'lean',
    stoop: 0.1,
    moustache: 'swept',
    skinTone: '#ecc2ae',
    hairColor: '#9d9890',
    hairStyle: 'short',
    eyeColor: '#435979',
    pantsColor: '#3e384b',
    heightScale: 1.04,
    bodyScale: 0.98,
    likeness: [-6, 6, -5, 1.8],
  },
  // The oldest: bent to the beds for sixty years.
  'village-gardener': {
    build: 'slight',
    stoop: 0.24,
    beard: 'full',
    moustache: 'natural',
    skinTone: '#cf9474',
    hairColor: '#d8d3c8',
    hairStyle: 'curly',
    eyeColor: '#69472d',
    uniformColor: '#6d7a52',
    pantsColor: '#51483e',
    heightScale: 0.94,
    bodyScale: 0.96,
    likeness: [-3, 2, 3, 2],
  },
  'village-neighbour': {
    build: 'rangy',
    stoop: -0.04,
    skinTone: '#8a583f',
    hairColor: '#171210',
    hairStyle: 'curly',
    eyeColor: '#2c2019',
    uniformColor: '#a4663a',
    pantsColor: '#384558',
    heightScale: 1.07,
    bodyScale: 1,
    likeness: [-7, 3, 7, 1.2],
  },
  'village-cyclist': {
    build: 'lean',
    stoop: 0,
    skinTone: '#d8a688',
    hairColor: '#3c2519',
    hairStyle: 'ponytail',
    eyeColor: '#68432c',
    likeness: [-8, -3, 4, 0],
  },
  'bus-arriving': {
    build: 'broad',
    stoop: 0.02,
    beard: 'short',
    moustache: 'neat',
    skinTone: '#c08a68',
    hairColor: '#1f1713',
    hairStyle: 'short',
    eyeColor: '#3a2a1f',
    uniformColor: '#4a6076',
    pantsColor: '#4a4238',
    heightScale: 1.04,
    bodyScale: 1.03,
    likeness: [8, 4, 2, 1],
  },
  // Large, bald and unhurried.
  'bus-departing': {
    build: 'portly',
    stoop: 0.06,
    moustache: 'swept',
    skinTone: '#e4b197',
    hairColor: '#cfc9bd',
    hairStyle: 'bald',
    eyeColor: '#60331c',
    uniformColor: '#7b5a45',
    pantsColor: '#3e384b',
    heightScale: 0.99,
    bodyScale: 1.04,
    likeness: [11, -2, 8, 2],
  },
  'village-hall-clerk': {
    build: 'round',
    skinTone: '#a9704f',
    hairColor: '#1d1614',
    hairStyle: 'curly',
    eyeColor: '#35251c',
    uniformColor: '#8a4552',
    likeness: [8, -3, 7, -1],
  },
  'village-hall-officer': {
    build: 'lean',
    stoop: -0.03,
    moustache: 'neat',
    skinTone: '#e2b59c',
    hairColor: '#77706a',
    hairStyle: 'short',
    eyeColor: '#50677a',
    uniformColor: '#3f4c66',
    pantsColor: '#33363f',
    heightScale: 1.05,
    bodyScale: 0.99,
    likeness: [-5, 7, -3, 1.4],
  },
  // The market: loaves on one side, fruit on the other.
  'meadow-bread': {
    build: 'round',
    stoop: 0.12,
    skinTone: '#e7bda6',
    hairColor: '#b9b3aa',
    hairStyle: 'medium',
    eyeColor: '#54708a',
    uniformColor: '#7d5a78',
    pantsColor: '#4e4a58',
    heightScale: 0.92,
    bodyScale: 0.98,
    likeness: [9, -4, 8, 0.6],
  },
  'meadow-fruit': {
    build: 'sturdy',
    stoop: -0.02,
    skinTone: '#7b4d38',
    hairColor: '#17110f',
    hairStyle: 'short',
    eyeColor: '#2a1d17',
    uniformColor: '#c0862f',
    pantsColor: '#3c4a3e',
    heightScale: 1.05,
    bodyScale: 1.03,
    likeness: [3, 2, 8, 1],
  },
  // --- At a wheel, or in a seat of the coach -------------------------------------
  // Their colours are set for the light of the saloon (workerTypes.ts), so only the figure is here.
  'route-42-driver': { build: 'portly', moustache: 'swept' },
  'meadow-post': { build: 'round' },
  'meadow-traveller': { build: 'slight' },
  'millbrook-grain': {
    build: 'portly',
    moustache: 'natural',
    skinTone: '#d9997a',
    hairColor: '#c8c2b6',
    eyeColor: '#4d6577',
    likeness: [10, 1, 6, 2],
  },
  'south-grain': {
    build: 'broad',
    beard: 'short',
    moustache: 'natural',
    skinTone: '#a87152',
    hairColor: '#2a1c15',
    eyeColor: '#33241a',
    likeness: [6, 5, 3, 1.2],
  },
};
