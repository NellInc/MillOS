import { defineMessages } from '../i18n';

// One vocabulary for every pace control (Shift pace select, Overview and
// mobile buttons, the P key). A pace speeds the whole plant with the clock, so
// no label needs a caveat about deadlines.
export const paceMessages = defineMessages({
  en: {
    pace0: 'Paused, inspect freely',
    pace15: 'Slow, 1/2x',
    pace30: 'Standard, 1x',
    pace60: 'Fast, 2x',
    pace120: 'Fastest, 4x',
    paceCustom: 'Current custom pace',
    paceTitle:
      'The pace runs the whole plant faster or slower: clock, deadlines, production, trucks and forklifts together.',
    heldBy_player: 'Paused. Press P or choose a pace to resume.',
    heldBy_shortcut: 'Paused with P. Press P again to resume.',
    heldBy_tour: 'Paused for the tour. It resumes when the tour closes.',
    heldBy_restore: 'Paused while your saved shift is restored.',
    heldBy_restoreFailed:
      'Paused: the saved mill could not be restored. The orders, the money and the Chronicle are safe.',
    recordUnread: 'Paused: part of the saved game could not be read. The save is kept whole.',
    heldBy_workplace: 'Paused for a cooperative workplace step. Finish it in Autonomy to resume.',
    heldBy_handoff:
      "Held while the team decides the handoff experiment, so the adviser's forecast stays true. A pace you choose now starts when it resumes. To resume, cancel the experiment or finish its member review in Autonomy.",
    heldBy_layout: 'Paused for the layout planner. Run the mill from the planner to resume.',
    heldBy_scada:
      'Paused: live SCADA control stopped the workplace trial, so the simulation clock is held.',
    // The exits for the holds no feature releases (NOTICE_HOLDERS, D21).
    continueWithoutSave: 'Continue without the save',
    // The three ways on from a refused save (stores/savedShiftStore.ts).
    loadPreviousSave: 'Go back to {when}, the Chronicle too',
    setSaveAside: 'Set the old save aside and save this mill',
    playUnsaved: 'Play on without saving this mill',
    resumeClock: 'Resume the clock',
    heldBy_orientation: 'Paused while the device is upright. Turn it sideways to resume.',
    heldBy_shiftEnd: 'Stopped at the end of the shift. Press P or choose a pace to start the next.',
    heldBy_question:
      'Paused for a question from your partner. Answer it, press P or choose a pace.',
    heldBy_viewLost: 'Paused: the browser dropped the 3D view. Reload to carry on.',
    heldBy_gameError: 'Paused: the game hit an error. Reload to carry on.',
  },
  'pt-BR': {
    pace0: 'Pausado, inspecione à vontade',
    pace15: 'Devagar, 1/2x',
    pace30: 'Padrão, 1x',
    pace60: 'Rápido, 2x',
    pace120: 'Mais rápido, 4x',
    paceCustom: 'Ritmo personalizado atual',
    paceTitle:
      'O ritmo acelera ou desacelera o moinho inteiro: relógio, prazos, produção, caminhões e empilhadeiras juntos.',
    heldBy_player: 'Pausado. Pressione P ou escolha um ritmo para continuar.',
    heldBy_shortcut: 'Pausado com P. Pressione P de novo para continuar.',
    heldBy_tour: 'Pausado para o tour. Continua quando o tour fechar.',
    heldBy_restore: 'Pausado enquanto o turno salvo é restaurado.',
    heldBy_restoreFailed:
      'Pausado: não foi possível restaurar o moinho salvo. Os pedidos, o dinheiro e a Crônica estão a salvo.',
    recordUnread:
      'Pausado: não foi possível ler uma parte do jogo salvo. O salvamento foi mantido inteiro.',
    heldBy_workplace:
      'Pausado para uma etapa do trabalho cooperativo. Conclua-a em Autonomia para continuar.',
    heldBy_handoff:
      'Parado enquanto a equipe decide o experimento de passagem de turno, para que a previsão do assessor continue válida. O ritmo que você escolher agora começa quando o relógio voltar. Para continuar, cancele o experimento ou conclua a avaliação dos cooperados em Autonomia.',
    heldBy_layout:
      'Pausado para o planejador de layout. Coloque o moinho para rodar pelo planejador para continuar.',
    heldBy_scada:
      'Pausado: o controle SCADA ao vivo parou o teste do trabalho cooperativo, então o relógio da simulação fica parado.',
    continueWithoutSave: 'Continuar sem o salvamento',
    loadPreviousSave: 'Voltar ao {when}, inclusive a Crônica',
    setSaveAside: 'Separar o salvamento antigo e salvar este moinho',
    playUnsaved: 'Continuar sem salvar este moinho',
    resumeClock: 'Retomar o relógio',
    heldBy_orientation: 'Pausado com o aparelho na vertical. Gire-o de lado para continuar.',
    heldBy_shiftEnd:
      'Parado no fim do turno. Pressione P ou escolha um ritmo para começar o próximo.',
    heldBy_question:
      'Pausado para uma pergunta do parceiro. Responda, pressione P ou escolha um ritmo.',
    heldBy_viewLost: 'Pausado: o navegador perdeu a visão 3D. Recarregue a página para continuar.',
    heldBy_gameError: 'Pausado: o jogo encontrou um erro. Recarregue a página para continuar.',
  },
});
