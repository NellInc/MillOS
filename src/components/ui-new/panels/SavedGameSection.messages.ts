import { defineMessages } from '../../../i18n';

export const savedGameMessages = defineMessages({
  en: {
    savedGame: 'Saved game',
    saveCopy: 'Save a copy',
    loadCopy: 'Load a copy',
    copyFile: 'Copy of a game',
    bringBack: 'Bring back the game set aside ({when})',
    setSaveAside: 'Set the old save aside and save this mill',
    loadMessage: (p: { when: string; shift: number | null }) =>
      `The copy stands at ${p.when}${p.shift === null ? '' : `, Chronicle shift ${p.shift}`}. It replaces the mill, the orders, the money and the Chronicle in this browser, with the seasons, the achievements and the finished Chronicles.`,
    replaceGame: 'Replace this game',
    bringBackTitle: 'Bring back the game',
    bringBackMessage: (p: { when: string; saved: boolean }) =>
      `The mill, its orders, its money and the Chronicle go back to ${p.when}. ${
        p.saved
          ? 'The game running now is set aside in its place.'
          : 'You will lose unsaved progress in this tab. If this browser still holds your game, it is set aside as it last was and what came after is lost. If another tab saved a different game, only that game is kept.'
      }`,
    bringBackConfirm: 'Bring it back',
    reloading: 'Loading...',
    cannotCopy: 'This game cannot be copied right now. Try again once the mill is running.',
    storageBlocked: 'This browser is blocking storage, so a copy cannot be loaded here.',
    notACopy: 'This file is not a copy of a MillOS game. Your game is unchanged.',
    damaged:
      'This copy is damaged or has been edited, so it was not loaded. Your game is unchanged.',
    otherVersion: (p: { version: string }) =>
      `This copy was made by another version of MillOS${p.version ? ` (${p.version})` : ''}, and this one cannot read it. Your game is unchanged.`,
    noRoom: 'This browser has no room for the copy. Your game is unchanged.',
    asideGone: 'That game is no longer set aside in this browser. Your game is unchanged.',
  },
  'pt-BR': {
    savedGame: 'Jogo salvo',
    saveCopy: 'Salvar uma cópia',
    loadCopy: 'Carregar uma cópia',
    copyFile: 'Cópia de um jogo',
    bringBack: 'Trazer de volta o jogo separado ({when})',
    setSaveAside: 'Separar o salvamento antigo e salvar este moinho',
    loadMessage: (p: { when: string; shift: number | null }) =>
      `A cópia é do ${p.when}${p.shift === null ? '' : `, turno ${p.shift} da Crônica`}. Ela substitui o moinho, os pedidos, o dinheiro e a Crônica neste navegador, com as temporadas, as conquistas e as Crônicas concluídas.`,
    replaceGame: 'Substituir este jogo',
    bringBackTitle: 'Trazer o jogo de volta',
    bringBackMessage: (p: { when: string; saved: boolean }) =>
      `O moinho, os pedidos, o dinheiro e a Crônica voltam ao ${p.when}. ${
        p.saved
          ? 'O jogo em andamento fica separado no lugar do outro.'
          : 'Você perderá o progresso não salvo nesta aba. Se o navegador ainda tiver seu jogo, ele fica separado como estava no último salvamento. Se outra aba salvou um jogo diferente, só esse jogo será mantido.'
      }`,
    bringBackConfirm: 'Trazer de volta',
    reloading: 'Carregando...',
    cannotCopy:
      'Não dá para copiar este jogo agora. Tente de novo quando o moinho estiver funcionando.',
    storageBlocked:
      'Este navegador está bloqueando o armazenamento, então não dá para carregar uma cópia aqui.',
    notACopy: 'Este arquivo não é uma cópia de um jogo do MillOS. O seu jogo não mudou.',
    damaged:
      'Esta cópia está danificada ou foi editada, então não foi carregada. O seu jogo não mudou.',
    otherVersion: (p: { version: string }) =>
      `Esta cópia foi feita por outra versão do MillOS${p.version ? ` (${p.version})` : ''}, e a versão atual não consegue lê-la. O seu jogo não mudou.`,
    noRoom: 'Este navegador não tem espaço para a cópia. O seu jogo não mudou.',
    asideGone: 'Esse jogo não está mais separado neste navegador. O seu jogo não mudou.',
  },
});
