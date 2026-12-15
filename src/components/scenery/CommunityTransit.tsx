import { useEffect, useRef } from 'react';
import { SALOON_LENSES, lightInCoach, updateCoachFrame, clearCoachFrame } from './coachLighting';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EXTERIOR_LAYERS, RENDER_ORDER } from '../../constants/renderLayers';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { coachTransfers, transferPaint } from './coachLivery';
import { vehicleOptics } from './vehicleOptics';
import { footprint, tyreShade, roadLight } from './vehicleFootprint';
import { BUS_PORTAL, liftSurfaceY } from '../../constants/publicRealmLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { SceneText } from '../shared/SceneText';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';

export interface CommunityBusPose {
  x: number;
  z: number;
  rotation: number;
  doorsOpen: boolean | number;
  doorProgress?: number;
  liftHeight?: number;
  visible: boolean;
  /** Separate service hours from the short hidden turnaround gap. */
  serviceOpen?: boolean;
}
export interface DeliveryHandcartPose {
  visible: boolean;
  position: readonly [number, number, number];
  rotation: number;
  loaded: boolean;
}
export const COMMUNITY_BUS_LAYOUT = Object.freeze({
  width: 2.2,
  length: 8,
  height: 3,
  wheelRadius: 0.42,
  doorway: Object.freeze([BUS_PORTAL.x, BUS_PORTAL.floor, BUS_PORTAL.z] as const),
  doorTravel: 0.65,
  doorTrackX: BUS_PORTAL.x - 0.026,
});
const GREEN = '#218073';
const CREAM = '#f4e4c2';
const IRON = '#394844';
const OAK = '#98744e';
const PAINT = applyVehicleSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.285,
    metalness: 0.045,
    envMapIntensity: 1.36,
  }),
  { grime: 0.12, grimeFloor: 0.1, grimeCeiling: 1.2, ribPitch: 0, weatherWet: true }
);
lightInCoach(PAINT, true);
const lampSpill = roadLight();
const noHit = () => {};
const RUBBER = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
const COACH_WHEELS = vehicleOptics(RUBBER.clone(), 'wheels');
const DAY_BUS_GLASS = new THREE.Color('#305361');
const NIGHT_BUS_GLASS = new THREE.Color('#f5dfa8');
const GLASS = new THREE.MeshStandardMaterial({
  color: '#305361',
  side: THREE.DoubleSide,
  forceSinglePass: true,
  emissive: '#ffd697',
  emissiveIntensity: 0,
  roughness: 0.05,
  metalness: 0,
  envMapIntensity: 1.75,
  transparent: true,
  opacity: 0.295,
  depthWrite: false,
});
vehicleOptics(GLASS, 'panes');
const SIGN = new THREE.MeshStandardMaterial({
  color: '#ffe3a4',
  emissive: '#ffe3a4',
  emissiveIntensity: 0.72,
  roughness: 0.2,
});

const HEADLAMP = new THREE.MeshStandardMaterial({
  name: 'community-bus-headlamp-optics',
  vertexColors: true,
  color: '#fff2bd',
  emissive: '#ffc860',
  emissiveIntensity: 0.04,
  roughness: 0.14,
});
vehicleOptics(HEADLAMP, 'lenses');
const REAR_LAMP = new THREE.MeshStandardMaterial({
  name: 'community-bus-rear-lamp-optics',
  color: '#a93228',
  emissive: '#ff4934',
  emissiveIntensity: 0.025,
  roughness: 0.16,
});

/** Share the existing smooth weather/dusk dimmer; these are optics, not extra sources.
 * Working if daytime lenses remain coloured and evening front/rear faces are visible.
 */
export function setCommunityBusLampLevel(level: number) {
  const night = Number.isFinite(level) ? THREE.MathUtils.clamp(level, 0, 1) : 0;
  HEADLAMP.emissiveIntensity = 0.04 + night * 2.4;
  REAR_LAMP.emissiveIntensity = 0.025 + night * 1.45;
  GLASS.color.copy(DAY_BUS_GLASS).lerp(NIGHT_BUS_GLASS, night);
  GLASS.emissiveIntensity = night * 0.22;
  GLASS.opacity = 0.295 - night * 0.116;
  lampSpill.opacity = night * 0.48;
  lampSpill.visible = night > 0.002;
}

function busOptics(front: boolean) {
  const b = new PlotGeometry();
  for (const side of [-1, 1]) {
    if (front) {
      b.add(new THREE.CircleGeometry(0.099, 14).translate(side * 0.7, 0.97, 4.014), '#ffffff');
      b.add(new THREE.CircleGeometry(0.029, 8).translate(side * 0.74, 2.737, 3.998), '#ffac38');
    } else
      b.add(
        new THREE.PlaneGeometry(0.115, 0.185).rotateY(Math.PI).translate(side * 0.85, 1.07, -4.012),
        '#ffffff'
      );
  }
  // Flush downward ceiling lenses, part of the same existing optics draw.
  if (front) {
    for (const z of SALOON_LENSES) b.box([0.16, 0.025, 0.5], [0, 2.69, z], '#ffffff');
    b.add(
      new THREE.PlaneGeometry(1.02, 0.028).rotateY(-Math.PI / 2).translate(-1.102, 2.737, 2.4),
      '#fff2bb'
    );
  }
  return b.finish();
}

function busLift() {
  const b = new PlotGeometry();
  // Two staggered riders on busy runs. A step at x=.50 caught the
  // inside rider's leading boot while the lift was below saloon height.
  const { liftWidth: w, x, z } = BUS_PORTAL;
  const mid = x + w / 2;
  b.box([w, 0.072, 1.192], [mid, -0.036, z], IRON);
  for (const edge of [z - 0.56, z + 0.56]) {
    b.box([w - 0.01, 0.002, 0.06], [mid, 0.001, edge], '#ffc958');
    b.box([w - 0.11, 0.075, 0.025], [mid + 0.02, 0.0375, edge], '#d08025');
  }
  for (let i = 0; i < 9; i++)
    b.add(
      new THREE.PlaneGeometry(0.035, 1)
        .rotateX(-Math.PI / 2)
        .translate(x + 0.045 + (i * (w - 0.2)) / 8, 0.002, z),
      i === 0 ? '#ffda76' : '#66706c'
    );
  return b.finish();
}

