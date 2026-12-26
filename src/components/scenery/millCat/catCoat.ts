import * as THREE from 'three';
import { BONE, EYE, HEAD, HEAD_SCALE, JOINT } from './catRig';

/**
 * Two coats, painted from a point on the standing cat, so stripes run round the
 * body and down the tail however the cat lies.
 */
export interface CatCoat {
  base: string;
  /** The flank below the back, a little lighter. */
  side: string;
  stripe: string;
  pale: string;
  inner: string;
  nose: string;
  rim: string;
  /** How far the pale fur climbs: 0 a bib and paws, higher a paler cat. */
  white: number;
  /** How plainly the stripes read. */
  bold: number;
}
/** The old sitting cat's own picture, sampled: slate stripes on grey, a cream bib (D-004). */
export const TABBY: CatCoat = {
  base: '#83878f',
  side: '#9b9fa5',
  stripe: '#42464f',
  pale: '#d6d2c9',
  inner: '#c98a84',
  nose: '#c4736d',
  rim: '#24262b',
  white: 1,
  bold: 1,
};
/** The farm's ginger tom, from the colour he has always been given. */
export const GINGER: CatCoat = {
  base: '#c97a3a',
  side: '#dc9a58',
  stripe: '#96491d',
  pale: '#f1dfc2',
  inner: '#d79a88',
  nose: '#c77a6c',
  rim: '#6b3d24',
  white: 1,
  bold: 0.8,
};

const smooth = THREE.MathUtils.smoothstep;
/** Seedless wander in the stripes: a few waves that never line up. */
const wander = (x: number, y: number, z: number) =>
  Math.sin(x * 61 + z * 23 + 0.7) * 0.5 +
  Math.sin(y * 74 - z * 31 + 2.1) * 0.32 +
  Math.sin(z * 113 + y * 41 + 4.4) * 0.18;
/** 1 on a stripe of a wave, 0 between; `width` is the share of the wave it fills. */
const band = (phase: number, width: number) => {
  const p = phase / (Math.PI * 2);
  const off = Math.abs(p - Math.round(p)) * 2;
  return 1 - smooth(off, width * 0.55, width * 1.25);
};
const mark = (d: number, half: number) => 1 - smooth(Math.abs(d), half * 0.5, half * 1.35);

const _base = new THREE.Color();
const _c = new THREE.Color();

export interface Painter {
  (rest: THREE.Vector3, bone: number, out: THREE.Color): THREE.Color;
}

