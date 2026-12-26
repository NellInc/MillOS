/**
 * The valley's kinds of tree: what each looks like, and how each is lightened
 * with distance. The hues are the means of the baked trees' own pictures, and
 * their lightness is that of a real leaf, which gives back a tenth to a fifth
 * of the light: at the pictures' own values a sunlit crown glowed lime.
 */

import type { LeafDress, LevelRecipe } from './treeLevels';

export type BakedTree =
  | 'ptgEnglishOak'
  | 'ptgEnglishOakOld'
  | 'ptgEuropeanBeech'
  | 'ptgSilverBirch'
  | 'ptgSilverBirchTall'
  | 'ptgWeepingWillow'
  | 'ptgAppleTree'
  | 'ptgEuropeanRowan';

export type TreeKind =
  | 'oak'
  | 'oakOld'
  | 'beech'
  | 'birch'
  | 'birchTall'
  | 'willow'
  | 'apple'
  | 'rowan'
  | 'lime'
  | 'pollard';

export interface KindSpec {
  readonly baked: BakedTree | null;
  readonly dress: LeafDress;
  /** Under the tree and beside it. */
  readonly close: LevelRecipe;
  readonly near: LevelRecipe;
  readonly mid: LevelRecipe;
  readonly far: LevelRecipe;
}

const level = (
  sprays: number,
  spread: number,
  limbs: number,
  sides: readonly [number, number],
  rings: readonly [number, number]
): LevelRecipe => ({ sprays, spread, limbs, sides, rings });

const BROAD = {
  close: { ...level(2700, 0.98, 150, [12, 5], [9, 4]), twigs: true },
  near: { ...level(1250, 0.98, 54, [9, 4], [9, 4]), twigs: true },
  mid: level(290, 0.98, 9, [6, 4], [6, 3]),
  far: level(58, 0.95, 3, [5, 3], [4, 2]),
};
const LIGHT = {
  close: { ...level(1800, 1.02, 110, [10, 4], [9, 4]), twigs: true },
  near: { ...level(820, 1.02, 40, [8, 4], [9, 3]), twigs: true },
  mid: level(210, 1.0, 6, [6, 3], [6, 3]),
  far: level(44, 0.95, 1, [5, 3], [4, 2]),
};

export const TREE_KINDS: Record<TreeKind, KindSpec> = {
  oak: {
    baked: 'ptgEnglishOak',
    dress: {
      cells: ['broad', 'broadLoose'],
      low: '#40582a',
      high: '#5c733d',
      bark: '#676052',
      habit: 'out',
    },
    ...BROAD,
  },
  oakOld: {
    baked: 'ptgEnglishOakOld',
    dress: {
      cells: ['broad', 'broadLoose'],
      low: '#3d5328',
      high: '#586e3a',
      bark: '#726d5f',
      habit: 'out',
    },
    ...BROAD,
  },
  beech: {
    baked: 'ptgEuropeanBeech',
    dress: {
      cells: ['heart', 'broad'],
      low: '#365322',
      high: '#546e32',
      bark: '#86867b',
      skin: 'smooth',
      habit: 'out',
    },
    ...BROAD,
  },
  birch: {
    baked: 'ptgSilverBirch',
    dress: {
      cells: ['birch'],
      low: '#567033',
      high: '#6e864b',
      bark: '#d6d3c8',
      skin: 'birch',
      habit: 'out',
    },
    ...LIGHT,
  },
  birchTall: {
    baked: 'ptgSilverBirchTall',
    dress: {
      cells: ['birch'],
      low: '#567033',
      high: '#6e864b',
      bark: '#d8d8cf',
      skin: 'birch',
      habit: 'out',
    },
    ...LIGHT,
  },
  willow: {
    baked: 'ptgWeepingWillow',
    dress: { cells: ['willow'], low: '#4c5e30', high: '#697848', bark: '#5c4f42', habit: 'hang' },
    close: { ...level(2100, 0.86, 120, [12, 5], [9, 5]), arches: [28, 9] },
    near: { ...level(900, 0.86, 26, [9, 4], [9, 5]), arches: [28, 8] },
    mid: { ...level(230, 0.86, 8, [6, 3], [6, 3]), arches: [9, 5] },
    far: { ...level(52, 0.84, 3, [5, 3], [4, 2]), arches: [5, 3] },
  },
  apple: {
    baked: 'ptgAppleTree',
    dress: {
      cells: ['broadLoose', 'heart'],
      low: '#3f582b',
      high: '#5a713f',
      bark: '#655a50',
      habit: 'out',
    },
    ...LIGHT,
  },
  rowan: {
    baked: 'ptgEuropeanRowan',
    dress: { cells: ['rowan'], low: '#3a5229', high: '#566b3b', bark: '#7f8376', habit: 'out' },
    ...LIGHT,
  },
  lime: {
    baked: null,
    dress: { cells: ['heart'], low: '#415f2c', high: '#657f44', bark: '#5a564e', habit: 'out' },
    close: level(2900, 0.98, 170, [12, 5], [9, 4]),
    near: level(1400, 0.98, 60, [9, 4], [9, 3]),
    mid: BROAD.mid,
    far: BROAD.far,
  },
  pollard: {
    baked: null,
    dress: { cells: ['whip'], low: '#586a40', high: '#707e55', bark: '#514d45', habit: 'up' },
    close: level(950, 0.8, 47, [14, 6], [7, 6]),
    near: level(420, 0.8, 40, [10, 5], [7, 4]),
    mid: level(130, 0.86, 12, [7, 3], [7, 2]),
    far: level(38, 0.98, 1, [6, 3], [7, 2]),
  },
};
