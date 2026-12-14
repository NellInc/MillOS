import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createColorDataTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';
import { type SpoutRoute, SPOUT_PIPE_RADIUS } from './spoutRoutes';
import { type PortReading } from './spoutTraffic';

const HALF_LENGTH = 0.59;
const CUT_HEIGHT = 2 * HALF_LENGTH - 0.036;

export interface SightPort extends PortReading {
  readonly route: SpoutRoute;
  readonly position: THREE.Vector3;
  readonly scale: number;
  readonly machineId: string;
  readonly soundId: string;
}

// Replace ONLY the first straight above a port. The original sweep has one
// ring at each end of a straight. Keep every elbow, tangent, and the transport
// path itself intact, including the lengths in saved manifests.
export function fitSightPort(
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
  if (elbow.x !== end.x || elbow.z !== end.z || elbow.y - end.y < 2 * HALF_LENGTH + 0.02)
    return null;
  if (open) {
    const p = steel.getAttribute('position');
    const width = steel.parameters.radialSegments + 1;
    const first = lift ? 0 : p.count - width;
    for (let i = first; i < first + width; i++) p.setY(i, end.y + CUT_HEIGHT);
  }
  const position = end.clone();
  position.y += HALF_LENGTH;
  const machineId = lift ? route.fromMachineId : route.toMachineId;
  return {
    route,
    position,
    scale: radius / SPOUT_PIPE_RADIUS,
    machineId,
    soundId: 'spout-' + route.family + '-' + machineId,
    kgPerSecond: 0,
    maizeFraction: 0,
  };
}

// Cast and turned sockets with compression gaskets and brass tie-rod ends.
// One vertex-coloured instance per complete cage, including the fasteners.
function inspectionCage() {
  const parts: THREE.BufferGeometry[] = [];
  function add(g: THREE.BufferGeometry, hex: string) {
    const c = new THREE.Color(hex);
    const color = new THREE.BufferAttribute(
      new Float32Array(g.getAttribute('position').count * 3),
      3
    );
    for (let i = 0; i < color.count; i++) color.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute('color', color);
    parts.push(g);
  }
  for (const top of [false, true]) {
    const turn = top ? Math.PI : 0;
    function ring(hex: string, profile: [number, number][]) {
      add(
        new THREE.LatheGeometry(
          profile.map(([r, y]) => new THREE.Vector2(r, y)),
          16
        ).rotateX(turn),
        hex
      );
    }
    ring('#245861', [
      [0.178, -0.59],
      [0.19, -0.577],
      [0.19, -0.524],
      [0.207, -0.492],
      [0.25, -0.473],
      [0.264, -0.455],
      [0.264, -0.418],
      [0.248, -0.407],
      [0.156, -0.407],
      [0.151, -0.419],
      [0.151, -0.58],
      [0.178, -0.59],
    ]);
    ring('#ddb170', [
      [0.189, -0.568],
      [0.199, -0.562],
      [0.199, -0.536],
      [0.19, -0.53],
    ]);
    ring('#cb903e', [
      [0.263, -0.453],
      [0.268, -0.449],
      [0.268, -0.436],
      [0.263, -0.432],
    ]);
    ring('#253339', [
      [0.14, -0.409],
      [0.19, -0.409],
      [0.19, -0.374],
      [0.175, -0.365],
      [0.14, -0.365],
      [0.14, -0.409],
    ]);
    ring('#b9c3be', [
      [0.189, -0.397],
      [0.199, -0.393],
      [0.199, -0.384],
      [0.189, -0.38],
    ]);
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) * Math.PI) / 2;
      const x = 0.224 * Math.cos(a),
        z = 0.224 * Math.sin(a);
      if (!top)
        add(
          new THREE.CylinderGeometry(0.012, 0.012, 0.871, 8, 1, true).translate(x, 0, z),
          '#c3caca'
        );
      add(
        new THREE.CylinderGeometry(0.027, 0.027, 0.046, 6).translate(x, top ? 0.493 : -0.493, z),
        '#dfaa50'
      );
      add(
        new THREE.CylinderGeometry(0.013, 0.013, 0.014, 6).translate(x, top ? 0.522 : -0.522, z),
        '#7a8586'
      );
    }
  }
  const frame = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return frame;
}