// A full-width carriage with radiused ends. The glass, waist, radiator hood
// and roof fillets share the same returns, so light travels around the corners.
const COACH = {
  jade: '#40a18a',
  shadow: '#102d30',
  leaf: '#eeae43',
  ivory: '#fff0c8',
  alloy: '#bfc9bd',
  rubber: '#202933',
};
type CoachProfile = [height: number, inset: number][];
function wrap(b: PlotGeometry, end: number, layers: CoachProfile, paint: string, inside = false) {
  const xyz: number[] = [],
    indices: number[] = [],
    uv: number[] = [];
  const corners = inside ? 3 : 4,
    stride = 2 * (corners + 1);
  for (let i = 0; i < layers.length; i++) {
    const [height, inset] = layers[i];
    for (let j = 0; j < stride; j++) {
      const side = j <= corners ? -1 : 1;
      const a = ((j <= corners ? corners - j : j - corners - 1) * Math.PI) / (2 * corners);
      const seam = inside && (j === 0 || j === stride - 1);
      const x = seam
          ? 1.071
          : 0.81 + (0.286 - (height <= 0.57 && inset > 0 ? 0 : inset)) * Math.sin(a),
        z = seam ? 3.673 : 3.68 + (0.31 - inset) * Math.cos(a);
      xyz.push(end * side * x, height, end * z);
      uv.push(j / (stride - 1), i / (layers.length - 1));
      if (i && j) {
        const k = i * stride + j;
        if (inside) indices.push(k - stride - 1, k, k - stride, k - stride - 1, k - 1, k);
        else indices.push(k - stride - 1, k - stride, k, k - stride - 1, k, k - 1);
      }
    }
  }
  const surface = new THREE.BufferGeometry().setIndex(indices);
  surface.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  surface.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  surface.computeVertexNormals();
  b.add(surface, paint);
}

// The tyre runs clear of the painted lip. A rolled inner return, dark even
// against bright tarmac, closes the space between the two sides of the arch.
function wheelArches(b: PlotGeometry, side: number) {
  const skirt = new THREE.Shape();
  const u = (z: number) => -side * z;
  const left = side < 0 ? -3.68 : 3.68;
  const right = side < 0 ? 1.8 : -3.68;
  skirt.moveTo(u(left), 0.42);
  for (const z of side < 0 ? [-2.45, 1] : [1, -2.45]) {
    skirt.lineTo(u(z) - 0.466, 0.42);
    // Pin both spring points to the skirt datum. absarc adds an almost
    // duplicate first point here, leaving a zero-area face in each lining.
    for (let i = 1; i < 14; i++) {
      const a = (i * Math.PI) / 14;
      skirt.lineTo(u(z) - 0.466 * Math.cos(a), 0.42 + 0.466 * Math.sin(a));
    }
    skirt.lineTo(u(z) + 0.466, 0.42);
    for (const [inner, outer, x, tint] of [
      [0.448, 0.494, 1.098, COACH.rubber],
      [0.494, 0.52, 1.1, COACH.ivory],
    ] as const) {
      b.add(
        new THREE.RingGeometry(inner, outer, 14, 1, 0, Math.PI)
          .rotateY((side * Math.PI) / 2)
          .translate(side * x, 0.42, z),
        tint
      );
    }
  }
  skirt.lineTo(u(right), 0.42);
  skirt.lineTo(u(right), 1.095);
  skirt.lineTo(u(left), 1.095);
  skirt.closePath();
  b.add(
    new THREE.ShapeGeometry(skirt, 7).rotateY((side * Math.PI) / 2).translate(side * 1.096, 0, 0),
    GREEN
  );
  // The inside of the saloon has a solid lower lining, interrupted by the lift well.
  b.box([0.094, 0.156, Math.abs(right - left)], [side * 1.047, 1.017, (left + right) / 2], GREEN);
  const liner = new THREE.ShapeGeometry(skirt, 7)
    .rotateY((side * Math.PI) / 2)
    .translate(side * 1.06, 0, 0);
  const reverse = liner.getIndex();
  if (reverse)
    for (let i = 0; i < reverse.count; i += 3) {
      const a = reverse.getX(i);
      reverse.setX(i, reverse.getX(i + 1));
      reverse.setX(i + 1, a);
    }
  liner.computeVertexNormals();
  b.add(liner, COACH.shadow);
}

function coachEnds(b: PlotGeometry) {
  for (const end of [-1, 1]) {
    wrap(
      b,
      end,
      [
        [0.42, 0.045],
        [0.57, 0.02],
        [1.11, 0],
      ],
      GREEN
    );
    wrap(
      b,
      end,
      [
        [1.11, 0],
        [1.37, 0],
      ],
      COACH.jade
    );
    wrap(
      b,
      end,
      [
        [1.37, 0],
        [1.515, 0.004],
        [1.566, 0.015],
      ],
      CREAM
    );
    wrap(
      b,
      end,
      [
        [1.092, -0.001],
        [1.121, -0.002],
      ],
      COACH.leaf
    );
    wrap(
      b,
      end,
      [
        [0.478, 0.018],
        [0.52, -0.0015],
        [0.644, -0.0015],
        [0.665, 0.018],
      ],
      COACH.rubber
    );
    wrap(
      b,
      end,
      [
        [0.584, -0.004],
        [0.628, -0.004],
      ],
      COACH.alloy
    );
    wrap(
      b,
      end,
      [
        [2.429, 0.069],
        [2.502, 0.012],
        [2.781, 0],
        [2.838, 0.004],
      ],
      GREEN
    );
    wrap(
      b,
      end,
      [
        [2.753, -0.002],
        [2.776, -0.002],
      ],
      COACH.leaf
    );
    // Interior returns. The external shell winds away from a seated eye;
    // without the lining the road is visible through the headbox and skirt.
    wrap(
      b,
      end,
      [
        [0.545, 0.078],
        [1.59, 0.033],
      ],
      '#18413f',
      true
    );
    wrap(
      b,
      end,
      [
        [2.402, 0.082],
        [2.813, 0.098],
      ],
      CREAM,
      true
    );
    // A brass inlay and a narrow ash capping below the opening lights.
    for (const [y, h, tint] of [
      [1.465, 0.016, COACH.leaf],
      [1.501, 0.049, OAK],
    ] as const) {
      b.add(
        new THREE.PlaneGeometry(1.607, h)
          .rotateY(end > 0 ? Math.PI : 0)
          .translate(0, y, end * 3.941),
        tint
      );
    }
    // Glazing beads, recessed upper vents and the windscreen centre bar.
    b.box([1.68, 0.045, 0.044], [0, 1.577, end * 3.965], COACH.rubber);
    b.box([1.755, 0.051, 0.046], [0, 2.423, end * 3.925], COACH.rubber);
    for (const s of [-1, 1]) {
      b.add(
        new THREE.BoxGeometry(0.061, 0.913, 0.046)
          .rotateX(-end * 0.058)
          .translate(s * 0.806, 2, end * 3.954),
        CREAM
      );
      b.box([0.169, 0.137, 0.055], [s * 0.827, 0.581, end * 3.982], COACH.rubber);
    }
  }
  // The rear headbox houses a two-sided, painted valley frieze.
  b.box([1.65, 0.283, 0.118], [0, 2.565, -3.941], COACH.shadow);
  // Rolled destination headbox below the rain lip.
  b.rolled([1.771, 0.32, 0.085], [0, 2.608, 3.953], COACH.leaf, 0.04);
  b.add(new THREE.PlaneGeometry(1.728, 0.277).translate(0, 2.608, 4.003), COACH.shadow);
  b.add(new THREE.BoxGeometry(0.039, 0.83, 0.038).rotateX(-0.06).translate(0, 2, 3.95), CREAM);
  for (const s of [-1, 1]) {
    const x = s * 0.7;
    // Pairs of polished bezels with a black inset gasket around each lamp.
    b.add(
      new THREE.CylinderGeometry(0.145, 0.145, 0.048, 12, 1, true)
        .rotateX(Math.PI / 2)
        .translate(x, 0.97, 3.974),
      COACH.alloy
    );
    b.add(new THREE.RingGeometry(0.108, 0.145, 12).translate(x, 0.97, 3.999), COACH.alloy);
    b.add(new THREE.RingGeometry(0.085, 0.108, 12).translate(x, 0.97, 3.999), COACH.rubber);
    b.add(new THREE.CircleGeometry(0.045, 10).translate(x, 1.242, 3.997), COACH.leaf);
    b.box([0.17, 0.285, 0.082], [s * 0.85, 1.078, -3.963], COACH.rubber);
    // Rubber blades rest just beyond the raked windscreen.
    b.beam([s * 0.703, 1.586, 3.998], [s * 0.39, 1.969, 3.974], 0.023, COACH.rubber);
    b.beam([s * 0.609, 1.897, 3.988], [s * 0.13, 2.059, 3.977], 0.031, COACH.rubber);
  }
  b.rolled([0.904, 0.538, 0.089], [0, 0.974, 3.959], COACH.alloy, 0.043);
  b.add(new THREE.PlaneGeometry(0.807, 0.463).translate(0, 0.977, 4.006), COACH.shadow);
  for (let i = 0; i < 7; i++)
    b.add(new THREE.PlaneGeometry(0.745, 0.019).translate(0, 0.8 + i * 0.055, 4.009), COACH.alloy);
  b.add(new THREE.PlaneGeometry(0.048, 0.45).translate(0, 0.968, 4.012), COACH.leaf);
  b.add(new THREE.CircleGeometry(0.092, 12).translate(0, 1.044, 4.015), COACH.leaf);
  b.add(new THREE.CircleGeometry(0.069, 12).translate(0, 1.044, 4.018), COACH.jade);
  b.add(
    new THREE.PlaneGeometry(1.3, 0.444).rotateY(Math.PI).translate(0, 0.958, -4.001),
    COACH.rubber
  );
  for (let i = 0; i < 6; i++)
    b.add(
      new THREE.PlaneGeometry(1.239, 0.027).rotateY(Math.PI).translate(0, 0.807 + i * 0.06, -4.003),
      COACH.alloy
    );
}

