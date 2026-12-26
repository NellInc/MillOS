import { defineMessages, formatFixed, formatGrouped } from '../i18n';

/**
 * The partner's proposals: card copy, the bell's notices and the record's
 * lines. Card and record numbers arrive formatted by the caller; the bell's
 * notices are kept (and restored) with raw parameters, so they format here,
 * in each language. Machine designations are never translated.
 */
type ProgrammeBell = { number: number; kg: number };
/** `from` and `to` are an unsettled mill's range of minutes; a settled one's bell has `minutes` alone. */
type ServiceBell = { machine: string; minutes: number; from?: number; to?: number };
type MachineBell = { machine: string };
type NumberBell = { number: number };
type DispatchBell = { customer: string; minimum: number };
type CustomerBell = { customer: string };
/** `risk` counts the orders it puts at risk; a bell saved before it was carried has none. */
type CommitmentBell = { number: number; kg: number; late: number; risk?: number; take?: number };
type AdviceChange = { number: number; take: number; before?: number; risk?: number; net?: number };
type ForfeitBell = { customer: string; minimum: number; best: number };
/**
 * What the other answer would have cost, said by a "decide and tell me" bell:
 * its option, and its money, kilograms and minutes (any may be 0).
 */
type OtherBell = { other: string; money: number; kg: number; minutes: number };
/** A "decide and tell me" bell: what the partner did (`decided`, a bell key above) and the other answer's cost. */
type DecidedBell = OtherBell & { decided: string } & Record<string, string | number>;

/** The decided line in a language, by its own key; empty when this build has no such key. */
const decidedLine = (locale: 'en' | 'pt-BR', p: DecidedBell): string => {
  const line = (partnerProposalMessages[locale] as unknown as Record<string, unknown>)[p.decided];
  return typeof line === 'function' ? (line as (params: unknown) => string)(p) : '';
};

/** An asked bell: what is asked (`asked`, a bell key above) and its window in game minutes. */
type AskedBell = { asked: string; window: number } & Record<string, string | number>;

/**
 * How long the player has to answer an asked card, in game minutes, as one
 * sentence; empty without a window (a bell saved before it was carried).
 */
export const askWindow = (locale: 'en' | 'pt-BR', window: unknown): string => {
  if (typeof window !== 'number' || !Number.isFinite(window) || window <= 0) return '';
  const count = Math.ceil(window);
  const minutes = formatFixed(count, 0, locale);
  // Game minutes, said in full: at the standard pace ten of them pass in twenty seconds.
  return locale === 'en'
    ? ` You have ${minutes} game ${count === 1 ? 'minute' : 'minutes'} to answer.`
    : ` Você tem ${minutes} ${count === 1 ? 'minuto' : 'minutos'} de jogo para responder.`;
};

const askedLine = (locale: 'en' | 'pt-BR', p: AskedBell): string => {
  const line = (partnerProposalMessages[locale] as unknown as Record<string, unknown>)[p.asked];
  const asked = typeof line === 'function' ? (line as (params: unknown) => string)(p) : '';
  return `${asked}${askWindow(locale, p.window)}`.trim();
};

const OPTION_WORDS: Record<'en' | 'pt-BR', Record<string, string>> = {
  en: {
    accept: 'Accepting now',
    hold: 'Holding',
    service: 'Servicing now',
    quiet: 'Servicing at the quiet spell',
    'run-on': 'Running on',
    send: 'Sending now',
    take: 'Taking it now',
    wait: 'Waiting',
    forfeit: 'Forfeiting now',
    keep: 'Keeping it open',
  },
  'pt-BR': {
    accept: 'Aceitar agora',
    hold: 'Segurar',
    service: 'Fazer manutenção agora',
    quiet: 'Fazer manutenção na próxima pausa',
    'run-on': 'Seguir rodando',
    send: 'Despachar agora',
    take: 'Aceitar já',
    wait: 'Esperar',
    forfeit: 'Abrir mão agora',
    keep: 'Manter aberto',
  },
};
const otherCost = (locale: 'en' | 'pt-BR', p: OtherBell): string => {
  const parts: string[] = [];
  if (p.money > 0) parts.push(`£${formatGrouped(Math.round(p.money), undefined, locale)}`);
  if (p.kg > 0) parts.push(`${formatGrouped(Math.round(p.kg), undefined, locale)} kg`);
  if (p.minutes > 0)
    parts.push(locale === 'en' ? enTime(Math.round(p.minutes)) : ptTime(Math.round(p.minutes)));
  const word = OPTION_WORDS[locale][p.other] ?? p.other;
  if (locale === 'en')
    return parts.length > 0 ? `${word} would cost ${parts.join(' · ')}.` : `${word} costs nothing.`;
  return parts.length > 0 ? `${word} custaria ${parts.join(' · ')}.` : `${word} não custa nada.`;
};

