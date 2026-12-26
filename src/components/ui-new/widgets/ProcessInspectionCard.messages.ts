import { defineMessages } from '../../../i18n';

export const processInspectionMessages = defineMessages({
  en: {
    inspect: 'Inspect',
    stock: '{batch} · {kg} kg on hand',
    stamp: 'Stamp {score} · {order} needs {minimum}',
    queue: 'Test this batch next',
    replace: 'Test before {batch}',
    nextTest: 'Next on the lab bench',
    testing: 'On the bench: {minutes} min left',
    met: 'Meets the grade for {order}',
    missed: 'Below grade for {order}',
    tested: 'Test complete',
    blocked: 'Dispatch blocked',
    view: 'View inside',
    close: 'Close',
    back: 'Back',
    next: 'Next',
    finish: 'Finish',
    correct: 'Correct.',
    completed: 'Lesson completed',
    turnModel: 'Turn the model',
    front: 'Front roll',
    rear: 'Back roll',
    turns: 'Turns',
    readTurns: 'Turns. Front: {front}. Back: {back}.',
    resetModel: 'Reset the model',
    traceSample: 'Follow a sample',
    trySieve: '{fine} fine pieces and {coarse} flakes',
    splitSample: 'All the fines caught!',
    filledSack: 'One full sack!',
    tryGate: 'Slide the gate to fill one sack.',
    screenReading: 'Through the mesh: {through}. Off the end: {over}.',
    cycleGate: 'Cycle the model gate',
    shut: 'Gate shut',
    opening: 'Gate opening',
    flowing: 'Flour flowing',
    closing: 'Gate closing',
  },
  'pt-BR': {
    inspect: 'Inspecionar',
    stock: '{batch} · {kg} kg disponíveis',
    stamp: 'Qualidade {score} · {order} exige {minimum}',
    queue: 'Testar este lote em seguida',
    replace: 'Testar antes de {batch}',
    nextTest: 'Próximo na bancada',
    testing: 'Na bancada: faltam {minutes} min',
    met: 'Atende ao padrão de {order}',
    missed: 'Abaixo do padrão de {order}',
    tested: 'Teste concluído',
    blocked: 'Expedição bloqueada',
    view: 'Ver por dentro',
    close: 'Fechar',
    back: 'Voltar',
    next: 'Avançar',
    finish: 'Concluir',
    correct: 'Correto.',
    completed: 'Lição concluída',
    turnModel: 'Girar o modelo',
    front: 'Da frente',
    rear: 'De trás',
    turns: 'Voltas',
    readTurns: 'Voltas. Da frente: {front}. De trás: {back}.',
    resetModel: 'Redefinir o modelo',
    traceSample: 'Acompanhar uma amostra',
    trySieve: '{fine} partículas finas e {coarse} flocos',
    splitSample: 'Todos os finos separados!',
    filledSack: 'Um saco cheio!',
    tryGate: 'Deslize a comporta para encher um saco.',
    screenReading: 'Pela tela: {through}. Pela extremidade: {over}.',
    cycleGate: 'Mover a comporta do modelo',
    shut: 'Comporta fechada',
    opening: 'Comporta abrindo',
    flowing: 'Farinha escoando',
    closing: 'Comporta fechando',
  },
});

/**
 * Each lesson asks what the cutaway in front of the player shows. Choice `a`
 * answers the first question and `b` the second; the card shows them in a
 * seeded order (processInspectionStore.inspectionChoiceOrder). Real-world facts
 * are sourced in stores/millingSources.ts (LESSON_SOURCES); lines that only
 * describe the drawing are checked against machineInspectionGeometry.ts.
 * Numbers arrive as parameters formatted for the active language.
 */
