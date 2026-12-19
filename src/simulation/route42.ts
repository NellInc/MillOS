import { SITE_LAYOUT } from '../constants/siteLayout';
import {
  BUS_STOP,
  BUS_PORTAL,
  BUS_TURNAROUND,
  liftSurfaceY,
  LIFT_SILL,
} from '../constants/publicRealmLayout';
import {
  BUS_APPROACH_HOURS,
  BUS_DEPARTURE_HOURS,
  BUS_DEPARTURE_METRES,
  BUS_DOORS_CLOSE,
  BUS_DOORS_OPEN,
  BUS_TURN_METRES,
  sampleCommunityBus,
  STANDARD_HOURS_PER_REAL_SECOND,
} from './communityLife';

type Coach = ReturnType<typeof sampleCommunityBus>;
export type Stop = 'mill' | 'meadow';
export const MEADOW = { x: 14.3, z: 178 } as const;
const turnZ = 194;
const radius = (BUS_STOP.x - MEADOW.x) / 2;
const [lane, rejoin] = BUS_TURNAROUND.rejoin;
const outward = BUS_TURN_METRES + MEADOW.z - rejoin;
const inward = turnZ - MEADOW.z + Math.PI * radius + turnZ - BUS_STOP.z;
const ease = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};
const opposite = (stop: Stop): Stop => (stop === 'mill' ? 'meadow' : 'mill');
const setback = (stop: Stop) => (stop === 'mill' ? 0.56 : 0.78);
const crossingLength = (stop: Stop) => setback(stop) + BUS_PORTAL.bayTravel;
export function landing(stop: Stop) {
  const mill = stop === 'mill',
    site = mill ? BUS_STOP : MEADOW;
  return {
    x: site.x + (mill ? 1 : -1) * (setback(stop) - BUS_PORTAL.x),
    z: site.z + (mill ? -1 : 1) * BUS_PORTAL.z,
  };
}
export const millPad = landing('mill'),
  meadowPad = landing('meadow');
export function nearbyStop(x: number, z: number): Stop | null {
  // The approach to either door must leave room around the whole chair.
  if (x >= millPad.x && x <= 29.8 && z >= 135.6 && (z <= 137.24 || (x <= 27.6 && z <= millPad.z)))
    return 'mill';
  const covered = x >= 8.28 && z >= 179.96 && z <= 181.31;
  if (x <= 12.6 && (covered || (x >= 9.61 && Math.abs(z - meadowPad.z) < 2))) return 'meadow';
  return null;
}

export const legSeconds = (from: Stop) => (from === 'mill' ? 27 : 25);

// Integrate a raised-cosine velocity ramp. Zero acceleration at the doors
// and at cruise, same peak speed (1.5 times average) as the old cubic.
export function coachProgress(progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  const end = Math.min(t, 1 - t);
  if (end >= 1 / 3) return 1.5 * t - 0.25;
  const travel = 0.75 * (end - Math.sin(3 * Math.PI * end) / (3 * Math.PI));
  return t < 0.5 ? travel : 1 - travel;
}

// Use the actual scheduled swept turn at the mill. Both legs brake to rest;
// the far arc stays on the 16 m carriageway (outer corner radius 7.89 m).
export function routeLeg(bus: Coach, from: Stop, progress: number) {
  if (from === 'mill') {
    const metres = outward * coachProgress(progress);
    const sample = sampleCommunityBus(
      6 + BUS_DOORS_CLOSE + BUS_DEPARTURE_HOURS * Math.sqrt(metres / BUS_DEPARTURE_METRES)
    );
    bus.x = sample.x;
    bus.z = sample.z;
    bus.rotation = sample.rotation;
    if (metres >= BUS_TURN_METRES) {
      const span = MEADOW.z - rejoin,
        u = (metres - BUS_TURN_METRES) / span;
      bus.x = lane + (MEADOW.x - lane) * ease(u);
      bus.rotation = Math.atan(((MEADOW.x - lane) * 6 * u * (1 - u)) / span);
    }
  } else {
    const s = inward * coachProgress(progress) - (turnZ - MEADOW.z);
    const angle = Math.min(Math.PI, Math.max(0, s / radius));
    bus.rotation = angle;
    bus.x = MEADOW.x + radius * (1 - Math.cos(angle));
    bus.z =
      turnZ + (s < 0 ? s : s > Math.PI * radius ? Math.PI * radius - s : radius * Math.sin(angle));
  }
}

