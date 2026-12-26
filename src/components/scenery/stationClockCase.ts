/**
 * Riverside Station's three outdoor clocks (A18): the drum on the street front,
 * the one under platform 1's canopy and the one in platform 2's shelter. Two dials
 * each, all six on the plant's own time and lit from behind after dark.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lampLitCopy } from '../../utils/lampLitCopy';
import { dialNumerals, onDial, type ClockDial } from '../clocks/clockDials';

/** The street clock hangs clear of the wall (face at x 139.96) and of the nameboard's lettering. */
export const FRONT_CLOCK = { x: 139.34, y: 4.45, z: 52.35, radius: 0.43, half: 0.115 } as const;
/** Hands and numerals alike. */
const HANDS = '#15191a';

const pair = (
  id: string,
  { x, y, z }: { x: number; y: number; z: number },
  axis: 'x' | 'z',
  out: number,
  radius: number
): ClockDial[] =>
  ([1, -1] as const).map((side) => ({
    id: `${id}${side > 0 ? '+' : '-'}${axis}`,
    at: axis === 'x' ? [x + side * out, y, z] : [x, y, z + side * out],
    faces: `${side > 0 ? '+' : '-'}${axis}` as ClockDial['faces'],
    radius,
    hands: HANDS,
  }));

const FRONT_DIALS = pair('front', FRONT_CLOCK, 'z', FRONT_CLOCK.half + 0.002, FRONT_CLOCK.radius);

export const stationDials = (
  platform1: { x: number; y: number; z: number; radius: number },
  platform2: { x: number; y: number; z: number }
): readonly ClockDial[] => [
  ...FRONT_DIALS,
  ...pair('platform-1', platform1, 'z', 0.107, platform1.radius - 0.045),
  ...pair('platform-2', platform2, 'x', 0.088, 0.262),
];

/** All the opal glass, in one piece. */
export function dialGlass(dials: readonly ClockDial[]): THREE.BufferGeometry[] {
  return dials.map((dial) => onDial(new THREE.CircleGeometry(dial.radius, 40), dial, 0));
}

type Add = (geometry: THREE.BufferGeometry, colour: string) => unknown;

/** Numerals, minute rings and hubs of the dials whose name begins with `id`, for a painted batch. */
export function drawDialMarks(add: Add, dials: readonly ClockDial[], id: string) {
  for (const dial of dials) {
    if (!dial.id.startsWith(id)) continue;
    for (const mark of dialNumerals(dial)) add(mark, HANDS);
    const hub = new THREE.CylinderGeometry(dial.radius * 0.055, dial.radius * 0.065, 0.02, 14);
    add(onDial(hub.rotateX(Math.PI / 2), dial, 0.012), '#c69e3f');
  }
}

/** The street clock without its glass: drum, bezels, numerals, a scrolled iron bracket, a finial. */
export function drawFrontClock(add: Add, marks = true) {
  const { x, y, z, radius: r, half } = FRONT_CLOCK;
  const green = '#1d4d3e',
    brass = '#c69e3f',
    wall = 139.96;
  const along = (geometry: THREE.BufferGeometry, dz = 0) =>
    geometry.rotateX(Math.PI / 2).translate(x, y, z + dz);
  // Open ended: the glass closes it.
  add(along(new THREE.CylinderGeometry(r + 0.06, r + 0.06, half * 2, 40, 1, true)), green);
  for (const side of [-1, 1]) {
    add(
      new THREE.RingGeometry(r - 0.004, r + 0.06, 40)
        .rotateY(side > 0 ? 0 : Math.PI)
        .translate(x, y, z + side * half),
      green
    );
    add(
      new THREE.TorusGeometry(r + 0.016, 0.021, 8, 40).translate(x, y, z + side * (half + 0.004)),
      brass
    );
  }
  const box = (size: readonly [number, number, number], at: readonly [number, number, number]) =>
    new THREE.BoxGeometry(...size).translate(...at);
  // The bracket: a plate on the wall, an arm over the drum and a scroll under it.
  const arm = y + r + 0.15;
  add(box([0.05, 0.96, 0.17], [wall - 0.012, y + 0.12, z]), green);
  add(box([wall - x + 0.34, 0.06, 0.07], [(wall + x - 0.34) / 2, arm, z]), green);
  add(box([0.07, 0.12, 0.07], [x, arm - 0.06, z]), green);
  const scroll = new THREE.TorusGeometry(0.17, 0.02, 6, 20, Math.PI * 1.5)
    .rotateZ(Math.PI * 0.5)
    .translate(wall - 0.2, arm + 0.2, z);
  add(scroll, green);
  add(new THREE.TorusGeometry(0.085, 0.016, 6, 16).translate(wall - 0.19, arm + 0.2, z), green);
  for (const [px, py] of [
    [x - 0.34, arm],
    [x, arm + 0.075],
  ]) {
    add(new THREE.SphereGeometry(0.045, 10, 7).translate(px, py, z), brass);
  }
  add(new THREE.ConeGeometry(0.022, 0.17, 8).translate(x, arm + 0.19, z), brass);
  // The drop under the drum.
  add(new THREE.CylinderGeometry(0.05, 0.02, 0.07, 10).translate(x, y - r - 0.09, z), green);
  add(new THREE.SphereGeometry(0.032, 10, 7).translate(x, y - r - 0.14, z), brass);
  if (marks) drawDialMarks(add, FRONT_DIALS, 'front');
}

