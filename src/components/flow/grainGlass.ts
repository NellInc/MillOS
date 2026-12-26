import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MILL_BANKS_ON } from '../../constants/millBank';
import { millOn } from '../../constants/millFinish';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';
import {
  createStockMaterial,
  STOCK_METRES,
  STOCK_STRIP,
  stockPicture,
  stockRunAttribute,
} from './grainPicture';
import type { SightPort } from './spoutSightGlass';
import { type SpoutRoute, SPOUT_PIPE_RADIUS } from './spoutRoutes';

/**
 * THE LONG GLASSES (B3): 1.7 m of clear pipe at each working end, in place of
 * the 1.18 m sight glasses. Wheat comes down into the mills, meal goes up from
 * them, flour comes down to the packers, each as itself.
 *
 * Same ports, same readings and the same paths as before: only the length of
 * steel that is cut away differs. With banks the lift glass starts above the
 * trunk along their backs, which would hide its lower third.
 */
export const GRAIN_GLASS_LENGTH = 1.7;
const HALF = GRAIN_GLASS_LENGTH / 2;
/** Clear glass between the two sockets. */
const CLEAR = 1.36;
const BORE = 0.156;
export const LIFT_GLASS_FOOT = MILL_BANKS_ON ? 0.41 : 0;

/**
 * How the stock stands in the glass: the packed core's share of the bore, how far that
 * swells, and the small lamp on it.
 */
// ART finMills: the second set goes when finMills is on for good
const COLUMN = millOn(2)
  ? { core: 0.93, swell: 0.5, lamp: 0.05, brass: '#a1854c' }
  : { core: 0.74, swell: 1, lamp: 0.26, brass: '#d9a552' };

/** Cut a run's last straight open at its working end, and say where the glass stands. */
export function fitGrainGlass(
  route: SpoutRoute,
  radius: number,
  steel: THREE.TubeGeometry,
  open: boolean
): SightPort | null {
  const lift = route.family === 'pneumatic';
  const stem = lift ? route.curve.curves[0] : route.curve.curves.at(-1);
  if (!(stem instanceof THREE.LineCurve3)) return null;
  const end = lift ? stem.v1 : stem.v2;
  const elbow = lift ? stem.v2 : stem.v1;
  const foot = lift ? LIFT_GLASS_FOOT : 0;
  if (elbow.x !== end.x || elbow.z !== end.z) return null;
  if (elbow.y - end.y < foot + GRAIN_GLASS_LENGTH + 0.02) return null;
  if (open) {
    const p = steel.getAttribute('position');
    const width = steel.parameters.radialSegments + 1;
    const first = lift ? 0 : p.count - width;
    for (let i = first; i < first + width; i++)
      p.setY(i, end.y + foot + GRAIN_GLASS_LENGTH - 0.018);
  }
  const machineId = lift ? route.fromMachineId : route.toMachineId;
  return {
    route,
    position: new THREE.Vector3(end.x, end.y + foot + HALF, end.z),
    scale: radius / SPOUT_PIPE_RADIUS,
    machineId,
    soundId: 'spout-' + route.family + '-' + machineId,
    kgPerSecond: 0,
    maizeFraction: 0,
  };
}

/** Two turned sockets, a waist ring and four tie rods, in one paint. */
export function createGlassCageGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const ring = (profile: [number, number][], colour: string, flip: boolean, sides = 14) => {
    const points = profile.map(([r, y]) => new THREE.Vector2(r, flip ? -y : y));
    if (flip) points.reverse();
    g.add(new THREE.LatheGeometry(points, sides), colour);
  };
  for (const top of [false, true]) {
    ring(
      [
        [0.172, -HALF],
        [0.196, -HALF + 0.012],
        [0.196, -HALF + 0.07],
        [0.252, -HALF + 0.1],
        [0.252, -HALF + 0.145],
        [0.2, -HALF + 0.152],
        [0.2, -CLEAR / 2 + 0.006],
        [0.166, -CLEAR / 2 + 0.01],
      ],
      '#245861',
      top
    );
    ring(
      [
        [0.25, -HALF + 0.108],
        [0.262, -HALF + 0.112],
        [0.262, -HALF + 0.133],
        [0.25, -HALF + 0.137],
      ],
      COLUMN.brass,
      top
    );
    const sign = top ? 1 : -1;
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) * Math.PI) / 2;
      g.add(
        new THREE.CylinderGeometry(0.024, 0.024, 0.04, 6).translate(
          0.222 * Math.cos(a),
          sign * (HALF - 0.17),
          0.222 * Math.sin(a)
        ),
        COLUMN.brass
      );
    }
  }
  // Halfway up a clip holds the rods off the glass.
  ring(
    [
      [0.172, -0.018],
      [0.182, -0.018],
      [0.182, 0.018],
      [0.172, 0.018],
    ],
    '#b98a3e',
    false
  );
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) * Math.PI) / 2;
    const [x, z] = [0.222 * Math.cos(a), 0.222 * Math.sin(a)];
    g.add(
      new THREE.CylinderGeometry(0.011, 0.011, 2 * HALF - 0.34, 5, 1, true).translate(x, 0, z),
      '#c3caca'
    );
    g.beam([x * 0.8, 0, z * 0.8], [x, 0, z], 0.02, '#b98a3e');
  }
  return g.finish({ keepIndices: true });
}

