/**
 * WHAT THE SINK WINDOW LOOKS AT (`finRooms`).
 *
 * The staff room's window over the sink faced fourteen metres of floor and a
 * bare painted wall. On that wall, straight across, now hangs the board where
 * the wash-down hoses and the sweeping things of the hall are kept: three coils
 * on their brackets, a broom, a shovel and a brush on pegs. It is part of the
 * rooms' own dressing, so it is no draw of its own and goes with it.
 */
import * as THREE from 'three';
import { HALL_WALL } from '../infrastructure/hallMasonry';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { bar, bentBar, rolled, type V3 } from './roomCraft';

type Lay = (key: 'satin' | 'oak' | 'metal', geometry: THREE.BufferGeometry, colour: string) => void;

/** The board's middle on the hall's back wall, between the column at x -20 and the low window. */
export const HOSE_BOARD = {
  x: -16.6,
  y: 2.02,
  /** The wall's painted face. */
  z: SITE_LAYOUT.factory.bounds.minZ + HALL_WALL.half,
  width: 3.3,
  height: 1.5,
} as const;

export function drawHoseBoard(lay: Lay) {
  const { x, y, z, width, height } = HOSE_BOARD;
  const at = (u: number, v: number, out: number): V3 => [x + u, y + v, z + out];
  // Boards painted the dado's green, in an oak frame, on two battens.
  const planks = 11;
  for (let i = 0; i < planks; i++) {
    const w = width / planks;
    lay(
      'satin',
      rolled([w - 0.003, height, 0.022], at(-width / 2 + w * (i + 0.5), 0, 0.033), 0.004),
      ['#40604f', '#3c5a4b', '#456655'][(i * 2) % 3]
    );
  }
  for (const v of [-0.5, 0.5])
    lay(
      'oak',
      rolled([width - 0.1, 0.09, 0.02], at(0, v * height * 0.72, 0.012), 0.003),
      '#a37a4c'
    );
  for (const s of [-1, 1]) {
    lay(
      'oak',
      rolled([width + 0.14, 0.08, 0.055], at(0, (s * (height + 0.07)) / 2, 0.03), 0.006),
      '#b98a56'
    );
    lay(
      'oak',
      rolled([0.08, height, 0.055], at((s * (width + 0.07)) / 2, 0, 0.03), 0.006),
      '#b98a56'
    );
  }

  // Three coils, no two wound alike, each with an end hanging down and its brass nozzle.
  const coils = [
    { u: -1.22, colour: '#b23a2c', turns: 5, radius: 0.3 },
    { u: -0.42, colour: '#d8b13a', turns: 4, radius: 0.27 },
    { u: 0.36, colour: '#2f6f86', turns: 5, radius: 0.29 },
  ];
  coils.forEach(({ u, colour, turns, radius }, n) => {
    const centre = 0.12;
    lay(
      'metal',
      bar(at(u, centre + radius - 0.03, 0.04), at(u, centre + radius - 0.03, 0.24), 0.022, 8),
      '#c2c7c9'
    );
    lay('metal', rolled([0.2, 0.05, 0.012], at(u, centre + radius - 0.03, 0.05), 0.004), '#c2c7c9');
    lay(
      'metal',
      bar(at(u, centre + radius - 0.04, 0.235), at(u, centre + radius + 0.05, 0.235), 0.02, 8),
      '#c2c7c9'
    );
    for (let t = 0; t < turns; t++) {
      // The turns hang from the bracket, so each sits a little lower and rounder than the last.
      const r = radius * (1 - 0.055 * ((t * 2 + n) % 3));
      lay(
        'satin',
        new THREE.TorusGeometry(r, 0.021, 6, 22)
          .scale(0.94, 1.07 + 0.03 * ((t + n) % 2), 1)
          .translate(...at(u, centre + radius - 0.03 - r * 1.08, 0.075 + t * 0.036)),
        colour
      );
    }
    const tail = 0.18 + 0.07 * n;
    const end = at(u + radius * 0.72, centre - radius - tail, 0.13);
    lay(
      'satin',
      bentBar(
        [
          at(u + radius * 0.9, centre + 0.05, 0.12),
          at(u + radius * 0.95, centre - radius * 0.7, 0.13),
          end,
        ],
        0.021,
        10,
        6
      ),
      colour
    );
    lay('metal', bar(end, [end[0] - 0.012, end[1] - 0.13, end[2]], 0.026, 8), '#c79d4b');
  });

  // A broom, a shovel and a hand brush, head down on their pegs.
  const peg = (u: number, v: number) =>
    lay('oak', bar(at(u, v, 0.04), at(u, v + 0.02, 0.15), 0.014, 7), '#c99c64');
  const broom = 0.96;
  for (const s of [-1, 1]) peg(broom + s * 0.035, 0.52);
  lay('oak', bar(at(broom, 0.66, 0.1), at(broom, -0.42, 0.1), 0.014, 7), '#cda36c');
  lay('oak', rolled([0.42, 0.06, 0.07], at(broom, -0.45, 0.1), 0.012), '#a8713d');
  lay('satin', rolled([0.4, 0.13, 0.055], at(broom, -0.54, 0.1), 0.01), '#c9ad74');
  const shovel = 1.36;
  peg(shovel, 0.55);
  lay('oak', bar(at(shovel, 0.5, 0.1), at(shovel, -0.2, 0.1), 0.016, 7), '#c79a60');
  lay('oak', bar(at(shovel - 0.07, 0.54, 0.1), at(shovel + 0.07, 0.54, 0.1), 0.016, 7), '#c79a60');
  for (const s of [-1, 1])
    lay('oak', bar(at(shovel + s * 0.06, 0.54, 0.1), at(shovel, 0.42, 0.1), 0.011, 6), '#c79a60');
  lay('metal', rolled([0.27, 0.36, 0.016], at(shovel, -0.36, 0.085), 0.006), '#aeb4b7');
  for (const s of [-1, 1])
    lay(
      'metal',
      rolled([0.016, 0.34, 0.06], at(shovel + s * 0.127, -0.36, 0.11), 0.005),
      '#bcc2c5'
    );
}