// Four seamless strips: the two cores, then loose kernels and flour at
// their edges. Sparse coverage mips away at distance, leaving the solid
// stream. A single sRGB sample covers every product in the same draw.
function createGristTexture() {
  const n = 128;
  const data = new Uint8Array(n * n * 4 * 4);
  let seed = 42;
  const unit = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pixel = (band: number, x: number, y: number, value: number, alpha = 255) => {
    const i = 4 * (4 * n * ((y + n) % n) + band * n + ((x + n) % n));
    data[i] = data[i + 1] = data[i + 2] = Math.min(255, value);
    data[i + 3] = alpha;
  };
  for (let x = 0; x < n; x++)
    for (let y = 0; y < n; y++) {
      pixel(0, x, y, 105);
      // Powder has fine strata rather than an embossed whole-kernel texture.
      const a = (2 * Math.PI * x) / n,
        b = (2 * Math.PI * y) / n;
      pixel(
        1,
        x,
        y,
        220 + 12 * Math.sin(5 * a + 2 * b) + 9 * Math.sin(14 * a - 3 * b) + 22 * unit()
      );
      pixel(2, x, y, 220, 0);
      pixel(3, x, y, 246, 0);
    }
  for (const band of [0, 2, 3]) {
    const count = band === 0 ? 2650 : band === 2 ? 98 : 175;
    for (let i = 0; i < count; i++) {
      const cx = unit() * n,
        cy = unit() * n,
        slant = (unit() - 0.5) * 0.67;
      const light = band === 0 ? 178 + unit() * 70 : 214 + unit() * 41;
      for (let y = -3; y <= 3; y++)
        for (let x = -3; x <= 3; x++) {
          const u = (Math.floor(cx) + x - cx + slant * y) / (band === 3 ? 0.74 : 1.28);
          const v = (Math.floor(cy) + y - cy) / (band === 3 ? 1.8 : 2.65);
          const edge = 1 - u * u - v * v;
          if (edge <= 0) continue;
          pixel(
            band,
            Math.floor(cx) + x,
            Math.floor(cy) + y,
            light * (0.74 + 0.34 * edge - 0.15 * u - (Math.abs(u) < 0.12 ? 0.15 : 0))
          );
        }
    }
  }
  return createColorDataTexture(data, n * 4, n);
}

const INSPECTION_FRAME = inspectionCage();
const FRAME_FINISH = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.49,
    roughness: 0.32,
    envMapIntensity: 1.42,
  }),
  'metal',
  { indoorBounce: 0.8 }
);
const CLEAR_SLEEVE = new THREE.CylinderGeometry(0.169, 0.169, 0.777, 24, 1, true);
const GLASS_FINISH = new THREE.MeshStandardMaterial({
  color: '#76acb5',
  metalness: 0.18,
  roughness: 0.115,
  envMapIntensity: 2.8,
  opacity: 0.28,
  transparent: true,
  depthWrite: false,
});
function gristStream(count: number) {
  const cores = [false, true].map((loose) => {
    const fall = new THREE.CylinderGeometry(1, 1, 0.79, 16, 8, true);
    const p = fall.getAttribute('position'),
      uv = fall.getAttribute('uv');
    const color = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      const a = 2 * Math.PI * uv.getX(i),
        y = p.getY(i);
      const wave =
        (loose ? 1.11 : 0.86) + 0.034 * Math.sin(a * 5 + 5 * y) + 0.025 * Math.sin(a * 3 - 9 * y);
      p.setX(i, p.getX(i) * wave);
      p.setZ(i, p.getZ(i) * wave);
      // Keep each footprint inside its own strip after linear filtering.
      uv.setXY(
        i,
        (loose ? 2 : 0) + 0.012 + 0.976 * uv.getX(i),
        uv.getY(i) * (loose ? 0.79 : 1) +
          0.018 * Math.cos(3 * a + 3 * y) +
          0.009 * Math.sin(8 * a - 4 * y)
      );
      const ao = 1 - 0.54 * THREE.MathUtils.smoothstep(Math.abs(y), 0.215, 0.395);
      color.setXYZ(i, ao, ao, ao);
    }
    fall.setAttribute('color', color);
    return fall;
  });
  const stream = mergeGeometries(cores, false)!;
  cores.forEach((g) => g.dispose());
  // x picks raw grain or milled product, y offsets the rolling phase by
  // physical port. Removing an empty stream never moves its neighbours.
  stream.setAttribute(
    'gristBand',
    new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2)
  );
  return stream;
}

