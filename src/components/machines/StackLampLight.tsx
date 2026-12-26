import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { HALL_FILL_UNDO } from '../../shaders/interiorLighting';
import { LENS, LENS_COLOURS, LENS_PAINT } from '../trouble/stackLamp';
import type { TroubleLamp } from '../trouble/troubleState';
import { MACHINE_MATERIALS } from './machineSurfaces';

/**
 * THE STACK LAMPS, LIT (`endHall`). `MachineTrouble` decides which lens burns, and
 * when it blinks; this draws what that looks like: a lens with its lamp behind the
 * ribs, two of dark glass, the collars beside the lit one catching its colour,
 * and in the evening a little of it in the air round it. The lenses it replaces
 * are only read, so there is one truth about a machine's state.
 */
export const STACK_LAMPS_LIT = artOn('endHall');
export const STATUS_LENSES = 'machine-status-lenses';

/** Lit: brighter than white paint, so the middle burns out as a lamp does. Dark: what the glass alone is. */
export const LENS_GLOW: Readonly<Record<TroubleLamp, { on: THREE.Color; off: THREE.Color }>> = {
  green: { on: new THREE.Color(0.04, 1.02, 0.27), off: new THREE.Color(0.007, 0.03, 0.016) },
  amber: { on: new THREE.Color(1.3, 0.55, 0.03), off: new THREE.Color(0.036, 0.019, 0.005) },
  red: { on: new THREE.Color(1.35, 0.1, 0.045), off: new THREE.Color(0.036, 0.007, 0.006) },
};
/** Reach of the glow, how far before the lens it hangs, and its strength by day and by night. */
export const LAMP_HALO = { radius: 0.42, before: 0.11, day: 0, night: 0.34 } as const;

/** A lens and the two rims beside it that it shines on. Gains in the vertex colours. */
export function createLitLensGeometry(sides = 9): THREE.BufferGeometry {
  const { radius: r, height: h, pitch } = LENS;
  // Ribs across the glass, and the lamp behind the middle of it.
  const section: readonly (readonly [radius: number, y: number, gain: number])[] = [
    [0.95, -0.5, 0.42],
    [1.0, -0.28, 0.84],
    [0.97, 0, 1.75],
    [1.0, 0.28, 0.88],
    [0.95, 0.5, 0.46],
  ];
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const band = (rows: readonly (readonly [number, number, number])[]) => {
    const base = position.length / 3;
    rows.forEach(([radius, y, gain], i) => {
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        position.push(radius * Math.sin(a), y, radius * Math.cos(a));
        // The windows' side of the glass is a little the brighter, lit or not.
        const g = gain * (0.94 + 0.1 * Math.cos(a - 0.7));
        colour.push(g, g, g);
        if (i === rows.length - 1 || k === sides) continue;
        const p = base + i * (sides + 1) + k;
        index.push(p, p + 1, p + sides + 2, p, p + sides + 2, p + sides + 1);
      }
    });
  };
  band(section.map(([radius, y, gain]) => [radius * r, y * h, gain]));
  // The collars' faces towards the lens.
  const rim = pitch / 2 - 0.0125;
  band([
    [r + 0.0072, -rim + 0.0004, 0.2],
    [r * 0.94, -rim + 0.0006, 0.42],
  ]);
  band([
    [r * 0.94, rim - 0.0006, 0.42],
    [r + 0.0072, rim - 0.0004, 0.2],
  ]);
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return g;
}

/** A soft round glow in the plane of the page: bright in the middle, gone at the edge. */
export function createLampHaloGeometry(rings = 4, sides = 12): THREE.BufferGeometry {
  const position: number[] = [0, 0, 0];
  const colour: number[] = [1, 1, 1];
  const index: number[] = [];
  for (let ring = 1; ring <= rings; ring++)
    for (let k = 0; k < sides; k++) {
      const t = ring / rings;
      const a = (k / sides) * Math.PI * 2;
      position.push(Math.cos(a) * t, Math.sin(a) * t, 0);
      const lit = (1 - t) ** 2.2;
      colour.push(lit, lit, lit);
      const next = (k + 1) % sides;
      const at = 1 + (ring - 1) * sides;
      if (ring === 1) index.push(0, at + k, at + next);
      else
        index.push(at - sides + k, at + k, at + next, at - sides + k, at + next, at - sides + next);
    }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return g;
}

let kit: ReturnType<typeof makeKit> | null = null;
const makeKit = () => ({
  lens: createLitLensGeometry(),
  halo: createLampHaloGeometry(),
  air: new THREE.MeshBasicMaterial({
    name: 'stack-lamp-halo',
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  }),
});