/**
 * A pipe's worth of moving stock: a slim packed core, and clumps of grain loose
 * round it that brush the glass, so its edge is ragged and runs with the stock.
 * The picture goes twice round, which keeps a grain the size it has behind the
 * mill's own windows. `stockRun.x` is the core's strip; the loose skin wears the
 * strip three along (`STOCK_STRIP`).
 */
export function createStockColumnGeometry(): THREE.BufferGeometry {
  const layers = [false, true].map((loose) => {
    const position: number[] = [];
    const normal: number[] = [];
    const colour: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const rows = 7;
    const around = 6;
    const turns = 2;
    for (let t = 0; t < turns; t++)
      for (let row = 0; row <= rows; row++)
        for (let i = 0; i <= around; i++) {
          const a = ((t + i / around) * Math.PI * 2) / turns;
          const y = (row / rows - 0.5) * CLEAR;
          const swell =
            COLUMN.swell * (0.045 * Math.sin(a * 3 + 5.2 * y) + 0.03 * Math.sin(a * 2 - 8 * y));
          const r = loose ? 1.045 : COLUMN.core + swell;
          position.push(Math.sin(a) * r, y, Math.cos(a) * r);
          normal.push(Math.sin(a), 0, Math.cos(a));
          // In the sockets' shade at both ends.
          const shade = 1 - 0.5 * THREE.MathUtils.smoothstep(Math.abs(y), CLEAR * 0.36, CLEAR / 2);
          colour.push(shade, shade, shade);
          uv.push(
            (loose ? 3 : 0) + 0.012 + (0.976 * i) / around,
            (y / STOCK_METRES.down) * (loose ? 0.8 : 1)
          );
        }
    const wide = around + 1;
    for (let t = 0; t < turns; t++)
      for (let row = 0; row < rows; row++)
        for (let i = 0; i < around; i++) {
          const a = t * wide * (rows + 1) + row * wide + i;
          index.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
        }
    const layer = new THREE.BufferGeometry().setIndex(index);
    layer.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    layer.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    layer.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    layer.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return layer;
  });
  const column = mergeGeometries(layers, false)!;
  layers.forEach((layer) => layer.dispose());
  return column;
}

const STRIP = {
  intake: STOCK_STRIP.wheat,
  pneumatic: STOCK_STRIP.meal,
  finished: STOCK_STRIP.flour,
} as const;
/** Metres a second at the line's standard rate: down by weight, up on the lift's air. */
const SPEED = { intake: 1, pneumatic: -1.15, finished: 0.85 } as const;
/** Full bore at the installed line rates, kg/s: a mill's 50 on either side of it, a sifter's 80. */
const CAPACITY = { intake: 50, pneumatic: 50, finished: 80 } as const;
const PLAIN = new THREE.Color('#ffffff');
const MAIZE = new THREE.Color('#ffdc84');
const _colour = new THREE.Color();
const _matrix = new THREE.Matrix4();

/** How much of the bore a flow fills: a trickle still shows, a full line fills it. */
export const stockWidth = (kgPerSecond: number, capacity: number) =>
  kgPerSecond > 0 ? BORE * (0.62 + 0.38 * Math.min(1, Math.sqrt(kgPerSecond / capacity))) : 0;