function gristMaterial(map: THREE.DataTexture) {
  const material = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    alphaTest: 0.52,
    roughness: 0.86,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec2 gristBand;\n' +
      shader.vertexShader
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
     vMapUv.x = (vMapUv.x + gristBand.x) * 0.25;
     vMapUv.y += gristBand.y;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
     transformed.xz *= 0.966 + 0.034 * sin(vMapUv.y * 12.56637061);`
        );
  };
  material.customProgramCacheKey = () => 'millos-grist-stream-v1';
  return material;
}

const wheat = new THREE.Color('#ffd070'),
  corn = new THREE.Color('#ffad27');
const flour = new THREE.Color('#fff5d7'),
  meal = new THREE.Color('#ffdb89');
const colour = new THREE.Color();
const matrix = new THREE.Matrix4();

function setSightStream(mesh: THREE.InstancedMesh, index: number, port: SightPort) {
  const { route, position, kgPerSecond, maizeFraction } = port;
  const grain = route.family === 'intake';
  // Full bore at the installed line rates (kg/s): the mill's 50 on
  // either side of its rolls, 80 on the sifter discharge. Area follows flux.
  const capacity = route.family === 'finished' ? 80 : 50;
  const radius = 0.141 * Math.min(1, Math.sqrt(kgPerSecond / capacity));
  const direction = route.family === 'pneumatic' ? -1 : 1;
  matrix.makeScale(radius, direction, direction * radius);
  mesh.setMatrixAt(index, matrix.setPosition(position));
  mesh.setColorAt(
    index,
    colour.copy(grain ? wheat : flour).lerp(grain ? corn : meal, maizeFraction)
  );
}

export function createSightAssembly(ports: readonly SightPort[]) {
  const frame = new THREE.InstancedMesh(INSPECTION_FRAME, FRAME_FINISH, ports.length);
  const glass = new THREE.InstancedMesh(CLEAR_SLEEVE, GLASS_FINISH, ports.length);
  const map = createGristTexture();
  const product = new THREE.InstancedMesh(
    gristStream(ports.length),
    gristMaterial(map),
    ports.length
  );
  frame.name = 'spout-sight-cages';
  glass.name = 'spout-sight-glass';
  product.name = 'spout-product';
  frame.castShadow = true;
  frame.receiveShadow = product.receiveShadow = true;
  ports.forEach(({ scale, position }, i) => {
    matrix.makeScale(scale, 1, scale).setPosition(position);
    frame.setMatrixAt(i, matrix);
    glass.setMatrixAt(i, matrix);
  });
  // An empty line has zero instances. Do not let its empty bounding sphere
  // cull the first delivery, or the last active port hide a different one.
  frame.computeBoundingSphere();
  product.boundingSphere = frame.boundingSphere!.clone();
  product.count = 0;
  function refresh() {
    let count = 0;
    const bands = product.geometry.getAttribute('gristBand');
    for (let i = 0; i < ports.length; i++) {
      const port = ports[i];
      if (port.kgPerSecond <= 0) continue;
      bands.setXY(count, port.route.family === 'intake' ? 0 : 1, (i * 0.381966) % 1);
      setSightStream(product, count++, port);
    }
    product.count = count;
    if (count === 0) return;
    bands.needsUpdate = true;
    product.instanceMatrix.needsUpdate = true;
    if (product.instanceColor) product.instanceColor.needsUpdate = true;
  }
  function advance(travel: number) {
    // Reversed on the lift by its half-turn. Move one texture transform,
    // with no buffer upload or per-frame traversal of the transport curves.
    if (product.count > 0 && travel > 0) map.offset.y = (map.offset.y + travel) % 1;
  }
  function dispose() {
    frame.dispose();
    glass.dispose();
    product.dispose();
    product.geometry.dispose();
    product.material.dispose();
    map.dispose();
  }
  return { frame, glass, product, refresh, advance, dispose };
}