/** Which lens of a machine `MachineTrouble` has lit: 0 green, 1 amber, 2 red, -1 none. */
export function litLens(colours: THREE.InstancedBufferAttribute, machine: number): number {
  for (let k = 0; k < 3; k++) {
    const { on } = LENS_PAINT[LENS_COLOURS[k]];
    const i = machine * 3 + k;
    if (Math.abs(colours.getX(i) - on.r) + Math.abs(colours.getY(i) - on.g) < 1e-3) return k;
  }
  return -1;
}

export const StackLampLight: React.FC<{
  readonly machines: number;
  readonly children: React.ReactNode;
}> = ({ machines, children }) => {
  const root = useRef<THREE.Group>(null);
  const lenses = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<THREE.InstancedMesh>(null);
  const { lens, halo, air } = (kit ??= makeKit());
  const read = useRef({ source: null as THREE.InstancedMesh | null, seats: -1, colours: -1 });
  const scratch = useMemo(
    () => ({
      matrix: new THREE.Matrix4(),
      seat: new THREE.Vector3(),
      size: new THREE.Vector3(),
      colour: new THREE.Color(),
      lit: new Int8Array(machines).fill(-1),
    }),
    [machines]
  );

  useLayoutEffect(() => {
    // A colour per copy from the start: gained later, it would need another program then.
    for (const mesh of [lenses.current, halos.current]) mesh?.setColorAt(0, LENS_GLOW.green.off);
    if (halos.current) halos.current.boundingSphere = new THREE.Sphere();
    read.current.source = null;
  }, [machines]);

  // After `MachineTrouble` (-0.5) has set its lenses for this frame.
  useFrame(({ camera }) => {
    const mine = lenses.current;
    const glow = halos.current;
    const state = read.current;
    if (!mine || !glow) return;
    if (!state.source?.parent) {
      const found = root.current?.getObjectByName(STATUS_LENSES) as THREE.InstancedMesh | undefined;
      if (!found) return;
      state.source = found;
      state.seats = state.colours = -1;
    }
    const source = state.source;
    source.visible = false;
    const count = Math.min(machines * 3, source.count);
    if (source.instanceMatrix.version !== state.seats) {
      state.seats = source.instanceMatrix.version;
      (mine.instanceMatrix.array as Float32Array).set(
        (source.instanceMatrix.array as Float32Array).subarray(0, count * 16)
      );
      mine.instanceMatrix.needsUpdate = true;
      // Their bounds follow them here; the halos stand at most `before` nearer the eye.
      mine.computeBoundingSphere();
      if (glow.boundingSphere && mine.boundingSphere) {
        glow.boundingSphere.copy(mine.boundingSphere);
        glow.boundingSphere.radius += LAMP_HALO.radius + LAMP_HALO.before;
      }
    }
    const { matrix, seat, size, colour, lit } = scratch;
    if (source.instanceColor && source.instanceColor.version !== state.colours) {
      state.colours = source.instanceColor.version;
      for (let i = 0; i < count / 3; i++) {
        lit[i] = litLens(source.instanceColor, i);
        for (let k = 0; k < 3; k++)
          mine.setColorAt(i * 3 + k, LENS_GLOW[LENS_COLOURS[k]][k === lit[i] ? 'on' : 'off']);
      }
      if (mine.instanceColor) mine.instanceColor.needsUpdate = true;
    }

    const strength =
      LAMP_HALO.day + (LAMP_HALO.night - LAMP_HALO.day) * Math.min(1, HALL_FILL_UNDO.key.y);
    glow.visible = strength > 0.02;
    if (!glow.visible) return;
    const eye = camera.position;
    const at = source.instanceMatrix.array as Float32Array;
    for (let i = 0; i < count / 3; i++) {
      const k = Math.max(0, lit[i]);
      const o = (i * 3 + k) * 16;
      seat.set(at[o + 12], at[o + 13], at[o + 14]);
      const there = lit[i] >= 0 && at[o] !== 0;
      size.copy(eye).sub(seat);
      seat.addScaledVector(size, LAMP_HALO.before / Math.max(size.length(), 0.2));
      size.setScalar(there ? LAMP_HALO.radius : 0);
      glow.setMatrixAt(i, matrix.compose(seat, camera.quaternion, size));
      glow.setColorAt(i, colour.copy(LENS_GLOW[LENS_COLOURS[k]].on).multiplyScalar(strength));
    }
    glow.instanceMatrix.needsUpdate = true;
    if (glow.instanceColor) glow.instanceColor.needsUpdate = true;
  }, -0.4);

  return (
    <group ref={root} name="stack-lamps">
      {children}
      <instancedMesh
        name="stack-lamp-lenses"
        ref={lenses}
        args={[lens, MACHINE_MATERIALS.beacon, machines * 3]}
        raycast={() => null}
        dispose={null}
      />
      <instancedMesh
        name="stack-lamp-halos"
        ref={halos}
        args={[halo, air, machines]}
        visible={false}
        raycast={() => null}
        dispose={null}
      />
    </group>
  );
};