function coachRoof(b: PlotGeometry) {
  const roof = new THREE.Shape();
  roof.moveTo(-0.803, -3.913);
  for (const side of [-1, 1]) {
    roof.quadraticCurveTo(side * 1.014, side * 3.913, side * 1.014, side * 3.662);
    roof.lineTo(side * 1.014, -side * 3.662);
    roof.quadraticCurveTo(side * 1.014, -side * 3.913, side * 0.803, -side * 3.913);
    roof.lineTo(-side * 0.803, -side * 3.913);
  }
  roof.closePath();
  b.add(
    new THREE.ExtrudeGeometry(roof, {
      depth: 0.064,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelThickness: 0.068,
      bevelSize: 0.082,
      curveSegments: 3,
    })
      .rotateX(-Math.PI / 2)
      .translate(0, 2.868, 0),
    CREAM
  );
  b.box([1.95, 0.1, 7.6], [0, 2.75, 0], GREEN);
}

// The upright ends are embedded in the cushions and the crossbar. Omit
// those faces and spend the triangles on the curved outside of the coach.
function seatTube(
  b: PlotGeometry,
  x: number,
  y: number,
  z: number,
  length: number,
  thickness: number,
  paint: string,
  horizontal = false,
  depth = thickness
) {
  if (horizontal) {
    // Two visible, capped ends. The undersides sit on the uprights.
    b.box([length, thickness, thickness], [x, y, z], paint);
    return;
  }
  const tube = new THREE.CylinderGeometry(
    thickness * Math.SQRT1_2,
    thickness * Math.SQRT1_2,
    length,
    4,
    1,
    true,
    Math.PI / 4
  ).toNonIndexed();
  tube.computeVertexNormals();
  b.add(tube.scale(1, 1, depth / thickness).translate(x, y, z), paint);
}

// Each cushion uses its own rest coordinates in the existing UV stream.
// Reserve negative U for these panels so no painted or metal part can
// acquire seat cloth, even when the lift or a door moves alongside one.
function upholster(g: THREE.BufferGeometry, x: number, y: number, z?: number) {
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i) - y;
    uv.setXY(i, p.getX(i) - x - 2, z === undefined ? v : p.getZ(i) - z - 0.48 * v);
  }
}

