import { copy as book } from '../components/ui-new/onboarding/MillBook.messages';
import { createTranslator, defineMessages, formatFixed, formatGrouped, type Locale } from '../i18n';
import { askWindow } from './partnerProposals.messages';

/**
 * Copy for the capacity card (finding FE1): its two answers, the card's reason
 * and subject, the record's lines and the bell. Buyers and terms are worded by
 * the contracts book's own catalogue, so the card, the book and the record
 * name them alike. Bell notices keep raw parameters and format here, per
 * language.
 */
type TermsBell = {
  buyer: string;
  metric: string;
  kg: number;
  minutes: number;
  fee: number;
  penalty: number;
};
type AskedBell = TermsBell & { sign: number; window?: number };

const BUYER_KEYS = {
  growers: 'growersBuyer',
  bakers: 'bakersBuyer',
  grid: 'gridBuyer',
  carriers: 'carriersBuyer',
  sifters: 'siftersBuyer',
  premium: 'premiumBuyer',
} as const;
const WORK_KEYS = ['grain', 'packed', 'shipped', 'screened', 'premium'] as const;

/** A buyer's name as the contracts book gives it; the id when this build does not know it. */
export const buyerName = (buyer: string, locale: Locale): string =>
  Object.prototype.hasOwnProperty.call(BUYER_KEYS, buyer)
    ? createTranslator(book, locale)(BUYER_KEYS[buyer as keyof typeof BUYER_KEYS])
    : buyer;

/** The work a contract asks for, as the book words it: "Dispatch 4,000 kg". */
export const contractWork = (metric: string, kg: number, locale: Locale): string => {
  const key = WORK_KEYS.find((candidate) => candidate === metric);
  return key
    ? createTranslator(book, locale)(key, { kg: formatGrouped(Math.round(kg), undefined, locale) })
    : '';
};

const money = (value: number, locale: Locale) =>
  `£${formatGrouped(Math.round(value), undefined, locale)}`;

export const CAPACITY_OPTION_LABEL_IDS = ['sign-contract', 'no-contract'] as const;

export const capacityProposalMessages = defineMessages({
  en: {
    'sign-contract': 'Sign',
    'no-contract': 'Sign nothing',
    kindCapacity: 'Capacity contract',
    subjectCapacity: 'the contract with {buyer}',
    reasonCapacity:
      '{work} in {minutes} min. Pays £{fee}, a miss costs £{penalty}. Forecast: {forecast} kg.',
    reasonCapacityCap:
      '{work} in {minutes} min on at most {cap} kWh. Pays £{fee}, a miss costs £{penalty}. Forecast: {forecast} kg, {used} kWh.',
    recordSignedPaid: '{decider} signed with {buyer} and earned £{amount}.',
    recordSignedMissed: '{decider} signed with {buyer} and paid a £{amount} penalty.',
    recordDeclinedPaid: '{decider} turned down {buyer}. Signing would have earned £{amount}.',
    recordDeclinedMissed:
      '{decider} turned down {buyer}. Signing would have cost a £{amount} penalty.',
    recordUnansweredPaid: 'No answer to {buyer}. Signing would have earned £{amount}.',
    recordUnansweredMissed: 'No answer to {buyer}. Signing would have cost a £{amount} penalty.',
    bellCapacityProposed: (p: AskedBell) =>
      `${buyerName(p.buyer, 'en')}: ${contractWork(p.metric, p.kg, 'en')} in ${formatFixed(p.minutes, 0, 'en')} min. Pays ${money(p.fee, 'en')}, a miss costs ${money(p.penalty, 'en')}. Partner: ${p.sign === 1 ? 'sign' : 'sign nothing'}.${askWindow('en', p.window)}`,
    bellCapacitySigned: (p: TermsBell) =>
      `The partner signed with ${buyerName(p.buyer, 'en')}: ${contractWork(p.metric, p.kg, 'en')} in ${formatFixed(p.minutes, 0, 'en')} min. Pays ${money(p.fee, 'en')}, a miss costs ${money(p.penalty, 'en')}.`,
    bellCapacityRefused: (p: TermsBell) =>
      `The partner could not sign with ${buyerName(p.buyer, 'en')}.`,
  },
  'pt-BR': {
    'sign-contract': 'Assinar',
    'no-contract': 'Não assinar',
    kindCapacity: 'Contrato de capacidade',
    subjectCapacity: 'o contrato com {buyer}',
    reasonCapacity:
      '{work} em {minutes} min. Paga £{fee}; se não cumprir, multa de £{penalty}. Previsão: {forecast} kg.',
    reasonCapacityCap:
      '{work} em {minutes} min com no máximo {cap} kWh. Paga £{fee}; se não cumprir, multa de £{penalty}. Previsão: {forecast} kg, {used} kWh.',
    recordSignedPaid: '{decider} assinou com {buyer} e recebeu £{amount}.',
    recordSignedMissed: '{decider} assinou com {buyer} e pagou multa de £{amount}.',
    recordDeclinedPaid:
      '{decider} recusou o contrato com {buyer}. Assinar teria rendido £{amount}.',
    recordDeclinedMissed:
      '{decider} recusou o contrato com {buyer}. Assinar teria custado uma multa de £{amount}.',
    recordUnansweredPaid: '{buyer}: sem resposta. Assinar teria rendido £{amount}.',
    recordUnansweredMissed: '{buyer}: sem resposta. Assinar teria custado uma multa de £{amount}.',
    bellCapacityProposed: (p: AskedBell) =>
      `${buyerName(p.buyer, 'pt-BR')}: ${contractWork(p.metric, p.kg, 'pt-BR')} em ${formatFixed(p.minutes, 0, 'pt-BR')} min. Paga ${money(p.fee, 'pt-BR')}; se não cumprir, multa de ${money(p.penalty, 'pt-BR')}. Parceiro: ${p.sign === 1 ? 'assinar' : 'não assinar'}.${askWindow('pt-BR', p.window)}`,
    bellCapacitySigned: (p: TermsBell) =>
      `O parceiro assinou com ${buyerName(p.buyer, 'pt-BR')}: ${contractWork(p.metric, p.kg, 'pt-BR')} em ${formatFixed(p.minutes, 0, 'pt-BR')} min. Paga ${money(p.fee, 'pt-BR')}; se não cumprir, multa de ${money(p.penalty, 'pt-BR')}.`,
    bellCapacityRefused: (p: TermsBell) =>
      `O parceiro não conseguiu assinar com ${buyerName(p.buyer, 'pt-BR')}.`,
  },
});