const enTime = (minutes: number) =>
  minutes < 120
    ? `${formatFixed(minutes, 0, 'en')} min`
    : `${formatFixed(minutes / 60, 1, 'en')} h`;
const ptTime = (minutes: number) =>
  minutes < 120
    ? `${formatFixed(minutes, 0, 'pt-BR')} min`
    : `${formatFixed(minutes / 60, 1, 'pt-BR')} h`;

const enRisk = (orders = 0) =>
  orders <= 0
    ? 'all on time'
    : `${formatFixed(orders, 0, 'en')} ${orders === 1 ? 'order' : 'orders'} at risk of lateness`;
const ptRisk = (orders = 0) =>
  orders <= 0
    ? 'tudo no prazo'
    : `${formatFixed(orders, 0, 'pt-BR')} ${orders === 1 ? 'pedido' : 'pedidos'} em risco de atraso`;

const enWhen = ({ minutes, from, to }: ServiceBell) =>
  from === undefined || to === undefined
    ? `about ${enTime(minutes)}`
    : `${enTime(from)} to ${enTime(to)}`;
const ptWhen = ({ minutes, from, to }: ServiceBell) =>
  from === undefined || to === undefined
    ? `cerca de ${ptTime(minutes)}`
    : `${ptTime(from)} a ${ptTime(to)}`;

