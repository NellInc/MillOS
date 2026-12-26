import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { flourGrain, flourOn } from '../../utils/flourOn';
import { WAND } from '../workers/vacuumWork';

/**
 * THE VACUUM'S PARTS (B4): a steel drum on a dolly with its motor on top, a steel wand
 * with two grips, and a broad floor head. The kind a food mill is kept clean with.
 */
const STEEL = '#c2c9c8';
const DARK = '#22292c';
const RUBBER = '#1c2023';
const ENAMEL = '#c98439';
const BONE = '#e4d9bb';
const YELLOW = '#d9a520';

type V3 = readonly [number, number, number];
const lathe = (points: readonly (readonly [number, number])[], around = 28) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    around
  );
const tube = (points: readonly V3[], r: number, rows = 14, sides = 8) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    rows,
    r,
    sides,
    false
  );

/** Where the hose goes into the drum, in the drum's own frame, and how it leaves. */
export const DRUM_INLET = { x: -0.31, y: 0.5, z: 0.06 } as const;
/** Where the wand hangs when nobody has it: its nozzle's joint, upright beside the drum. */
export const WAND_REST = { x: 0.17, y: WAND.joint, z: 0.3 } as const;

/** The drum, about the middle of its foot, its label and clips towards +z. */
export function createDrum(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  // Dolly: a ring on four castors.
  g.add(
    new THREE.TorusGeometry(0.235, 0.02, 8, 32).rotateX(Math.PI / 2).translate(0, 0.115, 0),
    YELLOW
  );
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = Math.sin(a) * 0.245;
    const z = Math.cos(a) * 0.245;
    g.box([0.05, 0.03, 0.05], [x, 0.092, z], DARK, a);
    g.add(
      new THREE.CylinderGeometry(0.037, 0.037, 0.024, 14)
        .rotateZ(Math.PI / 2)
        .rotateY(a + 0.7 * i)
        .translate(x, 0.037, z),
      RUBBER
    );
    g.box([0.014, 0.05, 0.03], [x, 0.066, z], STEEL, a);
  }
  // Drum with two swaged rings, a flour bloom low down on it.
  const body = lathe([
    [0, 0.115],
    [0.205, 0.115],
    [0.214, 0.128],
    [0.214, 0.24],
    [0.221, 0.25],
    [0.214, 0.26],
    [0.214, 0.4],
    [0.221, 0.41],
    [0.214, 0.42],
    [0.214, 0.545],
    [0.224, 0.552],
    [0.224, 0.57],
    [0.21, 0.576],
  ]);
  g.add(body, STEEL);
  flourOn(
    body,
    (x, y, z) =>
      0.5 *
      THREE.MathUtils.smoothstep(0.42 - y, 0, 0.3) *
      THREE.MathUtils.smoothstep(flourGrain(x * 19, y * 13, z * 19), 0.3, 0.75)
  );
  // The filter ring, the motor's housing, its cap and a lift-off handle.
  g.add(
    lathe([
      [0.216, 0.576],
      [0.222, 0.584],
      [0.222, 0.632],
      [0.212, 0.642],
      [0.15, 0.65],
    ]),
    BONE
  );
  g.add(
    lathe(
      [
        [0.168, 0.645],
        [0.172, 0.66],
        [0.168, 0.76],
        [0.15, 0.79],
        [0.09, 0.808],
        [0, 0.812],
      ],
      24
    ),
    ENAMEL
  );
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.box([0.012, 0.055, 0.008], [Math.sin(a) * 0.171, 0.708, Math.cos(a) * 0.171], DARK, a);
  }
  g.add(
    tube(
      [
        [-0.085, 0.79, 0],
        [-0.08, 0.85, 0],
        [0, 0.866, 0],
        [0.08, 0.85, 0],
        [0.085, 0.79, 0],
      ],
      0.012,
      12,
      8
    ),
    DARK
  );
  // Three over-centre clips hold the top down.
  for (const a of [0.55, 0.55 + 2.09, 0.55 + 4.19]) {
    const at = (r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
    g.box([0.034, 0.075, 0.014], at(0.23, 0.578), DARK, a);
    g.box([0.024, 0.02, 0.022], at(0.236, 0.602), STEEL, a);
  }
  // A push bar behind, up from the dolly.
  g.add(
    tube(
      [
        [-0.17, 0.12, -0.2],
        [-0.17, 0.5, -0.262],
        [-0.165, 0.86, -0.3],
        [-0.12, 0.95, -0.315],
        [0.12, 0.95, -0.315],
        [0.165, 0.86, -0.3],
        [0.17, 0.5, -0.262],
        [0.17, 0.12, -0.2],
      ],
      0.013,
      40,
      8
    ),
    STEEL
  );
  g.add(
    new THREE.CylinderGeometry(0.018, 0.018, 0.2, 12)
      .rotateZ(Math.PI / 2)
      .translate(0, 0.951, -0.315),
    RUBBER
  );
  // The inlet on the side, and the clip and foot the wand stands in.
  g.add(
    new THREE.CylinderGeometry(0.036, 0.042, 0.11, 14)
      .rotateZ(Math.PI / 2)
      .translate(-0.255, DRUM_INLET.y, DRUM_INLET.z),
    DARK
  );
  g.beam([0.12, 0.55, 0.2], [WAND_REST.x - 0.01, 0.55, WAND_REST.z - 0.025], 0.02, DARK);
  g.box([0.055, 0.03, 0.02], [WAND_REST.x, 0.55, WAND_REST.z - 0.03], DARK);
  // Its working plate: plain bars, no words.
  g.box([0.11, 0.07, 0.006], [0, 0.33, 0.217], BONE);
  g.box([0.085, 0.012, 0.004], [0, 0.345, 0.2215], DARK);
  g.box([0.06, 0.008, 0.004], [-0.012, 0.32, 0.2215], DARK);
  return g.finish({ keepIndices: true });
}

