/**
 * EVERY CLOCK READS THE PLANT'S OWN TIME (art entry A18).
 *
 * A dial here is a place on a wall and the way it faces. From that come its
 * hands, its numerals and its hour marks, all measured as somebody in front of it
 * sees them, so that no clock can run backwards on the far side of a drum.
 */
import * as THREE from 'three';

export type DialFacing = '+x' | '-x' | '+z' | '-z';

export interface ClockDial {
  readonly id: string;
  /** The middle of the dial's face, world metres. */
  readonly at: readonly [number, number, number];
  readonly faces: DialFacing;
  /** Of the pale face itself, without its rim. */
  readonly radius: number;
  readonly hands: string;
}

/** Turn about y that brings +z to the way a dial faces. */
export const FACING_YAW: Record<DialFacing, number> = {
  '+z': 0,
  '+x': Math.PI / 2,
  '-z': Math.PI,
  '-x': -Math.PI / 2,
};

/** Hands as shares of the dial's radius: `reach` from the hub, `width` at the broadest. */
export const CLOCK_HANDS = [
  { reach: 0.56, width: 0.125, proud: 0.008 },
  { reach: 0.86, width: 0.085, proud: 0.013 },
] as const;

/** Turns of the hour and the minute hand, clockwise from twelve. */
export function handTurns(hour: number, out: [number, number] = [0, 0]): [number, number] {
  const safe = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  out[0] = (safe % 12) / 12;
  out[1] = safe % 1;
  return out;
}

const UP = new THREE.Vector3(0, 1, 0);
const OUT = new THREE.Vector3(0, 0, 1);
const place = new THREE.Vector3();
const facing = new THREE.Quaternion();
const turning = new THREE.Quaternion();
const size = new THREE.Vector3();

/** Where one hand (0 the hour, 1 the minute) of a dial stands at this turn. */
export function handMatrix(dial: ClockDial, hand: 0 | 1, turn: number, out: THREE.Matrix4) {
  const { reach, width, proud } = CLOCK_HANDS[hand];
  facing.setFromAxisAngle(UP, FACING_YAW[dial.faces]);
  turning.setFromAxisAngle(OUT, -turn * Math.PI * 2);
  place
    .set(0, 0, proud)
    .applyQuaternion(facing)
    .add(size.set(...dial.at));
  size.set(dial.radius * width, dial.radius * reach, 1);
  return out.compose(place, facing.multiply(turning), size);
}

/** One hand of unit reach and width, pointing up from its hub, 3 mm thick. */
export function handGeometry(): THREE.BufferGeometry {
  const outline = new THREE.Shape(
    [
      [-0.2, -0.24],
      [0.2, -0.24],
      [0.32, 0],
      [0.5, 0.62],
      [0, 1],
      [-0.5, 0.62],
      [-0.32, 0],
    ].map(([x, y]) => new THREE.Vector2(x, y))
  );
  return new THREE.ExtrudeGeometry(outline, { depth: 0.003, bevelEnabled: false });
}

/** Lay a flat piece drawn round (0, 0) on a dial, `proud` metres out from its face. */
export function onDial(
  geometry: THREE.BufferGeometry,
  dial: Pick<ClockDial, 'at' | 'faces'>,
  proud: number
): THREE.BufferGeometry {
  return geometry
    .translate(0, 0, proud)
    .rotateY(FACING_YAW[dial.faces])
    .translate(...dial.at);
}

/** Twelve strokes and a fine ring: the marks of a plain wall clock. */
export function dialBatons(dial: ClockDial): THREE.BufferGeometry[] {
  const r = dial.radius;
  const marks = Array.from({ length: 12 }, (_, i) => {
    const quarter = i % 3 === 0;
    const long = r * (quarter ? 0.24 : 0.15);
    return new THREE.PlaneGeometry(r * (quarter ? 0.085 : 0.05), long)
      .translate(0, r * 0.91 - long / 2, 0)
      .rotateZ((-i * Math.PI) / 6);
  });
  return marks.map((mark) => onDial(mark, dial, 0.003));
}

/** Strokes of a Roman numeral: I upright, the arms of V and X, by offset and lean. */
const NUMERALS = 'XII I II III IIII V VI VII VIII IX X XI'.split(' ');
const ADVANCE = { I: 0.075, V: 0.15, X: 0.155 } as const;

/** Roman numerals, feet to the middle, with a ring of minutes round them. */
export function dialNumerals(dial: ClockDial): THREE.BufferGeometry[] {
  const r = dial.radius;
  const parts: THREE.BufferGeometry[] = [new THREE.RingGeometry(r * 0.895, r * 0.915, 40)];
  const tall = r * 0.25;
  const middle = r * 0.74;
  NUMERALS.forEach((word, hour) => {
    const letters = [...word] as (keyof typeof ADVANCE)[];
    const whole = letters.reduce((sum, letter) => sum + ADVANCE[letter] * r, 0);
    let x = -whole / 2;
    const stroke = (at: number, lean: number, width: number) =>
      parts.push(
        new THREE.PlaneGeometry(width * r, tall / Math.cos(lean))
          .rotateZ(lean)
          .translate(at, middle, 0)
          .rotateZ((-hour * Math.PI) / 6)
      );
    for (const letter of letters) {
      const wide = ADVANCE[letter] * r;
      const mid = x + wide / 2;
      if (letter === 'I') stroke(mid, 0, 0.046);
      else if (letter === 'V') {
        stroke(mid - wide * 0.2, 0.2, 0.046);
        stroke(mid + wide * 0.2, -0.2, 0.031);
      } else {
        stroke(mid, 0.38, 0.046);
        stroke(mid, -0.38, 0.031);
      }
      x += wide;
    }
    // A tick on the ring at each hour.
    parts.push(
      new THREE.PlaneGeometry(r * 0.034, r * 0.075)
        .translate(0, r * 0.915, 0)
        .rotateZ((-hour * Math.PI) / 6)
    );
  });
  return parts.map((part) => onDial(part, dial, 0.004));
}
