import { defineMessages, type Locale } from '../i18n';
import type { ProposalKind } from '../simulation/partnerProposals';
import type { MatterId } from '../simulation/partnerMemory';

/** The standing instructions' names. A retired one still names itself on a card saved with it. */
export const instructionMessages = defineMessages({
  en: {
    policy: 'Partner instructions for new offers',
    energy: 'Avoid peak tariffs',
    balanced: 'Deadlines first, then net',
    reserve: 'Decline early programmes',
    surplus: 'Profit before deadlines',
    quality: 'Blend for grade',
    growers: 'Keep every lot',
  },
  'pt-BR': {
    policy: 'Instruções para novas propostas',
    energy: 'Evitar tarifa de ponta',
    balanced: 'Prazos antes do lucro',
    reserve: 'Recusar programas antecipados',
    surplus: 'Lucro antes dos prazos',
    quality: 'Misturar para manter a nota',
    growers: 'Aceitar todos os lotes',
  },
});

/** A kind's cards as the partner speaks of them, several at once. */
type Nouns = { [K in ProposalKind]?: string };
const EN: Nouns = {
  programme: 'next programmes',
  service: 'unit services',
  dispatch: 'trucks at the dock',
  commitment: 'early programmes',
  forfeit: 'orders we could not fill',
  intake: 'grain lots',
  incident: 'incidents',
  temper: 'wet wheat',
  capacity: 'capacity contracts',
  size: 'programme sizes',
};
const PT: Nouns = {
  programme: 'próximos programas',
  service: 'serviços de manutenção',
  dispatch: 'caminhões na doca',
  commitment: 'programas antecipados',
  forfeit: 'pedidos que não conseguimos atender',
  intake: 'lotes de grãos',
  incident: 'ocorrências',
  temper: 'lotes de trigo úmido',
  capacity: 'contratos de capacidade',
  size: 'tamanhos de programa',
};

