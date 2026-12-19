import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MachineType, type MachineData } from '../../types';
import { getMachineAssemblyScale, type Vec3Tuple } from '../../constants/siteLayout';
import type { ProcessInspectionKind } from '../../stores/processInspectionStore';
import { BREAK_ROLL_DIFFERENTIAL } from '../../stores/millingSources';
import { hash } from '../../utils/textureGenerator';
import {
  endOfTravel,
  fineStock,
  heightOverScreen,
  sampleLane,
  STOCK_COUNT,
} from '../../simulation/inspectionSample';

export function machineInspectionKind(
  type: MachineType
): Exclude<ProcessInspectionKind, 'henhouse'> | null {
  switch (type) {
    case MachineType.ROLLER_MILL:
      return 'mill';
    case MachineType.PLANSIFTER:
      return 'sifter';
    case MachineType.PACKER:
      return 'packer';
    case MachineType.SILO:
      return 'silo';
    default:
      return null;
  }
}

type Parts = THREE.BufferGeometry[];

// The drawing and the particles use the same cloth. A fine particle must
// fit inside the gap between wires even at its widest angle of rotation.
const weave = Array.from({ length: 7 }, (_, deck) => {
  const nx = 76 - deck * 4;
  const nz = 68 - deck * 4;
  return { nx, nz, dx: 5.64 / nx, dz: 5.1 / nz };
});
const cellCentre = (value: number, start: number, pitch: number) =>
  start + (Math.floor((value - start) / pitch) + 0.5) * pitch;

export function inspectionKernel() {
  // One shared kernel. The ventral crease runs from the germ to the brush.
  // Pinch just one meridian so the lobes catch the task light as stock rolls.
  const positions = [-0.0385, 0, 0],
    colors = [0.53, 0.34, 0.17],
    indices: number[] = [];
  const sides = 10;
  let first = 1;
  for (const [x, width] of [
    [-0.031, 0.62],
    [-0.016, 0.94],
    [0.005, 1],
    [0.023, 0.88],
    [0.034, 0.51],
  ]) {
    for (let i = 0; i < sides; i++) {
      const theta = (i * 2 * Math.PI) / sides;
      const fold = i === 0;
      positions.push(
        x,
        0.018 * width * Math.cos(theta) * (fold ? 0.54 : 1),
        0.017 * width * Math.sin(theta)
      );
      if (fold) colors.push(0.48, 0.32, 0.17);
      else if (x < -0.03) colors.push(0.8, 0.64, 0.43);
      else colors.push(1, 0.97, 0.88);
      const a = first + i,
        b = first + ((i + 1) % sides);
      if (first === 1) indices.push(0, b, a);
      else indices.push(a - sides, b - sides, a, a, b - sides, b);
    }
    first += sides;
  }
  positions.push(0.0385, 0, 0);
  colors.push(1, 1, 0.95);
  for (let i = 0; i < sides; i++)
    indices.push(first, first - sides + i, first - sides + ((i + 1) % sides));
  const kernel = new THREE.BufferGeometry();
  kernel.setIndex(indices);
  kernel.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  kernel.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  kernel.computeVertexNormals();
  return kernel;
}

export function kernelScale(kind: string, lane: number) {
  const grade = fineStock(kind, lane) ? (kind === 'sifter' ? 0.33 : 0.53) : 1;
  return grade * (0.88 + (lane % 7) * 0.04);
}

/** Authored metres, installed exactly once using the same component scale as the
 * live instance writer. These are explanatory internals, not OEM reconstructions.
 * Working if the section fits the retained body and the empty silo has no column.
 */
