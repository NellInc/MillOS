import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FIELD_SHELTER } from '../../simulation/farmDay';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { lampLitCopy, lampLitMaterial } from '../../utils/lampLitCopy';
import { applyWorldSurface } from '../../utils/worldSurface';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { lawnDrawnAt } from '../terrain/meadowColour';

/**
 * The cattle's open-fronted shelter: a low dry-stone wall on three sides,
 * boards above it with a finger of daylight between them, four oak posts on
 * stone pads, and a lean-to roof of old corrugated sheets that falls to the
 * back. Straw on the floor, trodden out at the front where they come and go.
 *
 * One mesh, coloured by its points: the wear is painted in, so the shared
 * finish leaves out the damp and yard dust that would turn straw to concrete.
 */
const SHELTER_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'farm-field-shelter',
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
  }),
  'masonry',
  {
    lichen: 0,
    damp: 0.08,
    dust: 0.03,
    grime: 0.1,
    macro: 0.1,
    meso: 0.14,
    edge: 0,
    enamel: 0,
    roughBreakup: 0,
    weatherWet: true,
  }
);
/** The farm stands turned half round, so its own metres run against the world's. */
const FARM = SITE_LAYOUT.landmarks.farm.position;
const { width: W, depth: D, bays: BAYS } = FIELD_SHELTER;
// Low, as such sheds are: a cow walks in, a man ducks at the back, and the
// windmill behind still stands over the roof from the road.
const FRONT = 2.34;
const BACK = 1.84;
const WALL = 0.62;
const THICK = 0.26;

/** Where the lantern hangs, in the shelter's own metres. */
const LANTERN = [W / BAYS / 2 - 0.22, 1.62, D / 2 - 0.12] as const;

const OAK = ['#8f7048', '#7d603e', '#9b7c52', '#745a3c', '#92724a', '#876b48'];
const STONE = ['#c6ad7c', '#b49c70', '#d2bb8c', '#a59068', '#bca476', '#ae9870'];
const TIN = ['#8d958f', '#828b88', '#979c93', '#7b8684'];
const RUST = '#96542e';

/** The same shelter every time: a small chain of numbers, never `Math.random`. */
function chance(seed: number) {
  let n = seed;
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}
const slope = (z: number) => BACK + ((z + D / 2) / D) * (FRONT - BACK);

/** A stretch of dry-stone wall along x or z, three courses and a cap set on edge. */
function dryStone(
  g: PlotGeometry,
  roll: () => number,
  from: readonly [number, number],
  to: readonly [number, number]
) {
  const along = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const yaw = Math.atan2(-(to[1] - from[1]), to[0] - from[0]);
  const at = (s: number, y: number, off = 0): [number, number, number] => [
    from[0] + ((to[0] - from[0]) * s) / along + Math.sin(yaw) * off,
    y,
    from[1] + ((to[1] - from[1]) * s) / along + Math.cos(yaw) * off,
  ];
  let y = -0.04;
  for (let course = 0; course < 4; course += 1) {
    const high = [0.16, 0.14, 0.13, 0.12][course];
    let s = 0;
    while (s < along - 0.02) {
      const long = Math.min(0.2 + roll() * 0.3 + (3 - course) * 0.03, along - s);
      const deep = THICK - course * 0.012 + (roll() - 0.5) * 0.035;
      g.rolled(
        [long - 0.012, high - 0.01, deep],
        at(s + long / 2, y + high / 2),
        STONE[Math.floor(roll() * STONE.length)],
        0.025
      );
      const last = g.parts[g.parts.length - 1];
      // `rolled` builds square to the world; a side wall is turned into its line.
      if (Math.abs(yaw) > 0.01) {
        const [cx, cy, cz] = at(s + long / 2, y + high / 2);
        last.translate(-cx, -cy, -cz).rotateY(yaw).translate(cx, cy, cz);
      }
      s += long;
    }
    y += high;
  }
  let s = 0;
  while (s < along - 0.03) {
    const long = Math.min(0.08 + roll() * 0.06, along - s);
    const high = 0.12 + roll() * 0.05;
    g.add(
      new THREE.BoxGeometry(long - 0.01, high, THICK + 0.03)
        .rotateZ((roll() - 0.5) * 0.18)
        .rotateY(yaw)
        .translate(...at(s + long / 2, y + high / 2 - 0.015)),
      STONE[Math.floor(roll() * STONE.length)]
    );
    s += long;
  }
}

