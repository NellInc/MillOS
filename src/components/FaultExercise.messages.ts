import { defineMessages } from '../i18n';

export const faultExerciseMessages = defineMessages({
  en: {
    start: 'Find a hidden fault',
    title: 'One instrument on {machine} is wrong',
    instrument: 'Instrument',
    fault: 'Fault',
    answer: 'Answer',
    show: 'Show me',
    right: 'Right',
    wrong: 'Wrong',
    was: '{instrument}: {fault}',
    against: 'Panel {shown}, true {actual}',
    clear: 'Clear the fault',
  },
  'pt-BR': {
    start: 'Encontrar uma falha oculta',
    title: 'Um instrumento está errado em {machine}',
    instrument: 'Instrumento',
    fault: 'Falha',
    answer: 'Responder',
    show: 'Mostrar a falha',
    right: 'Certo',
    wrong: 'Errado',
    was: '{instrument}: {fault}',
    against: 'Painel {shown}, real {actual}',
    clear: 'Limpar a falha',
  },
});