// The front corner lands against the forward doorpost at x = -1.012.
// Both clipped ends fit inside the rolled skirt and reach the saloon lining.
function endDeck(b: PlotGeometry, end: number) {
  const from = end > 0 ? 3 : 2.93;
  const deck = new THREE.Shape();
  deck.moveTo(end > 0 ? -1.012 : -1.06, -end * from);
  deck.lineTo(1.06, -end * from);
  deck.lineTo(1.071, -end * 3.76);
  deck.lineTo(0.89, -end * 3.93);
  deck.lineTo(-0.89, -end * 3.93);
  deck.lineTo(-1.071, -end * 3.76);
  deck.closePath();
  b.add(
    new THREE.ExtrudeGeometry(deck, { depth: 0.14, bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .translate(0, 0.44, 0),
    IRON
  );
}

function busBody() {
  const b = new PlotGeometry();
  // A real opening from the road to the deck, including the chair's bay.
  // Carry the deck inboard around both axles. A continuous full-width
  // slab would run straight through the upper halves of all four tyres.
  for (const [a, bound, width] of [
    [-2.93, -1.97, 1.59],
    [-1.97, 0.52, 2.12],
    [0.52, 1.48, 1.59],
    [1.48, 1.8, 2.12],
  ])
    b.box([width, 0.14, bound - a], [0, 0.51, (a + bound) / 2], IRON);
  for (const end of [-1, 1]) endDeck(b, end);
  // Close the exposed edge between the skirt and its lining at the lift.
  b.add(new THREE.PlaneGeometry(0.036, 0.519).translate(-1.078, 0.6795, 1.8), GREEN);
  const sill = BUS_PORTAL.x + BUS_PORTAL.liftWidth;
  b.box([1.06 - sill, 0.14, 1.2], [(1.06 + sill) / 2, 0.51, BUS_PORTAL.z], IRON);
  // Chassis rails return around the full lift stroke, including at road level.
  // Hubs seat into the rails by 5 mm, leaving 6 mm at the inner nuts.
  b.box([1.768, 0.245, 5.516], [0, 0.319, -1.05], '#263431');
  b.box([1.68, 0.157, 0.81], [0, 0.365, 3.435], IRON);
  for (const z of [1.751, 3.049]) seatTube(b, -0.955, 1.614, z, 2.11, 0.042, '#ffb83e');
  coachRoof(b);
  coachEnds(b);
  for (const side of [-1, 1]) {
    wheelArches(b, side);
    if (side < 0) b.box([0.084, 0.675, 0.68], [-1.054, 0.7575, 3.34], GREEN);
    // Both scrolls stop with the coachwork; neither crosses the boarding stroke.
    for (const [from, to] of side < 0
      ? [
          [-3.68, 1.8],
          [3, 3.68],
        ]
      : [[-3.68, 3.68]]) {
      const m = (from + to) / 2,
        w = to - from;
      b.box([0.086, 0.275, w], [side * 1.053, 1.2325, m], COACH.jade);
      b.box([0.09, 0.196, w], [side * 1.051, 1.468, m], CREAM);
      b.add(
        new THREE.PlaneGeometry(w, 0.03)
          .rotateY((side * Math.PI) / 2)
          .translate(side * 1.098, 1.107, m),
        COACH.leaf
      );
    }
    // Narrow coloured frames in a continuous upper clerestory.
    for (const z of [-3.68, -2.7, -1.5, -0.3, 0.9, 1.773, 3.027, 3.68])
      // Both ends seat inside the rails. Omit only those buried caps.
      seatTube(
        b,
        side * 1.049,
        2.119,
        z,
        1.135,
        0.082,
        Math.abs(z) === 3.68 ? GREEN : CREAM,
        false,
        0.054
      );
    b.box([0.092, 0.144, 7.36], [side * 1.05, 2.756, 0], GREEN);
    b.add(
      new THREE.PlaneGeometry(7.36, 0.023)
        .rotateY((side * Math.PI) / 2)
        .translate(side * 1.1, 2.766, 0),
      COACH.leaf
    );
    b.box([0.051, 0.034, 5.4], [side * 1.047, 2.422, -0.958], CREAM);
    b.box([0.068, 0.061, 5.4], [side * 1.053, 2.661, -0.958], CREAM);
  }
  // Rubber jamb returns behind the overlapping leaves. They stop outside
  // the opening so the whole width remains clear at the kerb.
  for (const side of [-1, 1]) {
    b.add(
      new THREE.PlaneGeometry(0.018, 2.31)
        .rotateY(-Math.PI / 2)
        .translate(-1.1, 1.575, BUS_PORTAL.z + side * 0.612),
      COACH.rubber
    );
    b.add(
      new THREE.PlaneGeometry(0.012, 2.31)
        .rotateY(side > 0 ? Math.PI : 0)
        .translate(-1.094, 1.575, BUS_PORTAL.z + side * 0.603),
      COACH.rubber
    );
  }
  // Enamel access tile just behind the moving leaf, on the kerb side.
  const tile = (g: THREE.BufferGeometry, depth = -1.1) =>
    g.rotateY(-Math.PI / 2).translate(depth, 1.313, 0.88);
  b.add(tile(new THREE.PlaneGeometry(0.32, 0.32), -1.098), '#165597');
  b.add(tile(new THREE.CircleGeometry(0.026, 12).translate(-0.032, 0.098, 0)), '#ffffff');
  b.add(
    tile(new THREE.RingGeometry(0.058, 0.075, 20, 1, 1.96, 4.07).translate(-0.038, -0.042, 0)),
    '#ffffff'
  );
  b.beam([-1.09, 1.365, 0.85], [-1.09, 1.298, 0.86], 0.02, CREAM);
  b.beam([-1.09, 1.298, 0.86], [-1.09, 1.298, 0.94], 0.02, CREAM);
  b.beam([-1.09, 1.298, 0.94], [-1.09, 1.223, 0.986], 0.02, CREAM);
  // Paired seats. Both the aisle and the lift well stay clear.
  for (const z of [-2.6, -1.3, 0, 1.2])
    for (const side of [-1, 1]) {
      b.rolled([0.62, 0.14, 0.8], [side * 0.65, 1.03, z], '#3f6c5b', 0.046, 0.16);
      upholster(b.parts[b.parts.length - 1], side * 0.65, 1.03, z);
      b.rolled([0.64, 0.65, 0.14], [side * 0.65, 1.43, z - 0.333], CREAM, 0.041, 0.1);
      b.add(new THREE.PlaneGeometry(0.52, 0.45).translate(side * 0.65, 1.43, z - 0.261), '#486a59');
      upholster(b.parts[b.parts.length - 1], side * 0.65, 1.43);
      seatTube(b, side * 0.65, 0.77, z, 0.46, 0.055, IRON);
      // Three sides of a grab rail, behind each backrest and clear of the aisle.
      for (const edge of [-1, 1])
        seatTube(b, side * 0.65 + edge * 0.22, 1.7, z - 0.4, 0.19, 0.025, '#ceb37b');
      seatTube(b, side * 0.65, 1.795, z - 0.4, 0.465, 0.025, '#ceb37b', true);
    }
  // Oiled ash window cappings, stitched seat edging and brass bell pushes.
  // Keep every fitting behind the forward bulkhead and outside the lift.
  for (const side of [-1, 1]) {
    b.box([0.065, 0.046, 5.53], [side * 0.997, 1.52, -1.09], OAK);
    for (const z of [-2.6, -1.3, 0, 1.2]) {
      b.add(new THREE.PlaneGeometry(0.48, 0.022).translate(side * 0.65, 1.6, z - 0.256), '#c5a46e');
      for (const x of [-0.19, 0.19])
        b.add(
          new THREE.PlaneGeometry(0.018, 0.37).translate(side * 0.65 + x, 1.415, z - 0.258),
          '#618472'
        );
    }
    // Cover the exposed tyre crowns under the window seats.
    for (const z of [-2.45, 1]) {
      // Fold the upper face and both ends out to the wall. The narrow
      // inner cheek still clears the rotating tyre; the outer part is
      // open underneath, lined by the half-cylinder below.
      const cover = new THREE.BoxGeometry(0.1, 0.46, 0.972);
      const points = cover.getAttribute('position'),
        face = cover.getAttribute('normal');
      for (let i = 0; i < points.count; i++) {
        if (points.getX(i) > 0 && (face.getY(i) > 0 || face.getZ(i) !== 0)) points.setX(i, 0.233);
      }
      b.add(cover.rotateY(side < 0 ? Math.PI : 0).translate(side * 0.832, 0.667, z), COACH.shadow);
      // Even the middle of a chord clears a .42 m tyre by more than 2 cm.
      const well = new THREE.CylinderGeometry(0.456, 0.456, 0.213, 8, 1, true, 0, Math.PI)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.988, 0.42, z);
      const index = well.getIndex()!;
      for (let i = 0; i < index.count; i += 3) {
        const old = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, old);
      }
      well.computeVertexNormals();
      b.add(well, COACH.rubber);
    }
    for (const z of [-2.7, -0.3, 0.9]) {
      b.box([0.06, 0.146, 0.094], [side * 0.993, 1.74, z], '#bc9654');
      b.add(
        new THREE.CircleGeometry(0.033, 10)
          .rotateY((-side * Math.PI) / 2)
          .translate(side * 0.961, 1.74, z),
        '#922e22'
      );
    }
  }
  // Shape and extrusion UVs are signed metres. Translate each island
  // intact so the apron, wheel liners and roof never opt into the weave.
  for (const part of b.parts) {
    if (!(part instanceof THREE.ShapeGeometry || part instanceof THREE.ExtrudeGeometry)) continue;
    const uv = part.getAttribute('uv');
    let left = 0;
    for (let i = 0; i < uv.count; i++) left = Math.min(left, uv.getX(i));
    if (left < 0) for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) - left);
  }
  // The rain rail catches a brighter edge. The apron and underframe
  // see the darker reflection of the road, with a soft break at the waist.
  const body = b.finish();
  const p = body.getAttribute('position'),
    c = body.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      x = Math.abs(p.getX(i));
    const value =
      (0.49 + 0.61 * THREE.MathUtils.smoothstep(y, 0.26, 1.08)) *
      (1 -
        0.25 *
          THREE.MathUtils.smoothstep(y, 2.45, 2.79) *
          (1 - THREE.MathUtils.smoothstep(y, 2.8, 2.92))) *
      (x > 0.99 && Math.abs(y - 1.365) < 0.015 ? 0.72 : 1);
    c.setXYZ(i, c.getX(i) * value, c.getY(i) * value, c.getZ(i) * value);
  }
  return body;
}
function busWindows() {
  const b = new PlotGeometry();
  for (const side of [-1, 1]) {
    for (const [z, length] of side < 0
      ? [
          [-0.95, 5.46],
          [3.35, 0.66],
        ]
      : [[0, 7.36]])
      b.add(
        new THREE.PlaneGeometry(length, 1.13)
          .rotateY((side * Math.PI) / 2)
          .translate(side * 1.055, 2.126, z),
        '#ffffff'
      );
    wrap(
      b,
      side,
      [
        [1.563, 0.024],
        [2.43, 0.073],
      ],
      '#ffffff'
    );
  }
  return b.finish();
}
function door() {
  const b = new PlotGeometry();
  // The two leaves slide past the outboard edge of the lift and
  // the raised coachwork. Lap the jamb by 40 mm at the trailing edge;
  // the other edge meets its reflected partner at the middle of the step.
  b.rolled([0.04, 0.96, 0.64], [0, 1, -0.02], GREEN, 0.012);
  b.add(
    new THREE.PlaneGeometry(0.61, 0.018).rotateY(-Math.PI / 2).translate(-0.023, 1.345, -0.02),
    COACH.leaf
  );
  b.box([0.044, 1.21, 0.11], [0.002, 2.085, -0.285], GREEN);
  b.box([0.04, 1.21, 0.07], [0, 2.085, 0.265], GREEN);
  b.box([0.044, 0.12, 0.64], [0.002, 2.66, -0.02], GREEN);
  b.box([0.046, 0.117, 0.63], [0, 1.4185, -0.02], CREAM);
  b.box([0.04, 0.24, 0.022], [-0.019, 1.25, 0.2], CREAM);
  return b.finish();
}
function doorGlass() {
  const b = new PlotGeometry();
  b.add(
    new THREE.PlaneGeometry(0.46, 1.13).rotateY(-Math.PI / 2).translate(-0.015, 2.035, 0),
    '#ffffff'
  );
  return b.finish();
}
function wheel(radius: number, width: number) {
  const b = new PlotGeometry();
  // Dished hubs and rounded sidewalls catch a narrow moving highlight.
  const profile = [
    [0.35, 0.5],
    [0.74, 0.5],
    [0.93, 0.46],
    [1, 0.29],
    [1, -0.29],
    [0.93, -0.46],
    [0.74, -0.5],
    [0.35, -0.5],
  ];
  b.add(
    new THREE.LatheGeometry(
      profile.reverse().map(([r, h]) => new THREE.Vector2(r * radius, h * width)),
      radius > 0.3 ? 20 : 12
    ).rotateZ(Math.PI / 2),
    '#323335'
  );
  b.add(
    new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, width + 0.042, 12).rotateZ(
      Math.PI / 2
    ),
    COACH.leaf
  );
  for (const side of [-1, 1])
    b.add(
      new THREE.CircleGeometry(radius * 0.531, 16)
        .rotateY((side * Math.PI) / 2)
        .translate(side * (width / 2 + 0.004), 0, 0),
      COACH.alloy
    );
  for (const side of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      b.add(
        // Six flats on each wheel nut. A fan from a perimeter vertex
        // uses four triangles, rather than six to a redundant centre.
        new THREE.CircleGeometry(0.019, 6)
          .setIndex([1, 2, 3, 1, 3, 4, 1, 4, 5, 1, 5, 6])
          .rotateY((side * Math.PI) / 2)
          .translate(
            side * (width / 2 + 0.01),
            Math.cos(angle) * radius * 0.33,
            Math.sin(angle) * radius * 0.33
          ),
        COACH.shadow
      );
    }
  return b.finish();
}
function cart() {
  const b = new PlotGeometry();
  for (const [index, x] of [-0.32, -0.16, 0, 0.16, 0.32].entries())
    b.box([0.145, 0.06, 0.91], [x, 0.44, 0], [OAK, '#8e6c49', '#a07d57'][index % 3]);
  for (const side of [-1, 1]) {
    for (const y of [0.57, 0.76]) b.box([0.055, 0.12, 0.94], [side * 0.4, y, 0], OAK);
    for (const z of [-0.46, 0.46]) b.box([0.065, 0.55, 0.065], [side * 0.4, 0.56, z], IRON);
    b.beam([side * 0.32, 0.38, -0.35], [side * 0.32, 1.04, -1.22], 0.05, IRON);
    b.add(
      new THREE.CylinderGeometry(0.035, 0.035, 0.26, 8)
        .rotateX(Math.PI / 2)
        .translate(side * 0.32, 1.05, -1.2),
      OAK
    );
  }
  for (const y of [0.58, 0.77]) b.box([0.8, 0.12, 0.055], [0, y, 0.46], OAK);
  b.box([1.08, 0.055, 0.055], [0, 0.27, 0], IRON);
  return b.finish();
}
function flourSacks() {
  const b = new PlotGeometry();
  // Seat thread on the actual faceted cloth, rather than hovering on an ellipse.
  const cloth = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 0).scale(0.18, 0.25, 0.19),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  );
  const stitchDepths = [0.59, 0.64, 0.69, 0.74].map((y) => ({
    y,
    z: new THREE.Raycaster(
      new THREE.Vector3(0.105, y - 0.68, 0.3),
      new THREE.Vector3(0, 0, -1)
    ).intersectObject(cloth)[0].point.z,
  }));
  cloth.geometry.dispose();
  cloth.material.dispose();
  for (const x of [-0.19, 0.19])
    for (const z of [-0.22, 0.2]) {
      b.round([x, 0.68, z], [0.18, 0.25, 0.19], CREAM);
      b.round([x, 0.91, z], [0.08, 0.07, 0.085], '#c7b68d');
      b.box([0.06, 0.055, 0.018], [x, 0.69, z + 0.174], GREEN);
      // Neck binding and short stitched seam stay within the existing sack bounds.
      b.add(
        new THREE.TorusGeometry(0.068, 0.009, 3, 8).rotateX(Math.PI / 2).translate(x, 0.895, z),
        '#8c7957'
      );
      for (const stitch of stitchDepths)
        b.box([0.018, 0.009, 0.009], [x + 0.105, stitch.y, z + stitch.z + 0.002], '#af9d76');
    }
  return b.finish();
}
export const COMMUNITY_TRANSIT_GEOMETRY = Object.freeze({
  bus: busBody(),
  transfers: coachTransfers(),
  contact: footprint(
    [0, -0.25, 1.95, 5.67, 0.89],
    [0, -0.45, 1.44, 4.9, 0.94],
    [0, 2.79, 1.55, 1.64, 0.67],
    ...[-2.45, 1].flatMap((z) =>
      [-0.995, 0.995].flatMap((x) => [
        [x, z, 0.54, 0.83, 0.88] as const,
        [x, z, 0.262, 0.398, 0.99] as const,
      ])
    )
  ),
  roadBeams: footprint(
    ...[-1, 1].flatMap((side) => [
      [side * 0.77, 7.3, 1.83, 3.79, 0.52, '#ffe1a5', 0.59] as const,
      [side * 0.7, 5.51, 0.93, 1.68, 0.29, '#fff0c8', 0.39] as const,
      [side * 0.85, -4.33, 0.48, 1.23, 0.27, '#ff4f24'] as const,
    ]),
    [-1.2, 2.4, 1.8, 1.43, 0.29, '#ffe5aa']
  ),
  lift: busLift(),
  headlamps: busOptics(true),
  rearLamps: busOptics(false),
  windows: busWindows(),
  door: door(),
  doorGlass: doorGlass(),
  busWheel: wheel(0.42, 0.19),
  cart: cart(),
  cartWheel: wheel(0.27, 0.11),
  sacks: flourSacks(),
});

