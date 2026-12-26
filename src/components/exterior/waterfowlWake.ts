import { artOn } from '../../runtime/artSwitches';
import { birdAt, type Bird, type BirdPlace } from './Waterfowl';

/**
 * The V a swimming bird leaves (ART A17), laid into the disturbance picture
 * (WaterDisturbance.tsx) as slope: two arms of a few fine crests.
 *
 * Every point of an arm left the bird's breast at some moment and has moved
 * straight outwards since, away from the way the bird was heading THEN. So the
 * V bends when the bird turns, closes up when it slows and dies when it feeds,
 * and a seek or a pause draws the very same water. Nothing is remembered.
 */
/**
 * endWater: a bird at a walking pace barely marks the water. The crests are short and
 * broken, fade within a few lengths and never draw a ruled line. The second number of
 * each pair, and `whole`, go when endWater is on for good.
 */
const FAINT = artOn('endWater');
export const BIRD_WAKE_SHAPE = {
  /** Seconds until the crests are gone. */
  life: FAINT ? 9 : 11,
  /** Points along an arm. */
  points: 22,
  /** Metres a second the arms move apart, each. */
  spread: 0.15,
  /** Half the breast, and how far it lies before the middle: swan, then mallard. */
  breast: { swan: [0.2, 0.3], mallard: [0.1, 0.13] },
  /** The speed that raises the full wake: swan, then mallard. */
  full: { swan: 0.15, mallard: 0.12 },
  /** Metres from crest to crest beside the bird, and how much wider a second later. */
  crest: 0.27,
  widening: 0.022,
  /** How bright the crests at the head are, in the same steps. */
  crestLight: FAINT ? 260 : 300,
  /** Slope at the head of a full wake, in the picture's steps of 1/255. */
  gain: FAINT ? { swan: 128, mallard: 92 } : { swan: 135, mallard: 100 },
} as const;

/** One quarter of the disturbance picture, 12 m of water. */
export interface WakePatch {
  readonly field: Uint8ClampedArray;
  /** Texels across the whole picture and across one quarter. */
  readonly size: number;
  readonly side: number;
  /** Texels to a metre; world of the quarter's first texel; its place in the picture. */
  readonly scale: number;
  readonly x0: number;
  readonly z0: number;
  readonly ox: number;
  readonly oy: number;
}

const { life, points } = BIRD_WAKE_SHAPE;
const at: BirdPlace = { x: 0, z: 0, heading: 0, speed: 0 };
const px = new Float64Array(points + 1),
  pz = new Float64Array(points + 1),
  strength = new Float64Array(points + 1),
  row = new Uint8Array(points);

/**
 * One arm at `time`: writes its points (world x, z) and how strongly the water
 * still moves at each, 0 to 1. `side` is -1 or 1. Point 0 is at the breast.
 */
export function birdWakeArm(
  bird: Bird,
  time: number,
  side: number,
  x: Float64Array,
  z: Float64Array,
  s: Float64Array
): void {
  const kind = bird.tall ? 'swan' : 'mallard';
  const [half, ahead] = BIRD_WAKE_SHAPE.breast[kind];
  const full = BIRD_WAKE_SHAPE.full[kind];
  for (let i = 0; i <= points; i++) {
    // Closer together near the bird, where the arm is bright and young.
    const f = i / points,
      age = life * f * (0.35 + 0.65 * f);
    birdAt(bird, time - age, at);
    const sin = Math.sin(at.heading),
      cos = Math.cos(at.heading);
    const out = side * (half + BIRD_WAKE_SHAPE.spread * age);
    x[i] = at.x + sin * ahead + cos * out;
    z[i] = at.z + cos * ahead - sin * out;
    const way = Math.min(1, at.speed / full);
    s[i] = way * way * (3 - 2 * way) * (1 - f) ** 1.4 * Math.min(1, 0.35 + age * 2);
    // In a turn the inner arm is run over and dies; the outer one swings wide.
    const heading = at.heading;
    birdAt(bird, time - age - 0.5, at);
    s[i] *= 1 - 0.6 * Math.min(1, Math.max(0, side * (heading - at.heading) * 8));
  }
}

