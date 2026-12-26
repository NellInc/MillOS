/** How the people of the loaf's story look (art entry C13), by id: chosen by hand. No names. */
import { artOn } from '../../runtime/artSwitches';
import type { LoafPersonId } from '../../simulation/loafTrail';
import { getWorkerAppearance, type WorkerAppearance } from '../workers/workerTypes';

type Look = Partial<WorkerAppearance>;
const CAST: Readonly<
  Record<
    LoafPersonId,
    { role: string; look: Look; figure?: Pick<Look, 'build' | 'stoop' | 'beard'> }
  >
> = {
  'loaf-carrier': {
    role: 'Resident',
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#7a4d37',
      hairColor: '#1b1613',
      hairStyle: 'short',
      moustache: 'neat',
      eyeColor: '#2c211b',
      uniformColor: '#4a6f8c',
      pantsColor: '#3b3f45',
      heightScale: 1.03,
      bodyScale: 1.04,
    },
    figure: { build: 'broad' },
  },
  'loaf-hand': {
    role: 'Stallholder',
    look: {
      kerchief: '#b0596a',
      bodyType: 'feminine',
      skinTone: '#e8bda3',
      hairColor: '#4a2a18',
      hairStyle: 'ponytail',
      eyeColor: '#46604f',
      uniformColor: '#eee7d8',
      pantsColor: '#3e4658',
      apron: '#f6f1e6',
      heightScale: 1.0,
      bodyScale: 1.02,
    },
  },
  'loaf-garden': {
    role: 'Resident',
    look: {
      kerchief: null,
      bodyType: 'feminine',
      skinTone: '#a9714f',
      hairColor: '#2a1c14',
      hairStyle: 'medium',
      eyeColor: '#3a281e',
      uniformColor: '#c4573f',
      pantsColor: '#38455c',
      heightScale: 0.98,
      bodyScale: 1.0,
    },
  },
  'loaf-gable': {
    role: 'Resident',
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#ebc0a6',
      hairColor: '#a9a49b',
      hairStyle: 'short',
      moustache: 'natural',
      eyeColor: '#53697c',
      uniformColor: '#6f7f54',
      pantsColor: '#4d463c',
      heightScale: 1.02,
      bodyScale: 1.03,
    },
    figure: { build: 'stout', beard: 'short' },
  },
  'loaf-pub': {
    role: 'Resident',
    look: {
      kerchief: null,
      bodyType: 'masculine',
      skinTone: '#d9a584',
      hairColor: '#7a3b1d',
      hairStyle: 'curly',
      moustache: 'clean',
      eyeColor: '#4d6a57',
      uniformColor: '#7b3f4c',
      pantsColor: '#33363c',
      apron: '#3f4a42',
      heightScale: 1.01,
      bodyScale: 1.04,
    },
    figure: { build: 'broad' },
  },
  'loaf-tea': {
    role: 'Resident',
    look: {
      kerchief: '#4f7a7a',
      bodyType: 'feminine',
      skinTone: '#f0cbb6',
      hairColor: '#d8cfc0',
      hairStyle: 'medium',
      eyeColor: '#50708a',
      uniformColor: '#3f7f86',
      pantsColor: '#54505c',
      apron: '#efe6d2',
      heightScale: 0.96,
      bodyScale: 1.0,
    },
  },
};

export function loafAppearance(id: LoafPersonId): WorkerAppearance {
  const { role, look, figure } = CAST[id];
  return {
    ...getWorkerAppearance(role, look.uniformColor ?? '#6b7a6a', id),
    ...look,
    ...(artOn('C8') ? figure : undefined),
    hasHearingProtection: false,
    hasGloves: false,
  };
}
