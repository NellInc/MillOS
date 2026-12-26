import { defineMessages } from '../../../i18n';

interface Totals {
  deliveries: number;
  deliveriesText: string;
  buyersText: string;
  net: string;
}

export const firstShiftsMessages = defineMessages({
  en: {
    title: 'First shifts',
    titleDone: 'First shifts done',
    delivery: 'First delivery',
    contract: 'First contract paid',
    buyer: 'Second buyer',
    met: 'done',
    totals: (p: Totals) =>
      `${p.deliveriesText} ${p.deliveries === 1 ? 'delivery' : 'deliveries'}, ${p.buyersText} buyers, ${p.net} net margin`,
  },
  'pt-BR': {
    title: 'Primeiros turnos',
    titleDone: 'Primeiros turnos concluídos',
    delivery: 'Primeira entrega',
    contract: 'Primeiro contrato pago',
    buyer: 'Segundo comprador',
    met: 'meta cumprida',
    totals: (p: Totals) =>
      `${p.deliveriesText} ${p.deliveries === 1 ? 'entrega' : 'entregas'}, ${p.buyersText} compradores, resultado líquido de ${p.net}`,
  },
});
