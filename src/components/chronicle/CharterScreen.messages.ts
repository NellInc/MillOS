import { defineMessages } from '../../i18n';

export const messages = defineMessages({
  en: {
    m0: 'Beginner',
    m1: 'Historical',
    m2: 'Hard',
    m3: 'Site charter',
    m4: 'Sign the charter',
    m5: ' (score +{bonus})',
    commitment: (p: { shifts: string; hours: string; hoursNum: number; pace: string }) =>
      `: ${p.shifts}, about ${p.hours} ${p.hoursNum === 1 ? 'hour' : 'hours'} at ${p.pace}`,
    firstTrial: '; first trial at shift {shift}',
  },
  'pt-BR': {
    m0: 'Iniciante',
    m1: 'Histórico',
    m2: 'Difícil',
    m3: 'Estatuto do moinho',
    m4: 'Assinar o estatuto',
    m5: ' (pontuação +{bonus})',
    commitment: (p: { shifts: string; hours: string; hoursNum: number; pace: string }) =>
      `: ${p.shifts}, cerca de ${p.hours} ${p.hoursNum === 1 ? 'hora' : 'horas'} em ${p.pace}`,
    firstTrial: '; primeira prova no turno {shift}',
  },
});
