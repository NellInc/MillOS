// One private tonne. Deliberately illustrative class cards and response
// curves: no setting is read back into the plant, alarm bands or lab records.
export const grainCards = {
  soft: { moisture: 14.5, hours: 8, stages: 1 },
  winter: { moisture: 16, hours: 16, stages: 1 },
  spring: { moisture: 16.5, hours: 20, stages: 2 },
  durum: { moisture: 17, hours: 24, stages: 1 },
};
export type GrainCard = keyof typeof grainCards;
export function millingBench(
  card: GrainCard,
  moisture: number,
  hours: number,
  rate: number,
  fault: 'clear' | 'gap' | 'wear' | 'blind' | 'empty' | 'heat',
  corrected: boolean
) {
  const target = grainCards[card];
  // Conserve the dry matter of a 1,000 kg parcel at 12% moisture.
  const conditioned = 880 / (1 - moisture / 100);
  const running = rate > 0 && !(fault === 'empty' && !corrected);
  const productC = running ? 22 + rate * 12 + (fault === 'heat' && !corrected ? 14 : 0) : null;
  const limited = productC !== null && productC > 45;
  const capacity = running ? Math.min(rate, limited ? 0.8 : rate) : 0;
  const short = Math.max(0, target.hours - hours) / target.hours;
  const dry = Math.max(0, target.moisture - moisture);
  const wet = Math.max(0, moisture - target.moisture);
  const loss = (fault === 'gap' || fault === 'wear') && !corrected ? 0.04 : 0;
  const extraction = 0.72 - loss - 0.02 * short - 0.01 * dry;
  const milled = conditioned * Math.min(1, capacity);
  const flour = milled * extraction;
  const blind = (fault === 'blind' && !corrected) || wet > 1;
  const toScreen = flour * (blind ? 0.75 : 1);
  return {
    water: conditioned - 1000,
    conditioned,
    productC,
    limited,
    running,
    waiting: conditioned - milled,
    milled,
    coProduct: milled - flour,
    extraction,
    backlog: flour - toScreen,
    screened: toScreen * 0.95,
    waste: toScreen * 0.05,
  };
}
