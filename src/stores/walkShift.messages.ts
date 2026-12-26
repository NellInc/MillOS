import { defineMessages } from '../i18n';

export const walkShiftMessages = defineMessages({
  en: {
    intake:
      'Last wheat delivery {lot}: moisture {moisture}%, protein {protein}%, falling number {falling} s. {action}',
    wet: 'Check drying options before tempering.',
    sprouted: 'Low falling number. Check which flour grades this lot can meet.',
    sound: 'Sound wheat. Check the finished batch against the order.',
    paired: '{tag}: {before} → {after} {unit}.',
    opposed:
      'Less grain, more current. Check the roll gap and compare the next scan before adjusting feed.',
    loadRise: 'Current rose at steady feed. Check the grain blend and roll gap.',
    forecast: 'Next reading',
    higher: 'Higher',
    same: 'Same',
    lower: 'Lower',
    mill: 'Mill',
    desk: 'Desk',
    readings: '{site} · {tag}: {before} → {after} {unit}.',
    matched: 'Prediction matched: {result}.',
    unexpected: 'Predicted: {guess}. Observed: {result}.',
    stoppedFeed: 'Feed reached zero. Check the inlet and upstream supply before blaming the motor.',
    returnedFeed: 'Feed resumed. Compare motor current as grain returns to the rolls.',
    due: 'At clock-in: {customer} · {kg} kg outstanding · due in {minutes} min.',
    overdue: 'At clock-in: {customer} · {kg} kg outstanding · {minutes} min overdue.',
    open: '{customer} · {kg} kg shipped on watch · {left} kg outstanding.',
    filled: '{customer} · {kg} kg shipped on watch · order filled.',
    cancelled: '{customer} · {kg} kg shipped on watch · order cancelled.',
  },
  'pt-BR': {
    intake:
      'Última entrega de trigo {lot}: umidade {moisture}%, proteína {protein}%, número de queda {falling} s. {action}',
    wet: 'Confira as opções de secagem antes do condicionamento.',
    sprouted: 'Número de queda baixo. Confira quais tipos de farinha o lote pode atender.',
    sound: 'Trigo sadio. Compare o lote final com o pedido.',
    paired: '{tag}: {before} → {after} {unit}.',
    opposed:
      'Menos grãos e mais corrente. Confira a abertura dos rolos e a próxima leitura antes de ajustar a alimentação.',
    loadRise:
      'A corrente subiu com alimentação estável. Confira a mistura de grãos e a abertura dos rolos.',
    forecast: 'Próxima leitura',
    higher: 'Maior',
    same: 'Igual',
    lower: 'Menor',
    mill: 'Moinho',
    desk: 'Console',
    readings: '{site} · {tag}: {before} → {after} {unit}.',
    matched: 'Previsão confirmada: {result}.',
    unexpected: 'Previsão: {guess}. Leitura: {result}.',
    stoppedFeed:
      'A alimentação chegou a zero. Verifique a entrada e o abastecimento antes de atribuir a falha ao motor.',
    returnedFeed:
      'A alimentação voltou. Compare a corrente do motor com a volta dos grãos aos rolos.',
    due: 'Na entrada: {customer} · faltam {kg} kg · prazo de {minutes} min.',
    overdue: 'Na entrada: {customer} · faltam {kg} kg · atraso de {minutes} min.',
    open: '{customer} · {kg} kg enviados no turno · faltam {left} kg.',
    filled: '{customer} · {kg} kg enviados no turno · pedido atendido.',
    cancelled: '{customer} · {kg} kg enviados no turno · pedido cancelado.',
  },
});
