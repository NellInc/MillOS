import * as THREE from 'three';
import type { WorkerBodyType } from './workerTypes';
import {
  armAxis,
  createSheet,
  createTailor,
  TRUNK_Z,
  type P3,
  type Spot,
  type Weights,
} from './workerCut';

/**
 * A baker's apron in one piece (art entry C7): a bib on a neck strap and a skirt that
 * wraps to the sides and hangs over both legs, tied behind. The old one
 * (`createWorkerApronGeometry`) was slit up the middle, one flap to each leg.
 *
 * Working if no trousers show in front of the wearer, standing or on the stride, and
 * bib, skirt and pocket stay one sheet.
 */
const CUT = {
  masculine: { top: 1.4, waist: 1.075, hem: 0.6 },
  feminine: { top: 1.42, waist: 1.13, hem: 0.63 },
} as const;
const COLUMNS = 28,
  BIB = 9,
  SKIRT = 16;

const step = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const rad = THREE.MathUtils.degToRad;

export function createOnePieceApron(
  source: THREE.SkinnedMesh,
  body: WorkerBodyType
): THREE.BufferGeometry | null {
  const tailor = createTailor(source, body);
  if (!tailor) return null;
  const { cut, cast } = tailor;
  const { top, waist, hem } = CUT[body];
  const chest = tailor.walls.filter(
    ({ p }) => p.some((v) => v.y > waist - 0.05) && p.every((v) => Math.abs(v.x) < 0.24)
  );
  const linen = new THREE.Color('#ded6bc'),
    fold = new THREE.Color('#cfc5a8'),
    tape = new THREE.Color('#46635f'),
    lining = new THREE.Color('#eee3c9');

  const count = BIB + SKIRT;
  const height = (r: number) =>
    r < BIB ? mix(top, waist, r / BIB) : mix(waist, hem, (r - BIB) / (SKIRT - 1));
  /** How far round each side it goes, degrees: narrow on the breast, to the hips below. */
  const round = (y: number) =>
    y > waist
      ? mix(52, 41, step(y - waist, 0, top - waist))
      : mix(52, 109, Math.sqrt(THREE.MathUtils.clamp((waist - y) / 0.085, 0, 1)));
  const radii: number[][] = [];
  const angle = (r: number, c: number) => rad(round(height(r)) * ((c / COLUMNS) * 2 - 1));
  for (let r = 0; r < count; r++) {
    const y = height(r);
    const around = tailor.hull(y, r < BIB ? 0.05 : 0.035);
    const fall = r ? height(r - 1) - y : 0;
    radii.push(
      Array.from({ length: COLUMNS + 1 }, (_, c) => {
        const a = angle(r, c);
        const clear =
          0.009 +
          0.02 * step(cut.hip + 0.03 - y, 0, 0.3) +
          0.012 * step(Math.abs(Math.sin(a)), 0.45, 0.85) * step(cut.hip - y, 0, 0.14);
        // It hangs from the waist: no drawing in, and a little fuller towards the hem.
        const from = r > BIB ? radii[r - 1][c] + 0.05 * fall : 0;
        return Math.max(around(a) + clear, from);
      })
    );
  }
  for (let pass = 0; pass < 2; pass++)
    for (let r = 1; r < count; r++) {
      const line = [...radii[r]];
      for (let c = 1; c < COLUMNS; c++)
        radii[r][c] = Math.max(line[c] - 0.002, (line[c - 1] + 2 * line[c] + line[c + 1]) / 4);
    }
  const rows = Array.from({ length: count }, (_, r) =>
    Array.from({ length: COLUMNS + 1 }, (_, c): Spot => {
      const a = angle(r, c),
        u = Math.abs((c / COLUMNS) * 2 - 1);
      // The bib's top dips a little and the hem's corners are rounded.
      const y =
        height(r) -
        0.01 * (1 - u * u) * step(BIB - r, BIB - 2, BIB) +
        0.045 * step(u, 0.8, 1) * step(r, count - 5, count - 1);
      const loose = step(waist - y, 0.03, 0.3);
      const radius =
        radii[r][c] +
        loose * 0.0095 * Math.sin(a * 6.4 + 0.5) * (0.35 + 0.65 * step(u, 0.15, 0.6)) -
        0.004 * step(u, 0.93, 1);
      const p = new THREE.Vector3(Math.sin(a) * radius, y, TRUNK_Z + Math.cos(a) * radius);
      const above =
        y > cut.belt - 0.18
          ? (cast(chest, [0, y, TRUNK_Z], [Math.sin(a), 0, Math.cos(a)])?.w ?? undefined)
          : undefined;
      return { p, w: tailor.carried(p.x, y, p.z, above) };
    })
  );
  const sheet = createSheet(rows);
  sheet.smooth(3, 1, count, 0.5, false);
  // The skirt comes away from the waist in a curve, not at a corner.
  sheet.smooth(3, BIB - 1, BIB + 5, 0.5);

  for (const [r, row] of rows.entries())
    for (const [c, { p, w }] of row.entries()) {
      const rim = c === 0 || c === COLUMNS || r === 0 || r === count - 1;
      const crease = Math.sin(angle(r, c) * 6.4 + 0.5) * step(waist - p.y, 0.05, 0.3);
      const dye = rim ? tape : crease < -0.45 ? fold : linen;
      tailor.emit(p, w, dye.r, dye.g, dye.b);
    }
  tailor.grid(COLUMNS + 1, count, 0);

  // One wide pocket across the front, stitched down the middle.
  const pocketTop = BIB + 2.2,
    pocketEnd = BIB + 7.2;
  const start = tailor.count();
  const rs = [0, 0.015, 0.13, 0.16, 0.6, 0.985, 1].map((v) => mix(pocketTop, pocketEnd, v));
  const cs = [0, 0.03, 0.25, 0.49, 0.51, 0.75, 0.97, 1].map((v) => mix(8.4, 19.6, v));
  for (const [i, r] of rs.entries())
    for (const [k, c] of cs.entries()) {
      const rim = i === 0 || i === rs.length - 1 || k === 0 || k === cs.length - 1;
      const seam = k === 3 || k === 4;
      const { p, w } = sheet.at(r, c, rim ? 0.0025 : seam ? 0.004 : i < 3 ? 0.009 : 0.0075);
      const dye = rim || i === 2 ? tape : lining;
      const tone = seam ? 0.8 : 1;
      tailor.emit(p, w, dye.r * tone, dye.g * tone, dye.b * tone);
    }
  tailor.grid(cs.length, rs.length, start);

  /** A tape laid along points: `wide` across it, on the way `up`. */
  const strap = (points: { p: THREE.Vector3; w: Weights; out: THREE.Vector3 }[], wide: number) => {
    if (points.length < 2) return;
    const at = tailor.count();
    const along = new THREE.Vector3(),
      across = new THREE.Vector3();
    for (const [i, { p, w, out }] of points.entries()) {
      along.subVectors(points[Math.min(points.length - 1, i + 1)].p, points[Math.max(0, i - 1)].p);
      across.crossVectors(along, out).normalize();
      for (const [u, lift, tone] of [
        [-1, 0, 0.6],
        [-0.7, 0.004, 1],
        [0.7, 0.004, 1.1],
        [1, 0, 0.6],
      ])
        tailor.emit(
          p
            .clone()
            .addScaledVector(across, u * wide)
            .addScaledVector(out, lift),
          w,
          tape.r * tone,
          tape.g * tone,
          tape.b * tone
        );
    }
    tailor.grid(4, points.length, at);
  };
  // Over each shoulder from the bib's corner, to meet behind the neck.
  for (const side of [1, -1]) {
    const line = [];
    const corner = rows[0][side > 0 ? COLUMNS - 1 : 1];
    line.push({ p: corner.p.clone(), w: corner.w, out: new THREE.Vector3(0, 0, 1) });
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      const pitch = mix(8, 124, t);
      const x = side * mix(Math.abs(corner.p.x), 0, step(t, 0.45, 1));
      const way: P3 = [0, Math.sin(rad(pitch)), Math.cos(rad(pitch))];
      const found = cast(chest, [x, cut.axisY - 0.02, armAxis(body, x)], way);
      if (!found) continue;
      const out = new THREE.Vector3(...way);
      line.push({ p: found.p.addScaledVector(out, 0.0055), w: found.w, out });
    }
    strap(line, 0.012);
  }
  // Round the waist, over the apron in front, and tied behind.
  const y = waist - 0.012;
  const row = BIB + ((waist - y) / (waist - hem)) * (SKIRT - 1);
  const band: { p: THREE.Vector3; w: Weights; out: THREE.Vector3 }[] = [];
  const around = tailor.hull(y);
  const reach = round(y);
  for (let i = 0; i <= 48; i++) {
    const a = rad(180 + i * 7.5);
    const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const turned = i * 7.5 - 180;
    if (Math.abs(turned) < reach) {
      const spot = sheet.at(row, (turned / reach / 2 + 0.5) * COLUMNS, 0.0025);
      band.push({ ...spot, out });
      continue;
    }
    const found = cast(chest, [0, y, TRUNK_Z], [out.x, 0, out.z]);
    const p = new THREE.Vector3(0, y, TRUNK_Z).addScaledVector(out, around(a) + 0.006);
    band.push({ p, w: found?.w ?? tailor.nearest(tailor.spots, p.x, p.y, p.z), out });
  }
  strap(band, 0.013);
  const knot = band[0];
  const back = new THREE.Vector3(0, 0, -1);
  const sewn = (x: number, dy: number, lift: number) => ({
    p: new THREE.Vector3(knot.p.x + x, knot.p.y + dy, knot.p.z - lift),
    w: knot.w,
    out: back,
  });
  for (const s of [1, -1]) {
    strap([sewn(0, 0, 0.012), sewn(s * 0.03, 0.016, 0.021), sewn(s * 0.062, 0.006, 0.008)], 0.016);
    strap([sewn(s * 0.062, 0.006, 0.008), sewn(s * 0.03, -0.012, 0.011), sewn(0, 0, 0.009)], 0.012);
    strap(
      [
        sewn(0, 0, 0.011),
        sewn(s * 0.022, -0.06, 0.016),
        sewn(s * 0.03, -0.13, 0.026),
        sewn(s * 0.041, -0.19, 0.03),
      ],
      0.011
    );
  }

  const geometry = tailor.finish();
  geometry.userData.apronFit = { waist, hem };
  geometry.userData.onePiece = true;
  return geometry;
}

/** The fronts of the trousers it covers go, so that no knee comes through the skirt. */
export function clearUnderApron(geometry: THREE.BufferGeometry, body: WorkerBodyType): void {
  const { position, normal } = geometry.attributes;
  const order = geometry.index;
  const { waist, hem } = CUT[body];
  const covered = (v: number) => {
    const y = position.getY(v);
    return (
      y > hem + 0.1 && y < waist - 0.06 && position.getZ(v) > 0.03 && (normal?.getZ(v) ?? 0) > -0.2
    );
  };
  const seen: number[] = [];
  for (let i = 0; i < (order?.count ?? position.count); i += 3) {
    const corners = [0, 1, 2].map((c) => order?.getX(i + c) ?? i + c);
    if (!corners.every(covered)) seen.push(...corners);
  }
  geometry.setIndex(seen);
}
