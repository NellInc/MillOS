import { defineMessages, type Locale } from '../i18n';
import type { LeverId, Reason } from '../simulation/partnerQuestions';

/** Amounts arrive formatted; `count` is the bare number, for its plural. */
type PriceTerm = {
  term: Reason['term'];
  marked: string;
  rival: string;
  amount: string;
  count: number;
};
type Flip = { lever: LeverId; now: string; value: string; to: string };
/** `amount` is empty where the better answer netted nothing more. */
type Better = { best: string; amount: string };
const byPounds = (p: Better) => (p.amount ? `£${p.amount} ` : '');

const LEVERS: Record<Locale, Record<LeverId, (value: string, now: string) => string>> = {
  en: {
    truck: (value, now) => `the next truck came in ${value} min instead of ${now}`,
    lineRate: (value) => `the line ran at ${value}% of its present rate`,
    stamp: (value, now) => `the line scored ${value} instead of ${now}`,
    refusalFee: (value, now) => `refusing the lot cost £${value} instead of £${now}`,
    energyRate: (value, now) => `energy cost £${value} per hour instead of £${now}`,
    relief: (value, now) => `the relief lorry cost £${value} instead of £${now}`,
    lateness: (value, now) => `the lateness cost £${value} instead of £${now}`,
    filter: (value, now) => `the filter cost £${value} instead of £${now}`,
    recall: (value, now) => `the recall cost £${value} instead of £${now}`,
    workKg: (value, now) => `the work came to ${value} kg instead of ${now}`,
    workKwh: (value, now) => `the energy used came to ${value} kWh instead of ${now}`,
  },
  'pt-BR': {
    truck: (value, now) => `o próximo caminhão chegasse em ${value} min em vez de ${now}`,
    lineRate: (value) => `a linha rodasse a ${value}% do ritmo atual`,
    stamp: (value, now) => `a nota da linha fosse ${value} em vez de ${now}`,
    refusalFee: (value, now) => `recusar o lote custasse £${value} em vez de £${now}`,
    energyRate: (value, now) => `a energia custasse £${value} por hora em vez de £${now}`,
    relief: (value, now) => `o caminhão substituto custasse £${value} em vez de £${now}`,
    lateness: (value, now) => `o atraso custasse £${value} em vez de £${now}`,
    filter: (value, now) => `o filtro custasse £${value} em vez de £${now}`,
    recall: (value, now) => `o recolhimento custasse £${value} em vez de £${now}`,
    workKg: (value, now) => `o trabalho chegasse a ${value} kg em vez de ${now}`,
    workKwh: (value, now) => `o consumo de energia fosse de ${value} kWh em vez de ${now}`,
  },
};

