import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { FLOOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import {
  getMachineAssemblyScale,
  SITE_LAYOUT,
  PROCESS_GALLERY_POST_X,
  MILL_BASE_PLATE_SCALE,
  PACKER_BASE_PLATE_SCALE,
} from '../../constants/siteLayout';
import { isPostProcessingActive, useGraphicsStore } from '../../stores/graphicsStore';
import { MachineType, type MachineData } from '../../types';
import {
  buildGalleryDeck,
  buildProcessPads,
  GALLERY_THROAT_HALF,
  HALL_PROPS,
  HALL_PROP_SIZE,
} from '../infrastructure/hallDressingLayout';
import { SIFTER_SUSPENSION } from './sifterSuspension';
import { MILL_BANK, MILL_BANKS_ON } from '../../constants/millBank';
import { OLD_MILL_FEET } from '../../constants/oldMillLayout';
import { artOn } from '../../runtime/artSwitches';
import { floorOn } from '../../constants/floorFinish';
import { DEEP_TONE, floorContacts, PROP_CONTACT } from './floorContacts';

type Footprint = Pick<MachineData, 'position' | 'size' | 'type'>;

// A tight occlusion seam and a much broader sky-occlusion lobe. Bake both
// into vertex alpha, so a machine costs no texture, light, depth tap or
// per-frame update. The final ring goes fully transparent before its edge.
const falloff = [
  [-0.03, 0.69],
  [0.02, 0.56],
  [0.15, 0.36],
  [0.46, 0.145],
  [1, 0],
] as const;

// Machine anchors are simulation datums, not the surfaces receiving shadow.
// Keep the local geometry usable in isolation; only the live assembly knows
// which concrete plinths, benches and steel posts surround each footprint.
export function machineContactGeometry(machines: readonly Footprint[]) {
  return buildContacts(machines, []);
}
export function installedContactGeometry(machines: readonly Footprint[]) {
  return buildContacts(machines, buildProcessPads());
}

function buildContacts(machines: readonly Footprint[], slabs: ReturnType<typeof buildProcessPads>) {
  const vertices: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  function pad(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    reach: number,
    round = false,
    strength = 1,
    yaw = 0,
    throat = 0
  ) {
    const segments = round ? 32 : strength !== 1 ? 8 : 16;
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    const slab = slabs.find(
      ({ position: p, scale: s }) =>
        Math.abs(x - p[0]) < s[0] * 0.5 && Math.abs(z - p[2]) < s[2] * 0.5
    );
    if (slab) {
      y = Math.max(y, slab.position[1] + slab.scale[1] * 0.5);
      // Shorten the penumbra at the end bins rather than casting it in
      // mid-air beyond the edge of the pad.
      const freeX =
        slab.scale[0] * 0.5 -
        Math.abs(x - slab.position[0]) -
        (w * Math.abs(cos) + d * Math.abs(sin)) * 0.5;
      const freeZ =
        slab.scale[2] * 0.5 -
        Math.abs(z - slab.position[2]) -
        (d * Math.abs(cos) + w * Math.abs(sin)) * 0.5;
      reach = Math.min(reach, Math.max(0.025, Math.min(freeX, freeZ) - 0.02));
    }
    const base = vertices.length / 3;
    const tone = strength > 1 ? DEEP_TONE : ([1, 1, 1] as const);
    // Contact attenuation shares the wear layer below safety markings.
    const level = y + FLOOR_LAYERS.wornSecondary;
    // The flat centre of the hanging case's penumbra is pierced by
    // the spout. Join each quadrant to its own corner of the square
    // opening rather than stretching the fan across the void.
    if (throat) {
      for (const side of [1, -1]) {
        vertices.push(
          x + side * throat,
          level,
          z + side * throat,
          x - side * throat,
          level,
          z + side * throat
        );
        colors.push(...tone, 0.69 * strength, ...tone, 0.69 * strength);
      }
    } else {
      vertices.push(x, level, z);
      colors.push(...tone, 0.69 * strength);
    }
    const first = vertices.length / 3;
    const radius = Math.min(w, d) * 0.14;
    for (const [band, [distance, alpha]] of falloff.entries()) {
      const offset = distance * reach;
      for (let i = 0; i < segments; i++) {
        const perCorner = segments / 4;
        const q = Math.floor(i / perCorner);
        const angle = round
          ? (i * 2 * Math.PI) / segments
          : ((q + (i % perCorner) / (perCorner - 1)) * Math.PI) / 2;
        const u = Math.cos(angle),
          v = Math.sin(angle);
        const dx = round
          ? u * (w / 2 + offset)
          : (q === 0 || q === 3 ? 1 : -1) * (w / 2 - radius) + u * (radius + offset);
        const dz = round
          ? v * (d / 2 + offset)
          : (q < 2 ? 1 : -1) * (d / 2 - radius) + v * (radius + offset);
        vertices.push(x + dx * cos + dz * sin, level, z + dz * cos - dx * sin);
        colors.push(...tone, alpha * strength);
        const start = first + band * segments;
        const a = start + i,
          b = start + ((i + 1) % segments);
        if (!band) {
          const inner = throat ? base + q : base;
          indices.push(inner, b, a);
          if (throat && (i + 1) % perCorner === 0) indices.push(inner, base + ((q + 1) % 4), b);
        } else indices.push(a - segments, b, a, a - segments, b - segments, b);
      }
    }
  }
  for (const machine of machines) {
    const [x, y, z] = machine.position;
    const [sx, sy, sz] = getMachineAssemblyScale(machine);
    if (machine.type === MachineType.SILO) {
      // The base collar is 2.35 authored metres in radius.
      pad(x, y, z, 4.7 * sx, 4.7 * sz, 1.32, true);
    } else if (machine.type === MachineType.PLANSIFTER) {
      // The hung case casts a broad penumbra with daylight at its edges.
      if (slabs.length)
        pad(x, y - 0.15, z, 5.43 * sx, 4.62 * sz, 1.52, false, 0.77, 0, GALLERY_THROAT_HALF);
      // Only the four footplates touch the gallery. Leave daylight under
      // the oscillating sieve stack; the deck sits below its floor anchor.
      for (const { centre, size } of SIFTER_SUSPENSION.gantry) {
        if (centre[1] >= 0) continue;
        pad(
          x + centre[0] * sx,
          y + (centre[1] - size[1] / 2) * sy,
          z + centre[2] * sz,
          size[0] * sx,
          size[2] * sz,
          0.46
        );
      }
    } else if (MILL_BANKS_ON && machine.type === MachineType.ROLLER_MILL) {
      pad(x, y, z, MILL_BANK.plinth.length, MILL_BANK.plinth.depth, 1.12);
      // ART B11: the mill's half of the branch below goes when B11 is on for good
    } else if (machine.type === MachineType.ROLLER_MILL || machine.type === MachineType.PACKER) {
      const plate =
        machine.type === MachineType.ROLLER_MILL ? MILL_BASE_PLATE_SCALE : PACKER_BASE_PLATE_SCALE;
      pad(x, y, z, plate[0] * sx, plate[2] * sz, 1.12);
      if (slabs.length && machine.type === MachineType.ROLLER_MILL)
        pad(x + 3.02 * sx, y, z + 1.8 * sz, 1.47 * sx, 1.56 * sz, 0.53, false, 0.86);
    }
  }
  if (slabs.length) {
    const z = SITE_LAYOUT.factory.zones.sifting;
    // Cosine-weighted solid angle of each deck plate from the receiver.
    // Sample at installation, not per frame or per pixel. The room shader
    // already cuts indirect light under the deck; keep only a soft residual.
    const deck = buildGalleryDeck();
    function corner(u: number, v: number, h: number) {
      const r = Math.hypot(u, h),
        s = Math.hypot(v, h);
      return ((u / r) * Math.atan(v / r) + (v / s) * Math.atan(u / s)) / (2 * Math.PI);
    }
    function occlusion(x: number, y: number, z: number) {
      let sum = 0;
      for (const { position: p, scale: s } of deck) {
        const h = p[1] - s[1] / 2 - y;
        const l = p[0] - s[0] / 2 - x,
          r = l + s[0];
        const a = p[2] - s[2] / 2 - z,
          b = a + s[2];
        sum += corner(r, b, h) - corner(l, b, h) - corner(r, a, h) + corner(l, a, h);
      }
      return sum * 0.46;
    }

    // Split at the milling plinth. Each cell has one height: a sloping
    // triangle would hang in the air and a second layer would blend twice.
    const mill = slabs.find(({ position }) => position[2] === SITE_LAYOUT.factory.zones.milling)!;
    const left = mill.position[0] - mill.scale[0] / 2,
      right = left + mill.scale[0];
    const front = mill.position[2] - mill.scale[2] / 2,
      back = front + mill.scale[2];
    const xs = [
      ...new Set([-33, -29, -25, -21, -17, -12, -6, 0, 6, 12, 17, 21, 25, 29, 33, left, right]),
    ].sort((a, b) => a - b);
    const zs = [
      ...new Set([z - 14, z - 10.5, z - 7, z - 3.5, z, z + 3.5, front, mill.position[2], back]),
    ].sort((a, b) => a - b);
    const samples = new Map<number, number>();
    function at(i: number, j: number, raised: boolean) {
      const key = (j * xs.length + i) * 2 + Number(raised);
      const existing = samples.get(key);
      if (existing !== undefined) return existing;
      const index = vertices.length / 3;
      const level = raised ? mill.position[1] + mill.scale[1] / 2 : 0;
      const edge = !i || !j || i === xs.length - 1 || j === zs.length - 1;
      vertices.push(xs[i], level + FLOOR_LAYERS.wornSecondary, zs[j]);
      colors.push(1, 1, 1, edge ? 0 : occlusion(xs[i], level, zs[j]));
      samples.set(key, index);
      return index;
    }
    for (let j = 1; j < zs.length; j++) {
      for (let i = 1; i < xs.length; i++) {
        const high = zs[j - 1] >= front && zs[j] <= back && xs[i - 1] >= left && xs[i] <= right;
        const a = at(i - 1, j - 1, high),
          b = at(i, j - 1, high),
          c = at(i - 1, j, high),
          d = at(i, j, high);
        // Face each diagonal inwards. A uniform split leaves two wholly
        // transparent corner triangles and cuts the fade off on the bias.
        const leftHalf = xs[i] <= 0;
        const nearHalf = zs[j] <= z;
        if (leftHalf === nearHalf) indices.push(a, c, d, a, d, b);
        else indices.push(a, c, b, b, c, d);
      }
    }

    for (const x of PROCESS_GALLERY_POST_X)
      for (const side of [-1, 1]) pad(x, 0, z + side * 4.8, 0.62, 0.62, 1.04, false, 0.93);
    if (artOn('B20')) for (const foot of OLD_MILL_FEET) pad(...foot);
    if (floorOn(1)) for (const contact of floorContacts()) pad(...contact);
    for (const item of HALL_PROPS) {
      const { halfX, halfZ, height } = HALL_PROP_SIZE[item.kind];
      const open = item.kind === 'partsRack' || item.kind === 'cart' || item.kind === 'palletJack';
      pad(
        item.x,
        item.baseY,
        item.z,
        halfX * 1.92,
        halfZ * 1.92,
        0.49 + 0.31 * height,
        false,
        (open ? 0.56 : 0.8) * (floorOn(1) ? PROP_CONTACT : 1),
        item.rotation
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return geometry;
}

const noHit = () => {};
export function MachineContactShadows({ machines }: { machines: readonly Footprint[] }) {
  const geometry = useMemo(() => installedContactGeometry(machines), [machines]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const strength = useGraphicsStore(({ graphics: g }) =>
    g.perfDebug.disableDepthPolish || g.perfDebug.disableAmbientOcclusion
      ? 0
      : isPostProcessingActive(g) && g.enableAmbientOcclusion
        ? 0.57
        : 0.93
  );
  return (
    <mesh
      name="machine-contact-penumbrae"
      geometry={geometry}
      visible={strength > 0}
      renderOrder={RENDER_ORDER.floorDeposits}
      raycast={noHit}
    >
      <meshBasicMaterial
        transparent
        vertexColors
        depthWrite={false}
        opacity={strength}
        color="#111928"
        polygonOffset
        polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
        polygonOffsetUnits={POLYGON_OFFSET.standard.units}
      />
    </mesh>
  );
}