/** Physical doorway opens monotonically, even when the schedule jumps.
 * Working if both leaves clear the 1.2m portal at progress1 and close without drift.
 */
export function communityDoorPositions(progress: number, out: [number, number] = [0, 0]) {
  const p = Number.isFinite(progress) ? THREE.MathUtils.clamp(progress, 0, 1) : 0;
  out[0] = 2.1 - p * COMMUNITY_BUS_LAYOUT.doorTravel;
  out[1] = 2.7 + p * COMMUNITY_BUS_LAYOUT.doorTravel;
  return out;
}
const axleY = COMMUNITY_BUS_LAYOUT.wheelRadius + EXTERIOR_LAYERS.ground;
const BUS_WHEELS = [
  [-0.995, axleY, -2.45],
  [0.995, axleY, -2.45],
  [-0.995, axleY, 1],
  [0.995, axleY, 1],
] as const;
const CART_WHEELS = [
  [-0.48, 0.27, 0],
  [0.48, 0.27, 0],
] as const;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const SCALE = new THREE.Vector3(1, 1, 1);

function RollingWheels({
  radius,
  geometry,
  positions,
  movement,
}: {
  radius: number;
  geometry: THREE.BufferGeometry;
  positions: readonly (readonly [number, number, number])[];
  movement: { current: number };
}) {
  const wheels = useRef<THREE.InstancedMesh>(null);
  const lastMovementRef = useRef(Number.NaN);
  const scratch = useRef({
    matrix: new THREE.Matrix4(),
    rotation: new THREE.Quaternion(),
    position: new THREE.Vector3(),
  });
  useFrame(() => {
    if (!wheels.current || movement.current === lastMovementRef.current) return;
    lastMovementRef.current = movement.current;
    const s = scratch.current;
    s.rotation.setFromAxisAngle(X_AXIS, movement.current / radius);
    const wheelMesh = wheels.current;
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      s.position.set(p[0], p[1], p[2]);
      wheelMesh.setMatrixAt(i, s.matrix.compose(s.position, s.rotation, SCALE));
    }
    wheelMesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={wheels}
      args={[
        geometry,
        geometry === COMMUNITY_TRANSIT_GEOMETRY.busWheel ? COACH_WHEELS : RUBBER,
        positions.length,
      ]}
      castShadow
      receiveShadow
      frustumCulled={false}
    />
  );
}

