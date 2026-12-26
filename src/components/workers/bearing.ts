/**
 * HOW SOMEBODY HOLDS THEMSELVES (art entries C3 and B6people), over whatever the rest of
 * them is doing: where the head goes and how much of the back goes with it, which leg the
 * weight is on, how deep the breath is. The hands belong to the job or to a habit
 * (`waitingHabits.ts`) and are solved after this, so a glance never lifts one off its work.
 *
 * Plain numbers; `company.ts` writes them, `WorkerModel` and `applyBearing` lay them on.
 */
export interface WorkerBearing {
  /** 0 to 1: how far eyes and head belong to this and not to the job. */
  look: number;
  /** The head on its shoulders, radians: + to their left, + down. */
  yaw: number;
  pitch: number;
  /** A dip of the chin on top. */
  nod: number;
  smile: number;
  /** The back: turned to their left, bent forward, bent to their left. */
  twist: number;
  lean: number;
  side: number;
  /** The hips over one leg, metres to their left; the other knee gives. */
  hip: number;
  /** Up on the toes, radians. */
  heel: number;
  /** The breath to be seen, -1 out to 1 in, times how deep it is. */
  breath: number;
}
export const createBearing = (): WorkerBearing => ({
  look: 0,
  yaw: 0,
  pitch: 0,
  nod: 0,
  smile: 0,
  twist: 0,
  lean: 0,
  side: 0,
  hip: 0,
  heel: 0,
  breath: 0,
});

/** As far as a head goes round on its neck, and a back on planted feet, radians. */
export const NECK = 1.0;
export const BACK = 0.62;
/** The way round from ahead to a bearing, -pi to pi. */
export const around = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * To look at something `angle` from ahead: the head alone for a little, the shoulders
 * with it for more, and over the shoulder for what stands behind. `side` keeps
 * somebody who looks behind them on the shoulder they began with.
 */
export function turnToward(angle: number, side: number, out: { yaw: number; twist: number }) {
  let to = around(angle);
  if (side && Math.abs(to) > 2.3 && Math.sign(to) !== Math.sign(side))
    to += Math.sign(side) * 2 * Math.PI;
  const most = Math.max(-(NECK + BACK), Math.min(NECK + BACK, to));
  const beyond = Math.max(0, Math.abs(most) - 0.4);
  out.twist = Math.sign(most) * Math.min(BACK, beyond * 0.5);
  out.yaw = Math.max(-NECK, Math.min(NECK, most - out.twist));
  return out;
}

/** The eyes go where the bearing says, as far as it has them. */
export function lookByBearing(
  gesture: { lookYaw: number; lookPitch: number },
  { look, yaw, pitch, nod }: WorkerBearing
) {
  gesture.lookYaw += (yaw - gesture.lookYaw) * look;
  gesture.lookPitch += (pitch - gesture.lookPitch) * look + nod;
}
