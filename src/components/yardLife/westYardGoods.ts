/**
 * WHAT STANDS IN THE WEST YARD (endYard): shipping containers, a sheeted trailer, empties and
 * the weeds in the joints round them, as one painted shape in world metres, with a plain one
 * for far away. Places in `constants/westYardLayout.ts`.
 */
import * as THREE from 'three';
import {
  CONTAINER,
  WEST_CONTAINERS,
  WEST_STACKS,
  WEST_TRAILER,
  type ContainerKind,
} from '../../constants/westYardLayout';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { wearHash } from '../props/wornPaint';
import { MILL_SIGN_GLYPHS } from '../truckbay/millSignGlyphs';
import { stackTarpaulin } from '../truckbay/stackTarpaulin';
import { lettering } from '../truckbay/truckWashBody';
import { flatTrailerGeometry } from './flatTrailer';
import { farPalletStacksGeometry, palletStacksGeometry, type PlacedStack } from './palletStacks';
import { farShape } from './valleyCars';
import { joined } from './yardPaint';

type Point = readonly [number, number, number];
const { length: L, width: W, height: H } = CONTAINER;

const PAINT: Readonly<
  Record<ContainerKind, { body: string; ink: string; name: string; code: string }>
> = {
  mill: { body: MILL_LIVERY.green, ink: MILL_LIVERY.cream, name: 'MILLOS', code: 'MLSU 204318' },
  oxblood: { body: '#7c3a2f', ink: '#ddd2bd', name: 'TIDEWAY', code: 'TDWU 660172' },
  slate: { body: '#4a6170', ink: '#dcd8cb', name: 'NORTHLINE', code: 'NLNU 118045' },
  ochre: { body: '#a67a35', ink: '#2c2a26', name: 'TIDEWAY', code: 'TDWU 660409' },
};
const RUST = new THREE.Color('#6a3f27');
const STEEL = '#8b8f8c';

/**
 * A corrugated wall in the x, y plane, facing +z: pressed ribs, `pitch` apart, that shut into
 * a flat margin at both ends. Paint fades upwards, dirt and rust climb from the sill.
 */
