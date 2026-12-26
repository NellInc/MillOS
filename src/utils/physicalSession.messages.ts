import { defineMessages } from '../i18n';

/** Alerts raised when the saved physical shift cannot be restored or written. */
export const physicalSessionMessages = defineMessages({
  en: {
    saveNeedsAttention: 'Shift save needs attention',
    restoreFailed:
      'The saved mill could not be restored, so the clock is stopped. The orders, the money and the Chronicle are safe. Choose how to go on below the pace buttons. Reset Simulation would erase all of them.',
    storageBlockedTitle: 'Progress will not be saved',
    storageBlockedMessage: 'This browser is blocking storage, so progress will not be saved.',
    setAsideTitle: 'The mill is being saved again',
    setAsideMessage:
      'The old save is set aside. If the game can read it later, Settings offers it back.',
    asideFailedTitle: 'Nothing was changed',
    asideFailedMessage:
      'This browser has no room to set the old save aside, so everything is as it was.',
    otherTabTitle: 'Autosave off in this tab',
    otherTabMessage:
      'The saved shift changed outside this tab. This tab keeps running but will not overwrite that record; reload to use it.',
    saveGoneTitle: 'This mill is no longer being saved',
    saveGoneMessage:
      'The saved game is gone from this browser: it was cleared, or another tab started a new one. To keep the mill on this page, save a copy in Settings. Reload to open what the browser holds now.',
    autosaveSkippedTitle: 'Autosave skipped',
    autosaveSkippedQuota:
      'Autosave skipped: browser storage is full. The shift continues and the last good save is kept.',
    autosaveSkippedMessage: 'Autosave skipped; the shift continues and the last good save is kept.',
    autosaveStoppedTitle: 'Autosave stopped',
    autosaveTooLarge:
      "This shift's record has outgrown the browser save, so autosave cannot write it. The shift continues, but a reload returns to the last good save.",
    autosaveStillFailing:
      'The mill has not been saved for a minute. The shift continues, but a reload would lose what has happened since the last good save. If it goes on, Settings has the ways back.',
    saveUnread:
      'The save from the end of this shift cannot be read back, so it was not kept as the last good save. A reload may not bring this mill back.',
    continuationFailed:
      'Part of the saved mill could not be restored, so the clock is stopped. The save is kept, and the orders, the money and the Chronicle are safe. Choose how to go on below the pace buttons. Reset Simulation would erase all of them.',
    recordUnread:
      'Part of the saved game could not be read, so the clock is stopped. The save is kept whole. Choose how to go on below the pace buttons. Reset Simulation would erase it.',
    sceneWaitingTitle: 'Saved shift is waiting',
    sceneWaitingMessage:
      'Part of the scene did not load, so the saved shift cannot resume. The clock stays paused and the saved record is kept. Reload the page to try again. Reset Simulation would erase the Chronicle, the orders and the money too.',
    autosavePausedTitle: 'Autosave paused',
    autosavePausedMessage:
      'Part of the scene stopped running, so autosave is paused. The shift continues and the last good save is kept. Reload the page to resume saving. If it pauses again, Settings has the ways back.',
  },
  'pt-BR': {
    saveNeedsAttention: 'O salvamento do turno precisa de atenção',
    restoreFailed:
      'Não foi possível restaurar o moinho salvo, então o relógio está parado. Os pedidos, o dinheiro e a Crônica estão a salvo. Escolha como continuar abaixo dos botões de ritmo. Reiniciar simulação apagaria tudo isso.',
    storageBlockedTitle: 'O progresso não será salvo',
    storageBlockedMessage:
      'Este navegador está bloqueando o armazenamento, então o progresso não será salvo.',
    setAsideTitle: 'O moinho voltou a ser salvo',
    setAsideMessage:
      'O salvamento antigo foi separado. Se o jogo conseguir lê-lo mais tarde, Configurações o oferece de volta.',
    asideFailedTitle: 'Nada foi alterado',
    asideFailedMessage:
      'Este navegador não tem espaço para separar o salvamento antigo, então tudo continua como estava.',
    otherTabTitle: 'Salvamento automático desligado nesta aba',
    otherTabMessage:
      'O turno salvo foi alterado fora desta aba. Esta aba continua funcionando, mas não vai sobrescrever esse registro; recarregue a página para usá-lo.',
    saveGoneTitle: 'Este moinho não está mais sendo salvo',
    saveGoneMessage:
      'O jogo salvo não está mais neste navegador: foi apagado, ou outra aba começou um novo. Para manter o moinho desta página, salve uma cópia em Configurações. Recarregue a página para abrir o que o navegador guarda agora.',
    autosaveSkippedTitle: 'Salvamento automático não realizado',
    autosaveSkippedQuota:
      'Salvamento automático não realizado: o armazenamento do navegador está cheio. O turno continua e o último salvamento válido é mantido.',
    autosaveSkippedMessage:
      'Salvamento automático não realizado; o turno continua e o último salvamento válido é mantido.',
    autosaveStoppedTitle: 'Salvamento automático interrompido',
    autosaveTooLarge:
      'O registro deste turno ficou maior do que o salvamento do navegador permite, então o salvamento automático não consegue gravá-lo. O turno continua, mas recarregar a página volta ao último salvamento válido.',
    autosaveStillFailing:
      'O moinho não é salvo há um minuto. O turno continua, mas recarregar a página perderia o que aconteceu desde o último salvamento válido. Se continuar assim, Configurações tem os caminhos de volta.',
    saveUnread:
      'Não foi possível reler o salvamento do fim deste turno, então ele não foi guardado como o último salvamento válido. Recarregar a página talvez não traga este moinho de volta.',
    continuationFailed:
      'Não foi possível restaurar uma parte do moinho salvo, então o relógio está parado. O salvamento foi mantido, e os pedidos, o dinheiro e a Crônica estão a salvo. Escolha como continuar abaixo dos botões de ritmo. Reiniciar simulação apagaria tudo isso.',
    recordUnread:
      'Não foi possível ler uma parte do jogo salvo, então o relógio está parado. O salvamento foi mantido inteiro. Escolha como continuar abaixo dos botões de ritmo. Reiniciar simulação o apagaria.',
    sceneWaitingTitle: 'O turno salvo está aguardando',
    sceneWaitingMessage:
      'Parte da cena não carregou, então o turno salvo não pode ser retomado. O relógio continua pausado e o registro salvo é mantido. Recarregue a página para tentar de novo. Reiniciar simulação apagaria também a Crônica, os pedidos e o dinheiro.',
    autosavePausedTitle: 'Salvamento automático pausado',
    autosavePausedMessage:
      'Parte da cena parou de funcionar, então o salvamento automático está pausado. O turno continua e o último salvamento válido é mantido. Recarregue a página para voltar a salvar. Se pausar de novo, Configurações tem os caminhos de volta.',
  },
});
