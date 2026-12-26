/**
 * How the old shafts and belts run together (art report B20): the ratios of the
 * pulleys, the path of a flat belt round two of them, and how fast the whole
 * train goes. One angle, the flywheel's, places everything that turns.
 */
import { FLYWHEEL, LINE_SHAFT, OLD_MOTOR } from '../../../constants/oldMillLayout';

/** Turns of the line shaft, and of the motor, for one turn of the flywheel. */
export const LINE_TURNS = FLYWHEEL.pulley.radius / LINE_SHAFT.driving.radius;
export const MOTOR_TURNS = (LINE_TURNS * LINE_SHAFT.driven.radius) / OLD_MOTOR.pulleyRadius;

interface Wheel {
  x: number;
  y: number;
  radius: number;
}
export interface BeltRun {
  readonly length: number;
  /** Writes the belt's place and heading `along` metres round it, the way it travels. */
  at(along: number, out: BeltPoint): BeltPoint;
  /** Places to draw it through: few along the straights, one every `turn` radians round a pulley. */
  marks(turn: number): number[];
}
export interface BeltPoint {
  x: number;
  y: number;
  /** Heading of travel in the x, y plane. */
  heading: number;
}

/**
 * An open belt round two pulleys in one upright plane, travelling clockwise as
 * seen from the south. The upper run carries the slack, so it hangs a little.
 */
export function beltRun(a: Wheel, b: Wheel, slack: number): BeltRun {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const line = Math.atan2(dy, dx),
    apart = Math.hypot(dx, dy);
  const open = Math.acos((a.radius - b.radius) / apart);
  const straight = Math.sqrt(apart ** 2 - (a.radius - b.radius) ** 2);
  const roundB = 2 * open * b.radius,
    roundA = (2 * Math.PI - 2 * open) * a.radius;
  const length = straight * 2 + roundA + roundB;
  const run = (from: Wheel, to: Wheel, angle: number, t: number, hang: number, out: BeltPoint) => {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const x0 = from.x + from.radius * c,
      y0 = from.y + from.radius * s;
    const x1 = to.x + to.radius * c,
      y1 = to.y + to.radius * s;
    out.x = x0 + (x1 - x0) * t;
    out.y = y0 + (y1 - y0) * t - hang * 4 * t * (1 - t);
    out.heading = Math.atan2(y1 - y0 - hang * 4 * (1 - 2 * t), x1 - x0);
    return out;
  };
  const wrap = (w: Wheel, angle: number, out: BeltPoint) => {
    out.x = w.x + w.radius * Math.cos(angle);
    out.y = w.y + w.radius * Math.sin(angle);
    out.heading = angle - Math.PI / 2;
    return out;
  };
  const marks = (turn: number) => {
    const at: number[] = [];
    let from = 0;
    for (const [run, pieces] of [
      [straight, 8],
      [roundB, Math.ceil(roundB / b.radius / turn)],
      [straight, 4],
      [roundA, Math.ceil(roundA / a.radius / turn)],
    ] as const) {
      for (let i = 0; i < pieces; i++) at.push(from + (run * i) / pieces);
      from += run;
    }
    return at;
  };
  return {
    length,
    marks,
    at(along, out) {
      let s = ((along % length) + length) % length;
      if (s < straight) return run(a, b, line + open, s / straight, slack, out);
      s -= straight;
      if (s < roundB) return wrap(b, line + open - s / b.radius, out);
      s -= roundB;
      if (s < straight) return run(b, a, line - open, s / straight, slack * 0.25, out);
      return wrap(a, line - open - (s - straight) / a.radius, out);
    },
  };
}

/** Half the leather, and a hair more so that no flat of a pulley shows through it. */
const SKIN = 0.011;
export const WHEEL_BELT = beltRun(
  { x: FLYWHEEL.x, y: FLYWHEEL.y, radius: FLYWHEEL.pulley.radius + SKIN },
  { x: LINE_SHAFT.x, y: LINE_SHAFT.y, radius: LINE_SHAFT.driving.radius + SKIN },
  0.07
);
export const MOTOR_BELT = beltRun(
  { x: OLD_MOTOR.x, y: OLD_MOTOR.y, radius: OLD_MOTOR.pulleyRadius + SKIN },
  { x: LINE_SHAFT.x, y: LINE_SHAFT.y, radius: LINE_SHAFT.driven.radius + SKIN },
  0.05
);
/** Metres each belt travels for one radian of the flywheel. */
export const WHEEL_BELT_FEED = FLYWHEEL.pulley.radius;
export const MOTOR_BELT_FEED = LINE_TURNS * LINE_SHAFT.driven.radius;

/** Heavy iron: seconds to lose (or find) its way when the plant stops or starts. */
const RUN_DOWN = 5;
/** Fastest the wheel is ever drawn, however fast the plant clock is set. */
const FASTEST = 2.2;

/**
 * The wheel's speed a moment later. `rate` is the plant clock (0 while paused);
 * `held` is a stop of the plant, which the wheel answers by running down.
 */
export function wheelSpeedAfter(speed: number, held: boolean, seconds: number) {
  const want = held ? 0 : 1;
  const step = seconds / RUN_DOWN;
  return want > speed ? Math.min(want, speed + step) : Math.max(want, speed - step);
}
/** Radians to turn in one drawn frame. A paused clock turns nothing. */
export function wheelTurn(speed: number, rate: number, seconds: number) {
  if (rate <= 0) return 0;
  return Math.min(FASTEST, FLYWHEEL.speed * rate) * speed * seconds;
}