/** What each dial sends out, as `CopyLamp` counts it: 0.6 square metres of opal glass. */
const DIAL_POWER = 0.32;
/** The bay's plaster beside the clock (`RAILWAY_STATION.gable`), and its colour. */
const BAY = { x: 140, from: 52.5, to: 54.3, low: 3.45, high: 5.5, colour: '#fff0cb' } as const;

/**
 * The lit dials' light on the street clock's own iron and on the plaster beside it, to
 * lay over both after dark (`lampLitMaterial`). The iron hangs behind the glass, so
 * what it gets comes from in front of each dial, off the wall and the wet air.
 */
export function frontClockGlow(): THREE.BufferGeometry {
  const { x, y, z, half } = FRONT_CLOCK;
  const iron: THREE.BufferGeometry[] = [];
  const paint = new THREE.Color();
  drawFrontClock((geometry, colour) => {
    paint.set(colour);
    const count = geometry.getAttribute('position').count;
    const colours = Array.from({ length: count }, () => paint.toArray()).flat();
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    iron.push(geometry);
  }, false);
  const wall = new THREE.PlaneGeometry(BAY.to - BAY.from, BAY.high - BAY.low, 18, 20)
    .rotateY(-Math.PI / 2)
    .translate(BAY.x - 0.004, (BAY.low + BAY.high) / 2, (BAY.from + BAY.to) / 2);
  const at = wall.getAttribute('position');
  paint.set(BAY.colour);
  const colours: number[] = [];
  const out = BAY.x - x;
  for (let i = 0; i < at.count; i++) {
    // A disc that faces along the wall: it lights nothing level with itself, most at half a metre.
    const along = Math.max(0, at.getZ(i) - z - half);
    const d2 = 0.05 + out * out + along * along + (at.getY(i) - y) ** 2;
    // Nothing at the patch's own edges.
    const edge = Math.min(
      1,
      (BAY.to - at.getZ(i)) * 2,
      (at.getY(i) - BAY.low) * 3,
      (BAY.high - at.getY(i)) * 3
    );
    const light = ((DIAL_POWER * along * out) / (d2 * d2)) * Math.max(0, edge);
    colours.push(paint.r * light, paint.g * light * 0.82, paint.b * light * 0.6);
  }
  wall.deleteAttribute('normal');
  wall.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const parts = [
    lampLitCopy(
      iron,
      [1, -1].map((side) => ({
        at: [x - 0.1, y, z + side * (half + 0.42)] as const,
        power: DIAL_POWER,
      })),
      // The drum holds the glass: its own rims get none.
      { keep: (at) => Math.hypot(at.x - x, at.y - y) > FRONT_CLOCK.radius + 0.075 }
    ),
    wall,
  ];
  const glow = mergeGeometries(parts)!;
  [...iron, ...parts].forEach((part) => part.dispose());
  glow.name = 'station-clock-glow';
  return glow;
}
