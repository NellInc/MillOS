import { defineMessages, formatFixed } from '../i18n';

export const localModelNoticeMessages = defineMessages({
  en: {
    handlesTitle: 'The on-device AI now handles incidents',
    handlesMessage: 'You can turn this off in AI settings.',
    offerTitle: 'The on-device AI has a new model',
    offerMessage: (p: { size: number }) => `It is a ${formatFixed(p.size, 1)} GB download.`,
    settings: 'Settings',
    settingsLabel: 'Settings for the on-device AI',
  },
  'pt-BR': {
    handlesTitle: 'A IA no dispositivo agora cuida das ocorrências',
    handlesMessage: 'Você pode desligar isso nas configurações de IA.',
    offerTitle: 'A IA no dispositivo tem um modelo novo',
    offerMessage: (p: { size: number }) => `São ${formatFixed(p.size, 1)} GB para baixar.`,
    settings: 'Configurar',
    settingsLabel: 'Configurar a IA no dispositivo',
  },
});