export function catPainter(coat: CatCoat, asleep = false): Painter {
  const [base, side, stripe, pale, rim] = [
    coat.base,
    coat.side,
    coat.stripe,
    coat.pale,
    coat.rim,
  ].map((hex) => new THREE.Color(hex));
  const tailStart = JOINT.tail1[2];
  return (p, bone, out) => {
    const { x, y, z } = p;
    const side01 = Math.abs(x);
    const w = wander(x, y, z);
    let dark = 0;
    let white = 0;
    _base.copy(base);
    if (bone >= BONE.tail1) {
      const along = tailStart - z;
      dark = band(along * 178 + 0.9 + w * 0.5, 0.42);
      dark = Math.max(dark, smooth(along, 0.255, 0.275));
      _base.lerp(side, smooth(along, 0, 0.08) * 0.5);
    } else if (bone === BONE.head) {
      const hx = side01 / HEAD_SCALE;
      const hy = (y - HEAD[1]) / HEAD_SCALE;
      const hz = (z - HEAD[2]) / HEAD_SCALE;
      const up = smooth(hy, 0.012, 0.022);
      _base.lerp(side, 0.35);
      // The M over the eyes, running back over the crown.
      const brow = up * smooth(hz, -0.02, 0.0);
      dark = Math.max(
        mark(hx - 0.0065 - (hz - 0.05) * 0.04, 0.0026) * brow,
        mark(hx - 0.0185 - (hz - 0.05) * 0.08, 0.0032) * brow * smooth(hz, 0, 0.02)
      );
      // One line back from the corner of the eye, and one across the cheek.
      const back = smooth(0.056 - hz, 0, 0.008) * smooth(hx, 0.022, 0.028);
      dark = Math.max(
        dark,
        mark(hy - 0.004 - (0.056 - hz) * -0.16, 0.0032) * back,
        mark(hy + 0.0135 - (0.056 - hz) * -0.1, 0.003) * back * smooth(0.05 - hz, 0, 0.01)
      );
      // Pale round the eyes, over the muzzle and under the chin.
      const ex = hx - EYE.x;
      const ey = hy - EYE.y;
      const ez = hz - EYE.z;
      const eye = Math.sqrt(ex * ex + ey * ey + ez * ez * 0.6);
      white = Math.max(
        smooth(-hy, 0.006, 0.0125) * smooth(hz, 0.03, 0.055),
        smooth(-hy, 0.02, 0.028) * 0.9,
        (1 - smooth(Math.abs(eye - EYE.radius - 0.0046), 0.001, 0.0045)) * (asleep ? 0.18 : 0.36)
      );
      const liner = asleep ? 0 : 1 - smooth(eye, EYE.radius - 0.0006, EYE.radius + 0.0014);
      out.copy(_base).lerp(stripe, dark * coat.bold * 0.9);
      out.lerp(pale, Math.min(1, white));
      // The pads: a hint of the dark roots the whiskers grow from.
      if (hz > 0.078 && hy < -0.008 && hy > -0.022 && hx > 0.006)
        out.multiplyScalar(0.93 + 0.07 * Math.sin(hx * 2600) * Math.sin(hy * 2300));
      return out.lerp(rim, liner * 0.92);
    } else {
      const low = 1 - smooth(y, 0.125, 0.225);
      _base.lerp(side, low * 0.8);
      const front =
        bone === BONE.foreL || bone === BONE.foreR || bone === BONE.pawL || bone === BONE.pawR;
      const hind = bone >= BONE.shankL && bone <= BONE.toeR;
      if (front || hind) {
        // Bracelets, fading into the pale socks.
        dark = band(y * (hind ? 205 : 190) + z * (hind ? 90 : 20) + w * 0.9, 0.4);
        dark *= smooth(y, 0.028, 0.045) * 0.85;
        white = 1 - smooth(y, 0.018, 0.034 + w * 0.006);
        if (front) white = Math.max(white, smooth(0.028 - side01, 0, 0.012) * 0.45);
      } else {
        // Mackerel stripes that lean back as they come down, and the dark line along the back.
        const lean = (0.23 - y) * 0.3;
        dark = band((z + lean) * 142 + w * 2.1 + 0.6, 0.27 + 0.16 * smooth(y, 0.17, 0.25));
        // Broken, and fainter, as they come down the flank: a tabby is no zebra.
        const gap = Math.sin(z * 47 + y * 58 + x * 9) * 0.5 + Math.sin(z * 83 - y * 37 + 1.3) * 0.5;
        dark *=
          smooth(y, 0.12, 0.175) * (1 - 0.6 * smooth(gap, 0.1, 0.75) * (1 - smooth(y, 0.2, 0.245)));
        if (y > 0.235) dark = Math.max(dark, 1 - smooth(side01, 0.006, 0.0155));
        // The bib: down the throat, over the breast and along the belly.
        const breast = smooth(z, 0.1, 0.135) * (1 - smooth(side01, 0.018 + w * 0.004, 0.032));
        const throat = smooth(z - (y - 0.2) * 0.62, 0.135, 0.152);
        const belly =
          (1 - smooth(y, 0.136, 0.168)) * (1 - smooth(side01, 0.01, 0.04)) * (asleep ? 0.45 : 0.8);
        white = Math.max(
          Math.min(breast, 1 - smooth(y, 0.255, 0.285) * (1 - throat)),
          throat * (1 - smooth(side01, 0.02, 0.036)),
          belly
        );
      }
    }
    out.copy(_base).lerp(stripe, dark * coat.bold * (1 - white * 0.75));
    out.lerp(pale, Math.min(1, white * coat.white));
    // Fur is never one flat colour.
    return out.multiplyScalar(1 + w * 0.045);
  };
}

/** The colour of an ear's inside, its edge and its back, for `catParts`. */
export const earColours = (coat: CatCoat) => ({
  inner: _c.set(coat.inner).clone(),
  back: new THREE.Color(coat.base).lerp(new THREE.Color(coat.stripe), 0.35),
  edge: new THREE.Color(coat.base).lerp(new THREE.Color(coat.stripe), 0.6),
  tuft: new THREE.Color(coat.pale),
});
