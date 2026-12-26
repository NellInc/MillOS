/**
 * THE PETROL STATION SEEN FROM ABOVE (art report D11).
 *
 * The canopy's top is a flat sheet-metal deck inside a raised kerb, with standing
 * seams, a gutter and two outlets. It lies over the old modelled top, whose few
 * large triangles shared their shading across the corners and read as bent card;
 * the model still gives the good underside, the fascia and the columns. The shop
 * roof gets the same kerb and deck, and what a shop has on its roof: a condenser,
 * two vents and an access hatch.
 *
 * Station-local metres. Everything joins the forecourt's one craft mesh.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { STATION_POSTER_PALETTE } from '../scenery/AuthoredPropTrim';

/** A flat roof: its middle and half size, the old top it covers, its kerb's top, and the
 * bow of its corners: the model's canopy goes round them (`createPosterStationGeometry`). */
export const STATION_ROOFS = {
  canopy: {
    ...{ x: 0, z: 0, halfX: 8.02, halfZ: 6.02, old: 5.2, deck: 5.3, kerb: 5.42, under: 5.08 },
    round: 0.6,
  },
  shop: {
    ...{ x: -12, z: 0, halfX: 4.53, halfZ: 5.53, old: 5.55, deck: 5.65, kerb: 5.78, under: 5.36 },
    round: 0,
  },
} as const;

const KERB = 0.2;
const DECK = ['#a7aaa1', '#abaea5', '#a4a79f', '#a9aca3'];
const SEAM = '#878b83';
const FLASHING = '#8b8f87';
const GUTTER = '#6d716c';
const STEEL = '#a3a9ab';
const DARK = '#33393b';
const CASE = '#cfd0c8';

type Roof = (typeof STATION_ROOFS)[keyof typeof STATION_ROOFS];

/** A rectangle with bowed corners, as the canopy's own outline is drawn. */
function bowed<T extends THREE.Path>(path: T, x: number, z: number, r: number): T {
  path.moveTo(-x + r, -z);
  for (const [cx, cz, tx, tz] of [
    [x, -z, 0, 1],
    [x, z, -1, 0],
    [-x, z, 0, -1],
    [-x, -z, 1, 0],
  ]) {
    path.lineTo(cx - Math.abs(tz) * Math.sign(cx) * r, cz - Math.abs(tx) * Math.sign(cz) * r);
    path.quadraticCurveTo(cx, cz, cx + tx * r, cz + tz * r);
  }
  return path;
}

/** A band of one height right round, `wide` across, its outer face `out` beyond the roof's. */
function band(roof: Roof, out: number, wide: number, tall: number) {
  const [x, z, r] = [roof.halfX + out, roof.halfZ + out, roof.round + out];
  const ring = bowed(new THREE.Shape(), x, z, r);
  ring.holes.push(bowed(new THREE.Path(), x - wide, z - wide, r - wide));
  return new THREE.ExtrudeGeometry(ring, { depth: tall, bevelEnabled: false, curveSegments: 4 })
    .rotateX(-Math.PI / 2)
    .translate(roof.x, 0, roof.z);
}

function flatRoof(g: PlotGeometry, roof: Roof, bays: number, outlets: readonly number[]) {
  const { x, z, halfX, halfZ, deck, kerb, under, round } = roof;
  const { terracotta, cream } = STATION_POSTER_PALETTE;
  // The kerb goes down over the old rounded edge; its coping overhangs a little.
  const tall = kerb - under;
  if (round) {
    g.add(band(roof, 0, KERB, tall).translate(0, under, 0), terracotta);
    g.add(band(roof, 0.03, KERB + 0.06, 0.045).translate(0, kerb - 0.0225, 0), cream);
  }
  for (const s of round ? [] : [-1, 1]) {
    g.box([halfX * 2, tall, KERB], [x, under + tall / 2, z + s * (halfZ - KERB / 2)], terracotta);
    g.box(
      [KERB, tall, (halfZ - KERB) * 2],
      [x + s * (halfX - KERB / 2), under + tall / 2, z],
      terracotta
    );
    g.box([halfX * 2 + 0.06, 0.045, KERB + 0.06], [x, kerb, z + s * (halfZ - KERB / 2)], cream);
    g.box(
      [KERB + 0.06, 0.045, (halfZ - KERB) * 2 - 0.06],
      [x + s * (halfX - KERB / 2), kerb, z],
      cream
    );
  }
  // Sheets side by side, each a hair different, with a standing seam at every joint.
  const inX = halfX - KERB;
  const inZ = halfZ - KERB;
  const gutter = 0.3;
  const long = inZ * 2 - gutter;
  const wide = (inX * 2) / bays;
  for (let i = 0; i < bays; i++) {
    const at = x - inX + (i + 0.5) * wide;
    const sheet = new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2);
    g.add(sheet.translate(at, deck, z - gutter / 2), DECK[(i * 3) % 4]);
    if (!i) continue;
    // A flat strip: a standing rib shadowed itself in patches, a broken line from afar.
    const seam = new THREE.PlaneGeometry(0.06, long).rotateX(-Math.PI / 2);
    g.add(seam.translate(at - wide / 2, deck + 0.012, z - gutter / 2), SEAM);
  }
  // Lead dressed out from the kerb on the other three sides, where its shadow falls.
  const lap = 0.22;
  const strips: [number, number, number, number][] = [
    [inX * 2, lap, x, z - inZ + lap / 2],
    [lap, long - lap, x - inX + lap / 2, z - (gutter - lap) / 2],
    [lap, long - lap, x + inX - lap / 2, z - (gutter - lap) / 2],
  ];
  for (const [w, d, sx, sz] of strips)
    g.add(
      new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(sx, deck + 0.006, sz),
      FLASHING
    );
  // The gutter along the low side, with a leaf guard over each outlet.
  const gutterZ = z + inZ - gutter / 2;
  g.add(
    new THREE.PlaneGeometry(inX * 2, gutter)
      .rotateX(-Math.PI / 2)
      .translate(x, deck - 0.012, gutterZ),
    GUTTER
  );
  for (const dx of outlets) {
    g.add(
      new THREE.CylinderGeometry(0.125, 0.14, 0.02, 14).translate(x + dx, deck, gutterZ),
      STEEL
    );
    g.add(
      new THREE.SphereGeometry(0.09, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 1.25, 1)
        .translate(x + dx, deck + 0.008, gutterZ),
      DARK
    );
  }
}

