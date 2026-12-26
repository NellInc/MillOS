import { defineMessages } from '../../../i18n';

type Count = { count: number; countText: string };

// D14: notes and disclaimers under these controls are cut; each line that
// stays is a state, a value, a question asked of the player, or a refusal.
export const workplacePackingEvidenceMessages = defineMessages({
  en: {
    // HandoffEpisodes
    handoffLabel: 'Handoff pressure rehearsals',
    handoffHeading: 'Try an agreement under pressure',
    pressureEpisode: 'Pressure episode',
    ordinaryHandoff: 'Ordinary handoff',
    responseAuthor: 'Rehearsal response author',
    beginMemberTurn: 'Begin a member turn',
    adviserNoResponse: 'Adviser, no member response',
    // FrozenPackingAdvice
    evidenceLabel: 'Plant-grounded adviser evidence',
    adviserAbstains: 'The adviser abstains from a forecast',
    conditionalBounds: 'Conditional packing and departure bounds',
    materialFlour: 'flour',
    // Milled from corn (D17): maize meal, not semolina.
    materialSemolina: 'cornmeal',
    modeledPacking:
      'Additional modeled packing: {low} to {high} kg of {material}. Conditional departure: 0 to {upper} kg.',
    factsSummary: 'Known facts, age and assumptions',
    factsUnavailable: 'Numeric plant facts are unavailable for this forecast.',
    orderAndRecipe: 'Order and recipe: ',
    orderRecipeValue: '{order}; {recipe}. Remaining {remaining}.',
    unknown: 'unknown',
    kg: '{value} kg',
    materialClock: 'Captured material clock: ',
    secondsValue: '{value} seconds.',
    intendedPace: 'Intended pace: ',
    paceValue: '{speed}x pace.',
    inspectTogether: 'Inspect evidence together',
    inputReceipt: 'Input receipt: {fingerprint}; material session {session}.',
    // MatchedPackingRehearsal
    qualityOverride: 'Higher pacing can replace the withheld release',
    qualityHeld: 'Departure remains blocked at every pace',
    qualityUnsure: 'We are unsure, compare the boundaries',
    pauseFirst: 'Pause the plant before capturing matched packing inputs.',
    inputsChangedDuring: 'Plant inputs changed during rehearsal. Pause and capture again.',
    rehearsalFailed:
      'The local packing rehearsal could not complete. No live plant state was changed.',
    qualityFailed: 'The quality-boundary rehearsal could not complete. No live state changed.',
    compareSummary: 'Compare matched packing alternatives',
    packingPrediction: 'Our packing prediction (optional)',
    discussFirst: 'Discuss before revealing the ranges',
    rehearsingPacking: 'Rehearsing packing…',
    runRehearsal: 'Run matched packing rehearsal',
    matchedInput: 'Matched input: {fingerprint}.',
    checkFreshness: 'Check rehearsal freshness',
    staleComparison: 'Inputs changed. This comparison is stale; capture again before using it.',
    resultsLabel: 'Matched packing results',
    arrangementSteady: 'Ordinary work',
    arrangementBriefing: 'Paid briefing',
    arrangementBuffer: 'Buffer pacing',
    armAbstained: 'abstained, {reason}',
    armRange: '{low} to {high} kg additionally packed; conditional departure 0 to {upper} kg.',
    firstPackingSummary: 'When did packing first appear?',
    timingLabel: 'Packing time observations',
    coarseSteps: '0.5-second steps: {value}.',
    fineSteps: '0.25-second steps: {value}.',
    noPackingObserved: 'no additional packing observed',
    minutesValue: '{value} min',
    timingQuestion:
      'If the final totals match, which timing difference would you investigate together before changing the handoff?',
    timingUnavailable: 'Timing is unavailable for this comparison.',
    releaseSummary: 'Can pacing replace a release?',
    qualityPrediction: 'Our quality prediction (optional)',
    discussQuality: 'Discuss with Quality and the coordinator',
    resolveMissing: 'Fill in the facts missing from the capture before this exercise.',
    rehearsingWithheld: 'Rehearsing withheld release…',
    rehearseWithheld: 'Rehearse withheld dispatch release',
    qualityResultsLabel: 'Quality boundary results',
    differentQuestions: 'Packing and permission answer different questions',
    recordedIdea: 'Recorded idea: {idea}.',
    noneRecorded: 'none recorded for this run',
    withheldArm:
      '{arrangement} with withheld release: {low} to {high} kg additionally packed; conditional departure {lower} to {upper} kg.',
    alreadyHeld: 'Release was already held in the captured facts.',
    alreadyZero: 'The original departure bounds were already zero.',
    independentEvidence:
      'Which independent evidence would Quality and the coordinator need before an actual departure?',
    resetQuality: 'Reset quality prediction',
    reviewLabel: 'Packing prediction review',
    rehearsalShowed: 'What did the rehearsal show?',
    ourPrediction: 'Our prediction: {prediction}.',
    anotherPrediction: 'Prepare another prediction',
    // HandoffConduct
    conductLabel: 'Handoff conduct debrief',
    treatEachOther: 'How did we treat each other?',
    challenges: (p: Count) =>
      `${p.countText} public ${p.count === 1 ? 'challenge' : 'challenges'};`,
    adviceUpdates: (p: Count) =>
      `${p.countText} evidence-driven advice ${p.count === 1 ? 'update' : 'updates'}.`,
    declined: (p: Count) =>
      p.count
        ? `${p.countText} ${p.count === 1 ? 'role' : 'roles'} recorded a declined policy ballot without a pay penalty.`
        : 'No declined policy ballot was recorded.',
    roleLedger:
      ': earned {pay} credits; rest {rest} min; extra duty {extra} min; compensation paid {compensation}; recovery delivered {recovery} min, owed {owed} min.',
    objections: (p: Count) =>
      `${p.countText} unresolved ${p.count === 1 ? 'objection' : 'objections'}.`,
    receiptsSummary: 'Public conduct receipts',
    receipt: '{minute} min, {actor}: {detail}',
  },
  'pt-BR': {
    handoffLabel: 'Ensaios de passagem de turno sob pressão',
    handoffHeading: 'Teste um acordo sob pressão',
    pressureEpisode: 'Episódio de pressão',
    ordinaryHandoff: 'Passagem de turno comum',
    responseAuthor: 'Autor da resposta no ensaio',
    beginMemberTurn: 'Comece a vez de um cooperado',
    adviserNoResponse: 'Assessor, sem resposta de cooperado',
    evidenceLabel: 'Evidências do assessor baseadas no moinho',
    adviserAbstains: 'O assessor se abstém de fazer uma previsão',
    conditionalBounds: 'Limites condicionais de ensaque e de saída',
    materialFlour: 'farinha',
    materialSemolina: 'fubá',
    modeledPacking:
      'Ensaque adicional simulado: {low} a {high} kg de {material}. Saída condicional: 0 a {upper} kg.',
    factsSummary: 'Fatos conhecidos, idade dos dados e premissas',
    factsUnavailable: 'Os fatos numéricos do moinho não estão disponíveis para esta previsão.',
    orderAndRecipe: 'Pedido e receita: ',
    orderRecipeValue: '{order}; {recipe}. Restante: {remaining}.',
    unknown: 'desconhecido',
    kg: '{value} kg',
    materialClock: 'Relógio do material na captura: ',
    secondsValue: '{value} segundos.',
    intendedPace: 'Ritmo pretendido: ',
    paceValue: '{speed}x.',
    inspectTogether: 'Examinem as evidências juntos',
    inputReceipt: 'Comprovante dos dados: {fingerprint}; sessão de material {session}.',
    qualityOverride: 'Um ritmo maior pode substituir a liberação retida',
    qualityHeld: 'A saída continua bloqueada em qualquer ritmo',
    qualityUnsure: 'Não temos certeza; vamos comparar os limites',
    pauseFirst: 'Pause o moinho antes de capturar os dados de ensaque pareados.',
    inputsChangedDuring: 'Os dados do moinho mudaram durante o ensaio. Pause e capture novamente.',
    rehearsalFailed:
      'O ensaio local de ensaque não pôde ser concluído. Nenhum estado real do moinho foi alterado.',
    qualityFailed:
      'O ensaio do limite de qualidade não pôde ser concluído. Nenhum estado real foi alterado.',
    compareSummary: 'Compare alternativas de ensaque pareadas',
    packingPrediction: 'Nosso palpite de ensaque (opcional)',
    discussFirst: 'Discutam antes de revelar as faixas',
    rehearsingPacking: 'Executando o ensaio de ensaque…',
    runRehearsal: 'Executar ensaio pareado de ensaque',
    matchedInput: 'Dados pareados: {fingerprint}.',
    checkFreshness: 'Verificar se o ensaio está atualizado',
    staleComparison:
      'Os dados mudaram. Esta comparação está desatualizada; capture novamente antes de usá-la.',
    resultsLabel: 'Resultados pareados de ensaque',
    arrangementSteady: 'Trabalho normal',
    arrangementBriefing: 'Briefing remunerado',
    arrangementBuffer: 'Ritmo pelo estoque intermediário',
    armAbstained: 'abstenção, {reason}',
    armRange: '{low} a {high} kg ensacados a mais; saída condicional de 0 a {upper} kg.',
    firstPackingSummary: 'Quando o ensaque apareceu pela primeira vez?',
    timingLabel: 'Observações do tempo de ensaque',
    coarseSteps: 'Passos de 0,5 segundo: {value}.',
    fineSteps: 'Passos de 0,25 segundo: {value}.',
    noPackingObserved: 'nenhum ensaque adicional observado',
    minutesValue: '{value} min',
    timingQuestion:
      'Se os totais finais coincidirem, qual diferença de tempo vocês investigariam juntos antes de mudar a passagem de turno?',
    timingUnavailable: 'Os tempos não estão disponíveis para esta comparação.',
    releaseSummary: 'O ritmo pode substituir uma liberação?',
    qualityPrediction: 'Nosso palpite de qualidade (opcional)',
    discussQuality: 'Discutam com a Qualidade e a coordenação',
    resolveMissing: 'Complete os fatos que faltam na captura antes deste ensaio.',
    rehearsingWithheld: 'Ensaiando a liberação retida…',
    rehearseWithheld: 'Ensaiar a expedição com liberação retida',
    qualityResultsLabel: 'Resultados do limite de qualidade',
    differentQuestions: 'Ensaque e permissão respondem a perguntas diferentes',
    recordedIdea: 'Ideia registrada: {idea}.',
    noneRecorded: 'nada registrado nesta execução',
    withheldArm:
      '{arrangement} com liberação retida: {low} a {high} kg ensacados a mais; saída condicional de {lower} a {upper} kg.',
    alreadyHeld: 'A liberação já estava retida nos fatos capturados.',
    alreadyZero: 'Os limites de saída originais já eram zero.',
    independentEvidence:
      'De quais evidências independentes a Qualidade e a coordenação precisariam antes de uma saída real?',
    resetQuality: 'Redefinir palpite de qualidade',
    reviewLabel: 'Revisão do palpite de ensaque',
    rehearsalShowed: 'O que o ensaio mostrou?',
    ourPrediction: 'Nosso palpite: {prediction}.',
    anotherPrediction: 'Preparar outro palpite',
    conductLabel: 'Conversa sobre a conduta na passagem de turno',
    treatEachOther: 'Como nos tratamos?',
    challenges: (p: Count) =>
      `${p.countText} ${p.count === 1 ? 'contestação pública' : 'contestações públicas'};`,
    adviceUpdates: (p: Count) =>
      `${p.countText} ${p.count === 1 ? 'atualização de recomendação baseada em evidências' : 'atualizações de recomendação baseadas em evidências'}.`,
    declined: (p: Count) =>
      p.count
        ? `${p.countText} ${p.count === 1 ? 'função registrou' : 'funções registraram'} uma recusa na votação do plano, sem penalidade na remuneração.`
        : 'Nenhuma recusa na votação do plano foi registrada.',
    roleLedger:
      ': já ganhou {pay} créditos; descanso {rest} min; trabalho extra {extra} min; pagamento da cobertura {compensation}; tempo de recuperação concedido {recovery} min, devido {owed} min.',
    objections: (p: Count) =>
      `${p.countText} ${p.count === 1 ? 'objeção não resolvida' : 'objeções não resolvidas'}.`,
    receiptsSummary: 'Comprovantes públicos de conduta',
    receipt: '{minute} min, {actor}: {detail}',
  },
});
