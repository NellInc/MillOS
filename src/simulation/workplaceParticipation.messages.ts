import { defineMessages } from '../i18n';

export const workplaceParticipationMessages = defineMessages({
  en: {
    mandatePrompt: 'What authority does the current adviser mandate grant?',
    mandateAdvice: 'Advice only, no delegated execution',
    mandateBounded: 'Only this approved, revocable bounded agreement',
    mandateUnlimited: 'Whatever increases output',
    mandateClarifyAdvice: 'This mandate is advice only. Execution needs a new bounded agreement.',
    mandateClarifyBounded:
      'This mandate is bounded to current agreed work. Safety, qualification and individual boundaries still apply.',
    refusalPrompt: 'What remains after refusing or withdrawing optional duty?',
    refusalRetained: 'Pay and earned compensation/recovery, with no private reason required',
    refusalForfeit: 'Earned pay and recovery are forfeited',
    refusalClarify:
      'Refusal needs no private reason. Earned pay, compensation and recovery remain protected.',
    dutyPrompt: 'Does approving this policy volunteer you for optional extra duty?',
    dutySeparate: 'No, separate current qualified consent is needed',
    dutyAutomatic: 'Yes, a policy majority volunteers everyone',
    dutyClarify:
      'Policy approval grants no individual extra-duty consent. Qualification and a separate revocable choice remain necessary.',
  },
  'pt-BR': {
    mandatePrompt: 'O que a autorização atual do assessor permite?',
    mandateAdvice: 'Apenas recomendação, sem execução delegada',
    mandateBounded: 'Somente este acordo delimitado, aprovado e revogável',
    mandateUnlimited: 'Tudo o que aumentar a produção',
    mandateClarifyAdvice:
      'Esta autorização é só para recomendar. A execução exige um novo acordo delimitado.',
    mandateClarifyBounded:
      'Esta autorização está delimitada ao trabalho atualmente acordado. Segurança, qualificação e limites individuais continuam valendo.',
    refusalPrompt: 'O que permanece depois de recusar uma tarefa opcional ou desistir dela?',
    refusalRetained:
      'A remuneração, o pagamento da cobertura e o tempo de recuperação já ganhos, sem exigir nenhum motivo particular',
    refusalForfeit: 'A remuneração e o tempo de recuperação já ganhos são perdidos',
    refusalClarify:
      'A recusa não exige motivo particular. A remuneração já ganha, o pagamento da cobertura e o tempo de recuperação continuam protegidos.',
    dutyPrompt: 'Aprovar este plano inscreve você como voluntário no trabalho extra opcional?',
    dutySeparate: 'Não, é preciso um consentimento separado, atual e qualificado',
    dutyAutomatic: 'Sim, uma maioria a favor do plano torna todos voluntários',
    dutyClarify:
      'Aprovar o plano não concede consentimento individual para trabalho extra. A qualificação e uma escolha separada e revogável continuam necessárias.',
  },
});
