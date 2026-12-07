import { defineMessages } from '../../i18n';

export const millingFieldChecksMessages = defineMessages({
  en: {
    heading: 'Field Check',
    passedBadge: 'Verified',
    tryAgain: 'Not quite. Re-read the brief above and pick again.',

    temperingPrompt:
      'Why is cleaned wheat dampened to about 15% moisture and rested before the first break?',
    temperingOpt0: 'To wash soluble protein out of the grain',
    temperingOpt1: 'To toughen the bran into larger flakes and mellow the endosperm',
    temperingOpt2: 'To prevent the roller mill from warming up',
    temperingTakeaway:
      'Conditioning toughens the outer bran so it separates in larger flakes while softening the endosperm for clean reduction.',

    breakPrompt: 'How do fluted break rolls and smooth reduction rolls divide the work?',
    breakOpt0:
      'Fluted rolls shear grain open to part endosperm from bran; smooth rolls grind middlings to flour',
    breakOpt1: 'Smooth rolls open whole kernels first; fluted rolls polish the finished flour',
    breakOpt2: 'Both pairs run at the same speed to crush the whole kernel in one pass',
    breakTakeaway:
      'Gradual reduction shears the kernel open on differential fluted break rolls (optimally 2.5:1) before smooth rolls reduce purified middlings.',

    purifiersPrompt: 'Why does leaving fine bran inside the middlings degrade white flour?',
    purifiersOpt0: 'Bran carries most of the grain minerals, raising ash and darkening the flour',
    purifiersOpt1: 'Bran dissolves in dough water and stops yeast fermentation',
    purifiersOpt2: 'Bran lowers the moisture of finished flour below safe storage levels',
    purifiersTakeaway:
      'Minerals sit mainly in the bran; purifiers use sieves and air currents to lift light bran away before smooth-roll grinding.',

    extractionPrompt:
      'Roughly what share of milled wheat becomes flour versus millfeed by-products?',
    extractionOpt0: 'About 95% flour and 5% millfeed',
    extractionOpt1: 'About 50% flour and 50% millfeed',
    extractionOpt2: 'About 70 to 75% flour and 25 to 30% bran, shorts and germ',
    extractionTakeaway:
      'Wheat milling yields roughly 70 to 75% flour while 25 to 30% leaves as bran, shorts and germ, largely for livestock feed.',

    bakerPrompt: 'What does a low Hagberg Falling Number (below 250 s) indicate in incoming wheat?',
    bakerOpt0: 'Extra-strong gluten suited to long artisan fermentation',
    bakerOpt1: 'High enzyme activity from sprouted grain, leading to sticky dough',
    bakerOpt2: 'Excessively dry grain that needs longer tempering',
    bakerTakeaway:
      'A low falling number marks sprout damage and high amylase enzyme activity, which weakens dough texture and cannot be removed in milling.',

    dustPrompt:
      'Why is a secondary flour dust explosion often far more destructive than the first?',
    dustOpt0:
      'The primary blast lofts settled dust into a wider cloud that ignites across the building',
    dustOpt1: 'Water vapour from tempering turns into hydrogen gas',
    dustOpt2: 'Flour only burns after it has been packed into paper sacks',
    dustTakeaway:
      'Even a small primary blast can shake settled dust off surfaces into a huge airborne cloud, making housekeeping and sealed spouts vital.',
  },
  'pt-BR': {
    heading: 'Verificação técnica',
    passedBadge: 'Verificado',
    tryAgain: 'Ainda não. Releia o resumo acima e tente outra opção.',

    temperingPrompt:
      'Por que o trigo limpo recebe água até cerca de 15% de umidade e descansa antes da primeira quebra?',
    temperingOpt0: 'Para lavar a proteína solúvel para fora do grão',
    temperingOpt1: 'Para tornar o farelo mais resistente em flocos maiores e amaciar o endosperma',
    temperingOpt2: 'Para impedir o aquecimento do moinho de rolos',
    temperingTakeaway:
      'O condicionamento reforça a casca do farelo para sair em flocos maiores enquanto amacia o endosperma para uma redução limpa.',

    breakPrompt:
      'Como os rolos estriados de quebra e os rolos lisos de redução dividem o trabalho?',
    breakOpt0:
      'Rolos estriados abrem o grão por cisalhamento para separar o endosperma do farelo; rolos lisos moem a sêmola em farinha',
    breakOpt1:
      'Rolos lisos abrem os grãos inteiros primeiro; rolos estriados polem a farinha final',
    breakOpt2:
      'Os dois pares giram na mesma velocidade para triturar o grão inteiro em uma passagem',
    breakTakeaway:
      'A redução gradual abre o grão em rolos estriados com diferencial de velocidade (idealmente 2,5:1) antes de os rolos lisos reduzirem a sêmola purificada.',

    purifiersPrompt: 'Por que deixar farelo fino na sêmola prejudica a farinha branca?',
    purifiersOpt0:
      'O farelo concentra a maior parte dos minerais, elevando as cinzas e escurecendo a farinha',
    purifiersOpt1: 'O farelo se dissolve na água da massa e interrompe a fermentação',
    purifiersOpt2: 'O farelo reduz a umidade da farinha abaixo do limite seguro de armazenagem',
    purifiersTakeaway:
      'Os minerais ficam principalmente no farelo; os purificadores usam peneiras e correntes de ar para remover o farelo leve antes dos rolos lisos.',

    extractionPrompt:
      'Aproximadamente que fração do trigo moído vira farinha versus subprodutos de moagem?',
    extractionOpt0: 'Cerca de 95% de farinha e 5% de subprodutos',
    extractionOpt1: 'Cerca de 50% de farinha e 50% de subprodutos',
    extractionOpt2: 'Cerca de 70 a 75% de farinha e 25 a 30% de farelo, farelinho e gérmen',
    extractionTakeaway:
      'A moagem do trigo rende cerca de 70 a 75% de farinha, enquanto 25 a 30% saem como farelo, farelinho e gérmen, em grande parte para ração animal.',

    bakerPrompt:
      'O que indica um número de queda de Hagberg baixo (abaixo de 250 s) no trigo recebido?',
    bakerOpt0: 'Glúten extra forte ideal para fermentações longas',
    bakerOpt1: 'Alta atividade enzimática de grão germinado, gerando massa pegajosa',
    bakerOpt2: 'Grão seco demais que precisa de descanso mais longo',
    bakerTakeaway:
      'Um número de queda baixo sinaliza dano por germinação e alta atividade enzimática, que prejudica a textura da massa e não pode ser removida na moagem.',

    dustPrompt:
      'Por que uma explosão secundária de poeira de farinha costuma ser muito mais destrutiva que a primeira?',
    dustOpt0:
      'A explosão primária levanta a poeira acumulada em uma nuvem maior que se inflama pelo prédio',
    dustOpt1: 'O vapor de água do condicionamento se transforma em gás hidrogênio',
    dustOpt2: 'A farinha só queima depois de ensacada em papel',
    dustTakeaway:
      'Mesmo uma pequena explosão primária suspende a poeira depositada em uma grande nuvem combustível, tornando essenciais a limpeza rigorosa e os dutos vedados.',
  },
});