export const challengeMessages = defineMessages({
  en: {
    ask: 'Ask the partner',
    why: 'Why this one?',
    change: 'What would change your mind?',
    last: 'How did the last one turn out?',
    snapshot: 'At the offer, {time}',
    dock: 'Next truck in {next} min, then {kg} kg every {cycle} min.',
    noDock: 'I have no dock schedule for this offer. I can’t check the gain from accepting early.',
    noStock: 'No stock reading or positive line rate. This forecast assumes stock is always ready.',
    miss: 'What if we miss the next truck?',
    lower: 'What if the line scores one point lower?',
    switch: 'Under that assumption I’d switch to “{option}”.',
    stand: 'Under that assumption I’d still choose “{option}”.',
    price: (p: PriceTerm) => {
      const [marked, rival] = [`“${p.marked}”`, `“${p.rival}”`];
      const one = p.count === 1;
      switch (p.term) {
        case 'lateOrders':
          return `${rival} puts ${p.amount} ${one ? 'order' : 'orders'} at risk of lateness.`;
        case 'lateDeliveries':
          return `${rival} makes ${p.amount} more ${one ? 'order' : 'orders'} late.`;
        case 'grade':
          return `${rival} risks missing an order that ${marked} can cover.`;
        case 'minimums':
          return `${rival} falls below ${p.amount} more order ${one ? 'minimum' : 'minimums'}.`;
        case 'money':
          return `${rival} costs £${p.amount} more.`;
        case 'net':
          return `${marked} nets £${p.amount} more than ${rival}.`;
        case 'parts':
          return `${rival} takes ${p.amount} more spare ${one ? 'part' : 'parts'}.`;
        case 'minutes':
          return `${rival} adds ${p.amount} to the wait.`;
        case 'waitMinutes':
          return `${rival} starts ${p.amount} later.`;
        case 'kg':
          return `${rival} loses us ${p.amount} kg more.`;
        case 'tie':
          return `${rival} comes out the same, so I keep to my usual answer.`;
      }
    },
    alwaysMarked:
      'I mark “{marked}” on every card of this kind. On these prices “{rival}” comes out better.',
    agreedOn: 'We agreed on “{marked}” for these. My own answer would be “{own}”.',
    agreedBoth: 'We agreed on “{marked}” for these, and I would choose it too.',
    ruleGone: 'I no longer have the rule that marked this card.',
    flip: (p: Flip) => `If ${LEVERS.en[p.lever](p.value, p.now)}, I’d mark “${p.to}”.`,
    unmoved: 'Nothing near these figures would.',
    unmovedAlways: 'Nothing would. I mark “{marked}” on every card of this kind.',
    unmovedAgreed: 'No price would. We agreed on “{marked}” for these.',
    unmovedInstructed:
      'Nothing near these figures would. Your instruction “{instruction}” decides this one.',
    lastNone: 'No card of this kind has a record yet.',
    lastMarked: 'I marked “{marked}”.',
    lastInstructed: 'Your instruction marked “{marked}”.',
    lastRan: 'What ran was “{chosen}”.',
    lastRight: 'Nothing came out better.',
    lastWrong: (p: Better) => `I was wrong: “${p.best}” came out ${byPounds(p)}better.`,
    lastBetter: (p: Better) => `“${p.best}” came out ${byPounds(p)}better.`,
    instructed: 'Your instruction “{instruction}” set this recommendation.',
    intake: 'Protein {protein}%. Before the grain penalty, the line scores {base}.',
    minimum: 'Strictest flour minimum: {value}.',
    none: 'No open flour order sets a minimum.',
    stamp: 'Stamp {value}',
    wear: 'Wear {wear}, failure at {limit}. The time to failure assumes the present load.',
    programme: '{kg} kg ready. The first order falls due {time} after acceptance.',
    dispatch: 'Line stamp {value}, order minimum {minimum}. Next truck in {time}.',
    forfeit: '{kg} kg short. The order closes in {time} if we still can’t fill it.',
    incident: 'Energy costs £{rate} per hour. My forecast covers {time}.',
    temper: 'Moisture {value}%. Drying would use {energy} kWh.',
    capacity:
      'I count only the orders open now. Work from a later programme is not in this forecast.',
    held: 'I can’t carry out my first choice without a spare part.',
  },
  'pt-BR': {
    ask: 'Perguntar ao parceiro',
    why: 'Por que esta?',
    change: 'O que faria você mudar de ideia?',
    last: 'Como foi da última vez?',
    snapshot: 'Na hora da proposta, {time}',
    dock: 'Próximo caminhão em {next} min, depois {kg} kg a cada {cycle} min.',
    noDock:
      'Não tenho a programação da doca para esta proposta. Não consigo conferir o ganho de aceitar já.',
    noStock:
      'Falta a leitura do estoque ou uma taxa positiva de produção. A previsão supõe que sempre há produto pronto.',
    miss: 'E se perdermos o próximo caminhão?',
    lower: 'E se a nota da linha cair um ponto?',
    switch: 'Nesse caso, eu mudaria para “{option}”.',
    stand: 'Nesse caso, eu manteria “{option}”.',
    price: (p: PriceTerm) => {
      const [marked, rival] = [`“${p.marked}”`, `“${p.rival}”`];
      const one = p.count === 1;
      switch (p.term) {
        case 'lateOrders':
          return `${rival} põe ${p.amount} ${one ? 'pedido' : 'pedidos'} em risco de atraso.`;
        case 'lateDeliveries':
          return `${rival} atrasa mais ${p.amount} ${one ? 'pedido' : 'pedidos'}.`;
        case 'grade':
          return `Com ${rival} há risco de perder um pedido que ${marked} pode atender.`;
        case 'minimums':
          return `${rival} deixa de atingir mais ${p.amount} ${one ? 'nota mínima' : 'notas mínimas'} de pedido.`;
        case 'money':
          return `${rival} custa £${p.amount} a mais.`;
        case 'net':
          return `${marked} rende £${p.amount} a mais que ${rival}.`;
        case 'parts':
          return `${rival} usa mais ${p.amount} ${one ? 'peça' : 'peças'} de reposição.`;
        case 'minutes':
          return `${rival} aumenta a espera em ${p.amount}.`;
        case 'waitMinutes':
          return `${rival} começa ${p.amount} mais tarde.`;
        case 'kg':
          return `Com ${rival} perdemos ${p.amount} kg a mais.`;
        case 'tie':
          return `${rival} dá na mesma, então fico com a minha resposta de sempre.`;
      }
    },
    alwaysMarked:
      'Marco “{marked}” em todo cartão deste tipo. Por estes preços, “{rival}” sai melhor.',
    agreedOn: 'Combinamos “{marked}” para estes casos. Por mim, seria “{own}”.',
    agreedBoth: 'Combinamos “{marked}” para estes casos, e eu também escolheria isso.',
    ruleGone: 'Não tenho mais a regra que marcou este cartão.',
    flip: (p: Flip) => `Se ${LEVERS['pt-BR'][p.lever](p.value, p.now)}, eu marcaria “${p.to}”.`,
    unmoved: 'Nada perto destes números.',
    unmovedAlways: 'Nada. Marco “{marked}” em todo cartão deste tipo.',
    unmovedAgreed: 'Nenhum preço. Combinamos “{marked}” para estes casos.',
    unmovedInstructed: 'Nada perto destes números. Sua instrução “{instruction}” decide este caso.',
    lastNone: 'Nenhum cartão deste tipo tem registro ainda.',
    lastMarked: 'Marquei “{marked}”.',
    lastInstructed: 'Sua instrução marcou “{marked}”.',
    lastRan: 'O que valeu foi “{chosen}”.',
    lastRight: 'Nada saiu melhor.',
    lastWrong: (p: Better) =>
      `Errei: “${p.best}” ${p.amount ? `ficou £${p.amount} à frente` : 'saiu melhor'}.`,
    lastBetter: (p: Better) =>
      `“${p.best}” ${p.amount ? `ficou £${p.amount} à frente` : 'saiu melhor'}.`,
    instructed: 'Sua instrução “{instruction}” definiu esta recomendação.',
    intake: 'Proteína de {protein}%. Antes do desconto pelo grão, a nota da linha é {base}.',
    minimum: 'Maior nota mínima para farinha: {value}.',
    none: 'Nenhum pedido aberto de farinha exige nota mínima.',
    stamp: 'Nota {value}',
    wear: 'Desgaste de {wear}; falha ao chegar a {limit}. O tempo até a falha supõe a carga atual.',
    programme: '{kg} kg prontos. O primeiro pedido vence {time} após o aceite.',
    dispatch: 'Nota da linha: {value}; mínimo do pedido: {minimum}. Próximo caminhão em {time}.',
    forfeit: 'Faltam {kg} kg. Perdemos o pedido em {time} se ainda não conseguirmos atendê-lo.',
    incident: 'A energia custa £{rate} por hora. Minha previsão cobre {time}.',
    temper: 'Umidade de {value}%. A secagem consumiria {energy} kWh.',
    capacity:
      'Conto só os pedidos abertos agora. O trabalho de um programa futuro não entra nesta previsão.',
    held: 'Sem uma peça de reposição, não posso executar minha primeira escolha.',
  },
});
