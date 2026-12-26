import { defineMessages, formatFixed } from '../../../i18n';

type WorkParams = { work: string; shift: number };

export const finishedWorksMessages = defineMessages({
  en: {
    works: 'Works finished',
    finished: ({ work, shift }: WorkParams) => `${work} · shift ${formatFixed(shift, 0)}`,
  },
  'pt-BR': {
    works: 'Projetos concluídos',
    finished: ({ work, shift }: WorkParams) => `${work} · turno ${formatFixed(shift, 0)}`,
  },
});
