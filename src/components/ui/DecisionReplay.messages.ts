import { defineMessages, upperFirst } from '../../i18n';

/** pt-BR names for AIDecision enum values; English shows the raw value, as before. */
export const PT_DECISION_TYPES: Record<string, string> = {
  coordination: 'coordenação',
  optimization: 'otimização',
  prediction: 'previsão',
  maintenance: 'manutenção',
  safety: 'segurança',
};

export const PT_DECISION_STATUSES: Record<string, string> = {
  pending: 'pendente',
  in_progress: 'em andamento',
  completed: 'concluída',
  superseded: 'substituída',
};

export const PT_DECISION_PRIORITIES: Record<string, string> = {
  low: 'baixa',
  medium: 'média',
  high: 'alta',
  critical: 'crítica',
};

const PT_DISPOSITIONS: Record<string, string> = {
  accepted: 'aceita',
  modified: 'modificada',
  rejected: 'rejeitada',
  deferred: 'adiada',
  automatic: 'automática',
};

const PT_SOURCES: Record<string, string> = {
  simulation: 'simulação',
  scada: 'SCADA',
  control: 'controle',
  schedule: 'programação',
  prediction: 'previsão',
};

const PT_QUALITIES: Record<string, string> = {
  good: 'boa',
  uncertain: 'incerta',
  stale: 'desatualizada',
  bad: 'ruim',
};

/* Keys of AIDecision.measuredOutcome.measurements (productionStore). */
const EN_MEASUREMENTS: Record<string, string> = {
  totalBagsProduced: 'total bags produced',
};
const PT_MEASUREMENTS: Record<string, string> = {
  throughput: 'vazão',
  efficiency: 'eficiência',
  uptime: 'tempo ativo',
  quality: 'qualidade',
  totalBagsProduced: 'sacos produzidos',
};
// An unknown camelCase key still reads as words: "someMetric" -> "some metric".
const spacedKey = (key: string): string => key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();

/* Text values and units productionStore records in an evidence snapshot. */
const PT_OBSERVATION_TEXT: Record<string, string> = {
  running: 'em operação',
  idle: 'ociosa',
  warning: 'em alerta',
  critical: 'em estado crítico',
};
const PT_UNITS: Record<string, string> = {
  'bags/h': 'sacos/h',
};

export const decisionReplayMessages = defineMessages({
  en: {
    dialogLabel: 'Decision replay',
    title: 'Decision Replay',
    close: 'Close',
    type: (p: { value: string }) => p.value,
    status: (p: { value: string }) => p.value,
    timestamp: 'Timestamp',
    advice: 'Advice',
    adviceReceived: 'Advice received',
    adviceOnly: 'Advice only. This plan issued no control command.',
    originalReadings: 'Readings sent to the model',
    readingsUnavailable: 'Original readings unavailable.',
    focusMachine: 'Focus machine',
    expectedImpact: 'Expected Impact',
    affectedMachine: 'Affected Machine',
    inspectOnFloor: 'Inspect on floor',
    inspectMachine: 'Inspect {machine} on the mill floor',
    evidenceSnapshot: 'Evidence snapshot',
    observation: 'Observation',
    value: 'Value',
    sourceAndQuality: 'Source and quality',
    sourceQuality: (p: { source: string; quality: string }) => `${p.source}, ${p.quality}`,
    observationText: (p: { value: string }) => p.value,
    observationUnit: (p: { unit: string }) => p.unit,
    assumptions: 'Assumptions',
    alternativesConsidered: 'Alternatives considered',
    affectedSystems: 'Affected systems',
    affectedEquipment: 'Affected equipment',
    decisionResponse: 'Decision response',
    disposition: (p: { value: string }) => p.value,
    awaitingResponse: 'Awaiting a response.',
    noControlResponse: 'No control response was recorded.',
    measuredOutcome: 'Measured outcome',
    noMeasuredResult: 'No measured result has been recorded for this decision.',
    // English is capitalised by CSS, as before.
    measurementLabel: (p: { key: string }) => EN_MEASUREMENTS[p.key] ?? spacedKey(p.key),
    closeReplay: 'Close Replay',
    viewDetails: 'View details: {action}',
  },
  'pt-BR': {
    dialogLabel: 'Reprodução da decisão',
    title: 'Reprodução da decisão',
    close: 'Fechar',
    type: (p: { value: string }) => PT_DECISION_TYPES[p.value] ?? p.value,
    status: (p: { value: string }) => PT_DECISION_STATUSES[p.value] ?? p.value,
    timestamp: 'Horário',
    advice: 'Orientação',
    adviceReceived: 'Orientação recebida',
    adviceOnly: 'Apenas orientação. Este plano não enviou comandos de controle.',
    originalReadings: 'Leituras enviadas ao modelo',
    readingsUnavailable: 'Leituras originais indisponíveis.',
    focusMachine: 'Máquina em foco',
    expectedImpact: 'Impacto esperado',
    affectedMachine: 'Máquina afetada',
    inspectOnFloor: 'Inspecionar no moinho',
    inspectMachine: 'Inspecionar {machine} no moinho',
    evidenceSnapshot: 'Instantâneo das evidências',
    observation: 'Observação',
    value: 'Valor',
    sourceAndQuality: 'Fonte e qualidade',
    sourceQuality: (p: { source: string; quality: string }) =>
      `${PT_SOURCES[p.source] ?? p.source}, ${PT_QUALITIES[p.quality] ?? p.quality}`,
    observationText: (p: { value: string }) => PT_OBSERVATION_TEXT[p.value] ?? p.value,
    observationUnit: (p: { unit: string }) => PT_UNITS[p.unit] ?? p.unit,
    assumptions: 'Premissas',
    alternativesConsidered: 'Alternativas consideradas',
    affectedSystems: 'Sistemas afetados',
    affectedEquipment: 'Equipamentos afetados',
    decisionResponse: 'Resposta à decisão',
    disposition: (p: { value: string }) => upperFirst(PT_DISPOSITIONS[p.value] ?? p.value),
    awaitingResponse: 'Aguardando resposta.',
    noControlResponse: 'Nenhuma resposta de controle foi registrada.',
    measuredOutcome: 'Resultado medido',
    noMeasuredResult: 'Nenhum resultado medido foi registrado para esta decisão.',
    measurementLabel: (p: { key: string }) =>
      upperFirst(PT_MEASUREMENTS[p.key] ?? spacedKey(p.key)),
    closeReplay: 'Fechar reprodução',
    viewDetails: 'Ver detalhes: {action}',
  },
});
