/** The garage's crane, its hoist, and the engine that hangs from it (art entry D12). */
import * as THREE from 'three';
import { turned } from '../../../utils/coachwork';
import { strokedLetters } from '../../yardLife/plateLetters';
import { BayKit, cylinder, ENAMEL, MATT, PAINT, STEEL } from './bayKit';
import { CRANE } from './garageWork';
import { RAIL_TOP, RAIL_X } from './garageRoom';

const YELLOW = '#e0a526';
const DARK = '#2f3738';
const BARE = '#b3bab8';
const BLUE = '#3a6c86';
/** Dark, as oiled chain is: against the limewash a bright one could not be seen. */
const CHAIN = '#3b4345';

/** Made about the middle of the span, at the height it runs at; it travels along z. */
export function buildBridge(): THREE.BufferGeometry {
  const kit = new BayKit();
  const paint = kit.of(PAINT);
  const y = CRANE.girder;
  paint.box([2 * RAIL_X - 0.1, 0.36, 0.05], [0, y + 0.23, 0], YELLOW);
  for (const h of [0.03, 0.43]) paint.box([2 * RAIL_X - 0.1, 0.05, 0.3], [0, y + h, 0], YELLOW);
  // None in the middle: what it may lift is painted there.
  for (let i = -4; i <= 4; i += 1)
    if (i) paint.box([0.03, 0.36, 0.26], [i * 1.2, y + 0.23, 0], YELLOW);
  for (const s of [-1, 1]) {
    paint.box([0.2, 0.22, 1.24], [s * RAIL_X, RAIL_TOP + 0.2, 0], DARK);
    for (const z of [-0.46, 0.46])
      kit.of(STEEL).add(cylinder(0.12, 0.09, 'x', [s * RAIL_X, RAIL_TOP + 0.12, z], 16), BARE);
    paint.box([0.22, 0.2, 0.06], [s * RAIL_X, RAIL_TOP + 0.2, s * 0.64], YELLOW);
  }
  // What it may lift, on both faces.
  for (const turnBy of [0, Math.PI])
    paint.add(
      strokedLetters('5 TONNES', 0.2, 0.8)
        .rotateY(turnBy)
        .translate(0, y + 0.23, turnBy ? -0.029 : 0.029),
      '#1d2526'
    );
  return kit.done('garage-crane-bridge', [0, 0, -2.5], false);
}

/** The hoist under the girder, about its own middle; it travels along x. */
export function buildTrolley(): THREE.BufferGeometry {
  const kit = new BayKit();
  const paint = kit.of(PAINT);
  const y = CRANE.girder;
  for (const s of [-1, 1]) {
    paint.box([0.5, 0.26, 0.03], [0, y - 0.02, s * 0.18], DARK);
    for (const x of [-0.16, 0.16])
      kit.of(STEEL).add(cylinder(0.055, 0.04, 'z', [x, y + 0.085, s * 0.14], 12), BARE);
  }
  kit.of(ENAMEL).rolled([0.62, 0.24, 0.3], [0, y - 0.24, 0], '#c8382b', 0.05);
  paint.add(cylinder(0.115, 0.26, 'x', [0.42, y - 0.24, 0], 16), DARK);
  paint.box([0.14, 0.2, 0.2], [-0.36, y - 0.22, 0], DARK);
  return kit.done('garage-crane-hoist', [-1.5, 0, -2.5], false);
}

/** One metre of the chain's two falls, hanging from y 0. */
export function buildChain(): THREE.BufferGeometry {
  const kit = new BayKit();
  for (const x of [-0.045, 0.045]) kit.of(PAINT).box([0.032, 1, 0.032], [x, -0.5, 0], CHAIN);
  return kit.done('garage-crane-chain', [-1.5, 3.4, -2.5], false);
}

