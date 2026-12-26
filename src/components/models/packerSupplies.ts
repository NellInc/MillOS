/**
 * WHAT THE PACKERS USE UP (art entry D6): bales of flat paper sacks, strapped,
 * with rolls of stretch film standing on them. It fills the same block as the
 * plain brown one it replaces (0.86 x 0.86 x 0.76 m on the pallet's deck), so
 * every height and clearance measured for that load still holds.
 *
 * Origin on the pallet's deck, middle. One shape, its colours in the vertices.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

export const PACKER_SUPPLIES = { width: 0.86, height: 0.86, depth: 0.76, bales: 3 } as const;

let made: THREE.BufferGeometry | undefined;
export function packerSuppliesGeometry(): THREE.BufferGeometry {
  if (made) return made;
  const g = new PlotGeometry();
  const { width, depth, height, bales } = PACKER_SUPPLIES;
  const kraft = ['#c6ad86', '#d2ba93', '#bba27b', '#cdb58f'];
  const baleHeight = 0.196;
  const w = width / 2 - 0.012;
  // A sheet of card under the bales.
  g.box([width - 0.02, 0.008, depth - 0.02], [0, 0.004, 0], '#a68a62');
  for (let row = 0; row < bales; row += 1)
    for (const side of [-1, 1]) {
      const y0 = 0.01 + row * (baleHeight + 0.006);
      const x = side * (width / 4) + (scatter(row * 2 + side) - 0.5) * 0.012;
      const z = (scatter(row * 5 + side + 9) - 0.5) * 0.02;
      // Twelve bundles of flat sacks to a bale, no two quite in line: the edges
      // of folded paper are what tells it from a box.
      const layers = 12;
      for (let i = 0; i < layers; i += 1) {
        const n = row * 31 + i * 7 + (side > 0 ? 100 : 0);
        const slip = (scatter(n) - 0.5) * 0.016;
        const h = baleHeight / layers;
        const top = i === layers - 1;
        g.box(
          [w - 0.006 - 0.008 * scatter(n + 3), h - 0.0028, depth - 0.036 - 0.014 * scatter(n + 5)],
          [x + slip, y0 + (i + 0.5) * h, z + slip * 0.7],
          top ? '#d8c29d' : kraft[(i + row) % kraft.length]
        );
      }
      // Two straps round each bale, blue as the mill's ties.
      for (const at of [-0.2, 0.2]) {
        g.box([w + 0.006, 0.004, 0.03], [x, y0 + baleHeight - 0.0005, z + at], '#2f5f86');
        for (const s of [-1, 1])
          g.box(
            [0.004, baleHeight, 0.03],
            [x + s * (w / 2 + 0.003), y0 + baleHeight / 2, z + at],
            '#2f5f86'
          );
      }
      // The mill's mark, printed on the outermost sack of each bale's face.
      g.box([0.004, 0.09, 0.17], [x + side * (w / 2 + 0.001), y0 + 0.1, z], '#24706b');
      // On the ends the printed sacks show as a band.
      for (const s of [-1, 1])
        g.box([w * 0.5, 0.05, 0.004], [x, y0 + 0.1, z + s * (depth / 2 - 0.0135)], '#24706b');
    }
  // Six rolls of film, on end: a pale drum of film on a card core.
  const y0 = 0.01 + bales * (baleHeight + 0.006) + 0.004;
  const tall = height - y0 - 0.004;
  g.box([width - 0.05, 0.006, depth - 0.05], [0, y0 - 0.002, 0], '#a68a62');
  for (let i = 0; i < 6; i += 1) {
    const x = ((i % 3) - 1) * 0.268;
    const z = i < 3 ? -0.17 : 0.17;
    const film = i % 4 === 1 ? '#a9c4cb' : '#c7d6d8';
    g.add(
      new THREE.CylinderGeometry(0.122, 0.122, tall - 0.05, 20, 1).translate(x, y0 + tall / 2, z),
      film
    );
    g.add(
      new THREE.CylinderGeometry(0.112, 0.112, tall - 0.044, 20, 1).translate(x, y0 + tall / 2, z),
      '#dbe5e5'
    );
    g.add(
      new THREE.CylinderGeometry(0.045, 0.045, tall, 12, 1).translate(x, y0 + tall / 2, z),
      '#a07c4e'
    );
    g.add(
      new THREE.CylinderGeometry(0.034, 0.034, 0.004, 12, 1).translate(x, y0 + tall + 0.0005, z),
      '#2a221a'
    );
  }
  made = g.finish();
  made.name = 'packer-supplies';
  return made;
}

function scatter(n: number): number {
  let h = Math.imul(n ^ 0x71c9b, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x9e3779b1);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
}
