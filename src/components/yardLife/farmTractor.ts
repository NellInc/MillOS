/**
 * The farm's tractor (art entry D7): a blue machine of the 1950s, kept going,
 * with a box on its linkage and two bales in it.
 *
 * Frame: metres, REAR AXLE on z 0, bonnet toward +z, ground at y 0, as
 * `valleyTraffic.ts` drives it. Shapes only; the wheels turn by themselves.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { turned } from '../../utils/coachwork';
import type { DrivingStation } from '../scenery/DrivingSeat';

export const TRACTOR_WHEELS = {
  rear: { radius: 0.66, x: 0.72, z: 0 },
  front: { radius: 0.34, x: 0.62, z: 2.05 },
} as const;
export const TRACTOR_LAMPS = {
  head: [0.31, 1.2, 2.31, 0.07, 0.07],
  tail: [0.8, 1.12, -0.63, 0.05, 0.035],
} as const;
export const TRACTOR_STATION: DrivingStation = {
  seat: [0, 1.04, 0.02],
  scale: 0.94,
  wheel: [0, 1.36, 0.5],
  // Square on its column, the far side the higher.
  tilt: -0.95,
  radius: 0.2,
  tube: 0.013,
};

const BLUE = '#2f5478';
const BLUE_DEEP = '#233f5b';
const ORANGE = '#b5532c';
const IRON = '#33383a';
const DARK = '#1d2021';
const RUBBER = '#222321';
const STEEL = '#7d8385';
const TIMBER = '#7f684a';
const STRAW = '#c4a65c';

const rod = (
  g: PlotGeometry,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  r: number,
  tone: string,
  sides = 8
) => {
  const from = new THREE.Vector3(...a);
  const along = new THREE.Vector3(...b).sub(from);
  g.add(
    new THREE.CylinderGeometry(r, r, along.length(), sides)
      .applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          along.clone().normalize()
        )
      )
      .translate(...from.addScaledVector(along, 0.5).toArray()),
    tone
  );
};
const across = (r: number, long: number, sides = 14) =>
  new THREE.CylinderGeometry(r, r, long, sides).rotateZ(Math.PI / 2);

/** A mudguard: a band over the wheel from in front of it to low behind. */
function guard(g: PlotGeometry, s: 1 | -1) {
  const inner = 0.735;
  const [from, to] = [0.5, 2.75];
  const steps = 14;
  const wide = 0.36;
  const x = s * TRACTOR_WHEELS.rear.x;
  for (let i = 0; i < steps; i++) {
    const a = from + ((to - from) * (i + 0.5)) / steps;
    const long = ((to - from) / steps) * inner * 1.06;
    g.add(
      new THREE.BoxGeometry(wide, 0.018, long)
        .translate(0, inner, 0)
        .rotateX(Math.PI / 2 - a)
        .translate(x, TRACTOR_WHEELS.rear.radius, 0),
      BLUE
    );
  }
  // Its inner side is a flat sheet, bolted to the axle.
  const sheet = new THREE.Shape();
  sheet.absarc(0, 0, inner + 0.004, from, to, false);
  sheet.absarc(0, 0, 0.2, to, from, true);
  g.add(
    new THREE.ExtrudeGeometry(sheet, { depth: 0.014, bevelEnabled: false, curveSegments: 14 })
      .rotateY(-Math.PI / 2)
      .translate(s * 0.535, TRACTOR_WHEELS.rear.radius, 0),
    BLUE_DEEP
  );
}

