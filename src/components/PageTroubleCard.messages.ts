import { defineMessages } from '../i18n';

export const pageTroubleMessages = defineMessages({
  en: {
    viewLostTitle: 'The browser dropped the 3D view',
    viewLostBody: 'The mill is paused. Reload to carry on.',
    viewUnsteadyTitle: 'The browser keeps dropping the 3D view',
    viewUnsteadyBody: 'The mill is paused. Low graphics are easier on this device.',
    reloadLow: 'Reload on Low graphics',
    gameErrorTitle: 'The game hit an error',
    gameErrorBody: 'The mill is paused. Reload to go back to your last save.',
    unsavedBody:
      'The mill is paused. It could not be saved, so a reload loses what came after the last save.',
    saveCopy: 'Save a copy',
    reload: 'Reload',
    close: 'Close',
  },
  'pt-BR': {
    viewLostTitle: 'O navegador perdeu a visão 3D',
    viewLostBody: 'O moinho está pausado. Recarregue a página para continuar.',
    viewUnsteadyTitle: 'O navegador perde a visão 3D repetidamente',
    viewUnsteadyBody:
      'O moinho está pausado. A qualidade gráfica baixa exige menos deste aparelho.',
    reloadLow: 'Recarregar com qualidade gráfica baixa',
    gameErrorTitle: 'O jogo encontrou um erro',
    gameErrorBody: 'O moinho está pausado. Recarregue a página para voltar ao último salvamento.',
    unsavedBody:
      'O moinho está pausado. Não foi possível salvá-lo; ao recarregar, você perde o que veio depois do último salvamento.',
    saveCopy: 'Salvar uma cópia',
    reload: 'Recarregar',
    close: 'Fechar',
  },
});