export const partnerProposalMessages = defineMessages({
  en: {
    kindProgramme: 'Next programme',
    kindService: 'Unit service',
    kindDispatch: 'Truck at the dock',
    reasonDispatch: '{kg} kg of tested flour is under the {customer} minimum of {minimum}.',
    optionSend: 'Send now',
    reasonProgramme: 'Programme {number} is offered: {kg} kg for three customers.',
    reasonService: '{machine} is worn and will fail in about {time}.',
    reasonServiceAgain: 'A part has arrived. {machine} will fail in about {time}.',
    reasonServiceAfterStop: 'The stop has cleared. {machine} will fail in about {time}.',
    optionAccept: 'Accept now',
    optionHold: 'Hold',
    optionService: 'Service now',
    optionQuiet: 'Service at the quiet spell',
    optionRunOn: 'Run on',
    offline: '{time} offline',
    waitFor: 'starts in {time}',
    belowMinimums: 'below {minimums}',
    partnerChoice: "Partner's choice",
    timeLeft: '{minutes} min',
    intakeSlot: 'Intake in {minutes} min',
    minutes: '{minutes} min',
    hours: '{hours} h',
    money: '£{amount}',
    kg: '{kg} kg',
    part: '{count} × {part}',
    belowSpec: 'below spec',
    nothing: 'nothing',
    lateOne: '1 order late by {time}',
    lateMany: '{count} orders late by {time}',
    riskOne: '1 order at risk of lateness',
    riskMany: '{count} orders at risk of lateness',
    noneLate: 'none late',
    gradeAtBest: 'shift grade {grade} at best',
    heldNoPart: 'no spare part: waits for a parts delivery',
    truckDelay: '{chance}% chance the next grain truck is {time} late',
    net: 'net {amount}',
    delegationAsk: 'Ask me',
    delegationGrade:
      'Accept if the forecast meets every open flour order’s grade. Ask about blends and refusals.',
    atPace: 'About {seconds} real seconds left',
    clockPaused: 'Clock paused',
    onExpiry: 'Automatic choice · {option}',
    booked: 'Booked for intake · {option}',
    hindsightCosts: 'Costs only',
    hindsightEstimates: 'Estimates made afterwards',
    bellAdviceChanged: (p: AdviceChange) => {
      const change = p.take ? 'take it now' : 'wait';
      const risk =
        p.before !== undefined && p.risk !== undefined
          ? ` Extra orders at risk went from ${formatFixed(p.before, 0, 'en')} to ${formatFixed(p.risk, 0, 'en')}.`
          : '';
      const net = p.net === undefined ? '' : ` Estimated net £${formatFixed(p.net, 2, 'en')}.`;
      return `Programme ${formatFixed(p.number, 0, 'en')}, new advice: ${change}.${risk}${net}`;
    },
    delegationDecide: 'Decide and tell me',
    proposalsHeading: 'Proposals',
    bellProposalTitle: 'Partner proposal',
    bellDecidedTitle: 'Partner decided',
    bellProgrammeProposed: (p: ProgrammeBell) =>
      `Programme ${formatFixed(p.number, 0, 'en')} is offered: ${formatGrouped(p.kg, undefined, 'en')} kg. Partner: accept now.`,
    bellServiceProposed: (p: ServiceBell) =>
      `${p.machine} is worn and will fail in ${enWhen(p)}. Partner: service now.`,
    bellServiceProposedAgain: (p: ServiceBell) =>
      `A part has arrived. ${p.machine} will fail in ${enWhen(p)}. Partner: service now.`,
    bellServiceProposedAfterStop: (p: ServiceBell) =>
      `The stop has cleared. ${p.machine} will fail in ${enWhen(p)}. Partner: service now.`,
    bellProgrammeDecided: (p: NumberBell) =>
      `The partner accepted programme ${formatFixed(p.number, 0, 'en')}.`,
    bellServiceDecided: (p: MachineBell) => `The partner took ${p.machine} offline for service.`,
    bellServiceWaits: (p: MachineBell) =>
      `The partner asked for a service on ${p.machine}. It starts when Maintenance is back.`,
    bellProgrammeRefused: (p: NumberBell) =>
      `The partner could not accept programme ${formatFixed(p.number, 0, 'en')}.`,
    bellServiceRefused: (p: MachineBell) => `The partner could not service ${p.machine}.`,
    bellDispatchProposed: (p: DispatchBell) =>
      `Flour under the ${p.customer} minimum of ${formatFixed(p.minimum, 0, 'en')} is at the dock. Partner: send it to another order.`,
    bellDispatchDecided: (p: CustomerBell) =>
      `The partner sent the truck. ${p.customer} waits for the next one.`,
    bellDispatchHeld: (p: CustomerBell) => `The partner held the truck for ${p.customer}.`,
    kindCommitment: 'Next programme early',
    optionTake: 'Take it now',
    optionWait: 'Wait',
    reasonCommitment: 'Programme {number} can be taken now, beside the one running: {kg} kg.',
    commitmentRush: 'Rush order: {customer}, {product}, due {time} after you take it.',
    grade: 'grade {grade}',
    gradeMinimum: 'minimum {minimum}',
    shortOfWheat: 'too little wheat for the open flour orders',
    subjectCommitment: 'programme {number} early',
    bellCommitmentProposed: (p: CommitmentBell) => {
      const choice = p.take === 1 ? 'take it now' : 'wait';
      return p.late > 0
        ? `Programme ${formatFixed(p.number, 0, 'en')} can be taken now: ${formatGrouped(p.kg, undefined, 'en')} kg, about ${enTime(Math.round(p.late))} late in all. Partner: ${choice}.`
        : `Programme ${formatFixed(p.number, 0, 'en')} can be taken now: ${formatGrouped(p.kg, undefined, 'en')} kg, ${enRisk(p.risk)}. Partner: ${choice}.`;
    },
    bellCommitmentTaken: (p: NumberBell) =>
      `The partner took programme ${formatFixed(p.number, 0, 'en')} beside the one running.`,
    bellCommitmentWaited: (p: NumberBell) =>
      `The partner is waiting to take programme ${formatFixed(p.number, 0, 'en')} until the running one closes.`,
    bellCommitmentRefused: (p: NumberBell) =>
      `The partner could not take programme ${formatFixed(p.number, 0, 'en')} early.`,
    bellDecidedTold: (p: DecidedBell) => `${decidedLine('en', p)} ${otherCost('en', p)}`,
    bellAsked: (p: AskedBell) => askedLine('en', p),
    kindForfeit: 'Order the line cannot make',
    optionForfeit: 'Forfeit now',
    optionKeep: 'Keep it open',
    reasonForfeit:
      '{customer} is overdue, and the best the line can make is {best}, under its {minimum}.',
    subjectForfeit: 'the order for {customer}',
    bellForfeitProposed: (p: ForfeitBell) =>
      `The best the line can make is ${formatFixed(p.best, 1, 'en')}, under the ${p.customer} minimum of ${formatFixed(p.minimum, 0, 'en')}. Partner: forfeit the order now.`,
    bellForfeitDecided: (p: CustomerBell) =>
      `The partner forfeited the order for ${p.customer}, which the line cannot make.`,
    bellForfeitRefused: (p: CustomerBell) =>
      `The partner could not forfeit the order for ${p.customer}.`,
    subjectProgramme: 'programme {number}',
    subjectDispatch: 'the truck for {customer}',
    deciderPartner: 'The partner',
    deciderOperator: 'You',
    deciderAgent: 'An agent',
    deciderNobody: 'No answer',
    recordUnanswered:
      'No answer on {subject}. {option}: {chosenCost}. {other} would have cost: {otherCost}.',
    recordLine:
      '{decider} chose {option} for {subject}: {chosenCost}. {other} would have cost: {otherCost}.',
    recordOtherBetter: 'The other answer was better.',
    answerGiven: '{decider} chose {option} for {subject}.',
    answerAwaited: 'The result is due at {time}.',
    recordRefused: '{decider} chose {option} for {subject}, but it could not run.',
    hindsightHeading: 'Hindsight record',
    hindsightChose: '{decider}: {option} ({cost})',
    hindsightMatched: 'Matched best',
    hindsightTied: 'Tied',
    hindsightBetter: 'Better: {option} ({cost})',
  },
  'pt-BR': {
    kindProgramme: 'Próximo programa',
    kindService: 'Manutenção de máquina',
    kindDispatch: 'Caminhão na doca',
    reasonDispatch:
      '{kg} kg de farinha testada estão abaixo da nota mínima da {customer}, {minimum}.',
    optionSend: 'Despachar agora',
    reasonProgramme: 'Programa {number} oferecido: {kg} kg para três clientes.',
    reasonService: '{machine} está com desgaste e vai falhar em cerca de {time}.',
    reasonServiceAgain: 'Chegou uma peça. {machine} vai falhar em cerca de {time}.',
    reasonServiceAfterStop: 'A parada terminou. {machine} vai falhar em cerca de {time}.',
    optionAccept: 'Aceitar agora',
    optionHold: 'Segurar',
    optionService: 'Fazer manutenção agora',
    optionQuiet: 'Fazer manutenção na próxima pausa',
    optionRunOn: 'Seguir rodando',
    offline: '{time} fora de operação',
    waitFor: 'começa em {time}',
    belowMinimums: 'abaixo de {minimums}',
    partnerChoice: 'Escolha do parceiro',
    timeLeft: '{minutes} min',
    intakeSlot: 'Recebimento em {minutes} min',
    minutes: '{minutes} min',
    hours: '{hours} h',
    money: '£{amount}',
    kg: '{kg} kg',
    part: '{count} × {part}',
    belowSpec: 'abaixo da especificação',
    nothing: 'nada',
    lateOne: '1 pedido atrasado em {time}',
    lateMany: '{count} pedidos atrasados em {time}',
    riskOne: '1 pedido em risco de atraso',
    riskMany: '{count} pedidos em risco de atraso',
    noneLate: 'nenhum atrasado',
    gradeAtBest: 'nota do turno {grade} no máximo',
    heldNoPart: 'sem peça de reposição: aguarda uma entrega de peças',
    truckDelay: '{chance}% de chance de o próximo caminhão de grãos atrasar {time}',
    net: 'líquido {amount}',
    delegationAsk: 'Perguntar',
    delegationGrade:
      'Aceitar se a qualidade prevista atender a todos os pedidos de farinha em aberto. Perguntar antes de misturar ou recusar.',
    atPace: 'Cerca de {seconds} segundos reais restantes',
    clockPaused: 'Relógio pausado',
    onExpiry: 'Escolha automática · {option}',
    booked: 'Recebimento agendado · {option}',
    hindsightCosts: 'Somente custos',
    hindsightEstimates: 'Estimativas feitas depois',
    bellAdviceChanged: (p: AdviceChange) => {
      const change = p.take ? 'aceitar já' : 'esperar';
      const risk =
        p.before !== undefined && p.risk !== undefined
          ? ` O número de pedidos adicionais em risco passou de ${formatFixed(p.before, 0, 'pt-BR')} para ${formatFixed(p.risk, 0, 'pt-BR')}.`
          : '';
      const net =
        p.net === undefined ? '' : ` Saldo estimado de £${formatFixed(p.net, 2, 'pt-BR')}.`;
      return `Programa ${formatFixed(p.number, 0, 'pt-BR')}, nova recomendação: ${change}.${risk}${net}`;
    },
    delegationDecide: 'Decidir e avisar',
    proposalsHeading: 'Propostas',
    bellProposalTitle: 'Proposta do parceiro',
    bellDecidedTitle: 'O parceiro decidiu',
    bellProgrammeProposed: (p: ProgrammeBell) =>
      `Programa ${formatFixed(p.number, 0, 'pt-BR')} oferecido: ${formatGrouped(p.kg, undefined, 'pt-BR')} kg. Parceiro: aceitar agora.`,
    bellServiceProposed: (p: ServiceBell) =>
      `${p.machine} está com desgaste e vai falhar em ${ptWhen(p)}. Parceiro: fazer manutenção agora.`,
    bellServiceProposedAgain: (p: ServiceBell) =>
      `Chegou uma peça. ${p.machine} vai falhar em ${ptWhen(p)}. Parceiro: fazer manutenção agora.`,
    bellServiceProposedAfterStop: (p: ServiceBell) =>
      `A parada terminou. ${p.machine} vai falhar em ${ptWhen(p)}. Parceiro: fazer manutenção agora.`,
    bellProgrammeDecided: (p: NumberBell) =>
      `O parceiro aceitou o programa ${formatFixed(p.number, 0, 'pt-BR')}.`,
    bellServiceDecided: (p: MachineBell) => `O parceiro parou ${p.machine} para manutenção.`,
    bellServiceWaits: (p: MachineBell) =>
      `O parceiro pediu a manutenção de ${p.machine}. Ela começa quando a equipe voltar.`,
    bellProgrammeRefused: (p: NumberBell) =>
      `O parceiro não conseguiu aceitar o programa ${formatFixed(p.number, 0, 'pt-BR')}.`,
    bellServiceRefused: (p: MachineBell) =>
      `O parceiro não conseguiu fazer a manutenção de ${p.machine}.`,
    bellDispatchProposed: (p: DispatchBell) =>
      `Na doca há farinha abaixo da nota mínima da ${p.customer}, ${formatFixed(p.minimum, 0, 'pt-BR')}. Parceiro: enviá-la a outro pedido.`,
    bellDispatchDecided: (p: CustomerBell) =>
      `O parceiro despachou o caminhão. A ${p.customer} espera o próximo.`,
    bellDispatchHeld: (p: CustomerBell) => `O parceiro segurou o caminhão da ${p.customer}.`,
    kindCommitment: 'Próximo programa antecipado',
    optionTake: 'Aceitar já',
    optionWait: 'Esperar',
    reasonCommitment: 'O programa {number} pode ser aceito já, junto ao que está rodando: {kg} kg.',
    commitmentRush: 'Pedido urgente: {customer}, {product}, prazo de {time} após o aceite.',
    grade: 'nota {grade}',
    gradeMinimum: 'mínimo {minimum}',
    shortOfWheat: 'trigo insuficiente para os pedidos de farinha em aberto',
    subjectCommitment: 'o programa {number} antecipado',
    bellCommitmentProposed: (p: CommitmentBell) => {
      const choice = p.take === 1 ? 'aceitar já' : 'esperar';
      return p.late > 0
        ? `O programa ${formatFixed(p.number, 0, 'pt-BR')} pode ser aceito já: ${formatGrouped(p.kg, undefined, 'pt-BR')} kg, cerca de ${ptTime(Math.round(p.late))} de atraso no total. Parceiro: ${choice}.`
        : `O programa ${formatFixed(p.number, 0, 'pt-BR')} pode ser aceito já: ${formatGrouped(p.kg, undefined, 'pt-BR')} kg, ${ptRisk(p.risk)}. Parceiro: ${choice}.`;
    },
    bellCommitmentTaken: (p: NumberBell) =>
      `O parceiro aceitou o programa ${formatFixed(p.number, 0, 'pt-BR')} junto ao que está rodando.`,
    bellCommitmentWaited: (p: NumberBell) =>
      `O parceiro vai esperar o programa atual fechar para aceitar o programa ${formatFixed(p.number, 0, 'pt-BR')}.`,
    bellCommitmentRefused: (p: NumberBell) =>
      `O parceiro não conseguiu antecipar o programa ${formatFixed(p.number, 0, 'pt-BR')}.`,
    bellDecidedTold: (p: DecidedBell) => `${decidedLine('pt-BR', p)} ${otherCost('pt-BR', p)}`,
    bellAsked: (p: AskedBell) => askedLine('pt-BR', p),
    kindForfeit: 'Pedido que a linha não consegue fazer',
    optionForfeit: 'Abrir mão agora',
    optionKeep: 'Manter aberto',
    reasonForfeit:
      'O pedido da {customer} está atrasado, e o melhor que a linha produz é {best}, abaixo do mínimo de {minimum}.',
    subjectForfeit: 'o pedido da {customer}',
    bellForfeitProposed: (p: ForfeitBell) =>
      `O melhor que a linha produz é ${formatFixed(p.best, 1, 'pt-BR')}, abaixo da nota mínima da ${p.customer}, ${formatFixed(p.minimum, 0, 'pt-BR')}. Parceiro: abrir mão do pedido agora.`,
    bellForfeitDecided: (p: CustomerBell) =>
      `O parceiro abriu mão do pedido da ${p.customer}, que a linha não consegue fazer.`,
    bellForfeitRefused: (p: CustomerBell) =>
      `O parceiro não conseguiu abrir mão do pedido da ${p.customer}.`,
    subjectProgramme: 'o programa {number}',
    subjectDispatch: 'o caminhão da {customer}',
    deciderPartner: 'O parceiro',
    deciderOperator: 'Você',
    deciderAgent: 'Um agente',
    deciderNobody: 'Sem resposta',
    recordUnanswered:
      'Sem resposta sobre {subject}. {option}: {chosenCost}. {other} teria custado: {otherCost}.',
    recordLine:
      '{decider} escolheu {option} para {subject}: {chosenCost}. {other} teria custado: {otherCost}.',
    recordOtherBetter: 'A outra resposta era melhor.',
    answerGiven: '{decider} escolheu {option} para {subject}.',
    answerAwaited: 'O resultado sai às {time}.',
    recordRefused: '{decider} escolheu {option} para {subject}, mas não foi possível executar.',
    hindsightHeading: 'Histórico em retrospecto',
    hindsightChose: '{decider}: {option} ({cost})',
    hindsightMatched: 'Melhor escolha',
    hindsightTied: 'Empate',
    hindsightBetter: 'Melhor opção: {option} ({cost})',
  },
});
