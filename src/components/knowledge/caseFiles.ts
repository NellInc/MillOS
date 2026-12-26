import { formatFixed, translate } from '../../i18n';
import { knowledgeStoreMessages } from '../../stores/knowledgeStore.messages';
import {
  MILLING_ENTRY_SOURCES,
  MILLING_SOURCES,
  type MillingSource,
} from '../../stores/millingSources';
import type { Case } from './caseList';

/**
 * The Datalinks notes behind Mill School's cases, read straight from the
 * library's own copy. The library's store also saves what a player has read,
 * and the School's own page saves nothing, so this reads round it.
 * `caseFiles.test.ts` fails if the two ever say different things.
 */
const COPY = {
  'milling-cleaning-tempering': 'millingCleaningTempering',
  'milling-extraction-ash': 'millingExtractionAsh',
  'milling-baker-needs': 'millingBakerNeeds',
  'milling-dust-explosions': 'millingDustExplosions',
  'milling-didion': 'didion',
  'milling-bosley': 'bosley',
  'milling-automation-bias': 'automationBias',
} as const;
export type CaseFileId = keyof typeof COPY;

export interface CaseFile {
  title: string;
  brief: string;
  article: string;
  sources: MillingSource[];
}

export function caseFile(id: CaseFileId): CaseFile {
  const say = (field: 'Title' | 'Brief' | 'Article') =>
    translate(knowledgeStoreMessages, `${COPY[id]}${field}`, {
      wheatAsh: formatFixed(1.58, 2),
      flourAsh: formatFixed(0.52, 2),
    });
  return {
    title: say('Title'),
    brief: say('Brief'),
    article: say('Article'),
    sources: MILLING_ENTRY_SOURCES[id].map(({ id: source }) => MILLING_SOURCES[source]),
  };
}

/**
 * The notes that bear on each case. The mill, its readings and its limits are
 * invented for the exercise; a case with no note here rests on nothing else.
 */
export const CASE_FILES: Record<Case, readonly CaseFileId[]> = {
  grey: ['milling-extraction-ash', 'milling-cleaning-tempering'],
  wheat: ['milling-cleaning-tempering', 'milling-baker-needs'],
  bakers: ['milling-baker-needs'],
  energy: [],
  noise: [],
  mass: ['milling-extraction-ash'],
  partner: ['milling-automation-bias'],
  near: ['milling-didion', 'milling-bosley'],
  dispatch: [],
};
