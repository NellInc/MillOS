import { defineMessages, formatFixed } from '../i18n';
import { getEras } from '../chronicle/plans';
import { getTrials } from '../chronicle/trials';
import { workName, workSite, type WorkPlace } from '../chronicle/workSites';

/**
 * The bell keeps these keys and their params, so a param is an id and the name
 * is looked up when the row is read: a title stored here would stay in the
 * language it was filed in.
 */
type MedalParams = { trial: string; medal: string };
type EraParams = { era: string };
type WorkParams = { work: string };
type WorkMessageParams = { shift: number; upkeep: number };

const trialTitle = (id: string) => getTrials().find((trial) => trial.id === id)?.title ?? '';
const eraLabel = (id: string) => getEras().find((era) => era.id === id)?.label ?? '';
const AT_EN: Readonly<Record<WorkPlace, string>> = {
  silos: ' at the silos',
  mills: ' at the roller mills',
  sifters: ' at the plansifters',
  bay: ' in the maintenance bay',
  yard: ' in the truck yard',
};
const AT_PT: Readonly<Record<WorkPlace, string>> = {
  silos: ' nos silos',
  mills: ' nos moinhos de rolos',
  sifters: ' nos plansifters',
  bay: ' na oficina de manutenção',
  yard: ' no pátio dos caminhões',
};
/** Where a work is, for its line; nothing for one with no place. */
const at = (places: Readonly<Record<WorkPlace, string>>, id: string) => {
  const site = workSite(id);
  return site ? places[site.place] : '';
};
const MEDALS_PT: Readonly<Record<string, string>> = {
  gold: 'ouro',
  silver: 'prata',
  bronze: 'bronze',
};

export const chronicleResultMessages = defineMessages({
  en: {
    medal: ({ trial, medal }: MedalParams) => `${trialTitle(trial)}: ${medal} medal`,
    medalMessage: 'Know-how +{knowHow}.',
    era: ({ era }: EraParams) => `New era: ${eraLabel(era)}`,
    eraMessage: 'New plans can be drawn up.',
    work: ({ work }: WorkParams) => `${workName(work)} finished${at(AT_EN, work)}`,
    workMessage: ({ shift, upkeep }: WorkMessageParams) =>
      upkeep > 0
        ? `Shift ${formatFixed(shift, 0)}, upkeep ${formatFixed(upkeep, 0)} a shift.`
        : `Shift ${formatFixed(shift, 0)}.`,
  },
  'pt-BR': {
    medal: ({ trial, medal }: MedalParams) =>
      `${trialTitle(trial)}: medalha de ${MEDALS_PT[medal] ?? medal}`,
    medalMessage: 'Conhecimento prático +{knowHow}.',
    era: ({ era }: EraParams) => `Nova era: ${eraLabel(era)}`,
    eraMessage: 'Novos projetos podem ser elaborados.',
    work: ({ work }: WorkParams) => `Projeto concluído${at(AT_PT, work)}: ${workName(work)}`,
    workMessage: ({ shift, upkeep }: WorkMessageParams) =>
      upkeep > 0
        ? `Turno ${formatFixed(shift, 0)}, custo de manutenção de ${formatFixed(upkeep, 0)} por turno.`
        : `Turno ${formatFixed(shift, 0)}.`,
  },
});