export function CommunityBus({ pose }: { pose: CommunityBusPose }) {
  useEffect(() => clearCoachFrame, []);
  const root = useRef<THREE.Group>(null);
  const lift = useRef<THREE.Mesh>(null);
  const showContact = useGraphicsStore(
    ({ graphics: { perfDebug: p } }) => !p.disableAmbientOcclusion && !p.disableDepthPolish
  );
  const frontDoor = useRef<THREE.Group>(null);
  const rearDoor = useRef<THREE.Group>(null);
  const state = useRef({
    doors: communityDoorPositions(0),
    open: 0,
    x: pose.x,
    z: pose.z,
    visible: false,
  });
  const movement = useRef(0);
  useFrame((_, delta) => {
    if (!root.current) return;
    const valid =
      Number.isFinite(pose.x) && Number.isFinite(pose.z) && Number.isFinite(pose.rotation);
    root.current.userData.communityServiceOpen = pose.serviceOpen ?? pose.visible;
    root.current.userData.communityDoorsOpen = pose.doorsOpen;
    root.current.visible = pose.visible && valid;
    if (!root.current.visible) {
      clearCoachFrame();
      state.current.visible = false;
      return;
    }
    if (state.current.visible)
      movement.current += Math.hypot(pose.x - state.current.x, pose.z - state.current.z);
    state.current.x = pose.x;
    state.current.z = pose.z;
    state.current.visible = true;
    root.current.position.set(pose.x, 0, pose.z);
    root.current.rotation.y = pose.rotation;
    setCommunityBusLampLevel(EXTERIOR_LAMP_LEVEL.value);
    updateCoachFrame(pose.x, pose.z, pose.rotation, EXTERIOR_LAMP_LEVEL.value);
    // Scheduled poses already include the whole opening stroke. Preserve
    // damped travel for a legacy pose that supplies only a door command.
    const target = Number(pose.doorsOpen);
    state.current.open =
      pose.doorProgress ??
      THREE.MathUtils.damp(
        state.current.open,
        Number.isFinite(target) ? THREE.MathUtils.clamp(target, 0, 1) : 0,
        9,
        Math.min(delta, 0.1)
      );
    if (lift.current) lift.current.position.y = liftSurfaceY(pose.liftHeight ?? BUS_PORTAL.floor);
    const [rear, front] = communityDoorPositions(state.current.open, state.current.doors);
    if (rearDoor.current) rearDoor.current.position.z = rear;
    if (frontDoor.current) frontDoor.current.position.z = front;
  });
  return (
    <group
      ref={root}
      name="community-autonomous-village-bus"
      visible={false}
      userData={{ noStaticBatch: true, dynamic: true }}
      dispose={null}
    >
      <mesh
        name="route-42-contact"
        geometry={COMMUNITY_TRANSIT_GEOMETRY.contact}
        material={tyreShade}
        visible={showContact}
        position-y={EXTERIOR_LAYERS.groundOverlay}
        renderOrder={RENDER_ORDER.floorEffects}
        raycast={noHit}
      />
      <mesh
        name="route-42-road-light"
        geometry={COMMUNITY_TRANSIT_GEOMETRY.roadBeams}
        material={lampSpill}
        position-y={EXTERIOR_LAYERS.groundOverlay}
        renderOrder={RENDER_ORDER.floorEffects}
        raycast={noHit}
      />
      <mesh
        name="route-42-coachlines"
        geometry={COMMUNITY_TRANSIT_GEOMETRY.transfers}
        material={transferPaint()}
        receiveShadow
        raycast={noHit}
      />
      <mesh ref={lift} geometry={COMMUNITY_TRANSIT_GEOMETRY.lift} material={PAINT} receiveShadow />
      <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.bus} material={PAINT} castShadow receiveShadow />
      <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.windows} material={GLASS} />
      <mesh
        name="community-bus-headlamps"
        geometry={COMMUNITY_TRANSIT_GEOMETRY.headlamps}
        material={HEADLAMP}
        receiveShadow
      />
      <mesh
        name="community-bus-rear-lamps"
        geometry={COMMUNITY_TRANSIT_GEOMETRY.rearLamps}
        material={REAR_LAMP}
        receiveShadow
      />
      <RollingWheels
        radius={COMMUNITY_BUS_LAYOUT.wheelRadius}
        geometry={COMMUNITY_TRANSIT_GEOMETRY.busWheel}
        positions={BUS_WHEELS}
        movement={movement}
      />
      <group ref={rearDoor} position={[COMMUNITY_BUS_LAYOUT.doorTrackX, 0, 2.1]}>
        <mesh
          geometry={COMMUNITY_TRANSIT_GEOMETRY.door}
          material={PAINT}
          castShadow
          receiveShadow
        />
        <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.doorGlass} material={GLASS} />
      </group>
      <group ref={frontDoor} position={[COMMUNITY_BUS_LAYOUT.doorTrackX, 0, 2.7]} scale-z={-1}>
        <mesh
          geometry={COMMUNITY_TRANSIT_GEOMETRY.door}
          material={PAINT}
          castShadow
          receiveShadow
        />
        <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.doorGlass} material={GLASS} />
      </group>
      <SceneText
        position={[0, 2.612, 4.01]}
        fontSize={0.152}
        anchorX="center"
        anchorY="middle"
        material={SIGN}
      >
        42 MILL &amp; VILLAGE
      </SceneText>
    </group>
  );
}