export const processInspectionLessons = {
  mill: defineMessages({
    en: {
      title0: 'Grain feed',
      text0: 'Grain falls from the feed between two rolls with fine ridges, flutes, along them.',
      question0: 'What job do fluted rolls like these do?',
      a0: 'Shear the grain open',
      b0: 'Grind middlings into flour',
      retry0: 'Ridged and smooth rolls do different jobs. Try again.',
      title1: 'Two speeds',
      text1:
        'Fluted rolls work the break passages, which shear the grain open; smooth rolls do the later reduction. The two rolls turn in opposite directions at different speeds: break rolls typically run at a differential of {breakLow} to {breakHigh} to 1, and this pair at {breakBest} to 1.',
      title2: 'The fast roll',
      text2:
        'Smooth reduction rolls run at a smaller differential, typically {reductionLow} to {reductionHigh} to 1.',
      question2: 'Which roll turns faster?',
      a2: 'The back roll',
      b2: 'The front roll, nearer you',
      retry2: 'Watch the heavier flute on each roll. Try again.',
      title3: 'To the sifter',
      text3:
        'The broken stock leaves below the rolls to be sifted. Each later break has finer flutes and a closer gap than the one before.',
    },
    'pt-BR': {
      title0: 'Entrada do grão',
      text0:
        'O grão cai da alimentação entre dois rolos com finas saliências, as estrias, ao longo deles.',
      question0: 'Que trabalho fazem rolos estriados como estes?',
      a0: 'Abrir o grão por cisalhamento',
      b0: 'Moer semolinas até virarem farinha',
      retry0: 'Rolos estriados e lisos fazem trabalhos diferentes. Tente novamente.',
      title1: 'Duas velocidades',
      text1:
        'Rolos estriados fazem as passagens de quebra, que abrem o grão por cisalhamento; rolos lisos fazem a redução depois. Os dois rolos giram em sentidos opostos e a velocidades diferentes: os rolos de quebra costumam trabalhar com um diferencial de {breakLow} a {breakHigh} para 1, e este par a {breakBest} para 1.',
      title2: 'O rolo rápido',
      text2:
        'Os rolos lisos de redução trabalham com um diferencial menor, tipicamente de {reductionLow} a {reductionHigh} para 1.',
      question2: 'Qual rolo gira mais rápido?',
      a2: 'O rolo de trás',
      b2: 'O rolo da frente, mais perto de você',
      retry2: 'Observe a estria mais grossa de cada rolo. Tente novamente.',
      title3: 'Para o plansifter',
      text3:
        'O produto quebrado sai por baixo dos rolos para ser peneirado. Cada quebra seguinte tem estrias mais finas e uma abertura menor entre os rolos que a anterior.',
    },
  }),
  sifter: defineMessages({
    en: {
      title0: 'Sifter feed',
      text0:
        'Broken stock from the rolls enters above a stack of sieve decks and is sifted through successive screens, each finer than the last.',
      question0: 'What stays on top of a sieve deck?',
      a0: 'Pieces too big for its openings',
      b0: 'The finest flour',
      retry0: 'Think about what an opening lets through. Try again.',
      title1: 'Moving decks',
      text1:
        'The stack swings in a small circle while the stock travels across each screen, and fine stock falls through.',
      title2: 'Along the deck',
      text2: 'Can you catch all the pale crumbs while the larger flakes are still on the screen?',
      question2: 'Where does this deck send what stays on top of its screen?',
      a2: 'Back up to the deck above',
      b2: 'Off the end of the deck, to the next passage',
      retry2: 'Follow the stream across the deck. Try again.',
      title3: 'Sifter outlets',
      text3:
        'What stays on a screen rides along the deck and off its end. Each stream leaves by its own outlet: the coarsest goes on to the next break rolls, and the finest is taken off as flour.',
    },
    'pt-BR': {
      title0: 'Entrada do plansifter',
      text0:
        'O produto quebrado que vem dos rolos entra acima de um conjunto de peneiras e passa por telas sucessivas, cada uma mais fina que a anterior.',
      question0: 'O que fica sobre uma peneira?',
      a0: 'Os pedaços grandes demais para as aberturas',
      b0: 'A farinha mais fina',
      retry0: 'Pense no que uma abertura deixa passar. Tente novamente.',
      title1: 'Peneiras em movimento',
      text1:
        'O conjunto descreve um pequeno círculo enquanto o produto percorre cada tela, e o produto fino a atravessa.',
      title2: 'Ao longo da peneira',
      text2:
        'Consegue separar todas as partículas claras com os flocos maiores ainda sobre a tela?',
      question2: 'Para onde esta peneira manda o que fica sobre a tela?',
      a2: 'De volta para a peneira de cima',
      b2: 'Pela ponta da peneira, para a passagem seguinte',
      retry2: 'Siga o fluxo ao longo da peneira. Tente novamente.',
      title3: 'Saídas do plansifter',
      text3:
        'O que fica sobre a tela segue pela peneira e sai pela ponta. Cada fluxo sai pela sua própria saída: o mais grosso segue para os próximos rolos de quebra, e o mais fino sai como farinha.',
    },
  }),
  packer: defineMessages({
    en: {
      title0: 'Buffer hopper',
      text0:
        'Finished flour enters the buffer hopper above the filling station so sacks can fill in discrete charges while the sifters run continuously.',
      question0: 'What holds the flour between sack fills?',
      a0: 'The buffer hopper above the gate',
      b0: 'The delivery spout below the gate',
      retry0: 'Follow the flour stream arriving at the top of the frame. Try again.',
      title1: 'Hopper and spout',
      text1:
        'Holding flour in the buffer hopper decouples continuous milling from intermittent sack filling; each measured charge drops through the spout into a waiting sack.',
      title2: 'Metering gate',
      text2: 'Below the hopper sits a sliding metering gate above an enclosed spout.',
      question2: 'How does the metering gate control each sack charge?',
      a2: 'It stays wide open between sacks',
      b2: 'It slides open for a charge, then shuts',
      retry2: 'Watch the horizontal plate directly beneath the hopper cone. Try again.',
      title3: 'Packer outlet',
      text3:
        'The gate slides open for each fill and shuts cleanly before the next sack moves in. Because suspended flour is an explosible dust, real packing spouts and joints are sealed to stop flour escaping into the room.',
    },
    'pt-BR': {
      title0: 'Tremonha intermediária',
      text0:
        'A farinha pronta entra na tremonha intermediária acima da estação de enchimento para que os sacos recebam cargas separadas enquanto os plansifters rodam continuamente.',
      question0: 'O que retém a farinha entre um saco e outro?',
      a0: 'A tremonha intermediária acima da comporta',
      b0: 'O bocal de descarga abaixo da comporta',
      retry0: 'Siga o fluxo de farinha que chega pelo alto da estrutura. Tente novamente.',
      title1: 'Tremonha e bocal',
      text1:
        'Guardar a farinha na tremonha desacopla a moagem contínua do ensaque intermitente; cada carga medida desce pelo bocal até o saco posicionado.',
      title2: 'Comporta dosadora',
      text2: 'Abaixo da tremonha fica uma comporta dosadora deslizante sobre um bocal fechado.',
      question2: 'Como a comporta dosadora controla a carga de cada saco?',
      a2: 'Fica totalmente aberta entre os sacos',
      b2: 'Desliza para abrir na carga e depois fecha',
      retry2: 'Observe a placa horizontal logo abaixo do cone da tremonha. Tente novamente.',
      title3: 'Saída da ensacadeira',
      text3:
        'A comporta desliza para liberar cada carga e fecha antes da entrada do próximo saco. Como a farinha em suspensão no ar é uma poeira explosiva, bocais e juntas de ensaque reais são vedados para impedir que o pó escape para o ambiente.',
    },
  }),
  silo: defineMessages({
    en: {
      title0: 'Stored grain',
      text0:
        'The silo holds grain until the mill calls for it. The grain column in the cutaway follows the amount actually stored.',
      question0: 'How full is this silo now?',
      a0: 'About {right}% full',
      b0: 'About {wrong}% full',
      retry0: 'Look at the top of the grain column. Try again.',
      title1: 'Grain level',
      text1: 'The column rises and falls with the grain in store.',
      title2: 'Discharge',
      text2: 'This is the foot of the silo.',
      question2: 'Where does grain leave this silo?',
      a2: 'Over the top',
      b2: 'Through the cone at the bottom',
      retry2: 'Follow the grain down. Try again.',
      title3: 'Silo outlet',
      text3:
        'Grain leaves through the cone at the bottom. From the outlet, stored wheat goes on to cleaning and tempering before the first break.',
    },
    'pt-BR': {
      title0: 'Grão armazenado',
      text0:
        'O silo guarda o grão até o moinho pedir. A coluna de grão no corte acompanha a quantidade realmente armazenada.',
      question0: 'Quão cheio está este silo agora?',
      a0: 'Cerca de {right}% cheio',
      b0: 'Cerca de {wrong}% cheio',
      retry0: 'Olhe o topo da coluna de grão. Tente novamente.',
      title1: 'Nível do grão',
      text1: 'A coluna sobe e desce com o grão armazenado.',
      title2: 'Descarga',
      text2: 'Esta é a base do silo.',
      question2: 'Por onde o grão sai deste silo?',
      a2: 'Por cima',
      b2: 'Pelo cone na parte de baixo',
      retry2: 'Siga o grão para baixo. Tente novamente.',
      title3: 'Saída do silo',
      text3:
        'O grão sai pelo cone na parte de baixo. Da saída, o trigo armazenado segue para a limpeza e o condicionamento antes da primeira quebra.',
    },
  }),
  henhouse: defineMessages({
    en: {
      title0: 'Nests',
      text0: 'Sheltered nesting boxes line the quieter side of the coop away from the main floor.',
      question0: 'What are the sheltered nesting boxes for?',
      a0: 'Laying eggs',
      b0: 'Roosting overnight',
      retry0: 'Compare the enclosed boxes along the wall with the open rails higher up. Try again.',
      title1: 'Mill feed and water',
      text1:
        'About 70 to 75% of milled wheat becomes flour; the remaining 25 to 30% is bran and wheatfeed by-products largely used in livestock rations alongside fresh water.',
      title2: 'Perch and rest',
      text2:
        'Raised perches span the coop above the litter floor with room for the flock together.',
      question2: 'Why are raised perches fitted across the coop?',
      a2: 'Storing feed sacks',
      b2: 'Letting all hens roost off the floor',
      retry2: 'Look at the horizontal rails set above the floor litter. Try again.',
      title3: 'Calm collection',
      text3:
        'Eggs are gathered calmly from the separate nest boxes while mill by-products help feed the yard, closing a traditional loop between grain mill and smallholding.',
    },
    'pt-BR': {
      title0: 'Ninhos',
      text0:
        'Ninhos abrigados ficam no lado mais calmo do galinheiro, afastados da área principal de circulação.',
      question0: 'Para que servem os ninhos abrigados?',
      a0: 'Botar ovos',
      b0: 'Dormir empoleiradas à noite',
      retry0:
        'Compare as caixas fechadas junto à parede com as barras abertas no alto. Tente novamente.',
      title1: 'Ração do moinho e água',
      text1:
        'Cerca de 70 a 75% do trigo moído vira farinha; os 25 a 30% restantes são farelo e coprodutos usados sobretudo na alimentação animal, ao lado de água fresca.',
      title2: 'Poleiro e descanso',
      text2:
        'Poleiros elevados cruzam o galinheiro acima da cama do piso com espaço para o bando inteiro.',
      question2: 'Por que há poleiros elevados instalados no galinheiro?',
      a2: 'Guardar sacos de ração',
      b2: 'Permitir que todas as galinhas descansem acima do chão',
      retry2: 'Observe as barras horizontais instaladas acima da cama do piso. Tente novamente.',
      title3: 'Coleta tranquila',
      text3:
        'Os ovos são recolhidos com calma nos ninhos separados enquanto os coprodutos do moinho ajudam a alimentar as aves, fechando o ciclo tradicional entre moinho e criação.',
    },
  }),
};
