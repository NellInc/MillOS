/** What stands on each of the mill's boards (art entry D14). Painted words: never translated. */
import { MILL_LIVERY } from '../../constants/millLivery';
import { DOCK_FACADE_BOARD } from './dockApronLayout';
import type { SignSpec } from './millSigns';

const { gold } = MILL_LIVERY;

const dockBoard = (title: string, under: string, twoSided: boolean): SignSpec => ({
  twoSided,
  width: DOCK_FACADE_BOARD.width,
  height: DOCK_FACADE_BOARD.top - DOCK_FACADE_BOARD.bottom,
  depth: 0.14,
  lines: [
    { text: title, height: 0.74, y: 0.27 },
    { text: under, height: 0.34, y: -0.53, colour: gold, spacing: 130 },
  ],
});
const dockSign = (title: string, under: string) => ({
  yard: dockBoard(title, under, false),
  /** Lettered for the hall as well, where the dock has no wall behind it. */
  both: dockBoard(title, under, true),
});
/** The one board over each dock that says what the dock is for. */
export const DOCK_SIGN = {
  shipping: dockSign('SHIPPING', 'DOCK 1 · OUTBOUND'),
  receiving: dockSign('RECEIVING', 'DOCK 2 · INBOUND'),
} as const;

/** The gate board is taller than the old one it covers, so its lamp hood goes up by as much. */
export const GATE_SIGN_RAISE = 0.4;
/** On the roof of both gate huts, high enough to read over the roof's edge from the road. */
export const GATE_SIGN: SignSpec = {
  width: 4.05,
  height: 1.12,
  depth: 0.29,
  twoSided: true,
  lines: [{ text: 'GATEHOUSE', height: 0.38, y: 0.09, spacing: 100 }],
};

/** Over the tyre check in the back yard (D18), read from both ends. */
export const TYRE_SIGN: SignSpec = {
  width: 1.5,
  height: 0.72,
  depth: 0.06,
  twoSided: true,
  lift: 0.013,
  lines: [
    { text: 'TYRE CHECK', height: 0.135, y: 0.11, spacing: 60, weight: 30 },
    { text: 'BEFORE THE GATE', height: 0.075, y: -0.16, colour: gold, spacing: 110, weight: 30 },
  ],
};
/** On the diesel shelter's roof, over the old black board (D18). */
export const DIESEL_SIGN: SignSpec = {
  width: 3.3,
  height: 1.52,
  depth: 0.3,
  twoSided: true,
  lines: [
    { text: 'DIESEL', height: 0.5, y: 0.2, spacing: 120 },
    { text: 'MILL LORRIES ONLY', height: 0.17, y: -0.4, colour: gold, spacing: 110, weight: 30 },
  ],
};

/** Over the garage's canopy, on the old yellow board. */
export const GARAGE_SIGN: SignSpec = {
  width: 5.2,
  height: 0.84,
  depth: 0.16,
  lines: [{ text: 'MAINTENANCE', height: 0.34, y: 0, spacing: 90 }],
  badges: { radius: 0.23, x: 2.2 },
};
/** On the telemetry hut, over the old blue board. */
export const HUB_SIGN: SignSpec = {
  width: 4.86,
  height: 0.72,
  depth: 0.17,
  lines: [{ text: 'FLEET TELEMETRY', height: 0.28, y: 0, spacing: 110 }],
};
/** At the trailer drop yard's corner: thick enough to hold its pole, which ran across the old words. */
export const DROP_YARD_SIGN: SignSpec = {
  width: 2.5,
  height: 0.74,
  depth: 0.24,
  twoSided: true,
  lines: [{ text: 'DROP YARD', height: 0.26, y: 0, spacing: 90 }],
};
