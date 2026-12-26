/**
 * Walk people along their real routes against what is really there.
 *
 * `mountSolids` mounts parts of the game the way the game does (fake renderer,
 * no drawing) and keeps the triangles a body could meet. `daySteps` samples a
 * person's whole day from the simulation; `inspectionSteps` sends the engineer
 * to a fault and back. `findRouteHits` lists every place where somebody's body
 * comes within `BODY_RADIUS` of a triangle.
 *
 * It asks the drawn geometry and not a list of boxes, because the things people
 * walked through (a merged bench, a sign post) were on no list.
 *
 * Working if a box dropped on any route is found, and a clear route finds none.
 */
import { Component, Suspense, act, type ReactNode } from 'react';
import * as THREE from 'three';
import { createRoot, extend } from '@react-three/fiber';
import {
  STANDARD_HOURS_PER_REAL_SECOND,
  createCommunityPose,
  followInspection,
  sampleCommunityPerson,
  type CommunityOperationsSnapshot,
  type CommunityPerson,
} from '../simulation/communityLife';

/** A body on foot, plan radius in metres, arms and stride left out. */
export const BODY_RADIUS = 0.2;
/** Half a wheelchair's width over the rims, with a hand's room. */
export const CHAIR_RADIUS = 0.3;
/** What is lower is stepped on or over; what is higher is ducked by nobody. */
const BAND: readonly [number, number] = [0.12, 1.65];
/** On stairs, a ramp or a pad's edge the next tread is meant to be ahead of the shins. */
const CLIMBING_LOW = 0.5;

export interface RouteStep {
  person: string;
  hour: number;
  x: number;
  y: number;
  z: number;
  task: string;
  radius: number;
  /** Going up or down: what is below the knee is the way itself. */
  climbing?: boolean;
}

export interface RouteHit {
  person: string;
  /** The tree path of the mesh, its own name last. */
  solid: string;
  distance: number;
  x: number;
  z: number;
  hour: number;
  task: string;
}

interface Triangles {
  names: string[];
  /** Name index, then the three corners: ten numbers a triangle. */
  data: number[];
}
const WIDTH = 10;
const CELL = 0.5;
const cellKey = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

/** The solids of a mounted scene, looked up by place. */
export class RouteSolids {
  private readonly cells = new Map<number, number[]>();
  constructor(readonly triangles: Triangles) {
    const { data } = triangles;
    const reach = CHAIR_RADIUS + 0.05;
    for (let t = 0; t < data.length; t += WIDTH) {
      const x0 = Math.min(data[t + 1], data[t + 4], data[t + 7]) - reach;
      const x1 = Math.max(data[t + 1], data[t + 4], data[t + 7]) + reach;
      const z0 = Math.min(data[t + 3], data[t + 6], data[t + 9]) - reach;
      const z1 = Math.max(data[t + 3], data[t + 6], data[t + 9]) + reach;
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i += 1)
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j += 1) {
          const key = cellKey(i, j);
          const cell = this.cells.get(key);
          if (cell) cell.push(t);
          else this.cells.set(key, [t]);
        }
    }
  }
  at(x: number, z: number): readonly number[] {
    return this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
  }
  /** Whether anything with this in its path was mounted. */
  has(name: string): boolean {
    return this.triangles.names.some((path) => path.includes(name));
  }
}

