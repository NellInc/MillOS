import { defineMessages } from '../i18n';

const sentenceStart = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const operationsCampaignMessages = defineMessages({
  en: {
    // Recipes
    recipeStrongWhite: 'Strong white bread flour',
    // Milled from the corn silo, so maize meal, not semolina (a durum wheat
    // product): sources in src/stores/customerNames.messages.ts (D17).
    recipeFineSemolina: 'Cornmeal',
    recipeCommunityFlour: 'Community all-purpose flour',

    // Incidents
    bearingOverheatTitle: 'Roller mill bearing overheat',
    bearingOverheatDescription: 'R.M. 101 tripped on an overheated bearing.',
    bearingOverheatDescriptionAt: '{machine} tripped on an overheated bearing.',
    dustFilterPressureTitle: 'Dust filter differential pressure',
    dustFilterPressureDescription: 'Extraction resistance is increasing around the sifting floor.',
    powerSagTitle: 'Site power sag',
    powerSagDescription: 'Incoming voltage is unstable and motor protection is limiting load.',
    delayedTruckTitle: 'Delayed dispatch truck',
    delayedTruckDescription:
      'The scheduled collection is delayed, increasing finished goods pressure.',
    supplierContaminationTitle: 'Supplier contamination alert',
    supplierContaminationDescription:
      'A source lot notification requires an immediate hold and traceability review.',
    packagingShortageTitle: 'Packaging material shortage',
    packagingShortageDescription: 'Packer consumables are below the active order requirement.',
    severeRainTitle: 'Severe rain and drainage loading',
    severeRainDescription: 'Yard drainage and the stream are rising, slowing vehicle movements.',
    controlNetworkDegradedTitle: 'Control network degraded',
    controlNetworkDegradedDescription:
      'Redundant control links have fallen below the required availability threshold.',

    // Logbook sources
    sourceRecoveryChallenge: 'Recovery challenge',
    sourceOrderScheduler: 'Order scheduler',
    sourceAutonomousExecution: 'Autonomous execution',
    sourceIncidentController: 'Incident controller',
    sourceDispatchController: 'Dispatch controller',
    sourceProductionExecution: 'Production execution',
    sourceControlLayer: 'Control layer',
    sourceScada: 'SCADA',
    sourceOperator: 'Operator',

    // Logbook messages
    logChallengeStarted: 'Started the recovery challenge: {label}.',
    logChallengeAbandoned: 'Challenge abandoned; its incident controls remain active.',
    logChallengeCompleted: 'Recovery challenge completed: {label}.',
    logChallengeFailed: 'Recovery challenge failed: {label}.',
    logProgrammeAccepted:
      'Accepted programme {number}: rush {customer} {rushKg} kg, {totalKg} kg in all. Existing material and genealogy remain unchanged.',
    logProgrammeLarger: 'Programme {number} is larger: {totalKg} kg instead of {kg} kg.',
    logProgrammeInitialized: 'Delivery programme opened.',
    logOrderActivated: '{customer}: {recipe} is now the active commitment.',
    logIncidentAcknowledged: '{title} acknowledged.',
    logSetpointWritten: '{tag} set to {reading}.',
    logOperatorMaintenance: 'Performed maintenance on {machine}.',
    logOperatorMaintenanceBooked: 'Booked {machine} for service at the next quiet spell.',
    logOperatorRestart: 'Restarted {machine}.',
    logOperatorDrillStarted: 'Started an egress verification drill.',
    logOperatorDrillEnded: 'Ended the egress verification drill.',
    logOperatorEmergencyStop: 'Pressed the facility emergency stop.',
    logOperatorEmergencyCleared: 'Released the facility emergency stop.',
    logOperatorPace: 'Set the shift pace to {pace}.',
    logOperatorBatchTest: 'Sent {batch} to the bench for a test.',
    logOperatorBatchHold: 'Put {batch} on quality hold.',
    logOperatorBatchRetest: 'Sent {batch} to the bench for a retest.',
    logOperatorBatchRecall: 'Recalled {batch} and wrote it off.',
    logIncidentMitigated: '{title} mitigated; residual effect halved.',
    logIncidentResolved: '{title} resolved and controls returned to normal.',
    logManifestAllocated: '{manifest}: {kg} kg shipped, counted towards the open orders.',
    logOrderForfeited:
      'Order for {customer} forfeited {minutes} min late with {shipped} of {required} kg shipped; penalty {fee}.',
    logOrderForfeitedUnreachable:
      'Order for {customer} forfeited {minutes} min late with {shipped} of {required} kg shipped: the best the line can make is {best}, under its {minimum}; penalty {fee}.',

    // Execution stage messages
    execPlanning: 'Production route planned.',
    execPackedResting:
      'The rest of this order is already packed; the line rests until shipping collects it.',
    execPackedPrestaging:
      'The rest of this order is packed and waits for its truck, so the line has started the next commitment for {customer}.',
    execProcessing: 'Processing {material} for the active recipe.',
    materialWheatGrain: 'wheat grain',
    materialCornGrain: 'corn grain',
    materialScheduledGrain: 'scheduled grain',
    execQualityHold: 'Finished goods are held at the quality gate.',
    execReadyToLoad: 'Released finished goods are ready at the shipping bay.',
    execLoading: 'Shipping load is {loaded} of {capacity} kg.',
    execReadyToDispatch: 'The outbound load is ready for departure.',
    execDispatched: '{kg} kg left the shipping bay.',
    execAllFulfilled:
      'All commitments fulfilled. Accept the next delivery programme or review the completed period.',
    execFulfilled: 'Commitment fulfilled.',

    // Constraints
    constraintStorageLabel: 'Storage capacity',
    constraintStorageDetail: '{percent}% of material capacity is occupied.',
    constraintFeedLabel: 'Recipe feed unavailable',
    constraintFeedDetail: (p: { material: string }) =>
      `${sentenceStart(p.material)} inventory is empty.`,
    constraintOverdueLabel: 'Commitment overdue',
    constraintDueSoonLabel: 'Commitment due soon',
    // A carried risk named by the order it is about: "Commitment overdue (Customer)".
    riskNamed: (p: { label: string; subject: string }) => `${p.label} (${p.subject})`,
    constraintOverdueDetail: (p: { customer: string; minutes: string; count: number }) =>
      `${p.customer} is ${p.minutes} ${p.count === 1 ? 'minute' : 'minutes'} overdue.`,
    constraintDueSoonDetail: (p: { customer: string; minutes: string; count: number }) =>
      p.count === 1
        ? `${p.minutes} minute remains for ${p.customer}.`
        : `${p.minutes} minutes remain for ${p.customer}.`,
    constraintDispatchLabel: 'Dispatch isolated',
    constraintDispatchDetail:
      'An active incident requires the shipping quality gate to remain closed.',
    constraintMaintenanceLabel: 'Machine stopped for repair',
    constraintMaintenanceDetail: (p: { count: number; countText: string }) =>
      `${p.countText} work order${p.count === 1 ? '' : 's'} open. Open Mill Overview, Maintenance to dispatch service, verify the repair and restart.`,
    constraintMachineDownDetail: (p: {
      machine: string;
      workOrderId: string;
      others: number;
      othersText: string;
    }) =>
      `${p.machine} is stopped on work order ${p.workOrderId}${
        p.others > 0 ? `, with ${p.othersText} more open` : ''
      }. Open Mill Overview, Maintenance to dispatch service, verify the repair and restart it.`,
  },
  'pt-BR': {
    recipeStrongWhite: 'Farinha de trigo forte para pão',
    recipeFineSemolina: 'Fubá',
    recipeCommunityFlour: 'Farinha comunitária multiuso',

    bearingOverheatTitle: 'Superaquecimento de mancal no moinho de rolos',
    bearingOverheatDescription: 'O R.M. 101 desarmou por superaquecimento de um mancal.',
    bearingOverheatDescriptionAt: 'O {machine} desarmou por superaquecimento de um mancal.',
    dustFilterPressureTitle: 'Pressão diferencial do filtro de pó',
    dustFilterPressureDescription:
      'A resistência na aspiração está aumentando no setor de peneiramento.',
    powerSagTitle: 'Queda de tensão no moinho',
    powerSagDescription:
      'A tensão de entrada está instável e a proteção dos motores está limitando a carga.',
    delayedTruckTitle: 'Caminhão de expedição atrasado',
    delayedTruckDescription:
      'A coleta programada está atrasada, aumentando a pressão sobre os produtos acabados.',
    supplierContaminationTitle: 'Alerta de contaminação do fornecedor',
    supplierContaminationDescription:
      'Uma notificação sobre um lote de origem exige retenção imediata e revisão de rastreabilidade.',
    packagingShortageTitle: 'Falta de material de embalagem',
    packagingShortageDescription:
      'Os insumos da ensacadeira estão abaixo do necessário para o pedido ativo.',
    severeRainTitle: 'Chuva forte e sobrecarga da drenagem',
    severeRainDescription:
      'O córrego e a água na drenagem do pátio estão subindo, o que desacelera a movimentação de veículos.',
    controlNetworkDegradedTitle: 'Rede de controle degradada',
    controlNetworkDegradedDescription:
      'Os links de controle redundantes caíram abaixo do limite de disponibilidade exigido.',

    sourceRecoveryChallenge: 'Desafio de recuperação',
    sourceOrderScheduler: 'Programador de pedidos',
    sourceAutonomousExecution: 'Execução autônoma',
    sourceIncidentController: 'Controlador de ocorrências',
    sourceDispatchController: 'Controlador de expedição',
    sourceProductionExecution: 'Execução da produção',
    sourceControlLayer: 'Camada de controle',
    sourceScada: 'SCADA',
    sourceOperator: 'Operador',

    logChallengeStarted: 'Desafio de recuperação iniciado: {label}.',
    logChallengeAbandoned: 'Desafio abandonado; os controles da ocorrência continuam ativos.',
    logChallengeCompleted: 'Desafio de recuperação concluído: {label}.',
    logChallengeFailed: 'Desafio de recuperação não cumprido: {label}.',
    logProgrammeAccepted:
      'Programa {number} aceito: pedido urgente da {customer}, {rushKg} kg; {totalKg} kg no total. O material e a genealogia existentes permanecem inalterados.',
    logProgrammeLarger: 'O programa {number} ficou maior: {totalKg} kg em vez de {kg} kg.',
    logProgrammeInitialized: 'Programa de entregas aberto.',
    logOrderActivated: '{customer}: {recipe} agora é o compromisso ativo.',
    logIncidentAcknowledged: 'Ocorrência reconhecida: {title}.',
    logSetpointWritten: '{tag} ajustado para {reading}.',
    logOperatorMaintenance: 'Manutenção feita em {machine}.',
    logOperatorMaintenanceBooked: 'Manutenção de {machine} marcada para a próxima pausa da linha.',
    logOperatorRestart: 'Reinício feito em {machine}.',
    logOperatorDrillStarted: 'Simulado de verificação das rotas de saída iniciado.',
    logOperatorDrillEnded: 'Simulado de verificação das rotas de saída encerrado.',
    logOperatorEmergencyStop: 'Parada de emergência do moinho acionada.',
    logOperatorEmergencyCleared: 'Parada de emergência do moinho encerrada.',
    logOperatorPace: 'Ritmo do turno ajustado para {pace}.',
    logOperatorBatchTest: '{batch} enviado à bancada para teste.',
    logOperatorBatchHold: '{batch} colocado em retenção de qualidade.',
    logOperatorBatchRetest: '{batch} enviado à bancada para reteste.',
    logOperatorBatchRecall: '{batch} recolhido e baixado como perda.',
    logIncidentMitigated: 'Ocorrência mitigada: {title}; efeito residual reduzido à metade.',
    logIncidentResolved: 'Ocorrência resolvida: {title}; controles de volta ao normal.',
    logManifestAllocated: '{manifest}: {kg} kg expedidos, contados nos pedidos em aberto.',
    logOrderForfeited:
      'Pedido da {customer} perdido com {minutes} min de atraso, {shipped} de {required} kg expedidos; multa de {fee}.',
    logOrderForfeitedUnreachable:
      'Pedido da {customer} perdido com {minutes} min de atraso, {shipped} de {required} kg expedidos: o melhor que a linha produz é {best}, abaixo do mínimo de {minimum}; multa de {fee}.',

    execPlanning: 'Rota de produção planejada.',
    execPackedResting:
      'O restante deste pedido já está ensacado; a linha aguarda até a expedição coletá-lo.',
    execPackedPrestaging:
      'O restante deste pedido está ensacado e aguarda o caminhão, então a linha já começou o próximo compromisso, para a {customer}.',
    execProcessing: 'Processando {material} para a receita ativa.',
    materialWheatGrain: 'trigo em grão',
    materialCornGrain: 'milho em grão',
    materialScheduledGrain: 'o grão programado',
    execQualityHold: 'Os produtos acabados estão retidos na liberação de qualidade.',
    execReadyToLoad: 'Os produtos acabados liberados estão prontos na doca de expedição.',
    execLoading: 'A carga de expedição está em {loaded} de {capacity} kg.',
    execReadyToDispatch: 'A carga de saída está pronta para partir.',
    execDispatched: '{kg} kg saíram da doca de expedição.',
    execAllFulfilled:
      'Todos os compromissos foram cumpridos. Aceite o próximo programa de entregas ou revise o período concluído.',
    execFulfilled: 'Compromisso cumprido.',

    constraintStorageLabel: 'Capacidade de armazenagem',
    constraintStorageDetail: '{percent}% da capacidade de material está ocupada.',
    constraintFeedLabel: 'Matéria-prima da receita em falta',
    constraintFeedDetail: (p: { material: string }) => `O estoque de ${p.material} está vazio.`,
    constraintOverdueLabel: 'Compromisso atrasado',
    constraintDueSoonLabel: 'Compromisso com prazo próximo',
    riskNamed: (p: { label: string; subject: string }) => `${p.label} (${p.subject})`,
    constraintOverdueDetail: (p: { customer: string; minutes: string; count: number }) =>
      `Compromisso da ${p.customer} atrasado em ${p.minutes} ${p.count === 1 ? 'minuto' : 'minutos'}.`,
    constraintDueSoonDetail: (p: { customer: string; minutes: string; count: number }) =>
      p.count === 1
        ? `Resta ${p.minutes} minuto para a ${p.customer}.`
        : `Restam ${p.minutes} minutos para a ${p.customer}.`,
    constraintDispatchLabel: 'Expedição isolada',
    constraintDispatchDetail:
      'Uma ocorrência ativa exige que a liberação de qualidade da expedição permaneça bloqueada.',
    constraintMaintenanceLabel: 'Máquina parada para reparo',
    constraintMaintenanceDetail: (p: { count: number; countText: string }) =>
      `${
        p.count === 1
          ? `${p.countText} ordem de serviço aberta.`
          : `${p.countText} ordens de serviço abertas.`
      } Abra Visão geral do moinho, Manutenção para enviar a unidade de serviço, verificar o reparo e reiniciar.`,
    constraintMachineDownDetail: (p: {
      machine: string;
      workOrderId: string;
      others: number;
      othersText: string;
    }) =>
      `A máquina ${p.machine} está parada na ordem de serviço ${p.workOrderId}${
        p.others > 0 ? `, com mais ${p.othersText} em aberto` : ''
      }. Abra Visão geral do moinho, Manutenção para enviar a unidade de serviço, verificar o reparo e reiniciá-la.`,
  },
});
