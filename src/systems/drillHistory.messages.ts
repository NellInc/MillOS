import { defineMessages, formatFixed } from '../i18n';

/** One drill in a line: the Safety panel's list and the shift review share it. */
export const drillHistoryMessages = defineMessages({
  en: {
    clear: (p: { count: number }) =>
      `${formatFixed(p.count, 0)} ${p.count === 1 ? 'zone' : 'zones'} clear`,
    alternative: (p: { count: number }) => `${formatFixed(p.count, 0)} by the alternative route`,
    blocked: (p: { count: number }) => `${formatFixed(p.count, 0)} blocked`,
    unverified: (p: { count: number }) => `${formatFixed(p.count, 0)} not verified`,
    inTheWay: '{forklifts} in the way',
  },
  'pt-BR': {
    clear: (p: { count: number }) =>
      `${formatFixed(p.count, 0)} ${p.count === 1 ? 'zona livre' : 'zonas livres'}`,
    alternative: (p: { count: number }) => `${formatFixed(p.count, 0)} pela rota alternativa`,
    blocked: (p: { count: number }) =>
      `${formatFixed(p.count, 0)} ${p.count === 1 ? 'bloqueada' : 'bloqueadas'}`,
    unverified: (p: { count: number }) =>
      `${formatFixed(p.count, 0)} ${p.count === 1 ? 'não verificada' : 'não verificadas'}`,
    inTheWay: '{forklifts} no caminho',
  },
});
