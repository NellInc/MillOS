/**
 * The emergency pull cord along a conveyor (art entry B10): a round red cord
 * that hangs a little between its switches, runs through an eye on each and is
 * made off at both ends with a tensioner. It was one straight square bar.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

export const PULL_CORD = { radius: 0.0085, sagPerMetre: 0.007, segments: 6 } as const;

type Point = readonly [number, number, number];

/** Centre line from switch to switch: a shallow parabola in each span. */
export function pullCordPath(switches: readonly Point[]): THREE.Vector3[] {
  const path: THREE.Vector3[] = [];
  switches.forEach((to, i) => {
    if (i === 0) {
      path.push(new THREE.Vector3(...to));
      return;
    }
    const from = new THREE.Vector3(...switches[i - 1]);
    const end = new THREE.Vector3(...to);
    const sag = from.distanceTo(end) * PULL_CORD.sagPerMetre;
    for (let k = 1; k <= PULL_CORD.segments; k += 1) {
      const t = k / PULL_CORD.segments;
      const point = from.clone().lerp(end, t);
      point.y -= sag * 4 * t * (1 - t);
      path.push(point);
    }
  });
  return path;
}

/** A chain of straight pieces: a `Curve`, so the tube takes its rings at the points given. */
class Chain extends THREE.Curve<THREE.Vector3> {
  constructor(private readonly points: readonly THREE.Vector3[]) {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const at = THREE.MathUtils.clamp(t, 0, 1) * (this.points.length - 1);
    const i = Math.min(Math.floor(at), this.points.length - 2);
    return target.lerpVectors(this.points[i], this.points[i + 1], at - i);
  }
  override getPointAt(u: number, target?: THREE.Vector3): THREE.Vector3 {
    return this.getPoint(u, target);
  }
  override getTangentAt(u: number, target = new THREE.Vector3()): THREE.Vector3 {
    const step = 0.4 / (this.points.length - 1);
    const from = this.getPoint(u - step);
    return this.getPoint(u + step, target)
      .sub(from)
      .normalize();
  }
}

export function addPullCord(
  g: PlotGeometry,
  switches: readonly Point[],
  { cord, steel }: { readonly cord: string; readonly steel: string }
): void {
  const path = pullCordPath(switches);
  const chain = new Chain(path);
  g.add(new THREE.TubeGeometry(chain, path.length - 1, PULL_CORD.radius, 6, false), cord);
  const along = path[path.length - 1].clone().sub(path[0]).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), along);
  for (const at of switches) {
    g.add(
      new THREE.TorusGeometry(0.023, 0.006, 3, 8).applyQuaternion(turn).translate(...at),
      steel
    );
  }
  const upright = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
  for (const [end, inward] of [
    [path[0], 1],
    [path[path.length - 1], -1],
  ] as const) {
    const centre = end.clone().addScaledVector(along, 0.26 * inward);
    centre.y -= 0.006;
    g.add(
      new THREE.CylinderGeometry(0.017, 0.017, 0.17, 6)
        .applyQuaternion(upright)
        .translate(centre.x, centre.y, centre.z),
      steel
    );
  }
}
