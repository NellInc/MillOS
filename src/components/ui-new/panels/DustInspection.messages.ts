import { defineMessages } from '../../../i18n';

export const dustInspectionMessages = defineMessages({
  en: {
    title: 'Dust inspection exercise',
    plan: 'Plant plan: {area} selected',
    silos: 'Silos',
    rollerMills: 'Roller mills',
    sifters: 'Sifters',
    packers: 'Packing',
    siloCase: 'After a grain delivery, a fresh band of dust marks the floor below the inlet pipe.',
    millCase: 'A pale line has reappeared along a casing seam since the last clean.',
    sifterCase:
      'The floor looks clear. Flour has collected on a beam under the raised sifter deck.',
    packerCase: 'A puff of flour escapes from the filling head each time a sack comes away.',
    report: 'Example shift report',
    siloReport:
      'Dust below the silo inlet after delivery. Report the release to the shift lead and request a check of the transfer connection.',
    millReport:
      'Dust has returned at the mill casing seam since cleaning. Ask maintenance to investigate the recurring leak.',
    sifterReport:
      'Flour on the beam below the sifter deck. Flag the high ledge for the cleaning team. Disturbing the deposit can put dust back in the air.',
    packerReport:
      'Flour escapes as each sack comes off the filling head. Request a check of dust capture at the bagging point.',
    source: 'HSE: dust prevention in food processing',
  },
  'pt-BR': {
    title: 'Exercício de inspeção de poeira',
    plan: 'Planta da fábrica: {area} em destaque',
    silos: 'Silos',
    rollerMills: 'Moinhos de rolos',
    sifters: 'Peneiras',
    packers: 'Ensacamento',
    siloCase: 'Após a entrega de grãos, surgiu uma faixa de poeira no piso sob o tubo de entrada.',
    millCase: 'Uma linha clara reapareceu na junta da carcaça desde a última limpeza.',
    sifterCase:
      'O piso parece limpo. Há farinha acumulada em uma viga sob a plataforma elevada das peneiras.',
    packerCase: 'Uma nuvem de farinha escapa do bocal de enchimento a cada retirada de saco.',
    report: 'Exemplo de relato de turno',
    siloReport:
      'Poeira sob a entrada do silo após a entrega. Avise a liderança do turno e solicite a inspeção da conexão de transferência.',
    millReport:
      'A poeira voltou à junta da carcaça do moinho após a limpeza. Peça à manutenção que investigue o vazamento recorrente.',
    sifterReport:
      'Farinha na viga sob a plataforma das peneiras. Avise a equipe de limpeza sobre o acúmulo em altura. Ao ser movimentada, a poeira pode voltar ao ar.',
    packerReport:
      'Escapa farinha a cada retirada de saco do bocal de enchimento. Solicite uma verificação da captação de poeira no ponto de ensacamento.',
    source: 'HSE: prevenção de poeira na indústria alimentícia',
  },
});
