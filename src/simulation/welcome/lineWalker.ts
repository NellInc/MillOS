/**
 * WALKING A LINE, READY TO STOP (art entry C16). One body on one of the
 * welcomer's lines, on planned footsteps (`footsteps.ts`). A plan is made again
 * only when the pace changes or the walk is cut short, always from a little ahead
 * of the walker and on the same points, so every print already made stays put.
 */
import { WalkPlan, createWalkState, type WalkState, type WayPoint } from '../footsteps';
import type { WalkStyle } from '../walkStyles';
import type { Line, Spot } from './welcomeWay';

/** A change is made this many seconds ahead of the walker: past the print the boot
 * in the air is on its way to. A stop begins to slow a third of a second before it. */
const AHEAD = 0.8;
const STOP_AHEAD = 1.1;
/** Legs of the line over which a new pace is come to. */
const GRADUAL = 4;
const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export class LineWalker {
  readonly state: WalkState = createWalkState();
  private plan: WalkPlan;
  private second = 0;
  private line: Line | null = null;
  /** The line's point this walk began at, the one it ends at, and each leg's pace. */
  private first = 0;
  private last = 0;
  private readonly paces: number[] = [];
  private pace = 1.25;
  private startYaw = 0;
  private endYaw: number | null = null;

  constructor(
    private readonly style: WalkStyle,
    private readonly ground: (x: number, z: number) => number
  ) {
    this.plan = this.standing([0, 0], 0, 0);
  }

  get walking(): boolean {
    return this.second < this.plan.seconds - 1e-4;
  }
  /** Still under way along the line, not only turning at its end. */
  get travelling(): boolean {
    return this.walking && !!this.line && this.metres < this.line.at[this.last] - 0.02;
  }
  /** Metres along the line now. */
  get metres(): number {
    const { line } = this;
    return line ? line.at[this.first] + this.plan.metresAt(this.second) : 0;
  }
  get atEnd(): boolean {
    return !this.walking && !!this.line && this.last === this.line.points.length - 1;
  }

  private standing(at: Spot, from: number, to: number): WalkPlan {
    const y = this.ground(at[0], at[1]);
    const point = { x: at[0], y, z: at[1] };
    return new WalkPlan({
      points: [
        { ...point, at: 0 },
        { ...point, at: 0 },
      ],
      from: { yaw: from },
      to: { yaw: to },
      style: this.style,
      free: true,
    });
  }

  /** Put them somewhere, standing: only while nobody can see it. */
  place(at: Spot, yaw: number) {
    this.line = null;
    this.plan = this.standing(at, yaw, yaw);
    this.second = this.plan.seconds;
    this.plan.sample(this.second, this.state);
  }

  /** Turn on the spot. */
  turn(yaw: number) {
    const { x, z } = this.state;
    this.plan = this.standing([x, z], this.state.yaw, yaw);
    this.second = 0;
    // The place on the line is kept for setting off again.
    this.first = this.last;
  }

  /**
   * Set off along a line, from its start or from where this walk of it stopped,
   * to its end or to the first point past `upTo` metres.
   */
  go(line: Line, pace: number, endYaw: number | null = null, upTo = Infinity) {
    this.first = this.line === line ? this.last : 0;
    this.line = line;
    this.last = line.points.length - 1;
    if (this.first >= this.last) return;
    while (this.last > this.first + 3 && line.at[this.last - 1] > upTo) this.last--;
    this.pace = pace;
    this.startYaw = this.state.yaw;
    this.endYaw = endYaw;
    this.paces.length = 0;
    for (let i = this.first; i < this.last; i++) this.paces.push(pace);
    this.second = 0;
    this.make(0);
  }

  /** The first leg that a change made now can still reach. */
  private reach(ahead: number): number {
    const { line, first, last } = this;
    const metres = line!.at[first] + this.plan.metresAt(this.second + ahead);
    let i = first;
    while (i < last && line!.at[i] < metres) i++;
    return i;
  }

  /** Come to another pace over the next few steps. */
  hurry(pace: number) {
    if (!this.travelling || same(pace, this.pace)) return;
    const from = this.reach(AHEAD) + 1 - this.first;
    const left = this.paces.length - from;
    if (left < GRADUAL * 2) return;
    const was = this.paces[from - 1] ?? this.pace;
    for (let i = 0; i < left; i++)
      this.paces[from + i] = was + (pace - was) * Math.min(1, (i + 1) / GRADUAL);
    this.pace = pace;
    this.make(this.second);
  }

  /** Come to a stand within a step or two, turned to `yaw`. */
  stop(yaw: number) {
    if (!this.travelling) return;
    const end = Math.max(this.first + 3, this.reach(STOP_AHEAD));
    if (end >= this.last - 1) return;
    this.last = end;
    this.paces.length = end - this.first;
    this.endYaw = yaw;
    this.make(this.second);
  }

  private make(walked: number) {
    const { line, first, last, paces } = this;
    const points: WayPoint[] = [];
    let at = 0;
    for (let i = first; i <= last; i++) {
      if (i > first) at += (line!.at[i] - line!.at[i - 1]) / paces[i - 1 - first];
      const [x, z] = line!.points[i];
      points.push({ x, y: this.ground(x, z), z, at });
    }
    this.plan = new WalkPlan({
      points,
      from: { yaw: this.startYaw },
      to: { yaw: this.endYaw },
      style: this.style,
      free: true,
      walked,
    });
  }

  /** Less motion: at the end of what they were doing, without the walk. */
  finish() {
    this.second = this.plan.seconds;
  }

  step(seconds: number): WalkState {
    this.second = Math.min(this.plan.seconds, this.second + seconds);
    return this.plan.sample(this.second, this.state);
  }
}
