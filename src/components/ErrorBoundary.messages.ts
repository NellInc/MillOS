import { defineMessages } from '../i18n';

export const errorBoundaryMessages = defineMessages({
  en: {
    somethingWentWrong: 'Something went wrong',
    reload: 'Reload',
    featureUnavailableLabel: '{featureName} unavailable',
    // A colon, not a verb: some names are plural ("Operations controls").
    featureUnavailable: '{featureName}: temporarily unavailable',
    featureLoadFailed: 'The optional feature could not be loaded.',
    fileMissing: 'Its file could not be loaded. Reload the game to get it.',
    fileMissingOffline: 'You are offline, and its file is not on this device yet.',
    retryFeature: 'Retry feature',
    closePanel: 'Close panel',
  },
  'pt-BR': {
    somethingWentWrong: 'Algo deu errado',
    reload: 'Recarregar',
    featureUnavailableLabel: '{featureName}: fora do ar',
    featureUnavailable: '{featureName}: temporariamente fora do ar',
    featureLoadFailed: 'Não foi possível carregar o recurso opcional.',
    fileMissing: 'Não foi possível carregar o arquivo. Recarregue o jogo para obtê-lo.',
    fileMissingOffline: 'Você está sem conexão, e o arquivo ainda não está neste dispositivo.',
    retryFeature: 'Tentar novamente',
    closePanel: 'Fechar painel',
  },
});