function pressed(width: number, height: number, tone: string, seed: number, pitch = 0.275) {
  const count = Math.round((width - 0.12) / pitch);
  const step = (width - 0.12) / count;
  const across: [x: number, z: number][] = [[-width / 2, 0]];
  for (let i = 0; i < count; i++) {
    const x = -width / 2 + 0.06 + i * step;
    across.push([x + step * 0.1, 0], [x + step * 0.3, -0.036], [x + step * 0.7, -0.036]);
    across.push([x + step * 0.9, 0]);
  }
  across.push([width / 2, 0]);
  const rows = pitch > 0.5 ? [0, 1] : [0, 0.16, 0.6, 1];
  const position: number[] = [];
  const color: number[] = [];
  const uv: number[] = [];
  const base = new THREE.Color(tone);
  const c = new THREE.Color();
  const shade = (i: number, row: number) => {
    const r = wearHash(seed, i * 1.37, row * 2.9);
    c.copy(base).multiplyScalar(0.9 + 0.13 * r + (row + 1 === rows.length ? 0.05 : 0));
    const rust = row === 0 ? 0.34 * r + 0.12 : row === 1 && r > 0.72 ? 0.42 : r > 0.95 ? 0.3 : 0;
    return c.lerp(RUST, rust);
  };
  for (let i = 0; i + 1 < across.length; i++)
    for (let row = 0; row + 1 < rows.length; row++)
      for (const [k, up] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ]) {
        const [x, z] = across[i + k];
        position.push(x, rows[row + up] * height, z);
        shade(i + k, row + up).toArray(color, color.length);
        uv.push(0, 0);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** One container about the middle of its floor, its doors at +z; `rough` is the one for far away. */
function container(
  kind: ContainerKind,
  open: boolean,
  seed: number,
  rough: boolean
): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { body, ink, name, code } = PAINT[kind];
  const deep = `#${new THREE.Color(body).multiplyScalar(0.72).getHexString()}`;
  const frame = (size: Point, at: Point) => g.box(size, at, deep);
  const [hx, hz] = [W / 2, L / 2];
  const low = 0.16;
  // Posts, sills and heads, with the cast corners a crane takes hold of.
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      frame([0.13, H, 0.13], [x * (hx - 0.065), H / 2, z * (hz - 0.065)]);
      for (const y of [0.06, H - 0.055])
        g.box([0.175, 0.118, 0.19], [x * (hx - 0.084), y, z * (hz - 0.09)], '#4e4f49');
    }
  for (const x of [-1, 1]) {
    frame([0.06, 0.15, L - 0.2], [x * (hx - 0.035), 0.12, 0]);
    frame([0.06, 0.07, L - 0.2], [x * (hx - 0.035), H - 0.045, 0]);
  }
  for (const z of [-1, 1]) {
    frame([W - 0.2, 0.15, 0.07], [0, 0.12, z * (hz - 0.04)]);
    frame([W - 0.2, 0.1, 0.07], [0, H - 0.06, z * (hz - 0.04)]);
  }
  // Fork pockets, seen dark through the sill.
  for (const x of [-1, 1])
    for (const z of [-0.95, 0.95])
      g.box([0.012, 0.115, 0.36], [x * (hx + 0.002), 0.115, z], '#1b1d1c');
  const wall = H - low - 0.09;
  const pitch = rough ? 0.56 : 0.275;
  for (const side of [-1, 1])
    g.parts.push(
      pressed(L - 0.24, wall, body, seed + side, pitch)
        .rotateY((side * Math.PI) / 2)
        .translate(side * (hx - 0.012), low, 0)
    );
  g.parts.push(
    pressed(W - 0.24, wall, body, seed + 5, pitch)
      .rotateY(Math.PI)
      .translate(0, low, -hz + 0.02)
  );
  // The roof: a bowed sheet with shallow ribs across it, dirt lying between.
  g.box([W - 0.14, 0.02, L - 0.16], [0, H - 0.035, 0], deep);
  for (let i = 0; i < 9; i++)
    g.box([W - 0.3, 0.016, 0.34], [0, H - 0.022, -hz + 0.62 + i * 0.6], body);

  // The doors: two leaves, each with two locking bars, their cams, handles and hinges.
  const leaf = (side: 1 | -1) => {
    const d = new PlotGeometry();
    const w = W / 2 - 0.12;
    d.parts.push(
      pressed(w, wall - 0.04, body, seed + 9 + side, rough ? 0.56 : 0.36).translate(
        (-side * w) / 2,
        0.02,
        0.03
      )
    );
    d.box([w, wall - 0.04, 0.02], [(-side * w) / 2, wall / 2, -0.028], deep);
    for (const t of rough ? [] : [0.26, 0.76]) {
      const x = -side * w * t;
      d.add(
        new THREE.CylinderGeometry(0.017, 0.017, wall + 0.1, 6).translate(x, wall / 2, 0.062),
        STEEL
      );
      for (const y of [0.02, wall - 0.02]) d.box([0.07, 0.07, 0.05], [x, y, 0.06], '#5d615e');
      d.box([0.3, 0.03, 0.022], [x - side * 0.13, 0.98 + 0.1 * t, 0.085], STEEL);
    }
    for (const y of rough ? [] : [0.3, 0.86, 1.42, 1.98])
      d.box([0.09, 0.05, 0.05], [0, y, 0.03], '#565a57');
    const made = d.finish();
    // Shut in the frame, or right round against the box's own side.
    return made
      .rotateY(open ? side * (Math.PI - 0.16) : 0)
      .translate(side * (hx - 0.1 + (open ? 0.09 : 0)), low, hz - 0.05);
  };
  g.parts.push(leaf(1), leaf(-1));
  if (open) {
    // Inside: ply floor, pale walls going dark, and sacks on their pallets to the door.
    const inner = (geometry: THREE.BufferGeometry, tone: string) => g.add(geometry, tone);
    inner(
      new THREE.PlaneGeometry(W - 0.2, L - 0.2).rotateX(-Math.PI / 2).translate(0, low, 0),
      '#5a4a38'
    );
    for (const side of [-1, 1])
      inner(
        new THREE.PlaneGeometry(L - 0.2, wall)
          .rotateY((-side * Math.PI) / 2)
          .translate(side * (hx - 0.07), low + wall / 2, 0),
        '#4d514b'
      );
    inner(
      new THREE.PlaneGeometry(W - 0.2, wall).translate(0, low + wall / 2, -hz + 0.12),
      '#2e322f'
    );
    for (const x of [-0.56, 0.56]) {
      const back = x < 0 ? 0 : 0.95;
      for (let i = 0; rough && i < 7; i++)
        g.box(
          [1.02, 0.15, 0.78],
          [x, low + 0.25 + i * 0.168, hz - 0.75 - back],
          ['#d8ccb1', '#cdbf9f', '#dcd2ba'][i % 3]
        );
      for (let i = 0; !rough && i < 7; i++)
        for (const [k, dx] of [-0.26, 0.26].entries())
          g.rolled(
            [0.5, 0.17, 0.78],
            [x + dx + 0.012 * Math.sin(i * 3 + k), low + 0.25 + i * 0.168, hz - 0.75 - back],
            ['#d8ccb1', '#cdbf9f', '#dcd2ba'][(i + k) % 3],
            0.06,
            0.12
          );
      g.box([1.08, 0.14, 0.95], [x, low + 0.07, hz - 0.75 - back], '#8a7355');
    }
  }
  // Its name along both sides and its number on the doors.
  const words = (
    text: string,
    height: number,
    y: number,
    place: THREE.Matrix4,
    longest: number
  ) => {
    for (const letter of lettering(text, height, y, longest, 20, MILL_SIGN_GLYPHS))
      g.add(letter.applyMatrix4(place), ink);
  };
  for (const side of [-1, 1]) {
    const face = new THREE.Matrix4()
      .makeRotationY((side * Math.PI) / 2)
      .setPosition(side * (hx + 0.004), 0, 0);
    words(name, 0.62, 1.42, face, 90);
    if (rough) continue;
    words(
      code,
      0.13,
      2.22,
      new THREE.Matrix4().makeTranslation(0, 0, side * -2.05).multiply(face),
      90
    );
  }
  if (!open && !rough)
    words(code, 0.085, 2.2, new THREE.Matrix4().makeTranslation(0.56, 0, hz + 0.012), 90);
  return g.finish();
}

