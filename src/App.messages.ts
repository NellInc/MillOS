import { defineMessages } from './i18n';

export const appMessages = defineMessages({
  en: {
    startupStatus: 'Bringing operations online',
    viewStoppedTitle: '3D view stopped',
    viewStoppedBody: 'The 3D view hit an unexpected problem. Reloading usually restores it.',
    reloadApplication: 'Reload Application',
    skipToMain: 'Skip to main content',
    skipToNavigation: 'Skip to navigation',
    keyboardNoteLabel: 'Keyboard controls for the 3D view',
    keyboardNote:
      'The 3D view of the mill is interactive. Use W, A, S, D or the arrow keys to move, Q and E to move down and up, and Shift to move faster. Press V to toggle first-person view mode. There, Space jumps. E or a click: {act}. Press 1-7 to switch camera presets. Keyboard movement pauses while an interface control has focus. Press X to toggle the forklift emergency stop, and the question mark key for the full list of shortcuts.',
    operationsControls: 'Operations controls',
    mainLabel: '3D view of the mill',
    pageHeading: 'MillOS Industrial Factory Simulation',
  },
  'pt-BR': {
    startupStatus: 'Iniciando as operações',
    viewStoppedTitle: 'A visão 3D parou',
    viewStoppedBody:
      'A visão 3D encontrou um problema inesperado. Recarregar a página normalmente resolve.',
    reloadApplication: 'Recarregar aplicativo',
    skipToMain: 'Pular para o conteúdo principal',
    skipToNavigation: 'Pular para a navegação',
    keyboardNoteLabel: 'Controles de teclado da visão 3D',
    keyboardNote:
      'A visão 3D do moinho é interativa. Use W, A, S, D ou as setas para se mover, Q e E para descer e subir, e Shift para se mover mais rápido. Pressione V para alternar a visão em primeira pessoa. Nela, pule com a barra de espaço. A tecla E ou um clique: {act}. Pressione de 1 a 7 para alternar entre as posições predefinidas da câmera. O movimento pelo teclado pausa enquanto um controle da interface estiver em foco. Pressione X para acionar ou encerrar a parada de emergência das empilhadeiras e a tecla de ponto de interrogação para ver a lista completa de atalhos.',
    operationsControls: 'Painel de operações',
    mainLabel: 'Visão 3D do moinho',
    pageHeading: 'Simulação de fábrica industrial MillOS',
  },
});
