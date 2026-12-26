import { defineMessages } from '../i18n';

/**
 * What the walk's keys do, worded once for the three places that say it: the
 * walk's own key list (FPSInstructions), the shortcuts dialog and the
 * assistive guide's keyboard note.
 */
export const walkKeyMessages = defineMessages({
  en: {
    act: 'Inspect a machine, ride the 42, drive or leave a forklift, clock in, or ring the school bell',
    map: 'Map and directions',
    fleetMap: 'Fleet Map',
    picture: 'Save a picture of the view',
    freeMouse: 'Free the mouse, then leave the walk',
  },
  'pt-BR': {
    act: 'Inspecionar uma máquina, pegar o 42, dirigir ou deixar a empilhadeira, registrar entrada ou tocar o sino da escola',
    map: 'Mapa e orientações',
    fleetMap: 'Mapa da frota',
    picture: 'Salvar uma imagem da vista',
    freeMouse: 'Soltar o mouse e, depois, sair da caminhada',
  },
});
