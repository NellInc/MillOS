import { defineMessages } from '../i18n';

/**
 * What an answer, a card or a policy said in saves from before its effect
 * changed, in both languages (legacyWording.ts). A saved record keeps what
 * happened then; these let it be shown and translated as it was.
 */
export const legacyWordingMessages = defineMessages({
  en: {
    // Before plan item 7.7 the hired dryer treated the wet year outright.
    wetIntakeDryer:
      'The dryer brings the intake down to storage moisture and the wet-year penalty lifts.',
    // Before CS6 (23 December 2026) these answers cost a slower line, which the
    // plant never felt; they now cost fund.
    wetIntakeBlend:
      'The wet lots are blended down with drier stored grain; the extra handling slows the line.',
    schoolSpecksTighten:
      'The sifter covers are changed to a closer mesh, at some cost to throughput.',
    pestSignInHouse: 'The crew seals the store between runs and the line slows while it is done.',
    weighbridgeHill:
      'The hill farms go first and share their trial data; the bigger valley loads wait.',
    collegeTestMillingText:
      'The agricultural college is trialling new wheat varieties and asks the mill to run its sample lots through the laboratory mill and the main line. The work slows the line for a shift or two. The results come back with the college’s analysis attached.',
    intakeContractedEffect: 'production x0.97, quality +1, growers +6 each crop year',
  },
  'pt-BR': {
    wetIntakeDryer:
      'O secador leva o grão recebido à umidade de armazenagem, e a penalidade do ano úmido é eliminada.',
    wetIntakeBlend:
      'Os lotes úmidos são misturados com grãos mais secos do estoque; o manuseio extra reduz o ritmo da linha.',
    schoolSpecksTighten:
      'As telas dos plansifters são trocadas por malhas mais fechadas, com alguma perda de vazão.',
    pestSignInHouse:
      'A equipe veda o depósito entre as operações e a linha reduz o ritmo durante o serviço.',
    weighbridgeHill:
      'As fazendas das colinas passam primeiro e compartilham os dados dos testes; as cargas maiores do vale aguardam.',
    collegeTestMillingText:
      'A faculdade de agronomia está testando novas variedades de trigo e pede ao moinho que processe seus lotes de amostra no moinho de laboratório e na linha principal. O trabalho reduz o ritmo da linha por um ou dois turnos. Os resultados voltam acompanhados da análise da faculdade.',
    intakeContractedEffect: 'produção x0,97, qualidade +1, produtores +6 a cada ano agrícola',
  },
});
