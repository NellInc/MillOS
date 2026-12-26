import { defineMessages } from '../i18n';

/**
 * The words on a result picture (pictureWords.ts). They are read by somebody who
 * has never seen the game, so they name things plainly: no programme numbers, no
 * panel names. Numbers and their units are joined by a no-break space.
 */
export const pictureWordsMessages = defineMessages({
  en: {
    intro: 'A game about a flour mill run with an AI partner',
    choices: 'The player’s choices',
    site: 'millos.net',

    valleyName: (p: { shifts: string; n: number }) =>
      `What the valley called it after ${p.shifts}\u00a0${p.n === 1 ? 'shift' : 'shifts'}`,

    delivered: '{kg}\u00a0kg delivered',
    deliveredNothing: 'Nothing delivered',
    oneOrder: (p: { customer: string; late: number }) =>
      `1\u00a0order for ${p.customer}, ${p.late ? 'late' : 'on time'}`,
    orders: (p: { orders: string; buyers: string; customer: string; late: number; all: number }) =>
      `${p.orders}\u00a0orders for ${p.customer || `${p.buyers}\u00a0buyers`}, ${
        p.late === 0 ? 'all on time' : p.late === p.all ? 'all late' : `${p.late}\u00a0late`
      }`,
    noneFinished: 'No order completed yet',
    noneDue: 'No order was due',
    lost: (p: { count: number }) => `${p.count}\u00a0${p.count === 1 ? 'order' : 'orders'} lost`,
    overdue: (p: { count: number }) =>
      `${p.count}\u00a0${p.count === 1 ? 'order' : 'orders'} overdue`,
    dayShift: (p: { day: string; shift: string }) =>
      `Day\u00a0${p.day}, ${p.shift === 'night' ? 'night' : p.shift}\u00a0shift`,
    grade: 'Grade\u00a0{grade}',
    netMade: '£{amount} made after costs',
    netLost: '£{amount} lost after costs',
    netEven: 'broke even after costs',

    partnerRan: 'The AI partner ran the shift.',
    agentRan: 'Another AI made the choices.',
    walked: 'The player walked the floor and read the instruments.',

    // What the player did, by the question and the answer.
    'programme:accept': 'Took on the next orders at once',
    'programme:hold': 'Held the next orders back',
    'commitment:take': 'Took on the next orders early',
    'commitment:wait': 'Let the next orders wait',
    'service:service': 'Serviced {machine} at once',
    'service:quiet': 'Booked a service for {machine} at a quiet time',
    'service:run-on': 'Kept {machine} running without a service',
    'dispatch:send': 'Sent the truck for {customer} without waiting',
    'dispatch:hold': 'Held the truck for {customer}',
    'forfeit:forfeit': 'Gave up the late order for {customer}',
    'forfeit:keep': 'Kept the late order for {customer} open',
    'intake:accept': 'Accepted a delivery of wheat',
    'intake:blend': 'Blended a delivery of wheat',
    'intake:refuse': 'Refused a delivery of wheat',
    'temper:standard': 'Used wet wheat as it came',
    'temper:dry-first': 'Dried wet wheat before milling it',
    'capacity:sign-contract': 'Signed a contract with {buyer}',
    'capacity:no-contract': 'Turned down a contract with {buyer}',
    'size:larger-programme': 'Took on a larger programme',
    'size:ordinary-programme': 'Kept a programme to its ordinary size',
    incident: '{subject}: {option}',
    other: 'Chose “{option}” for {subject}',

    // How it turned out, an hour on, as the record has it.
    couldNot: 'It could not be done.',
    betterBy: 'It turned out £{amount} better than “{other}”.',
    better: 'It turned out better than “{other}”.',
    best: 'It turned out to be the best choice.',
    worseBy: '“{other}” would have been £{amount} better.',
    worse: '“{other}” would have been better.',
    contractPaid: 'It earned £{amount}.',
    contractMissed: 'It cost a £{amount} penalty.',
    contractWouldPay: 'It would have earned £{amount}.',
    contractWouldMiss: 'It would have cost a £{amount} penalty.',
  },
  'pt-BR': {
    intro: 'Um jogo sobre um moinho e seu parceiro de IA',
    choices: 'As escolhas de quem jogou',
    site: 'millos.net',

    valleyName: (p: { shifts: string; n: number }) =>
      `Como o vale o chamava após ${p.shifts}\u00a0${p.n === 1 ? 'turno' : 'turnos'}`,

    delivered: '{kg}\u00a0kg entregues',
    deliveredNothing: 'Nada foi entregue',
    oneOrder: (p: { customer: string; late: number }) =>
      `1\u00a0pedido da ${p.customer}, ${p.late ? 'com atraso' : 'no prazo'}`,
    orders: (p: { orders: string; buyers: string; customer: string; late: number; all: number }) =>
      `${p.orders}\u00a0pedidos ${p.customer ? `da ${p.customer}` : `de ${p.buyers}\u00a0compradores`}, ${
        p.late === 0
          ? 'todos no prazo'
          : p.late === p.all
            ? 'todos com atraso'
            : `${p.late}\u00a0com atraso`
      }`,
    noneFinished: 'Nenhum pedido concluído ainda',
    noneDue: 'Nenhum pedido vencia neste turno',
    lost: (p: { count: number }) =>
      `${p.count}\u00a0${p.count === 1 ? 'pedido perdido' : 'pedidos perdidos'}`,
    overdue: (p: { count: number }) =>
      `${p.count}\u00a0${p.count === 1 ? 'pedido atrasado' : 'pedidos atrasados'}`,
    dayShift: (p: { day: string; shift: string }) =>
      `Dia\u00a0${p.day}, turno da\u00a0${
        p.shift === 'morning' ? 'manhã' : p.shift === 'afternoon' ? 'tarde' : 'noite'
      }`,
    grade: 'Nota\u00a0{grade}',
    netMade: 'ganho de £{amount} após os custos',
    netLost: 'perda de £{amount} após os custos',
    netEven: 'nem ganho nem perda após os custos',

    partnerRan: 'O parceiro de IA conduziu o turno.',
    agentRan: 'Outra IA fez as escolhas.',
    walked: 'Quem jogou percorreu o moinho e leu os instrumentos.',

    'programme:accept': 'Aceitou os próximos pedidos na hora',
    'programme:hold': 'Segurou os próximos pedidos',
    'commitment:take': 'Antecipou os próximos pedidos',
    'commitment:wait': 'Deixou os próximos pedidos para depois',
    'service:service': 'Fez a manutenção de {machine} na hora',
    'service:quiet': 'Marcou a manutenção de {machine} para uma pausa',
    'service:run-on': 'Manteve {machine} rodando sem manutenção',
    'dispatch:send': 'Despachou o caminhão da {customer} sem esperar',
    'dispatch:hold': 'Segurou o caminhão da {customer}',
    'forfeit:forfeit': 'Abriu mão do pedido atrasado da {customer}',
    'forfeit:keep': 'Manteve aberto o pedido atrasado da {customer}',
    'intake:accept': 'Aceitou uma entrega de trigo',
    'intake:blend': 'Misturou uma entrega de trigo',
    'intake:refuse': 'Recusou uma entrega de trigo',
    'temper:standard': 'Usou o trigo úmido como veio',
    'temper:dry-first': 'Secou o trigo úmido antes de moer',
    'capacity:sign-contract': 'Assinou um contrato: {buyer}',
    'capacity:no-contract': 'Recusou um contrato: {buyer}',
    'size:larger-programme': 'Aceitou um programa maior',
    'size:ordinary-programme': 'Manteve um programa no tamanho normal',
    incident: '{subject}: {option}',
    other: 'Escolheu “{option}” para {subject}',

    couldNot: 'Não foi possível executar.',
    betterBy: 'O resultado foi £{amount} melhor que o de “{other}”.',
    better: 'O resultado foi melhor que o de “{other}”.',
    best: 'Foi a melhor das escolhas.',
    worseBy: '“{other}” teria sido £{amount} melhor.',
    worse: '“{other}” teria sido melhor.',
    contractPaid: 'Rendeu £{amount}.',
    contractMissed: 'Custou uma multa de £{amount}.',
    contractWouldPay: 'Teria rendido £{amount}.',
    contractWouldMiss: 'Teria custado uma multa de £{amount}.',
  },
});