/** Every visible triangle under `root`, ground sheets and high work left out. */
export function solidsUnder(root: THREE.Object3D, prefix = ''): Triangles {
  const names: string[] = [];
  const data: number[] = [];
  const v = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const corner = new Float64Array(9);
  root.updateMatrixWorld(true);
  const visit = (object: THREE.Object3D, path: string) => {
    if (!object.visible) return;
    const here = `${path}/${object.name || object.type}`;
    const mesh = object as THREE.InstancedMesh;
    const position = mesh.isMesh ? mesh.geometry?.attributes?.position : undefined;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const seen = materials.some(
      (m) => m && m.visible !== false && !(m.transparent && m.opacity < 0.05)
    );
    if (position && seen) {
      const index = mesh.geometry.index;
      const count = index ? index.count : position.count;
      const range = mesh.geometry.drawRange;
      const end = Math.min(count, range.start + range.count);
      const id = names.length;
      let kept = false;
      for (let n = 0; n < (mesh.isInstancedMesh ? mesh.count : 1); n += 1) {
        if (mesh.isInstancedMesh) {
          mesh.getMatrixAt(n, matrix);
          matrix.premultiply(mesh.matrixWorld);
        } else matrix.copy(mesh.matrixWorld);
        for (let i = range.start; i + 2 < end; i += 3) {
          let x0 = Infinity;
          let x1 = -Infinity;
          let y0 = Infinity;
          let y1 = -Infinity;
          let z0 = Infinity;
          let z1 = -Infinity;
          for (let k = 0; k < 3; k += 1) {
            v.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrix);
            corner[k * 3] = v.x;
            corner[k * 3 + 1] = v.y;
            corner[k * 3 + 2] = v.z;
            x0 = Math.min(x0, v.x);
            x1 = Math.max(x1, v.x);
            y0 = Math.min(y0, v.y);
            y1 = Math.max(y1, v.y);
            z0 = Math.min(z0, v.z);
            z1 = Math.max(z1, v.z);
          }
          if (!Number.isFinite(x0 + x1 + y0 + y1 + z0 + z1)) continue;
          if (y1 < 0.05 || y0 > 12) continue;
          // Ground sheets, decks and roofs as broad as a hall are not in anyone's way.
          if (y1 - y0 < 0.3 && (x1 - x0) * (z1 - z0) > 60) continue;
          if ((x1 - x0) * (z1 - z0) > 4000) continue;
          kept = true;
          data.push(id, ...corner);
        }
      }
      if (kept) names.push(here);
    }
    for (const child of object.children) visit(child, here);
  };
  visit(root, prefix);
  return { names, data };
}

/** Plan distance from (x, z) to the part of triangle `t` between two heights. */
function planDistance(data: number[], t: number, x: number, z: number, low: number, high: number) {
  let polygon: number[][] = [
    [data[t + 1], data[t + 2], data[t + 3]],
    [data[t + 4], data[t + 5], data[t + 6]],
    [data[t + 7], data[t + 8], data[t + 9]],
  ];
  for (const [limit, side] of [
    [low, 1],
    [high, -1],
  ]) {
    const kept: number[][] = [];
    for (let i = 0; i < polygon.length; i += 1) {
      const p = polygon[i];
      const q = polygon[(i + 1) % polygon.length];
      const pIn = (p[1] - limit) * side >= 0;
      const qIn = (q[1] - limit) * side >= 0;
      if (pIn) kept.push(p);
      if (pIn !== qIn) {
        const u = (limit - p[1]) / (q[1] - p[1]);
        kept.push([p[0] + (q[0] - p[0]) * u, limit, p[2] + (q[2] - p[2]) * u]);
      }
    }
    polygon = kept;
    if (!polygon.length) return Infinity;
  }
  let nearest = Infinity;
  let turn = 0;
  let inside = true;
  let area = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const p = polygon[i];
    const q = polygon[(i + 1) % polygon.length];
    const ex = q[0] - p[0];
    const ez = q[2] - p[2];
    const px = x - p[0];
    const pz = z - p[2];
    const length = ex * ex + ez * ez;
    const u = length > 0 ? Math.max(0, Math.min(1, (px * ex + pz * ez) / length)) : 0;
    nearest = Math.min(nearest, Math.hypot(px - u * ex, pz - u * ez));
    const cross = ex * pz - ez * px;
    if (length > 1e-10) {
      if (!turn) turn = Math.sign(cross);
      else if (cross * turn < 0) inside = false;
    }
    area += p[0] * q[2] - q[0] * p[2];
  }
  return inside && Math.abs(area) > 1e-6 ? 0 : nearest;
}

