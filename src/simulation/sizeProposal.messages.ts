import { defineMessages, formatFixed, formatGrouped, type Locale } from '../i18n';
import { askWindow } from './partnerProposals.messages';

/**
 * Copy for the programme's size (finding GW1): its two answers, the card's
 * reason and subject, and the bell. Bell notices keep raw parameters and
 * format here, per language.
 */
type SizeBell = { number: number; kg: number; larger: number };
type AskedBell = SizeBell & { take: number; window?: number };

const kg = (value: number, locale: Locale) => formatGrouped(Math.round(value), undefined, locale);

export const SIZE_OPTION_LABEL_IDS = ['ordinary-programme', 'larger-programme'] as const;

export const sizeProposalMessages = defineMessages({
  en: {
    'ordinary-programme': 'Ordinary programme',
    'larger-programme': 'Larger programme',
    kindSize: 'Programme size',
    subjectSize: 'the size of programme {number}',
    reasonSize:
      'Programme {number} is {kg} kg. The same customers would take {larger} kg by the same times.',
    bellSizeProposed: (p: AskedBell) =>
      `Programme ${formatFixed(p.number, 0, 'en')} could be ${kg(p.larger, 'en')} kg instead of ${kg(p.kg, 'en')} kg, by the same times. Partner: ${p.take === 1 ? 'larger' : 'ordinary'}.${askWindow('en', p.window)}`,
    bellSizeGrown: (p: SizeBell) =>
      `The partner made programme ${formatFixed(p.number, 0, 'en')} larger: ${kg(p.larger, 'en')} kg instead of ${kg(p.kg, 'en')} kg.`,
    bellSizeRefused: (p: SizeBell) =>
      `The partner could not make programme ${formatFixed(p.number, 0, 'en')} larger.`,
  },
  'pt-BR': {
    'ordinary-programme': 'Programa normal',
    'larger-programme': 'Programa maior',
    kindSize: 'Tamanho do programa',
    subjectSize: 'o tamanho do programa {number}',
    reasonSize:
      'O programa {number} tem {kg} kg. Os mesmos clientes aceitariam {larger} kg nos mesmos prazos.',
    bellSizeProposed: (p: AskedBell) =>
      `O programa ${formatFixed(p.number, 0, 'pt-BR')} pode ter ${kg(p.larger, 'pt-BR')} kg em vez de ${kg(p.kg, 'pt-BR')} kg, nos mesmos prazos. Parceiro: ${p.take === 1 ? 'maior' : 'normal'}.${askWindow('pt-BR', p.window)}`,
    bellSizeGrown: (p: SizeBell) =>
      `O parceiro aumentou o programa ${formatFixed(p.number, 0, 'pt-BR')}: ${kg(p.larger, 'pt-BR')} kg em vez de ${kg(p.kg, 'pt-BR')} kg.`,
    bellSizeRefused: (p: SizeBell) =>
      `O parceiro não conseguiu aumentar o programa ${formatFixed(p.number, 0, 'pt-BR')}.`,
  },
});