const whole = () => 1;
/** How much of a crest stands at a place of the water: pieces a hand to an arm long. */
const piece = (x: number, z: number): number => {
  const a = Math.sin(x * 6.1 + z * 2.7 + 1.7 * Math.sin(z * 1.9 - x * 0.8));
  const b = Math.sin(z * 7.3 - x * 3.4 + 2.1 * Math.sin(x * 1.3 + z * 0.6));
  return Math.min(1, Math.max(0, 0.62 + 0.5 * a * b + 0.18 * a));
};
const broken = FAINT ? piece : whole;

export function layBirdWake(patch: WakePatch, bird: Bird, time: number, gain: number): void {
  const { field, size, side, scale, x0, z0, ox, oy } = patch;
  const peak = gain * BIRD_WAKE_SHAPE.gain[bird.tall ? 'swan' : 'mallard'];
  for (let arm = -1; arm <= 1; arm += 2) {
    birdWakeArm(bird, time, arm, px, pz, strength);
    let loZ = Infinity,
      hiZ = -Infinity,
      most = 0;
    for (let i = 0; i <= points; i++) {
      most = Math.max(most, strength[i]);
      loZ = Math.min(loZ, pz[i]);
      hiZ = Math.max(hiZ, pz[i]);
    }
    if (most < 0.02) continue;
    const edge = 0.62;
    const v0 = Math.max(1, Math.floor((loZ - edge - z0) * scale)),
      v1 = Math.min(side - 2, Math.ceil((hiZ + edge - z0) * scale));
    for (let v = v0; v <= v1; v++) {
      const wz = z0 + v / scale;
      // Only the pieces within reach of this row, and only as far along it as they go.
      let pieces = 0,
        loX = Infinity,
        hiX = -Infinity;
      for (let i = 0; i < points; i++) {
        if (Math.min(pz[i], pz[i + 1]) - wz > edge || wz - Math.max(pz[i], pz[i + 1]) > edge)
          continue;
        row[pieces++] = i;
        loX = Math.min(loX, px[i], px[i + 1]);
        hiX = Math.max(hiX, px[i], px[i + 1]);
      }
      const u0 = Math.max(1, Math.floor((loX - edge - x0) * scale)),
        u1 = Math.min(side - 2, Math.ceil((hiX + edge - x0) * scale));
      for (let u = u0; u <= u1; u++) {
        const wx = x0 + u / scale;
        // The nearest point of the whole arm, so its joints do not add up.
        let near = edge * edge,
          dx = 0,
          dz = 0,
          along = -1;
        for (let n = 0; n < pieces; n++) {
          const i = row[n];
          const ex = px[i + 1] - px[i],
            ez = pz[i + 1] - pz[i];
          const len = ex * ex + ez * ez;
          const f =
            len > 1e-9
              ? Math.min(1, Math.max(0, ((wx - px[i]) * ex + (wz - pz[i]) * ez) / len))
              : 0;
          const qx = wx - px[i] - ex * f,
            qz = wz - pz[i] - ez * f;
          const d = qx * qx + qz * qz;
          if (d < near) {
            near = d;
            dx = qx;
            dz = qz;
            along = i + f;
          }
        }
        if (along < 0) continue;
        const i = Math.min(points - 1, Math.floor(along)),
          f = along - i;
        const s = strength[i] + (strength[i + 1] - strength[i]) * f;
        if (s < 0.01) continue;
        const g = along / points,
          age = life * g * (0.35 + 0.65 * g);
        const d = Math.sqrt(near);
        const wave = (2 * Math.PI) / (BIRD_WAKE_SHAPE.crest + BIRD_WAKE_SHAPE.widening * age);
        // A crest on the line and a fainter one each side of it.
        const body = 1 - d / edge;
        const stands = broken(wx, wz);
        const slope =
          (peak * (0.45 + 0.55 * stands) * s * Math.sin(wave * d) * body * body) /
          Math.max(d, 1e-4);
        const k = ((v + oy) * size + ox + u) * 4;
        field[k] += dx * slope;
        field[k + 1] += dz * slope;
        // The crests themselves, which take the light of the sky (`uBirdWake`).
        field[k + 2] = Math.max(
          field[k + 2],
          BIRD_WAKE_SHAPE.crestLight *
            gain *
            s *
            stands *
            body *
            Math.max(0, Math.cos(wave * d)) ** 2
        );
      }
    }
  }
}
