/**
 * How the people of the market look (art entry C10), by id: chosen by hand and
 * laid over the look their role gives them. No names and nothing said of them.
 */
import { artOn } from '../../runtime/artSwitches';
import { getWorkerAppearance, type WorkerAppearance } from '../workers/workerTypes';
import { CASTLE_VISITOR_LOOKS } from './castleVisitors';

type Look = Partial<WorkerAppearance>;
interface Cast {
  readonly look: Look;
  /** Figure, stoop and beard need C8's tailoring. */
  readonly figure?: Pick<Look, 'build' | 'stoop' | 'beard'>;
}

const CAST: Readonly<Record<string, Cast>> = {
  ...CASTLE_VISITOR_LOOKS,
  // --- Behind the counters ------------------------------------------------------
  'market-greengrocer': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#8a5a41',
      hairColor: '#1a1512',
      hairStyle: 'short',
      moustache: 'natural',
      eyeColor: '#2c211b',
      uniformColor: '#d9d0b8',
      pantsColor: '#3a3f46',
      apron: '#4f7350',
      heightScale: 1.02,
      bodyScale: 1.05,
      likeness: [10, 4, 4, 1.6],
    },
    figure: { build: 'broad', beard: 'short' },
  },
  'market-breadseller': {
    look: {
      kerchief: '#2f5d7c',
      bodyType: 'feminine',
      skinTone: '#f0c9b4',
      hairColor: '#8f3d1c',
      hairStyle: 'ponytail',
      eyeColor: '#4e6b52',
      uniformColor: '#a9483d',
      pantsColor: '#41435a',
      apron: '#f2ead8',
      heightScale: 0.98,
      bodyScale: 1.01,
    },
    figure: { build: 'stout' },
  },
  'market-harvest': {
    look: {
      kerchief: '#8e3425',
      bodyType: 'masculine',
      skinTone: '#e0ab8d',
      hairColor: '#d9d4c8',
      hairStyle: 'short',
      moustache: 'neat',
      eyeColor: '#43586b',
      uniformColor: '#5d7391',
      pantsColor: '#4a4034',
      apron: '#b98246',
      heightScale: 1.0,
      bodyScale: 1.0,
      likeness: [9, 2, 7, 2.2],
    },
    figure: { build: 'rangy', stoop: 0.08 },
  },
  'market-cheesemonger': {
    look: {
      kerchief: null,
      bodyType: 'feminine',
      skinTone: '#bd8463',
      hairColor: '#241a16',
      hairStyle: 'medium',
      eyeColor: '#35231b',
      uniformColor: '#e9e2cf',
      pantsColor: '#2f3d52',
      apron: '#486c93',
    },
  },
  // --- In front of them -----------------------------------------------------------
  'market-shopper-west': {
    look: {
      kerchief: null,
      bodyType: 'feminine',
      skinTone: '#e4b399',
      hairColor: '#c59a5b',
      hairStyle: 'medium',
      eyeColor: '#506f83',
      uniformColor: '#c9973f',
      pantsColor: '#3c4a63',
      heightScale: 0.99,
      bodyScale: 0.96,
    },
  },
  'market-shopper-east': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#6f4632',
      hairColor: '#14110f',
      hairStyle: 'curly',
      moustache: 'clean',
      eyeColor: '#2a1e18',
      uniformColor: '#3f7f7a',
      pantsColor: '#4d4438',
      heightScale: 1.03,
      bodyScale: 0.99,
    },
  },
  'market-shopper-tall': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#d8a182',
      hairColor: '#5b3a20',
      hairStyle: 'short',
      moustache: 'clean',
      eyeColor: '#4a5b3e',
      uniformColor: '#8c3f4d',
      pantsColor: '#35373d',
      heightScale: 1.05,
      bodyScale: 0.98,
    },
    figure: { build: 'rangy' },
  },
  'market-shopper-elder': {
    look: {
      kerchief: '#c9a24b',
      bodyType: 'feminine',
      skinTone: '#efc7b2',
      hairColor: '#e4dfd6',
      hairStyle: 'curly',
      eyeColor: '#4d6076',
      uniformColor: '#6d5a8a',
      pantsColor: '#514a55',
      heightScale: 0.95,
      bodyScale: 1.0,
    },
    figure: { build: 'stout', stoop: 0.12 },
  },
  'market-shopper-bench': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#a56c4c',
      hairColor: '#8b8780',
      hairStyle: 'bald',
      moustache: 'natural',
      eyeColor: '#33251e',
      uniformColor: '#56704a',
      pantsColor: '#4a4238',
      heightScale: 0.99,
      bodyScale: 1.03,
    },
    figure: { stoop: 0.1, beard: 'full' },
  },
  // --- At their own work elsewhere --------------------------------------------------
  'taco-cook': {
    look: {
      kerchief: null,
      bodyType: 'feminine',
      skinTone: '#b67b58',
      hairColor: '#17120f',
      hairStyle: 'ponytail',
      eyeColor: '#2f2119',
      uniformColor: '#f1ece0',
      pantsColor: '#2e3440',
      apron: '#b8353b',
      heightScale: 0.93,
      bodyScale: 1.0,
    },
  },
  'taco-guest': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#e6b698',
      hairColor: '#4a3020',
      hairStyle: 'curly',
      moustache: 'neat',
      eyeColor: '#4b6a58',
      uniformColor: '#4d7ea3',
      pantsColor: '#46423d',
      heightScale: 1.03,
      bodyScale: 1.0,
    },
  },
  'pondside-server': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#d3a083',
      hairColor: '#84431f',
      hairStyle: 'short',
      moustache: 'swept',
      eyeColor: '#47705f',
      uniformColor: '#d8cdb6',
      pantsColor: '#3a3735',
      apron: '#2f5d5a',
      heightScale: 1.0,
      bodyScale: 1.0,
    },
    figure: { beard: 'short' },
  },
  'forge-smith': {
    look: {
      kerchief: '#3c4a56',
      bodyType: 'feminine',
      skinTone: '#c98f70',
      hairColor: '#2b1a12',
      hairStyle: 'ponytail',
      eyeColor: '#3a2c22',
      uniformColor: '#8b9399',
      pantsColor: '#3b3530',
      apron: '#6b4a30',
      heightScale: 1.03,
      bodyScale: 1.06,
    },
    figure: { build: 'broad' },
  },
  'school-teacher': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#7d5039',
      hairColor: '#1a1512',
      hairStyle: 'short',
      moustache: 'neat',
      eyeColor: '#2c211b',
      uniformColor: '#7f8f5c',
      pantsColor: '#4b3f36',
      heightScale: 1.02,
      bodyScale: 0.97,
    },
  },
  'lock-keeper': {
    look: {
      kerchief: null,
      bodyType: 'feminine',
      skinTone: '#e2b094',
      hairColor: '#b9b3a8',
      hairStyle: 'medium',
      eyeColor: '#4f6b80',
      uniformColor: '#2f4a6b',
      pantsColor: '#38393f',
      heightScale: 0.99,
      bodyScale: 1.02,
    },
  },
  'castle-keeper': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#c78f6d',
      hairColor: '#8d8880',
      hairStyle: 'short',
      moustache: 'swept',
      eyeColor: '#4a3a2b',
      uniformColor: '#2c4c86',
      pantsColor: '#e4dcc8',
      heightScale: 1.02,
      bodyScale: 1.05,
    },
    figure: { beard: 'short' },
  },
  'dock-hand': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#a87150',
      hairColor: '#17120f',
      hairStyle: 'short',
      eyeColor: '#2f241d',
      heightScale: 1.03,
      bodyScale: 1.04,
    },
  },
  'platform-case': {
    look: {
      kerchief: '#e0c07a',
      bodyType: 'feminine',
      skinTone: '#845640',
      hairColor: '#15110f',
      hairStyle: 'curly',
      eyeColor: '#2c1f19',
      uniformColor: '#b5533c',
      pantsColor: '#363b4a',
      heightScale: 1.0,
      bodyScale: 0.98,
    },
  },
  'platform-teller': {
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#e9bda3',
      hairColor: '#5a4a3c',
      hairStyle: 'short',
      moustache: 'neat',
      eyeColor: '#4b6277',
      uniformColor: '#6d6a58',
      pantsColor: '#33353c',
      heightScale: 1.01,
      bodyScale: 1.02,
    },
  },
  'platform-friend': {
    look: {
      kerchief: '#d9cdb6',
      bodyType: 'feminine',
      skinTone: '#f1cfbd',
      hairColor: '#6b4423',
      hairStyle: 'medium',
      eyeColor: '#5a7360',
      uniformColor: '#3f6f8c',
      pantsColor: '#4a4652',
      heightScale: 0.97,
      bodyScale: 0.97,
    },
  },
};

export function marketAppearance(role: string, id: string): WorkerAppearance {
  const cast = CAST[id];
  return {
    ...getWorkerAppearance(role, cast?.look.uniformColor ?? '#6b7a6a', id),
    ...cast?.look,
    ...(artOn('C8') ? cast?.figure : undefined),
  };
}
