/**
 * One switch per entry of the art report (`_audit/art-opportunities-2026-12-23`).
 *
 * New work goes in switched off, so the game stays as it was until somebody has
 * seen the change in pictures. An entry that has been seen and accepted joins
 * `SHIPPED`; its old version is then taken out of the code.
 *
 * A page can ask for work that is not on yet: `?terms=A1,F4`, `?terms=all`,
 * `?terms=all,-A1` (all but one) or `?terms=none`. Nothing stores the choice.
 *
 * Each switch is a visual term named `art<entry>` (`artA1`), so a strength in a
 * shader, a component and `__MILLOS_RUNTIME__.setVisualTerm('artA1', 0)` share
 * one value. Layout that is read once, when a module loads, uses `artOn` and
 * follows the page's address; it does not follow a later `setVisualTerm`.
 *
 * Components use `useArtSwitch` from `./useArtSwitch`.
 */
import { visualTerm, type VisualTerm } from './visualTerms';

/** Entries in each group of the report: A1 to A25, B1 to B25 and so on. */
const GROUPS = { A: 25, B: 25, C: 16, D: 20, E: 18, F: 13, G: 10, H: 3 } as const;

/**
 * Entries built in two places, whose halves are seen and accepted separately, and
 * the finishing rounds (fin) and the last one (end): faults put right place by place.
 */
const HALVES = [
  'A2gables',
  'A14flats',
  'A15dock',
  'B6people',
  'B6lights',
  'E8wagon',
  'E8boat',
  'F1view',
  'finPaving',
  'finBrick',
  'finYard',
  'finFloor',
  'finMills',
  'finRooms',
  'finShops',
  'finStreets',
  'finPub',
  'finStation',
  'finForecourt',
  'finHills',
  'finSky',
  'finFields',
  'finWater',
  'endHall',
  'endPeople',
  'endYard',
  'endCars',
  'endSquare',
  'endFarm',
  'endWater',
  'endView',
  'endGround',
  'endStreet',
  'endHills',
  'endLife',
  'endFloor',
  'endStation',
  'endTown',
  'endNight',
  'endShadow',
] as const;

export type ArtEntry = `${keyof typeof GROUPS}${number}` | (typeof HALVES)[number];

export const ART_ENTRIES: ReadonlySet<string> = new Set<string>([
  ...Object.entries(GROUPS).flatMap(([group, count]) =>
    Array.from({ length: count }, (_, i) => `${group}${i + 1}`)
  ),
  ...HALVES,
]);

/** Seen, accepted, and on for everybody. */
const SHIPPED: readonly ArtEntry[] = [
  'F4',
  'A14',
  'A2gables',
  'A6',
  'B15',
  'A21',
  'C2',
  'D7',
  'A4',
  'E1',
  'B14',
  'A15dock',
  'B11',
  'A3',
  'A10',
  'A11',
  'A12',
  'D10',
  'F6',
  'D20',
  'D13',
  'D16',
  'B5',
  'D1',
  'D3',
  'F3',
  'F8',
  'A20',
  'E2',
  'A5',
  'E8',
  'E7',
  'B3',
  'H3',
  'A13',
  'B2',
  'A24',
  'E4',
  'A9',
  'D15',
  'E8wagon',
  'B18',
  'B19',
  'G3',
  'D8',
  'D17',
  'E3',
  'C8',
  'A25',
  'G8',
  'A1',
  'A2',
  'A19',
  'A22',
  'E6',
  'E15',
  'A14flats',
  'A8',
  'F2',
  'D5',
  'B9',
  'F9',
  'A18',
  'B20',
  'H1',
  'A17',
  'E5',
  'B10',
  'E11',
  'B1',
  'B16',
  'G1',
  'E10',
  'E9',
  'D19',
  'C1',
  'B22',
  'B4',
  'C6',
  'F1',
  'B23',
  'G2',
  'A7',
  'E13',
  'E14',
  'C10',
  'B8',
  'D2',
  'E12',
  'D6',
  'C15',
  'finBrick',
  'finStation',
  'C16',
  'finFloor',
  'finHills',
  'finStreets',
  'finForecourt',
  'B21',
  'C9',
  'E8boat',
  'G4',
  'E18',
  'finSky',
  'D4',
  'A23',
  'F7',
  'F10',
  'G5',
  'finPaving',
  'C3',
  'B6people',
  'finMills',
  'C5',
  'C7',
  'A16',
  'C4',
  'D14',
  'D18',
  'G7',
  'A15',
  'D11',
  'F11',
  'G10',
  'finRooms',
  'finPub',
  'finWater',
  'finYard',
  'B24',
  'B25',
  'G6',
  'H2',
  'C13',
  'finShops',
  'finFields',
  'F1view',
  'F5',
  'F12',
  'B12',
  'B6lights',
  'D9',
  'E16',
  'F13',
  'G9',
  'C12',
  'B7',
  'B17',
  'C11',
  'D12',
  'C14',
  'B13',
  'endLife',
  'endHall',
  'endView',
  'endShadow',
  'endHills',
  'endStation',
  'endTown',
  'endFloor',
  'endCars',
  'endStreet',
  'endYard',
  'endFarm',
  'endGround',
  'endSquare',
  'endWater',
  'endPeople',
  'endNight',
  'E17',
];

/** The entries that are on for a page with this address, and any it names that do not exist. */
export function artTermsFrom(
  search: string,
  shipped: readonly string[] = SHIPPED
): { on: Set<string>; unknown: string[] } {
  const on = new Set(shipped);
  const unknown: string[] = [];
  const asked = (new URLSearchParams(search).get('terms') ?? '')
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);
  for (const word of asked) {
    const off = word.startsWith('-');
    const entry = word.slice(off ? 1 : 0).replace(/^art/, '');
    if (word === 'all') ART_ENTRIES.forEach((name) => on.add(name));
    else if (word === 'none') on.clear();
    else if (!ART_ENTRIES.has(entry)) unknown.push(word);
    else if (off) on.delete(entry);
    else on.add(entry);
  }
  return { on, unknown };
}

const { on: startsOn, unknown } = artTermsFrom(
  typeof window === 'undefined' ? '' : window.location.search
);
for (const entry of ART_ENTRIES) visualTerm(`art${entry}`).value = startsOn.has(entry) ? 1 : 0;
if (unknown.length) console.error(`No such art entry in "terms": ${unknown.join(', ')}`);

/** The switch's shared strength, for a uniform or a frame loop. */
export function artTerm(entry: ArtEntry): VisualTerm {
  if (!ART_ENTRIES.has(entry)) throw new Error(`No such art entry: ${entry}`);
  return visualTerm(`art${entry}`);
}

/** Whether the entry is on now, for layout and for code outside React. */
export function artOn(entry: ArtEntry): boolean {
  return artTerm(entry).value > 0;
}

/**
 * Declares an entry's strength in a shader as the constant it is for this page,
 * in place of `uniform float`. The compiler then drops the side that is never
 * drawn: with both sides in, the shared surface shader took a Tesla T4 9 s to
 * compile, with one side 4 s. A later `setVisualTerm` no longer reaches it.
 */
export function artConst(name: string, entry: ArtEntry): string {
  return `const float ${name} = ${artOn(entry) ? '1.0' : '0.0'};`;
}