type Phase =
  | 'idle'
  | 'approach'
  | 'opening'
  | 'ready'
  | 'board'
  | 'close'
  | 'clearance'
  | 'travel'
  | 'exit'
  | 'dwell'
  | 'depart';
const stroke = 3.6,
  crossing = 2.6;
// Time a roll and a stationary turn separately. Smoothstep peaks at 1.5
// times average speed, so allow that factor on every leg. The kerb route
// is planned once when the doors are ready, never while someone is waiting.
type Roll = { x: number; z: number; yaw: number; metres: number; end: number };
function planBoarding(stop: Stop, x: number, z: number) {
  const mill = stop === 'mill',
    pad = mill ? millPad : meadowPad;
  const points: Roll[] = [{ x, z, yaw: 0, metres: 0, end: 0.8 }];
  function face(yaw: number) {
    const p = points[points.length - 1];
    if (points.length === 1) {
      p.yaw = yaw;
      return;
    }
    const diff = yaw - p.yaw;
    const turn = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (Math.abs(turn) > 1e-6)
      points.push({ ...p, yaw: p.yaw + turn, end: p.end + Math.abs(turn) * 0.65 });
  }
  function roll(X: number, Z: number) {
    const dx = X - x,
      dz = Z - z,
      d = Math.hypot(dx, dz);
    if (d < 1e-6) return;
    face(Math.atan2(dx, dz));
    const p = points[points.length - 1];
    points.push({
      x: X,
      z: Z,
      yaw: p.yaw,
      metres: p.metres + d,
      end: p.end + Math.max(0.3, (1.5 * d) / 1.4),
    });
    x = X;
    z = Z;
  }
  // From the back of the planters a straight line to the kerb clips the
  // red pillar box. Roll past its south face before turning to the road.
  if (mill && x > pad.x && z < 137) roll(x, 137.24);
  // Clear the raised corner at (27.85,137.8) before coming alongside
  // the lift. In the narrow strip by the corner, lead the outside rim away.
  if (mill && x > pad.x) roll(pad.x, z <= 137.24 ? 137.24 : z - 0.7 * (x - pad.x));
  roll(pad.x, pad.z);
  face(((mill ? -1 : 1) * Math.PI) / 2);
  return points;
}