/** One lapped sheet of corrugated iron, seen from above and below, rusting from its nails and ends. */
function sheet(g: PlotGeometry, roll: () => number, left: number, right: number, lift: number) {
  const pitch = 0.152,
    steps = Math.round((right - left) / (pitch / 4)),
    rows = [-D / 2 - 0.2, -D / 2 + 0.25, -0.5, 0.55, D / 2 + 0.2, D / 2 + 0.5];
  const points: number[] = [],
    index: number[] = [],
    paint: number[] = [];
  const tin = new THREE.Color(TIN[Math.floor(roll() * TIN.length)]),
    rust = new THREE.Color(RUST),
    c = new THREE.Color();
  const skew = (roll() - 0.5) * 0.05;
  const worn = 0.15 + roll() * 0.4;
  for (const under of [0, 1])
    rows.forEach((z, r) => {
      for (let n = 0; n <= steps; n += 1) {
        const x = left + ((right - left) * n) / steps;
        const wave = Math.cos((x / pitch) * Math.PI * 2) * 0.018;
        points.push(x, slope(z) + 0.09 + lift + wave - under * 0.012, z + (r === 5 ? skew : 0));
        const end = r === 0 || r === 5 ? 0.75 : 0.18;
        const streak = Math.max(0, Math.sin(x * 9.7 + left * 31) * 0.6 + roll() * 0.5 - 0.35);
        c.copy(tin).lerp(rust, Math.min(0.9, (end + streak) * worn * 1.5));
        if (under) c.multiplyScalar(0.72);
        // The hollows hold the dirt.
        c.multiplyScalar(wave > 0 ? 1.06 : 0.9);
        paint.push(c.r, c.g, c.b);
      }
    });
  const row = steps + 1,
    layer = row * rows.length;
  for (const under of [0, 1])
    for (let r = 0; r < rows.length - 1; r += 1)
      for (let n = 0; n < steps; n += 1) {
        const a = under * layer + r * row + n,
          b = a + 1,
          d = a + row,
          e = d + 1;
        if (under) index.push(a, b, d, b, e, d);
        else index.push(a, d, b, b, d, e);
      }
  const surface = new THREE.BufferGeometry().setIndex(index);
  surface.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  surface.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((points.length / 3) * 2), 2)
  );
  surface.computeVertexNormals();
  g.add(surface, '#ffffff');
  surface.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
}