/** The trailer, three boxes and their empties; and the two boxes and empties toward the river. */
export type WestPart = 'south' | 'north';
const SPLIT = 20;
const here =
  (part: WestPart) =>
  ({ z }: { readonly z: number }) =>
    z > SPLIT === (part === 'south');

/** Grass and dock leaves where the joints have opened, in the lee of what never moves. */
function weeds(part: WestPart): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const c = new THREE.Color();
  const tuft = (x: number, z: number, size: number, seed: number) => {
    for (let i = 0; i < 6; i++) {
      const r = (k: number) => wearHash(seed, i * 2.1, k);
      const a = r(1) * Math.PI * 2;
      const [s, co] = [Math.sin(a), Math.cos(a)];
      const tall = size * (0.5 + 0.6 * r(2));
      const lean = tall * (0.3 + 0.7 * r(3));
      const half = 0.012 + 0.02 * r(4);
      const foot = [x + (r(5) - 0.5) * size * 0.7, z + (r(6) - 0.5) * size * 0.4];
      const p = [
        [foot[0] - co * half, 0, foot[1] + s * half],
        [foot[0] + co * half, 0, foot[1] - s * half],
        [foot[0] + s * lean, tall, foot[1] + co * lean],
      ];
      c.set(['#5c7038', '#6d7d42', '#4c6233', '#8a8a4e'][Math.floor(r(7) * 4)]);
      for (const k of [0, 1, 2, 1, 0, 2]) {
        position.push(...p[k]);
        const gain = k === 2 ? 1.12 : 0.6;
        color.push(c.r * gain, c.g * gain, c.b * gain);
      }
    }
  };
  let seed = 1;
  const line = (ax: number, az: number, bx: number, bz: number, pitch: number) => {
    const long = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < long; s += pitch * (0.35 + 1.3 * wearHash(seed, 4.4, 1.2))) {
      seed += 1;
      // Bare for a stretch, then a clump where the joint has opened: never one by one in a row.
      if (wearHash(seed, 6.1, 2.4) < 0.5) continue;
      const clump = 2 + Math.floor(4 * wearHash(seed, 2.7, 5.5));
      for (let k = 0; k < clump; k++) {
        const t = (s + (wearHash(seed, k * 1.9, 3.1) - 0.5) * 0.6) / long;
        const off = (wearHash(seed, k * 2.3, 7.7) - 0.5) * 0.09;
        tuft(
          ax + (bx - ax) * t + off,
          az + (bz - az) * t + off,
          0.07 + 0.17 * wearHash(seed, k * 3.1, 8) ** 1.5,
          seed * 7 + k
        );
      }
    }
  };
  for (const { x, z } of WEST_CONTAINERS.filter(here(part)))
    for (const side of [-1, 1])
      line(x + side * (W / 2 + 0.03), z - L / 2, x + side * (W / 2 + 0.03), z + L / 2 - 1, 0.8);
  if (part === 'south') {
    line(-47.7, SPLIT, -47.7, 49.8, 1.1);
    line(-61.8, 50.3, -47.6, 50.3, 1.2);
  } else {
    line(-47.7, 4, -47.7, SPLIT, 1.1);
    line(-62.6, 14, -62.6, 24, 0.9);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  // Lit from above like the ground they stand on, whichever way a blade turns.
  const up = new Float32Array(position.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  return g;
}

/** Four sheeted loads on the trailer's deck. */
function sheetedLoads(): THREE.BufferGeometry {
  // A hand's breadth between one and the next, and no more bare deck before than behind.
  const parts = [-2.6, -1.05, 0.55, 2.15].flatMap((z, i) =>
    [-0.61, 0.61].map((x) => {
      const g = stackTarpaulin()
        .scale(1.03, 0.8 + 0.09 * ((i * 2 + (x > 0 ? 1 : 0)) % 3), 1.2)
        .rotateY(i % 2 ? Math.PI : 0)
        .translate(x, 1.16, z);
      g.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2)
      );
      return g;
    })
  );
  return joined(parts, 'west-trailer-loads');
}