// One vehicle. A requested short working borrows a free lift or comes
// out of the tunnel. Scheduled service resumes at exactly the same pose.
export class Route42 {
  phase: Phase = 'idle';
  stop: Stop = 'mill';
  request: Stop | null = null;
  riding = false;
  released: Stop | null = null;
  elapsed = 0;
  private borrowed = false;
  private finishing = false;
  // From the flush landing to the centre of the physical platform.
  transfer = 0;
  readonly bus = sampleCommunityBus(0);
  private waitingX = NaN;
  private waitingZ = NaN;
  private run: Roll[] = [];
  private readonly atKerb: Roll = { x: 0, z: 0, yaw: 0, metres: 0, end: 0 };
  private threshold = 0;
  private sampleApproach(t: number) {
    let a = this.run[0];
    for (let i = 1; i < this.run.length; i++) {
      const b = this.run[i];
      if (t < b.end) {
        const u = ease((t - a.end) / (b.end - a.end));
        this.atKerb.x = a.x + (b.x - a.x) * u;
        this.atKerb.z = a.z + (b.z - a.z) * u;
        this.atKerb.yaw = a.yaw + (b.yaw - a.yaw) * u;
        this.atKerb.metres = a.metres + (b.metres - a.metres) * u;
        return;
      }
      a = b;
    }
    Object.assign(this.atKerb, a);
  }
  // Only tyre travel relative to the ground or the stopped lift turns a
  // drive wheel. The two kerbs are at different distances from the bus.
  get wheelMetres() {
    if (this.phase === 'board') return this.atKerb.metres + this.threshold * this.transfer;
    return (
      this.atKerb.metres +
      this.threshold +
      (this.phase === 'exit' ? crossingLength(this.stop) * (1 - this.transfer) : 0)
    );
  }
  get wheelTurn() {
    const turn = this.atKerb.yaw - (this.run[0]?.yaw ?? 0);
    return this.phase === 'board' ? turn : turn + this.heading - this.bus.rotation - Math.PI / 2;
  }
  get viewHeading() {
    // Let a rider look at the doorway while manoeuvring on the pavement.
    return this.phase === 'board' ? this.bus.rotation + Math.PI / 2 : this.heading;
  }
  waitAt(x: number, z: number) {
    if (this.request && nearbyStop(x, z) !== this.request) this.request = null;
    this.waitingX = this.request ? x : NaN;
    this.waitingZ = this.request ? z : NaN;
  }
  get active() {
    return this.phase !== 'idle';
  }
  /** The requested working shows where a boarding passenger will go.
   * The berth changes at arrival, before the doors or the lift move. */
  get destination(): Stop | null {
    if (!this.active || this.phase === 'depart' || this.finishing) return null;
    if (this.riding)
      return this.phase === 'opening' || this.phase === 'exit' ? this.stop : opposite(this.stop);
    // An empty bus called out from the mill still goes to Meadow first.
    if (this.phase === 'travel') return opposite(this.stop);
    if (this.request) return this.request === this.stop ? opposite(this.stop) : this.request;
    return this.stop === 'meadow' ? 'mill' : null;
  }
  call(stop: Stop, x?: number, z?: number) {
    if (this.riding) return;
    this.request = this.request === stop ? null : stop;
    const pad = stop === 'mill' ? millPad : meadowPad;
    this.waitAt(x ?? pad.x, z ?? pad.z);
  }
  leave() {
    this.request = null;
    this.run.length = 0;
    this.released = null;
    this.riding = false;
  }
  reset() {
    if (this.riding) this.released = this.stop;
    this.riding = false;
    this.request = null;
    this.run.length = 0;
    this.go('idle');
  }
  private go(phase: Phase) {
    this.phase = phase;
    this.elapsed = 0;
  }
  private doors(t: number) {
    this.bus.doorProgress = ease(t / 1.2);
    this.bus.liftHeight = BUS_PORTAL.floor * (1 - ease((t - 1.2) / 2.4));
    this.bus.doorsOpen = t > 0;
  }
  private berth() {
    const mill = this.stop === 'mill';
    Object.assign(this.bus, mill ? BUS_STOP : MEADOW);
    this.bus.rotation = mill ? Math.PI : 0;
    this.bus.road = 'kerb';
  }
  step(regular: Coach, dt: number, blocked: boolean) {
    if (!(dt > 0 && Number.isFinite(dt))) return;
    const b = this.bus;
    if (!this.active) {
      if (!this.request) return;
      if (regular.visible && (regular.phase < 1.34 || regular.phase > 1.44)) return;
      if (!regular.visible && blocked) return;
      this.borrowed = regular.visible;
      this.stop = 'mill';
      this.finishing = false;
      Object.assign(b, regular);
      if (this.borrowed) this.go('ready');
      else this.go('approach');
    }
    this.elapsed += dt;
    const t = this.elapsed;
    switch (this.phase) {
      case 'approach':
      case 'depart': {
        const arriving = this.phase === 'approach';
        const length = arriving ? BUS_APPROACH_HOURS : BUS_DEPARTURE_HOURS;
        const u = Math.min(1, (t * STANDARD_HOURS_PER_REAL_SECOND) / length);
        Object.assign(
          b,
          sampleCommunityBus(
            6 + (arriving ? BUS_DOORS_OPEN - length : BUS_DOORS_CLOSE) + length * u
          )
        );
        if (u === 1) {
          if (arriving) {
            this.berth();
            this.doors(0);
            this.go('opening');
          } else this.go('idle');
        }
        break;
      }
      case 'opening':
        this.doors(t);
        if (t >= stroke) this.go(this.riding ? 'exit' : 'ready');
        break;
      case 'ready':
      case 'dwell':
        if (this.request === this.stop) {
          this.run = planBoarding(this.stop, this.waitingX, this.waitingZ);
          this.threshold = crossingLength(this.stop);
          this.sampleApproach(0);
          this.request = null;
          this.riding = true;
          this.transfer = 0;
          this.finishing = false;
          this.go('board');
        } else if (this.phase === 'ready' || this.request || t >= 8) {
          if (this.stop === 'mill' && !this.request && this.borrowed) this.go('idle');
          else {
            this.finishing = this.stop === 'mill' && !this.request;
            this.go('close');
          }
        }
        break;
      case 'board': {
        // Leaving the view cancels the passenger, not the on-road vehicle.
        if (!this.riding) {
          this.go('close');
          break;
        }
        const end = this.run[this.run.length - 1].end;
        this.sampleApproach(t);
        this.transfer = ease((t - end) / (crossing - 0.8));
        if (t >= end + crossing - 0.8) this.go('close');
        break;
      }
      case 'close':
        this.doors(stroke - t);
        if (t >= stroke) this.go('clearance');
        break;
      case 'clearance':
        // Never claim both lanes while waiting for a truck already on them.
        if (!blocked) {
          this.go(this.finishing ? 'depart' : 'travel');
          b.road = 'turning';
        }
        break;
      case 'travel': {
        const u = Math.min(1, t / legSeconds(this.stop));
        routeLeg(b, this.stop, u);
        if (u === 1) {
          this.stop = opposite(this.stop);
          this.berth();
          this.go('opening');
        }
        break;
      }
      case 'exit':
        this.transfer = 1 - ease(t / crossing);
        if (t >= crossing) {
          if (this.riding) this.released = this.stop;
          this.riding = false;
          this.go('dwell');
        }
        break;
    }
  }
  // Roll straight through the doorway. Turn on the stationary platform,
  // facing forward in transit and out toward the verge before alighting.
  get heading() {
    if (this.phase === 'board') return this.atKerb.yaw;
    const quarter = Math.PI / 2;
    const angle =
      this.phase === 'close'
        ? quarter * (1 - ease(this.elapsed / 2.4))
        : this.phase === 'opening'
          ? -quarter * ease((this.elapsed - 1.2) / 2.4)
          : this.phase === 'exit'
            ? -quarter
            : 0;
    return this.bus.rotation + angle;
  }
  rider(out: { x: number; y: number; z: number }, eye: number) {
    const b = this.bus,
      a = this.transfer;
    const pad = this.phase === 'board' ? this.atKerb : this.stop === 'mill' ? millPad : meadowPad;
    const x = BUS_PORTAL.x + BUS_PORTAL.bayTravel;
    const c = Math.cos(b.rotation),
      s = Math.sin(b.rotation);
    out.x = pad.x + (b.x + c * x + s * BUS_PORTAL.z - pad.x) * a;
    out.z = pad.z + (b.z - s * x + c * BUS_PORTAL.z - pad.z) * a;
    // Take up the last 2 mm before the leading caster finds the tread.
    out.y =
      eye +
      liftSurfaceY(b.liftHeight) +
      (SITE_LAYOUT.datum.terrain - LIFT_SILL) * (1 - ease(a / 0.12));
  }
}
