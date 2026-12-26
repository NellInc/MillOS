import { defineMessages, formatFixed } from '../i18n';

/** Reasons the workplace store returns to the workplace panels. */
export const workplaceStoreMessages = defineMessages({
  en: {
    useCurrentTurn:
      'Hand over to this role and use its current turn. Facilitators cannot record participant decisions.',
    challengeCannotSpeak:
      'This authored challenge cannot speak for a participant. Hand over to the affected role to raise its own objection.',
    answerChecksFirst:
      'Answer the current mandate, refusal and optional-duty checks correctly before confirming understanding.',
    simulatedResponsesDisabled:
      'Separate turns require each role’s decision. Simulated responses are disabled.',
    endTurnBeforeSetup: 'End the participant turn before facilitator setup or settlement.',
    finishReplayBeforeObligations:
      'Finish or forget the matched replay before continuing workplace obligations.',
    chooseModeBeforeScenario:
      'Choose the interaction mode only before opening an untouched scenario.',
    chooseFictionalRole:
      'End the previous turn and choose a fictional role in an open scenario, outside replay.',
    knownAnswerRequired: 'Use a known answer in the current participant turn.',
    answerUnchanged: 'Answer unchanged.',
    roleDecisionsOnly: 'Participant dispatch accepts role decisions only.',
    readBeforeReload: 'Read the current workplace outside replay before rehearsing reload.',
    reloadRehearsed:
      'Local reload rehearsal completed. Future authority expired; earned pay and recovery remain in review.',
    endTurnBeforeArchive: 'End the participant turn before archiving.',
    endTurnBeforeLeave: 'End the participant turn before leaving the season.',
    reviewChanged: 'The review changed. Read its current outcome first.',
    finishReplayFirst: 'Finish or forget the matched replay first.',
    completeThreeShifts: 'Complete all three shifts before archiving a review.',
    resumePausedBeforeArchive:
      'A reload paused the final shift before its end. Resume it, then finish or end it, before archiving.',
    resumeStoppedBeforeArchive:
      'A safety stop or an objection paused the final shift. Resume it, then finish or end it, before archiving.',
    settleBeforeArchive:
      'Deliver owed recovery and settle objections and reserved pay before archiving.',
    // Review 2: an archived season never loses its pool.
    settleSurplusBeforeArchive: 'Share the season’s surplus first.',
    trialNeedsOpenOrder:
      'That order is delivered. A trial needs one still to ship: wait for the mill’s next order.',
    reviewNotValidated: 'This review could not be validated for the archive.',
    openCommitmentRequired:
      'Choose an open, quality-qualified customer commitment with no active recovery challenge.',
    firstDeliveryFirst: 'The cooperative season starts after the first delivery.',
    authoredRoleAnswers:
      'You are Packing. The other roles answer for themselves: hear their responses.',
    safetyStopHolds:
      'The safety stop holds this agreement. No new work during an emergency or drill.',
    restartLineFirst: 'The line is still stopped. Press RESTART LINE in Safety first.',
    endTurnBeforeActivation: 'End the participant turn before facilitator activation.',
    materialSessionChanged:
      'The physical material session changed. Historical receipts cannot authorise a new agreement.',
    freshAdviceRequired:
      'Plant evidence or the intended pace changed. Hear a fresh adviser response, then confirm understanding and ballots again.',
    dispatchEvidenceRequired:
      'Current quality-qualified dispatch evidence is required before funding a trial.',
    seasonLeft: (p: { shift: number }) =>
      `Season left early at shift ${formatFixed(p.shift, 0)} of 3. Its pay, recovery and receipts are kept under Seasons left early.`,
  },
  'pt-BR': {
    useCurrentTurn:
      'Passe para esta função e use a vez atual dela. Os facilitadores não podem registrar decisões dos participantes.',
    challengeCannotSpeak:
      'Esta contestação roteirizada não pode falar por um participante. Passe a vez para a função afetada para que ela apresente a própria objeção.',
    answerChecksFirst:
      'Responda corretamente às verificações atuais de autorização, recusa e tarefa opcional antes de confirmar o entendimento.',
    simulatedResponsesDisabled:
      'O modo “cada um na sua vez” exige a decisão de cada função. As respostas simuladas estão desativadas.',
    endTurnBeforeSetup:
      'Encerre a vez do participante antes da configuração ou do acerto final pelo facilitador.',
    finishReplayBeforeObligations:
      'Conclua ou descarte a reprodução pareada antes de continuar as obrigações do local de trabalho.',
    chooseModeBeforeScenario:
      'Escolha o modo de interação somente antes de abrir um cenário ainda não iniciado.',
    chooseFictionalRole:
      'Encerre a vez anterior e escolha uma função fictícia em um cenário aberto, fora da reprodução.',
    knownAnswerRequired: 'Use uma resposta conhecida na vez atual do participante.',
    answerUnchanged: 'Resposta inalterada.',
    roleDecisionsOnly: 'Na vez do participante, só são aceitas decisões da função.',
    readBeforeReload:
      'Leia o local de trabalho atual fora da reprodução antes de ensaiar a recarga da página.',
    reloadRehearsed:
      'Ensaio local da recarga da página concluído. A autoridade futura expirou; a remuneração já ganha e o tempo de recuperação continuam em revisão.',
    endTurnBeforeArchive: 'Encerre a vez do participante antes de arquivar.',
    endTurnBeforeLeave: 'Encerre a vez do participante antes de sair da temporada.',
    reviewChanged: 'A revisão mudou. Leia primeiro o resultado atual.',
    finishReplayFirst: 'Conclua ou descarte primeiro a reprodução pareada.',
    completeThreeShifts: 'Conclua os três turnos antes de arquivar uma revisão.',
    resumePausedBeforeArchive:
      'Uma recarga da página pausou o turno final antes do fim. Retome-o e depois conclua-o ou encerre-o antes de arquivar.',
    resumeStoppedBeforeArchive:
      'Uma parada de segurança ou uma objeção pausou o turno final. Retome-o e depois conclua-o ou encerre-o antes de arquivar.',
    settleBeforeArchive:
      'Conceda o tempo de recuperação devido e resolva as objeções e a remuneração reservada antes de arquivar.',
    settleSurplusBeforeArchive: 'Faça primeiro o rateio das sobras da temporada.',
    trialNeedsOpenOrder:
      'Esse pedido já foi entregue. O teste precisa de um ainda por expedir: espere o próximo pedido do moinho.',
    reviewNotValidated: 'Não foi possível validar esta revisão para o arquivo.',
    openCommitmentRequired:
      'Escolha um compromisso de cliente em aberto, aprovado pela qualidade e sem desafio de recuperação ativo.',
    firstDeliveryFirst: 'A temporada cooperativa começa depois da primeira entrega.',
    authoredRoleAnswers:
      'Você é o Ensaque. As outras funções respondem por si: ouça as respostas delas.',
    safetyStopHolds:
      'A parada de segurança suspende este acordo. Nenhum trabalho novo durante uma emergência ou simulado.',
    restartLineFirst: 'A linha continua parada. Pressione REINICIAR LINHA em Segurança primeiro.',
    endTurnBeforeActivation: 'Encerre a vez do participante antes da ativação pelo facilitador.',
    materialSessionChanged:
      'A sessão física de material mudou. Comprovantes históricos não podem autorizar um novo acordo.',
    freshAdviceRequired:
      'A evidência do moinho ou o ritmo pretendido mudou. Ouça uma nova resposta do assessor e depois confirme novamente o entendimento e os votos.',
    dispatchEvidenceRequired:
      'É necessária evidência atual de expedição, aprovada pela qualidade, antes de financiar um teste.',
    seasonLeft: (p: { shift: number }) =>
      `Temporada encerrada antes do fim no turno ${formatFixed(p.shift, 0)} de 3. A remuneração, a recuperação e os comprovantes ficam em Temporadas encerradas antes do fim.`,
  },
});