/** The floor: straw heaped to the back, thinning to trodden earth in front, its edge in the ground. */
function bedding(g: PlotGeometry, roll: () => number) {
  const nx = 34,
    nz = 24,
    x0 = -W / 2 + 0.06,
    z0 = -D / 2 + 0.1,
    long = W - 0.12,
    deep = D + 0.95;
  const points: number[] = [],
    index: number[] = [],
    paint: number[] = [];
  const straw = new THREE.Color('#f0dcaa'),
    old = new THREE.Color('#a88856'),
    soiled = new THREE.Color('#6f5a3c'),
    earth = new THREE.Color('#7d684c'),
    ripe = new THREE.Color().setRGB(1.14, 1.0, 0.68),
    turf = new THREE.Color(),
    c = new THREE.Color();
  for (let j = 0; j <= nz; j += 1)
    for (let i = 0; i <= nx; i += 1) {
      const u = i / nx,
        v = j / nz;
      const out = Math.max(0, (v - 0.7) / 0.3);
      // In front the patch rounds in and dives under the grass.
      const pull = 1 - 0.1 * out * out;
      const x = (x0 + u * long) * pull,
        // Trodden out in tongues where they come and go, not to a line.
        z =
          z0 +
          v * deep -
          out *
            (0.3 * (2 * u - 1) ** 4 +
              0.22 * Math.sin(u * 17.3) +
              0.16 * Math.sin(u * 41 + 2) +
              0.2 +
              0.1 * Math.sin(i * 12.99 + j * 78.23));
      const lump =
        0.42 +
        0.22 * Math.sin(x * 2.3 + z * 1.7) +
        0.18 * Math.sin(x * 5.1 - z * 4.3 + 1.2) +
        0.36 * (roll() - 0.5);
      // Forked up against the back wall, flattened where they lie.
      const heap = 0.13 * Math.max(0, 1 - v / 0.2) ** 2;
      const rim = Math.min(1, u * 9, (1 - u) * 9);
      const y = THREE.MathUtils.lerp(
        0.02 + heap + 0.07 * lump * (0.4 + 0.6 * rim),
        // Under the turf (-0.02) before it can look like a slab: it thins out, it has no edge.
        -0.034,
        THREE.MathUtils.smoothstep(out, 0, 0.75)
      );
      points.push(x, j === nz || (out > 0 && (i === 0 || i === nx)) ? -0.05 : y, z);
      const wear = THREE.MathUtils.smoothstep(v + (roll() - 0.5) * 0.16, 0.56, 0.84);
      c.copy(old)
        .lerp(straw, THREE.MathUtils.clamp(lump * 1.15 + (roll() - 0.5) * 0.55, 0, 1))
        .multiply(ripe)
        // Where they lie and stand it is trodden dark, in patches.
        .lerp(
          soiled,
          0.42 *
            THREE.MathUtils.smoothstep(
              Math.sin(x * 1.9 + 0.7) + Math.sin(z * 2.7 - x * 0.8) + roll() * 0.9,
              0.9,
              2.1
            )
        )
        .lerp(earth, wear);
      // Trodden earth that the grass grows back into, in patches, as light as either.
      lawnDrawnAt(FARM[0] - FIELD_SHELTER.x - x, FARM[2] - FIELD_SHELTER.z - z, turf);
      const verge = THREE.MathUtils.smoothstep(out, 0.55, 1);
      c.lerp(
        turf.lerp(earth, Math.max(0, 0.5 - 0.5 * verge + (roll() - 0.5) * 0.4)),
        THREE.MathUtils.smoothstep(out + (roll() - 0.5) * 0.3, 0.3, 0.85)
      );
      paint.push(c.r, c.g, c.b);
    }
  for (let j = 0; j < nz; j += 1)
    for (let i = 0; i < nx; i += 1) {
      const a = j * (nx + 1) + i,
        b = a + 1,
        d = a + nx + 1,
        e = d + 1;
      index.push(a, d, b, b, d, e);
    }
  const floor = new THREE.BufferGeometry().setIndex(index);
  floor.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  floor.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
  floor.computeVertexNormals();
  // Straw stands on end as much as it lies: it takes the light from the open
  // front, not only the little that comes straight down under a roof.
  const lit = floor.attributes.normal,
    n3 = new THREE.Vector3();
  for (let k = 0; k < lit.count; k += 1) {
    n3.fromBufferAttribute(lit, k);
    n3.x += (roll() - 0.5) * 0.7;
    n3.z += 0.85 + roll() * 0.5;
    n3.normalize();
    lit.setXYZ(k, n3.x, n3.y, n3.z);
  }
  g.add(floor, '#ffffff');
  floor.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));

  // Loose stalks that catch the light, thick at the back and few at the door.
  const stalks: number[] = [],
    faces: number[] = [],
    hues: number[] = [];
  const pale = ['#f4e4b8', '#dcc28a', '#fbf0d2', '#a98a58'].map((h) => new THREE.Color(h));
  for (let n = 0; n < 410; n += 1) {
    // The last of them lie strewn over the line where floor and grass meet.
    const strewn = n >= 350;
    const v = strewn ? 0.86 + 0.42 * roll() ** 1.4 : roll() ** 1.5,
      x = (roll() - 0.5) * (W - 0.45),
      z = z0 + 0.12 + v * (D + 0.35);
    const turn = roll() * Math.PI,
      size = 0.1 + roll() * 0.16,
      high = strewn
        ? 0.004 + roll() * 0.012
        : 0.05 + roll() * 0.05 + 0.12 * Math.max(0, 1 - (v * (D + 0.35)) / 0.75) ** 2,
      tip = (roll() - 0.35) * (strewn ? 0.02 : 0.07);
    const cx = Math.cos(turn) * size * 0.5,
      cz = Math.sin(turn) * size * 0.5,
      wx = -Math.sin(turn) * 0.008,
      wz = Math.cos(turn) * 0.008;
    const base = stalks.length / 3;
    stalks.push(x - cx - wx, high, z - cz - wz, x - cx + wx, high, z - cz + wz);
    stalks.push(x + cx + wx, high + tip, z + cz + wz, x + cx - wx, high + tip, z + cz - wz);
    faces.push(base, base + 1, base + 2, base, base + 2, base + 3);
    const hue = pale[Math.floor(roll() * pale.length)];
    for (let k = 0; k < 4; k += 1) hues.push(hue.r, hue.g, hue.b);
  }
  const loose = new THREE.BufferGeometry().setIndex(faces);
  loose.setAttribute('position', new THREE.Float32BufferAttribute(stalks, 3));
  const up = new Float32Array(stalks.length);
  for (let k = 1; k < up.length; k += 3) up[k] = up[k + 1] = Math.SQRT1_2;
  loose.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  loose.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((stalks.length / 3) * 2), 2));
  g.add(loose, '#ffffff');
  loose.setAttribute('color', new THREE.Float32BufferAttribute(hues, 3));
}

