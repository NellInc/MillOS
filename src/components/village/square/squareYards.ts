import * as THREE from 'three';
import { BRICK } from './houseMesh';
import type { Finishes } from './squareJoinery';
import { WEST_PARTY_WALL, YARD_STANDS, YARD_WALL, type Yard } from './squareWallsPlan';
import { cask } from './squareCask';
import { crate, facing, leanTo, logs, run, sack, washing, yardGate } from './yardKit';

const ZINC = '#a7aeac';

/** A store against a yard wall. Its door is on `face`. */
function store(s: Finishes, id: string, face: 'south' | 'north', brick: string, paint: string) {
  const b = YARD_STANDS.find((box) => box.id === id)!;
  const south = face === 'south';
  const place = facing(south ? Math.PI : 0, (b.minX + b.maxX) / 2, south ? b.minZ : b.maxZ);
  s.within(place, () =>
    leanTo(s, {
      width: b.maxX - b.minX,
      depth: b.maxZ - b.minZ,
      low: 1.72,
      high: 2.16,
      door: [0, 0.72, 1.56],
      brick,
      paint,
    })
  );
}

/** What each trade keeps out at the back. */
export function yardContents(s: Finishes) {
  const m = s.trim;
  // The butcher: a cold store, scrubbed trays drying, a cask for the rain.
  store(s, 'butcher-store', 'south', BRICK.red, '#3f5f4c');
  cask(m, 22.86, -10.7, 0.9);
  for (let k = 0; k < 3; k++) crate(m, 23.45, 0.012 + k * 0.27, -12.2, 0.62, 0.26, 0.42, k);
  crate(m, 24.15, 0.012, -12.22, 0.6, 0.26, 0.42, 1);
  // The baker: wood for the oven, flour just delivered, and trays on their edge.
  logs(m, 23.2, 24.7, 5.98, 7, 1);
  for (const [x, z, t] of [
    [22.9, 7.36, 0.2],
    [23.32, 7.4, 1.4],
    [23.12, 7.02, 0.8],
  ])
    sack(m, x, z, t);
  for (let k = 0; k < 3; k++) crate(m, 24.6, 0.012 + k * 0.17, 7.3, 0.66, 0.15, 0.42, k + 1);
  // The ironmonger: a store, zinc baths nested against the wall, a ladder and poles.
  store(s, 'ironmonger-store', 'north', BRICK.plum, '#6b5a34');
  for (let k = 0; k < 3; k++)
    m.add(
      new THREE.CylinderGeometry(0.4 - k * 0.04, 0.3 - k * 0.04, 0.3, 14, 1, true)
        .scale(1.35, 1, 1)
        .rotateX(-1.3)
        .translate(-23.75, 0.42 - k * 0.03, -4.2 + k * 0.1),
      ZINC
    );
  for (const x of [-25.5, -25.14]) m.bar([x, 0, -1.72], [x, 2.35, -1.24], 0.055, '#a87f54');
  for (let k = 0; k < 7; k++) {
    const t = (k + 0.7) / 7.6;
    m.bar(
      [-25.5, 2.35 * t, -1.72 + 0.48 * t],
      [-25.14, 2.35 * t, -1.72 + 0.48 * t],
      0.035,
      '#a87f54'
    );
  }
  for (let k = 0; k < 2; k++) crate(m, -24.3 + k * 0.72, 0.012, -1.5, 0.6, 0.3, 0.4, k);
  // The tea rooms: a coal bunker, and the day's cloths on the line.
  const coal = YARD_STANDS.find((b) => b.id === 'tearooms-coal')!;
  m.block(coal.minX, coal.maxX, 0, 0.72, coal.minZ + 0.1, coal.maxZ, '#5d4632', 'b');
  m.quad(
    [coal.minX - 0.04, 0.7, coal.maxZ + 0.05],
    [coal.maxX + 0.04, 0.7, coal.maxZ + 0.05],
    [coal.maxX + 0.04, 0.95, coal.minZ + 0.1],
    [coal.minX - 0.04, 0.95, coal.minZ + 0.1],
    '#46525d'
  );
  for (const z of [WEST_PARTY_WALL + 0.12, 2.62])
    m.block(-24.96, -24.88, 0, 2.3, z - 0.04, z + 0.04, '#7d5a3a', 'b');
  washing(
    m,
    [-24.92, 2.22, WEST_PARTY_WALL + 0.14],
    [-24.92, 2.22, 2.6],
    ['#f0ebe0', '#d9939a', '#f0ebe0', '#8fb0b0', '#f0ebe0']
  );
  cask(m, -23.14, 2.34, 0.8);
}

export const YARD_LOOK = {
  butcher: { height: 1.72, brick: BRICK.red, gate: '#3f5f4c' },
  baker: { height: 1.66, brick: BRICK.garden, gate: '#6f4a50' },
  west: { height: 1.7, brick: BRICK.plum, gate: '#3f6468' },
} as const;

/** The walls of one yard, its gate, and a paved floor. */
export function yard(s: Finishes, y: Yard) {
  const { height, brick, gate: paint } = YARD_LOOK[y.id];
  const T = YARD_WALL;
  const far = y.house === 'west' ? y.maxX : y.minX;
  const out = y.house === 'west' ? 1 : -1;
  const [x0, x1] = y.house === 'west' ? [y.minX, far + T] : [far - T, y.maxX];
  const o = { brick, flat: true };
  const house = y.house === 'west' ? 'l' : 'r';
  for (const z of [y.minZ, y.maxZ])
    run(s, 'x', z, x0, x1, height, T, { ...o, seed: z, hidden: house });
  run(s, 'z', far, y.minZ + T, y.gate[0], height, T, { ...o, seed: 3, hidden: 'k' });
  run(s, 'z', far, y.gate[1], y.maxZ - T, height, T, { ...o, seed: 4, hidden: 'f' });
  // A lintel board across the gate, and the gate under it.
  const w = y.gate[1] - y.gate[0];
  s.within(facing((out * Math.PI) / 2, far, (y.gate[0] + y.gate[1]) / 2), () =>
    yardGate(s, w, height - 0.08, paint)
  );
  // The floor: blue paviours, a hand's breadth inside the walls.
  s.trim.block(y.minX, y.maxX, -0.02, 0.012, y.minZ + T, y.maxZ - T, '#77736b', 'blrkf');
}
