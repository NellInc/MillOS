import { defineMessages } from './i18n';

export const storeMessages = defineMessages({
  en: {
    alarmBadQuality: '{tag}: source signal quality is BAD',
    alarmOn: 'on',
    alarmOff: 'off',
    alarmBool: '{tag}: {state}, expected {expected}',
    alarmAtOrBelow: 'at or below',
    alarmAtOrAbove: 'at or above',
    alarmThreshold: '{tag}: {value}{unit}, {direction} the {threshold}{unit} limit',
    scadaAlertTitle: 'SCADA: {type}',
    alarmTypeBadQuality: 'BAD QUALITY',
    alarmReturnedToNormal: 'Returned to normal; acknowledge to clear.',
    alarmTypeRateOfChange: 'RATE OF CHANGE',
    bellControlSource: 'Operator (alert bell)',
  },
  'pt-BR': {
    alarmBadQuality: '{tag}: a qualidade do sinal de origem é BAD',
    alarmOn: 'ligado',
    alarmOff: 'desligado',
    alarmBool: '{tag}: {state}, o esperado era {expected}',
    alarmAtOrBelow: 'igual ou inferior ao',
    alarmAtOrAbove: 'igual ou superior ao',
    alarmThreshold: '{tag}: {value}{unit}, {direction} limite de {threshold}{unit}',
    scadaAlertTitle: 'SCADA: {type}',
    alarmTypeBadQuality: 'QUALIDADE RUIM',
    alarmReturnedToNormal: 'Voltou ao normal; reconheça para limpar.',
    alarmTypeRateOfChange: 'TAXA DE VARIAÇÃO',
    bellControlSource: 'Operador (sino de alertas)',
  },
});
