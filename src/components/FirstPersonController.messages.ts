import { defineMessages } from '../i18n';

export const routeMessages = defineMessages({
  en: {
    liftUp: 'Lift to the sifting gallery',
    liftDown: 'Lift to the mill floor',
    ascending: 'Going up to the sifting gallery',
    descending: 'Going down to the mill floor',
    liftHeld: 'Lift closed during the drill',
    callMill: '42 · Ride to the mill',
    callMeadow: '42 · Ride to Meadow',
    waiting: '42 · Bus requested. Cancel trip',
    board: '42 · Boarding by lift',
    traffic: '42 · Waiting for the road to clear',
    mill: '42 · Next stop: Mill. The lift will take you out.',
    meadow: '42 · Next stop: Meadow. The lift will take you out.',
    exit: '42 · Arriving. Alighting by lift',
  },
  'pt-BR': {
    liftUp: 'Elevador para a galeria de peneiração',
    liftDown: 'Elevador para o térreo',
    ascending: 'Subindo para a galeria de peneiração',
    descending: 'Descendo para o térreo',
    liftHeld: 'Elevador fora de serviço durante o simulado',
    callMill: '42 · Ir ao moinho',
    callMeadow: '42 · Ir à Campina',
    waiting: '42 · Ônibus solicitado. Cancelar viagem',
    board: '42 · Embarcando pela plataforma',
    traffic: '42 · Aguardando a pista ficar livre',
    mill: '42 · Próxima parada: Moinho. Desembarque pela plataforma.',
    meadow: '42 · Próxima parada: Campina. Desembarque pela plataforma.',
    exit: '42 · Chegamos. Desembarcando pela plataforma',
  },
});
export const fpsInstructionsMessages = defineMessages({
  en: {
    heading: 'First-Person Mode',
    captureFailed: 'Mouse capture unavailable. You can still use drag controls.',
    capture: 'Capture mouse',
    retryCapture: 'Retry mouse capture',
    drag: 'Use drag controls',
    moveAround: 'Move around',
    jump: 'Jump',
    chair: 'Wheelchair',
    chairSiloAction: 'Read silo levels',
    faster: 'Faster pace',
    mouse: 'Drag or arrow keys',
    lookAround: 'Look around',
    sprint: 'Sprint',
    exitFirstPerson: 'Exit first-person',
    forklift: 'Inspect a machine, ride the 42, drive a forklift or ring the school bell',
    forks: 'Raise and lower the forks',
    forkliftStop: 'Stop the forklifts',
    keyClick: 'Click',
    keySpace: 'Space',
    returnToOverview: 'Return to overview',
  },
  'pt-BR': {
    heading: 'Modo em primeira pessoa',
    captureFailed: 'Captura do mouse indisponível. Você ainda pode usar os controles por arrasto.',
    capture: 'Capturar o mouse',
    retryCapture: 'Tentar capturar de novo',
    drag: 'Usar controles por arrasto',
    moveAround: 'Mover-se',
    jump: 'Pular',
    chair: 'Cadeira de rodas',
    chairSiloAction: 'Consultar níveis dos silos',
    faster: 'Acelerar',
    mouse: 'Arraste ou use as setas',
    lookAround: 'Olhar ao redor',
    sprint: 'Correr',
    exitFirstPerson: 'Sair da visão em primeira pessoa',
    forklift:
      'Inspecionar uma máquina, pegar o 42, dirigir a empilhadeira ou tocar o sino da escola',
    forks: 'Erguer e baixar os garfos',
    forkliftStop: 'Parar as empilhadeiras',
    keyClick: 'Clique',
    keySpace: 'Espaço',
    returnToOverview: 'Voltar à visão geral',
  },
});

export const forkliftPromptMessages = defineMessages({
  en: {
    drive: 'Drive {tag}',
    leave: 'Step down',
    raiseForks: 'Raise forks',
    lowerForks: 'Lower forks',
  },
  'pt-BR': {
    drive: 'Dirigir {tag}',
    leave: 'Descer',
    raiseForks: 'Erguer garfos',
    lowerForks: 'Baixar garfos',
  },
});

/** Crosshair prompts for world targets (`utils/worldInteractables`), after E. */
export const interactPromptMessages = defineMessages({
  en: {
    ringBell: 'Ring the school bell',
    greet: 'Say hello',
    windmillLesson: 'Inside the windmill',
    henhouseInspection: 'Inspect the henhouse',
    inspectMachine: 'Look inside {name}',
  },
  'pt-BR': {
    ringBell: 'Tocar o sino da escola',
    greet: 'Cumprimentar',
    windmillLesson: 'Dentro do moinho',
    henhouseInspection: 'Inspecionar o galinheiro',
    inspectMachine: 'Ver o interior de {name}',
  },
});
