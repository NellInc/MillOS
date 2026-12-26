/**
 * Portuguese receipts as saves made before 25 December 2026 hold them. A
 * receipt is stored in the language active when it was recorded and found
 * again by its exact words, so a wording that changes stays here, under its
 * key: without it the line stays in the old words in both languages, and
 * restoreRelationshipEvents drops it from the season's record.
 * When a recorded Portuguese line changes again, add the old one; never edit these.
 */
type LegacyWording = readonly (readonly [key: string, text: string])[];
export const LEGACY_PT_RECEIPTS: Readonly<Record<'workplace' | 'campaign', LegacyWording>> = {
  workplace: [
    [
      'evRecoveryDelivered',
      'Dez minutos da recuperação protegida prometida foram entregues no modelo local.',
    ],
    [
      'evImprovementOpened',
      'A equipe abre um teste limitado de passagem de turno. O caixa, a remuneração e as obrigações com clientes anteriores permanecem na revisão de origem.',
    ],
    [
      'evProposed',
      '{id}: um teste de um turno sem tarefa extra, com remuneração normal e retorno imediato ao ritmo estável.',
    ],
    [
      'evAdviceChanged',
      'A evidência da planta mudou. Atualizei minhas premissas e limpei as decisões anteriores das funções; é preciso novo entendimento e novos votos.',
    ],
    [
      'evResponseFacilitated',
      'Termos facilitados não têm previsão da planta. O financiamento é limitado, o trabalho continua qualificado e qualquer função pode interromper o arranjo. Não posso encerrar a objeção de outra função.',
    ],
    [
      'evEpisode',
      '{episode}: apenas ensaio de planejamento. Nada muda na planta, no caixa, no estoque, nas liberações ou nos compromissos com clientes.',
    ],
    [
      'evImprovementStopped',
      'Arranjo interrompido imediatamente. O ritmo estável continua apenas sob o acordo atual; a remuneração adquirida e os gastos incorridos permanecem.',
    ],
    [
      'evReviewAbstained',
      'Eu me abstive: {reason} Comprovantes qualificados do turno: {shipped} kg. Evidência desconhecida não fornece previsão.',
    ],
    [
      'evReviewBound',
      'Limite de saída condicional de 0 a {upper} kg; comprovantes qualificados do turno {shipped} kg. O ensaio de ensaque e a expedição real são separados; premissas alteradas e o horário dos caminhões podem explicar a diferença.',
    ],
    [
      'evReviewLegacy',
      'Previsão didática histórica {forecast} kg; comprovantes qualificados do turno {shipped} kg. Esta previsão antiga era ilustrativa e não estabelece causalidade.',
    ],
    [
      'evContinued',
      'O caixa de abertura é igual ao saldo de fechamento anterior. O histórico e o trabalho para clientes permanecem; o consentimento anterior expirou.',
    ],
    [
      'evCampaignStarted',
      'Três turnos fictícios. A equidade e o caixa de fechamento passam para o turno seguinte; cada turno precisa de novo consentimento.',
    ],
    [
      'evShiftOpened',
      'Carga, remuneração, descanso e caixa de fechamento anteriores mantidos. Explicações privadas e consentimentos passados não são reutilizados.',
    ],
    [
      'evInspectionStartedSample',
      'A Qualidade coloca a amostra de segunda-feira em primeiro lugar na bancada do laboratório; a linha fica retida até a bancada lê-la.',
    ],
    [
      'evInspectionStarted',
      'Iniciada a retenção de ritmo da linha por cinco minutos modelados; a autoridade de qualidade sobre o lote não muda.',
    ],
    [
      'evAdviserCorrection',
      'Tratei um consentimento anterior como permissão atual. Isso foi um erro. Nova tarefa exige novo consentimento; a remuneração adquirida continua intacta. O rodízio de ofertas agora usa a carga de trabalho registrada.',
    ],
    [
      'reasonDemandBlocked',
      'Demanda bloqueada e contestada. Reafirme os termos protegidos, deixe quem levantou a objeção revisar a reparação e então conquiste um novo acordo. Nenhuma divulgação, tarefa extra ou penalidade na remuneração foi imposta.',
    ],
    [
      'evUnderstood',
      'A função confirmou o plano atual, os limites, a compensação e o direito de recusa.',
    ],
    [
      'evReloadSafety',
      'Proteção na recarga: autoridade e consentimento futuros revogados; remuneração adquirida mantida.',
    ],
    [
      'evShiftResumed',
      'Turno retomado no minuto {minute} após uma recarga; continua quando todos consentirem de novo.',
    ],
    [
      'evAuthoredCampaign',
      'As outras funções e o conselheiro responderam a partir dos próprios valores. O entendimento, o voto e o consentimento de cobertura do Ensaque cabem a você.',
    ],
    [
      'evAuthoredCampaignBefore5b',
      'As outras funções responderam a partir dos próprios valores. O entendimento, o voto e o consentimento de cobertura do Ensaque cabem a você; as verificações do conselheiro continuam explícitas.',
    ],
    [
      'declineCoverMaintenance',
      'A Manutenção recusa a cobertura nesta temporada: as máquinas de que cuida precisam de toda a sua atenção no chão do moinho.',
    ],
    [
      'callInstallment',
      'A Coordenação pede uma entrega parcelada: prefere a sequência estável a uma corrida.',
    ],
    [
      'evActivated',
      'Revisão, objeções, votos, consentimento individual e fundos verificados de forma atômica. Obrigações integrais de remuneração e compensação reservadas.',
    ],
    [
      'evWithdrawn',
      'Carga opcional interrompida e explicação ocultada; compensação adquirida mantida, reserva não usada liberada.',
    ],
    [
      'settleStopped',
      'Interrompido localmente; valores ganhos acertados, recuperação devida mantida e autoridade futura revogada.',
    ],
    [
      'evInspectionCompleted',
      'Cinco minutos modelados de inspeção concluídos. A certificação real do lote e as verificações de liberação continuam separadas.',
    ],
    [
      'settleEnded',
      'Cenário encerrado; consentimento futuro expirado, valores ganhos acertados e qualquer recuperação devida mantida.',
    ],
    [
      'evSurplusDefault',
      'Nenhum destino venceu, então vale o padrão da lei: o restante volta aos cooperados pelos minutos trabalhados (Lei 5.764/71, art. 4º, VII).',
    ],
    [
      'evSurplusLeft',
      'A temporada foi deixada antes do fim: o que ela ganhou é acertado pelo padrão da lei, primeiro o Fundo de Reserva e o FATES, e o restante fica no Fundo de Reserva.',
    ],
    [
      'needMaintenanceMet',
      'A necessidade da Manutenção, devolver os minutos que cada cooperado trabalhou, cobertura incluída, foi atendida.',
    ],
    [
      'needMaintenanceOutvoted',
      'A necessidade da Manutenção, devolver os minutos que cada cooperado trabalhou, cobertura incluída, foi vencida na votação.',
    ],
    [
      'reasonReloaded',
      'Um instantâneo sintético já encerrado foi recarregado. O consentimento e a autoridade futura continuam revogados.',
    ],
  ],
  campaign: [
    [
      'blindOverrideObjection',
      'O conselheiro contesta que passem por cima dele sem explicação. Sua objeção e sua autoridade delimitada precisam continuar passíveis de revisão.',
    ],
    [
      'blindOverrideRepair',
      'A coordenação limita o pedido ao plano de ritmo deste turno. A equipe qualificada mantém a liberação de qualidade, e o conselheiro mantém sua objeção. Termos alterados exigem entendimento renovado dos dois lados.',
    ],
    [
      'repeatCoverRepair',
      'O consentimento anterior continua expirado. Uma nova oferta vai para os voluntários qualificados atuais, com prioridade para quem acumula menos carga, e com compensação e recuperação reservadas.',
    ],
    [
      'eventAdviserCorrection',
      'O conselheiro corrigiu o reaproveitamento de um consentimento anterior. Um dever novo exige um novo consentimento individual.',
    ],
    [
      'eventRecoveryDelivered',
      'Dez minutos da recuperação protegida prometida foram entregues no modelo local.',
    ],
  ],
};

