import { defineMessages } from '../i18n';
import type { RoadPace } from './unsettled';

/**
 * The unsettled mill's words: what a card does not know, what was found out,
 * and what the record says of it. Numbers and times arrive formatted.
 */
type Road = { pace: RoadPace; until: string; next?: RoadPace };
type Expected = { pace: RoadPace; option: string; expected: string; came: string };

const EN: Record<RoadPace, string> = { quick: 'quick', ordinary: 'as booked', slow: 'slow' };
const PT: Record<RoadPace, string> = {
  quick: 'livre',
  ordinary: 'dentro do previsto',
  slow: 'lenta',
};

export const unsettledMessages = defineMessages({
  en: {
    roadUnknown: 'Not known: how the road is running. Priced for trucks as booked.',
    roadKnown: ({ pace, until, next }: Road) =>
      next === undefined
        ? `The road is ${EN[pace]} until ${until}. Not known: the road after that.`
        : next === pace
          ? `The road is ${EN[pace]}, before and after ${until}.`
          : `The road is ${EN[pace]} until ${until}, then ${EN[next]}.`,
    changedMark: 'The partner had marked “{was}”. It now marks “{now}”.',
    ring: 'Ring the haulier',
    ringing: 'The haulier rings back in {minutes} min',
    range: 'could be {from} to {to}',
    rangeLate: '{from} to {to} late',
    failsBetween: 'It could fail in {from} to {to}. Not known: how much wear this unit will take.',
    failsRead: 'Read at the machine: it will fail in {from} to {to}.',
    expected: ({ pace, option, expected, came }: Expected) =>
      `The road was ${EN[pace]}. The partner expected “${option}” to give: ${expected}. Result: ${came}.`,
    wrong: 'The partner was wrong to mark “{marked}”.',
    lasted: 'It ran on for {time}. The partner expected {from} to {to}.',
    readDock: 'Ask how the road is running',
    readWear: 'Read the wear',
    wearBand: 'Read at the machine: fails between {from}% and {to}% wear.',
  },
  'pt-BR': {
    roadUnknown:
      'Não se sabe como está a estrada. Preços calculados para caminhões no horário previsto.',
    roadKnown: ({ pace, until, next }: Road) =>
      next === undefined
        ? `A estrada está ${PT[pace]} até ${until}. Não se sabe como fica depois disso.`
        : next === pace
          ? `A estrada está ${PT[pace]} até ${until} e continua assim depois.`
          : `A estrada está ${PT[pace]} até ${until} e depois fica ${PT[next]}.`,
    changedMark: 'O parceiro tinha marcado “{was}”. Agora marca “{now}”.',
    ring: 'Ligar para a transportadora',
    ringing: 'A transportadora retorna em {minutes} min',
    range: 'pode ficar entre {from} e {to}',
    rangeLate: 'de {from} a {to} atrasados',
    failsBetween: 'Pode falhar em {from} a {to}. Não se sabe quanto desgaste esta máquina aguenta.',
    failsRead: 'Leitura na máquina: vai falhar em {from} a {to}.',
    expected: ({ pace, option, expected, came }: Expected) =>
      `A estrada estava ${PT[pace]}. O parceiro esperava de “${option}”: ${expected}. Resultado: ${came}.`,
    wrong: 'O parceiro errou ao marcar “{marked}”.',
    lasted: 'Rodou por mais {time}. O parceiro esperava de {from} a {to}.',
    readDock: 'Perguntar como está a estrada',
    readWear: 'Ler o desgaste',
    wearBand: 'Leitura na máquina: falha entre {from}% e {to}% de desgaste.',
  },
});
