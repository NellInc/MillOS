/** One hand-driven sample in the cutaway. These are particles, never tonnes
 * or a feed command. The readouts and the 3D model use the same paths. */
export const STOCK_COUNT = 70;
export const fineStock = (kind: string, lane: number) =>
  kind === 'packer' || (kind === 'sifter' && lane % 2 === 0);

export const sampleLane = (lane: number) => ((lane * 37) % STOCK_COUNT) / (STOCK_COUNT / 2) - 1;

/** The handful spreads across the deck but travels together at both ends. */
export const sampleTravel = (progress: number, lane: number) =>
  progress + 0.2 * progress * (1 - progress) * sampleLane(lane);

export const endOfTravel = (lane: number) =>
  fineStock('sifter', lane) ? 0.4 + sampleLane(lane) * 0.28 : 0.84;

/** Height above the current screen in the model's authored metres. */
export function heightOverScreen(progress: number, lane: number) {
  const end = endOfTravel(lane);
  const fall = Math.max(0, (progress - end) / (1 - end));
  const bounce = Math.sin(Math.min(progress, end) * 74 + lane);
  const above = fineStock('sifter', lane) ? 0.04 + bounce * 0.006 : 0.08 + bounce * 0.016;
  return above - fall * fall * 0.82;
}

export function siftedSample(progress: number) {
  let through = 0,
    over = 0;
  for (let lane = 0; lane < STOCK_COUNT; lane++) {
    if (heightOverScreen(sampleTravel(progress, lane), lane) >= 0) continue;
    if (fineStock('sifter', lane)) through++;
    else over++;
  }
  return { through, over };
}

/** Positive travel raises the head and advances the sack; negative travel
 * opens the gate over a stationary sack. Both come to rest at the changeover. */
export function packingStroke(phase: number | null, index: number) {
  if (phase === null) return 0;
  const stroke = Math.sin(phase * 3.2 + index);
  return stroke * Math.abs(stroke);
}

// Start and end shut. The 0.75 m plate must clear the entire 0.44 m throat.
export const modelGateCycle = (progress: number) => (1 - Math.cos(progress * Math.PI * 2)) / 2;
export const gateTravel = (cycle: number) => cycle * 0.67;
const clearance = 0.375 + 0.22;
export const gateClears = (cycle: number) => gateTravel(cycle) > clearance;

// One illustrative charge at a constant rate while the plate is clear.
// Derive both ends from the stroke so scrubbing backwards works too.
const opensAt = Math.acos(1 - (2 * clearance) / gateTravel(1)) / (2 * Math.PI);
export const sampleSackFill = (progress: number) =>
  Math.max(0, Math.min(1, (progress - opensAt) / (1 - 2 * opensAt)));