/** The hook's block at y 0, the slings, and the engine under it: its sump stands at `-CRANE.sling`. */
export function buildLoad(): THREE.BufferGeometry {
  const kit = new BayKit();
  const paint = kit.of(PAINT);
  const enamel = kit.of(ENAMEL);
  const matt = kit.of(MATT);
  const steel = kit.of(STEEL);
  enamel.rolled([0.2, 0.26, 0.14], [0, 0.02, 0], YELLOW, 0.03);
  steel.add(
    new THREE.TorusGeometry(0.07, 0.02, 7, 16, Math.PI * 1.55)
      .rotateZ(-0.8 * Math.PI)
      .translate(0, -0.21, 0),
    BARE
  );
  // The lifting beam and its two falls of chain.
  const foot = -CRANE.sling;
  const eyes = foot + 1.0;
  paint.box([0.94, 0.08, 0.05], [0, -0.42, 0], YELLOW);
  for (const s of [-1, 1]) {
    // Webbing down from the hook to the beam's ends, chain from there to the engine's eyes.
    paint.beam([0, -0.25, 0], [s * 0.42, -0.39, 0], 0.045, '#8a4a22');
    paint.beam([s * 0.42, -0.44, 0], [s * 0.42, eyes + 0.03, 0], 0.036, CHAIN);
    steel.box([0.1, 0.1, 0.1], [s * 0.42, -0.42, 0], BARE);
    steel.add(new THREE.TorusGeometry(0.045, 0.017, 6, 12).translate(s * 0.42, eyes, 0), BARE);
    // The lug on the engine's head that the ring goes through; without it the engine hung on air.
    steel.box([0.07, 0.18, 0.035], [s * 0.42, eyes - 0.11, 0], BARE);
  }
  // A long six: sump, block, head, six covers.
  paint.rolled([1.02, 0.24, 0.32], [0.02, foot + 0.13, 0], '#2d3436', 0.04);
  enamel.rolled([1.14, 0.4, 0.46], [0, foot + 0.43, 0], BLUE, 0.035);
  for (let i = 0; i < 6; i += 1) {
    const x = -0.45 + i * 0.18;
    enamel.rolled([0.165, 0.13, 0.36], [x, foot + 0.72, 0], BLUE, 0.02);
    enamel.rolled([0.15, 0.1, 0.24], [x, foot + 0.835, 0], '#d8d2bd', 0.03);
    // On the near side: the exhaust's stubs, and core plugs in the block.
    matt.beam([x, foot + 0.72, 0.17], [x, foot + 0.69, 0.3], 0.07, '#7a4a35');
    steel.add(cylinder(0.034, 0.012, 'z', [x, foot + 0.46, 0.234], 12), '#97917c');
    // On the far side: a pipe to each injector.
    steel.beam([x, foot + 0.86, -0.1], [x * 0.5, foot + 0.6, -0.29], 0.012, BARE);
  }
  matt.add(cylinder(0.052, 1.02, 'x', [0, foot + 0.69, 0.32], 14), '#7a4a35');
  // The blower off the exhaust, its cold side bright.
  matt.add(
    turned(
      [
        [0.06, -0.12],
        [0.13, -0.09],
        [0.15, -0.03],
        [0.13, 0.03],
        [0.07, 0.05],
      ],
      20
    ).translate(0.2, foot + 0.58, 0.4),
    '#6b4433'
  );
  steel.add(
    turned(
      [
        [0.07, 0.05],
        [0.12, 0.07],
        [0.14, 0.11],
        [0.11, 0.16],
        [0.06, 0.17],
        [0.06, 0.21],
      ],
      20
    ).translate(0.2, foot + 0.58, 0.4),
    BARE
  );
  // Filters low on the near side, the starter behind them.
  for (const x of [-0.32, -0.18])
    enamel.add(cylinder(0.055, 0.2, 'y', [x, foot + 0.35, 0.29], 14), '#d9cfae');
  paint.add(cylinder(0.065, 0.3, 'x', [0.42, foot + 0.3, 0.27], 14), DARK);
  paint.rolled([0.5, 0.16, 0.14], [-0.1, foot + 0.55, -0.3], '#5a6160', 0.03);
  // The clutch housing at one end, the belt's pulleys and the fan at the other.
  enamel.add(
    turned(
      [
        [0.2, -0.02],
        [0.24, 0],
        [0.26, 0.12],
        [0.33, 0.2],
        [0.33, 0.24],
        [0.0, 0.24],
      ],
      24
    ).translate(0.56, foot + 0.42, 0),
    BLUE
  );
  steel.add(cylinder(0.19, 0.02, 'x', [0.81, foot + 0.42, 0], 24), '#8c9391');
  matt.add(cylinder(0.1, 0.06, 'x', [-0.61, foot + 0.28, 0], 18), DARK);
  matt.add(cylinder(0.07, 0.05, 'x', [-0.61, foot + 0.56, 0], 18), DARK);
  matt.add(cylinder(0.055, 0.05, 'x', [-0.61, foot + 0.46, 0.2], 14), DARK);
  for (let i = 0; i < 6; i += 1)
    enamel.add(
      new THREE.BoxGeometry(0.012, 0.24, 0.1)
        .rotateY(0.5)
        .translate(0, 0.15, 0)
        .rotateX((i * Math.PI) / 3)
        .translate(-0.68, foot + 0.56, 0),
      '#c23a2c'
    );
  matt.beam([-0.61, foot + 0.33, 0.07], [-0.61, foot + 0.5, 0.21], 0.02, '#15191a');
  matt.beam([-0.61, foot + 0.33, -0.08], [-0.61, foot + 0.6, -0.06], 0.02, '#15191a');
  return kit.done('garage-engine', [-1.5, 2.9, -2.5], false);
}

/** The box in the crane hand's fist, and a metre of the cable it hangs on. */
export function buildPendant(): { box: THREE.BufferGeometry; cable: THREE.BufferGeometry } {
  const kit = new BayKit();
  const paint = kit.of(PAINT);
  paint.rolled([0.062, 0.21, 0.05], [0, 0, 0], YELLOW, 0.014);
  for (const [y, tone] of [
    [0.06, '#c0291f'],
    [0.02, '#1b2022'],
    [-0.02, '#1b2022'],
  ] as const)
    paint.add(cylinder(0.011, 0.012, 'z', [0, y, 0.028], 10), tone);
  const line = new BayKit();
  line.of(MATT).add(new THREE.CylinderGeometry(0.011, 0.011, 1, 6).translate(0, 0.5, 0), '#1a1e20');
  return {
    box: kit.done('garage-pendant', [-1.1, 1.2, -3.6], false),
    cable: line.done('garage-pendant-cable', [-1.1, 3, -3], false),
  };
}

/** A long ratchet: its socket at the origin facing +z, its handle up +y. */
export function buildWrench(): THREE.BufferGeometry {
  const kit = new BayKit();
  const steel = kit.of(STEEL);
  steel.add(cylinder(0.024, 0.09, 'z', [0, 0, 0.02], 12), BARE);
  steel.add(cylinder(0.034, 0.035, 'z', [0, 0, -0.03], 14), BARE);
  steel.add(cylinder(0.0125, 0.42, 'y', [0, 0.22, -0.03], 10), BARE);
  kit.of(MATT).add(cylinder(0.0165, 0.2, 'y', [0, 0.48, -0.03], 10), '#8f2b22');
  return kit.done('garage-wrench', [1.9, 0.95, 1.5], false);
}
