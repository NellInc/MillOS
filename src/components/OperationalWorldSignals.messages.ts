import { defineMessages } from '../i18n';

/**
 * Beacon labels float over live incident markers (not painted signage). Each
 * line stays within 22 characters so the 6 m label width holds two lines.
 * `{machine}` is the failed mill's painted designation (R.M. 103).
 */
export const operationalWorldSignalsMessages = defineMessages({
  en: {
    hotBearing: '{machine} HOT BEARING',
    filterPressureHigh: 'FILTER PRESSURE HIGH',
    sitePowerDip: 'SITE POWER DIP',
    shippingTruckDelay: 'SHIPPING TRUCK DELAY',
    grainLotHold: 'GRAIN LOT HOLD',
    packagingLow: 'PACKAGING LOW',
    highRiverLevel: 'HIGH RIVER LEVEL',
    networkDegraded: 'NETWORK DEGRADED',
    phaseRaised: 'NEEDS ATTENTION',
    phaseAcknowledged: 'ACKNOWLEDGED',
    phaseMitigated: 'RESPONSE APPLIED',
    phaseResolved: 'RESOLVED',
    hoverOpenResponse: '{label}\nOPEN RESPONSE',
  },
  'pt-BR': {
    hotBearing: '{machine} MANCAL QUENTE',
    filterPressureHigh: 'PRESSÃO ALTA NO FILTRO',
    sitePowerDip: 'QUEDA DE TENSÃO',
    shippingTruckDelay: 'ATRASO NA EXPEDIÇÃO',
    grainLotHold: 'LOTE DE GRÃOS RETIDO',
    packagingLow: 'POUCAS EMBALAGENS',
    highRiverLevel: 'NÍVEL ALTO DO RIO',
    networkDegraded: 'REDE DEGRADADA',
    phaseRaised: 'REQUER ATENÇÃO',
    phaseAcknowledged: 'RECONHECIDA',
    phaseMitigated: 'RESPOSTA APLICADA',
    phaseResolved: 'RESOLVIDA',
    hoverOpenResponse: '{label}\nABRIR RESPOSTA',
  },
});