/** The wand along +y from the nozzle's joint, its loop handle facing +z. */
export function createWand(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  g.add(
    new THREE.CylinderGeometry(0.0185, 0.0185, WAND.length - 0.06, 12, 1, true).translate(
      0,
      WAND.length / 2,
      0
    ),
    STEEL
  );
  for (const y of [0.06, 0.62])
    g.add(new THREE.CylinderGeometry(0.0235, 0.0235, 0.05, 12).translate(0, y, 0), DARK);
  g.add(new THREE.CylinderGeometry(0.0235, 0.0235, 0.15, 12).translate(0, WAND.front, 0), RUBBER);
  g.add(new THREE.CylinderGeometry(0.0235, 0.0235, 0.13, 12).translate(0, WAND.rear, 0), RUBBER);
  g.add(
    new THREE.CylinderGeometry(0.031, 0.027, 0.07, 12).translate(0, WAND.length - 0.02, 0),
    DARK
  );
  return g.finish({ keepIndices: true });
}

/** The floor head about its joint: broad, low, on two wheels, brushes in front. Ahead is +z. */
export function createFloorHead(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const y = -WAND.joint;
  g.rolled([0.36, 0.034, 0.105], [0, y + 0.034, 0.055], DARK, 0.012);
  g.rolled([0.13, 0.036, 0.09], [0, y + 0.056, 0.02], ENAMEL, 0.012);
  g.box([0.35, 0.02, 0.012], [0, y + 0.01, 0.104], BONE);
  g.box([0.35, 0.02, 0.012], [0, y + 0.01, 0.01], BONE);
  g.add(
    new THREE.CylinderGeometry(0.026, 0.026, 0.07, 12).rotateZ(Math.PI / 2).translate(0, 0, 0),
    STEEL
  );
  for (const s of [-1, 1])
    g.add(
      new THREE.CylinderGeometry(0.022, 0.022, 0.016, 12)
        .rotateZ(Math.PI / 2)
        .translate(s * 0.075, y + 0.022, -0.012),
      RUBBER
    );
  return g.finish({ keepIndices: true });
}