export function DeliveryHandcart({ pose }: { pose: DeliveryHandcartPose }) {
  const root = useRef<THREE.Group>(null);
  const load = useRef<THREE.Mesh>(null);
  const movement = useRef(0);
  const previous = useRef({ x: pose.position[0], z: pose.position[2], visible: false });
  useFrame(() => {
    if (!root.current) return;
    root.current.visible =
      pose.visible && pose.position.every(Number.isFinite) && Number.isFinite(pose.rotation);
    if (!root.current.visible) {
      previous.current.visible = false;
      return;
    }
    const [x, y, z] = pose.position;
    if (previous.current.visible)
      movement.current += Math.hypot(x - previous.current.x, z - previous.current.z);
    previous.current.x = x;
    previous.current.z = z;
    previous.current.visible = true;
    root.current.position.set(x, y, z);
    root.current.rotation.y = pose.rotation;
    if (load.current) load.current.visible = pose.loaded;
  });
  return (
    <group
      ref={root}
      name="community-flour-handcart"
      visible={false}
      userData={{ noStaticBatch: true, dynamic: true }}
      dispose={null}
    >
      <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.cart} material={PAINT} castShadow receiveShadow />
      <RollingWheels
        radius={0.27}
        geometry={COMMUNITY_TRANSIT_GEOMETRY.cartWheel}
        positions={CART_WHEELS}
        movement={movement}
      />
      <mesh
        ref={load}
        geometry={COMMUNITY_TRANSIT_GEOMETRY.sacks}
        material={PAINT}
        castShadow
        receiveShadow
      />
    </group>
  );
}

export interface CommunityBicyclePose {
  x: number;
  z: number;
  rotation: number;
  visible: boolean;
  /** Right pedal begins at top dead centre; radians about the local +X axle. */
  pedalPhase: number;
}
export const COMMUNITY_BICYCLE_LAYOUT = Object.freeze({
  wheelRadius: 0.34,
  saddle: Object.freeze([0, 0.86, -0.1] as const),
  pedalAxle: Object.freeze([0, 0.36, 0.04] as const),
  crankRadius: 0.15,
  grips: Object.freeze([
    Object.freeze([-0.23, 1.08, 0.57] as const),
    Object.freeze([0.23, 1.08, 0.57] as const),
  ]),
});

