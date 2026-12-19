import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MILL_CYCLE_STAND } from '../../constants/meadowWay';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

const GREEN = '#218073';
const CREAM = '#f4e4c2';
const IRON = '#394844';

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

function bicycleFrame(paint = GREEN, basket = true) {
  const b = new PlotGeometry();
  const axle = COMMUNITY_BICYCLE_LAYOUT.pedalAxle;
  const seat: readonly [number, number, number] = [0, 0.78, -0.1];
  const head: readonly [number, number, number] = [0, 0.77, 0.48];
  b.beam(axle, seat, 0.034, paint);
  b.beam(axle, head, 0.036, paint);
  b.beam(seat, head, 0.03, paint);
  for (const side of [-1, 1]) {
    const rear: readonly [number, number, number] = [side * 0.065, 0.34, -0.58];
    b.beam(rear, seat, 0.023, paint);
    b.beam(rear, axle, 0.025, paint);
    b.beam([side * 0.065, 0.34, 0.63], head, 0.026, paint);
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
  if (basket) {
    b.box([0.26, 0.165, 0.18], [0, 0.96, 0.68], '#b88e56');
    b.box([0.275, 0.024, 0.195], [0, 1.042, 0.68], '#9c7340');
    b.box([0.22, 0.035, 0.14], [0, 1.03, 0.68], '#6e512e');
    for (const side of [-1, 1]) {
      b.box([0.022, 0.055, 0.04], [side * 0.085, 1.03, 0.575], '#5c3c28');
    }
  }
  for (const side of [-1, 1]) {
    b.beam([side * 0.065, 0.34, 0.63], [side * 0.04, 0.67, 0.42], 0.008, '#aaa998');
    b.beam([side * 0.065, 0.34, -0.58], [side * 0.04, 0.55, -0.88], 0.008, '#aaa998');
  }
  // Practical chain guard, mudguards and rear luggage rack distinguish the town bicycle.
  b.beam([0.09, 0.36, 0.04], [0.09, 0.34, -0.58], 0.105, paint);
  b.add(
    new THREE.CylinderGeometry(0.105, 0.105, 0.035, 16)
      .rotateZ(Math.PI / 2)
      .translate(0.1, 0.36, 0.04),
    paint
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
export const BICYCLE_WHEELS = [
  [0, 0.34, -0.58],
  [0, 0.34, 0.63],
] as const;

/** The two commuters leave smaller town frames at the stop. Preserve the
 * wheel, crank and saddle fits from the ridden model. Consume only owned
 * copies in the verge batch: PlotGeometry.finish disposes all its inputs. */
export function addParkedCycles(g: PlotGeometry) {
  const { wheel, crank, pedal } = COMMUNITY_BICYCLE_GEOMETRY;
  const { x, z, top, scale, lean } = MILL_CYCLE_STAND;
  for (const [side, colour, phase] of [
    [-1, '#3c6e59', 0.86],
    [1, '#c9822b', 2.69],
  ] as const) {
    const place = (part: THREE.BufferGeometry) =>
      g.parts.push(part.scale(scale, scale, scale).translate(x + side * 0.55 + lean, top, z));
    place(bicycleFrame(colour, side < 0));
    for (const [u, v, w] of BICYCLE_WHEELS) place(wheel.clone().translate(u, v, w));
    const feet = communityBicyclePedals(phase);
    for (const [index, target] of feet.entries()) {
      place(
        crank
          .clone()
          .rotateX(phase + index * Math.PI)
          .translate(target[0], 0.36, 0.04)
      );
      place(pedal.clone().translate(target[0], target[1], target[2]));
    }
  }
}