function condenser(g: PlotGeometry, x: number, y: number, z: number) {
  // On two rails, blowing straight up; its pipes run in a tray to the kerb.
  const top = y + 0.96;
  for (const dz of [-0.32, 0.32]) g.box([1.16, 0.1, 0.09], [x, y + 0.05, z + dz], DARK);
  g.add(new RoundedBoxGeometry(1, 0.86, 0.98, 1, 0.03).translate(x, y + 0.53, z), CASE);
  for (const s of [-1, 1])
    for (let i = 0; i < 8; i++) {
      g.box([0.82, 0.024, 0.014], [x, y + 0.24 + i * 0.075, z + s * 0.492], GUTTER);
      g.box([0.014, 0.024, 0.8], [x + s * 0.502, y + 0.24 + i * 0.075, z], GUTTER);
    }
  // The fan: a dark well inside a collar, four blades, and a guard of rings and spokes.
  g.add(
    new THREE.CylinderGeometry(0.42, 0.45, 0.07, 26, 1, true).translate(x, top + 0.03, z),
    CASE
  );
  g.add(
    new THREE.CircleGeometry(0.42, 26).rotateX(-Math.PI / 2).translate(x, top + 0.004, z),
    DARK
  );
  for (let i = 0; i < 4; i++)
    g.add(
      new THREE.BoxGeometry(0.32, 0.012, 0.17)
        .rotateX(0.35)
        .translate(0.2, 0, 0)
        .rotateY((i * Math.PI) / 2 + 0.3)
        .translate(x, top + 0.03, z),
      GUTTER
    );
  for (const r of [0.425, 0.3, 0.17])
    g.add(
      new THREE.TorusGeometry(r, 0.011, 3, 20).rotateX(Math.PI / 2).translate(x, top + 0.068, z),
      STEEL
    );
  for (let i = 0; i < 4; i++)
    g.add(
      new THREE.BoxGeometry(0.85, 0.012, 0.014)
        .rotateY((i * Math.PI) / 4)
        .translate(x, top + 0.07, z),
      STEEL
    );
  for (const dz of [-0.12, 0.02]) {
    g.beam([x - 0.5, y + 0.26, z + dz], [x - 0.74, y + 0.07, z + dz], 0.045, DARK);
    g.beam([x - 0.74, y + 0.07, z + dz], [x - 0.74, y + 0.07, z - 2.6], 0.045, DARK);
  }
}

function vent(g: PlotGeometry, x: number, y: number, z: number, tall: number, r: number) {
  g.box([r * 3.4, 0.06, r * 3.4], [x, y + 0.03, z], GUTTER);
  g.add(new THREE.CylinderGeometry(r, r * 1.08, tall, 14).translate(x, y + tall / 2, z), STEEL);
  // A cowl over a gap, so that rain stays out and air goes round.
  g.add(
    new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.1, 12).translate(x, y + tall + 0.05, z),
    DARK
  );
  g.add(
    new THREE.CylinderGeometry(r * 0.5, r * 1.75, 0.13, 16).translate(x, y + tall + 0.155, z),
    STEEL
  );
}

function hatch(g: PlotGeometry, x: number, y: number, z: number) {
  g.box([1.02, 0.24, 1.02], [x, y + 0.12, z], STEEL);
  g.add(new RoundedBoxGeometry(1.14, 0.09, 1.14, 1, 0.03).translate(x, y + 0.28, z), CASE);
  g.box([0.72, 0.016, 0.72], [x, y + 0.328, z], DECK[1]);
  for (const dz of [-0.34, 0.34]) g.box([0.1, 0.06, 0.12], [x - 0.56, y + 0.27, z + dz], DARK);
  g.box([0.05, 0.05, 0.24], [x + 0.6, y + 0.27, z], DARK);
}

/** Adds both roofs to the forecourt's craft. */
export function addStationRoofs(g: PlotGeometry): void {
  const { canopy, shop } = STATION_ROOFS;
  flatRoof(g, canopy, 8, [-4.6, 4.6]);
  // The lamps' feed comes up in a box and runs along a seam to the shop.
  g.box([0.34, 0.2, 0.28], [canopy.x + 3.3, canopy.deck + 0.1, -2.4], CASE);
  g.beam(
    [canopy.x + 3.1, canopy.deck + 0.06, -2.4],
    [canopy.x - canopy.halfX + KERB, canopy.deck + 0.06, -2.4],
    0.06,
    STEEL
  );
  flatRoof(g, shop, 5, [-2.6]);
  const y = shop.deck;
  condenser(g, shop.x + 1.35, y, shop.z + 2.35);
  vent(g, shop.x - 2.3, y, shop.z + 1.1, 0.62, 0.15);
  vent(g, shop.x - 2.95, y, shop.z - 0.3, 0.42, 0.1);
  hatch(g, shop.x - 1.7, y, shop.z - 3.35);
}