/** What it carries on its linkage when it goes out alone. */
function carriedBales(g: PlotGeometry) {
  // Linkage arms down to a timber box, two bales roped in it.
  for (const s of [-1, 1] as const) {
    rod(g, [s * 0.22, 0.5, -0.24], [s * 0.36, 0.46, -0.86], 0.024, IRON);
    rod(g, [s * 0.2, 0.98, -0.2], [s * 0.34, 0.47, -0.66], 0.014, STEEL);
    g.box([0.03, 0.36, 0.72], [s * 0.66, 0.62, -1.26], TIMBER);
    g.box([0.045, 0.42, 0.045], [s * 0.66, 0.62, -0.92], IRON);
    g.box([0.045, 0.42, 0.045], [s * 0.66, 0.62, -1.6], IRON);
  }
  rod(g, [0, 0.98, -0.26], [0, 0.94, -0.86], 0.018, STEEL);
  rod(g, [0, 0.94, -0.88], [-0.36, 0.46, -0.88], 0.022, IRON);
  rod(g, [0, 0.94, -0.88], [0.36, 0.46, -0.88], 0.022, IRON);
  g.box([1.34, 0.04, 0.74], [0, 0.43, -1.26], TIMBER);
  for (const [y, tone] of [
    [0.53, TIMBER],
    [0.7, '#8b7352'],
  ] as const) {
    g.box([1.34, 0.15, 0.028], [0, y, -0.91], tone);
    g.box([1.34, 0.15, 0.028], [0, y, -1.62], tone);
  }
  for (const [x, y, yaw] of [
    [0, 0.63, 0.02],
    [0.05, 0.98, -0.09],
  ] as const) {
    const bale = new PlotGeometry();
    bale.rolled([0.98, 0.35, 0.47], [0, 0, 0], STRAW, 0.05);
    for (const s of [-0.24, 0.24])
      for (const [size, at] of [
        [
          [0.012, 0.36, 0.48],
          [s, 0, 0],
        ],
      ] as const)
        bale.box(
          size as unknown as [number, number, number],
          at as unknown as [number, number, number],
          '#6f5a34'
        );
    // Loose ends, so it is straw and not a sponge.
    for (let k = 0; k < 16; k++) {
      const u = Math.sin(k * 12.9898) * 0.5;
      const w = Math.sin(k * 78.233) * 0.5;
      bale.box([0.09, 0.006, 0.006], [u * 0.9, w * 0.32, (k % 2 ? 1 : -1) * 0.238], '#d9bf78', w);
    }
    g.parts.push(bale.finish().rotateY(yaw).translate(x, y, -1.26));
  }
  // Plate behind, and a triangle for the slow.
  g.box([0.42, 0.095, 0.012], [0, 0.53, -1.642], '#dcb53c');
  g.add(
    new THREE.CylinderGeometry(0.13, 0.13, 0.012, 3)
      .rotateX(-Math.PI / 2)
      .translate(0.42, 0.72, -1.645),
    '#c1392b'
  );
  g.add(
    new THREE.CylinderGeometry(0.07, 0.07, 0.014, 3)
      .rotateX(-Math.PI / 2)
      .translate(0.42, 0.72, -1.647),
    '#efe3c8'
  );
}

/** The linkage tied up out of the way, and a plate with a pin for the trailer's eye. */
function drawbar(g: PlotGeometry) {
  for (const s of [-1, 1] as const) {
    rod(g, [s * 0.22, 0.5, -0.24], [s * 0.3, 0.74, -0.7], 0.024, IRON);
    rod(g, [s * 0.2, 0.98, -0.2], [s * 0.28, 0.72, -0.62], 0.014, STEEL);
  }
  g.box([0.12, 0.035, 0.62], [0, 0.42, -0.52], IRON);
  g.box([0.1, 0.16, 0.05], [0, 0.5, -0.27], IRON);
  rod(g, [0, 0.36, -0.78], [0, 0.56, -0.78], 0.02, STEEL);
}