function bicycleFrame() {
  const b = new PlotGeometry();
  const axle = COMMUNITY_BICYCLE_LAYOUT.pedalAxle;
  const seat: readonly [number, number, number] = [0, 0.78, -0.1];
  const head: readonly [number, number, number] = [0, 0.77, 0.48];
  b.beam(axle, seat, 0.034, GREEN);
  b.beam(axle, head, 0.036, GREEN);
  b.beam(seat, head, 0.03, GREEN);
  for (const side of [-1, 1]) {
    const rear: readonly [number, number, number] = [side * 0.065, 0.34, -0.58];
    b.beam(rear, seat, 0.023, GREEN);
    b.beam(rear, axle, 0.025, GREEN);
    b.beam([side * 0.065, 0.34, 0.63], head, 0.026, GREEN);
    b.beam([side * 0.065, 0.34, -0.58], [side * 0.1, 0.76, -0.46], 0.012, IRON);
  }
  b.beam(seat, [0, 0.85, -0.1], 0.024, '#aaa998');
  // Sculpted touring leather saddle (exact top y = 0.86 at [0, -0.1]) with twin rear coil springs
  b.add(new RoundedBoxGeometry(0.185, 0.044, 0.16, 1, 0.014).translate(0, 0.838, -0.12), '#714b34');
  b.box([0.088, 0.036, 0.135], [0, 0.841, 0.005], '#714b34');
  for (const side of [-1, 1])
    b.add(
      new THREE.CylinderGeometry(0.015, 0.017, 0.044, 6).translate(side * 0.052, 0.8, -0.17),
      '#aaa998'
    );
  b.beam(head, [0, 1.04, 0.54], 0.025, '#aaa998');
  for (const side of [-1, 1]) {
    b.beam([0, 1.04, 0.54], [side * 0.23, 1.08, 0.57], 0.022, '#aaa998');
    b.add(
      new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.23, 1.08, 0.57),
      '#714b34'
    );
    // Swept chrome brake lever tucked neatly ahead of each grip
    b.beam([side * 0.16, 1.055, 0.575], [side * 0.24, 1.042, 0.605], 0.009, '#b8bab0');
  }
  // Classic brass handlebar bell and chrome round front headlamp
  b.add(new THREE.CylinderGeometry(0.022, 0.026, 0.02, 8).translate(-0.12, 1.095, 0.56), '#c9a64c');
  b.add(
    new THREE.CylinderGeometry(0.036, 0.028, 0.075, 10)
      .rotateX(Math.PI / 2)
      .translate(0, 0.84, 0.56),
    '#b8bab0'
  );
  b.add(
    new THREE.CylinderGeometry(0.033, 0.033, 0.012, 10)
      .rotateX(Math.PI / 2)
      .translate(0, 0.84, 0.6),
    '#fff4d2'
  );
  // Woven wicker commuter front basket strapped to the handlebar stem (|x| <= 0.135)
  b.box([0.26, 0.165, 0.18], [0, 0.96, 0.68], '#b88e56');
  b.box([0.275, 0.024, 0.195], [0, 1.042, 0.68], '#9c7340');
  b.box([0.22, 0.035, 0.14], [0, 1.03, 0.68], '#6e512e');
  for (const side of [-1, 1]) {
    b.box([0.022, 0.055, 0.04], [side * 0.085, 1.03, 0.575], '#5c3c28');
    b.beam([side * 0.065, 0.34, 0.63], [side * 0.04, 0.67, 0.42], 0.008, '#aaa998');
    b.beam([side * 0.065, 0.34, -0.58], [side * 0.04, 0.55, -0.88], 0.008, '#aaa998');
  }
  // Practical chain guard, mudguards and rear luggage rack distinguish the town bicycle.
  b.beam([0.09, 0.36, 0.04], [0.09, 0.34, -0.58], 0.105, GREEN);
  b.add(
    new THREE.CylinderGeometry(0.105, 0.105, 0.035, 16)
      .rotateZ(Math.PI / 2)
      .translate(0.1, 0.36, 0.04),
    GREEN
  );
  b.add(
    new THREE.CylinderGeometry(0.025, 0.025, 0.34, 10).rotateZ(Math.PI / 2).translate(...axle),
    IRON
  );
  for (const z of [-0.58, 0.63])
    b.add(
      new THREE.TorusGeometry(0.37, 0.016, 6, 20, Math.PI)
        .rotateY(Math.PI / 2)
        .translate(0, 0.34, z),
      CREAM
    );
  for (const x of [-0.1, 0, 0.1]) b.box([0.016, 0.02, 0.36], [x, 0.765, -0.51], IRON);
  for (const z of [-0.68, -0.34]) b.box([0.22, 0.02, 0.016], [0, 0.765, z], IRON);
  // Seated rear tail reflector mounted directly onto the rear rack rail (fixes floating offset)
  b.box([0.05, 0.042, 0.022], [0, 0.765, -0.698], '#c43b2b');
  return b.finish();
}
function bicycleWheel() {
  const b = new PlotGeometry();
  b.add(new THREE.TorusGeometry(0.32, 0.02, 7, 28).rotateY(Math.PI / 2), '#262c29');
  b.add(new THREE.TorusGeometry(0.299, 0.01, 5, 28).rotateY(Math.PI / 2), '#b3b5a9');
  b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.09, 10).rotateZ(Math.PI / 2), '#aaa998');
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    b.beam(
      [i % 2 ? -0.028 : 0.028, 0, 0],
      [0, Math.sin(angle) * 0.3, Math.cos(angle) * 0.3],
      0.006,
      '#bbbdb1'
    );
  }
  return b.finish();
}
const crank = new PlotGeometry();
crank.box([0.022, 0.15, 0.024], [0, 0.075, 0], '#a4a795');
const pedal = new PlotGeometry();
pedal.box([0.12, 0.025, 0.085], [0, 0, 0], '#3b433b');
for (const z of [-0.035, 0.035]) pedal.box([0.105, 0.013, 0.008], [0, 0.018, z], '#8b8971');
export const COMMUNITY_BICYCLE_GEOMETRY = Object.freeze({
  frame: bicycleFrame(),
  wheel: bicycleWheel(),
  crank: crank.finish(),
  pedal: pedal.finish(),
});

/** Same opposed, ground-referenced targets used by the separately posed cyclist. */
export function communityBicyclePedals(phase: number) {
  const finitePhase = Number.isFinite(phase) ? phase : 0;
  const y = 0.15 * Math.cos(finitePhase);
  const z = 0.15 * Math.sin(finitePhase);
  return [
    [0.16, 0.36 + y, 0.04 + z],
    [-0.16, 0.36 - y, 0.04 - z],
  ] as const;
}
const BICYCLE_WHEELS = [
  [0, 0.34, -0.58],
  [0, 0.34, 0.63],
] as const;

export function CommunityBicycle({ pose }: { pose: CommunityBicyclePose }) {
  const root = useRef<THREE.Group>(null);
  const cranks = useRef<THREE.InstancedMesh>(null);
  const pedals = useRef<THREE.InstancedMesh>(null);
  const movement = useRef(0);
  const lastPhaseRef = useRef(Number.NaN);
  const previous = useRef({ x: pose.x, z: pose.z, visible: false });
  const scratch = useRef({
    matrix: new THREE.Matrix4(),
    rotation: new THREE.Quaternion(),
    position: new THREE.Vector3(),
  });
  useFrame(() => {
    if (!root.current) return;
    root.current.visible =
      pose.visible &&
      Number.isFinite(pose.x) &&
      Number.isFinite(pose.z) &&
      Number.isFinite(pose.rotation);
    if (!root.current.visible) {
      previous.current.visible = false;
      return;
    }
    if (previous.current.visible)
      movement.current += Math.hypot(pose.x - previous.current.x, pose.z - previous.current.z);
    previous.current.x = pose.x;
    previous.current.z = pose.z;
    previous.current.visible = true;
    root.current.position.set(pose.x, 0, pose.z);
    root.current.rotation.y = pose.rotation;
    const phase = Number.isFinite(pose.pedalPhase) ? pose.pedalPhase : 0;
    if (phase === lastPhaseRef.current) return;
    lastPhaseRef.current = phase;
    const targets = communityBicyclePedals(phase);
    const s = scratch.current;
    const crankMesh = cranks.current;
    const pedalMesh = pedals.current;
    for (let index = 0; index < targets.length; index++) {
      const target = targets[index];
      s.position.set(index === 0 ? 0.16 : -0.16, 0.36, 0.04);
      s.rotation.setFromAxisAngle(X_AXIS, phase + index * Math.PI);
      crankMesh?.setMatrixAt(index, s.matrix.compose(s.position, s.rotation, SCALE));
      s.position.set(target[0], target[1], target[2]);
      s.rotation.identity();
      pedalMesh?.setMatrixAt(index, s.matrix.compose(s.position, s.rotation, SCALE));
    }
    if (crankMesh) crankMesh.instanceMatrix.needsUpdate = true;
    if (pedalMesh) pedalMesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <group
      ref={root}
      name="community-upright-bicycle"
      visible={false}
      userData={{ noStaticBatch: true, dynamic: true }}
      dispose={null}
    >
      <mesh geometry={COMMUNITY_BICYCLE_GEOMETRY.frame} material={PAINT} castShadow receiveShadow />
      <RollingWheels
        radius={0.34}
        geometry={COMMUNITY_BICYCLE_GEOMETRY.wheel}
        positions={BICYCLE_WHEELS}
        movement={movement}
      />
      <instancedMesh
        ref={cranks}
        args={[COMMUNITY_BICYCLE_GEOMETRY.crank, PAINT, 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={pedals}
        args={[COMMUNITY_BICYCLE_GEOMETRY.pedal, RUBBER, 2]}
        frustumCulled={false}
      />
    </group>
  );
}