const STACKS: readonly PlacedStack[] = WEST_STACKS.map(([x, z, count], i) => ({
  x,
  y: 0,
  z,
  count,
  seed: 70 + i * 5,
}));

/**
 * One half of the yard, close to and from far off: each half takes its plain shape by its own
 * distance, so whoever stands in one does not pay for the other.
 */
export function westYardGoods(part: WestPart): {
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
} {
  const boxes = (rough: boolean) =>
    WEST_CONTAINERS.map(({ x, z, yaw, kind, open }, i) => ({
      z,
      make: () =>
        container(kind, open ?? false, 11 + i * 7, rough)
          .rotateY(yaw)
          .translate(x, 0, z),
    }))
      .filter(here(part))
      .map(({ make }) => make());
  const stacks = STACKS.filter(here(part));
  const near = [...boxes(false), palletStacksGeometry(stacks), weeds(part)];
  const far = [...boxes(true), farPalletStacksGeometry(stacks)];
  if (part === 'south') {
    const trailer = joined([flatTrailerGeometry(), sheetedLoads()], 'west-trailer');
    const at = [WEST_TRAILER.x, 0, WEST_TRAILER.z] as const;
    const plain = farShape([[trailer, 0, 0, 0]], 0.34, 'west-trailer-far');
    if (!plain.getAttribute('uv'))
      plain.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(plain.getAttribute('position').count * 2), 2)
      );
    near.push(trailer.translate(...at));
    far.push(plain.translate(...at));
  }
  return {
    near: joined(near, `west-yard-${part}`),
    far: joined(far, `west-yard-${part}-far`),
  };
}