export function createMachineInspectionGeometry(machine: Pick<MachineData, 'type' | 'size'>) {
  const shell: Parts = [],
    lining: Parts = [],
    metal: Parts = [],
    brass: Parts = [],
    screens: Parts = [],
    roller: Parts = [],
    gate: Parts = [],
    grain: Parts = [];
  const box = (parts: Parts, p: Vec3Tuple, s: Vec3Tuple) =>
    parts.push(new THREE.BoxGeometry(...s).translate(...p));
  const cyl = (parts: Parts, p: Vec3Tuple, radius: number, height: number, axisX = false) => {
    const g = new THREE.CylinderGeometry(radius, radius, height, 24);
    if (axisX) g.rotateZ(Math.PI / 2);
    parts.push(g.translate(...p));
  };
  const funnel = (parts: Parts, bottom: number, top: number, low: number, high: number, z = 0) => {
    // Wind the inner skin towards the stock. From inside, a ray must reach
    // the bore first, not the outside of the 70 mm explanatory section.
    const points = [
      [bottom, low],
      [bottom + 0.07, low],
      [top + 0.07, high],
      [top, high],
      [bottom, low],
    ];
    parts.push(
      new THREE.LatheGeometry(
        points.map(([r, y]) => new THREE.Vector2(r, y)),
        24,
        Math.PI / 2,
        Math.PI
      ).translate(0, 0, z)
    );
    for (const sign of [-1, 1]) {
      const edge = new THREE.BoxGeometry(0.07, Math.hypot(top - bottom, high - low), 0.07);
      edge.rotateZ(-sign * Math.atan2(top - bottom, high - low));
      parts.push(edge.translate((sign * (top + bottom)) / 2, (low + high) / 2, z));
    }
  };
  const section = (width: number, height: number, depth: number, cy: number) => {
    box(shell, [0, cy, -depth / 2], [width, height, 0.11]);
    box(lining, [0, cy, -depth / 2 + 0.085], [width - 0.14, height - 0.14, 0.035]);
    for (const sign of [-1, 1]) {
      box(shell, [sign * (width / 2 - 0.055), cy, -depth / 4], [0.11, height, depth / 2]);
      box(brass, [sign * (width / 2 - 0.055), cy, 0], [0.13, height, 0.09]);
      // A folded return and its fixings give the cut edge some thickness.
      box(metal, [sign * (width / 2 - 0.16), cy, -0.1], [0.08, height, 0.12]);
      for (let i = 0; i <= 5; i++) {
        metal.push(
          new THREE.CylinderGeometry(0.037, 0.043, 0.042, 6)
            .rotateX(Math.PI / 2)
            .translate(sign * (width / 2 - 0.055), cy + (i / 5 - 0.5) * (height - 0.26), 0.065)
        );
      }
    }
    box(shell, [0, cy - height / 2, -depth / 4], [width, 0.13, depth / 2]);
  };
  // Cut the rolled edges on the same plane as each vessel.
  const bead = (radius: number, y: number, parts: Parts) =>
    parts.push(
      new THREE.TorusGeometry(radius, 0.051, 6, 32, Math.PI)
        .rotateX(-Math.PI / 2)
        .translate(0, y, 0)
    );
  const kind = machineInspectionKind(machine.type);
  if (kind === 'mill') {
    section(4.8, 4.7, 3.8, 2.7);
    funnel(shell, 0.22, 1.25, 4.4, 6.55);
    funnel(lining, 0.17, 0.95, 3.05, 4.35);
    bead(1.285, 6.55, brass);
    bead(0.525, 4.96, metal);
    bead(0.985, 4.35, brass);
    bead(0.205, 3.05, metal);
    bead(1.185, 1.76, metal);
    funnel(metal, 0.23, 0.23, 4.27, 4.47);
    // Stiffened backplate, rolled sill and braces at the two bearing beds.
    for (const x of [-1.5, 0, 1.5]) box(metal, [x, 2.7, -1.76], [0.1, 4.46, 0.13]);
    for (const side of [-1, 1]) {
      box(shell, [side * 1.42, 4.93, -0.16], [1.91, 0.22, 0.32]);
      box(metal, [side * 1.42, 5.06, -0.16], [1.9, 0.056, 0.32]);
      box(metal, [side * 1.66, 0.5, -0.05], [1.42, 0.15, 0.33]);
      box(shell, [side * 1.84, 1.82, 0], [0.51, 0.16, 1.82]);
      box(shell, [side * 1.84, 1.1, 0.49], [0.28, 1.34, 0.22]);
      box(metal, [side * 1.84, 0.43, 0.27], [0.56, 0.16, 1.05]);
      for (const z of [-0.49, 0.49]) {
        cyl(metal, [side * 1.67, 2.28, z], 0.27, 0.081, true);
        cyl(brass, [side * 1.67, 2.28, z], 0.19, 0.12, true);
      }
      for (const x of [0.68, 2.15]) cyl(brass, [side * x, 5.115, -0.16], 0.063, 0.06);
    }
    // Two X shafts, a narrow nip, flutes and end bearing journals.
    cyl(roller, [0, 0, 0], 0.45, 3.25, true);
    for (const side of [-1, 1]) {
      cyl(roller, [side * 1.565, 0, 0], 0.465, 0.086, true);
      cyl(roller, [side * 1.61, 0, 0], 0.473, 0.026, true);
    }
    cyl(brass, [0, 2.28, -0.49], 0.14, 4.15, true);
    cyl(brass, [0, 2.28, 0.49], 0.14, 4.15, true);
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12;
      // One heavier flute marks each roll, so its turn reads by eye: 24 equal
      // flutes look the same every 15 degrees and alias at speed.
      const flute = i === 0 ? 0.07 : 0.025;
      const g = new THREE.BoxGeometry(3.04, flute, flute);
      g.rotateX(a);
      // A single dark witness stripe, easy to follow through a full turn.
      // It rides on the real differential, rather than an animated decal.
      if (!i) g.userData.witness = true;
      roller.push(g.translate(0, Math.cos(a) * 0.451, Math.sin(a) * 0.451));
    }
    for (const x of [-1.84, 1.84])
      for (const z of [-0.49, 0.49]) {
        box(metal, [x, 2.28, z], [0.28, 0.7, 0.65]);
        cyl(brass, [x, 2.28, z], 0.22, 0.3, true);
        cyl(metal, [x, 2.28, z], 0.17, 0.34, true);
        box(metal, [x, 1.89, z], [0.37, 0.1, 0.71]);
        for (const side of [-1, 1]) {
          cyl(brass, [x, 2.66, z + side * 0.22], 0.062, 0.08);
        }
      }
    for (const strip of roller) {
      const rgb = new Float32Array(strip.attributes.position.count * 3);
      // Dark grooves break up the reflection even on the shadowless tier.
      const recessed = strip === roller[0];
      rgb.fill(strip.userData.witness ? 0.022 : recessed ? 0.5 : 1);
      strip.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    }
    funnel(lining, 0.25, 1.15, 0.65, 1.76);
    cyl(metal, [0, 0.48, 0], 0.26, 0.38);
    for (const x of [-1.95, 1.95]) box(metal, [x, 1.8, 0], [0.16, 2.8, 0.22]);
  } else if (kind === 'sifter') {
    section(6.5, 5.81, 5.65, 3.05);
    for (let k = 0; k < 7; k++) {
      const y = 0.62 + k * 0.82;
      for (const x of [-3.05, 3.05]) box(brass, [x, y, 0], [0.16, 0.16, 5.45]);
      for (const z of [-2.65, 2.65]) box(brass, [0, y, z], [6.26, 0.16, 0.15]);
      // Finer down the stack, with the warp and weft on opposite faces.
      // The total wire count stays fixed; the two faces never fight for depth.
      const { nx, nz, dx, dz } = weave[k];
      // A clear slot at the discharge end. The overs travel to x = +/-2.84;
      // a full-width weave ran straight through the falling stream.
      const outlet = k % 2 === 0 ? 1 : -1;
      for (let j = 0; j <= nx; j++)
        box(screens, [outlet * (-2.94 + j * dx), y + 0.008, 0], [0.012, 0.016, 5.16]);
      for (let j = 0; j <= nz; j++)
        box(screens, [-0.12 * outlet, y - 0.008, -2.55 + j * dz], [5.66, 0.016, 0.012]);
      box(lining, [outlet * 2.67, y - 0.17, 0], [0.08, 0.31, 5.16]);
    }
    for (const x of [-1.1, 1.1]) {
      funnel(metal, 0.23, 0.58, -0.15, 0.4, x);
    }
    funnel(metal, 0.32, 0.74, 5.69, 6.52);
  } else if (kind === 'packer') {
    section(3.7, 4.75, 3.45, 2.65);
    funnel(shell, 0.24, 0.82, 4.85, 6.4);
    funnel(lining, 0.22, 1.12, 3.05, 4.55);
    funnel(metal, 0.24, 0.24, 4.48, 4.86);
    bead(0.855, 6.4, brass);
    bead(0.32, 5.02, metal);
    bead(1.155, 4.55, brass);
    bead(0.28, 3.13, metal);
    // Tie the weigh hopper and the two slide guides back to the frame.
    for (const sign of [-1, 1]) {
      const x = sign * 1.42;
      box(metal, [x, 3.84, -0.27], [0.12, 2.36, 0.16]);
      box(metal, [sign * 1.04, 4.94, -0.16], [1.44, 0.16, 0.32]);
      box(brass, [x, 4.56, -0.18], [0.68, 0.12, 0.36]);
      box(metal, [x, 2.78, -0.06], [0.72, 0.14, 0.65]);
      box(metal, [x, 3.79, -1.59], [0.13, 2.28, 0.12]);
      for (const y of [4.63, 5.04]) cyl(brass, [x, y, -0.15], 0.07, 0.09);
    }
    box(gate, [0, 3, 0], [0.75, 0.09, 0.62]);
    box(gate, [0.4, 3, 0], [0.08, 0.16, 0.77]);
    // The piston retracts with the plate. Its two stops and casing sit
    // outside the moving tongue even at the fully open end of the stroke.
    cyl(gate, [0.785, 3, 0], 0.05, 0.71, true);
    cyl(metal, [1.49, 3, 0], 0.15, 0.72, true);
    for (const x of [1.17, 1.69]) cyl(brass, [x, 3, 0], 0.166, 0.07, true);
    for (const z of [-0.34, 0.34]) box(brass, [0, 2.875, z], [3.1, 0.09, 0.08]);
    // The real-size head/sack are outside the .6 cabinet frame. Outlet routes
    // forward to that existing station; no duplicate sacks or filling authority.
    funnel(metal, 0.2, 0.22, 2.78, 2.93);
    // Keep the bottom half of the sealed spout in section so the discharge
    // is visible under the plate. The intact tube hid the whole stream.
    const run = (1.49 - 0.422625) / 0.6,
      drop = 2.94 - 1.72 / 0.6;
    for (const radius of [0.19, 0.22]) {
      const wall = new THREE.CylinderGeometry(
        radius,
        radius,
        Math.hypot(run, drop),
        20,
        1,
        true,
        -Math.PI / 2,
        Math.PI
      );
      if (radius < 0.2) {
        // Reverse the inner surface's winding and normals as well.
        const indices = wall.index!;
        for (let j = 0; j < indices.count; j += 3) {
          const a = indices.getX(j);
          indices.setX(j, indices.getX(j + 2));
          indices.setX(j + 2, a);
        }
        wall.computeVertexNormals();
      }
      metal.push(
        wall.rotateX(Math.PI / 2 + Math.atan2(drop, run)).translate(0, 2.94 - drop / 2, run / 2)
      );
    }
  } else if (kind === 'silo') {
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 80; i++)
      profile.push(
        new THREE.Vector2(2.25 - 0.012 * (1 - Math.cos(i * Math.PI)), 2.5 + (i * 12.5) / 80)
      );
    profile.push(new THREE.Vector2(2.17, 15));
    for (let i = 80; i >= 0; i--) profile.push(new THREE.Vector2(2.17, 2.5 + (i * 12.5) / 80));
    profile.push(profile[0].clone());
    shell.push(new THREE.LatheGeometry(profile, 32, Math.PI / 2, Math.PI));
    for (const x of [-2.21, 2.21]) box(brass, [x, 8.75, 0], [0.085, 12.5, 0.085]);
    // The lesson reads tenths of the live column. Mark that span, not the
    // overall height of the corrugated shell and its two cones.
    for (let i = 0; i <= 10; i++) {
      const width = i % 5 ? 0.19 : 0.37;
      for (const side of [-1, 1])
        box(metal, [side * (2.23 - width / 2), 2.55 + i * 1.19, 0.065], [width, 0.041, 0.055]);
    }
    funnel(shell, 0.25, 2.25, 0.08, 2.5);
    funnel(shell, 2.25, 0.16, 15, 16.45);
    // The rear skirt and cut edge carry the bin down to the pad. Leave
    // sight of the bore, including through the throat at the very bottom.
    funnel(metal, 2.18, 2.18, 0.04, 2.5);
    funnel(metal, 0.25, 0.25, 0, 0.08);
    bead(0.34, 0.15, brass);
    bead(2.22, 2.5, metal);
    bead(2.22, 15, metal);
    for (const x of [-2.21, 2.21]) {
      box(brass, [x, 1.25, 0], [0.1, 2.5, 0.1]);
      box(metal, [x, 0.065, 0], [0.32, 0.13, 0.34]);
    }
    // Keep the top planar for the gauge. Broken tonal strata and contact
    // darkening along the walls cost no extra material, texture or draw.
    grain.push(
      new THREE.CylinderGeometry(2.16, 2.16, 1, 32, 1, false, Math.PI / 2, Math.PI).translate(
        0,
        0.5,
        0
      )
    );
    const face = new THREE.PlaneGeometry(4.32, 1, 40, 36).translate(0, 0.5, 0.001);
    grain.push(face);
    for (const part of grain) {
      const p = part.attributes.position;
      const rgb = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / 2.16;
        const y = p.getY(i);
        const layer = Math.sin(44 * y + x * x * 2.7) * 0.075;
        const value =
          part === face
            ? (0.85 + layer + hash(i, 8) * 0.29) *
              (1 - 0.42 * x ** 12) *
              (0.65 + 0.35 * Math.min(1, y * 12))
            : 1.1 - 0.24 * Math.abs(x);
        rgb.set([value, value * value, value * value * 0.87], i * 3);
      }
      part.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    }
  }
  const scale = getMachineAssemblyScale(machine);
  const merge = (parts: Parts) => {
    if (!parts.length) return null;
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    if (!merged) throw new Error('Machine inspection geometry cannot merge');
    merged.scale(...scale);
    merged.computeBoundingSphere();
    return merged;
  };
  return {
    shell: merge(shell),
    lining: merge(lining),
    metal: merge(metal),
    brass: merge(brass),
    screens: merge(screens),
    roller: merge(roller),
    gate: merge(gate),
    grain: merge(grain),
  };
}

