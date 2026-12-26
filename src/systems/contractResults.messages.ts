import { defineMessages, formatFixed, formatGrouped, type Locale } from '../i18n';
import { buyerName } from '../simulation/capacityProposal.messages';

/**
 * A settled capacity contract, on the HUD's result line and in the bell. Both
 * keep these keys and raw parameters, and the buyer's id, so they read in the
 * language active when they are shown.
 */
type Paid = { buyer: string; amount: number; nextFee?: number; nextKg?: number };
type Missed = { buyer: string; amount: number; shortKg?: number; overKwh?: number };

const kg = (value: number, locale: Locale) => formatGrouped(Math.ceil(value), undefined, locale);
const pounds = (value: number, locale: Locale) =>
  `£${formatGrouped(Math.round(value), undefined, locale)}`;
/** A tenth of a kWh over is still over, so an overrun never reads as nothing. */
const kwh = (value: number, locale: Locale) =>
  formatFixed(Math.max(0.1, Math.ceil(value * 10 - 1e-6) / 10), value < 9.95 ? 1 : 0, locale);

export const contractResultMessages = defineMessages({
  en: {
    paidTitle: 'Capacity contract met',
    missedTitle: 'Capacity contract missed',
    paid: (p: Paid) =>
      `${buyerName(p.buyer, 'en')} paid ${pounds(p.amount, 'en')}.` +
      (p.nextFee && p.nextKg
        ? ` Next offer: ${pounds(p.nextFee, 'en')} for ${kg(p.nextKg, 'en')} kg.`
        : ''),
    missed: (p: Missed) => {
      const by = [
        ...(p.shortKg ? [`${kg(p.shortKg, 'en')} kg short`] : []),
        ...(p.overKwh ? [`${kwh(p.overKwh, 'en')} kWh over the limit`] : []),
      ];
      return `${buyerName(p.buyer, 'en')}: ${pounds(p.amount, 'en')} penalty, ${by.join(' and ')}.`;
    },
  },
  'pt-BR': {
    paidTitle: 'Contrato de capacidade cumprido',
    missedTitle: 'Contrato de capacidade não cumprido',
    paid: (p: Paid) =>
      `${buyerName(p.buyer, 'pt-BR')}: pagamento de ${pounds(p.amount, 'pt-BR')}.` +
      (p.nextFee && p.nextKg
        ? ` Próxima oferta: ${pounds(p.nextFee, 'pt-BR')} por ${kg(p.nextKg, 'pt-BR')} kg.`
        : ''),
    missed: (p: Missed) => {
      const by = [
        ...(p.shortKg ? [`faltaram ${kg(p.shortKg, 'pt-BR')} kg`] : []),
        ...(p.overKwh ? [`${kwh(p.overKwh, 'pt-BR')} kWh acima do limite`] : []),
      ];
      return `${buyerName(p.buyer, 'pt-BR')}: multa de ${pounds(p.amount, 'pt-BR')}, ${by.join(' e ')}.`;
    },
  },
});
