import { defineMessages } from '../../i18n';

/** Lit letters on the docks' lamp boards: capitals and digits only (`dockBoardFace.ts`). */
export const dockLampBoardMessages = defineMessages({
  en: {
    arriving: 'INCOMING',
    loading: 'LOADING',
    unloading: 'UNLOADING',
    departing: 'DEPARTING',
    clear: 'CLEAR',
    next: 'NEXT {minutes} MIN',
  },
  'pt-BR': {
    arriving: 'CHEGANDO',
    loading: 'CARREGANDO',
    unloading: 'DESCARREGANDO',
    departing: 'SAINDO',
    clear: 'LIVRE',
    next: 'EM {minutes} MIN',
  },
});