/** Everywhere these steps bring a body into something, one line for each person and thing. */
export function findRouteHits(steps: readonly RouteStep[], solids: RouteSolids): RouteHit[] {
  const { data, names } = solids.triangles;
  const worst = new Map<string, RouteHit>();
  for (const step of steps) {
    for (const t of solids.at(step.x, step.z)) {
      const low = step.y + (step.climbing ? CLIMBING_LOW : BAND[0]);
      const distance = planDistance(data, t, step.x, step.z, low, step.y + BAND[1]);
      if (distance >= step.radius) continue;
      const key = `${step.person}|${data[t]}|${Math.round(step.x / 3)},${Math.round(step.z / 3)}`;
      const known = worst.get(key);
      if (known && known.distance <= distance) continue;
      worst.set(key, {
        person: step.person,
        solid: names[data[t]],
        distance,
        x: step.x,
        z: step.z,
        hour: step.hour,
        task: step.task,
      });
    }
  }
  return [...worst.values()].sort(
    (a, b) => a.person.localeCompare(b.person) || a.distance - b.distance
  );
}

/** A hit as one readable line. */
export const describeHit = (hit: RouteHit) =>
  `${hit.person} ${hit.distance.toFixed(2)} m from ${hit.solid} at (${hit.x.toFixed(2)}, ` +
  `${hit.z.toFixed(2)}), ${hit.hour.toFixed(3)} h, "${hit.task}"`;

/** Something a route is meant to touch, and why. A new row needs a reason somebody can check. */
export interface MeantContact {
  person?: string;
  /** Part of the solid's path. */
  solid: string;
  /** Only within half a metre of here, x and z. */
  at?: readonly [number, number];
  why: string;
}
export const withoutMeant = (hits: readonly RouteHit[], meant: readonly MeantContact[]) =>
  hits.filter(
    (hit) =>
      !meant.some(
        ({ person, solid, at }) =>
          (!person || hit.person.startsWith(person)) &&
          hit.solid.includes(solid) &&
          (!at || Math.hypot(hit.x - at[0], hit.z - at[1]) < 0.5)
      )
  );

const STEP_HOURS = STANDARD_HOURS_PER_REAL_SECOND / 10;