const WORDS: Record<Locale, readonly string[]> = {
  en: ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
  // Always of "decisões", "vezes" or "iniciativas"; of "eventos" only from five up.
  'pt-BR': ['', '', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'],
};
const inWords = (locale: Locale, count: number): string => WORDS[locale][count] ?? String(count);

/** `label` stands for a kind no noun is written for yet. */
type Matter = {
  matter: MatterId;
  kind: ProposalKind;
  label: string;
  count: number;
  answer: string;
};
type Yes = { matter: MatterId };
/** An offer about the partner's level in the Chronicle (chronicle/levelOffer.ts). */
type Level = { because: 'agreed' | 'reversed'; count: number };
type Agreed = { setting?: 'ask' | 'decide'; answer?: string };
type Covers = { from: string; to: string };
type Shift = { day: string; shift: string };
const PT_SHIFT: Record<string, string> = { morning: 'manhã', afternoon: 'tarde', night: 'noite' };

export const agreementMessages = defineMessages({
  en: {
    matterLabel: 'The partner has a suggestion',
    matter: (p: Matter) => {
      const cards = EN[p.kind] ?? p.label.toLowerCase();
      const count = inWords('en', p.count);
      switch (p.matter) {
        case 'mistaken':
          return `I got the last ${count} decisions on ${cards} wrong. I would rather ask first.`;
        case 'regretted':
          return `Going by “${p.answer}” on ${cards} came out worse the last ${count} times. Shall I go back to my own judgement?`;
        case 'overruled':
          return `You were right about ${cards} ${count} times running. Shall I go by your answer, “${p.answer}”, from now on?`;
        case 'together':
          return `We have agreed on the last ${count} decisions on ${cards}. Shall I settle those and tell you?`;
      }
    },
    levelMatter: (p: Level) => {
      const count = inWords('en', p.count);
      return p.because === 'agreed'
        ? `You took my advice on the last ${count} routine events in the Chronicle. Shall I settle those and tell you? They would then earn half the know-how.`
        : `You reversed my last ${count} initiatives in the Chronicle. I would rather ask first.`;
    },
    yes: (p: Yes) =>
      ({
        mistaken: 'Ask me first',
        regretted: 'Use your own judgement',
        overruled: 'Go by my answer',
        together: 'Settle those and tell me',
      })[p.matter],
    no: (p: Yes) =>
      ({
        mistaken: 'Carry on deciding',
        regretted: 'Keep to my answer',
        overruled: 'Keep your own choice',
        together: 'Keep asking me',
      })[p.matter],
    agreed: 'Agreed.',
    unchanged: 'Then nothing changes.',
    agreement: (p: Agreed) =>
      p.answer
        ? p.setting === 'decide'
          ? `We agreed that I settle these, going by “${p.answer}”.`
          : `We agreed to go by “${p.answer}”.`
        : p.setting === 'decide'
          ? 'We agreed that I settle these and tell you.'
          : 'We agreed that I ask you first.',
    drop: 'Use your own judgement',
    markedAsAgreed: 'Marked as we agreed: “{option}”',
    record: 'How our answers turned out',
    covers: (p: Covers) =>
      p.from === p.to
        ? `Your answers against mine, ${p.from}`
        : `Your answers against mine, ${p.from} to ${p.to}`,
    shift: (p: Shift) => `day ${p.day} ${p.shift}`,
    cards: 'Cards',
    settled: 'Settled',
    better: 'Better',
    worse: 'Worse',
    money: 'Difference',
    total: 'All',
    wipe: 'Wipe the record',
    wipeAsk: 'Wipe this record and everything we agreed?',
    wipeYes: 'Wipe it',
    wipeNo: 'Keep it',
  },
  'pt-BR': {
    matterLabel: 'O parceiro tem uma sugestão',
    matter: (p: Matter) => {
      const cards = PT[p.kind] ?? p.label.toLowerCase();
      const count = inWords('pt-BR', p.count);
      switch (p.matter) {
        case 'mistaken':
          return `Errei as ${count} últimas decisões sobre ${cards}. Prefiro perguntar antes.`;
        case 'regretted':
          return `Seguir “${p.answer}” em ${cards} saiu pior nas ${count} últimas vezes. Volto a usar o meu próprio critério?`;
        case 'overruled':
          return `Você acertou sobre ${cards} ${count} vezes seguidas. Sigo a sua resposta, “${p.answer}”, de agora em diante?`;
        case 'together':
          return `Concordamos nas ${count} últimas decisões sobre ${cards}. Posso resolver as próximas e avisar você?`;
      }
    },
    levelMatter: (p: Level) => {
      const count = inWords('pt-BR', p.count);
      return p.because === 'agreed'
        ? `Você seguiu a minha recomendação nos ${count} últimos eventos rotineiros da Crônica. Posso resolver os próximos e avisar você? Eles passariam a render metade do conhecimento prático.`
        : `Você reverteu as minhas ${count} últimas iniciativas na Crônica. Prefiro perguntar antes.`;
    },
    yes: (p: Yes) =>
      ({
        mistaken: 'Pergunte antes',
        regretted: 'Use o seu critério',
        overruled: 'Siga a minha resposta',
        together: 'Resolva e me avise',
      })[p.matter],
    no: (p: Yes) =>
      ({
        mistaken: 'Continue decidindo',
        regretted: 'Mantenha a minha resposta',
        overruled: 'Mantenha a sua escolha',
        together: 'Continue perguntando',
      })[p.matter],
    agreed: 'Combinado.',
    unchanged: 'Então nada muda.',
    agreement: (p: Agreed) =>
      p.answer
        ? p.setting === 'decide'
          ? `Combinamos que eu resolvo, seguindo “${p.answer}”.`
          : `Combinamos seguir “${p.answer}”.`
        : p.setting === 'decide'
          ? 'Combinamos que eu resolvo e aviso você.'
          : 'Combinamos que eu pergunto antes.',
    drop: 'Use o seu critério',
    markedAsAgreed: 'Marcado como combinamos: “{option}”',
    record: 'Como saíram as nossas respostas',
    covers: (p: Covers) =>
      p.from === p.to
        ? `Suas respostas comparadas às minhas, ${p.from}`
        : `Suas respostas comparadas às minhas, ${p.from} a ${p.to}`,
    shift: (p: Shift) => `dia ${p.day} (${PT_SHIFT[p.shift] ?? p.shift})`,
    cards: 'Cartões',
    settled: 'Resolvidos',
    better: 'Melhor',
    worse: 'Pior',
    money: 'Diferença',
    total: 'Todos',
    wipe: 'Apagar o registro',
    wipeAsk: 'Apagar este registro e tudo o que combinamos?',
    wipeYes: 'Apagar',
    wipeNo: 'Manter',
  },
});
