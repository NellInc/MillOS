import { defineMessages, upperFirst } from '../../i18n';

/**
 * Store enums render as their raw value in English (underscores spaced, and the
 * phase is capitalised by CSS), so the English messages reproduce that exactly.
 */
const PT_PART: Record<string, string> = {
  bearings: 'rolamentos',
  belts: 'correias',
  filters: 'filtros',
  motors: 'motores',
  sensors: 'sensores',
};

const PT_FAILURE: Record<string, string> = {
  mechanical: 'falha mecânica',
  electrical: 'falha elétrica',
  overheating: 'superaquecimento',
  vibration_failure: 'falha por vibração',
};

export const PT_PHASE: Record<string, string> = {
  diagnosed: 'diagnosticada',
  awaiting_parts: 'aguardando peças',
  repairing: 'em reparo',
  verification: 'em verificação',
  ready_to_restart: 'pronta para reiniciar',
  restart_requested: 'reinício solicitado',
  returned_to_service: 'de volta à operação',
};

const PT_PRIORITY: Record<string, string> = {
  high: 'alta',
  medium: 'média',
  low: 'baixa',
};

const PT_TASK_TYPE: Record<string, string> = {
  preventive: 'Preventiva',
  predictive: 'Preditiva',
};

export const predictiveMaintenancePanelMessages = defineMessages({
  en: {
    title: 'Predictive Maintenance',

    partsInventory: 'Parts Inventory',
    low: 'LOW',
    partBearings: 'Bearings',
    partBelts: 'Belts',
    partFilters: 'Filters',
    partMotors: 'Motors',
    partSensors: 'Sensors',
    /** Lower-case part name as listed in work orders and tasks. */
    part: (p: { part: string }) => p.part,

    predictiveAlerts: 'Predictive Alerts',
    noPredictedFailures: 'No predicted failures',
    failureType: (p: { type: string }) => p.type.replaceAll('_', ' '),
    estimatedWindow: (p: { window: string }) => `Estimated window: ${p.window} of game time left`,
    windowPassed: 'Estimated window passed',
    windowHours: '{hours} h',
    windowRange: '{from} to {to}',
    windowMinutes: '{minutes} min',
    scheduleFor: 'Schedule maintenance for {machine}',
    serviceAtQuietSpell: 'Service at the next quiet spell',
    schedule: 'Schedule',
    acknowledgeFor: 'Acknowledge prediction for {machine}',
    acknowledge: 'Acknowledge',
    inspectUnit: 'Inspect {machine}',
    inspect: 'Inspect',

    activeFaults: 'Active Faults',
    phase: (p: { phase: string }) => p.phase.replaceAll('_', ' '),
    service: 'Service:',
    serviceUnit: 'Autonomous service unit',
    downtime: 'Downtime:',
    parts: 'Parts: {parts}',
    awaitingStock: 'Awaiting stock: {parts}',
    repairProgress: 'Repair progress',
    dispatchServiceUnit: 'Dispatch service unit',
    repairRemaining: (p: { minutes: string | number }) =>
      `Service unit at work: ${p.minutes} min of game time left`,
    verifyRepair: 'Verify repair',
    restartMachine: 'Restart machine',
    restartQueued: 'Controlled restart queued',
    restartHeldByStop: 'Controlled restart queued: it runs once the facility stop clears',
    restartHeldByLine: 'Controlled restart queued: it runs after RESTART LINE',

    scheduledMaintenance: 'Scheduled Maintenance',
    noScheduledMaintenance: 'No scheduled maintenance',
    taskType: (p: { type: string }) => p.type.charAt(0).toUpperCase() + p.type.slice(1),
    priority: (p: { priority: string }) => p.priority,
    completeMaintenanceOn: 'Start maintenance on {machine}',
    restarting: '{name} is restarting. Start the service once it is back.',
    underRepairHint: 'Machine is under repair: complete the work order first',
    facilityStopHint: 'The facility is stopped. Clear the stop before servicing a unit.',
    partsUnavailableHint: 'Required parts are unavailable',
    belowMinimumHint: 'Not needed yet: wear is below the {minimum}% service minimum',
    complete: 'Complete',
    startService: 'Start · {minutes} min offline',
    offlineMinutesLeft: (p: { minutes: string | number }) =>
      `Offline for service · ${p.minutes} min left`,
    atQuietSpell: 'At the next quiet spell',
    maintenanceNotPerformed: 'Maintenance Not Performed',
  },
  'pt-BR': {
    title: 'Manutenção preditiva',

    partsInventory: 'Estoque de peças',
    low: 'BAIXO',
    partBearings: 'Rolamentos',
    partBelts: 'Correias',
    partFilters: 'Filtros',
    partMotors: 'Motores',
    partSensors: 'Sensores',
    part: (p: { part: string }) => PT_PART[p.part] ?? p.part,

    predictiveAlerts: 'Alertas preditivos',
    noPredictedFailures: 'Nenhuma falha prevista',
    failureType: (p: { type: string }) => PT_FAILURE[p.type] ?? p.type.replaceAll('_', ' '),
    // Singular only for a lone figure: "1 min a 5 min" is a range.
    estimatedWindow: (p: { window: string }) =>
      `Janela estimada: ${/^1(?:[.,]0+)?\s\S+$/.test(p.window.trim()) ? 'falta' : 'faltam'} ${p.window} no tempo de jogo`,
    windowPassed: 'A janela estimada já passou',
    windowHours: '{hours} h',
    windowRange: '{from} a {to}',
    windowMinutes: '{minutes} min',
    scheduleFor: 'Agendar manutenção para {machine}',
    serviceAtQuietSpell: 'Manutenção na próxima pausa da linha',
    schedule: 'Agendar',
    acknowledgeFor: 'Reconhecer a previsão de {machine}',
    acknowledge: 'Reconhecer',
    inspectUnit: 'Inspecionar {machine}',
    inspect: 'Inspecionar',

    activeFaults: 'Falhas ativas',
    phase: (p: { phase: string }) => upperFirst(PT_PHASE[p.phase] ?? p.phase.replaceAll('_', ' ')),
    service: 'Atendimento:',
    serviceUnit: 'Unidade de serviço autônoma',
    downtime: 'Tempo de parada:',
    parts: 'Peças: {parts}',
    awaitingStock: 'Aguardando estoque: {parts}',
    repairProgress: 'Progresso do reparo',
    dispatchServiceUnit: 'Enviar unidade de serviço',
    repairRemaining: (p: { minutes: string | number }) =>
      `Unidade de serviço em ação: ${String(p.minutes).trim() === '1' ? 'falta' : 'faltam'} ${p.minutes} min no tempo de jogo`,
    verifyRepair: 'Verificar reparo',
    restartMachine: 'Reiniciar máquina',
    restartQueued: 'Reinício controlado na fila',
    restartHeldByStop:
      'Reinício controlado na fila: ele ocorre assim que a parada do moinho for encerrada',
    restartHeldByLine: 'Reinício controlado na fila: ele ocorre depois de REINICIAR LINHA',

    scheduledMaintenance: 'Manutenção agendada',
    noScheduledMaintenance: 'Nenhuma manutenção agendada',
    taskType: (p: { type: string }) =>
      PT_TASK_TYPE[p.type] ?? p.type.charAt(0).toUpperCase() + p.type.slice(1),
    priority: (p: { priority: string }) => PT_PRIORITY[p.priority] ?? p.priority,
    completeMaintenanceOn: 'Iniciar a manutenção de {machine}',
    restarting: '{name} está reiniciando. Inicie a manutenção quando ela voltar.',
    underRepairHint: 'A máquina está em reparo: conclua primeiro a ordem de serviço',
    facilityStopHint:
      'O moinho está parado. Encerre a parada antes de fazer manutenção em uma máquina.',
    partsUnavailableHint: 'As peças necessárias não estão disponíveis',
    belowMinimumHint:
      'Ainda não precisa de manutenção: o desgaste está abaixo do mínimo de {minimum}%',
    complete: 'Concluir',
    startService: 'Iniciar · {minutes} min parada',
    offlineMinutesLeft: (p: { minutes: string | number }) =>
      `Parada para manutenção · ${String(p.minutes).trim() === '1' ? 'falta' : 'faltam'} ${p.minutes} min`,
    atQuietSpell: 'Na próxima pausa da linha',
    maintenanceNotPerformed: 'Manutenção não realizada',
  },
});