/** With its box and bales on the linkage; or `towing`, with a drawbar for the trailer (ART B24). */
export function farmTractorBody(towing = false): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { rear, front } = TRACTOR_WHEELS;
  // Gearbox, axle tubes and engine: one casting after another, bolted in a row.
  g.rolled([0.4, 0.44, 0.62], [0, 0.72, 0.04], IRON, 0.05);
  g.rolled([0.3, 0.36, 0.72], [0, 0.72, 0.66], IRON, 0.04);
  g.add(across(0.12, 1.12).translate(0, rear.radius, 0), IRON);
  g.add(across(0.17, 0.5).translate(0, rear.radius, 0), IRON);
  g.rolled([0.34, 0.5, 0.78], [0, 0.78, 1.4], BLUE_DEEP, 0.03);
  g.rolled([0.24, 0.16, 0.6], [0, 0.47, 1.4], IRON, 0.04);
  for (const z of [1.14, 1.32, 1.5, 1.68]) g.box([0.05, 0.05, 0.05], [0.19, 0.98, z], STEEL);
  // Manifold, silencer and the pipe up through the bonnet, with its rain flap.
  g.rolled([0.07, 0.07, 0.62], [0.2, 0.9, 1.42], '#5a463a', 0.03);
  rod(g, [0.2, 0.92, 1.72], [0.2, 1.42, 1.72], 0.028, '#4a4240');
  rod(g, [0.2, 1.42, 1.72], [0.2, 1.8, 1.72], 0.045, '#3c3836', 12);
  rod(g, [0.2, 1.8, 1.72], [0.2, 2.02, 1.72], 0.024, '#4a4240');
  g.add(
    new THREE.CylinderGeometry(0.03, 0.03, 0.008, 10).rotateX(0.9).translate(0.2, 2.045, 1.705),
    DARK
  );
  // Bonnet: a round top on flat sides, narrowing to the radiator.
  const hood = new THREE.Shape();
  hood.moveTo(-0.23, 0);
  hood.lineTo(-0.23, 0.22);
  hood.absarc(-0.11, 0.24, 0.12, Math.PI, Math.PI / 2, true);
  hood.absarc(0.11, 0.24, 0.12, Math.PI / 2, 0, true);
  hood.lineTo(0.23, 0);
  g.add(
    new THREE.ExtrudeGeometry(hood, {
      depth: 1.26,
      bevelEnabled: true,
      bevelSize: 0.015,
      bevelThickness: 0.015,
      bevelSegments: 1,
      curveSegments: 6,
    }).translate(0, 1.02, 0.99),
    BLUE
  );
  for (const s of [-1, 1] as const) {
    g.box([0.006, 0.05, 0.62], [s * 0.249, 1.13, 1.62], '#e8e2cf');
    for (let k = 0; k < 5; k++)
      g.box([0.008, 0.1, 0.018], [s * 0.247, 1.13, 1.06 + k * 0.05], DARK);
  }
  // Radiator shell, its slats, and the cap.
  g.rolled([0.52, 0.74, 0.16], [0, 1.02, 2.31], BLUE, 0.05);
  g.box([0.38, 0.56, 0.02], [0, 0.98, 2.386], DARK);
  for (let k = 0; k < 7; k++) g.box([0.38, 0.018, 0.02], [0, 0.74 + k * 0.08, 2.395], ORANGE);
  g.box([0.03, 0.58, 0.03], [0, 0.98, 2.398], ORANGE);
  g.add(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 12).translate(0, 1.42, 2.29), STEEL);
  // The starting handle's bracket and a tow pin.
  rod(g, [0, 0.55, 2.3], [0, 0.55, 2.62], 0.022, STEEL);
  g.box([0.34, 0.1, 0.12], [0, 0.58, 2.36], IRON);
  // Front axle on its pivot, stub axles and the track rod.
  g.rolled([1.02, 0.1, 0.12], [0, 0.46, front.z], IRON, 0.03);
  g.box([0.16, 0.2, 0.16], [0, 0.54, front.z], IRON);
  for (const s of [-1, 1] as const)
    rod(g, [s * 0.5, 0.52, front.z], [s * 0.5, 0.28, front.z], 0.04, IRON);
  rod(g, [-0.5, 0.36, front.z - 0.2], [0.5, 0.36, front.z - 0.2], 0.016, STEEL);
  rod(g, [0.17, 0.86, 0.95], [0.46, 0.4, front.z - 0.16], 0.016, STEEL);
  // Lamps out on their brackets.
  for (const s of [-1, 1] as const) {
    rod(g, [s * 0.22, 1.12, 2.24], [s * 0.31, 1.2, 2.24], 0.014, IRON);
    g.add(
      turned(
        [
          [0.085, 0.05],
          [0.088, 0.03],
          [0.07, -0.03],
          [0.03, -0.07],
          [0.001, -0.075],
        ],
        14
      )
        .rotateY(-Math.PI / 2)
        .translate(s * 0.31, 1.2, 2.25),
      BLUE
    );
    g.add(
      new THREE.CylinderGeometry(0.074, 0.074, 0.012, 16)
        .rotateX(Math.PI / 2)
        .translate(s * 0.31, 1.2, 2.3),
      '#dfe4e2'
    );
    guard(g, s);
    g.rolled([0.09, 0.06, 0.03], [s * 0.8, 1.12, -0.615], '#8f241c', 0.012);
    // Footplates and pedals.
    g.box([0.27, 0.022, 0.6], [s * 0.36, 0.56, 0.62], IRON);
    for (let k = 0; k < 4; k++)
      g.box([0.24, 0.008, 0.02], [s * 0.36, 0.575, 0.42 + k * 0.13], STEEL);
    rod(g, [s * 0.2, 0.6, 0.86], [s * 0.3, 0.76, 0.88], 0.011, IRON);
    g.box([0.09, 0.012, 0.09], [s * 0.31, 0.77, 0.88], STEEL);
  }
  // Tank and dash behind the bonnet, column, wheel.
  g.rolled([0.44, 0.3, 0.16], [0, 1.17, 0.92], BLUE_DEEP, 0.04);
  g.add(
    new THREE.CylinderGeometry(0.055, 0.055, 0.02, 14).rotateX(1.2).translate(0, 1.24, 0.836),
    '#d9d6c8'
  );
  const [wx, wy, wz] = TRACTOR_STATION.wheel;
  rod(g, [0, 1.12, 0.84], [wx, wy, wz], 0.018, IRON);
  const rim = new PlotGeometry();
  rim.add(new THREE.TorusGeometry(0.2, 0.013, 7, 26), DARK);
  for (const a of [0, 2.1, 4.2])
    rim.add(new THREE.BoxGeometry(0.2, 0.014, 0.01).translate(0.1, 0, 0).rotateZ(a), STEEL);
  g.parts.push(rim.finish().rotateX(-TRACTOR_STATION.tilt).translate(wx, wy, wz));
  // The pan seat on its spring, holes and all.
  rod(g, [0, 0.9, -0.1], [0, 1.0, -0.02], 0.03, IRON);
  g.add(
    turned(
      [
        [0.001, 0],
        [0.1, 0.004],
        [0.17, 0.02],
        [0.205, 0.055],
        [0.215, 0.05],
        [0.18, 0.004],
        [0.1, -0.014],
        [0.001, -0.018],
      ],
      18
    )
      .rotateZ(Math.PI / 2)
      .translate(0, 1.02, 0.0),
    ORANGE
  );
  g.add(new THREE.CylinderGeometry(0.19, 0.17, 0.045, 16).translate(0, 1.028, 0.01), '#5c4a33');
  rod(g, [0.1, 0.95, 0.5], [0.13, 1.2, 0.42], 0.01, STEEL);
  g.add(new THREE.SphereGeometry(0.022, 8, 6).translate(0.13, 1.21, 0.418), DARK);
  if (towing) drawbar(g);
  else carriedBales(g);
  const body = g.finish();
  body.deleteAttribute('uv');
  body.name = 'farm-tractor-body';
  return body;
}

