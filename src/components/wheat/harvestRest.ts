/**
 * What a plot shows while its combine has nothing to cut (E7).
 *
 * The farm's harvest calendar (`farmHarvest.ts`) runs all year and is never
 * touched here: loads of wheat are counted from it. This only decides, at the
 * start of each of its circuits, whether the combine in view goes out. In ripe
 * wheat it does, exactly as before. Out of it the combine drives home and stands
 * on the headland until the next harvest, and the plot follows the year.
 *
 * Pure but for the memory of one plot, and the same for a held or moved clock.
 */
import { harvestIsOn, type ValleySeason } from '../../simulation/valleySeason';
import {
  HARVEST_LANES,
  sampleFarmHarvest,
  type createHarvestSample,
} from '../../simulation/farmHarvest';
import { wheatStage } from './wheatPlants';

type Pose = ReturnType<typeof createHarvestSample>;

export interface HarvestRest {
  /** Share of the patches that stand, and their height scale. */
  crop: number;
  height: number;
  /** Share of the stubble not yet turned under. */
  stubble: number;
  /** 0 the chopped straw lies in its rows, 1 it has gone. */
  cleared: number;
  /** Share of the bales made and not yet carted. */
  bales: number;
}

export interface PlotMemory {
  circuit: number;
  working: boolean;
  /** Whether the circuit before this one was cut. */
  before: boolean;
  /** Metres into the circuit when the plot was last asked for. */
  distance: number;
  rest: HarvestRest;
}

export const createPlotMemory = (): PlotMemory => ({
  circuit: NaN,
  working: true,
  before: true,
  distance: NaN,
  rest: { crop: 0, height: 1, stubble: 0, cleared: 1, bales: 0 },
});

const ease = (n: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (n - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** Share of the ploughed weeks that the plough itself takes. */
export const PLOUGHING = 0.55;
/** How much of the plot is ploughed, 0 to 1, from the last lane back to the first. */
export const ploughed = ({ wheat }: Readonly<ValleySeason>): number =>
  wheat.state === 'ploughed'
    ? Math.min(1, wheat.within / PLOUGHING)
    : wheat.state === 'green'
      ? 1
      : 0;

/** Whole lanes only: one goes as the plough passes its middle. */
const stubbleLeft = (season: Readonly<ValleySeason>) =>
  Math.round((1 - ploughed(season)) * HARVEST_LANES.length) / HARVEST_LANES.length;

/**
 * Null while the combine works: the plot shows the circuit as sampled. Otherwise
 * the plot at rest, with `pose` moved to where the combine stands.
 */
export function restingPlot(
  memory: PlotMemory,
  years: number,
  season: Readonly<ValleySeason>,
  pose: Pose,
  pinned = false
): HarvestRest | null {
  const on = harvestIsOn(years);
  // Hours held for rain (E10) are given back all at once: the same circuit, a later number.
  const further = pose.distance - memory.distance;
  if (!pinned && !pose.returning && further > -0.01 && further < 4)
    memory.circuit = pose.completedCycle;
  memory.distance = pose.distance;
  if (memory.circuit !== pose.completedCycle || (pinned && memory.working !== on)) {
    // A plot seen for the first time, or put in its season by hand, has no past.
    const known = pose.completedCycle - memory.circuit === 1 && !pinned;
    memory.before = known ? memory.working : on;
    memory.working = on;
    memory.circuit = pose.completedCycle;
  }
  if (memory.working && (memory.before || !pose.returning)) return null;
  const { rest } = memory;
  const { wheat } = season;
  const home = pose.returning && memory.before;
  if (!home) sampleFarmHarvest(pose.completedAt + 0.25, pose);
  const { state } = wheat;
  // Ripe and waiting for its first circuit, or not ripe at all, the crop stands.
  const standing = memory.working || (state !== 'stubble' && state !== 'ploughed');
  rest.crop = Number(standing && !home);
  rest.height = standing ? wheatStage(wheat.height, wheat.ears).scale : 1;
  rest.stubble = home || state === 'stubble' ? 1 : state === 'ploughed' ? stubbleLeft(season) : 0;
  rest.cleared = home ? 0 : state === 'stubble' ? ease(wheat.within, 0.2, 0.42) : 1;
  // Carted one by one before the plough comes.
  rest.bales = home || state !== 'stubble' ? 0 : rest.cleared * (1 - ease(wheat.within, 0.8, 0.98));
  return rest;
}
