import { translate } from '../../i18n';
import { millingFieldChecksMessages } from './millingFieldChecks.messages';

export interface MillingFieldCheck {
  entryId: string;
  prompt: string;
  options: readonly [string, string, string];
  correctIndex: 0 | 1 | 2;
  takeaway: string;
}

type CheckKey = keyof typeof millingFieldChecksMessages.en;

interface CheckSpec {
  entryId: string;
  promptKey: CheckKey;
  optionKeys: readonly [CheckKey, CheckKey, CheckKey];
  correctIndex: 0 | 1 | 2;
  takeawayKey: CheckKey;
}

const CHECK_SPECS: readonly CheckSpec[] = [
  {
    entryId: 'milling-cleaning-tempering',
    promptKey: 'temperingPrompt',
    optionKeys: ['temperingOpt0', 'temperingOpt1', 'temperingOpt2'],
    correctIndex: 1,
    takeawayKey: 'temperingTakeaway',
  },
  {
    entryId: 'milling-break-reduction',
    promptKey: 'breakPrompt',
    optionKeys: ['breakOpt0', 'breakOpt1', 'breakOpt2'],
    correctIndex: 0,
    takeawayKey: 'breakTakeaway',
  },
  {
    entryId: 'milling-purifiers',
    promptKey: 'purifiersPrompt',
    optionKeys: ['purifiersOpt0', 'purifiersOpt1', 'purifiersOpt2'],
    correctIndex: 0,
    takeawayKey: 'purifiersTakeaway',
  },
  {
    entryId: 'milling-extraction-ash',
    promptKey: 'extractionPrompt',
    optionKeys: ['extractionOpt0', 'extractionOpt1', 'extractionOpt2'],
    correctIndex: 2,
    takeawayKey: 'extractionTakeaway',
  },
  {
    entryId: 'milling-baker-needs',
    promptKey: 'bakerPrompt',
    optionKeys: ['bakerOpt0', 'bakerOpt1', 'bakerOpt2'],
    correctIndex: 1,
    takeawayKey: 'bakerTakeaway',
  },
  {
    entryId: 'milling-dust-explosions',
    promptKey: 'dustPrompt',
    optionKeys: ['dustOpt0', 'dustOpt1', 'dustOpt2'],
    correctIndex: 0,
    takeawayKey: 'dustTakeaway',
  },
];

export const MILLING_FIELD_CHECK_IDS: readonly string[] = CHECK_SPECS.map((spec) => spec.entryId);

// Case studies have their own progress. Master Miller covers the six science checks.
const CASE_SPECS: readonly CheckSpec[] = [
  {
    entryId: 'milling-didion',
    promptKey: 'didionPrompt',
    optionKeys: ['didionOpt0', 'didionOpt1', 'didionOpt2'],
    correctIndex: 1,
    takeawayKey: 'didionTakeaway',
  },
  {
    entryId: 'milling-bosley',
    promptKey: 'bosleyPrompt',
    optionKeys: ['bosleyOpt0', 'bosleyOpt1', 'bosleyOpt2'],
    correctIndex: 2,
    takeawayKey: 'bosleyTakeaway',
  },
  {
    entryId: 'milling-automation-bias',
    promptKey: 'biasPrompt',
    optionKeys: ['biasOpt0', 'biasOpt1', 'biasOpt2'],
    correctIndex: 0,
    takeawayKey: 'biasTakeaway',
  },
];
export const CASE_FIELD_CHECK_IDS: readonly string[] = CASE_SPECS.map((spec) => spec.entryId);
const ALL_CHECKS = [...CHECK_SPECS, ...CASE_SPECS];

/** Resolves the localized 1-question field check for a milling Datalinks entry, or null. */
export function getMillingFieldCheck(entryId: string): MillingFieldCheck | null {
  const spec = ALL_CHECKS.find((candidate) => candidate.entryId === entryId);
  if (!spec) return null;
  return {
    entryId: spec.entryId,
    prompt: translate(millingFieldChecksMessages, spec.promptKey),
    options: [
      translate(millingFieldChecksMessages, spec.optionKeys[0]),
      translate(millingFieldChecksMessages, spec.optionKeys[1]),
      translate(millingFieldChecksMessages, spec.optionKeys[2]),
    ],
    correctIndex: spec.correctIndex,
    takeaway: translate(millingFieldChecksMessages, spec.takeawayKey),
  };
}
