/**
 * The grass a mower cannot reach (finPaving): short tufts along the grass side of the
 * front and back kerbs, leaning over them, thick here and gone there, with a few daisies.
 * `GroundCover` plants them with its own.
 */
import * as THREE from 'three';
import { onRealmWalk } from '../../constants/publicRealmLayout';
import { PATH_LINE } from '../../constants/frontEntrance';
import { artOn } from '../../runtime/artSwitches';
import { meadowTurf } from '../terrain/meadowColour';
import { buildPerimeterKerbRuns, inPerimeterKerbFootprint } from './perimeterKerbLayout';

const { sin, floor, hypot, max, min, abs, PI } = Math;
const chance = (n: number) => {
  const v = sin(n * 78.31 + 1.7) * 43758.5453;
  return v - floor(v);
};

/** Metres to the middle of the brick path from the front gate. */
const toPath = (x: number, z: number) => {
  let near = Infinity;
  for (let i = 1; i < PATH_LINE.length; i += 1) {
    const [ax, az] = PATH_LINE[i - 1];
    const [ex, ez] = [PATH_LINE[i][0] - ax, PATH_LINE[i][1] - az];
    const t = max(0, min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    near = min(near, hypot(x - ax - ex * t, z - az - ez * t));
  }
  return near;
};

/** Only where people come close: the fronts of the two lorry yards and a little to each side. */
const REACH = 62;

export function kerbTufts(
  plant: (
    kind: 'wildflowers' | 'longGrass',
    x: number,
    z: number,
    seed: number,
    water: boolean,
    height: number,
    turf: THREE.Color
  ) => void
): void {
  let n = 0;
  const bricks = artOn('B23');
  // Its own green: read off the ground it would take the trodden earth's brown.
  const turf = new THREE.Color();
  for (const { side, line, outward, from, to } of buildPerimeterKerbRuns()) {
    const alongZ = side === 'east' || side === 'west';
    if (alongZ && abs(line) > REACH) continue;
    for (let at = from + 0.2; at < to - 0.2; at += 0.36) {
      n += 1;
      // Drifts of three to six metres with thin places between them.
      const drift = 0.55 + 0.45 * sin(at * 1.13 + line) * sin(at * 0.47 + 1.9 + line * 0.3);
      if (chance(n) > drift) continue;
      const along = at + (chance(n + 0.31) - 0.5) * 0.3;
      const out = line + outward * (0.72 + 0.34 * chance(n + 0.57) ** 2);
      const [x, z] = alongZ ? [out, along] : [along, out];
      if (abs(x) > REACH || inPerimeterKerbFootprint(x, z, 0.1)) continue;
      if (onRealmWalk(x, z, 0.5) || (bricks && toPath(x, z) < 1.55)) continue;
      turf.setRGB(...meadowTurf(0.55 + 0.35 * drift, 0, 0.35 * chance(n + 0.43)));
      const daisies = chance(n + 0.83) < 0.09;
      // Card heights run from 0.38 m: these are ankle high, taller where the drift is thick.
      plant(
        daisies ? 'wildflowers' : 'longGrass',
        x,
        z,
        n * 0.137 + PI,
        false,
        daisies ? 0.46 : 0.3 + 0.3 * drift * chance(n + 0.19),
        turf
      );
    }
  }
}
