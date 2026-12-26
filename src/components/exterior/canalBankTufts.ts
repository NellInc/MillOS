/**
 * What grows on the canal's banks (finWater): tufts the scythe leaves against the
 * coping, and drifts of longer grass and flowers down the slope, thick here and gone
 * there. `GroundCover` plants them with its own and stands them on the turf.
 */
import * as THREE from 'three';
import { canalBanks } from '../../constants/canalBanks';
import { canalBankGreen } from './canalBankTurf';
import { stoneChance as chance } from './canalCoping';

export function canalBankTufts(
  plant: (
    kind: 'wildflowers' | 'longGrass',
    x: number,
    z: number,
    seed: number,
    water: boolean,
    height: number,
    turf?: THREE.Color
  ) => void
): void {
  const green = new THREE.Color();
  let n = 0;
  for (const { line } of canalBanks())
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const run = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.round(run / 0.34);
      for (let k = 0; k < steps; k++) {
        n += 1;
        const t = (k + chance(n, 1)) / steps;
        const s = i * 1.6 + t * run;
        const drift = 0.5 + 0.5 * Math.sin(s * 0.9) * Math.sin(s * 0.37 + a.x);
        // Two in five against the stone, the rest down the slope.
        const crest = chance(n, 2) < 0.4;
        if (chance(n, 3) > (crest ? 0.3 + 0.5 * drift : drift * 0.85)) continue;
        const wide = a.wide + (b.wide - a.wide) * t;
        const out = crest ? 0.05 + 0.2 * chance(n, 4) : wide * (0.2 + 0.62 * chance(n, 4));
        const x = a.x + (b.x - a.x) * t + (a.nx + (b.nx - a.nx) * t) * out;
        const z = a.z + (b.z - a.z) * t + (a.nz + (b.nz - a.nz) * t) * out;
        const flowers = !crest && chance(n, 5) < 0.22;
        plant(
          flowers ? 'wildflowers' : 'longGrass',
          x,
          z,
          n * 0.173,
          false,
          flowers ? 0.7 : crest ? 0.34 + 0.2 * chance(n, 6) : 0.36 + 0.34 * drift * chance(n, 6),
          canalBankGreen(x, z, green)
        );
      }
    }
}
