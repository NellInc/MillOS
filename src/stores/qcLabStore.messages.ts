import { defineMessages } from '../i18n';

type TestReason = { id: string; grade: string };

/** A test's result in Portuguese: the store records a failed one as FAIL. */
const ptResult = (grade: string) => (grade === 'FAIL' ? 'Reprovado' : grade);
const ptGrade = (grade: string) => (grade === 'FAIL' ? 'Reprovado' : `Classe ${grade}`);

export const qcLabStoreMessages = defineMessages({
  en: {
    auditNoteReleased: (p: { grade: string }) =>
      `Grade ${p.grade}: material released for dispatch.`,
    auditNoteHeld: (p: { grade: string }) => `Grade ${p.grade}: material held for investigation.`,
    auditNoteBelowOrder:
      'Quality {quality} is under the {minimum} minimum: not loaded for that order.',
    testReason: (p: TestReason) => `Test ${p.id}: ${p.grade}`,
    retestReason: (p: TestReason) => `Retest ${p.id}: ${p.grade}`,
    contaminationNoteDefault: 'Foreign material investigation opened',
    // The campaign's supplier incident files its hold note with this key.
    supplierTraceabilityNote:
      'Supplier notification requires traceability review before dispatch release.',
    holdReason: '{alertId}: {note}',
    recallReason: 'Material recalled under {alertId}',
    clearedReason: 'Investigation {alertId} cleared material',
    noteRoutineTest: 'Routine batch release test completed',
    noteRetest: 'Conforming retest completed after corrective investigation',
    noteRetestReleased: 'Conforming retest released the investigated scope',
  },
  'pt-BR': {
    auditNoteReleased: (p: { grade: string }) =>
      `${ptGrade(p.grade)}: material liberado para expedição.`,
    auditNoteHeld: (p: { grade: string }) =>
      `${ptGrade(p.grade)}: material retido para investigação.`,
    auditNoteBelowOrder:
      'Qualidade {quality} abaixo do mínimo de {minimum}: material não carregado para esse pedido.',
    testReason: (p: TestReason) => `Teste ${p.id}: ${ptResult(p.grade)}`,
    retestReason: (p: TestReason) => `Reteste ${p.id}: ${ptResult(p.grade)}`,
    contaminationNoteDefault: 'Investigação de material estranho aberta',
    supplierTraceabilityNote:
      'A notificação do fornecedor exige revisão de rastreabilidade antes da liberação para expedição.',
    holdReason: '{alertId}: {note}',
    recallReason: 'Material recolhido conforme {alertId}',
    clearedReason: 'A investigação {alertId} liberou o material',
    noteRoutineTest: 'Teste de rotina para liberação do lote concluído',
    noteRetest: 'Reteste aprovado após investigação corretiva',
    noteRetestReleased: 'O reteste aprovado liberou o escopo investigado',
  },
});