/** Radians per unit of machine phase for the cutaway's fast (front) roll. */
const FAST_ROLL_RATE = 4.5;

/**
 * The cutaway's fluted rolls are a break pair, so they turn at the break
 * differential (millingSources.ts): the front roll, nearer the lesson camera,
 * is the fast one, and the back roll turns the other way at 1/2.5 its speed.
 * Phase is accumulated seconds and never wraps. Working if the front roll
 * turns 2.5 times as far as the back one over any span.
 */
export function millFrontRollAngle(phase: number): number {
  return -phase * FAST_ROLL_RATE;
}
export function millBackRollAngle(phase: number): number {
  return (phase * FAST_ROLL_RATE) / BREAK_ROLL_DIFFERENTIAL;
}

export { fineStock, STOCK_COUNT };

// Feed the particles independently of the staggered fall times. Two linear
// permutations produced diagonal rows, especially visible with the gate open.
const feedLanes = Float32Array.from({ length: STOCK_COUNT }, (_, i) => hash(i, 1) * 2 - 1);

/** Selected stage's illustrative route. No inventory is created or transferred. */
export function sampleMachineInspectionGrain(
  kind: string,
  stage: number,
  t: number,
  out: THREE.Vector3,
  lane = 0
) {
  const u = THREE.MathUtils.clamp(t, 0, 1);
  const fall = u * (0.42 + 0.58 * u);
  const x = kind === 'sifter' ? sampleLane(lane) : feedLanes[lane % STOCK_COUNT];
  const z = ((lane * 19) % STOCK_COUNT) / (STOCK_COUNT / 2) - 1;
  if (kind === 'mill') {
    if (stage === 0) {
      const y = 6.45 - fall * 3.4;
      return out.set(x * (0.14 + Math.max(0, y - 4.4) * 0.42), y, z * 0.07);
    }
    if (stage === 1 || stage === 2)
      return out.set(x * (0.15 + Math.min(0.8, fall * 1.7)), 3.09 - fall * 1.41, z * 0.007);
    return out.set(x * (0.13 + 0.72 * Math.max(0, 1 - fall * 1.3)), 1.7 - fall * 1.35, z * 0.08);
  }
  if (kind === 'sifter') {
    if (stage === 0) return out.set(x * (0.5 - fall * 0.28), 6.45 - fall * 0.84, z * 0.14);
    const fine = fineStock(kind, lane);
    if (stage === 3)
      return out.set(x * (0.28 - fall * 0.16), 0.62 - fall * 0.74, (fine ? -1.1 : 1.1) + z * 0.11);
    // Six transfers between seven decks. Start above the receiving deck,
    // never drop a sample through the bottom of the cabinet.
    const deck = stage === 2 ? 2 : 1 + (Math.floor(lane / 2) % 6);
    const { dx, dz } = weave[deck];
    const end = endOfTravel(lane);
    const exit = fine ? cellCentre(end * 6.76 - 2.84, -2.94, dx) : 2.84;
    const across = -2.84 + (exit + 2.84) * Math.min(u / end, 1);
    const along = fine ? cellCentre(z * 2.05, -2.55, dz) : z * 2.05;
    const y = 0.62 + deck * 0.82 + heightOverScreen(u, lane);
    return out.set(deck % 2 ? -across : across, y, along);
  }
  if (stage === 0) return out.set(x * (0.55 - fall * 0.42), 6.3 - fall * 1.75, z * 0.09);
  if (stage === 1) return out.set(x * (0.85 - fall * 0.72), 4.5 - fall * 1.43, z * 0.09);
  if (stage === 2) return out.set(x * 0.105, 3.65 - fall * 0.76, z * 0.09);
  return out.set(
    x * 0.12,
    2.94 - u * (2.94 - 1.72 / 0.6) + z * 0.063,
    u * ((1.49 - 0.422625) / 0.6)
  );
}

/** The lamp's reach is world metres, even for an anisotropically installed silo.
 * Working if the source stays close to the actual grain surface at any fill.
 */
export function machineInspectionLampPosition(
  kind: string,
  stage: number,
  scale: Vec3Tuple,
  fill: number,
  out: THREE.Vector3
) {
  if (kind === 'silo') {
    const height =
      stage <= 1
        ? (2.55 + THREE.MathUtils.clamp(fill, 0, 1) * 11.9) * scale[1] + 0.65
        : 1.4 * scale[1];
    return out.set(0.5, height, 1.5);
  }
  return out.set(0.6 * scale[0], (kind === 'sifter' ? 3.8 : 3) * scale[1], 1.4 * scale[2]);
}