/** A person's whole day on foot, a step each tenth of a second, repeats left out. */
export function daySteps(person: CommunityPerson, from = 0, to = 24): RouteStep[] {
  const pose = createCommunityPose();
  const steps: RouteStep[] = [];
  const seen = new Set<string>();
  const radius = person.mobility === 'wheelchair' ? CHAIR_RADIUS : BODY_RADIUS;
  let level = NaN;
  for (let hour = from; hour < to; hour += STEP_HOURS) {
    sampleCommunityPerson(person, hour, pose);
    if (!pose.visible || pose.aboard) continue;
    // Somebody on their seat, or getting on or off it, touches it by design.
    const wheels = person.mobility === 'wheelchair';
    if ((pose.seated && !wheels) || (pose.seat && !wheels)) continue;
    const [x, y, z] = pose.position;
    const climbing = Math.abs(y - level) > 0.004;
    level = y;
    const key = `${Math.round(x * 20)},${Math.round(z * 20)},${Math.round(y * 5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    steps.push({ person: person.id, hour, x, y, z, task: pose.task, radius, climbing });
  }
  return steps;
}

/** The engineer called to a fault on `machineId` during a whole duty, there and back. */
export function inspectionSteps(engineer: CommunityPerson, machineId: string): RouteStep[] {
  const pose = createCommunityPose();
  const operations = {
    machines: [],
    workOrders: [{ machineId, phase: 'diagnosed' }],
    batches: [],
    bakeryStocked: true,
  } as unknown as CommunityOperationsSnapshot;
  const steps: RouteStep[] = [];
  const start = -engineer.phase;
  let level = NaN;
  for (let hour = start; hour < start + 4; hour += STEP_HOURS) {
    sampleCommunityPerson(engineer, hour, pose);
    followInspection(engineer, pose, operations, hour, STEP_HOURS);
    if (!pose.inspectionTrip) continue;
    const [x, y, z] = pose.position;
    const climbing = Math.abs(y - level) > 0.004;
    level = y;
    steps.push({
      person: `${engineer.id} to ${machineId}`,
      hour,
      x,
      y,
      z,
      task: pose.task,
      radius: BODY_RADIUS,
      climbing,
    });
  }
  return steps;
}

const noop = () => {};
const quiet = <T extends object>(base: T): T =>
  new Proxy(base, {
    get: (target, key) =>
      key in target
        ? target[key as keyof T]
        : typeof key === 'symbol' || key === 'then'
          ? undefined
          : noop,
    set: (target, key, value) => {
      target[key as keyof T] = value;
      return true;
    },
  });

function silentRenderer(canvas: HTMLCanvasElement) {
  const size = (v: THREE.Vector2) => v.set(300, 200);
  return quiet({
    domElement: canvas,
    isWebGLRenderer: true,
    getPixelRatio: () => 1,
    getSize: size,
    getDrawingBufferSize: size,
    getRenderTarget: () => null,
    getClearColor: (c: THREE.Color) => c,
    getClearAlpha: () => 1,
    getContext: () =>
      quiet({
        getExtension: () => null,
        getParameter: () => 4096,
        getContextAttributes: () => ({}),
      }),
    capabilities: { isWebGL2: true, getMaxAnisotropy: () => 8, maxTextures: 16 },
    extensions: { has: () => false, get: () => null, init: noop },
    properties: { get: () => ({}), has: () => false, remove: noop },
    info: { render: {}, memory: {}, programs: [], reset: noop },
    shadowMap: { enabled: true, type: 2, autoUpdate: true, needsUpdate: false },
    xr: quiet({ enabled: false, isPresenting: false, getSession: () => null }),
    compileAsync: async () => {},
  }) as unknown as THREE.WebGLRenderer;
}

class Boundary extends Component<
  { children: ReactNode; onError: (error: Error) => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Mount each part and return the solids of all of them. `errors` names a part
 * that threw or never arrived; a test must read it, or it checks an empty hall.
 */
export async function mountSolids(
  parts: Record<string, ReactNode>,
  { calmTurns = 12, turnMs = 25 } = {}
): Promise<{ solids: RouteSolids; errors: string[] }> {
  extend(THREE as unknown as Parameters<typeof extend>[0]);
  const names: string[] = [];
  const data: number[] = [];
  const errors: string[] = [];
  for (const [name, part] of Object.entries(parts)) {
    const canvas = document.createElement('canvas');
    const root = createRoot(canvas);
    await root.configure({
      gl: silentRenderer(canvas),
      frameloop: 'never',
      size: { width: 300, height: 200, top: 0, left: 0 },
    });
    let store!: ReturnType<typeof root.render>;
    await act(async () => {
      store = root.render(
        <Boundary onError={(error) => errors.push(`${name}: ${error.message}`)}>
          <Suspense fallback={null}>{part}</Suspense>
        </Boundary>
      );
    });
    let last = -1;
    for (let calm = 0, turn = 0; calm < calmTurns && turn < 2000; turn += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, turnMs));
      });
      let count = 0;
      store.getState().scene.traverse(() => (count += 1));
      calm = count === last && count > 1 ? calm + 1 : 0;
      if (count <= 1 && turn > 400) break;
      last = count;
    }
    const found = solidsUnder(store.getState().scene, name);
    if (!found.names.length) errors.push(`${name}: nothing mounted`);
    const base = names.length;
    names.push(...found.names);
    for (let t = 0; t < found.data.length; t += WIDTH) found.data[t] += base;
    for (const value of found.data) data.push(value);
    await act(async () => root.unmount());
  }
  return { solids: new RouteSolids({ names, data }), errors };
}