export function createFieldShelterGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const roll = chance(4711);
  const oak = () => OAK[Math.floor(roll() * OAK.length)];
  const left = -W / 2 + THICK / 2,
    right = W / 2 - THICK / 2,
    back = -D / 2 + THICK / 2;

  bedding(g, roll);
  dryStone(g, roll, [-W / 2, back], [W / 2, back]);
  dryStone(g, roll, [left, D / 2 - 0.12], [left, back + THICK / 2]);
  dryStone(g, roll, [right, D / 2 - 0.12], [right, back + THICK / 2]);

  // Boards above the stone, hung on two rails, with daylight between them.
  const board = (x: number, z: number, yaw: number) => {
    const foot = WALL + 0.0 + roll() * 0.05,
      top = slope(z) - 0.05 - roll() * 0.02;
    g.box([0.142 + roll() * 0.014, top - foot, 0.022], [x, (top + foot) / 2, z], oak(), yaw);
  };
  for (let x = -W / 2 + 0.1; x < W / 2 - 0.05; x += 0.171)
    board(x + (roll() - 0.5) * 0.01, back - 0.05, 0);
  for (let z = back + 0.12; z < D / 2 - 0.1; z += 0.171) {
    board(left - 0.05, z + (roll() - 0.5) * 0.01, Math.PI / 2);
    board(right + 0.05, z + (roll() - 0.5) * 0.01, Math.PI / 2);
  }
  for (const y of [0.98, 1.52]) {
    g.box([W - 0.3, 0.1, 0.05], [0, y, back - 0.012], OAK[3]);
    for (const x of [left - 0.012, right + 0.012]) g.box([0.05, 0.1, D - 0.3], [x, y, 0], OAK[1]);
  }

  // Posts: four in front on stone pads, four behind against the boards.
  for (let n = 0; n <= BAYS; n += 1) {
    const x = n === 0 ? left + 0.02 : n === BAYS ? right - 0.02 : -W / 2 + (W / BAYS) * n;
    g.rolled([0.34, 0.2, 0.34], [x, 0.04, D / 2 - 0.02], STONE[n % STONE.length], 0.04);
    const head = slope(D / 2) - 0.2;
    g.rolled(
      [0.16, head - 0.14, 0.16],
      [x, (head + 0.14) / 2, D / 2 - 0.02],
      OAK[(n * 2) % OAK.length],
      0.022
    );
    const low = slope(back) - 0.1;
    g.box([0.12, low, 0.1], [x, low / 2, back + 0.06], OAK[(n + 1) % OAK.length]);
    // Two curved braces grow from each post to the beam it carries.
    for (const way of n === 0 ? [1] : n === BAYS ? [-1] : [-1, 1])
      for (let k = 0; k < 4; k += 1) {
        const t0 = k / 4,
          t1 = (k + 1.12) / 4;
        const arc = (t: number): [number, number, number] => [
          x + way * (0.06 + 0.52 * (1 - Math.cos((t * Math.PI) / 2))),
          head - 0.62 + 0.62 * Math.sin((t * Math.PI) / 2),
          D / 2 - 0.02,
        ];
        g.beam(arc(t0), arc(Math.min(1, t1)), 0.075, OAK[(n + 2) % OAK.length]);
      }
    // The tie from post to back wall carries the rafter over it.
    g.beam([x, head - 0.04, D / 2], [x, slope(back) - 0.16, back], 0.1, OAK[(n + 4) % OAK.length]);
  }
  g.rolled([W + 0.1, 0.17, 0.15], [0, slope(D / 2) - 0.12, D / 2 - 0.02], OAK[0], 0.02);
  g.rolled([W + 0.04, 0.13, 0.12], [0, slope(back) - 0.07, back], OAK[3], 0.02);
  // Rafters run out under the eaves; purlins lie across them.
  for (let n = 0; n <= BAYS * 3; n += 1) {
    const x = -W / 2 + 0.04 + ((W - 0.08) / (BAYS * 3)) * n;
    g.beam(
      [x, slope(-D / 2 - 0.12) - 0.01, -D / 2 - 0.12],
      [x, slope(D / 2 + 0.4) - 0.01, D / 2 + 0.4],
      0.062,
      oak()
    );
  }
  for (const z of [-D / 2 + 0.05, -0.55, 0.5, D / 2 + 0.3])
    g.box([W + 0.3, 0.045, 0.06], [0, slope(z) + 0.045, z], oak());

  // Eight sheets, each lapped over the last.
  const sheets = 8,
    over = 0.2,
    wide = (W + over * 2) / sheets;
  for (let n = 0; n < sheets; n += 1) {
    const from = -W / 2 - over + wide * n;
    sheet(g, roll, from - (n ? 0.05 : 0), from + wide, (n % 2) * 0.012);
  }

  // Somebody nailed a horseshoe over the middle bay, ends up.
  g.add(
    new THREE.TorusGeometry(0.075, 0.014, 4, 12, Math.PI * 1.5)
      .rotateZ(Math.PI * 0.75)
      .scale(1, 1.15, 0.5)
      .translate(0, slope(D / 2) - 0.115, D / 2 + 0.062),
    '#5e4a3e'
  );
  // A stable lantern on a hook inside the middle bay's post.
  const [lx, ly, lz] = LANTERN;
  g.beam([lx - 0.13, ly + 0.2, lz], [lx, ly + 0.2, lz], 0.016, '#2b2a28');
  for (const [low, high, wide, tall] of [
    [0.062, 0.062, -0.085, 0.035],
    [0.012, 0.055, 0.085, 0.05],
    [0.02, 0.02, 0.13, 0.05],
  ])
    g.add(new THREE.CylinderGeometry(low, high, tall, 10).translate(lx, ly + wide, lz), '#33312e');
  g.add(new THREE.CylinderGeometry(0.036, 0.042, 0.13, 10).translate(lx, ly, lz), '#e8dcc0');
  for (const x of [-0.052, 0.052]) g.box([0.006, 0.17, 0.006], [lx + x, ly, lz], '#33312e');
  const shelter = g.finish();
  shelter.name = 'farm-field-shelter';
  return shelter;
}