/** A driven wheel: chevron lugs on the tread, an orange dish. Axle along x, dish toward +x. */
export function farmTractorWheel(driven: boolean): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { radius } = driven ? TRACTOR_WHEELS.rear : TRACTOR_WHEELS.front;
  const w = driven ? 0.145 : 0.085;
  const tread = driven ? radius - 0.032 : radius;
  const bead = radius * 0.6;
  const wall = tread - bead;
  g.add(
    turned(
      (
        [
          [bead, w * 0.8],
          [bead + wall * 0.35, w],
          [bead + wall * 0.75, w * 0.98],
          [tread, w * 0.72],
          [tread, -w * 0.72],
          [bead + wall * 0.75, -w * 0.98],
          [bead + wall * 0.35, -w],
          [bead, -w * 0.8],
        ] as [number, number][]
      ).reverse(),
      driven ? 30 : 24
    ),
    RUBBER
  );
  if (driven)
    for (let k = 0; k < 36; k++) {
      const s = k % 2 ? 1 : -1;
      g.add(
        new THREE.BoxGeometry(w * 1.05, 0.04, 0.034)
          .rotateY(s * 0.62)
          .translate(s * w * 0.46, tread + 0.012, 0)
          .rotateX((k * Math.PI) / 18),
        RUBBER
      );
    }
  else
    for (const x of [-0.6, 0, 0.6])
      g.add(
        new THREE.TorusGeometry(radius - 0.004, 0.008, 4, 24)
          .rotateY(Math.PI / 2)
          .translate(x * w, 0, 0),
        RUBBER
      );
  g.add(
    turned(
      [
        [bead * 1.02, w * 0.78],
        [bead * 0.95, w * 0.62],
        [bead * 0.86, w * 0.2],
        [bead * 0.4, w * 0.42],
        [bead * 0.3, w * 0.62],
        [0.001, w * 0.64],
      ],
      24
    ),
    ORANGE
  );
  g.add(
    turned(
      [
        [0.001, -w * 0.3],
        [bead * 1.0, -w * 0.3],
        [bead * 1.02, -w * 0.78],
      ],
      24
    ),
    DARK
  );
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    g.add(
      new THREE.CylinderGeometry(0.014, 0.014, 0.03, 6)
        .rotateZ(Math.PI / 2)
        .translate(w * 0.52, Math.cos(a) * bead * 0.52, Math.sin(a) * bead * 0.52),
      STEEL
    );
  }
  const wheel = g.finish();
  wheel.deleteAttribute('uv');
  wheel.name = driven ? 'farm-tractor-rear-wheel' : 'farm-tractor-front-wheel';
  return wheel;
}
