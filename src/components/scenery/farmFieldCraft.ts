/**
 * What closes the farm's fields (finFields): post and rail, and field gates. Farm-local
 * metres, for the farm's own joinery mesh, so none of it is a draw of its own. The lines
 * are `constants/farmFields.ts`'s.
 */
import * as THREE from 'three';
import { FIELD_GATES, PASTURE_RAILS, TRACK_RAILS } from '../../constants/farmFields';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { hash } from '../../utils/textureGenerator';

const OAK = '#8a765c',
  OAK_DARK = '#6e5d48',
  IRON = '#30343a';
/** The farm is turned half round, so a world bearing is its own opposite here. */
const local = ([x, z]: readonly [number, number]) => {
  const [fx, , fz] = SITE_LAYOUT.landmarks.farm.position;
  return [fx - x, fz - z] as const;
};

/** A cleft post, cut off at a slant to shed the rain, never quite upright. */
function post(b: PlotGeometry, x: number, z: number, height: number, thick: number, seed: number) {
  const g = new THREE.CylinderGeometry(thick * 0.62, thick * 0.72, height, 6, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) > 0) p.setY(i, p.getY(i) + p.getX(i) * (seed > 0.5 ? 0.6 : -0.6));
  g.computeVertexNormals();
  g.translate(0, height / 2 - 0.05, 0)
    .rotateZ((seed - 0.5) * 0.09)
    .rotateY(seed * 6)
    .translate(x, 0, z);
  b.add(g, seed > 0.6 ? OAK : OAK_DARK);
}

function rails(b: PlotGeometry, y: number, from: readonly number[], to: readonly number[]) {
  const [ax, az] = from,
    [bx, bz] = to;
  const length = Math.hypot(bx - ax, bz - az),
    bays = Math.max(1, Math.round(length / 2.4));
  const at = (t: number) => [ax + (bx - ax) * t, az + (bz - az) * t] as const;
  for (let i = 0; i <= bays; i++) {
    const [x, z] = at(i / bays);
    const seed = hash(Math.round(x * 10), Math.round(z * 10));
    post(b, x, z, 1.18 + 0.12 * seed, 0.13, seed);
    if (i === bays) break;
    const [nx, nz] = at((i + 1) / bays);
    // Cleft rails sag and ride up a hand's breadth from bay to bay.
    [0.42, 0.72, 1.02].forEach((h, r) => {
      const lift = (hash(i * 7 + r, seed * 90) - 0.5) * 0.09,
        fall = (hash(i * 11 + r, seed * 70) - 0.5) * 0.09;
      b.beam([x, y + h + lift, z], [nx, y + h + fall, nz], 0.075, (i + r) % 3 ? OAK : OAK_DARK);
    });
  }
}

/** Five bars, a brace and two uprights, hung on a stout post and off its latch. */
function gate(b: PlotGeometry, y: number, field: (typeof FIELD_GATES)[number]) {
  const [hx, hz] = local(field.hinge),
    [lx, lz] = local(field.latch);
  post(b, hx, hz, 1.42, 0.2, 0.7);
  post(b, lx, lz, 1.32, 0.17, 0.3);
  const start = b.parts.length;
  const { length } = field;
  for (const h of [0.24, 0.43, 0.63, 0.86, 1.13])
    b.box([length - 0.16, 0.085, 0.032], [length / 2 + 0.06, h, 0], OAK);
  for (const x of [0.16, length - 0.05]) b.box([0.085, 1.04, 0.065], [x, 0.68, 0], OAK);
  b.beam([0.2, 0.26, 0.02], [length * 0.55, 1.12, 0.02], 0.055, OAK);
  for (const h of [0.4, 1.0]) b.box([0.34, 0.05, 0.075], [0.2, h, 0], IRON);
  b.parts.slice(start).forEach((g) => g.rotateY(field.yaw + Math.PI).translate(hx, y, hz));
}

export function addFieldRails(b: PlotGeometry, y: number) {
  for (const { start, end } of [...TRACK_RAILS, ...PASTURE_RAILS])
    rails(b, y, local(start), local(end));
  for (const each of FIELD_GATES) gate(b, y, each);
}