/** The cages, their glass and what runs in them: the shape `SpoutingSystem` already drives. */
export function createGrainGlasses(ports: readonly SightPort[]) {
  const cage = createGlassCageGeometry();
  const cageFinish = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.49,
      roughness: 0.32,
      envMapIntensity: 1.42,
    }),
    'metal',
    { indoorBounce: 0.8 }
  );
  const sleeve = new THREE.CylinderGeometry(0.169, 0.169, CLEAR, 20, 1, true);
  const glassFinish = new THREE.MeshStandardMaterial({
    color: '#cfe4e4',
    metalness: 0.1,
    roughness: 0.1,
    envMapIntensity: 1.7,
    opacity: 0.13,
    transparent: true,
    depthWrite: false,
  });
  const column = createStockColumnGeometry();
  const run = stockRunAttribute(ports.length);
  column.setAttribute('stockRun', run);
  const stock = createStockMaterial(stockPicture(), { lamp: COLUMN.lamp });
  const frame = new THREE.InstancedMesh(cage, cageFinish, ports.length);
  const glass = new THREE.InstancedMesh(sleeve, glassFinish, ports.length);
  const product = new THREE.InstancedMesh(column, stock, ports.length);
  frame.name = 'spout-sight-cages';
  glass.name = 'spout-sight-glass';
  product.name = 'spout-product';
  frame.castShadow = true;
  frame.receiveShadow = product.receiveShadow = true;
  product.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const widths = new Float32Array(ports.length);
  ports.forEach(({ scale, position, route }, i) => {
    _matrix.makeScale(scale, 1, scale).setPosition(position);
    frame.setMatrixAt(i, _matrix);
    glass.setMatrixAt(i, _matrix);
    product.setMatrixAt(i, _matrix.makeScale(0, 0, 0));
    product.setColorAt(i, PLAIN);
    run.setXY(i, STRIP[route.family], (i * 0.381966) % 1);
  });
  frame.computeBoundingSphere();
  product.boundingSphere = frame.boundingSphere!.clone();
  let settling = true;
  /** Until the first frame is over: glasses made in the middle of a delivery are already full. */
  let fresh = true;

  /** Bring every column `seconds` nearer to what its pipe carries. */
  function fill(seconds: number) {
    settling = false;
    ports.forEach((port, i) => {
      const aim = stockWidth(port.kgPerSecond, CAPACITY[port.route.family]);
      const left = aim - widths[i];
      if (left === 0) return;
      const step = (left > 0 ? 0.55 : 0.12) * seconds;
      widths[i] = Math.abs(left) <= step ? aim : widths[i] + Math.sign(left) * step;
      settling ||= widths[i] !== aim;
      // Under half a pipe the thread breaks: it is gone, not a wire down the middle.
      const r = widths[i] < BORE * 0.3 ? 0 : widths[i];
      _matrix.makeScale(r, r > 0 ? 1 : 0, r).setPosition(port.position);
      product.setMatrixAt(i, _matrix);
    });
    product.instanceMatrix.needsUpdate = true;
  }
  function refresh() {
    settling = true;
    if (fresh) fill(Infinity);
    ports.forEach(({ maizeFraction, kgPerSecond }, i) => {
      if (kgPerSecond > 0) product.setColorAt(i, _colour.copy(PLAIN).lerp(MAIZE, maizeFraction));
    });
    if (product.instanceColor) product.instanceColor.needsUpdate = true;
  }
  /**
   * `seconds` of running at the line's own rate since the last frame, 0 while it is held.
   * For reduced motion (`moving` false) the glasses fill and empty, and the grain in them stands.
   */
  function advance(seconds: number, moving = true) {
    fresh = false;
    if (!(seconds > 0)) return;
    // A glass fills as the first of a delivery reaches it, and thins out after the last.
    if (settling) fill(Math.min(seconds, 0.1));
    if (!moving) return;
    for (let i = 0; i < ports.length; i++) {
      if (widths[i] === 0) continue;
      const fallen = (SPEED[ports[i].route.family] * seconds) / STOCK_METRES.down;
      run.setY(i, (run.getY(i) + fallen + 1) % 1);
    }
    run.needsUpdate = true;
  }
  function dispose() {
    for (const mesh of [frame, glass, product]) mesh.dispose();
    for (const geometry of [cage, sleeve, column]) geometry.dispose();
    for (const material of [cageFinish, glassFinish, stock]) material.dispose();
  }
  return { frame, glass, product, refresh, advance, dispose };
}
