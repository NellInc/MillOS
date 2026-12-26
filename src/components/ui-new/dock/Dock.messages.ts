import { defineMessages } from '../../../i18n';

export const dockMessages = defineMessages({
  en: {
    navLabel: 'Main Navigation',
    itemOverview: 'Mill Overview',
    itemManagement: 'Autonomy',
    itemSafety: 'Safety & Emergency',
    itemScada: 'Simulated SCADA',
    itemSettings: 'Settings',
    itemChronicle: 'Mill Chronicle',
    moreLabel: 'More workspaces and view controls',
    menuAiPartner: 'AI Partner',
    menuManagement: 'Autonomy',
    menuDatalinks: 'Datalinks',
    menuLogistics: 'Logistics planning',
    menuAchievements: 'Achievements',
    menuFirstPerson: 'First-person view',
    exitFullscreen: 'Exit fullscreen',
    enterFullscreen: 'Enter fullscreen',
    awaitingItems: (p: { count: string; n: number }) =>
      p.n === 1 ? '1 item awaiting attention' : `${p.count} items awaiting attention`,
    openQuestions: (p: { count: string; n: number }) =>
      p.n === 1 ? '1 question for you' : `${p.count} questions for you`,
    newEntriesCount: (p: { count: string; n: number }) =>
      p.n === 1 ? '1 new entry' : `${p.count} new entries`,

    // Short labels under each dock icon (DOCK_LABELS).
    labelOverview: 'Overview',
    labelProduction: 'Production',
    labelAi: 'AI Partner',
    labelScada: 'SCADA',
    labelManagement: 'Autonomy',
    labelSafety: 'Safety',
    labelSettings: 'Settings',
    labelChronicle: 'Chronicle',
  },
  'pt-BR': {
    navLabel: 'Navegação principal',
    itemOverview: 'Visão geral do moinho',
    itemManagement: 'Autonomia',
    itemSafety: 'Segurança e emergência',
    itemScada: 'SCADA simulado',
    itemSettings: 'Configurações',
    itemChronicle: 'Crônica do moinho',
    moreLabel: 'Mais espaços de trabalho e controles de visualização',
    menuAiPartner: 'Parceiro de IA',
    menuManagement: 'Autonomia',
    menuDatalinks: 'Datalinks',
    menuLogistics: 'Planejamento logístico',
    menuAchievements: 'Conquistas',
    menuFirstPerson: 'Visão em primeira pessoa',
    exitFullscreen: 'Sair da tela cheia',
    enterFullscreen: 'Entrar em tela cheia',
    awaitingItems: (p: { count: string; n: number }) =>
      p.n === 1 ? '1 item aguardando atenção' : `${p.count} itens aguardando atenção`,
    openQuestions: (p: { count: string; n: number }) =>
      p.n === 1 ? '1 pergunta para você' : `${p.count} perguntas para você`,
    newEntriesCount: (p: { count: string; n: number }) =>
      p.n === 1 ? '1 novo verbete' : `${p.count} novos verbetes`,

    labelOverview: 'Visão geral',
    labelProduction: 'Produção',
    labelAi: 'Parceiro de IA',
    labelScada: 'SCADA',
    labelManagement: 'Autonomia',
    labelSafety: 'Segurança',
    labelSettings: 'Configurações',
    labelChronicle: 'Crônica',
  },
});