export const FieldShelter: React.FC = React.memo(() => {
  const geometry = useMemo(createFieldShelterGeometry, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      name="farm-field-shelter"
      position={[FIELD_SHELTER.x, 0, FIELD_SHELTER.z]}
      geometry={geometry}
      material={SHELTER_MATERIAL}
      castShadow
      receiveShadow
      dispose={null}
    />
  );
});
FieldShelter.displayName = 'FieldShelter';

const LAMPLIGHT = lampLitMaterial('farm-shelter-lamplight');
/** The lantern's light on straw, stone and boards after dark: colours, not a lamp. */
export function createShelterLamplight(shelter: THREE.BufferGeometry): THREE.BufferGeometry {
  const lit = lampLitCopy([shelter], [{ at: LANTERN, power: 1.1 }], { least: 0.05 });
  // Wood a hand from the flame is bright, not white hot.
  const paint = lit.attributes.color.array as Float32Array;
  for (let k = 0; k < paint.length; k += 3) {
    const over = Math.max(1, Math.max(paint[k], paint[k + 1], paint[k + 2]) / 0.3);
    for (let n = 0; n < 3; n += 1) paint[k + n] /= over;
  }
  const flame = new THREE.CylinderGeometry(0.037, 0.043, 0.12, 10).translate(...LANTERN);
  const glow = new Float32Array(flame.attributes.position.count * 3);
  for (let k = 0; k < glow.length; k += 3) glow.set([1.5, 0.95, 0.42], k);
  flame.setAttribute('color', new THREE.BufferAttribute(glow, 3));
  flame.deleteAttribute('normal');
  const all = mergeGeometries([lit, flame])!;
  lit.dispose();
  flame.dispose();
  return all;
}
export const ShelterLamplight: React.FC = React.memo(() => {
  const mesh = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => {
    const shelter = createFieldShelterGeometry();
    const lit = createShelterLamplight(shelter);
    shelter.dispose();
    return lit;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    if (!mesh.current) return;
    LAMPLIGHT.opacity = EXTERIOR_LAMP_LEVEL.value;
    mesh.current.visible = LAMPLIGHT.opacity > 0.002;
  });
  return (
    <mesh
      ref={mesh}
      name="farm-shelter-lamplight"
      position={[FIELD_SHELTER.x, 0, FIELD_SHELTER.z]}
      geometry={geometry}
      material={LAMPLIGHT}
      visible={false}
      dispose={null}
    />
  );
});
ShelterLamplight.displayName = 'ShelterLamplight';

/** Standing water is dark and takes its colour from the sky, by night as well. */
const TROUGH_WATER = new THREE.MeshStandardMaterial({
  name: 'farm-trough-water',
  color: '#1c2622',
  roughness: 0.07,
  metalness: 0,
});
/** Lies a finger over the painted blue of the paddock trough, inside its rim. */
export const TroughWater: React.FC<{ position: [number, number, number] }> = React.memo(
  ({ position }) => (
    <mesh
      name="farm-trough-water"
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      material={TROUGH_WATER}
      receiveShadow
      dispose={null}
    >
      <planeGeometry args={[1.4, 0.42]} />
    </mesh>
  )
);
TroughWater.displayName = 'TroughWater';
