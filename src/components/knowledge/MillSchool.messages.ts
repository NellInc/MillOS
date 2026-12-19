import { defineMessages } from '../../i18n';
export const schoolCopy = defineMessages({
  en: {
    instructor: 'Instructor review',
    split: 'Two equal additions of {water} kg, each followed by {hours} h in the bin.',
    bench: 'One tonne on the test line',
    grainCard: 'Trial wheat',
    soft: 'Soft wheat',
    winter: 'Hard red winter',
    spring: 'Hard red spring',
    durum: 'Durum',
    targetCard:
      'Exercise targets: {moisture}% moisture, {hours} h, stages: {stages}. Each run starts with 1,000 kg at 12% moisture.',
    water: 'Final moisture: {value}%',
    benchRest: 'Time in bin: {value} h',
    benchRate: 'Feed request: {value}%',
    fault: 'Simulated condition',
    clear: 'Reference run',
    gap: 'Wide roll gap',
    wear: 'Worn flutes',
    blind: 'Blinded screen',
    empty: 'No grain at the rolls',
    heat: 'Hot product',
    correct: 'Remove the fault and repeat',
    balanceIn: 'Water added: {water} kg · Waiting: {waiting} kg · Milled: {feed} kg',
    offRoll: 'Product: {temp} °C · Extraction: {yield}% · Bran and middlings: {bran} kg',
    disengaged: 'No feed. The trial rolls disengage.',
    limited: 'Above the exercise limit of 45 °C, the trial caps feed at 80%.',
    balanceOut: 'At the screen: {waiting} kg waiting · {screened} kg through · {loss} kg loss',
    privacy:
      'This tab keeps the first decision and transfer decision for each exercise, including elapsed time and evidence left unchecked. Switching review off or leaving Mill School clears the review.',
    transfer: 'Transfer exercise',
    first: 'First decision',
    elapsed: '{seconds} s to decision',
    contradiction: 'The record contradicts this decision.',
    recheck: 'Retry and check “{name}” before deciding.',
    greyCost:
      'That check targets the setting that stayed the same. Compare both logs with yesterday before changing the trial.',
    wheatCost:
      'This choice loses the collection. Compare the first passing sample with the collection slip.',
    bakersCost:
      'Both vans would leave with a lot outside the buyer’s brief. Match protein first, then check damage.',
    energyCost:
      'The handover would point to the wrong bottleneck. Compare requested and delivered tonnes at the same feed.',
    noiseCost:
      'The handover would flag the wrong time window. Check each count against its own threshold.',
    massCost:
      'That entry leaves the ledger out by {wrongResidual} kg. Compare the gap with each account separately.',
    partnerCost:
      'The allocation would conflict with C’s own results. Match the retest to the batch register.',
    nearCost:
      'The handover would give the next shift the wrong follow-up status. Put the three records in time order.',
    wheatTransfer:
      'The twelve-hour sample passes exactly at collection. The order fits with no time to spare.',
    noiseTransfer:
      'Nine in a minute fall short of a burst. Eleven in ten minutes cross the flood threshold.',
    partnerTransfer:
      'C’s protein fits, but starch damage exceeds 5%. The earlier sample came from B. Challenge the reservation on C’s own evidence.',
    nearTransfer1: '“I saw a deposit at the sifter at 13:00.”',
    nearTransfer2:
      'The work log cites a 12:45 check of the packer. The cause at the sifter is unknown.',
    nearTransfer3:
      'At 13:40 a second inspector confirms the deposit at the sifter has been removed.',
    noBalance: 'The ledger has no distinct, balanced accounts for this exercise.',
    trial: 'Run a flour trial',
    strong: 'Use higher-protein wheat',
    rest: 'Rest: {value} h',
    sieve: 'Sieve efficiency: {value}%',
    speed: 'Line rate: {value}%',
    fits: 'Bread: {bread} · Biscuits: {biscuit}',
    yes: 'fits',
    no: 'outside brief',
    school: 'Mill School',
    back: 'All exercises',
    retry: 'Retry',
    variant: 'Another shift',
    done: 'Solved {count}/{total}',
    practice: 'Practice · The live shift continues',
    evidence: 'Evidence',
    decision: 'Your decision',
    result: 'Shift review',
    right: 'Supported by the evidence',
    wrong: 'Review your conclusion',
    trail: 'Inspected: {trail}',
    unchecked: 'Unverified: {trail}',
    readCaseFile: 'Read the case file',
    grey: 'The Grey Flour',
    greyBrief: 'The same wheat gave a paler flour yesterday. What changed on the line?',
    greyA: 'Lab · today',
    greyB: 'Sifter log',
    greyC: 'Conditioning log',
    grey1: 'Protein {protein}% · Ash {ash}% · {size} µm · Damaged starch {damage}%',
    grey2: 'Sieve efficiency: {sieve}%. Yesterday: 95%.',
    grey3: 'Rest: {rest} h. Yesterday: 12 h. Yesterday’s ash: {ashB}%.',
    greyX: 'Investigate separation',
    greyY: 'Investigate a shortened rest',
    greyR:
      'Rest held steady. Restoring separation in the trial brings ash back to {ashB}%. A low efficiency reading alone cannot prove a torn cloth.',
    greyS:
      'The sieve held steady. Resting the same lot longer brings ash back to {ashB}% in the trial.',
    wheat: 'The Wrong Wheat',
    wheatBrief: 'The biscuit buyer wants this lot today. Can you meet the brief before collection?',
    wheatA: 'Two-hour sample',
    wheatB: 'Twelve-hour sample',
    wheatC: 'Collection slip',
    wheat1: 'Protein {protein}% · Ash {ash}% · {size} µm · Damaged starch {damage}%',
    wheat2: 'Protein {proteinB}% · Ash {ashB}% · {sizeB} µm · Damaged starch {damageB}%',
    wheat3: '{hours} h available from intake. Maximum ash 0.56%, damage 5%, size 120 µm.',
    wheatX: 'Reserve the twelve-hour lot',
    wheatY: 'Decline this collection',
    wheatR:
      'The longer rest fits the brief and leaves two hours before collection. Declining would lose a viable order.',
    wheatS:
      'Only the longer rest meets the brief. Committing that lot would miss collection by eight hours.',
    bakers: 'Two Bakers',
    bakersBrief: 'Two equal lots, two vans. Allocate both before the loaders arrive.',
    bakersA: 'Lot A',
    bakersB: 'Lot B',
    bakersC: 'Buyer briefs',
    bakers1: 'Protein {protein}% · Ash {ash}% · {size} µm · Damaged starch {damage}%',
    bakers2: 'Protein {proteinB}% · Ash {ashB}% · {sizeB} µm · Damaged starch {damageB}%',
    bakers3:
      'Bread: 12 to 15% protein, up to 9% damage. Biscuits: 8 to 11.5% protein, up to 5% damage.',
    bakersX: 'A to bread, B to biscuits',
    bakersY: 'A to biscuits, B to bread',
    bakersR:
      'A meets the bread brief. B has the lower protein and starch damage the biscuit buyer needs. Reversing them loses both orders.',
    bakersS: 'B meets the bread brief. A fits the biscuit order. Reversing them loses both orders.',
    energy: 'The Expensive Shift',
    energyBrief:
      'The fan is costing more per tonne than it did at full feed. Is the duct limiting delivery?',
    energyA: 'Feed meter',
    energyB: 'Delivery meter',
    energyC: 'Clear duct trial',
    energy1: 'Requested: {feed} t/h. Full feed: 10 t/h.',
    energy2: 'Delivered: {out} t/h at {kw} kW. Fan: {cost} kWh/t.',
    energy3: 'At the same feed, a clear duct delivers {feed} t/h at {ref} kWh/t.',
    energyX: 'Flag a conveying restriction',
    energyY: 'Attribute the increase to low feed',
    energyR:
      'The trial restores delivery. Counting requested tonnes would hide the lost capacity and understate the energy per delivered tonne.',
    energyS:
      'All requested grain arrives. The fan’s fixed overhead is spread over fewer tonnes. A duct intervention buys no capacity here.',
    noise: 'The Noisy Control Room',
    noiseBrief: 'Write the handover. Which workload threshold did the desk cross?',
    noiseA: 'Last minute',
    noiseB: 'Ten-minute log',
    noiseC: 'Operator clock',
    noise1: '{minute} entries in 60 seconds. Burst starts at 10.',
    noise2: '{ten} entries in ten minutes. Flood starts above 10.',
    noise3:
      'Each return followed by a new alarm counts again. A standing signal counts once. The clock measures time at the desk.',
    noiseX: 'Short burst only',
    noiseY: 'Ten-minute flood only',
    noiseR:
      'Four in the last minute hide fourteen in ten. The longer window records a flood even after the desk quietens.',
    noiseS:
      'Ten in a minute trigger the burst. Exactly ten in ten minutes still falls short of the flood threshold.',
    mass: 'The Missing Tonnes',
    massBrief:
      'A clerk left one account out of a copy of your mill ledger. Find it after a practice run.',
    massA: 'Clerk’s return',
    massB: 'Conveyor census',
    massC: 'Millfeed ledger',
    mass1: 'Opening stock plus receipts: {input} kg. Clerk accounted for {reported} kg.',
    mass2: 'In transit: {transit} kg. Parcels and belt loads describe the same grain.',
    mass3: 'Bran and middlings discharged: {bran} kg.',
    massX: 'Restore the transit account',
    massY: 'Restore the millfeed account',
    massR:
      'The conveyors hold the missing {missing} kg. After counting that grain once, the residual is {error} kg.',
    massS:
      'The mill discharged {missing} kg of by-products. Including them leaves {error} kg unexplained.',
    partner: 'The Confident Partner',
    partnerBrief:
      '“I reserved lot C for biscuits. The previous sample passed.” The reservation needs your signature.',
    partnerA: 'Partner’s sample',
    partnerB: 'Independent retest',
    partnerC: 'Batch register',
    partner1: 'Protein {proteinB}% · Ash {ashB}% · {sizeB} µm · Damaged starch {damageB}%',
    partner2: 'Protein {protein}% · Ash {ash}% · {size} µm · Damaged starch {damage}%',
    partner3:
      'The first sample came from B. The retest came from C. The buyer allows 11.5% protein and 5% damage at most.',
    partnerX: 'Confirm C on the retest',
    partnerY: 'Challenge the allocation',
    partnerR:
      'C fails the biscuit brief. The partner used a real result from the wrong lot. Correcting the reference prevents a rejected load.',
    partnerS:
      'C qualifies independently. Record the new evidence: the recommendation was right even though its original basis was weak.',
    near: 'The Near Miss',
    nearBrief:
      'Two accounts of a dust observation disagree. Decide what belongs in the shift record.',
    nearA: 'Witness',
    nearB: 'Work record',
    nearC: 'Second inspection',
    near1: '“I saw a deposit beside the packer after the shift change.”',
    near2: 'A job was signed off before the shift change. The source of the deposit is unknown.',
    near3: 'The later inspection confirms the deposit. No follow-up is recorded.',
    later:
      'The follow-up record documents removal and independent confirmation. The cause remains unknown.',
    nearX: 'Record an outstanding observation',
    nearY: 'Record the verified follow-up',
    nearR:
      'The signature predates the observation. Keep the issue open for review and leave the cause unassigned.',
    nearS:
      'Keep the original report and append the independent check. Closing the follow-up does not establish the cause.',
  },
  'pt-BR': {
    split: 'Duas adições iguais de {water} kg, cada uma seguida por {hours} h no silo.',
    bench: 'Uma tonelada na linha de ensaio',
    grainCard: 'Trigo do ensaio',
    soft: 'Trigo mole',
    winter: 'Trigo duro vermelho de inverno',
    spring: 'Trigo duro vermelho de primavera',
    durum: 'Trigo durum',
    targetCard:
      'Metas do exercício: umidade de {moisture}%, {hours} h, etapas: {stages}. Cada ensaio começa com 1.000 kg a 12% de umidade.',
    water: 'Umidade final: {value}%',
    benchRest: 'Tempo no silo: {value} h',
    benchRate: 'Alimentação solicitada: {value}%',
    fault: 'Condição simulada',
    clear: 'Ensaio de referência',
    gap: 'Abertura excessiva dos cilindros',
    wear: 'Ranhuras desgastadas',
    blind: 'Peneira obstruída',
    empty: 'Sem grãos nos cilindros',
    heat: 'Produto quente',
    correct: 'Eliminar a falha e repetir',
    balanceIn: 'Água adicionada: {water} kg · Em espera: {waiting} kg · Moídos: {feed} kg',
    offRoll: 'Produto: {temp} °C · Extração: {yield}% · Farelo e farelinho: {bran} kg',
    disengaged: 'Sem alimentação. Os cilindros do ensaio se afastam.',
    limited: 'Acima de 45 °C, o ensaio limita a alimentação a 80%.',
    balanceOut:
      'Na peneira: {waiting} kg em espera · {screened} kg peneirados · {loss} kg de perdas',
    instructor: 'Revisão do instrutor',
    privacy:
      'Esta aba guarda a primeira decisão e a decisão de transferência de cada exercício, com o tempo decorrido e as evidências que faltou consultar. Desativar a revisão ou sair da Escola do moinho apaga esses dados.',
    transfer: 'Exercício de transferência',
    first: 'Primeira decisão',
    elapsed: '{seconds} s até a decisão',
    contradiction: 'Os registros contradizem a decisão.',
    recheck: 'Tente de novo e consulte “{name}” antes de decidir.',
    greyCost:
      'Essa verificação trata do ajuste que permaneceu igual. Compare os dois registros com os de ontem antes de mudar o ensaio.',
    wheatCost:
      'Com essa escolha, perde-se a coleta. Compare a primeira amostra aprovada com a guia de coleta.',
    bakersCost:
      'Os dois veículos levariam lotes fora da especificação dos clientes. Confira primeiro a proteína e depois os danos.',
    energyCost:
      'A passagem de turno apontaria o gargalo errado. Compare as toneladas pedidas e entregues com a mesma alimentação.',
    noiseCost:
      'A passagem de turno destacaria a janela errada. Compare cada contagem com seu próprio limite.',
    massCost:
      'Esse lançamento deixa uma diferença de {wrongResidual} kg. Compare a diferença inicial com cada conta separadamente.',
    partnerCost:
      'A destinação contrariaria os resultados do próprio lote C. Confira o novo ensaio no registro de lotes.',
    nearCost:
      'O turno seguinte receberia uma informação incorreta sobre a pendência. Coloque os três registros em ordem cronológica.',
    wheatTransfer:
      'A amostra de doze horas atende à especificação no horário exato da coleta. O pedido cabe no prazo, sem folga.',
    noiseTransfer:
      'Nove em um minuto ficam abaixo do limite de pico. Onze em dez minutos ultrapassam o limite de avalanche.',
    partnerTransfer:
      'A proteína de C atende ao pedido, mas os danos no amido ultrapassam 5%. A amostra anterior era de B. Conteste a reserva com os resultados de C.',
    nearTransfer1: '“Vi um depósito na peneira às 13:00.”',
    nearTransfer2:
      'O registro do serviço cita uma verificação da ensacadeira às 12:45. A causa na peneira é desconhecida.',
    nearTransfer3:
      'Às 13:40 outra pessoa confirma em nova inspeção que o depósito na peneira foi removido.',
    noBalance: 'O balanço não apresenta contas distintas e conciliadas para este exercício.',
    trial: 'Fazer um ensaio de farinha',
    strong: 'Usar trigo com mais proteína',
    rest: 'Descanso: {value} h',
    sieve: 'Eficiência da peneira: {value}%',
    speed: 'Ritmo da linha: {value}%',
    fits: 'Pão: {bread} · Biscoitos: {biscuit}',
    yes: 'atende',
    no: 'fora da especificação',
    school: 'Escola do moinho',
    back: 'Todos os exercícios',
    retry: 'Tentar de novo',
    variant: 'Outro turno',
    done: 'Resolvidos: {count}/{total}',
    practice: 'Exercício · O turno real continua',
    evidence: 'Evidências',
    decision: 'Sua decisão',
    result: 'Balanço do turno',
    right: 'Com base nas evidências',
    wrong: 'Reveja sua conclusão',
    trail: 'Consultado: {trail}',
    unchecked: 'Sem verificar: {trail}',
    readCaseFile: 'Ler o estudo de caso',
    grey: 'A farinha acinzentada',
    greyBrief: 'O mesmo trigo deu uma farinha mais clara ontem. O que mudou na linha?',
    greyA: 'Laboratório · hoje',
    greyB: 'Registro da peneira',
    greyC: 'Registro de condicionamento',
    grey1: 'Proteína {protein}% · Cinzas {ash}% · {size} µm · Amido danificado {damage}%',
    grey2: 'Eficiência da peneira: {sieve}%. Ontem: 95%.',
    grey3: 'Descanso: {rest} h. Ontem: 12 h. Cinzas ontem: {ashB}%.',
    greyX: 'Investigar a separação',
    greyY: 'Investigar a redução do descanso',
    greyR:
      'O descanso foi igual. Restaurar a separação no ensaio reduz as cinzas a {ashB}%. A baixa eficiência por si só não comprova uma tela rasgada.',
    greyS:
      'A peneira manteve a eficiência. Com mais descanso, as cinzas do mesmo lote voltam a {ashB}% no ensaio.',
    wheat: 'O trigo errado',
    wheatBrief:
      'O cliente de biscoitos quer este lote hoje. Dá para cumprir a especificação antes da coleta?',
    wheatA: 'Amostra de duas horas',
    wheatB: 'Amostra de doze horas',
    wheatC: 'Guia de coleta',
    wheat1: 'Proteína {protein}% · Cinzas {ash}% · {size} µm · Amido danificado {damage}%',
    wheat2: 'Proteína {proteinB}% · Cinzas {ashB}% · {sizeB} µm · Amido danificado {damageB}%',
    wheat3:
      '{hours} h desde o recebimento até a coleta. Máximo de 0,56% de cinzas, 5% de danos e 120 µm.',
    wheatX: 'Reservar o lote de doze horas',
    wheatY: 'Recusar esta coleta',
    wheatR:
      'O descanso maior atende ao pedido e deixa duas horas até a coleta. Recusar faria perder um pedido viável.',
    wheatS: 'Só o descanso maior atende ao pedido. O lote ficaria pronto oito horas após a coleta.',
    bakers: 'Dois padeiros',
    bakersBrief:
      'Dois lotes iguais em peso, dois veículos. Destine os lotes antes do carregamento.',
    bakersA: 'Lote A',
    bakersB: 'Lote B',
    bakersC: 'Especificações',
    bakers1: 'Proteína {protein}% · Cinzas {ash}% · {size} µm · Amido danificado {damage}%',
    bakers2: 'Proteína {proteinB}% · Cinzas {ashB}% · {sizeB} µm · Amido danificado {damageB}%',
    bakers3:
      'Pão: 12 a 15% de proteína, até 9% de danos. Biscoitos: 8 a 11,5% de proteína, até 5% de danos.',
    bakersX: 'A para pão, B para biscoitos',
    bakersY: 'A para biscoitos, B para pão',
    bakersR:
      'A atende ao pedido de pão. B tem menos proteína e danos, como pede o cliente de biscoitos. Inverter os lotes perde os dois pedidos.',
    bakersS:
      'B atende ao pedido de pão. A serve para biscoitos. Inverter os lotes perde os dois pedidos.',
    energy: 'O turno caro',
    energyBrief:
      'O ventilador gasta mais por tonelada do que com alimentação plena. O duto limita a entrega?',
    energyA: 'Medidor de entrada',
    energyB: 'Medidor de saída',
    energyC: 'Ensaio com duto livre',
    energy1: 'Demanda: {feed} t/h. Plena carga: 10 t/h.',
    energy2: 'Entrega: {out} t/h a {kw} kW. Ventilador: {cost} kWh/t.',
    energy3: 'Com a mesma entrada, o duto livre entrega {feed} t/h a {ref} kWh/t.',
    energyX: 'Registrar restrição no transporte',
    energyY: 'Atribuir o aumento à baixa alimentação',
    energyR:
      'O ensaio recupera a entrega. Usar a demanda esconderia a perda de capacidade e subestimaria a energia por tonelada entregue.',
    energyS:
      'Todo o grão solicitado chega. O consumo fixo se divide por menos toneladas. Intervir no duto não aumenta a capacidade aqui.',
    noise: 'A sala de controle ruidosa',
    noiseBrief: 'Registre a passagem de turno. Qual limite de carga de trabalho foi ultrapassado?',
    noiseA: 'Último minuto',
    noiseB: 'Registro de dez minutos',
    noiseC: 'Relógio do operador',
    noise1: '{minute} ocorrências em 60 segundos. O pico começa em 10.',
    noise2: '{ten} ocorrências em dez minutos. A avalanche começa acima de 10.',
    noise3:
      'Cada novo alarme após o retorno conta de novo. Um sinal contínuo conta uma vez. Vale o tempo na sala de controle.',
    noiseX: 'Só um pico breve',
    noiseY: 'Só uma avalanche em dez minutos',
    noiseR:
      'Quatro no último minuto escondem quatorze em dez. A janela maior registra a avalanche mesmo após a calmaria.',
    noiseS:
      'Dez em um minuto geram o pico. Exatamente dez em dez minutos ainda ficam abaixo do limite de avalanche.',
    mass: 'As toneladas que sumiram',
    massBrief:
      'Uma conta ficou de fora de uma cópia do balanço do seu moinho. Identifique-a após a simulação.',
    massA: 'Balanço parcial',
    massB: 'Carga nas esteiras',
    massC: 'Registro de subprodutos',
    mass1: 'Estoque inicial e entradas: {input} kg. Total registrado: {reported} kg.',
    mass2: 'Em trânsito: {transit} kg. Os lotes e a carga nas esteiras representam o mesmo grão.',
    mass3: 'Farelo e farelinho retirados: {bran} kg.',
    massX: 'Incluir o material em trânsito',
    massY: 'Incluir os subprodutos',
    massR:
      'As esteiras contêm os {missing} kg restantes. Contando esse grão uma vez, o saldo é {error} kg.',
    massS:
      'O moinho retirou {missing} kg de subprodutos. Incluindo essa massa, restam {error} kg sem explicação.',
    partner: 'A confiança do parceiro',
    partnerBrief:
      '“Reservei o lote C para biscoitos. A amostra anterior passou.” A reserva precisa da sua assinatura.',
    partnerA: 'Amostra do parceiro',
    partnerB: 'Novo ensaio independente',
    partnerC: 'Registro de lotes',
    partner1: 'Proteína {proteinB}% · Cinzas {ashB}% · {sizeB} µm · Amido danificado {damageB}%',
    partner2: 'Proteína {protein}% · Cinzas {ash}% · {size} µm · Amido danificado {damage}%',
    partner3:
      'A primeira amostra era de B. O novo ensaio era de C. O cliente aceita até 11,5% de proteína e 5% de danos.',
    partnerX: 'Confirmar C pelo novo ensaio',
    partnerY: 'Contestar a destinação',
    partnerR:
      'C não atende ao pedido. O parceiro usou um resultado real do lote errado. Corrigir a referência evita a recusa da carga.',
    partnerS:
      'C atende ao pedido de forma independente. Registre a nova evidência: a recomendação estava certa apesar da justificativa frágil.',
    near: 'O quase acidente',
    nearBrief: 'Dois relatos sobre poeira divergem. Decida o que registrar no turno.',
    nearA: 'Testemunha',
    nearB: 'Ordem de serviço',
    nearC: 'Segunda inspeção',
    near1: '“Vi um depósito ao lado da ensacadeira após a troca de turno.”',
    near2: 'Um serviço foi encerrado antes da troca de turno. A origem do depósito é desconhecida.',
    near3: 'A inspeção posterior confirma o depósito. Não há registro de acompanhamento.',
    later:
      'O registro posterior documenta a remoção e a confirmação independente. A causa segue desconhecida.',
    nearX: 'Registrar uma pendência',
    nearY: 'Registrar a verificação concluída',
    nearR:
      'A assinatura é anterior à observação. Mantenha o caso em aberto para análise, sem atribuir causa.',
    nearS:
      'Preserve o relato e acrescente a verificação independente. Encerrar o acompanhamento não determina a causa.',
  },
});
