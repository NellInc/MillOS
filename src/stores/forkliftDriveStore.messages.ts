import { defineMessages } from '../i18n';

/**
 * The driver's pick or drop at a station (forkliftDriveStore workOffer), and
 * why one was refused (workRefusal): the action's name on its button or
 * prompt, and the error line for a refused one.
 */
export const forkliftWorkMessages = defineMessages({
  en: {
    pickup: 'Pick up pallet',
    dropoff: 'Set down pallet',
    forksRaised: 'Lower the forks first',
    forksLow: 'Raise the forks to the deck first',
    tooFast: 'Slow to a creep first',
  },
  'pt-BR': {
    pickup: 'Pegar o palete',
    dropoff: 'Deixar o palete',
    forksRaised: 'Baixe os garfos primeiro',
    forksLow: 'Erga os garfos até a plataforma primeiro',
    tooFast: 'Reduza a velocidade ao mínimo primeiro',
  },
});

/** In the cab: why it is not moving when asked (forkliftDriveStore driverHold). */
export const driverHoldMessages = defineMessages({
  en: {
    pedestrian: 'Giving way to pedestrian',
    obstacle: 'No way through here',
    vehicle: 'Another vehicle is in the way',
  },
  'pt-BR': {
    pedestrian: 'Dando passagem a pedestre',
    obstacle: 'Não dá para passar por aqui',
    vehicle: 'Há outro veículo no caminho',
  },
});

/** Beside a forklift that will not take the player, where Drive would be. */
export const boardingRefusalMessages = defineMessages({
  en: {
    working: '{tag} is handling a load',
    changing: '{tag} is changing operators',
    noStepDown: '{tag} has no safe place here for its operator to step down',
    operatorStays: 'The operator is staying aboard {tag}',
  },
  'pt-BR': {
    working: '{tag} está movimentando uma carga',
    changing: '{tag} está trocando de operador',
    noStepDown: '{tag} não tem aqui um lugar seguro para o operador descer',
    operatorStays: 'O operador vai continuar na {tag}',
  },
});