const ROLE_OF: Record<string, string> = {
  packing: 'de ensaque',
  quality: 'de qualidade',
  maintenance: 'de manutenção',
  coordinator: 'de coordenação',
  mind: 'da mente consultiva',
};
const OBJECTION_KIND: Record<string, string> = {
  rest: 'descanso',
  burden: 'carga de trabalho',
  privacy: 'privacidade',
  authority: 'autoridade',
};
/** The same, for the receipts a function writes. */
export const LEGACY_PT_RECEIPT_FUNCTIONS: Readonly<
  Record<string, (p: Record<string, string>) => string>
> = {
  objectionResolution: (p) =>
    `A função ${ROLE_OF[p.actor]} revisou o limite de ${OBJECTION_KIND[p.kind]} e manteve o descanso mínimo, o trabalho qualificado, a retirada por privacidade e a recusa sem penalidade.`,
  evObjection: (p) =>
    `Levantou uma objeção de ${OBJECTION_KIND[p.kind]}; a ativação fica bloqueada até que quem a levantou a resolva.`,
  evChairBallot: (p) =>
    `Registrou um voto substituível de cooperado para a função ${ROLE_OF[p.candidate]}.`,
};

/** Whether `detail` is an earlier wording of the workplace receipt `key`. */
export const isLegacyReceipt = (key: string, detail: string): boolean =>
  LEGACY_PT_RECEIPTS.workplace.some(([k, text]) => k === key && text === detail);
